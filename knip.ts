// knip (`npm run knip`, part of `npm run check`): files nothing imports, exports nothing uses,
// dependencies not listed. An export used only in its own file isn't reported: it reads as the
// file's interface, and the type checker already sees it used.
import { globSync, readFileSync } from "node:fs";
import type { KnipConfig } from "knip";

/** The scripts: every file that runs itself (`if (isMain(import.meta)) ...`, or a top-level call). */
const RUNS = /isMain\(import\.meta\)|^(await |void )?\w+\(/m;
/** package.json's scripts, which knip reads itself. */
const npmScripts = readFileSync("package.json", "utf8");
const scripts = globSync("{pipeline,scripts,site}/**/*.ts").filter(
  (f) => !npmScripts.includes(f) && RUNS.test(readFileSync(f, "utf8")),
);

const config: KnipConfig = {
  entry: [
    ...scripts,
    // Run by hand, with statements at the top level.
    "pipeline/findings/{batches,spotcheck,verify}.ts",
    "pipeline/lib/robots-check.ts",
    // Loaded by path: each place's stage aliases and prefetch steps (pipeline/budgets/lib/).
    "pipeline/budgets/*/{aliases,prefetch}.ts",
    // Bundled by the build: the page scripts, and the Ask AI and feedback functions.
    "site/**/*-client.ts",
    "site/ask/{client,handler}.ts",
    "site/feedback/{admin,handler}.ts",
    "tests/setup/*.ts",
    "tests/**/*-shots.ts",
    "tests/site/popovers.ts",
  ],
  project: ["{api,e2e,pipeline,schema,scripts,shared,site,tests}/**/*.{js,ts}", "*.{js,ts}"],
  ignoreExportsUsedInFile: true,
  // Programs the pipelines and tests call, installed outside npm.
  ignoreBinaries: ["pdftotext", "pdfinfo"],
  rules: {
    // documents.ts files export DOCUMENTS (the registry's name) and, in a few places, the same
    // list under its own name and type for the readers.
    duplicates: "off",
  },
};

export default config;
