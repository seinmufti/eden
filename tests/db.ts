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
