import { afterAll, describe, expect, it } from "vitest";
import { as, enter, newGuest, newUser, pool } from "./db";

afterAll(() => pool.end());

const ban = (user: string, expires: string | null, ipHash: string | null = null) =>
  pool.query(
    `insert into bans (user_id, reason, expires_at, ip_hash, ip_expires_at)
     values ($1, 'test', now() + $2::interval, $3::text,
             case when $3::text is null then null else now() + interval '1 day' end)`,
    [user, expires, ipHash],
  );

async function privateMatch() {
  const [a, b] = [await newGuest("Ash"), await newGuest("Birch")];
  const { rows } = await pool.query(
    "insert into rooms (kind, match_mode) values ('match', 'text') returning id",
  );
  const room = rows[0].id as string;
  await pool.query("insert into room_members (room_id, user_id) values ($1, $2), ($1, $3)", [room, a, b]);
  await pool.query(
    "insert into messages (room_id, user_id, author_name, body) values ($1, $2, 'Ash', 'hi')",
    [room, a],
  );
  return { a, b, room };
}

describe("age gate", () => {
  it("shows nothing to someone who has not entered", async () => {
    const user = await newUser();
    expect(await as(user, "select * from rooms")).toEqual([]);
    expect((await as(user, "select my_status() as s"))[0].s).toBeNull();
  });

  it("opens public rooms after entry", async () => {
    const guest = await newGuest("Moss");
    expect((await as(guest, "select * from rooms where kind = 'public'")).length).toBe(6);
    expect((await as(guest, "select my_status() as s"))[0].s).toMatchObject({
      nickname: "Moss",
      ban: null,
    });
  });

  it("cannot be skipped from the browser", async () => {
    const user = await newUser();
    await expect(as(user, "select enter_eden($1, 'Sneaky', null)", [user])).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      as(user, "insert into profiles (id, nickname, age_confirmed_at) values ($1, 'Sneaky', now())", [user]),
    ).rejects.toThrow(/permission denied/);
  });

  it("rejects bad nicknames", async () => {
    const user = await newUser();
    for (const name of ["a", " padded ", "x".repeat(25)]) {
      await expect(enter(user, name)).rejects.toThrow(/check constraint/);
    }
  });
});

describe("bans", () => {
  it("cut off access at once and explain why", async () => {
    const guest = await newGuest();
    await ban(guest, "1 day");
    expect(await as(guest, "select * from rooms")).toEqual([]);
    expect((await as(guest, "select my_status() as s"))[0].s.ban.reason).toBe("test");
    expect(await enter(guest)).toBe("banned");
  });

  it("can be permanent", async () => {
    const guest = await newGuest();
    await ban(guest, null);
    expect(await as(guest, "select * from rooms")).toEqual([]);
  });

  it("lapse when they expire", async () => {
    const guest = await newGuest();
    await ban(guest, "-1 minute");
    expect((await as(guest, "select * from rooms")).length).toBeGreaterThan(0);
    expect(await enter(guest)).toBe("ok");
  });

  it("cover a new guest on the same address, but not guests without one", async () => {
    await ban(await newGuest(), "1 day", "hash-1");
    expect(await enter(await newUser(), "Again", "hash-1")).toBe("banned");
    expect(await enter(await newUser(), "Other", "hash-2")).toBe("ok");
    expect(await enter(await newUser(), "NoAddress", null)).toBe("ok");
  });
});

describe("privacy", () => {
  it("lets both people in a match read it", async () => {
    const { a, b, room } = await privateMatch();
    for (const user of [a, b]) {
      expect((await as(user, "select body from messages where room_id = $1", [room])).length).toBe(1);
      expect((await as(user, "select * from room_members where room_id = $1", [room])).length).toBe(2);
    }
  });

  it("hides a match from everyone else", async () => {
    const { a, room } = await privateMatch();
    const outsider = await newGuest();
    expect(await as(outsider, "select * from rooms where id = $1", [room])).toEqual([]);
    expect(await as(outsider, "select * from messages where room_id = $1", [room])).toEqual([]);
    expect(await as(outsider, "select * from room_members where room_id = $1", [room])).toEqual([]);
    expect(await as(outsider, "select id from profiles where id = $1", [a])).toEqual([]);
  });

  it("never exposes private columns or tables", async () => {
    const guest = await newGuest();
    await expect(as(guest, "select is_admin from profiles")).rejects.toThrow(/permission denied/);
    for (const table of ["bans", "reports", "entry_ips", "match_queue"]) {
      await expect(as(guest, `select * from ${table}`)).rejects.toThrow(/permission denied/);
    }
  });

  it("allows no direct writes and nothing at all when signed out", async () => {
    const { rows } = await pool.query(`
      select r.rolname, c.relname, p.priv
      from pg_class c
      cross join (values ('anon'), ('authenticated')) r(rolname)
      cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) p(priv)
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
        and has_table_privilege(r.rolname, c.oid, p.priv)
        and not (r.rolname = 'authenticated' and p.priv = 'SELECT')`);
    expect(rows).toEqual([]);
    await expect(as(await newGuest(), "select my_status()", [], "anon")).rejects.toThrow(
      /permission denied/,
    );
  });
});
