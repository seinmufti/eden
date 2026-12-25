import { randomUUID } from "node:crypto";
import { afterAll, expect, it, vi } from "vitest";
import { call, newGuest, pool, publicRoom } from "./db";

vi.mock("server-only", () => ({}));
afterAll(() => pool.end());

const visit = async (id: string) => (await pool.query("select * from visits where id = $1", [id])).rows[0];

it("follows a visit from the front page to a chat, once per visit", async () => {
  const id = randomUUID();
  await call(null, "count_visit", id, false);
  await call(null, "count_visit", id, true); // Came back through the ad.
  await call(null, "count_visit", id, false);
  expect(await visit(id)).toMatchObject({ from_meta: true, entered_at: null });

  const [guest, other, uncounted] = [await newGuest("Ash"), await newGuest("Birch"), await newGuest("Cedar")];
  await call(null, "visit_entered", id, guest);
  await call(null, "visit_entered", id, other);
  expect(await visit(id)).toMatchObject({ user_id: guest, joined_at: null, matched_at: null, wrote_at: null });

  const room = await publicRoom();
  await call(uncounted, "join_room", room);
  await call(guest, "join_room", room);
  await call(guest, "send_message", room, "hello");
  const after = await visit(id);
  expect(after.joined_at && after.wrote_at).toBeTruthy();
  expect(after.matched_at).toBeNull();

  const match = (await pool.query("insert into rooms (kind, match_mode) values ('match', 'text') returning id")).rows[0].id;
  await pool.query("insert into room_members (room_id, user_id) values ($1, $2)", [match, guest]);
  expect((await visit(id)).matched_at).toBeTruthy();
});

it("shows the counts to moderators only, and forgets old visits", async () => {
  const admin = await newGuest("Warden");
  await expect(call(admin, "recent_visits")).rejects.toThrow();
  await pool.query("update profiles set is_admin = true where id = $1", [admin]);
  const [recent, old] = [randomUUID(), randomUUID()];
  for (const id of [recent, old]) await call(null, "count_visit", id, false);
  expect((await call<{ from_meta: boolean; visits: number }[]>(admin, "recent_visits")).find((row) => !row.from_meta)!.visits).toBeGreaterThanOrEqual(2);
  await pool.query("update visits set created_at = now() - interval '91 days' where id = $1", [old]);
  await call(null, "clean_up");
  expect(await visit(old)).toBeUndefined();
  expect(await visit(recent)).toBeDefined();
});
