import { expect, test } from "@playwright/test";

const SITE = "https://stroll.chat";

test("search engines find every public page, and each explains itself", async ({ page, request }) => {
  expect(await (await request.get("/robots.txt")).text()).toContain(`Sitemap: ${SITE}/sitemap.xml`);
  const sitemap = await (await request.get("/sitemap.xml")).text();
  const pages = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(([, url]) => new URL(url).pathname);
  expect(pages).toHaveLength(4);
  expect((await request.get("/share.png")).ok()).toBe(true);
  const titles = new Set<string>();
  for (const path of pages) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", path === "/" ? SITE : SITE + path);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", `${SITE}/share.png`);
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
    const facts = await page.locator('script[type="application/ld+json"]').first().textContent();
    expect(JSON.parse(facts!)["@context"]).toBe("https://schema.org");
    if (path !== "/") expect(await page.content()).not.toMatch(/18 (or|and) older|adult/i);
    titles.add(await page.title());
    await page.setViewportSize({ width: 375, height: 667 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/search${path.replace("/", "-")}.png`, fullPage: true });
    await page.setViewportSize({ width: 1280, height: 720 });
  }
  expect(titles.size).toBe(pages.length);

  await page.goto("/");
  await page.screenshot({ path: "test-results/front-links.png" });
  await page.getByRole("link", { name: "Talk to strangers" }).click();
  await expect(page.getByRole("heading", { name: "Talk to strangers online" })).toBeVisible();
  await page.screenshot({ path: "test-results/search-desktop.png" });
  await page.getByRole("link", { name: "Start strolling" }).click();
  await expect(page.getByLabel("Nickname")).toBeVisible();
});
