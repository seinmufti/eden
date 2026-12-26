import { afterAll, describe, expect, it, vi } from "vitest";
import { call, matchedPair, newGuest, newUser, pool, publicRoom } from "./db";

vi.mock("server-only", () => ({}));
afterAll(() => pool.end());

type Sync = { messages: { id: number; body: string; author_name: string }[]; ended: boolean; members: { id: string; nickname: string }[] };
const goStale = (room: string, user: string) =>
  pool.query("update room_members set last_seen = now() - interval '10 minutes' where room_id = $1 and user_id = $2", [room, user]);

describe("chat", () => {
  it("delivers a message to others in the room", async () => {
    const room = await publicRoom();
    const [a, b] = [await newGuest("Ash"), await newGuest("Birch")];
    await call(a, "join_room", room);
    await call(b, "join_room", room);
    await call(a, "send_message", room, "  hello there \n");
    const { messages } = await call<Sync>(b, "room_sync", room, null);
    expect(messages.at(-1)).toMatchObject({ body: "hello there", author_name: "Ash" });
    expect((await call<Sync>(b, "room_sync", room, messages.at(-1)!.id)).messages).toEqual([]);
  });

  it("refuses people who aren't in the room, haven't entered, or send nothing", async () => {
    const room = await publicRoom();
    const guest = await newGuest();
    await expect(call(guest, "send_message", room, "hi")).rejects.toThrow("not_member");
    await expect(call(guest, "room_sync", room, null)).rejects.toThrow("not_member");
    await expect(call(await newUser(), "join_room", room)).rejects.toThrow("not_active");
    await call(guest, "join_room", room);
    for (const body of ["", "  \n ", "x".repeat(2001), null]) {
      await expect(call(guest, "send_message", room, body)).rejects.toThrow("bad_message");
    }
  });

  it("never skips a message while many people send at once", async () => {
    const { a, b, room } = await matchedPair();
    const others = await Promise.all(Array.from({ length: 8 }, () => newGuest()));
    for (const other of others) {
      await pool.query("insert into room_members (room_id, user_id) values ($1, $2)", [room, other]);
    }
    const senders = [a, ...others];
    let sending = true;
    const sent = Promise.all(
      senders.flatMap((who) => Array.from({ length: 6 }, (_, i) => call(who, "send_message", room, `m${i}`))),
    ).finally(() => (sending = false));
    const seen: number[] = [];
    const read = async () => {
      const { messages } = await call<Sync>(b, "room_sync", room, seen.at(-1) ?? 0);
      seen.push(...messages.map((message) => message.id));
    };
    while (sending) await read();
    await sent;
    await read();
    expect(new Set(seen).size).toBe(54);
    expect(seen.length).toBe(54);
  });

  it("holds the rate limit even against parallel sends", async () => {
    const room = await publicRoom();
    const guest = await newGuest();
    await call(guest, "join_room", room);
    const sends = await Promise.allSettled(
      Array.from({ length: 20 }, (_, i) => call(guest, "send_message", room, `spam ${i}`)),
    );
    expect(sends.filter((s) => s.status === "fulfilled").length).toBe(8);
  });
});

describe("typing", () => {
  it("shows while someone types and stops when they send, clear the box or go quiet", async () => {
    const { a, b, room } = await matchedPair();
    const typing = async () =>
      (await call<{ members: { id: string; typing: boolean }[] }>(b, "room_sync", room, null)).members.find((m) => m.id === a)!.typing;
    expect(await typing()).toBe(false);
    await call(a, "set_typing", room, true);
    expect(await typing()).toBe(true);
    await call(a, "send_message", room, "hi");
    expect(await typing()).toBe(false);
    await call(a, "set_typing", room, true);
    await call(a, "set_typing", room, false);
    expect(await typing()).toBe(false);
    await call(a, "set_typing", room, true);
    await pool.query("update room_members set typing_until = typing_until - interval '7 seconds' where room_id = $1 and user_id = $2", [room, a]);
    expect(await typing()).toBe(false);
  });
});

describe("room limit", () => {
  it("lets in ten people even when more arrive at once, and frees places", async () => {
    const { rows } = await pool.query("insert into rooms (kind, name) values ('public', 'Tiny Test Room') returning id");
    const room = rows[0].id as string;
    try {
      const guests = await Promise.all(Array.from({ length: 13 }, () => newGuest()));
      const joins = await Promise.allSettled(guests.map((guest) => call(guest, "join_room", room)));
      const inside = guests.filter((_, i) => joins[i].status === "fulfilled");
      const outside = guests.filter((_, i) => joins[i].status === "rejected");
      expect(inside.length).toBe(10);
      const listed = (await call<{ id: string; people: number; limit: number }[]>(outside[0], "list_rooms")).find((r) => r.id === room);
      expect(listed).toMatchObject({ people: 10, limit: 10 });
      await call(inside[0], "join_room", room); // Already in, so still welcome.
      await expect(call(outside[0], "join_room", room)).rejects.toThrow("full");
      await call(inside[0], "leave_room", room);
      await call(outside[0], "join_room", room);
      await goStale(room, inside[1]);
      await call(outside[1], "join_room", room);
    } finally {
      await pool.query("delete from rooms where id = $1", [room]);
    }
  });
});

describe("presence", () => {
  it("lists who is here and drops people whose tab vanished", async () => {
    const room = await publicRoom();
    const [a, b] = [await newGuest("Ash"), await newGuest("Birch")];
    await call(a, "join_room", room);
    await call(b, "join_room", room);
    const ids = async () => (await call<Sync>(a, "room_sync", room, null))!.members.map((m) => m.id);
    expect(await ids()).toEqual(expect.arrayContaining([a, b]));
    await goStale(room, b);
    expect(await ids()).not.toContain(b);
    await expect(call(b, "room_sync", room, null)).rejects.toThrow("not_member");
  });

  it("ends a match when one person leaves or vanishes", async () => {
    const left = await matchedPair();
    await call(left.a, "leave_room", left.room);
    expect((await call<Sync>(left.b, "room_sync", left.room, null))!.ended).toBe(true);
    await expect(call(left.b, "send_message", left.room, "hello?")).rejects.toThrow("ended");

    const vanished = await matchedPair();
    await goStale(vanished.room, vanished.a);
    expect((await call<Sync>(vanished.b, "room_sync", vanished.room, null))!.ended).toBe(true);
  });

  it("doesn't let an outsider join or end a match", async () => {
    const { a, room } = await matchedPair();
    const outsider = await newGuest();
    await expect(call(outsider, "join_room", room)).rejects.toThrow("not_found");
    await expect(call(outsider, "room_sync", room, null)).rejects.toThrow("not_member");
    await expect(call(outsider, "send_message", room, "hi")).rejects.toThrow("not_member");
    await call(outsider, "leave_room", room);
    expect((await call<Sync>(a, "room_sync", room, null))!.ended).toBe(false);
  });
});

describe("voice", () => {
  it("works in the public voice room and not in the public chat", async () => {
    const guest = await newGuest("Ash");
    const { rows } = await pool.query("select id, voice from rooms where name in ('Public voice', 'Public chat') order by voice desc");
    for (const { id } of rows) await call(guest, "join_room", id);
    expect(await call(guest, "voice_access", rows[0].id)).toMatchObject({ nickname: "Ash" });
    expect(await call(guest, "voice_access", rows[1].id)).toBeNull();
  });

  it("is only for members of a live voice room", async () => {
    const voice = await matchedPair("voice");
    const text = await matchedPair("text");
    expect(await call(voice.a, "voice_access", voice.room)).toMatchObject({ nickname: "Ash" });
    expect(await call(await newGuest(), "voice_access", voice.room)).toBeNull();
    expect(await call(text.a, "voice_access", text.room)).toBeNull();
    await call(voice.b, "leave_room", voice.room);
    expect(await call(voice.a, "voice_access", voice.room)).toBeNull();
  });
});

describe("live now", () => {
  it("counts everyone once, names people in rooms and leaves out those you blocked", async () => {
    type Live = { online: number; rooms: { id: string; people: number; names: string[] }[] };
    const { rows } = await pool.query("insert into rooms (kind, name) values ('public', 'Live Test Room') returning id");
    const room = rows[0].id as string;
    try {
      const [me, b, c, gone] = [await newGuest("Ash"), await newGuest("Birch"), await newGuest("Cedar"), await newGuest("Dill")];
      await pool.query("update profiles set last_seen = now() - interval '1 hour' where id = any($1)", [[me, b, c, gone]]);
      const count = async () => Number((await call<Live>(me, "live_now")).online);
      const before = await count(); // Includes me from now on.
      for (const id of [b, c, gone]) await call(id, "join_room", room);
      await goStale(room, gone);
      expect(await count()).toBe(before + 2);
      expect(Number(await call(null, "online_count"))).toBe(before + 2); // Works without entering.
      await call(b, "live_now");
      expect(await count()).toBe(before + 2);
      await call(me, "block_person", c);
      const seen = (await call<Live>(me, "live_now")).rooms.find((r) => r.id === room);
      expect(seen).toMatchObject({ people: 2, names: ["Birch"] });
    } finally {
      await pool.query("delete from rooms where id = $1", [room]);
    }
  });
});
