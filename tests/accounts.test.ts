import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { call, matchedPair, newGuest, pool } from "./db";

vi.mock("server-only", () => ({}));
beforeEach(() => pool.query("delete from email_sends"));
afterAll(() => pool.end());

const newEmail = () => `${randomUUID()}@example.com`;
const send = (email: string, hash = "right", ip: string | null = null) => call<string>(null, "start_email_code", email, hash, ip);
const finish = (email: string, hash = "right", current: string | null = null, username: string | null = null, password = username && "hashed") =>
  call<{ result: string; user?: string; guest?: boolean; username?: string }>(null, "finish_email", email, hash, current, randomUUID(), username, password, null);

const newName = () => `u_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
const addAccount = (id: string, username = newName()) =>
  pool.query("insert into accounts (user_id, email, username) values ($1, $2, $3)", [id, newEmail(), username]);

async function member(nickname = "Fern") {
  const id = await newGuest(nickname);
  await addAccount(id);
  return id;
}
async function pairOfMembers() {
  const pair = await matchedPair();
  for (const id of [pair.a, pair.b]) await addAccount(id);
  return pair;
}
type Friends = { friends: { id: string; online: boolean; room: { name: string } | null }[]; requests: { id: string }[]; sent: string[] };
const friendsOf = (id: string) => call<Friends>(id, "my_friends");

describe("email codes", () => {
  it("asks a new person for a username, then only for a new password later", async () => {
    const email = newEmail();
    expect(await send(email)).toBe("ok");
    expect(await finish(email)).toEqual({ result: "new", guest: false });
    const name = newName();
    const { result, user } = await finish(email, "right", null, name);
    expect(result).toBe("ok");
    expect(await call(user!, "my_status")).toMatchObject({ nickname: name, email });
    expect(await finish(email)).toEqual({ result: "wrong" }); // Codes work once.
    await pool.query("delete from email_sends");
    await send(email);
    expect(await finish(email)).toEqual({ result: "known", username: name });
    expect(await finish(email, "right", null, null, "changed")).toEqual({ result: "ok", user });
    expect(await call(null, "start_login", name, name, null)).toEqual({ result: "ok", user, password_hash: "changed" });
    expect(await call(null, "start_login", email, email, null)).toMatchObject({ user });
    expect(await call(user!, "my_status")).not.toHaveProperty("password_hash");
  });

  it("keeps a guest's identity when they register, but not someone else's account", async () => {
    const guest = await newGuest("Ash");
    const [first, second] = [newEmail(), newEmail()];
    await send(first);
    expect(await finish(first, "right", guest)).toEqual({ result: "new", guest: true });
    const name = newName();
    expect(await finish(first, "right", guest, name)).toEqual({ result: "ok", user: guest });
    expect(await call(guest, "my_status")).toMatchObject({ nickname: name });
    await send(second);
    expect(await finish(second, "right", guest)).toEqual({ result: "new", guest: false });
  });

  it("gives a username to one account only, and keeps guests from using it", async () => {
    const name = newName();
    const emails = [newEmail(), newEmail()];
    for (const email of emails) await send(email);
    const results = await Promise.all(emails.map((email) => finish(email, "right", null, name)));
    expect(results.map(({ result }) => result).sort()).toEqual(["ok", "taken"]);
    const loser = emails[results.findIndex(({ result }) => result === "taken")];
    expect((await finish(loser, "right", null, newName())).result).toBe("ok"); // The code still works.

    expect(await call(null, "enter_stroll", randomUUID(), name.toUpperCase(), null)).toBe("taken");
    const { user } = results.find(({ result }) => result === "ok")!;
    expect(await call(null, "enter_stroll", user, "Someone else", null)).toBe("ok");
    expect(await call(user!, "my_status")).toMatchObject({ nickname: name });
  });

  it("stops guessing after five tries and refuses expired codes", async () => {
    const [guessed, late] = [newEmail(), newEmail()];
    await send(guessed);
    for (let i = 0; i < 5; i++) expect((await finish(guessed, "bad")).result).toBe("wrong");
    expect((await finish(guessed)).result).toBe("wrong");
    await send(late);
    await pool.query("update email_codes set expires_at = now() - interval '1 second' where email = $1", [late]);
    expect((await finish(late)).result).toBe("wrong");
  });

  it("limits codes per address, per visitor and per day", async () => {
    const email = newEmail();
    expect(await send(email)).toBe("ok");
    expect(await send(email)).toBe("slow_down");
    for (let i = 0; i < 10; i++) expect(await send(newEmail(), "right", "one-visitor")).toBe("ok");
    expect(await send(newEmail(), "right", "one-visitor")).toBe("slow_down");
    await pool.query("insert into email_sends (email) select 'x' from generate_series(1, 95)");
    expect(await send(newEmail())).toBe("busy");
  });

  it("doesn't let a banned guest register", async () => {
    const guest = await newGuest();
    await pool.query("insert into bans (user_id, reason) values ($1, 'test')", [guest]);
    const email = newEmail();
    await send(email);
    expect(await finish(email, "right", guest)).toEqual({ result: "banned" });
  });
});

describe("passwords", () => {
  it("match only themselves", async () => {
    const { checkPassword, hashPassword } = await import("../src/lib/password");
    const saved = await hashPassword("correct horse");
    expect(saved).not.toContain("horse");
    expect(await hashPassword("correct horse")).not.toBe(saved);
    expect(await checkPassword("correct horse", saved)).toBe(true);
    expect(await checkPassword("Correct horse", saved)).toBe(false);
    for (const nothing of [null, undefined, "", "x.", "."]) expect(await checkPassword("", nothing)).toBe(false);
  });

  it("can only be guessed a few times", async () => {
    const start = async (login: string, ip: string | null = null) =>
      (await call<{ result: string }>(null, "start_login", login, login, ip)).result;
    const name = newName();
    const tries = await Promise.all(Array.from({ length: 12 }, () => start(name)));
    expect(tries.filter((result) => result === "ok")).toHaveLength(10);
    await call(null, "finish_login", name);
    expect(await start(name)).toBe("ok");
    const visitor = randomUUID();
    for (let i = 0; i < 30; i++) expect(await start(newName(), visitor)).toBe("ok");
    expect(await start(newName(), visitor)).toBe("slow_down");
  });
});

describe("friends", () => {
  it("needs a yes from the other person", async () => {
    const { a, b, room } = await pairOfMembers();
    await call(a, "add_friend", b, room);
    expect((await friendsOf(a)).sent).toEqual([b]);
    expect(await friendsOf(b)).toMatchObject({ friends: [], requests: [{ id: a }] });
    await expect(call(a, "accept_friend", b)).rejects.toThrow("not_found");
    await call(b, "accept_friend", a);
    expect((await friendsOf(a)).friends).toMatchObject([{ id: b, online: true, room: null }]);
    await call(a, "remove_friend", b);
    expect((await friendsOf(b)).friends).toEqual([]);
  });

  it("makes friends when both ask, even at the same moment", async () => {
    const { a, b, room } = await pairOfMembers();
    await Promise.all([call(a, "add_friend", b, room), call(b, "add_friend", a, room)]);
    expect((await friendsOf(a)).friends.map((f) => f.id)).toEqual([b]);
  });

  it("is only for registered people who share a room", async () => {
    const guests = await matchedPair();
    await expect(call(guests.a, "add_friend", guests.b, guests.room)).rejects.toThrow("need_account");
    expect(await friendsOf(guests.a)).toBeNull();
    const { a, room } = await pairOfMembers();
    await expect(call(a, "add_friend", await member(), room)).rejects.toThrow("not_found");
    await pool.query("insert into room_members (room_id, user_id) values ($1, $2)", [room, guests.b]);
    await expect(call(a, "add_friend", guests.b, room)).rejects.toThrow("they_are_guest");
  });

  it("ends with a block, and a blocked person's request goes nowhere", async () => {
    const { a, b, room } = await pairOfMembers();
    await call(a, "add_friend", b, room);
    await call(b, "accept_friend", a);
    await call(b, "block_person", a);
    expect((await friendsOf(a)).friends).toEqual([]);
    await call(a, "add_friend", b, room);
    expect((await friendsOf(b)).requests).toEqual([]);
  });
});
