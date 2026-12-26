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
type Friends = { guest: boolean; friends: { id: string; guest: boolean; online: boolean; room: { name: string } | null }[]; requests: { id: string }[]; sent: string[] };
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

  it("tells the people in a room how they stand", async () => {
    const { a, b, room } = await matchedPair();
    const sees = async (who: string, other: string) =>
      (await call<{ members: { id: string; friendship: string | null }[] }>(who, "room_sync", room, null)).members.find(({ id }) => id === other)!.friendship;
    expect(await sees(a, b)).toBeNull();
    await call(a, "add_friend", b, room);
    expect([await sees(a, b), await sees(b, a)]).toEqual(["sent", "asked"]);
    await call(b, "accept_friend", a);
    expect([await sees(a, b), await sees(b, a), await sees(a, a)]).toEqual(["friends", "friends", null]);
  });

  it("makes friends when both ask, even at the same moment", async () => {
    const { a, b, room } = await pairOfMembers();
    await Promise.all([call(a, "add_friend", b, room), call(b, "add_friend", a, room)]);
    expect((await friendsOf(a)).friends.map((f) => f.id)).toEqual([b]);
  });

  it("is only for people who share a room", async () => {
    const { a, room } = await pairOfMembers();
    await expect(call(a, "add_friend", await member(), room)).rejects.toThrow("not_found");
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

describe("guests with friends", () => {
  const start = async (user: string, old: string | null = null) => {
    const hash = randomUUID();
    await call(null, "start_session", user, hash, old);
    return hash;
  };
  /** A guest with a session, and someone with an account who is their friend. */
  async function guestWithFriend() {
    const { a: guest, b: friend, room } = await matchedPair();
    await addAccount(friend);
    const session = await start(guest);
    await call(guest, "add_friend", friend, room);
    await call(friend, "accept_friend", guest);
    return { guest, friend, room, session };
  }
  const idsOf = async (id: string) => (await friendsOf(id)).friends.map((f) => f.id);

  it("can ask and be asked, and are marked as guests", async () => {
    const { guest, friend } = await guestWithFriend();
    expect(await friendsOf(guest)).toMatchObject({ guest: true, friends: [{ id: friend, guest: false }] });
    expect(await friendsOf(friend)).toMatchObject({ guest: false, friends: [{ id: guest, guest: true }] });
  });

  it("can have only 10 requests waiting, and people with an account 30", async () => {
    const guest = await newGuest();
    const { rows } = await pool.query("insert into rooms (kind, match_mode) values ('match', 'text') returning id");
    const room = rows[0].id as string;
    const others = await Promise.all(Array.from({ length: 31 }, () => newGuest()));
    await pool.query("insert into room_members (room_id, user_id) select $1, unnest($2::uuid[])", [room, [guest, ...others]]);
    for (const other of others.slice(0, 10)) await call(guest, "add_friend", other, room);
    await expect(call(guest, "add_friend", others[10], room)).rejects.toThrow("many_requests");
    await addAccount(guest);
    for (const other of others.slice(10, 30)) await call(guest, "add_friend", other, room);
    await expect(call(guest, "add_friend", others[30], room)).rejects.toThrow("many_requests");
  });

  it("keep them when they register", async () => {
    const { guest, friend, session } = await guestWithFriend();
    const email = newEmail();
    await send(email);
    expect(await finish(email, "right", guest, newName())).toMatchObject({ result: "ok", user: guest });
    await start(guest, session);
    await call(null, "clean_up");
    expect(await friendsOf(friend)).toMatchObject({ friends: [{ id: guest, guest: false }] });
  });

  it("take them along to an account they already had", async () => {
    const { guest, friend, room, session } = await guestWithFriend();
    const [account, asked, blocked] = [await member(), await newGuest(), await newGuest()];
    await start(asked);
    await start(blocked);
    await pool.query("insert into room_members (room_id, user_id) select $1, unnest($2::uuid[])", [room, [account, asked, blocked]]);
    await call(account, "add_friend", friend, room); // Not answered yet, but the guest's friendship was.
    await call(guest, "add_friend", account, room); // Nobody befriends themselves.
    await call(asked, "add_friend", guest, room);
    await call(blocked, "add_friend", guest, room);
    await call(account, "block_person", blocked);
    await start(account, session);
    expect(await friendsOf(account)).toMatchObject({ friends: [{ id: friend }], requests: [{ id: asked }], sent: [] });
    expect(await idsOf(friend)).toEqual([account]);
    expect((await friendsOf(blocked)).sent).toEqual([]);
  });

  it("don't mix with the friends of the account that was open before", async () => {
    const { guest, friend } = await guestWithFriend();
    const [open, other] = [await start(friend), await member()];
    await start(other, open);
    expect(await idsOf(other)).toEqual([]);
    expect(await idsOf(friend)).toEqual([guest]);
  });

  it("lose them when they log out or stay away too long, but accounts don't", async () => {
    const first = await guestWithFriend();
    await call(null, "end_session", await start(first.friend));
    await call(null, "clean_up");
    expect(await idsOf(first.friend)).toEqual([first.guest]);
    await call(null, "end_session", first.session);
    expect(await idsOf(first.friend)).toEqual([]);
    const second = await guestWithFriend();
    await pool.query("update sessions set last_used = now() - interval '91 days' where token_hash = $1", [second.session]);
    await call(null, "clean_up");
    expect(await idsOf(second.friend)).toEqual([]);
  });
});
