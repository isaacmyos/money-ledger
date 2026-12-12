import { defineConfig } from "@playwright/test";

const localChrome = "/usr/bin/google-chrome";

export default defineConfig({
  testDir: "e2e",
  webServer: {
    command: "npm run build && tsx e2e/serve.ts",
    url: "http://localhost:4173",
    reuseExistingServer: !process.env["CI"],
  },
  use: {
    baseURL: "http://localhost:4173",
    // CI installs Playwright's own Chromium; locally we use the system Chrome.
    ...(process.env["CI"] ? {} : { launchOptions: { executablePath: localChrome } }),
  },
});
