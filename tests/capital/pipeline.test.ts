// The capital pipeline (pipeline/capital/): lines summed by project and rounded once, checked to
// the cent against the publisher's own sums, and, where the raw answers are cached
// (data/raw/capital/), every place rebuilt offline equal to its committed file.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkTotal, periodOf, type CapitalLine } from "../../pipeline/capital/lib/aggregate.ts";
import { toCents } from "../../pipeline/lib/money.ts";
import { CAPITAL_PLACES } from "../../pipeline/capital/places.ts";
import { readManifest } from "../../pipeline/lib/manifest.ts";
import { validateCapitalFile } from "../../schema/capital.ts";
import { hasRaw } from "../support/raw.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const MANIFEST = join(ROOT, "data", "raw-manifests", "capital.json");

const line = (o: Partial<CapitalLine>): CapitalLine => ({
  agency: "Parks",
  code: null,
  name: "Pool",
  cents: 0,
  second: null,
  ...o,
});

describe("periods", () => {
  it("adds a project's lines, rounds each project once, and totals the rounded projects", () => {
    const p = periodOf(
      { year: 2027, label: "Fiscal year 2027", planned: false },
      [
        line({ cents: 100_40 }),
        line({ cents: 50_40 }),
        line({ name: "Path", cents: 10_49 }),
        line({ agency: "  Streets ", name: "Bridge", cents: 300_00 }),
      ],
      false,
    );
    expect(p.projects.map((x) => [x.agency, x.name, x.amount])).toEqual([
      ["Streets", "Bridge", 300],
      ["Parks", "Pool", 151],
      ["Parks", "Path", 10],
    ]);
    expect(p.total).toBe(461);
    expect(p.byAgency.map((a) => [a.name, a.amount, a.count])).toEqual([
      ["Streets", 300, 1],
      ["Parks", 161, 2],
    ]);
  });

  it("stops unless the lines equal the publisher's sum to the cent", () => {
    expect(() => checkTotal("x", [line({ cents: 100 })], 100)).not.toThrow();
    expect(() => checkTotal("x", [line({ cents: 100 })], 101)).toThrow(/101/);
    expect(toCents("23088512.289999999")).toBe(2308851229);
  });
});

describe.each(CAPITAL_PLACES.map((p) => [p.name, p] as const))("%s", (_, place) => {
  const committed = join(ROOT, "data", "capital", `${place.placeId}.json`);
  const folder = {
    "2507000": "boston",
    "0666000": "san-diego",
    "0667000": "san-francisco",
    "4805000": "austin",
    "0446000": "mesa",
    "3651000": "nyc",
    "4055000": "oklahoma-city",
  }[place.placeId];
  const cached = folder !== undefined && hasRaw(join(ROOT, "data", "raw", "capital", folder));
  it.runIf(cached)(
    "rebuilds offline equal to the committed file",
    async () => {
      const ctx = {
        repoRoot: ROOT,
        rawDir: "data/raw/capital",
        manifest: readManifest(MANIFEST, "capital"),
        today: "2026-12-17",
        offline: true,
      };
      const built = await place.build(ctx);
      const file = validateCapitalFile(JSON.parse(readFileSync(committed, "utf8")));
      expect(built.datasets).toEqual(file.datasets);
    },
    120_000,
  );
});
