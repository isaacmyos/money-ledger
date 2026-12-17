import { defineConfig } from "vitest/config";

/**
 * The tests that load all of data/ and read the whole rendered site. Each holds the site's data
 * (about 650 MB once loaded) and reads its pages from disk one at a time (tests/site/site-pages.ts);
 * the heap limit makes the worker collect as it goes, so one of these files peaks between 1.3 and 1.8 GB
 * instead of growing to whatever the machine has free.
 */
const SITE = [
  "tests/site/**/*.test.ts",
  "tests/transparency/pages.test.ts",
  "tests/ask/accuracy.test.ts",
  "tests/ask/methods.test.ts",
  "tests/ask/mount.test.ts",
];

export default defineConfig({
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["tests/**/*.test.ts", "pipeline/**/*.test.ts", "site/**/*.test.ts"],
          exclude: SITE,
        },
      },
      {
        extends: true,
        test: {
          name: "site",
          include: SITE,
          // 1152 MB was too tight: payroll.test.ts ran out of heap on GitHub's runner once the
          // local layer grew. The data keeps growing with each state's local files.
          execArgv: ["--max-old-space-size=1792"],
          // These tests walk every rendered page (14,000 and growing), so 5 s per test was too
          // tight on GitHub's runner; single tests had been raised one at a time.
          testTimeout: 60_000,
          // A folder per run for the rendered pages, shared by the site tests (site-pages.ts).
          globalSetup: ["tests/setup/site-pages-dir.ts"],
        },
      },
    ],
  },
});
