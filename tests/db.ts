import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { inject } from "vitest";

process.env.DATABASE_URL = inject("databaseUrl");
export const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });

/** The app's own way of calling a database function. */
export async function call<T = unknown>(user: string | null, fn: string, ...args: unknown[]) {
  const { callAs } = await import("../src/lib/db");
  return callAs<T>(user, fn, ...args);
}

export const newUser = async () => randomUUID() as string;

export const enter = (id: string, nickname = "Fern", ipHash: string | null = null) =>
  call<string>(null, "enter_stroll", id, nickname, ipHash);

/** Adds a guest directly, so tests don't trip the limit on new arrivals. */
export async function newGuest(nickname = "Fern") {
  const id = await newUser();
  await pool.query(
    "insert into profiles (id, nickname, age_confirmed_at, created_at) values ($1, $2, now(), now() - interval '1 hour')",
    [id, nickname],
  );
  return id;
}

export async function publicRoom() {
  // A new one each time, because the files run at the same time and a room has ten places.
  const { rows } = await pool.query("insert into rooms (kind, name) values ('public', 'Test ' || left(gen_random_uuid()::text, 13)) returning id");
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
