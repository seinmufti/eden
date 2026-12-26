import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { chatReport } from "../src/lib/chat-report";
import type { MatchChat } from "../src/lib/types";
import { call, matchedPair, newGuest, pool } from "./db";

vi.mock("server-only", () => ({}));
afterAll(() => pool.end());
beforeEach(() => pool.query("update upkeep set last_report = '-infinity'"));

async function newAdmin() {
  const admin = await newGuest("Warden");
  await pool.query("update profiles set is_admin = true where id = $1", [admin]);
  return admin;
}
const past = (user: string, before: string | null = null) => call<MatchChat[]>(user, "past_chats", before);

it("lists finished chats, for admins only", async () => {
  const { a, room } = await matchedPair();
  await call(a, "send_message", room, "Do you like Marzipan?");
  const admin = await newAdmin();
  await expect(past(a)).rejects.toThrow();
  expect((await past(admin)).some(({ id }) => id === room)).toBe(false); // Still going.
  await call(a, "leave_room", room);
  const chat = (await past(admin)).find(({ id }) => id === room);
  expect(chat).toMatchObject({ mode: "text", messages: [{ author_name: "Ash", body: "Do you like Marzipan?" }] });
  expect(chat!.seconds).not.toBeNull();
});

it("leaves out chats from before people were told", async () => {
  const { a, room } = await matchedPair();
  await call(a, "send_message", room, "from before tiramisu");
  await pool.query("update rooms set created_at = (select review_from from upkeep) - interval '1 second' where id = $1", [room]);
  await call(a, "leave_room", room);
  expect((await past(await newAdmin())).some(({ id }) => id === room)).toBe(false);
  expect((await call<MatchChat[]>(null, "take_chat_report")).some(({ id }) => id === room)).toBe(false);
});

it("lists the active chats, for admins only", async () => {
  const [going, left, gone] = [await matchedPair(), await matchedPair(), await matchedPair("voice")];
  await call(going.a, "send_message", going.room, "right now");
  await call(left.a, "leave_room", left.room);
  await pool.query("update room_members set last_seen = now() - interval '151 seconds' where room_id = $1", [gone.room]);
  await expect(call(going.a, "active_chats")).rejects.toThrow();
  const admin = await newAdmin();
  const active = await call<MatchChat[]>(admin, "active_chats");
  expect(active.find(({ id }) => id === going.room)).toMatchObject({ seconds: null, messages: [{ body: "right now" }] });
  for (const { room } of [left, gone]) expect(active.some(({ id }) => id === room)).toBe(false);
  expect((await past(admin)).find(({ id }) => id === gone.room)?.seconds).not.toBeNull();
});

it("keeps chats, and pages back through them", async () => {
  const { a, room } = await matchedPair();
  await call(a, "send_message", room, "keep this pistachio");
  await call(a, "leave_room", room);
  const old = await matchedPair();
  const { rows } = await pool.query("select review_from from upkeep");
  await pool.query("update upkeep set review_from = now() - interval '1 year'");
  try {
    await pool.query("update rooms set created_at = now() - interval '90 days', ended_at = now() - interval '90 days' where id = $1", [room]);
    await pool.query("update messages set created_at = now() - interval '90 days' where room_id = $1", [room]);
    await pool.query("update rooms set created_at = now() - interval '2 years', ended_at = now() - interval '2 years' where id = $1", [old.room]);
    await call(null, "clean_up");
    expect((await pool.query("select 1 from rooms where id = $1", [old.room])).rows).toEqual([]);
    const admin = await newAdmin();
    const kept = (await past(admin)).find(({ id }) => id === room)!;
    expect(kept).toMatchObject({ id: room, messages: [{ body: "keep this pistachio" }] });
    expect((await past(admin, new Date(Date.now() - 80 * 86_400_000).toISOString())).map(({ id }) => id)).toEqual([room]);
    expect(await past(admin, kept.began_at)).toEqual([]);
  } finally {
    await pool.query("update upkeep set review_from = $1", [rows[0].review_from]);
  }
});

it("reports each finished chat once, and once a day", async () => {
  const [done, going] = [await matchedPair(), await matchedPair()];
  await call(done.a, "send_message", done.room, "bye now");
  await call(done.a, "leave_room", done.room);
  const take = () => call<MatchChat[] | null>(null, "take_chat_report");
  const ids = (chats: MatchChat[] | null) => chats!.map(({ id }) => id);
  const first = ids(await take());
  expect(first).toContain(done.room);
  expect(first).not.toContain(going.room);
  expect(await take()).toBeNull();
  await call(null, "return_chat_report", first); // The email failed.
  expect(ids(await take())).toContain(done.room);
  await pool.query("update upkeep set last_report = now() - interval '21 hours'");
  expect(ids(await take())).not.toContain(done.room);
});

it("writes the email", () => {
  const chat = { id: "1", mode: "text", began_at: "2026-12-26T01:05:00Z", seconds: 75, people: ["Ash", "Birch"], messages: [{ id: 1, author_name: "Ash", body: "hi" }] } as MatchChat;
  const { subject, text } = chatReport([chat, { ...chat, id: "2", mode: "voice", messages: [] }]);
  expect(subject).toBe("Stroll: 2 chats, 1 with messages");
  expect(text).toContain("Ash and Birch\nText, 26 Dec 2026, 04:05, 1 min 15 s\n\nAsh: hi");
});
