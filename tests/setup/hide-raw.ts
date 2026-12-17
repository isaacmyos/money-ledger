// Vitest setup for a default run (vitest.config.ts leaves it out when ML_RAW_TESTS=1): the tests
// see the tree as a fresh clone and CI do, without data/raw/. The raw-file tests say so and skip
// (`it.runIf(hasRaw(path))`, tests/support/raw.ts); this is the safety net behind them. Every read
// of a path under data/raw/ fails as for a missing file, so a test that needs a raw file without
// saying so fails here as it would in CI.
import { vi } from "vitest";
import { hideRawPath } from "../support/raw-paths.ts";

/** The node:fs functions that read or look up a path given as their first argument. */
const READS = [
  "access",
  "accessSync",
  "createReadStream",
  "exists",
  "existsSync",
  "lstat",
  "lstatSync",
  "open",
  "openSync",
  "opendir",
  "opendirSync",
  "readFile",
  "readFileSync",
  "readdir",
  "readdirSync",
  "realpath",
  "realpathSync",
  "stat",
  "statSync",
] as const;

/** The node:fs/promises functions that read or look up a path given as their first argument. */
const PROMISED_READS = [
  "access",
  "lstat",
  "open",
  "opendir",
  "readFile",
  "readdir",
  "realpath",
  "stat",
];

type Module = Record<string, unknown>;

function hiding(module: Module, names: readonly string[]): Module {
  const out: Module = { ...module };
  for (const name of names) {
    const original = module[name];
    if (typeof original !== "function") continue;
    out[name] = (path: unknown, ...rest: unknown[]): unknown =>
      Reflect.apply(original, module, [hideRawPath(path), ...rest]) as unknown;
  }
  return out;
}

vi.mock("node:fs", async (importOriginal) => {
  const fs = await importOriginal<Module>();
  const promises = hiding(fs.promises as Module, PROMISED_READS);
  const hidden = { ...hiding(fs, READS), promises };
  return { ...hidden, default: hidden };
});

vi.mock("node:fs/promises", async (importOriginal) => {
  const hidden = hiding(await importOriginal<Module>(), PROMISED_READS);
  return { ...hidden, default: hidden };
});
