import { expect } from "@playwright/test";
import { sql, test } from "./people";

test("an update covers the page, counts down and loads the new version", async ({ guest }) => {
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];
  await birch.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Public chat/ }).click();
  await expect(birch.getByText("Just you here")).toBeVisible();
  for (const page of [ash, birch]) await page.evaluate(() => Object.assign(window, { old: true }));
  await sql("update upkeep set updating_until = now() + interval '25 seconds'");
  for (const page of [ash, birch]) {
    await expect(page.getByRole("heading", { name: "Updates are on the way" })).toBeVisible();
    await expect(page.getByText(/About \d+ seconds left/)).toBeVisible();
  }
  await ash.keyboard.press("Escape");
  await expect(ash.getByRole("heading", { name: "Updates are on the way" })).toBeVisible();
  await ash.screenshot({ path: "test-results/updating.png" });
  for (const page of [ash, birch]) {
    await expect.poll(() => page.evaluate(() => "old" in window).catch(() => true), { timeout: 40_000 }).toBe(false);
    await expect(page.getByRole("heading", { name: "Updates are on the way" })).toHaveCount(0);
  }
  await expect(birch.getByText("Just you here")).toBeVisible();
});
