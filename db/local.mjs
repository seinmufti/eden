// A real Postgres that runs from node_modules, for development and tests.
import EmbeddedPostgres from "embedded-postgres";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "./migrate.mjs";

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
 * Starts Postgres, up to date. With `savedIn` the data is kept in that folder;
 * without it, nothing is kept.
 * @param {{ savedIn?: string, port?: number }} [options]
 */
export async function startPostgres({ savedIn, port } = {}) {
  const dir = savedIn ?? mkdtempSync(join(tmpdir(), "stroll-pg-"));
  if (savedIn) await stopLeftover(dir);
  port ??= await freePort();
  const server = new EmbeddedPostgres({
    databaseDir: dir,
    port,
    user: "postgres",
    password: "postgres",
    persistent: Boolean(savedIn),
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: () => {},
  });
  if (!existsSync(join(dir, "PG_VERSION"))) await server.initialise();
  await server.start();
  const stop = async () => {
    await server.stop();
    if (!savedIn) rmSync(dir, { recursive: true, force: true });
  };

  const client = server.getPgClient();
  await client.connect();
  try {
    await migrate(client);
  } catch (error) {
    await client.end();
    await stop();
    throw error;
  }
  await client.end();
  return { url: `postgresql://postgres:postgres@localhost:${port}/postgres`, stop };
}
