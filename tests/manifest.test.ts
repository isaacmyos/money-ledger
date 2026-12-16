import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type Manifest, type RawFileEntry, upsertEntry } from "../pipeline/lib/manifest.ts";

const entry = (url: string, path: string, sha256 = "a"): RawFileEntry => ({
  url,
  label: url,
  path,
  retrieved: "2026-12-01",
  sha256,
  bytes: 1,
});

describe("upsertEntry", () => {
  it("adds an entry for a new file", () => {
    const m: Manifest = { worker: "t", entries: [entry("u1", "p1")] };
    upsertEntry(m, entry("u2", "p2"));
    expect(m.entries.map((e) => e.path)).toEqual(["p1", "p2"]);
  });

  it("replaces the entry for the same URL (a re-fetch in a checkout without data/raw/)", () => {
    const m: Manifest = { worker: "t", entries: [entry("u1", "p1", "old")] };
    upsertEntry(m, entry("u1", "p1", "new"));
    expect(m.entries).toEqual([entry("u1", "p1", "new")]);
  });

  it("replaces the entry for the same path when the request URL changed", () => {
    const m: Manifest = { worker: "t", entries: [entry("u1", "p1"), entry("u2", "p2")] };
    upsertEntry(m, entry("u1-wider", "p1"));
    expect(m.entries.map((e) => [e.url, e.path])).toEqual([
      ["u2", "p2"],
      ["u1-wider", "p1"],
    ]);
  });
});

describe("committed raw-file manifests", () => {
  const dir = join(import.meta.dirname, "..", "data", "raw-manifests");
  it.each(readdirSync(dir).filter((f) => f.endsWith(".json")))(
    "%s lists each cached path once",
    (file) => {
      const m = JSON.parse(readFileSync(join(dir, file), "utf8")) as Partial<Manifest>;
      const paths = (m.entries ?? []).map((e) => e.path).filter((p) => p !== undefined);
      expect(paths.filter((p, i) => paths.indexOf(p) !== i)).toEqual([]);
    },
  );
});
