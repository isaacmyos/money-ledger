// The raw downloads under data/raw/ (tens of gigabytes on a maintainer's machine, none on a fresh
// clone or in CI). The reconciliation tests that re-read raw files are slow and memory-hungry, so
// they run only when asked: `npm run test:raw`, or `npm run refresh`, which asks for them after it
// rebuilds a layer (pipeline/refresh/run.ts). Every such test says so where it is declared:
// `it.runIf(hasRaw(path))`.
import { existsSync } from "node:fs";
import { hideRawPath, rawTestsAsked } from "./raw-paths.ts";

export { rawTestsAsked };

/**
 * Whether a raw-file test runs: the run reads the raw files (ML_RAW_TESTS=1) and every path it
 * needs, each under data/raw/, is cached here (a maintainer's cache may hold some places and not
 * others). Used where the test is declared: `it.runIf(hasRaw(file))`, `describe.runIf(hasRaw(dir))`.
 */
export function hasRaw(...paths: readonly string[]): boolean {
  const outside = paths.find((p) => hideRawPath(p) === p);
  if (outside !== undefined) throw new Error(`hasRaw: ${outside} is not under data/raw/`);
  return rawTestsAsked() && paths.every((p) => existsSync(p));
}
