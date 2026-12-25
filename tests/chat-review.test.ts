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
const search = (user: string, text: string | null) => call<MatchChat[]>(user, "search_chats", text);

it("finds chats by name or by words, for admins only", async () => {
  const { a, b, room } = await matchedPair();
  await pool.query("update profiles set nickname = 'Zinnia_50%' where id = $1", [b]);
  await call(a, "send_message", room, "Do you like Marzipan?");
  const admin = await newAdmin();
  await expect(search(a, "marzipan")).rejects.toThrow();
  for (const text of ["marzipan", " ZINNIA ", "_50%"]) expect((await search(admin, text)).map(({ id }) => id)).toEqual([room]);
  expect(await search(admin, "marzipan%zinnia")).toEqual([]);
  const [chat] = await search(admin, "marzipan");
  expect(chat).toMatchObject({ mode: "text", seconds: null, people: ["Ash", "Zinnia_50%"] });
  expect(chat.messages).toMatchObject([{ author_name: "Ash", body: "Do you like Marzipan?" }]);
  expect((await search(admin, null)).some(({ id }) => id === room)).toBe(true);
});

it("leaves out chats from before people were told", async () => {
  const { a, room } = await matchedPair();
  await call(a, "send_message", room, "from before tiramisu");
  await pool.query("update rooms set created_at = (select review_from from upkeep) - interval '1 second' where id = $1", [room]);
  await call(a, "leave_room", room);
  expect(await search(await newAdmin(), "tiramisu")).toEqual([]);
  expect((await call<MatchChat[]>(null, "take_chat_report")).some(({ id }) => id === room)).toBe(false);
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
