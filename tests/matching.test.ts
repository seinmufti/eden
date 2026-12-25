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

it("doesn't hand back the person you just left, until a little later", async () => {
  const [a, b] = [await newGuest(), await newGuest()];
  await find(a);
  const room = await find(b);
  await call(a, "leave_room", room);
  expect(await find(a)).toBeNull();
  expect(await find(b)).toBeNull();
  await pool.query("update rooms set ended_at = now() - interval '31 seconds' where id = $1", [room]);
  expect(await find(b)).toBeTruthy();
});

it("lets two people go from text to voice together", async () => {
  const [a, b] = [await newGuest(), await newGuest()];
  await find(a);
  await call(a, "leave_room", await find(b));
  expect(await find(a, "voice")).toBeNull();
  expect(await find(b, "voice")).toBeTruthy();
});

it("prefers someone new over someone you met before", async () => {
  const [a, b, stranger] = [await newGuest(), await newGuest(), await newGuest()];
  await find(a);
  const room = await find(b);
  await call(a, "leave_room", room);
  await pool.query("update rooms set ended_at = now() - interval '1 minute' where id = $1", [room]);
  await pool.query("insert into match_queue (user_id, mode, joined_at) values ($1, 'text', now() - interval '1 minute'), ($2, 'text', now())", [a, stranger]);
  expect(await membersOf((await find(b))!)).toContain(stranger);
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
