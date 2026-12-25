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
const newName = (name: string) => `${name}_${Date.now().toString(36)}`;

async function enterCode(page: Page, email: string) {
  await page.getByLabel(/^Email/).fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(page.getByLabel(/^Code/)).toBeVisible();
  await page.getByLabel(/^Code/).fill(codeFor(email));
  await page.getByRole("button", { name: "Continue" }).click();
}

const PASSWORD = "a long walk";

async function logIn(page: Page, login: string, password = PASSWORD) {
  await page.goto("/");
  await page.getByRole("button", { name: "Log in" }).click();
  await page.getByLabel("Username or email").fill(login);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Password", { exact: true }).press("Enter");
}

test("register with a code, log out, then log in with a password", async ({ browser }) => {
  const email = unique("fern");
  const first = await browser.newContext();
  const page = await first.newPage();
  await page.goto("/");
  await page.getByRole("button", { name: "Register" }).click();
  await expect(page.getByRole("heading", { name: "Create a new account" })).toBeVisible();
  await page.getByLabel(/^Email/).fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(page.getByLabel(/^Code/)).toBeVisible();
  await page.getByLabel(/^Code/).fill(codeFor(email) === "000000" ? "000001" : "000000");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("That code is wrong or has expired.")).toBeVisible();
  await page.getByLabel(/^Code/).fill(codeFor(email));
  await page.getByRole("button", { name: "Continue" }).click();
  const name = newName("fern");
  await page.getByLabel(/^Username/).fill(name);
  await page.getByLabel("Password", { exact: true }).fill("short");
  await page.getByLabel("I'm 18 or older").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByLabel("Password", { exact: true })).toBeFocused(); // Too short.
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText(`Hi, ${name}.`)).toBeVisible();
  await expect(page.getByText(`Logged in as ${email}`)).toBeVisible();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("button", { name: "Start strolling" })).toBeVisible();

  await logIn(page, name, "not my password");
  await expect(page.getByText("Wrong username, email or password.")).toBeVisible();
  await logIn(page, name.toUpperCase());
  await expect(page.getByText(`Hi, ${name}.`)).toBeVisible();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("button", { name: "Start strolling" })).toBeVisible();
  await logIn(page, email);
  await expect(page.getByText(`Hi, ${name}.`)).toBeVisible();
  await first.close();
});

test("guests register for a username, then become friends", async ({ guest, browser }) => {
  test.setTimeout(120_000);
  const [ash, birch, cedar] = [await guest("Ash"), await guest("Birch"), await guest("Cedar")];
  const emails = [unique("ash"), unique("birch")];
  const names = [newName("ash"), newName("birch")];
  let lastCode = 0;
  for (const [i, page] of [ash, birch].entries()) {
    await page.getByRole("link", { name: "Create an account" }).click();
    await expect(page.getByRole("heading", { name: "Create a new account" })).toBeVisible();
    await enterCode(page, emails[i]);
    lastCode = Date.now();
    await expect(page.getByLabel("Username")).toHaveValue(["ash", "birch"][i]);
    await expect(page.getByLabel("I'm 18 or older")).toHaveCount(0); // They said so on the way in.
    await page.getByLabel("Username").fill(names[0]);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.screenshot({ path: "test-results/username.png" });
    if (i === 1) {
      await page.getByRole("button", { name: "Create account" }).click();
      await expect(page.getByText("That username is taken.")).toBeVisible();
      await page.getByLabel("Username").fill(names[1]);
    }
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText(`Logged in as ${emails[i]}`)).toBeVisible();
    await expect(page.getByText(`Hi, ${names[i]}.`)).toBeVisible();
  }
  for (const page of [ash, birch, cedar]) await page.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Greenhouse/ }).click();
  const here = (page: Page) => page.getByRole("region", { name: "People here" });

  await here(cedar).getByRole("button", { name: names[0] }).click();
  await cedar.getByRole("button", { name: "Add friend" }).click();
  await expect(cedar.getByText("You need to be registered for that.")).toBeVisible();
  await expect(cedar.getByRole("link", { name: "Register" })).toBeVisible();
  await here(ash).getByRole("button", { name: "Cedar" }).click();
  await ash.getByRole("button", { name: "Add friend" }).click();
  await expect(ash.getByText("They're here as a guest.")).toBeVisible();
  await ash.getByRole("button", { name: "Cancel" }).click();

  await here(ash).getByRole("button", { name: names[1] }).click();
  await ash.getByRole("button", { name: "Add friend" }).click();
  await expect(ash.getByText("Friend request sent.")).toBeVisible();
  await ash.getByRole("button", { name: "Cancel" }).click();
  await expect(birch.getByText(`${names[0]} wants to be friends`)).toBeVisible();
  await birch.screenshot({ path: "test-results/request.png" });
  await birch.getByRole("button", { name: "Accept" }).click();
  await expect(birch.getByText(`${names[0]} wants to be friends`)).toHaveCount(0);

  await ash.getByRole("link", { name: "All rooms" }).click();
  const friends = ash.getByRole("region", { name: "Friends" });
  await expect(friends.getByText(names[1])).toBeVisible();
  await expect(friends.getByRole("link", { name: "Greenhouse" })).toBeVisible();
  await ash.screenshot({ path: "test-results/friends.png", fullPage: true });

  // The friend is still there after logging in somewhere else.
  const elsewhere = await browser.newContext();
  const phone = await elsewhere.newPage();
  await phone.goto("/");
  await phone.getByRole("button", { name: "Log in" }).click();
  await phone.getByRole("button", { name: "Forgot your password?" }).click();
  await expect(phone.getByRole("heading", { name: "Reset your password" })).toBeVisible();
  await phone.waitForTimeout(Math.max(0, 46_000 - (Date.now() - lastCode))); // Codes are at least 45 seconds apart.
  await enterCode(phone, emails[1]);
  await expect(phone.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
  await phone.getByLabel("Password", { exact: true }).fill("another long walk");
  await phone.getByRole("button", { name: "Save and log in" }).click();
  await expect(phone.getByText(`Hi, ${names[1]}.`)).toBeVisible();
  await expect(phone.getByRole("region", { name: "Friends" }).getByText(names[0])).toBeVisible();
  await phone.getByRole("button", { name: `Remove ${names[0]}` }).click();
  await phone.getByRole("button", { name: `Really remove ${names[0]}` }).click();
  await expect(phone.getByText("Nobody yet.")).toBeVisible();
  await phone.getByRole("button", { name: "Log out" }).click();
  await expect(phone.getByRole("button", { name: "Start strolling" })).toBeVisible();
  await logIn(phone, names[1]);
  await expect(phone.getByText("Wrong username, email or password.")).toBeVisible();
  await logIn(phone, names[1], "another long walk");
  await expect(phone.getByText(`Hi, ${names[1]}.`)).toBeVisible();
  await birch.goto("/"); // The new password logged the first browser out.
  await expect(birch.getByRole("button", { name: "Start strolling" })).toBeVisible();
  await elsewhere.close();
});
