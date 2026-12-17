// Where data/raw/ is, and whether this run may read it. No node:fs here: the setup that hides
// data/raw/ (tests/setup/hide-raw.ts) mocks node:fs and imports this file. Tests use raw.ts.
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const RAW_TESTS_ENV = "ML_RAW_TESTS";

const RAW_DIR = join(import.meta.dirname, "..", "..", "data", "raw");

/**
 * Where data/raw/ appears to be in a default run: a folder that never exists, named so that an
 * error message says why the file is missing.
 */
const HIDDEN_DIR = `${RAW_DIR}-hidden-unless-${RAW_TESTS_ENV}=1`;

/** True when this run reads the raw files. */
export function rawTestsAsked(env: NodeJS.ProcessEnv = process.env): boolean {
  return env[RAW_TESTS_ENV] === "1";
}

/** A path under data/raw/ moved to the hidden folder; any other argument as it was. */
export function hideRawPath<T>(path: T): T | string {
  const text =
    typeof path === "string" ? path : path instanceof URL ? fileURLToPath(path) : undefined;
  if (text === undefined) return path;
  const rel = relative(RAW_DIR, resolve(text));
  if (rel === "") return HIDDEN_DIR;
  if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return path;
  return join(HIDDEN_DIR, rel);
}
