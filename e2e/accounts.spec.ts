import { expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { sql, test } from "./people";

// A room of its own, because the other files' tests run at the same time.
test.beforeAll(() =>
  sql("insert into rooms (kind, name) select 'public', 'Greenhouse' where not exists (select 1 from rooms where name = 'Greenhouse')"),
);

const codeFor = (email: string) =>
  readFileSync("test-results/outbox.txt", "utf8").trim().split("\n").filter((line) => line.startsWith(email + " ")).at(-1)!.split(" ")[1];

const unique = (name: string) => `${name}-${Date.now()}@example.com`;

async function enterCode(page: Page, email: string) {
  await page.getByLabel(/^Email/).fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(page.getByLabel(/^Code/)).toBeVisible();
  await page.getByLabel(/^Code/).fill(codeFor(email));
  await page.getByRole("button", { name: "Continue" }).click();
}

test("register with a code, then log out", async ({ browser }) => {
  const email = unique("fern");
  const first = await browser.newContext();
  const page = await first.newPage();
  await page.goto("/");
  await page.getByRole("button", { name: "Log in or register" }).click();
  await page.getByLabel(/^Email/).fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(page.getByLabel(/^Code/)).toBeVisible();
  await page.getByLabel(/^Code/).fill(codeFor(email) === "000000" ? "000001" : "000000");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("That code is wrong or has expired.")).toBeVisible();
  await page.getByLabel(/^Code/).fill(codeFor(email));
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel(/^Nickname/).fill("Fern");
  await page.getByLabel("I'm 18 or older").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Hi, Fern.")).toBeVisible();
  await expect(page.getByText(`Logged in as ${email}`)).toBeVisible();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("button", { name: "Start strolling" })).toBeVisible();
  await first.close();
});

test("guests register to keep their name, then become friends", async ({ guest, browser }) => {
  test.setTimeout(120_000);
  const [ash, birch, cedar] = [await guest("Ash"), await guest("Birch"), await guest("Cedar")];
  const emails = [unique("ash"), unique("birch")];
  for (const [i, page] of [ash, birch].entries()) {
    await page.getByRole("link", { name: "Register to keep your nickname" }).click();
    await expect(page.getByRole("heading", { name: "Keep your nickname" })).toBeVisible();
    await enterCode(page, emails[i]);
    await expect(page.getByText(`Logged in as ${emails[i]}`)).toBeVisible();
    await expect(page.getByText(`Hi, ${["Ash", "Birch"][i]}.`)).toBeVisible();
  }
  for (const page of [ash, birch, cedar]) await page.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Greenhouse/ }).click();
  const here = (page: Page) => page.getByRole("region", { name: "People here" });

  await here(cedar).getByRole("button", { name: "Ash" }).click();
  await expect(cedar.getByRole("link", { name: "Register" })).toBeVisible();
  await here(ash).getByRole("button", { name: "Cedar" }).click();
  await ash.getByRole("button", { name: "Add friend" }).click();
  await expect(ash.getByText("They're here as a guest.")).toBeVisible();
  await ash.getByRole("button", { name: "Cancel" }).click();

  await here(ash).getByRole("button", { name: "Birch" }).click();
  await ash.getByRole("button", { name: "Add friend" }).click();
  await expect(ash.getByText("Friend request sent.")).toBeVisible();
  await ash.getByRole("button", { name: "Cancel" }).click();
  await expect(birch.getByText("Ash wants to be friends")).toBeVisible();
  await birch.screenshot({ path: "test-results/request.png" });
  await birch.getByRole("button", { name: "Accept" }).click();
  await expect(birch.getByText("Ash wants to be friends")).toHaveCount(0);

  await ash.getByRole("link", { name: "All rooms" }).click();
  const friends = ash.getByRole("region", { name: "Friends" });
  await expect(friends.getByText("Birch")).toBeVisible();
  await expect(friends.getByRole("link", { name: "Greenhouse" })).toBeVisible();
  await ash.screenshot({ path: "test-results/friends.png", fullPage: true });

  // The friend is still there after logging in somewhere else.
  const elsewhere = await browser.newContext();
  const phone = await elsewhere.newPage();
  await phone.goto("/");
  await phone.getByRole("button", { name: "Log in or register" }).click();
  await phone.waitForTimeout(Math.max(0, 46_000 - (Date.now() - Number(emails[1].match(/\d+/)![0])))); // Codes are at least 45 seconds apart.
  await enterCode(phone, emails[1]);
  await expect(phone.getByText("Hi, Birch.")).toBeVisible();
  await expect(phone.getByRole("region", { name: "Friends" }).getByText("Ash")).toBeVisible();
  await phone.getByRole("button", { name: "Remove Ash" }).click();
  await phone.getByRole("button", { name: "Really remove Ash" }).click();
  await expect(phone.getByText("Nobody yet.")).toBeVisible();
  await elsewhere.close();
});
