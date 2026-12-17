// Every committed capital file (data/capital/<id>.json, schema/capital.ts): valid, its receipts
// in data/sources/capital.json, every dataset's amount defined in its publisher's words, and every
// period checked against the publisher's own sum.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCapitalFile, type CapitalFile } from "../../schema/capital.ts";
import { validateSources } from "../../schema/validate.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const DIR = join(ROOT, "data", "capital");
const files: CapitalFile[] = existsSync(DIR)
  ? readdirSync(DIR)
      .filter((n) => /^\d+\.json$/.test(n))
      .map((n) => validateCapitalFile(JSON.parse(readFileSync(join(DIR, n), "utf8")), n))
  : [];
const sources = validateSources(
  JSON.parse(readFileSync(join(ROOT, "data", "sources", "capital.json"), "utf8")),
);

describe("capital files", () => {
  it("exist for the places the pipeline builds", () => {
    expect(files.map((f) => f.placeId).sort()).toEqual(
      ["0446000", "0667000", "2507000", "3651000", "4805000"].sort(),
    );
  });

  it("have receipts for every source they name", () => {
    const ids = new Set(sources.map((s) => s.id));
    for (const f of files)
      for (const d of f.datasets) for (const id of d.sourceIds) expect(ids.has(id), id).toBe(true);
  });

  it("quote what each amount is", () => {
    for (const f of files)
      for (const d of f.datasets) expect(d.amountDefinition, d.id).toMatch(/[“"]/);
  });

  it("check every period against the publisher's own sum, or the whole file against its parts", () => {
    for (const f of files)
      for (const d of f.datasets)
        expect(d.checks.length, d.id).toBeGreaterThanOrEqual(
          d.record === "capital_plan" ? 1 : d.periods.length,
        );
  });
});

describe("capital gaps", () => {
  it("are the entries pipeline/capital/gaps.ts writes, for places not built", async () => {
    const { CAPITAL_GAPS } = await import("../../pipeline/capital/gaps.ts");
    const gaps = JSON.parse(readFileSync(join(ROOT, "data", "gaps.json"), "utf8")) as {
      gaps: { dataset: string; placeId: string }[];
    };
    expect(gaps.gaps.filter((g) => g.dataset === "capital")).toEqual(CAPITAL_GAPS);
    const built = new Set(files.map((f) => f.placeId));
    for (const g of CAPITAL_GAPS) expect(built.has(g.placeId), g.placeId).toBe(false);
  });
});
