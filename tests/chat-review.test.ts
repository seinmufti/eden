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
const past = (user: string, sort = "newest", until: string | null = null, page = 1) => call<MatchChat[]>(user, "past_chats", sort, until, page);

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
    expect((await past(admin, "newest", new Date(Date.now() - 80 * 86_400_000).toISOString())).map(({ id }) => id)).toEqual([room]);
    expect(await past(admin, "newest", new Date(Date.now() - 100 * 86_400_000).toISOString())).toEqual([]);
  } finally {
    await pool.query("update upkeep set review_from = $1", [rows[0].review_from]);
  }
});

it("says how each chat ended", async () => {
  const admin = await newAdmin();
  const ending = async (room: string) => (await past(admin)).find(({ id }) => id === room)!.ending;
  const away = (room: string, user: string) =>
    pool.query("update room_members set last_seen = now() - interval '151 seconds' where room_id = $1 and user_id = $2", [room, user]);

  const left = await matchedPair();
  await call(left.b, "leave_room", left.room);
  expect(await ending(left.room)).toBe("Birch left");
  await pool.query("update profiles set nickname = 'Renamed' where id = $1", [left.b]);
  await call(left.a, "leave_room", left.room);
  expect(await ending(left.room)).toBe("Birch left");

  const gone = await matchedPair();
  await away(gone.room, gone.b);
  await call(gone.a, "room_sync", gone.room, null);
  expect(await ending(gone.room)).toBe("Birch disconnected");

  const both = await matchedPair();
  await away(both.room, both.a);
  await away(both.room, both.b);
  await call(null, "clean_up");
  expect(await ending(both.room)).toBe("Ash and Birch disconnected");

  const blocked = await matchedPair();
  await call(blocked.a, "block_person", blocked.b);
  expect(await ending(blocked.room)).toBe("Ash blocked Birch");

  const banned = await matchedPair();
  await call(banned.a, "report_person", banned.b, banned.room, "Threats");
  const report = (await call<{ id: number; reported_id: string }[]>(admin, "open_reports")).find((r) => r.reported_id === banned.b)!;
  await call(admin, "ban_from_report", report.id, 7, "Threats");
  expect(await ending(banned.room)).toBe("Birch was banned");
});

it("sorts the archive by how many messages", async () => {
  const admin = await newAdmin();
  for (const count of [2, 5, 3]) {
    const { a, room } = await matchedPair();
    await pool.query("insert into messages (room_id, user_id, author_name, body) select $1, $2, 'Ash', 'hi' from generate_series(1, $3::int)", [room, a, count]);
    await call(a, "leave_room", room);
  }
  const counts = async (sort: string) => (await past(admin, sort)).map(({ messages }) => messages.length);
  const most = await counts("most");
  expect(most[0]).toBeGreaterThanOrEqual(5);
  expect(most).toEqual(most.toSorted((a, b) => b - a));
  const fewest = await counts("fewest");
  expect(fewest).toEqual(fewest.toSorted((a, b) => a - b));
});

it("sorts the archive by length, over all its pages", async () => {
  const admin = await newAdmin();
  await pool.query("insert into rooms (kind, match_mode, created_at, ended_at) select 'match', 'text', now(), now() + n * interval '1 minute' from generate_series(1, 60) n");
  const later = new Date(Date.now() + 86_400_000).toISOString();
  const seconds = async (sort: string) =>
    [...(await past(admin, sort, later)), ...(await past(admin, sort, later, 2))].map((chat) => chat.seconds!);
  const longest = await seconds("longest");
  expect(longest.length).toBeGreaterThanOrEqual(60);
  expect(longest).toEqual(longest.toSorted((a, b) => b - a));
  const shortest = await seconds("shortest");
  expect(shortest).toEqual(shortest.toSorted((a, b) => a - b));
  await pool.query("delete from rooms where ended_at > now()");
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
  const chat = { id: "1", mode: "text", began_at: "2026-12-26T01:05:00Z", seconds: 75, ending: "Birch left", people: ["Ash", "Birch"], messages: [{ id: 1, author_name: "Ash", body: "hi" }] } as MatchChat;
  const { subject, text } = chatReport([chat, { ...chat, id: "2", mode: "voice", messages: [] }]);
  expect(subject).toBe("Stroll: 2 chats, 1 with messages");
  expect(text).toContain("Ash and Birch\nText, 26 Dec 2026, 04:05, 1 min 15 s\n\nAsh: hi\n\nBirch left\nConversation ended");
});
