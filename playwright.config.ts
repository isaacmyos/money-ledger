import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

// Each run builds into its own folder and serves it on its own port, and never reuses a server
// that is already running: a reused server could serve an older build, and another process's
// build (which starts by deleting dist/) could remove files mid-run. The config is read again in
// each worker, so the first read's choice is passed on through the environment.
// ML_E2E_PREBUILT names a dist/ that was just built from the same commit (CI's build job, or
// scripts/verify.sh), so the run serves it instead of building a second copy. The tests read
// ML_E2E_DIST, so it names whichever folder is served.
const prebuilt = process.env["ML_E2E_PREBUILT"];
process.env["ML_PORT"] ??= String(4300 + (process.pid % 600));
process.env["ML_E2E_DIST"] ??= prebuilt ?? join(tmpdir(), `money-ledger-e2e-${process.pid}`);
const port = process.env["ML_PORT"];
const dist = process.env["ML_E2E_DIST"];
// Playwright's own Chromium (`npx playwright install chromium`), unless ML_CHROME names another
// Chromium-based browser to run.
const chrome = process.env["ML_CHROME"];

export default defineConfig({
  testDir: "e2e",
  // A stray test.only must not pass CI by running one test.
  forbidOnly: process.env["CI"] !== undefined,
  // Removes this run's own build folder (about 550 MB) afterwards; a prebuilt one is left alone.
  globalTeardown: "./e2e/teardown.ts",
  webServer: {
    command: prebuilt ? "tsx e2e/serve.ts" : "npm run build && tsx e2e/serve.ts",
    // A full build takes 20 to 60 seconds on a busy machine.
    timeout: 180_000,
    env: { ML_DIST: dist, ML_PORT: port },
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
  },
  use: {
    baseURL: `http://localhost:${port}`,
    ...(chrome === undefined ? {} : { launchOptions: { executablePath: chrome } }),
  },
});
