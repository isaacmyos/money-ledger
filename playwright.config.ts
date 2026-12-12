import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

const localChrome = "/usr/bin/google-chrome";

// Each run builds into its own folder and serves it on its own port, and never reuses a server
// that is already running: a reused server could serve an older build, and another process's
// build (which starts by deleting dist/) could remove files mid-run (review M19). The config is
// read again in each worker, so the first read's choice is passed on through the environment.
process.env["ML_PORT"] ??= String(4300 + (process.pid % 600));
process.env["ML_E2E_DIST"] ??= join(tmpdir(), `money-ledger-e2e-${process.pid}`);
const port = process.env["ML_PORT"];
const dist = process.env["ML_E2E_DIST"];

export default defineConfig({
  testDir: "e2e",
  webServer: {
    command: "npm run build && tsx e2e/serve.ts",
    env: { ML_DIST: dist, ML_PORT: port },
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
  },
  use: {
    baseURL: `http://localhost:${port}`,
    // CI installs Playwright's own Chromium; locally we use the system Chrome.
    ...(process.env["CI"] ? {} : { launchOptions: { executablePath: localChrome } }),
  },
});
