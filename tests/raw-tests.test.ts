// The raw-file tests are opt-in (tests/support/raw.ts): each says where it is declared that it
// needs data/raw/, so a default run skips it without reading the disk.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { hasRaw, rawTestsAsked } from "./support/raw.ts";

const ROOT = join(import.meta.dirname, "..");
const RAW = join(ROOT, "data", "raw");

function testFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return testFiles(path);
    return e.name.endsWith(".ts") ? [path] : [];
  });
}

describe("raw-file tests", () => {
  it("run only when asked, and only with every file they name", () => {
    expect(hasRaw(join(RAW, "census"))).toBe(rawTestsAsked() && hasRaw(join(RAW, "census")));
    if (!rawTestsAsked()) expect(hasRaw(RAW, join(RAW, "checkbooks"))).toBe(false);
    expect(hasRaw(join(RAW, "no-such-layer"))).toBe(false);
  });

  it("name only paths under data/raw/", () => {
    expect(() => hasRaw(join(ROOT, "data", "budgets"))).toThrow(/is not under data\/raw\//);
    expect(() => hasRaw(join(RAW, "..", "sources"))).toThrow(/is not under data\/raw\//);
  });

  it("are declared with hasRaw, not with a check for the file", () => {
    const found: string[] = [];
    for (const file of testFiles(join(ROOT, "tests"))) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/\.(?:skipIf|runIf)\(([^\n]*)/g))
        if (m[1]?.includes("existsSync(") === true) found.push(`${relative(ROOT, file)}: ${m[0]}`);
    }
    expect(found).toEqual([]);
  });
});
