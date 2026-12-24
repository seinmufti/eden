// A local Postgres with the parts of Supabase our migrations rely on.
// Used by the tests and by `npm run dev:local`.
import EmbeddedPostgres from "embedded-postgres";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** @returns {Promise<number>} */
function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = /** @type {import("node:net").AddressInfo} */ (server.address());
      server.close(() => resolve(port));
    });
  });
}

// Includes Supabase's permissive default grants, so tests prove we lock them
// down. realtime.send notifies instead of storing.
const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

  create schema auth;
  grant usage on schema auth to anon, authenticated, service_role;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$
    select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
  $$;

  create schema realtime;
  grant usage on schema realtime to anon, authenticated, service_role;
  create table realtime.messages (
    id bigint generated always as identity primary key,
    topic text not null, extension text not null, payload jsonb, event text, private boolean
  );
  alter table realtime.messages enable row level security;
  grant select, insert on realtime.messages to anon, authenticated, service_role;
  create function realtime.topic() returns text language sql stable as $$
    select nullif(current_setting('realtime.topic', true), '')
  $$;
  create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
  returns void language sql as $$
    select pg_notify('realtime', jsonb_build_object('topic', topic, 'event', event, 'payload', payload)::text)
  $$;
`;

// Closing the window can leave Postgres running on the saved data, which would
// stop it from being opened again.
async function stopLeftover(dir) {
  if (!existsSync(join(dir, "postmaster.pid"))) return;
  const system = process.platform === "win32" ? "windows" : process.platform;
  const { pg_ctl } = await import(`@embedded-postgres/${system}-${process.arch}`);
  try {
    execFileSync(pg_ctl, ["stop", "-D", dir, "-m", "fast", "-w"], { stdio: "ignore" });
  } catch {
    // Not running after all: Postgres clears the old file itself.
  }
}

/**
 * Starts Postgres with all migrations applied. With `savedIn` the data is kept
 * in that folder and only new migrations run; without it, nothing is kept.
 * @param {{ savedIn?: string }} [options]
 */
export async function startPostgres({ savedIn } = {}) {
  const dir = savedIn ?? mkdtempSync(join(tmpdir(), "eden-pg-"));
  if (savedIn) await stopLeftover(dir);
  const port = await freePort();
  const pg = new EmbeddedPostgres({
    databaseDir: dir,
    port,
    user: "postgres",
    password: "postgres",
    persistent: Boolean(savedIn),
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: () => {},
  });
  if (!existsSync(join(dir, "PG_VERSION"))) await pg.initialise();
  await pg.start();
  const stop = async () => {
    await pg.stop();
    if (!savedIn) rmSync(dir, { recursive: true, force: true });
  };

  const client = pg.getPgClient();
  await client.connect();
  try {
    const { rows } = await client.query("select to_regclass('local.migrations') is not null as ready");
    if (!rows[0].ready) {
      await client.query(`${SUPABASE_STUB}
        create schema local;
        create table local.migrations (name text primary key);`);
    }
    const done = (await client.query("select name from local.migrations")).rows.map((row) => row.name);
    const migrations = join(import.meta.dirname, "..", "supabase", "migrations");
    for (const file of readdirSync(migrations).sort()) {
      if (done.includes(file)) continue;
      try {
        await client.query("begin");
        await client.query(readFileSync(join(migrations, file), "utf8"));
        await client.query("insert into local.migrations values ($1)", [file]);
        await client.query("commit");
      } catch (error) {
        throw new Error(`${file}: ${error.message}`, { cause: error });
      }
    }
  } catch (error) {
    await client.end();
    await stop();
    throw error;
  }
  await client.end();
  return { url: `postgresql://postgres:postgres@localhost:${port}/postgres`, stop };
}
