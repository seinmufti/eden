import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";
import { Client } from "pg";

export async function sql(query: string, params: unknown[] = []) {
  const url = await (await fetch("http://127.0.0.1:54331/local/database-url")).json();
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return (await client.query(query, params)).rows;
  } finally {
    await client.end();
  }
}

type NewGuest = (nickname: string) => Promise<Page>;

/** `guest("Fern")` is a separate person with their own browser session. */
export const test = base.extend<{ guest: NewGuest }>({
  guest: async ({ browser }, provide) => {
    const contexts: BrowserContext[] = [];
    await provide(async (nickname) => {
      const context = await browser.newContext();
      contexts.push(context);
      const page = await context.newPage();
      await page.goto("/");
      await page.getByLabel("Nickname").fill(nickname);
      await page.getByLabel("I'm 18 or older").check();
      await page.getByRole("button", { name: "Enter Eden" }).click();
      await expect(page.getByRole("link", { name: "Meet someone" })).toBeVisible();
      return page;
    });
    // Anyone left open would keep looking for matches during the next test.
    // Navigating away first lets them leave their room properly.
    for (const context of contexts) {
      for (const page of context.pages()) await page.goto("about:blank");
      await context.close();
    }
  },
});

export async function say(page: Page, text: string) {
  await page.getByLabel("Message", { exact: true }).fill(text);
  await page.getByLabel("Message", { exact: true }).press("Enter");
}

export async function lookForText(page: Page) {
  await page.goto("/meet");
  await page.getByText("Text", { exact: true }).click();
  await page.getByRole("button", { name: "Find someone" }).click();
}

export async function pair(a: Page, b: Page) {
  await lookForText(a);
  await expect(a.getByText("Looking for someone…")).toBeVisible();
  await lookForText(b);
  for (const page of [a, b]) await expect(page.getByText("You're both here. Say hello.")).toBeVisible();
}
