import "server-only";
import { DatabaseError, Pool } from "pg";

// Survives hot reloads in development, which would otherwise leak connections.
const store = globalThis as { strollPool?: Pool };
function pool() {
  if (!store.strollPool) {
    // The address in .env.local is the live database, which is no place for trying things out.
    const host = process.env.DATABASE_URL && new URL(process.env.DATABASE_URL).hostname;
    if (process.env.NODE_ENV === "development" && host !== "localhost" && host !== "127.0.0.1")
      throw new Error("Refusing to use the live database in development. Start Stroll with `npm run dev`.");
    store.strollPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
      idleTimeoutMillis: 5_000,
      connectionTimeoutMillis: 10_000,
    });
    store.strollPool.on("error", (error) => console.error("Idle database connection:", error.message));
  }
  return store.strollPool;
}

/**
 * Calls a database function on behalf of someone. `fn` goes into the query as
 * it is, so it must never come from a request unchecked.
 */
export async function callAs<T>(userId: string | null, fn: string, ...args: unknown[]): Promise<T> {
  const list = args.map((_, index) => `$${index + 2}`).join(", ");
  // One statement, so the identity is set and used in the same transaction and
  // is gone again before anyone else gets this connection.
  const { rows } = await pool().query(
    `with caller as materialized (select set_config('stroll.me', $1, true))
     select public.${fn}(${list}) as result from caller`,
    [userId ?? "", ...args],
  );
  return rows[0].result;
}

/** The short code a database function raised, or null for any other failure. */
export const raisedCode = (error: unknown) =>
  error instanceof DatabaseError && error.code === "P0001" ? error.message : null;

/** Whether the request itself was malformed, such as an id that isn't one. */
export const wasBadInput = (error: unknown) =>
  error instanceof DatabaseError && Boolean(error.code?.startsWith("22"));
