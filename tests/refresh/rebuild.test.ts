// A rebuild on unchanged inputs changes nothing. Each dataset that is rebuilt from committed files
// alone (no raw cache, so CI has everything it reads) is rebuilt here through the refresh command
// with --unchanged, which fails if any output, receipt or other file changed. The datasets that read
// a raw cache are checked the same way on a machine that has it:
//   npm run refresh -- all --offline --no-tests --unchanged
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LAYERS } from "../../pipeline/layers.ts";

const ROOT = join(import.meta.dirname, "..", "..");

/** The datasets with a pipeline that reads no raw cache: everything they read is committed. */
const fromCommitted = LAYERS.filter((l) => l.run !== undefined && l.raw === undefined);

describe("a rebuild from committed files", () => {
  it("is the derived datasets: every other pipeline reads a cache, and names it (raw)", () => {
    expect(fromCommitted.length).toBeGreaterThan(0);
    expect(fromCommitted.filter((l) => l.group !== "derived").map((l) => l.id)).toEqual([]);
  });

  it("changes nothing", () => {
    const run = spawnSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "pipeline/refresh/cli.ts",
        ...fromCommitted.map((l) => l.id),
        "--only",
        "--no-tests",
        "--unchanged",
      ],
      { cwd: ROOT, encoding: "utf8" },
    );
    expect(run.status, `${run.stdout}${run.stderr}`).toBe(0);
  }, 120_000);
});
