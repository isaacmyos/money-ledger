import { defineConfig } from "vitest/config";
import { rawTestsAsked } from "./tests/support/raw-paths.ts";

/**
 * The tests that load all of data/ (about 650 MB once loaded), and those that also read the whole
 * rendered site, one page at a time from disk (tests/site/site-pages.ts).
 */
const SITE = [
  "tests/site/**/*.test.ts",
  "tests/transparency/pages.test.ts",
  "tests/ask/accuracy.test.ts",
  "tests/ask/methods.test.ts",
  "tests/ask/mount.test.ts",
  "tests/fiscal/gap.test.ts",
  "tests/flows/trend.test.ts",
];

export default defineConfig({
  test: {
    // A default run doesn't read data/raw/ (tests/setup/hide-raw.ts); ML_RAW_TESTS=1 lets the
    // raw-file reconciliation tests read it (npm run test:raw).
    setupFiles: rawTestsAsked() ? [] : ["tests/setup/hide-raw.ts"],
    projects: [
      {
        extends: true,
        test: { name: "unit", include: ["tests/**/*.test.ts"], exclude: SITE },
      },
      {
        extends: true,
        test: {
          name: "site",
          include: SITE,
          // A heap limit makes each worker collect as it goes: one of these files peaks between
          // 1.3 and 1.8 GB instead of growing to whatever the machine has free.
          execArgv: ["--max-old-space-size=1792"],
          // A test may walk every rendered page (over 14,000).
          testTimeout: 60_000,
          // A folder per run for the rendered pages, shared by the site tests (site-pages.ts).
          globalSetup: ["tests/setup/site-pages-dir.ts"],
        },
      },
    ],
  },
});
