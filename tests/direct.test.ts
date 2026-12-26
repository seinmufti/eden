import { randomUUID } from "node:crypto";
import { afterAll, expect, it, vi } from "vitest";
import { call, matchedPair, newGuest, pool } from "./db";

vi.mock("server-only", () => ({}));
afterAll(() => pool.end());

type Direct = { id: number; mine: boolean; body: string };
const sync = (who: string, other: string, after: number | null = null) => call<Direct[]>(who, "direct_sync", other, after);
const unread = async (who: string) =>
  (await call<{ friends: { unread: number | null }[] }>(who, "my_friends")).friends.map((friend) => friend.unread);

async function friends() {
  const { a, b, room } = await matchedPair();
  await call(a, "add_friend", b, room);
  await call(b, "accept_friend", a);
  return { a, b };
}

it("goes between friends, and is new until it's read", async () => {
  const { a, b } = await friends();
  const first = await call<Direct>(a, "send_direct", b, "  hey \n");
  expect(first).toMatchObject({ mine: true, body: "hey" });
  expect(await unread(b)).toEqual([first.id]);
  expect(await unread(a)).toEqual([null]);
  expect(await sync(b, a)).toMatchObject([{ id: first.id, mine: false, body: "hey" }]);
  expect(await unread(b)).toEqual([null]);
  const answer = await call<Direct>(b, "send_direct", a, "hi!");
  expect(await sync(a, b, first.id)).toMatchObject([{ id: answer.id, mine: false, body: "hi!" }]);
  expect((await sync(a, b)).map(({ body }) => body)).toEqual(["hey", "hi!"]);
});

it("is only for friends, and stays between them", async () => {
  const { a, b } = await friends();
  await call(a, "send_direct", b, "secret");
  const stranger = await newGuest();
  for (const other of [a, b, null, stranger]) {
    await expect(call(stranger, "send_direct", other, "hi")).rejects.toThrow("not_friends");
    await expect(call(stranger, "direct_sync", other, null)).rejects.toThrow("not_friends");
  }
  await call(b, "block_person", a);
  await expect(call(a, "send_direct", b, "please")).rejects.toThrow("not_friends");
  await expect(sync(a, b)).rejects.toThrow("not_friends");
});

it("refuses empty and endless messages, and too many at once", async () => {
  const { a, b } = await friends();
  for (const body of ["", "  \n ", "x".repeat(2001), null]) await expect(call(a, "send_direct", b, body)).rejects.toThrow("bad_message");
  const sends = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => call(a, "send_direct", b, `spam ${i}`)));
  expect(sends.filter(({ status }) => status === "fulfilled").length).toBe(8);
});

it("moves along when a guest logs in to an account, and goes when they stop being friends", async () => {
  const { a: guest, b: friend } = await friends();
  const [session, account] = [randomUUID(), await newGuest()];
  await pool.query("insert into accounts (user_id, email, username) values ($1, $2, $3)", [account, `${randomUUID()}@example.com`, `m${Date.now()}`]);
  await call(null, "start_session", friend, randomUUID(), null);
  await call(null, "start_session", guest, session, null);
  await call(guest, "send_direct", friend, "from the guest");
  await call(null, "start_session", account, randomUUID(), session);
  expect(await sync(account, friend)).toMatchObject([{ mine: true, body: "from the guest" }]);

  await call(friend, "remove_friend", account);
  await call(null, "clean_up");
  const { rows } = await pool.query("select 1 from direct_messages where $1 in (from_id, to_id)", [friend]);
  expect(rows).toEqual([]);
});
