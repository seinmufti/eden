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
    const visitor = () => send(newEmail(), "right", "one-visitor");
    const hourLater = () => pool.query("update email_sends set sent_at = sent_at - interval '61 minutes'");
    for (let hour = 0; hour < 2; hour++) {
      for (let i = 0; i < 5; i++) expect(await visitor()).toBe("ok");
      expect(await visitor()).toBe("slow_down");
      await hourLater();
    }
    expect(await visitor()).toBe("slow_down"); // Ten is all for one day.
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

  it("can't be used to lock someone out from another network", async () => {
    const name = newName();
    const start = async (ip: string) => (await call<{ result: string }>(null, "start_login", name, name, ip)).result;
    for (let i = 0; i < 10; i++) expect(await start("stranger")).toBe("ok");
    expect(await start("stranger")).toBe("slow_down");
    expect(await start("home")).toBe("ok");
    await call(null, "finish_login", name, "home");
    expect(await start("stranger")).toBe("slow_down"); // Someone else getting in doesn't help them.
  });
});

describe("sessions", () => {
  const whose = (hash: string) => call<string | null>(null, "session_user_id", hash);
  const start = async (user: string, old: string | null = null) => {
    const hash = randomUUID();
    await call(null, "start_session", user, hash, old);
    return hash;
  };

  it("end on their own when logging out, and replace the one before", async () => {
    const user = await newGuest();
    const [first, other] = [await start(user), await start(user)];
    expect(await whose(first)).toBe(user);
    const second = await start(user, first);
    expect(await whose(first)).toBeNull();
    await call(null, "end_session", second);
    expect(await whose(second)).toBeNull();
    expect(await whose(other)).toBe(user);
    expect(await whose("made up")).toBeNull();
  });

  it("all end with a new password, but not with a wrong code", async () => {
    const email = newEmail();
    const name = newName();
    const guest = await newGuest();
    const before = await start(guest);
    await send(email);
    await finish(email, "right", guest, name);
    expect(await whose(before)).toBeNull(); // Whoever copied the guest's cookie doesn't get the account.
    const stolen = await start(guest);
    await pool.query("delete from email_sends");
    await send(email);
    await finish(email, "bad", null, null, "changed");
    await finish(email); // Only looks at the code.
    expect(await whose(stolen)).toBe(guest);
    expect((await finish(email, "right", null, null, "changed")).result).toBe("ok");
    expect(await whose(stolen)).toBeNull();
  });

  it("end after 90 days without use, or a year", async () => {
    const user = await newGuest();
    const [idle, used, old] = [await start(user), await start(user), await start(user)];
    const age = (hash: string, column: string, by: string) =>
      pool.query(`update sessions set ${column} = now() - $2::interval where token_hash = $1`, [hash, by]);
    await age(idle, "last_used", "91 days");
    await age(used, "last_used", "89 days");
    await age(old, "created_at", "366 days");
    expect(await whose(idle)).toBeNull();
    expect(await whose(old)).toBeNull();
    expect(await whose(used)).toBe(user);
    await call(null, "clean_up");
    const { rows } = await pool.query("select token_hash from sessions where user_id = $1 and last_used > now() - interval '1 minute'", [user]);
    expect(rows).toEqual([{ token_hash: used }]); // Using it keeps it going.
  });
});

describe("lookalike names", () => {
  it("can't be used by guests, but ordinary names can", async () => {
    const name = "pablo_1x";
    await addAccount(await newGuest(), name);
    const enter = (nickname: string) => call<string>(null, "enter_stroll", randomUUID(), nickname, null);
    // Cyrillic, capitals, accents, digits, dots and spaces.
    for (const fake of ["раblо_1x", "РАВLО_1Х", "Páblo_1x", "pabIo_lx", "pabl0 1x.", "p.a.b.l.o.1.x"]) expect(await enter(fake), fake).toBe("taken");
    for (const fine of ["Pablo", "حسین", "小明", "Фёдор", "..a", "pablo_1xy"]) expect(await enter(fine), fine).toBe("ok");
  });

  it("don't stop someone from registering a username close to another", async () => {
    const email = newEmail();
    await addAccount(await newGuest(), "bill_w0w");
    await send(email);
    expect((await finish(email, "right", null, "bi11_wow")).result).toBe("ok");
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
