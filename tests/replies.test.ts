import { afterAll, expect, it, vi } from "vitest";
import { call, matchedPair, newGuest, pool, publicRoom } from "./db";

vi.mock("server-only", () => ({}));
afterAll(() => pool.end());

type Sent = { id: number; reply: { id: number; user_id: string; author_name: string; body: string } | null };
const seenBy = async (user: string, room: string) => (await call<{ messages: Sent[] }>(user, "room_sync", room, null)).messages;

it("shows the message an answer is to, until that one is deleted", async () => {
  const { a, b, room } = await matchedPair();
  const first = await call<Sent>(a, "send_message", room, "x".repeat(300));
  expect(first.reply).toBeNull();
  const answer = await call<Sent>(b, "send_message", room, "yes", null, first.id);
  const reply = { id: first.id, user_id: a, author_name: "Ash", body: "x".repeat(200) };
  expect(answer.reply).toEqual(reply);
  expect((await seenBy(a, room))[1]).toMatchObject({ id: answer.id, reply });
  await pool.query("delete from messages where id = $1", [first.id]);
  expect(await seenBy(a, room)).toMatchObject([{ id: answer.id, reply: null }]);
});

it("never quotes another room", async () => {
  const [one, other] = [await matchedPair(), await matchedPair()];
  const secret = await call<Sent>(other.a, "send_message", other.room, "secret");
  expect((await call<Sent>(one.a, "send_message", one.room, "hm", null, secret.id)).reply).toBeNull();
});

it("doesn't show someone what a person who blocked them said", async () => {
  const room = await publicRoom();
  const [a, b, c] = [await newGuest("Ash"), await newGuest("Birch"), await newGuest("Cedar")];
  for (const id of [a, b, c]) await call(id, "join_room", room);
  const first = await call<Sent>(a, "send_message", room, "hello");
  await call(a, "block_person", b);
  await call(c, "send_message", room, "hi", null, first.id);
  expect(await seenBy(b, room)).toMatchObject([{ reply: null }]);
  expect((await seenBy(c, room))[1].reply?.id).toBe(first.id);
});
