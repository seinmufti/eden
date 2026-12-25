import { expect, it } from "vitest";
import { EMOJIS, onlyEmojis } from "../src/lib/emojis";

it("offers each emoji once, and all of them count as emojis", () => {
  expect(new Set(EMOJIS).size).toBe(EMOJIS.length);
  for (const emoji of EMOJIS) expect(onlyEmojis(emoji), emoji).toBe(true);
});

it("only enlarges messages of a few emojis", () => {
  expect(onlyEmojis("😂😂 ❤️")).toBe(true);
  for (const text of ["", "hi 😂", "123", "😂😂😂😂😂😂"]) expect(onlyEmojis(text), text).toBe(false);
});
