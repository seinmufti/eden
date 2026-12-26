import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { call, enter, newGuest, newUser, pool } from "./db";

vi.mock("server-only", () => ({}));
afterAll(() => pool.end());
beforeEach(() => pool.query("update profiles set created_at = now() - interval '1 hour'"));

type Status = { nickname: string; ban: { reason: string } | null } | null;

const ban = (user: string, expires: string | null, ipHash: string | null = null) =>
  pool.query(
    `insert into bans (user_id, reason, expires_at, ip_hash, ip_expires_at)
     values ($1, 'test', now() + $2::interval, $3::text,
             case when $3::text is null then null else now() + interval '1 day' end)`,
    [user, expires, ipHash],
  );

describe("age gate", () => {
  it("shows nothing to someone who has not entered", async () => {
    for (const user of [await newUser(), null]) {
      await expect(call(user, "list_rooms")).rejects.toThrow("not_active");
      expect(await call(user, "my_status")).toBeNull();
    }
  });

  it("opens the rooms after entry", async () => {
    const user = await newUser();
    expect(await enter(user, "Moss")).toBe("ok");
    const rooms = await call<{ name: string; voice: boolean; limit: number }[]>(user, "list_rooms");
    expect(rooms).toContainEqual(expect.objectContaining({ name: "Public voice", voice: true, limit: 10 }));
    expect(rooms).toContainEqual(expect.objectContaining({ name: "Public chat", voice: false, limit: 10 }));
    expect(rooms.map(({ name }) => name)).not.toContain("The Porch");
    expect(await call<Status>(user, "my_status")).toMatchObject({ nickname: "Moss", ban: null });
  });

  it("rejects bad nicknames", async () => {
    for (const name of ["a", " padded ", "x".repeat(25)]) {
      await expect(enter(await newUser(), name)).rejects.toThrow(/check constraint/);
    }
  });

  it("slows a flood of new guests, but not people already in", async () => {
    const regular = await newGuest();
    await pool.query(
      "insert into profiles (id, nickname, age_confirmed_at) select gen_random_uuid(), 'Bot', now() from generate_series(1, 120)",
    );
    expect(await enter(await newUser())).toBe("busy");
    expect(await enter(regular, "Renamed")).toBe("ok");
  });

  it("lets ten new guests in from one network, without affecting others", async () => {
    const arrive = async (from: string) => enter(await newUser(), "Fern", from);
    const results = await Promise.all(Array.from({ length: 14 }, () => arrive("flood")));
    expect(results.filter((result) => result === "ok")).toHaveLength(10);
    expect(await arrive("flood")).toBe("slow_down");
    expect(await arrive("elsewhere")).toBe("ok");
  });
});

describe("identity", () => {
  it("never carries over to the next request on the same connection", async () => {
    const guest = await newGuest("Moss");
    await Promise.all(Array.from({ length: 20 }, () => call(guest, "my_status")));
    const after = await Promise.all(Array.from({ length: 20 }, () => call(null, "my_status")));
    expect(after.every((status) => status === null)).toBe(true);
  });
});

describe("bans", () => {
  it("cut off access at once and explain why", async () => {
    const guest = await newGuest();
    await ban(guest, "1 day");
    await expect(call(guest, "list_rooms")).rejects.toThrow("not_active");
    expect((await call<Status>(guest, "my_status"))!.ban!.reason).toBe("test");
    expect(await enter(guest)).toBe("banned");
  });

  it("can be permanent", async () => {
    const guest = await newGuest();
    await ban(guest, null);
    await expect(call(guest, "list_rooms")).rejects.toThrow("not_active");
  });

  it("lapse when they expire", async () => {
    const guest = await newGuest();
    await ban(guest, "-1 minute");
    await call(guest, "list_rooms");
    expect(await enter(guest)).toBe("ok");
  });

  it("cover a new guest on the same address, but not guests without one", async () => {
    await ban(await newGuest(), "1 day", "hash-1");
    expect(await enter(await newUser(), "Again", "hash-1")).toBe("banned");
    expect(await enter(await newUser(), "Other", "hash-2")).toBe("ok");
    expect(await enter(await newUser(), "NoAddress", null)).toBe("ok");
  });
});
