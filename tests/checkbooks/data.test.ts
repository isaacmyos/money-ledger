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
const sourcesByFile = new Map(
  readdirSync(join(ROOT, "data", "sources"))
    .filter((f) => f.endsWith(".json"))
    .map((f) => [f, validateSources(read(join(ROOT, "data", "sources", f)), f)] as const),
);
const allSourceIds = new Set([...sourcesByFile.values()].flatMap((l) => l.map((s) => s.id)));

const isCity = (f: CheckbookFile) => f.placeId.length === 7;

/** A state's test file is named for its postal code; a city's for its code (data/sources/checkbooks-<code>.json). */
function testFileFor(f: CheckbookFile): string {
  if (!isCity(f)) return `${f.state.toLowerCase()}.test.ts`;
  const id = f.years[0]!.receipts.total.sourceId;
  for (const [name, list] of sourcesByFile) {
    const m = /^checkbooks-(.+)\.json$/.exec(name);
    if (m && list.some((s) => s.id === id)) return `${m[1]}.test.ts`;
  }
  throw new Error(`No checkbooks-<code> sources file holds ${id} (place ${f.placeId})`);
}

// Census general expenditure for cities is published to fiscal 2023, so a city whose checkbook
// starts in 2022 can have only two comparable years; states have Census through the latest year.
const MIN_CENSUS_YEARS = { state: 5, city: 2 } as const;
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
        expect(years).toEqual(years.map((_, i) => file.coverage.firstYear + i));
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
          const log = file.redactionLog.years.find((r) => r.fiscalYear === y.fiscalYear)!;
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
        const kind = isCity(file) ? "city" : "state";
        const { min, max, exceptions = [] } = file.coverage.censusRatioBand;
        expect(exceptions.length, "exceptions").toBeLessThanOrEqual(2);
        expect(census.length).toBeGreaterThanOrEqual(MIN_CENSUS_YEARS[kind]);
        for (const c of census) {
          expect(c.status).toBe("explained");
          const outside = c.ratio < min || c.ratio > max;
          const exception = exceptions.find((e) => e.fiscalYear === c.fiscalYear);
          if (!outside) continue;
          expect(
            exception,
            `FY${c.fiscalYear} ratio ${c.ratio} is outside the band: list it`,
          ).toBeDefined();
          expect(
            exception!.reason.trim().length,
            `FY${c.fiscalYear} reason`,
          ).toBeGreaterThanOrEqual(40);
          expect(
            Math.abs(exception!.ratio - c.ratio),
            `FY${c.fiscalYear} listed ratio`,
          ).toBeLessThanOrEqual(0.01);
        }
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
