// Files written from code rather than fetched: data/gaps.json's entries, the inventory items a
// pipeline records, generated reports. Every writer of one takes --check, which writes nothing and
// fails the run when the file is out of step with the code, so CI and the refresh command can tell.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const ROOT = join(import.meta.dirname, "..", "..");

/** Whether this run only checks (--check). */
export const checkOnly = (argv: readonly string[] = process.argv): boolean =>
  argv.includes("--check");

/**
 * Writes `text` to `path` unless it is already there. With `check`, writes nothing, says which file
 * is out of step and marks the run as failed. Returns whether the file was in step.
 */
export function writeGenerated(path: string, text: string, check: boolean): boolean {
  if (existsSync(path) && readFileSync(path, "utf8") === text) return true;
  if (check) {
    console.error(`${relative(ROOT, path)} is out of step with the code; run without --check`);
    process.exitCode = 1;
    return false;
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  return true;
}
