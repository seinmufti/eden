import { afterAll, expect, it, vi } from "vitest";
import { call, matchedPair, newGuest, pool } from "./db";

vi.mock("server-only", () => ({}));
afterAll(() => pool.end());

it("keeps the numbers of a finished 1-on-1 chat once, without who or what", async () => {
  const { a, b, room } = await matchedPair();
  // A start time of its own finds this chat's row again.
  const { rows } = await pool.query("update rooms set created_at = now() - interval '90 seconds' where id = $1 returning created_at::text as began", [room]);
  const kept = async () => (await pool.query("select * from match_numbers where began_at = $1::timestamptz", [rows[0].began])).rows;
  await call(a, "send_message", room, "a secret");
  await call(b, "send_message", room, "another");
  expect(await kept()).toEqual([]);
  await call(a, "leave_room", room);
  await call(b, "leave_room", room);
  const [row, ...more] = await kept();
  expect(more).toEqual([]);
  expect(row).toMatchObject({ mode: "text", messages: 2, both_wrote: true });
  expect(row.seconds).toBeGreaterThanOrEqual(90);
  expect(Object.keys(row).sort()).toEqual(["began_at", "both_wrote", "id", "messages", "mode", "seconds"]);
});

it("shows the numbers to moderators only", async () => {
  const { a, room } = await matchedPair("voice");
  await call(a, "leave_room", room);
  const admin = await newGuest("Warden");
  await expect(call(admin, "recent_matches")).rejects.toThrow();
  await pool.query("update profiles set is_admin = true where id = $1", [admin]);
  const days = await call<{ mode: string; chats: number; both_wrote: number }[]>(admin, "recent_matches");
  expect(days.find((day) => day.mode === "voice")!.chats).toBeGreaterThanOrEqual(1);
});
