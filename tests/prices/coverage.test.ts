// The committed price file covers every fiscal year the site shows, so no inflation-adjusted
// figure turns into "not reported" for want of a price index (review round 2, R2-I4: city fiscal
// 2011 began as early as August 2010, before the file used to start).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fiscalYearIndex, validateCpi } from "../../pipeline/prices/schema.ts";
import { validatePlaceFile } from "../../schema/validate.ts";

const REPO = join(import.meta.dirname, "../..");
const readJson = (path: string): unknown => JSON.parse(readFileSync(join(REPO, path), "utf8"));
const cpi = validateCpi(readJson("data/prices/cpi-u.json"), "data/prices/cpi-u.json");
const FEDERAL_FY = { startMonth: 10, endMonth: 9 };

describe("price index coverage", () => {
  it("has a price level for every place record's own fiscal year", () => {
    const missing: string[] = [];
    for (const name of readdirSync(join(REPO, "data/places")).filter((f) => f.endsWith(".json"))) {
      const file = validatePlaceFile(readJson(`data/places/${name}`), name);
      for (const r of file.records)
        if (fiscalYearIndex(cpi, r.fiscalYear, file.place.fiscalYear) === null)
          missing.push(`${file.place.name} ${r.fiscalYear}`);
    }
    expect(missing).toEqual([]);
  });

  it("has a price level for every full federal fiscal year", () => {
    const summary = readJson("data/federal/summary.json") as { years: { fiscalYear: number }[] };
    const missing = summary.years
      .map((y) => y.fiscalYear)
      .filter((year) => fiscalYearIndex(cpi, year, FEDERAL_FY) === null);
    expect(missing).toEqual([]);
  });
});
