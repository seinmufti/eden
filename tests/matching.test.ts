import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { call, matchedPair, newGuest, pool } from "./db";

vi.mock("server-only", () => ({}));
afterAll(() => pool.end());
beforeEach(() => pool.query("delete from match_queue"));

const find = (user: string, mode = "text", interests: string[] = []) =>
  call<string | null>(user, "find_match", mode, interests);
const membersOf = async (room: string) =>
  (await pool.query("select user_id from room_members where room_id = $1", [room])).rows.map((r) => r.user_id);

it("pairs two people and tells both the same room", async () => {
  const [a, b] = [await newGuest(), await newGuest()];
  expect(await find(a)).toBeNull();
  const room = await find(b);
  expect(room).toBeTruthy();
  expect(await find(a)).toBe(room);
  expect((await membersOf(room!)).sort()).toEqual([a, b].sort());
});

it("pairs 50 people joining at once into 25 separate pairs", async () => {
  const people = await Promise.all(Array.from({ length: 50 }, () => newGuest()));
  await Promise.all(people.map((p) => find(p)));
  const rooms = await Promise.all(people.map((p) => find(p)));
  expect(rooms.every(Boolean)).toBe(true);
  const unique = [...new Set(rooms)];
  expect(unique.length).toBe(25);
  for (const room of unique) expect((await membersOf(room!)).length).toBe(2);
});

it("keeps voice and text apart", async () => {
  await find(await newGuest(), "voice");
  expect(await find(await newGuest(), "text")).toBeNull();
});

it("prefers shared interests, then the longest wait", async () => {
  const [first, musical, seeker, anyone] = await Promise.all([1, 2, 3, 4].map(() => newGuest()));
  await find(first);
  await pool.query("insert into match_queue (user_id, mode, interests) values ($1, 'text', '{music}')", [musical]);
  expect(await membersOf((await find(seeker, "text", [" Music "]))!)).toContain(musical);
  expect(await membersOf((await find(anyone))!)).toContain(first);
});

it("never pairs blocked people, in either direction", async () => {
  for (const flip of [false, true]) {
    await pool.query("delete from match_queue");
    const [a, b] = [await newGuest(), await newGuest()];
    await call(flip ? b : a, "block_person", flip ? a : b);
    await find(a);
    expect(await find(b)).toBeNull();
  }
});

it("keeps two people apart for ten minutes, by text and by voice", async () => {
  const [a, b] = [await newGuest(), await newGuest()];
  await find(a);
  const room = await find(b);
  await call(a, "leave_room", room);
  await pool.query("update rooms set ended_at = now() - interval '9 minutes' where id = $1", [room]);
  for (const mode of ["voice", "text"] as const) {
    expect(await find(a, mode)).toBeNull();
    expect(await find(b, mode)).toBeNull();
  }
  await pool.query("update rooms set ended_at = now() - interval '11 minutes' where id = $1", [room]);
  expect(await find(b)).toBeTruthy();
});

it("keeps two people apart after Stop too", async () => {
  const [a, b] = [await newGuest(), await newGuest()];
  await find(a);
  await find(b);
  await call(a, "stop_matching");
  await find(a);
  expect(await find(b)).toBeNull();
});

it("lets two people meet again when nobody pressed Next or Stop", async () => {
  const [a, b] = [await newGuest(), await newGuest()];
  await find(a);
  const closed = await find(b);
  await call(a, "close_room", closed);
  await call(b, "leave_room", closed); // Next, once it was over already.
  await find(a);
  const dropped = await find(b);
  expect(dropped).toBeTruthy();
  expect(dropped).not.toBe(closed);

  await pool.query("update room_members set last_seen = now() - interval '10 minutes' where room_id = $1 and user_id = $2", [dropped, a]);
  expect((await call<{ ended: boolean }>(b, "room_sync", dropped, null)).ended).toBe(true);
  await find(b);
  expect(await find(a)).toBeTruthy();
});

it("finds someone new while the last person is still waiting", async () => {
  const [a, b, stranger] = [await newGuest(), await newGuest(), await newGuest()];
  await find(a);
  await call(a, "leave_room", await find(b));
  await find(a);
  expect(await find(b)).toBeNull();
  expect(await membersOf((await find(stranger))!)).toContain(a);
  expect(await find(b)).toBeNull();
});

it("ends a match that landed just as someone stopped looking", async () => {
  const [a, b] = [await newGuest(), await newGuest()];
  await find(a);
  const room = await find(b);
  await call(a, "stop_matching");
  expect((await call<{ ended: boolean }>(b, "room_sync", room, null)).ended).toBe(true);
});

it("skips people who stopped waiting or closed their tab", async () => {
  const [quit, gone, me] = [await newGuest(), await newGuest(), await newGuest()];
  await find(quit);
  await call(quit, "stop_matching");
  await pool.query(
    "insert into match_queue (user_id, mode, last_seen) values ($1, 'text', now() - interval '10 minutes')",
    [gone],
  );
  expect(await find(me)).toBeNull();
});

it("counts the others who are searching or chatting, by kind", async () => {
  await pool.query("delete from match_queue");
  type Counts = Record<"voice" | "text", { searching: number; chatting: number }>;
  const [a, b] = [await newGuest(), await newGuest()];
  const before = await call<Counts>(a, "match_counts");
  await call(a, "find_match", "voice", []);
  await matchedPair("text");
  expect((await call<Counts>(a, "match_counts")).voice.searching).toBe(0); // Not yourself.
  const seen = await call<Counts>(b, "match_counts");
  expect(seen.voice).toEqual({ searching: 1, chatting: before.voice.chatting });
  expect(seen.text).toEqual({ searching: 0, chatting: before.text.chatting + 2 });
});
