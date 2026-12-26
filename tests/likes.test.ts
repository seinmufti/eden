import { afterAll, expect, it, vi } from "vitest";
import { call, matchedPair, newGuest, pool } from "./db";

vi.mock("server-only", () => ({}));
afterAll(() => pool.end());

/** Not Public chat, because the other files' tests fill that one. */
const roomNamed = async (name: string) =>
  (await pool.query("update rooms set ended_at = null where name = $1 returning id", [name])).rows[0].id as string;

type Sync = { likes: { id: number; count: number; mine: boolean }[] };
const likes = async (who: string, room: string, message: number) =>
  (await call<Sync>(who, "room_sync", room, null)).likes.find(({ id }) => id === message);

it("counts each person once, and can be undone", async () => {
  const room = await roomNamed("Night Owls");
  const [a, b, c] = [await newGuest("Ash"), await newGuest("Birch"), await newGuest("Cedar")];
  for (const id of [a, b, c]) await call(id, "join_room", room);
  const { id } = await call<{ id: number }>(a, "send_message", room, "like this");
  await call(b, "like_message", room, id, true);
  await call(b, "like_message", room, id, true);
  await call(c, "like_message", room, id, true);
  expect(await likes(a, room, id)).toEqual({ id, count: 2, mine: false });
  expect(await likes(b, room, id)).toEqual({ id, count: 2, mine: true });
  await call(b, "like_message", room, id, false);
  expect(await likes(b, room, id)).toEqual({ id, count: 1, mine: false });
  await call(a, "block_person", c);
  expect(await likes(a, room, id)).toBeUndefined();
  await expect(call(c, "like_message", room, id, true)).rejects.toThrow("not_found");
});

it("is only for other people's messages, in a room you are in, while it lasts", async () => {
  const { a, b, room } = await matchedPair();
  const outsider = await newGuest("Cedar");
  const { id } = await call<{ id: number }>(a, "send_message", room, "hello");
  await expect(call(a, "like_message", room, id, true)).rejects.toThrow("not_found");
  await expect(call(outsider, "like_message", room, id, true)).rejects.toThrow("not_member");
  const elsewhere = await roomNamed("Gaming");
  await call(outsider, "join_room", elsewhere);
  await expect(call(outsider, "like_message", elsewhere, id, true)).rejects.toThrow("not_found");
  await call(a, "leave_room", room);
  await expect(call(b, "like_message", room, id, true)).rejects.toThrow("ended");
});
