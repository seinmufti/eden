import { expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

export const codeFor = (email: string) =>
  readFileSync("test-results/outbox.txt", "utf8").trim().split("\n").filter((line) => line.startsWith(email + " ")).at(-1)!.split(" ")[1];

export const unique = (name: string) => `${name}-${Date.now()}@example.com`;
export const newName = (name: string) => `${name}_${Date.now().toString(36)}`;

export async function enterCode(page: Page, email: string) {
  await page.getByLabel(/^Email/).fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(page.getByLabel(/^Code/)).toBeVisible();
  await page.getByLabel(/^Code/).fill(codeFor(email));
  await page.getByRole("button", { name: "Continue" }).click();
}

export const PASSWORD = "a long walk";
