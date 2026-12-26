import { afterAll, describe, expect, it, vi } from "vitest";
import { mentionAt, mentionedIn, splitMentions } from "../src/lib/mentions";
import { call, matchedPair, newGuest, pool, publicRoom } from "./db";

vi.mock("server-only", () => ({}));
afterAll(() => pool.end());

const [ash, ashKetchum, layla, otherAsh] = [
  { id: "1", nickname: "Ash" },
  { id: "2", nickname: "Ash Ketchum" },
  { id: "3", nickname: "ليلى" },
  { id: "4", nickname: "Ash" },
];
const names = (text: string) => splitMentions(text, [ash, ashKetchum, layla]).flatMap(({ person }) => person?.id ?? []);

describe("finding mentions", () => {
  it("cuts the text without losing any of it", () => {
    const text = "hi @Ash, and @Ash Ketchum! @ليلى?";
    expect(names(text)).toEqual(["1", "2", "3"]);
    expect(splitMentions(text, [ash, ashKetchum, layla]).map((part) => part.text).join("")).toBe(text);
  });
  it("leaves other words alone", () => {
    for (const text of ["me@Ash", "@Ashley", "Ash", "@", "@@"]) expect(names(text)).toEqual([]);
  });
  it("needs a pick between people with the same name", () => {
    expect(mentionedIn("@Ash", [ash, otherAsh], new Set())).toEqual([]);
    expect(mentionedIn("@Ash @Ash", [ash, otherAsh], new Set(["4"]))).toEqual([otherAsh]);
    expect(mentionedIn("@Ash", [ash, layla], new Set())).toEqual([ash]);
  });
  it("knows what is being typed", () => {
    expect(mentionAt("hey @As", 7)).toEqual({ start: 4, name: "As" });
    expect(mentionAt("@", 1)).toEqual({ start: 0, name: "" });
    expect(mentionAt("hey @As", 3)).toBeNull();
    expect(mentionAt("me@As", 5)).toBeNull();
  });
});

type Sent = { id: number; mentions: { id: string; nickname: string }[] };

it("keeps only people who are in the room and named in the message", async () => {
  const room = await publicRoom();
  const [a, b, c, outside] = [await newGuest("Ash"), await newGuest("Birch"), await newGuest("Cedar"), await newGuest("Dill")];
  for (const id of [a, b, c]) await call(id, "join_room", room);
  const sent = await call<Sent>(a, "send_message", room, "@Birch @Dill @Ash hello", [a, b, c, outside]);
  expect(sent.mentions).toEqual([{ id: b, nickname: "Birch" }]);
  const { messages } = await call<{ messages: Sent[] }>(b, "room_sync", room, null);
  expect(messages).toMatchObject([{ id: sent.id, mentions: [{ id: b, nickname: "Birch" }] }]);
});

it("still takes a message that mentions nobody", async () => {
  const { a, room } = await matchedPair();
  expect((await call<Sent>(a, "send_message", room, "hello")).mentions).toEqual([]);
  expect((await call<Sent>(a, "send_message", room, "hello", null)).mentions).toEqual([]);
});
