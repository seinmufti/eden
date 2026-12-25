import { afterAll, describe, expect, it, vi } from "vitest";
import { call, enter, matchedPair, newGuest, newUser, pool, publicRoom } from "./db";

vi.mock("server-only", () => ({}));
afterAll(() => pool.end());

async function newAdmin() {
  const id = await newGuest("Warden");
  await pool.query("update profiles set is_admin = true where id = $1", [id]);
  return id;
}
type Report = { id: number; reported_id: string; evidence: { body: string }[]; reporters: number };
const reportOn = async (admin: string, user: string) =>
  (await call<Report[]>(admin, "open_reports"))!.find((r) => r.reported_id === user);

describe("blocking", () => {
  it("ends the match and can be undone", async () => {
    const { a, b, room } = await matchedPair();
    await call(a, "block_person", b);
    expect((await call<{ ended: boolean }>(b, "room_sync", room, null))!.ended).toBe(true);
    const blocks = "select count(*)::int as n from blocks where blocker_id = $1";
    expect((await pool.query(blocks, [a])).rows[0].n).toBe(1);
    await call(a, "unblock_person", b);
    expect((await pool.query(blocks, [a])).rows[0].n).toBe(0);
  });
});

describe("blocking in a topic room", () => {
  it("keeps what the blocker says and types from the blocked person only", async () => {
    const room = await publicRoom();
    const [a, b, c] = [await newGuest("Ash"), await newGuest("Birch"), await newGuest("Cedar")];
    for (const id of [a, b, c]) await call(id, "join_room", room);
    await call(a, "block_person", b);
    const { id } = await call<{ id: number }>(a, "send_message", room, "not for Birch");
    await call(a, "set_typing", room, true);
    type Sync = { messages: { body: string }[]; members: { id: string; typing: boolean }[] };
    const sees = async (who: string, after: number | null) => {
      const { messages, members } = await call<Sync>(who, "room_sync", room, after);
      return [messages.some(({ body }) => body === "not for Birch"), members.find((m) => m.id === a)!.typing];
    };
    for (const after of [null, id - 1]) {
      expect(await sees(b, after)).toEqual([false, false]);
      expect(await sees(c, after)).toEqual([true, true]);
    }
    await call(a, "unblock_person", b);
    expect(await sees(b, null)).toEqual([true, true]);
  });
});

describe("reporting", () => {
  it("keeps the messages after the originals are cleaned up", async () => {
    const { a, b, room } = await matchedPair();
    const admin = await newAdmin();
    await call(b, "send_message", room, "something awful");
    await call(b, "leave_room", room);
    await call(a, "report_person", b, room, "Abusive");
    await pool.query("update rooms set ended_at = now() - interval '2 days' where id = $1", [room]);
    await pool.query("select clean_up()");
    expect((await pool.query("select 1 from rooms where id = $1", [room])).rows).toEqual([]);
    expect((await reportOn(admin, b))!.evidence[0].body).toBe("something awful");
  });

  it("only works on people you shared a room with, and not endlessly", async () => {
    const { a, b, room } = await matchedPair();
    await expect(call(a, "report_person", await newGuest(), room, "x")).rejects.toThrow("not_found");
    await expect(call(await newGuest(), "report_person", b, room, "x")).rejects.toThrow("not_found");
    for (let i = 0; i < 5; i++) await call(a, "report_person", b, room, "x");
    await expect(call(a, "report_person", b, room, "x")).rejects.toThrow("slow_down");
  });
});

describe("moderation", () => {
  it("is closed to everyone but admins", async () => {
    const guest = await newGuest();
    await expect(call(guest, "open_reports")).rejects.toThrow("not_admin");
    await expect(call(guest, "dismiss_report", 1)).rejects.toThrow("not_admin");
    await expect(call(guest, "ban_from_report", 1, 1, "x")).rejects.toThrow("not_admin");
  });

  it("bans someone out of everything at once", async () => {
    const { a, b, room } = await matchedPair();
    const admin = await newAdmin();
    const porch = await publicRoom();
    await enter(b, "Birch", "addr-b");
    await call(b, "join_room", porch);
    await call(a, "report_person", b, room, "Threats");
    const report = await reportOn(admin, b);
    expect(await call(admin, "ban_from_report", report!.id, 7, "Threatening people")).toBe(b);

    await expect(call(b, "send_message", porch, "hi")).rejects.toThrow("not_active");
    await expect(call(b, "find_match", "text", [])).rejects.toThrow("not_active");
    expect((await call<{ ended: boolean }>(a, "room_sync", room, null))!.ended).toBe(true);
    expect((await pool.query("select 1 from room_members where room_id = $1 and user_id = $2", [porch, b])).rows).toEqual([]);
    expect(await enter(await newUser(), "Birch2", "addr-b")).toBe("banned");
    expect(await reportOn(admin, b)).toBeUndefined();
    await expect(call(admin, "ban_from_report", report!.id, 7, "again")).rejects.toThrow("already_resolved");
  });

  it("can ban for good, and can't ban an admin", async () => {
    const { a, b, room } = await matchedPair();
    const admin = await newAdmin();
    await call(a, "report_person", b, room, "x");
    await call(admin, "ban_from_report", (await reportOn(admin, b))!.id, null, "Never again");
    expect((await call<{ ban: { expires_at: null } }>(b, "my_status"))!.ban.expires_at).toBeNull();

    const other = await matchedPair();
    await pool.query("update profiles set is_admin = true where id = $1", [other.b]);
    await call(other.a, "report_person", other.b, other.room, "x");
    await expect(
      call(admin, "ban_from_report", (await reportOn(admin, other.b))!.id, 1, "x"),
    ).rejects.toThrow("not_found");
  });
});

it("cleans up old chat but leaves recent chat alone", async () => {
  const room = await publicRoom();
  const add = (age: string) =>
    pool.query(
      "insert into messages (room_id, author_name, body, created_at) values ($1, 'x', $2::text, now() - $2::text::interval)",
      [room, age],
    );
  await add("31 days");
  await add("29 days");
  await pool.query("select clean_up()");
  const { rows } = await pool.query("select body from messages where room_id = $1 and author_name = 'x'", [room]);
  expect(rows).toEqual([{ body: "29 days" }]);
});

describe("feedback", () => {
  it("is kept for admins, with limits", async () => {
    const [fern, admin] = [await newGuest("Fern"), await newGuest("Warden")];
    await pool.query("update profiles set is_admin = true where id = $1", [admin]);
    expect(await call(fern, "send_feedback", "  Add a dark mode ")).toBe("Fern");
    expect(await call(admin, "recent_feedback")).toEqual(
      expect.arrayContaining([expect.objectContaining({ author_name: "Fern", body: "Add a dark mode" })]),
    );
    await expect(call(fern, "recent_feedback")).rejects.toThrow("not_admin");
    await expect(call(fern, "send_feedback", "   ")).rejects.toThrow("bad_message");
    await expect(call(null, "send_feedback", "hi")).rejects.toThrow("not_active");
    for (let i = 0; i < 2; i++) await call(fern, "send_feedback", "more");
    await expect(call(fern, "send_feedback", "more")).rejects.toThrow("slow_down");
  });
});
