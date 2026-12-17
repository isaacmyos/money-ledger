// Re-reads the raw Census files (only where data/raw/pensions/ exists, after a pipeline run) and
// checks, for three years each, that:
// - the unit files, weighted and summed, equal Census's state totals (GS00PENSION) to the dollar;
// - Census's summary tables equal the committed extract and GS00PENSION to the thousand;
// - the state files hold exactly what GS00PENSION publishes.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateStatePensionFile, validatePublishedSummary } from "../../schema/pensions.ts";
import { STATES } from "../../pipeline/census/states.ts";
import { sha256Hex } from "../../pipeline/lib/hash.ts";
import { readManifest } from "../../pipeline/lib/manifest.ts";
import { parseBulk } from "../../pipeline/pensions/bulk.ts";
import { summaryDifferences, unitSumProblems } from "../../pipeline/pensions/reconcile.ts";
import {
  BULK_URL,
  RECONCILIATION_YEARS,
  SUMMARY_URLS,
  SURVEY_YEARS,
  rawPath,
  unitFileUrl,
} from "../../pipeline/pensions/sources.ts";
import { buildStateYears } from "../../pipeline/pensions/state-years.ts";
import { parseSummary } from "../../pipeline/pensions/summary.ts";
import { parseUnitFile } from "../../pipeline/pensions/units.ts";
import { hasRaw } from "../support/raw.ts";

const REPO = join(import.meta.dirname, "../..");
const haveRaw = hasRaw(join(REPO, "data/raw/pensions"));
const manifest = readManifest(join(REPO, "data/raw-manifests/pensions.json"), "pensions");

/** A cached raw file, refused unless its sha256 matches the manifest. */
function raw(url: string): Buffer {
  const entry = manifest.entries.find((e) => e.url === url);
  if (!entry) throw new Error(`No manifest entry for ${url}`);
  const bytes = readFileSync(join(REPO, rawPath(url)));
  expect(sha256Hex(bytes), url).toBe(entry.sha256);
  return bytes;
}

describe.runIf(haveRaw)("pension raw-file reconciliation", () => {
  const bulk = haveRaw ? parseBulk(raw(BULK_URL)) : new Map();

  it.each([2017, 2022, 2025])("%i unit files add up to the state totals to the dollar", (year) => {
    const url = unitFileUrl(year);
    const units = parseUnitFile(raw(url), year, url.endsWith(".xlsx") ? "xlsx" : "dsv");
    expect(unitSumProblems(year, units, bulk)).toEqual([]);
  });

  it.each(RECONCILIATION_YEARS)("%i summary table equals the extract and the totals", (year) => {
    const summary = parseSummary(raw(SUMMARY_URLS[year]!));
    const extract = validatePublishedSummary(
      JSON.parse(readFileSync(join(REPO, "data/pensions/census-summary-tables.json"), "utf8")),
    );
    expect(summary).toEqual(extract[String(year)]);
    expect(summaryDifferences(year, summary, bulk)).toEqual([]);
  });

  it("state files hold GS00PENSION's figures", () => {
    for (const s of STATES) {
      const file = validateStatePensionFile(
        JSON.parse(readFileSync(join(REPO, `data/pensions/${s.fips}.json`), "utf8")),
      );
      const rebuilt = buildStateYears(
        bulk,
        s.fips,
        SURVEY_YEARS,
        (y) => `census-aspp-gs00pension-${y}`,
      );
      expect(file.years.map((y) => y.levels)).toEqual(rebuilt.map((y) => y.levels));
    }
  });
});
