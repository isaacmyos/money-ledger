// Folders in the system temp folder for tests that write files, each removed when its tests are
// done, so a run leaves nothing behind.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, onTestFinished } from "vitest";

function make(prefix: string): string {
  return mkdtempSync(join(tmpdir(), `etd-${prefix}-`));
}

function remove(dir: string): void {
  rmSync(dir, { recursive: true, force: true });
}

/** A new folder for the test that calls it (inside `it`), removed when the test finishes. */
export function testDir(prefix: string): string {
  const dir = make(prefix);
  onTestFinished(() => remove(dir));
  return dir;
}

/**
 * A new folder for every test of a file or `describe` block (call it at that level), removed
 * after the last of them.
 */
export function suiteDir(prefix: string): string {
  const dir = make(prefix);
  afterAll(() => remove(dir));
  return dir;
}
