import EmbeddedPostgres from "embedded-postgres";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

// The parts of a Supabase project our migrations rely on, including its
// permissive default grants, so the tests prove we lock them down.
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
`;

export default async function setup(project: TestProject) {
  const dir = mkdtempSync(join(tmpdir(), "eden-pg-"));
  const port = await freePort();
  const pg = new EmbeddedPostgres({
    databaseDir: dir,
    port,
    user: "postgres",
    password: "postgres",
    persistent: false,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: () => {},
  });
  await pg.initialise();
  await pg.start();

  const client = pg.getPgClient();
  await client.connect();
  try {
    await client.query(SUPABASE_STUB);
    const migrations = join(process.cwd(), "supabase", "migrations");
    for (const file of readdirSync(migrations).sort()) {
      await client.query(readFileSync(join(migrations, file), "utf8"));
    }
  } catch (error) {
    await client.end();
    await pg.stop();
    throw error;
  }
  await client.end();

  project.provide("databaseUrl", `postgresql://postgres:postgres@localhost:${port}/postgres`);

  return async () => {
    await pg.stop();
    rmSync(dir, { recursive: true, force: true });
  };
}
