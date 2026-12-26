import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";
import { Client } from "pg";

export async function sql(query: string, params: unknown[] = []) {
  const client = new Client(`postgresql://postgres:postgres@localhost:${process.env.E2E_DB_PORT ?? "54331"}/postgres`);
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
      await page.getByRole("button", { name: "Start strolling" }).click();
      await expect(page.getByRole("link", { name: "Meet someone by text" })).toBeVisible();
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
  await page.goto("/");
  await page.getByRole("link", { name: "Meet someone by text" }).click();
}

export async function pair(a: Page, b: Page) {
  await lookForText(a);
  await expect(a.getByRole("heading", { name: "Looking for someone…" })).toBeVisible();
  await lookForText(b);
  for (const page of [a, b]) await expect(page.getByText("You're both here. Say hello.")).toBeVisible();
}

/** Opens rooms only the tests use, because the files run at the same time. */
export const openRooms = (names: string[], voice = false) =>
  sql(
    `insert into rooms (kind, name, voice) select 'public', name, $2 from unnest($1::text[]) name
     on conflict (lower(name)) where kind = 'public' do update set ended_at = null, voice = excluded.voice`,
    [names, voice],
  );
