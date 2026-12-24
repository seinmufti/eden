import { expect, it } from "vitest";
import { cleanNickname } from "../src/lib/nickname";

it("keeps ordinary names in any script", () => {
  for (const name of ["Fern", "حسین", "小明", "Jo 2"]) expect(cleanNickname(name)).toBe(name);
});

it("tidies spacing and strips invisible characters", () => {
  expect(cleanNickname("  Wild \n  Rose ")).toBe("Wild Rose");
  expect(cleanNickname("Fe\u200Brn\u202E")).toBe("Fern");
});

it("refuses names that are empty, too short, too long or only symbols", () => {
  for (const name of ["", "a", "\u200B\u200B\u200B", "....", "x".repeat(25), 42, null]) {
    expect(cleanNickname(name)).toBeNull();
  }
});
