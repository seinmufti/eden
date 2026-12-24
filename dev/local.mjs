// Runs Eden with no accounts or keys: `npm run dev:local`.
// Data is kept in .local-db; delete that folder while it is stopped to start
// over. LOCAL_DB=temporary keeps nothing. Voice needs LiveKit keys in .env.local.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";
import { SECRET_KEY, startSupabase } from "./supabase.mjs";

const port = process.env.PORT ?? "3000";
const supabasePort = Number(process.env.LOCAL_SUPABASE_PORT ?? 54321);
if (await fetch(`http://127.0.0.1:${supabasePort}`).then(() => true, () => false)) {
  console.error(`Port ${supabasePort} is in use. Eden may already be running in another window.`);
  process.exit(1);
}
const supabase = await startSupabase(supabasePort, {
  savedIn: process.env.LOCAL_DB === "temporary" ? undefined : join(import.meta.dirname, "..", ".local-db"),
});
console.log(`Local database: ${supabase.databaseUrl}`);

const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const app = spawn(process.execPath, [next, "dev", "-p", port], {
  stdio: "inherit",
  env: {
    ...process.env,
    NEXT_PUBLIC_SUPABASE_URL: supabase.url,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "local-publishable",
    SUPABASE_SECRET_KEY: SECRET_KEY,
    // Cloudflare's published key that always passes.
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
    IP_HASH_SECRET: "local",
  },
});

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  app.kill();
  await supabase.stop();
  process.exit();
}
app.on("exit", stop);
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
