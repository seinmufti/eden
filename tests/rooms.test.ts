import { afterAll, describe, expect, it } from "vitest";
import { call, canListen, matchedPair, newGuest, newUser, pool, publicRoom } from "./db";

afterAll(() => pool.end());

type Ping = { ended: boolean; members: { id: string; nickname: string }[] };
const goStale = (room: string, user: string) =>
  pool.query("update room_members set last_seen = now() - interval '10 minutes' where room_id = $1 and user_id = $2", [room, user]);

describe("chat", () => {
  it("delivers a message to others in the room", async () => {
    const room = await publicRoom();
    const [a, b] = [await newGuest("Ash"), await newGuest("Birch")];
    await call(a, "join_room", room);
    await call(b, "join_room", room);
    await call(a, "send_message", room, "  hello there \n");
    const history = (await call<{ body: string; author_name: string }[]>(b, "room_history", room))!;
    expect(history.at(-1)).toMatchObject({ body: "hello there", author_name: "Ash" });
  });

  it("refuses people who aren't in the room, haven't entered, or send nothing", async () => {
    const room = await publicRoom();
    const guest = await newGuest();
    await expect(call(guest, "send_message", room, "hi")).rejects.toThrow("not_member");
    await expect(call(guest, "room_history", room)).rejects.toThrow("not_member");
    await expect(call(await newUser(), "join_room", room)).rejects.toThrow("not_active");
    await call(guest, "join_room", room);
    for (const body of ["", "  \n ", "x".repeat(2001), null]) {
      await expect(call(guest, "send_message", room, body)).rejects.toThrow("bad_message");
    }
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

describe("presence", () => {
  it("lists who is here and drops people whose tab vanished", async () => {
    const room = await publicRoom();
    const [a, b] = [await newGuest("Ash"), await newGuest("Birch")];
    await call(a, "join_room", room);
    await call(b, "join_room", room);
    const ids = async () => (await call<Ping>(a, "room_ping", room))!.members.map((m) => m.id);
    expect(await ids()).toEqual(expect.arrayContaining([a, b]));
    await goStale(room, b);
    expect(await ids()).not.toContain(b);
    await expect(call(b, "room_ping", room)).rejects.toThrow("not_member");
  });

  it("ends a match when one person leaves or vanishes", async () => {
    const left = await matchedPair();
    await call(left.a, "leave_room", left.room);
    expect((await call<Ping>(left.b, "room_ping", left.room))!.ended).toBe(true);
    await expect(call(left.b, "send_message", left.room, "hello?")).rejects.toThrow("ended");

    const vanished = await matchedPair();
    await goStale(vanished.room, vanished.a);
    expect((await call<Ping>(vanished.b, "room_ping", vanished.room))!.ended).toBe(true);
  });

  it("doesn't let an outsider join or end a match", async () => {
    const { a, room } = await matchedPair();
    const outsider = await newGuest();
    await expect(call(outsider, "join_room", room)).rejects.toThrow("not_found");
    await call(outsider, "leave_room", room);
    expect((await call<Ping>(a, "room_ping", room))!.ended).toBe(false);
  });
});

describe("live channels", () => {
  it("only open to the people they are for", async () => {
    const { a, room } = await matchedPair();
    const outsider = await newGuest();
    expect(await canListen(a, `room:${room}`)).toBe(true);
    expect(await canListen(outsider, `room:${room}`)).toBe(false);
    expect(await canListen(a, `user:${a}`)).toBe(true);
    expect(await canListen(outsider, `user:${a}`)).toBe(false);
  });
});

describe("voice", () => {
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
