import { expect, it } from "vitest";
import { cleanUsername, toUsername } from "../src/lib/username";

it("accepts letters, numbers and underscores, in any case", () => {
  expect(cleanUsername(" Fern_22 ")).toBe("fern_22");
  for (const bad of ["ab", "a".repeat(21), "two words", "حسين", "a-b-c", "", null, 5]) expect(cleanUsername(bad)).toBeNull();
});

it("turns a nickname into a username to start from", () => {
  expect(toUsername("Wild Rose!")).toBe("wild_rose");
  expect(toUsername("حسين")).toBe("");
});
