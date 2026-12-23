// The change summary, on a fixture dataset written to a temporary folder: totals before and after,
// a new period, a removed period, a settled period that moved, a shrunk file and a corrected source.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { Layer } from "../../pipeline/layers.ts";
import { series, type Series } from "../../pipeline/refresh/series.ts";
import { takeSnapshot } from "../../pipeline/refresh/snapshot.ts";
import {
  changedFiles,
  compare,
  markdown,
  needsALook,
  render,
  type LayerReport,
} from "../../pipeline/refresh/summary.ts";
import { suiteDir } from "../support/temp.ts";

const yearFile = z.object({
  placeId: z.string(),
  years: z.array(z.object({ year: z.number(), total: z.number(), complete: z.boolean() })),
});

const fixture: Layer = {
  id: "fixture",
  title: "Fixture",
  group: "monthly",
  runner: "ci",
  outputs: [
    {
      glob: "data/fixture/*.json",
      validate: (json, label) => {
        const r = yearFile.safeParse(json);
        if (!r.success) throw new Error(`${label} does not have the expected shape`);
        return r.data;
      },
      summarize: (file: z.infer<typeof yearFile>): Series[] =>
        series(
          file.placeId,
          "total",
          "Total",
          file.years.map((y) => ({
            period: `FY${y.year}`,
            year: y.year,
            value: y.total,
            settled: y.complete,
          })),
        ),
    },
  ],
  receipts: { sources: ["data/sources/fixture.json"], manifests: [] },
  tests: [],
  method: "docs/REFRESH.md",
};

const root = suiteDir("refresh-summary");

function write(years: readonly [number, number, boolean][], source: string, pad = 0): void {
  mkdirSync(join(root, "data", "fixture"), { recursive: true });
  mkdirSync(join(root, "data", "sources"), { recursive: true });
  const file = {
    placeId: "27",
    years: years.map(([year, total, complete]) => ({ year, total, complete })),
  };
  writeFileSync(join(root, "data", "fixture", "27.json"), JSON.stringify(file) + " ".repeat(pad));
  const receipt = {
    id: "fixture-file",
    name: "Fixture publisher",
    dataset: "Fixture",
    url: "https://example.gov/fixture.csv",
    coversYear: 2026,
    retrieved: source === "a".repeat(64) ? "2026-01-01" : "2026-12-01",
    sha256: source,
    terms: "Public domain",
    page: "https://example.gov/fixture",
    // The portal says it changed after the second retrieval: a re-up is worth it.
    sourceUpdated: { date: "2026-12-10", basis: "portal-metadata", checked: "2026-12-20" },
  };
  writeFileSync(join(root, "data", "sources", "fixture.json"), JSON.stringify([receipt]));
}

const labelOf = (id: string) => (id === "27" ? "Minnesota (27)" : id);

describe("the change summary", () => {
  write(
    [
      [2023, 1_000_000, true],
      [2024, 2_000_000, true],
      [2025, 3_000_000, true],
      [2026, 500_000, false],
    ],
    "a".repeat(64),
    400,
  );
  const before = takeSnapshot(root, fixture);
  write(
    [
      [2024, 2_100_000, true],
      [2025, 3_000_000, true],
      [2026, 900_000, true],
      [2027, 100_000, false],
    ],
    "b".repeat(64),
  );
  const after = takeSnapshot(root, fixture);
  const changes = compare(before, after, labelOf);

  it("compares each period's total before and after", () => {
    expect(changes.series).toEqual([
      {
        placeId: "27",
        label: "Total",
        unit: "dollars",
        changes: [
          { period: "FY2023", before: 1_000_000, after: null },
          { period: "FY2024", before: 2_000_000, after: 2_100_000 },
          { period: "FY2026", before: 500_000, after: 900_000 },
          { period: "FY2027", before: null, after: 100_000 },
        ],
      },
    ]);
    expect(changes.files.changed).toEqual(["data/fixture/27.json", "data/sources/fixture.json"]);
    expect(changes.sources).toEqual({ total: 1, added: 0, newer: 1, updatedSince: 1 });
  });

  it("lists what needs a look: a removed period, a settled one that moved, a shrunk file, a correction", () => {
    expect(changes.look).toEqual([
      expect.stringMatching(/^data\/fixture\/27\.json shrank by \d+%/),
      "Minnesota (27), Total: FY2023 disappeared",
      "Minnesota (27), Total: FY2024 moved +5.0%, though it was settled ($2,000,000 to $2,100,000)",
      "source fixture-file changed upstream at the same address (https://example.gov/fixture.csv): a correction or a replaced file",
    ]);
  });

  it("doesn't flag the newest period moving, or a new one", () => {
    expect(changes.look.join("\n")).not.toMatch(/FY2026|FY2027/);
  });

  it("renders the totals, the new year and the list for the terminal and for a pull request", () => {
    const report: LayerReport = {
      layer: fixture,
      commands: ["npx tsx pipeline/fixture/run.ts --offline"],
      seconds: 12,
      outcome: "refreshed",
      notes: [],
      changes,
      problems: [],
      checks: [{ command: "pipeline/fixture/gaps.ts --check", ok: true }],
      tests: {
        files: ["tests/fixture/data.test.ts"],
        passed: 4,
        failed: 0,
        skipped: ['tests/fixture/data.test.ts: "reads the raw file"'],
        seconds: 3,
        ok: true,
      },
    };
    const text = render([report], labelOf);
    expect(text).toContain("Minnesota (27)");
    expect(text).toMatch(/FY2024\s+\$2,000,000 → \$2,100,000\s+\+5\.0%/);
    expect(text).toMatch(/FY2027\s+new → \$100,000/);
    expect(text).toMatch(/FY2023\s+\$1,000,000 → removed/);
    expect(text).toContain("pipeline/fixture/gaps.ts --check: in step");
    expect(text).toContain("Needs a look\n  - fixture: data/fixture/27.json shrank");
    expect(needsALook([report])).toHaveLength(5);
    expect(needsALook([report])).toContain(
      'fixture: skipped tests/fixture/data.test.ts: "reads the raw file" (a raw file missing?)',
    );
    expect(text).toContain("(4 passed, 1 skipped)");
    const md = markdown([report], labelOf);
    expect(md).toMatch(/^## Needs a look\n\n- fixture: /);
    expect(md).toContain("```text\nfixture  npx tsx pipeline/fixture/run.ts --offline");
  });

  it("lists every file the run changed, for --unchanged, and none when it changed nothing", () => {
    expect(changedFiles(changes)).toEqual(["data/fixture/27.json", "data/sources/fixture.json"]);
    expect(changedFiles({ ...changes, outside: ["docs/fixture.md"] })).toContain("docs/fixture.md");
    expect(changedFiles(compare(after, after, labelOf))).toEqual([]);
  });

  it("says none when nothing needs a look", () => {
    const same = compare(after, after, labelOf);
    expect(same.look).toEqual([]);
    expect(same.series).toEqual([]);
    const report: LayerReport = {
      layer: fixture,
      commands: [],
      seconds: 1,
      outcome: "checked",
      notes: [],
      changes: same,
      problems: [],
      checks: [],
      tests: null,
    };
    expect(render([report], labelOf)).toMatch(/no output changed[\s\S]*Needs a look\n {2}- none$/);
  });
});
