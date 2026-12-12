// Every committed checkbook file: valid, sourced, private, reconciled. Each state also has its own
// tests/checkbooks/<st>.test.ts (coverage, category cases, figures recomputed from raw files).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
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

const files: CheckbookFile[] = readdirSync(DIR)
  .filter((f) => /^\d{2}\.json$/.test(f))
  .map((f) => validateCheckbookFile(read(join(DIR, f)), f));
const allSourceIds = new Set(
  readdirSync(join(ROOT, "data", "sources"))
    .filter((f) => f.endsWith(".json"))
    .flatMap((f) => validateSources(read(join(ROOT, "data", "sources", f)), f).map((s) => s.id)),
);

describe("checkbook files", () => {
  it("exist for the pilot states, each with its own test file", () => {
    expect(files.map((f) => f.state)).toEqual(expect.arrayContaining(["CT", "MN"]));
    for (const f of files)
      expect(
        existsSync(join(ROOT, "tests", "checkbooks", `${f.state.toLowerCase()}.test.ts`)),
        f.state,
      ).toBe(true);
  });

  describe.each(files.map((f) => [f.state, f] as const))("%s", (_st, file) => {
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

    it("compares every complete year that Census covers, with no unexplained gap", () => {
      const census = file.reconciliation.filter((r) => r.check === "census_ratio");
      expect(census.length).toBeGreaterThanOrEqual(5);
      for (const c of census) {
        expect(c.status).toBe("explained");
        expect(c.ratio).toBeGreaterThan(0.85);
        expect(c.ratio).toBeLessThan(1.5);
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
  });
});
