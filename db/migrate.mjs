// Applies new files from db/migrations. `npm run db:migrate` runs it on the
// database in .env.local.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

/** @param {import("pg").Client} client */
export async function migrate(client) {
  await client.query("create table if not exists public.schema_migrations (name text primary key)");
  const { rows } = await client.query("select name from public.schema_migrations");
  const done = new Set(rows.map((row) => row.name));
  const folder = join(import.meta.dirname, "migrations");
  const applied = [];
  for (const file of readdirSync(folder).sort()) {
    if (done.has(file)) continue;
    try {
      await client.query("begin");
      await client.query(readFileSync(join(folder, file), "utf8"));
      await client.query("insert into public.schema_migrations values ($1)", [file]);
      await client.query("commit");
    } catch (error) {
      await client.query("rollback");
      throw new Error(`${file}: ${error.message}`, { cause: error });
    }
    applied.push(file);
  }
  return applied;
}

if (import.meta.main) {
  const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    const applied = await migrate(client);
    console.log(applied.length ? `Applied ${applied.join(", ")}` : "Already up to date");
  } finally {
    await client.end();
  }
}
