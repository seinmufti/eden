// `npm run dev`: Stroll with a database on this computer, no accounts needed.
// Data is kept in .local-db; stop Stroll and delete that folder to start over.
// LOCAL_DB=temporary keeps nothing. Voice needs LiveKit keys in .env.local.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";
import { startPostgres } from "./local.mjs";

const database = await startPostgres({
  savedIn: process.env.LOCAL_DB === "temporary" ? undefined : join(import.meta.dirname, "..", ".local-db"),
  port: process.env.LOCAL_DB_PORT ? Number(process.env.LOCAL_DB_PORT) : undefined,
});
console.log(`Database: ${database.url}`);

const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const app = spawn(process.execPath, [next, "dev", "-p", process.env.PORT ?? "3000"], {
  stdio: "inherit",
  env: { ...process.env, DATABASE_URL: database.url, SESSION_SECRET: "only-for-this-computer", ADDRESS_BANS: "off" },
});

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  app.kill();
  await database.stop();
  process.exit();
}
app.on("exit", stop);
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
