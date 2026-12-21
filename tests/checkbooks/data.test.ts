// Every committed checkbook file: valid, sourced, private, reconciled. Each state also has its own
// tests/checkbooks/<st>.test.ts (coverage, category cases, figures recomputed from raw files).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CENSUS_BAND_MAX_WIDTH,
  CHECKBOOK_CATEGORIES,
  INDIVIDUALS_LABEL,
  validateCheckbookFile,
  type CheckbookFile,
} from "../../schema/checkbook.ts";
import { validateSources } from "../../schema/validate.ts";
import { classifyName } from "../../pipeline/checkbooks/lib/person.ts";
import { loadPlaces, placeFolder } from "../../pipeline/lib/places.ts";
import { z } from "zod";
import { readJson } from "../../shared/read-json.ts";
import { must } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const DIR = join(ROOT, "data", "checkbooks");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));

// A file that fails validation (for example one still being written by another agent) fails its
// own "validates" test below instead of stopping every other file's tests.
const loaded = readdirSync(DIR)
  .filter((f) => /^(\d{2}|\d{7})\.json$/.test(f))
  .map((f) => {
    try {
      return { name: f, file: validateCheckbookFile(read(join(DIR, f)), f), error: null };
    } catch (e) {
      return { name: f, file: null, error: e as Error };
    }
  });
const files: CheckbookFile[] = loaded.flatMap((l) => (l.file ? [l.file] : []));
const allSourceIds = new Set(
  readdirSync(join(ROOT, "data", "sources"), { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".json"))
    .flatMap((f) => validateSources(read(join(ROOT, "data", "sources", f)), f).map((s) => s.id)),
);

const isCity = (f: CheckbookFile) => f.placeId.length === 7;

const PLACES = loadPlaces(ROOT);

/** A place's test file is named for its pipeline folder: "mn.test.ts", "ca-san-francisco.test.ts". */
function testFileFor(f: CheckbookFile): string {
  const place = PLACES.find((p) => p.id === f.placeId);
  if (place === undefined) throw new Error(`${f.placeId} is not a place the site covers`);
  return `${placeFolder(place)}.test.ts`;
}

/** The parts of a place file (schema/validate.ts) these checks read. */
const placeRecords = z.looseObject({
  records: z.array(
    z.looseObject({
      scope: z.string(),
      fiscalYear: z.number(),
      spending: z.looseObject({ total: z.looseObject({ kind: z.string() }) }),
    }),
  ),
});
const readPlace = (f: CheckbookFile) =>
  readJson(join(ROOT, "data", "places", `${f.placeId}.json`), placeRecords);

// The Census government a checkbook is compared with: its city's or its state's, or state and
// local combined where Census records no state government at all (the District of Columbia).
function censusScope(f: CheckbookFile): string {
  if (isCity(f)) return "city_government";
  const state = readPlace(f).records.filter((r) => r.scope === "state_government");
  return state.length > 0 && state.every((r) => r.spending.total.kind === "not_applicable")
    ? "state_and_local"
    : "state_government";
}

// Every complete year of the file that Census covers (data/places/<id>.json) is compared, and at
// least one is required. Census city data ends earlier than states', and a source may start late.
function censusYears(f: CheckbookFile): Set<number> {
  const place = readPlace(f);
  const scope = censusScope(f);
  return new Set(
    place.records
      .filter((r) => r.scope === scope && r.spending.total.kind === "value")
      .map((r) => r.fiscalYear),
  );
}
// Each file declares the Census ratio it expects (coverage.censusRatioBand) and why; a checkbook
// that leaves out payroll or whole agencies sits lower than a full one, and says so there.

describe("checkbook files", () => {
  it.each(loaded.map((l) => [l.name, l.error] as const))("%s validates", (_name, error) => {
    if (error) throw error;
  });

  it("exist for the pilot states, each with its own test file (a city's named for its code)", () => {
    expect(files.map((f) => f.state)).toEqual(expect.arrayContaining(["CT", "MN"]));
    for (const f of files)
      expect(existsSync(join(ROOT, "tests", "checkbooks", testFileFor(f))), f.placeId).toBe(true);
  });

  describe.each(files.map((f) => [isCity(f) ? f.placeId : f.state, f] as const))(
    "%s",
    (_id, file) => {
      it("is named for its place and covers its stated years in order", () => {
        const years = file.years.map((y) => y.fiscalYear);
        expect(years[0]).toBe(file.coverage.firstYear);
        expect(years.at(-1)).toBe(file.coverage.lastYear);
        // No gaps unless every missing year inside the range is listed with its reason.
        const missing = new Set(file.coverage.missingYears.map((m) => m.fiscalYear));
        const expected: number[] = [];
        for (let y = file.coverage.firstYear; y <= file.coverage.lastYear; y++)
          if (!missing.has(y)) expected.push(y);
        expect(years).toEqual(expected);
        for (const m of file.coverage.missingYears)
          expect(m.reason.trim().length, `missing FY${m.fiscalYear} reason`).toBeGreaterThan(0);
        expect(file.years.every((y) => y.complete)).toBe(true);
      });

      it("points every receipt and check at a published source", () => {
        for (const y of file.years)
          for (const r of Object.values(y.receipts))
            if (r) expect(allSourceIds, r.sourceId).toContain(r.sourceId);
        for (const r of file.reconciliation) expect(allSourceIds, r.sourceId).toContain(r.sourceId);
      });

      it("names no one: every listed payee is an organization by its name or the state's records", () => {
        for (const y of file.years) {
          if (!("rows" in y.payees)) continue;
          expect(y.payees.individuals.label).toBe(INDIVIDUALS_LABEL);
          for (const r of y.payees.rows) {
            expect(classifyName(r.name).kind, r.name).not.toBe("person");
            for (const n of r.originalNames) expect(classifyName(n).kind, n).not.toBe("person");
          }
        }
      });

      it("logs withheld payees for every year", () => {
        expect(file.redactionLog.years.map((y) => y.fiscalYear)).toEqual(
          file.years.map((y) => y.fiscalYear),
        );
        for (const y of file.years) {
          if (!("rows" in y.payees)) continue;
          const log = must(
            file.redactionLog.years.find((r) => r.fiscalYear === y.fiscalYear),
            "file.redactionLog.years.find(…)",
          );
          const people = log.byReason
            .filter((r) => r.reason !== "unverified_name_held")
            .reduce((s, r) => s + r.amount, 0);
          expect(Math.abs(people - y.payees.individuals.amount)).toBeLessThanOrEqual(
            log.byReason.length,
          );
        }
      });

      it("adds up: categories, agencies, payees and months against each year's total", () => {
        const checks = file.reconciliation.filter((r) =>
          ["category_sum", "agency_sum", "payee_sum", "monthly_sum"].includes(r.check),
        );
        expect(checks.length).toBeGreaterThanOrEqual(file.years.length * 2);
        expect(checks.every((c) => c.status === "pass")).toBe(true);
      });

      it("declares what it includes and excludes, and a justified, narrow Census ratio band", () => {
        const { scope, censusRatioBand: band } = file.coverage;
        expect(scope.includes.length).toBeGreaterThan(0);
        expect(scope.excludes.length).toBeGreaterThan(0);
        expect(band.justification.trim().length, "band justification").toBeGreaterThanOrEqual(40);
        expect(band.max - band.min, "band width").toBeLessThanOrEqual(CENSUS_BAND_MAX_WIDTH + 1e-9);
      });

      it("compares every complete year that Census covers, inside its declared band", () => {
        const census = file.reconciliation.filter((r) => r.check === "census_ratio");
        const { min, max, exceptions = [] } = file.coverage.censusRatioBand;
        expect(exceptions.length, "exceptions").toBeLessThanOrEqual(2);
        const overlap = file.years.map((y) => y.fiscalYear).filter((y) => censusYears(file).has(y));
        if (overlap.length === 0) {
          // No complete year of the file is a Census year (a source that publishes only the latest
          // years, while Census lags): no Census check, but at least one explained ACFR comparison
          // year, and the coverage notes must say Census could not be compared.
          expect(census, "no census_ratio checks without overlap").toHaveLength(0);
          const acfr = file.reconciliation.filter(
            (r) =>
              r.check === "state_ledger_ratio" &&
              r.status === "explained" &&
              file.years.some((y) => y.fiscalYear === r.fiscalYear),
          );
          expect(acfr.length, "explained ACFR comparison years").toBeGreaterThanOrEqual(1);
          expect(
            /census/i.test(file.coverage.censusRatioBand.justification),
            "coverage band justification says no Census year overlaps",
          ).toBe(true);
          return;
        }
        expect(census.map((c) => c.fiscalYear).sort()).toEqual(overlap.sort());
        if (censusScope(file) === "state_and_local") {
          // Not the state government figure the other states compare with: every check and the
          // band's justification must say what it is compared with.
          const label = /state and local government/i;
          for (const c of census) expect(c.note, `FY${c.fiscalYear} note`).toMatch(label);
          expect(file.coverage.censusRatioBand.justification).toMatch(label);
        }
        for (const c of census) {
          expect(c.status).toBe("explained");
          expect(c.ratio, `FY${c.fiscalYear} ratio`).not.toBeNull();
          const ratio = c.ratio ?? Number.NaN;
          const outside = ratio < min || ratio > max;
          const exception = exceptions.find((e) => e.fiscalYear === c.fiscalYear);
          if (!outside) continue;
          expect(
            exception,
            `FY${c.fiscalYear} ratio ${ratio} is outside the band: list it`,
          ).toBeDefined();
          expect(
            must(exception, "exception").reason.trim().length,
            `FY${c.fiscalYear} reason`,
          ).toBeGreaterThanOrEqual(40);
          expect(
            Math.abs(must(exception, "exception").ratio - ratio),
            `FY${c.fiscalYear} listed ratio`,
          ).toBeLessThanOrEqual(0.01);
        }
      });

      it("a file that documents no independent source total has hand-checked yearly totals", () => {
        const totals = file.reconciliation.filter((r) => r.check === "source_total");
        const none = file.coverage.sourceTotal;
        if (!none) return; // other files keep whatever source_total checks they have
        expect(totals.length, "source_total checks").toBe(0);
        // The place's test file holds yearly totals summed by hand (at least five, or all years).
        const text = readFileSync(
          join(ROOT, "tests", "checkbooks", testFileFor(file)),
          "utf8",
        ).replace(/[_,]/g, "");
        const found = file.years.filter((y) => text.includes(String(y.total)));
        expect(found.length, "yearly totals found in the place's test file").toBeGreaterThanOrEqual(
          Math.min(5, file.years.length),
        );
      });

      it("keeps the categories it maps, and few unmapped dollars", () => {
        for (const y of file.years) {
          if (!Array.isArray(y.byCategory)) continue;
          expect(y.byCategory.map((c) => c.category)).toEqual([...CHECKBOOK_CATEGORIES]);
          const unmapped = y.byCategory
            .flatMap((c) => c.stateCategories)
            .filter((s) => s.rule === "unmapped")
            .reduce((s, c) => s + Math.abs(c.amount), 0);
          expect(unmapped).toBeLessThanOrEqual(y.total * 0.001);
        }
      });
    },
  );
});
