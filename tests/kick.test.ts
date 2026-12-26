import { afterAll, expect, it, vi } from "vitest";
import { call, matchedPair, newGuest, pool, publicRoom } from "./db";

vi.mock("server-only", () => ({}));
afterAll(() => pool.end());

type Vote = { id: number; nickname: string; yes: number; needed: number; may_vote: boolean; mine: boolean | null; result: string | null };
type Sync = { vote: Vote | null; members: { id: string }[] };

async function roomOf(count: number) {
  const room = await publicRoom();
  const people = await Promise.all(Array.from({ length: count }, (_, i) => newGuest(`Person ${i}`)));
  for (const id of people) await call(id, "join_room", room);
  return { room, people };
}
const sync = (who: string, room: string) => call<Sync>(who, "room_sync", room, null);
const later = (room: string, time: string) =>
  pool.query("update kick_votes set created_at = created_at - $2::interval, ends_at = ends_at - $2::interval where room_id = $1", [room, time]);

it("shows to everyone but the person, and kicks them once most agree", async () => {
  const { room, people } = await roomOf(5);
  const [target, a, b, c, d] = people;
  await call(a, "start_kick", room, target);
  expect((await sync(target, room)).vote).toBeNull();
  const vote = (await sync(b, room)).vote!;
  expect(vote).toMatchObject({ nickname: "Person 0", yes: 1, needed: 3, may_vote: true, mine: null, result: null });
  expect((await sync(a, room)).vote).toMatchObject({ mine: true });

  await expect(call(target, "vote_kick", room, vote.id, false)).rejects.toThrow("not_found");
  await call(b, "vote_kick", room, vote.id, false);
  await call(b, "vote_kick", room, vote.id, true); // The first one counts.
  expect(await call(c, "vote_kick", room, vote.id, true)).toBeNull();
  expect((await sync(b, room)).vote).toMatchObject({ yes: 2, mine: false, result: null });
  expect(await call(d, "vote_kick", room, vote.id, true)).toBe(target);

  const after = await sync(b, room);
  expect(after.vote).toMatchObject({ yes: 3, result: "kicked" });
  expect(after.members.map(({ id }) => id)).not.toContain(target);
  await expect(sync(target, room)).rejects.toThrow("not_member");
  await expect(call(target, "send_message", room, "hey")).rejects.toThrow("not_member");
  await expect(call(target, "join_room", room)).rejects.toThrow("kicked");
  await call(target, "join_room", await publicRoom()); // Other rooms are fine.
  await later(room, "9 minutes");
  await expect(call(target, "join_room", room)).rejects.toThrow("kicked");
  await later(room, "2 minutes");
  await call(target, "join_room", room);
});

it("ends as soon as enough people want to keep them, or when time is up", async () => {
  const { room, people } = await roomOf(5);
  const [target, a, b, c] = people;
  await call(a, "start_kick", room, target);
  const { id } = (await sync(a, room)).vote!;
  await call(b, "vote_kick", room, id, false);
  expect((await sync(a, room)).vote!.result).toBeNull();
  await call(c, "vote_kick", room, id, false);
  expect((await sync(a, room)).vote!.result).toBe("stays");
  await later(room, "6 seconds");
  expect((await sync(a, room)).vote).toBeNull();

  await call(b, "start_kick", room, a);
  const second = (await sync(b, room)).vote!;
  await later(room, "31 seconds");
  expect((await sync(b, room)).vote!.result).toBe("stays");
  await expect(call(c, "vote_kick", room, second.id, true)).rejects.toThrow("not_found");
  await call(a, "join_room", room);
});

it("needs three people, one vote at a time, and a break in between", async () => {
  const { room, people } = await roomOf(2);
  const [a, b] = people;
  await expect(call(a, "start_kick", room, b)).rejects.toThrow("few_people");
  await expect(call(a, "start_kick", room, a)).rejects.toThrow("not_found");
  const [c, d] = [await newGuest("Cedar"), await newGuest("Dune")];
  await expect(call(c, "start_kick", room, b)).rejects.toThrow("not_member");
  await expect(call(a, "start_kick", room, c)).rejects.toThrow("not_found");
  for (const id of [c, d]) await call(id, "join_room", room);
  await call(a, "start_kick", room, b);
  await expect(call(c, "start_kick", room, d)).rejects.toThrow("vote_wait");
  await later(room, "40 seconds");
  await expect(call(a, "start_kick", room, c)).rejects.toThrow("vote_wait"); // Not twice from the same person.
  await expect(call(c, "start_kick", room, b)).rejects.toThrow("vote_wait"); // Nor about them.
  await call(c, "start_kick", room, d);
  await later(room, "3 minutes");
  await call(a, "start_kick", room, b);
});

it("doesn't let one person decide, even after the others leave, or people who came for it", async () => {
  const { room, people } = await roomOf(4);
  const [target, a, b, c] = people;
  await call(a, "start_kick", room, target);
  const { id } = (await sync(a, room)).vote!;
  const late = await newGuest("Late");
  await call(late, "join_room", room);
  expect((await sync(late, room)).vote).toMatchObject({ may_vote: false, needed: 2 });
  await expect(call(late, "vote_kick", room, id, true)).rejects.toThrow("not_found");
  await call(a, "leave_room", room);
  await call(c, "leave_room", room);
  expect(await call(b, "vote_kick", room, id, true)).toBeNull();
  expect((await sync(target, room)).members.map((m) => m.id)).toContain(target);
});

it("is only for public rooms", async () => {
  const { a, b, room } = await matchedPair();
  await expect(call(a, "start_kick", room, b)).rejects.toThrow("not_found");
  expect((await sync(a, room)).vote).toBeNull();
});

it("counts votes that arrive together once each", async () => {
  const { room, people } = await roomOf(8);
  const [target, a, ...rest] = people;
  await call(a, "start_kick", room, target);
  const { id } = (await sync(a, room)).vote!;
  const results = await Promise.allSettled(rest.map((who) => call(who, "vote_kick", room, id, true)));
  expect(results.filter((r) => r.status === "fulfilled" && r.value === target)).toHaveLength(1);
});

it("keeps mentions and replies working beside a vote", async () => {
  const { room, people } = await roomOf(3);
  const [target, a, b] = people;
  await call(a, "start_kick", room, target);
  const first = await call<{ id: number }>(b, "send_message", room, "hello");
  await call(a, "send_message", room, "hey @Person 2", [b], first.id);
  const { vote, messages } = await call<Sync & { messages: { mentions: { id: string }[]; reply: { id: number } | null }[] }>(b, "room_sync", room, null);
  expect(vote).not.toBeNull();
  expect(messages.at(-1)).toMatchObject({ mentions: [{ id: b }], reply: { id: first.id } });
});
