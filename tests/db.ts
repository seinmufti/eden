import { randomUUID } from "node:crypto";
import { Pool, type QueryResultRow } from "pg";
import { inject } from "vitest";

export const pool = new Pool({ connectionString: inject("databaseUrl"), max: 10 });

/** Runs one query the way a signed-in browser would. */
export async function as<T extends QueryResultRow>(
  userId: string,
  sql: string,
  params: unknown[] = [],
  role: "authenticated" | "anon" = "authenticated",
) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: userId, role }),
    ]);
    await client.query(`set local role ${role}`);
    const result = await client.query<T>(sql, params);
    await client.query("commit");
    return result.rows;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

export async function newUser() {
  const id = randomUUID();
  await pool.query("insert into auth.users (id) values ($1)", [id]);
  return id;
}

export async function enter(id: string, nickname = "Fern", ipHash: string | null = null) {
  const { rows } = await pool.query("select public.enter_eden($1, $2, $3) as result", [
    id,
    nickname,
    ipHash,
  ]);
  return rows[0].result as string;
}

export async function newGuest(nickname?: string) {
  const id = await newUser();
  await enter(id, nickname);
  return id;
}

/** Calls a database function the way the app does. */
export async function call<T = unknown>(user: string, fn: string, ...args: unknown[]) {
  const list = args.map((_, i) => `$${i + 1}`).join(", ");
  const rows = await as<{ result: T }>(user, `select public.${fn}(${list}) as result`, args);
  return rows[0]?.result;
}

export async function publicRoom() {
  const { rows } = await pool.query("select id from rooms where name = 'The Porch'");
  return rows[0].id as string;
}

/** Puts two new guests in a match. */
export async function matchedPair(mode: "voice" | "text" = "text") {
  const [a, b] = [await newGuest("Ash"), await newGuest("Birch")];
  const { rows } = await pool.query(
    "insert into rooms (kind, match_mode) values ('match', $1) returning id",
    [mode],
  );
  const room = rows[0].id as string;
  await pool.query("insert into room_members (room_id, user_id) values ($1, $2), ($1, $3)", [room, a, b]);
  return { a, b, room };
}

/** Whether Realtime would let this person listen to a topic. */
export async function canListen(user: string, topic: string) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("insert into realtime.messages (topic, extension) values ($1, 'broadcast')", [topic]);
    await client.query(
      "select set_config('request.jwt.claims', $1, true), set_config('realtime.topic', $2, true)",
      [JSON.stringify({ sub: user, role: "authenticated" }), topic],
    );
    await client.query("set local role authenticated");
    return (await client.query("select 1 from realtime.messages")).rows.length > 0;
  } finally {
    await client.query("rollback");
    client.release();
  }
}
