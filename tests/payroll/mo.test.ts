// Missouri's payroll file (data/payroll/29.json): it validates, every reconciliation check holds,
// the latest year's headline figures equal sums done by hand from the State's rows, it reconciles
// with Census's survey in the documented band, and it holds aggregates only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  MO_DATASETS,
  ROW_COLUMNS,
  rowsQuery,
  totalsQuery,
} from "../../pipeline/payroll/mo/config.ts";
import { moCents } from "../../pipeline/payroll/mo/read.ts";
import {
  MIN_GROUP,
  SALARY_BINS,
  TENURE_BINS,
  validatePayrollFile,
  type PayrollFile,
} from "../../schema/payroll.ts";
import { validateSources } from "../../schema/validate.ts";
import { hasRaw } from "../support/raw.ts";
import { firstOf, lastOf, must } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const raw = readFileSync(join(ROOT, "data", "payroll", "29.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/29.json");
const YEARS = Array.from({ length: 19 }, (_, i) => 2007 + i);
const RAW = join(ROOT, "data", "raw", "payroll", "mo");

describe("Missouri payroll", () => {
  it("covers calendar 2007 to 2025 on the shared bins", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect(Object.keys(MO_DATASETS).map(Number)).toEqual(YEARS);
    expect(file.yearBasis).toEqual({ kind: "calendar" });
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    expect(file.latest.year).toBe(2025);
    expect(file.kind).toBe("state");
    for (const y of file.years) expect(y.headcountDate).toBe(`${y.year}-12-31`);
  });

  it("says what the file publishes: gross pay only, no rates, hire dates, schedule or split", () => {
    expect(file.fields).toEqual({
      payRates: false,
      hireDates: false,
      schedule: { kind: "none" },
      temporary: false,
      wages: true,
      payTypes: false,
      headcount: { kind: "year" },
    });
    for (const y of file.years) {
      expect(y.fullTimeSalary).toBeNull();
      expect(y.temporary).toBe(0);
      expect(y.wages.overtime).toBe(0);
      expect(y.wages.other).toBe(0);
      expect(y.wages.regular).toBe(y.wages.total);
    }
    expect(file.latest.place.averageTenure).toBeNull();
    // No level between agency and title.
    for (const a of file.latest.agencies) expect(a.divisions ?? null, a.name).toBeNull();
  });

  it("passes every check: wage split, the file's own total, agencies add up, the portal's sums", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    for (const check of ["wage_split", "source_total", "tree_sum"] as const) {
      const years = file.reconciliation.filter((r) => r.check === check).map((r) => r.year);
      expect(years, check).toEqual(YEARS);
    }
    // Two cross-checks a year against the portal's own figures: gross pay summed and people.
    const cross = file.reconciliation.filter((r) => r.check === "published_crosscheck");
    expect(cross.length).toBe(38);
    for (const r of cross) expect(r.ours).toBe(r.theirs);
  });

  it("has the 2025 headline figures", () => {
    const y = lastOf(file.years);
    expect(y.headcount).toBe(63_716);
    expect(y.peoplePaid).toBe(63_716);
    expect(y.wages.total).toBe(2_918_769_711);
    expect(y.medianWagesPaid).toBe(45_393);
    expect(y.paid100k).toBe(3_204);
    expect(y.paid150k).toBe(657);
    const L = file.latest;
    expect(L.agencies.length).toBe(25);
    expect(firstOf(L.agencies).name).toBe("CORRECTIONS");
    expect(firstOf(L.agencies).n).toBe(11_876);
  });

  it.runIf(hasRaw(join(RAW, "2025.csv")))(
    "recounts 2025 from the cached rows",
    () => {
      const lines = readFileSync(join(RAW, "2025.csv"), "utf8").trim().split("\n");
      // The answer holds the four name-free columns and nothing else.
      expect(lines[0]).toBe(ROW_COLUMNS.map((c) => `"${c}"`).join(","));
      let cents = 0;
      const paid = new Map<string, number>();
      for (const line of lines.slice(1)) {
        const cells = must(line.match(/"((?:[^"]|"")*)"/g), "line.match(…)").map((c) =>
          c.slice(1, -1),
        );
        const [person, , , pay] = cells;
        const c = moCents(must(pay, "pay"), line);
        cents += c;
        paid.set(must(person, "person"), (paid.get(must(person, "person")) ?? 0) + c);
      }
      const y = lastOf(file.years);
      expect(lines.length - 1).toBe(73_744);
      expect(Math.round(cents / 100)).toBe(y.wages.total);
      expect(paid.size).toBe(63_717);
      expect([...paid.values()].filter((v) => v > 0).length).toBe(y.headcount);
    },
    60_000,
  );

  it("reconciles with Census's state government count in the documented band, every year", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => r.year)).toEqual(YEARS.filter((y) => y >= 2012));
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
      expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
      expect(r.note).toContain("state government employees");
      expect(r.note).toContain("universities");
    }
    const wages = file.reconciliation.filter((r) => r.check === "aspep_payroll");
    expect(wages.map((r) => r.year)).toEqual(YEARS.filter((y) => y >= 2012));
    expect(wages.every((r) => r.status === "explained")).toBe(true);
  });

  it("lists no group under the suppression size, and says so", () => {
    const L = file.latest;
    const groups = [
      ...L.agencies,
      ...L.jobs,
      ...L.agencies.flatMap((a) => a.jobs),
      ...file.years.flatMap((y) => y.agencies),
    ];
    expect(groups.length).toBeGreaterThan(1000);
    for (const g of groups) expect(g.n, g.name).toBeGreaterThanOrEqual(MIN_GROUP);
    expect(must(L.otherJobs, "L.otherJobs").groups).toBeGreaterThan(0);
    expect(file.suppression.note).toContain("fewer than 3 people");
    expect(file.gaps.map((g) => g.topic)).toEqual(
      expect.arrayContaining(["age", "benefits", "hours", "demographics"]),
    );
  });

  it("holds no employee names or IDs", () => {
    expect(raw).not.toMatch(/"\d{7,}"/);
    expect(raw).not.toMatch(/row-[\w.~]{4}[-_.~]/);
    expect(raw).not.toMatch(/"(person|employee|employee_name|row)"\s*:/);
    const keys = new Set<string>();
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      return v;
    });
    for (const k of ["person", "employee", "employee_name", "employeeName", "row"])
      expect(keys.has(k)).toBe(false);
  });

  it("has a source for every receipt and check, no query returns a name, and the terms are recorded", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "29.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      expect(ids.has(r.sourceId) || r.sourceId.startsWith("workforce-")).toBe(true);
    for (const y of YEARS) {
      // employee_name appears only inside the person key's window function and the withheld-name
      // test, never as a returned column.
      const q = rowsQuery(y);
      expect(q.split("employee_name").length - 1, `${y}`).toBe(2);
      expect(q).toContain("OVER (PARTITION BY employee_name)) AS person");
      expect(
        q
          .replace("starts_with(employee_name, 'PROTECTED (PUBLIC SAFETY)')", "")
          .replace("PARTITION BY employee_name", ""),
      ).not.toContain("employee_name");
    }
    // The totals query returns only counts of names.
    expect(totalsQuery).toContain("count(DISTINCT case(");
    expect(
      totalsQuery
        .replaceAll("starts_with(employee_name, 'PROTECTED (PUBLIC SAFETY)')", "")
        .replace("true, employee_name)) AS named", ""),
    ).not.toContain("employee_name");
    for (const s of sources.filter((x) => x.sha256 !== null))
      expect(s.url).toMatch(
        /^https:\/\/data\.mo\.gov\/resource\/[a-z0-9]{4}-[a-z0-9]{4}\.(csv|json)\?/,
      );
    for (const s of sources) {
      expect(s.terms).toContain("https://mo.gov/data-policy");
      expect(s.terms).toContain("accepted by the site owner on December 15, 2026");
    }
  });
});
