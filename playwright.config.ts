import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  workers: 2, // One per file; see the note in matching.spec.ts.
  reporter: "list",
  use: {
    baseURL: "http://localhost:3100",
    channel: "chrome", // The Chrome already on this computer.
    permissions: ["microphone"],
    launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "node dev/local.mjs",
    env: { PORT: "3100", LOCAL_SUPABASE_PORT: "54331", LOCAL_DB: "temporary" },
    url: "http://localhost:3100",
    timeout: 90_000,
  },
});
