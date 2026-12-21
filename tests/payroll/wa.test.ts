// Washington's payroll file (data/payroll/53.json): it validates, every reconciliation check holds,
// the latest year's headline figures equal sums done by hand from the State's rows, it reconciles
// with Census's survey in the documented band, it holds aggregates only, and calendar 2010 is held
// back with a reader note.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROW_COLUMNS, rowsQuery, totalsQuery, WA } from "../../pipeline/payroll/wa/config.ts";
import { waCents } from "../../pipeline/payroll/wa/read.ts";
import {
  MIN_GROUP,
  SALARY_BINS,
  TENURE_BINS,
  validatePayrollFile,
  type PayrollFile,
} from "../../schema/payroll.ts";
import { validateSources } from "../../schema/validate.ts";
import { hasRaw } from "../support/raw.ts";
import { firstOf, itemAt, lastOf, must } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const raw = readFileSync(join(ROOT, "data", "payroll", "53.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/53.json");
const YEARS = [2011, 2012, 2013];
const RAW = join(ROOT, "data", "raw", "payroll", "wa");

describe("Washington payroll", () => {
  it("covers calendar 2011 to 2013 on the shared bins, 2010 held back with a note", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect(file.yearBasis).toEqual({ kind: "calendar" });
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    expect(file.latest.year).toBe(2013);
    expect(file.kind).toBe("state");
    for (const y of file.years) expect(y.headcountDate).toBe(`${y.year}-12-31`);
    expect(file.notes.some((n) => n.includes("calendar 2010, which is left out"))).toBe(true);
    expect(file.notes.some((n) => n.includes("hasn't published later years as a file"))).toBe(true);
  });

  it("says what the file publishes: earnings only, no rates, hire dates, schedule or split", () => {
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
    for (const a of file.latest.agencies) expect(a.divisions ?? null, a.name).toBeNull();
  });

  it("passes every check: wage split, the file's own total, agencies add up, the portal's sums", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    for (const check of ["wage_split", "source_total", "tree_sum"] as const) {
      const years = file.reconciliation.filter((r) => r.check === check).map((r) => r.year);
      expect(years, check).toEqual(YEARS);
    }
    // Three cross-checks a year against the portal's own figures: earnings, people and rows.
    const cross = file.reconciliation.filter((r) => r.check === "published_crosscheck");
    expect(cross.length).toBe(9);
    for (const r of cross) expect(r.ours).toBe(r.theirs);
  });

  it("has the 2013 headline figures", () => {
    const y = lastOf(file.years);
    expect(y.headcount).toBe(154_210);
    expect(y.peoplePaid).toBe(154_210);
    expect(y.wages.total).toBe(6_905_606_289);
    expect(y.medianWagesPaid).toBe(42_689);
    expect(y.paid100k).toBe(7_714);
    expect(y.paid150k).toBe(1_990);
    const L = file.latest;
    expect(L.agencies.length).toBe(127);
    expect(firstOf(L.agencies).name).toBe("University of Washington");
    expect(firstOf(L.agencies).n).toBe(43_980);
  });

  it.runIf(hasRaw(join(RAW, "rows.csv")))(
    "recounts 2013 from the cached rows",
    () => {
      const lines = readFileSync(join(RAW, "rows.csv"), "utf8").trim().split("\n");
      // The answer holds the name-free columns and nothing else.
      expect(lines[0]).toBe(ROW_COLUMNS.map((c) => `"${c}"`).join(","));
      let cents = 0;
      let rows = 0;
      const paid = new Map<string, number>();
      for (const line of lines.slice(1)) {
        const cells = must(line.match(/"((?:[^"]|"")*)"/g), "line.match(…)").map((c) =>
          c.slice(1, -1),
        );
        const person = firstOf(cells);
        const c = waCents(itemAt(cells, 7), line);
        if (c === 0) continue;
        rows++;
        cents += c;
        paid.set(person, (paid.get(person) ?? 0) + c);
      }
      const y = lastOf(file.years);
      expect(lines.length - 1).toBe(339_763);
      expect(rows).toBe(170_924);
      expect(Math.round(cents / 100)).toBe(y.wages.total);
      expect(paid.size).toBe(y.headcount);
      expect([...paid.values()].filter((v) => v >= 10_000_000).length).toBe(y.paid100k);
    },
    60_000,
  );

  it("reconciles with Census's state government count in the documented band", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => r.year)).toEqual([2012, 2013]);
    expect(file.aspepBand.min).toBe(0.92);
    expect(file.aspepBand.max).toBe(1.1);
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
      expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
      expect(r.note).toContain("state government employees");
      expect(r.note).toContain("student employees");
    }
    const wages = file.reconciliation.filter((r) => r.check === "aspep_payroll");
    expect(wages.map((r) => r.year)).toEqual([2012, 2013]);
    for (const r of wages) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThan(11);
      expect(r.ratio).toBeLessThan(13);
    }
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
    expect(raw).not.toMatch(/"(person|employee|employeename|employee_name|row)"\s*:/);
    const keys = new Set<string>();
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      return v;
    });
    for (const k of ["person", "employee", "employeename", "employee_name", "employeeName", "row"])
      expect(keys.has(k)).toBe(false);
  });

  it("has a source for every receipt and check, no query returns a name, and the terms are recorded", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "53.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      expect(ids.has(r.sourceId) || r.sourceId.startsWith("workforce-")).toBe(true);
    // employeename appears only inside the person key's window function, never as a column.
    expect(rowsQuery.split("employeename").length - 1).toBe(1);
    expect(rowsQuery).toContain("min(:id) OVER (PARTITION BY employeename) AS person");
    // The totals query returns only counts of names.
    expect(totalsQuery.split("employeename").length - 1).toBe(WA.dataYears.length);
    expect(
      totalsQuery.replace(
        /count\(DISTINCT case\(salary\d{4} > 0, employeename, true, NULL\)\)/g,
        "",
      ),
    ).not.toContain("employeename");
    for (const s of sources.filter((x) => x.sha256 !== null))
      expect(s.url).toMatch(
        /^https:\/\/data\.wa\.gov\/(resource|api\/views)\/y3ds-rkew\.(csv|json)/,
      );
    for (const s of sources) {
      expect(s.terms).toContain("Public Domain");
      expect(s.terms).toContain("accepted by the site owner on December 15, 2026");
    }
  });
});
