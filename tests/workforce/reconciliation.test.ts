// Re-read the raw Census files (when cached under data/raw/workforce after a pipeline run, with
// their sha256 checked against the manifest) and confirm every committed record against them:
// - states: every total and function line equals Census's time-series table (GS00EMP01/02);
// - the per-year published state tables (2012, 2013, 2020, 2021): every line, both scopes;
// - state governments: the unit files' state rows agree with the published table;
// - cities: every line equals the city's government in that year's Individual Unit Files.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  TOTAL_LINE,
  validateWorkforceFile,
  WORKFORCE_FUNCTION_INFO,
  WORKFORCE_FUNCTIONS,
  type WorkforceFile,
} from "../../schema/workforce.ts";
import { DC_FIPS, STATES } from "../../pipeline/census/states.ts";
import { cityList } from "../../pipeline/cities/list.ts";
import { sha256Hex } from "../../pipeline/lib/hash.ts";
import { readManifest } from "../../pipeline/lib/manifest.ts";
import { findEntry, readZip } from "../../pipeline/lib/zip.ts";
import { bulkKey, parseBulkTable } from "../../pipeline/workforce/bulk.ts";
import { lineValues, publishedProblems, totalsValues } from "../../pipeline/workforce/checks.ts";
import {
  BULK_TABLES,
  FIRST_YEAR,
  PUBLISHED_TABLES,
  UNIT_YEARS,
  type PublishedScope,
} from "../../pipeline/workforce/config.ts";
import { PUBLISHED_REVISIONS } from "../../pipeline/workforce/known.ts";
import { parseEstimatesFile, parseWorkbook } from "../../pipeline/workforce/published.ts";
import { reconcileTable, stateRowProblems } from "../../pipeline/workforce/reconcile.ts";
import {
  parseUnitDirectory,
  parseUnitLines,
  stateUnitId,
  type UnitLine,
} from "../../pipeline/workforce/units.ts";
import { hasRaw } from "../support/raw.ts";
import { entryOf } from "../../shared/must.ts";

const REPO = join(import.meta.dirname, "../..");
const readJson = (path: string): unknown => JSON.parse(readFileSync(join(REPO, path), "utf8"));
const manifest = readManifest(join(REPO, "data/raw-manifests/workforce.json"), "workforce");
const verified = (url: string): Buffer | null => {
  const entry = manifest.entries.find((e) => e.url === url);
  if (!entry || !hasRaw(join(REPO, entry.path))) return null;
  const bytes = readFileSync(join(REPO, entry.path));
  return sha256Hex(bytes) === entry.sha256 ? bytes : null;
};
const urls = [
  ...Object.values(BULK_TABLES).map((t) => t.url),
  ...UNIT_YEARS.map((u) => u.url),
  ...PUBLISHED_TABLES.map((t) => t.url),
];
const rawCached = urls.every((u) => verified(u) !== null);

const cities = cityList.parse(readJson("data/cities.json")).cities;
const files = new Map<string, WorkforceFile>(
  [...STATES.map((s) => s.fips), ...cities.map((c) => c.id)].map((id) => [
    id,
    validateWorkforceFile(readJson(`data/workforce/${id}.json`), id),
  ]),
);
const recordOf = (id: string, scope: string, year: number) =>
  files.get(id)?.records.find((r) => r.scope === scope && r.year === year);
const alphaCode = (fips: string) =>
  String(STATES.findIndex((s) => s.fips === fips) + 1).padStart(2, "0");
const zipText = (bytes: Buffer, pattern: RegExp) =>
  findEntry(readZip(bytes), pattern).read().toString("latin1");
/** A unit line's figures (zeros where Census lists none; no FTE from 2019, when files lack it). */
const figures = (line: UnitLine | undefined) => ({
  fullTimeEmployees: line?.fullTimeEmployees ?? 0,
  fullTimeMarchPayroll: line?.fullTimeMarchPayroll ?? 0,
  partTimeEmployees: line?.partTimeEmployees ?? 0,
  partTimeMarchPayroll: line?.partTimeMarchPayroll ?? 0,
  fullTimeEquivalent: line ? line.fullTimeEquivalent : null,
});

describe.runIf(rawCached)("raw files (data/raw/workforce)", () => {
  it("states: every line equals Census's time-series table", () => {
    const problems: string[] = [];
    for (const [scope, t] of Object.entries(BULK_TABLES) as [
      PublishedScope,
      (typeof BULK_TABLES)[PublishedScope],
    ][]) {
      const table = parseBulkTable(
        zipText(verified(t.url)!, new RegExp(`^${t.table}\\.dat$`)),
        t.govType,
        FIRST_YEAR,
      );
      for (const s of STATES) {
        for (const r of entryOf(files, s.fips).records.filter((x) => x.scope === scope)) {
          const rows = table.get(bulkKey(r.year, s.fips));
          const where = `${s.postal} ${scope} ${r.year}`;
          if (r.byFunction.kind !== "value") {
            expect(s.fips === DC_FIPS && scope === "state_government", where).toBe(true);
            expect([...(rows?.values() ?? [])].every((l) => l.totalEmployees === 0)).toBe(true);
            continue;
          }
          problems.push(
            ...publishedProblems(where, totalsValues(r.totals), entryOf(rows!, TOTAL_LINE.aggDesc)),
          );
          for (const f of WORKFORCE_FUNCTIONS) {
            const line = entryOf(rows!, WORKFORCE_FUNCTION_INFO[f].aggDesc);
            problems.push(
              ...publishedProblems(`${where} ${f}`, lineValues(r.byFunction.lines[f]), line),
            );
          }
        }
      }
    }
    expect(problems).toEqual([]);
  }, 120_000);

  it("states: every line equals the per-year published tables, but for the known revision", () => {
    const seen = new Set<unknown>();
    let compared = 0;
    for (const t of PUBLISHED_TABLES) {
      const bytes = verified(t.url)!;
      const keyedBy = t.kind === "estimates" ? "item" : "label";
      const lines =
        t.kind === "estimates"
          ? parseEstimatesFile(zipText(bytes, t.file), t.year)
          : parseWorkbook(bytes, t.scope);
      const result = reconcileTable(t.year, keyedBy, lines, (scope, fips) =>
        recordOf(fips, scope, t.year),
      );
      expect(result.problems, `${t.year} ${t.url}`).toEqual([]);
      for (const r of result.revisions) seen.add(r.revision);
      compared += result.compared;
    }
    expect(seen.size).toBe(PUBLISHED_REVISIONS.length);
    for (const r of PUBLISHED_REVISIONS) expect(seen.has(r)).toBe(true);
    // 4 years: 51 state-and-local and 50 state government lines, each total plus 32 functions.
    expect(compared).toBe(4 * 101 * 33);
  }, 120_000);

  it("state governments and cities: every line equals the Individual Unit Files", () => {
    const problems: string[] = [];
    for (const y of UNIT_YEARS) {
      const bytes = verified(y.url)!;
      const directory = parseUnitDirectory(zipText(bytes, y.idFile), y.year);
      const ids = new Set([
        ...STATES.map((s) => stateUnitId(alphaCode(s.fips))),
        ...cities.map((c) => recordOf(c.id, "city_government", y.year)!.censusUnit!.id),
      ]);
      const lines = parseUnitLines(zipText(bytes, y.dataFile), y.year, (id) => ids.has(id));
      for (const s of STATES.filter((x) => x.fips !== DC_FIPS)) {
        const own = entryOf(entryOf(lines, stateUnitId(alphaCode(s.fips))), TOTAL_LINE.item);
        const r = recordOf(s.fips, "state_government", y.year)!;
        problems.push(...stateRowProblems(`${s.postal} ${y.year} state row`, y.year, own, r));
      }
      for (const c of cities) {
        const r = recordOf(c.id, "city_government", y.year)!;
        const unit = entryOf(directory, r.censusUnit!.id);
        const where = `${c.name} ${y.year}`;
        expect(unit.name, where).toBe(r.censusUnit!.name);
        expect(unit.fipsState, where).toBe(c.id.slice(0, 2));
        const items = entryOf(lines, unit.id);
        if (r.byFunction.kind !== "value") throw new Error(`${where} has no lines`);
        problems.push(
          ...publishedProblems(where, totalsValues(r.totals), figures(items.get(TOTAL_LINE.item))),
        );
        for (const f of WORKFORCE_FUNCTIONS) {
          // A function Census doesn't list is a recorded zero.
          const line = figures(items.get(WORKFORCE_FUNCTION_INFO[f].item));
          problems.push(
            ...publishedProblems(`${where} ${f}`, lineValues(r.byFunction.lines[f]), line),
          );
        }
      }
    }
    expect(problems).toEqual([]);
  }, 300_000);
});
