import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local"); // For the LiveKit keys.

// Two copies of Stroll can be tested at once with other ports.
const port = process.env.E2E_PORT ?? "3100";
const databasePort = process.env.E2E_DB_PORT ?? "54331";

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  workers: 2, // One per file; see the note in matching.spec.ts.
  reporter: "list",
  use: {
    baseURL: `http://localhost:${port}`,
    channel: "chrome", // The Chrome already on this computer.
    permissions: ["microphone"],
    launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "stroll", testIgnore: "updating.spec.ts" },
    { name: "updating", testMatch: "updating.spec.ts", dependencies: ["stroll"] }, // It interrupts everyone.
  ],
  webServer: {
    command: "node db/dev.mjs",
    env: { PORT: port, DIST_DIR: ".next/e2e", LOCAL_DB_PORT: databasePort, LOCAL_DB: "temporary", EMAIL_OUTBOX: "test-results/outbox.txt" },
    url: `http://localhost:${port}`,
    timeout: 90_000,
  },
});
