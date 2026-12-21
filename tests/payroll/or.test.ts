// Oregon's payroll file (data/payroll/41.json): it validates, every reconciliation check holds,
// the latest year's headline figures equal sums done by hand from the State's and the Lottery's
// grouped rows, it reconciles with Census's survey in the documented band, it says the file has
// no wages, hire dates or appointment type, and it holds aggregates only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { OR_SALARY_BAND } from "../../pipeline/payroll/or/config.ts";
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
import { readSodaRows } from "../../pipeline/lib/soda.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const raw = readFileSync(join(ROOT, "data", "payroll", "41.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/41.json");
const YEARS = [2022, 2023, 2024, 2025, 2026];
const RAW = join(ROOT, "data", "raw", "payroll", "or");

describe("Oregon payroll", () => {
  it("covers fiscal 2022 to 2026 on the shared bins", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    expect(file.latest.year).toBe(2026);
    expect(file.kind).toBe("state");
    expect(file.yearBasis).toEqual({ kind: "fiscal", startMonth: 7 });
    expect(lastOf(file.years).headcountDate).toBe("2026-06-30");
    // The years held back, and why, are in the notes.
    expect(file.notes[0]).toContain("Fiscal 2015 to 2021 are in the State's file but not here");
    expect(file.notes[0]).toContain("2 governors in fiscal 2023");
  });

  it("records what the file publishes: pay rates and a schedule, no wages, hire dates or appointment type", () => {
    expect(file.fields).toEqual({
      payRates: true,
      hireDates: false,
      schedule: { kind: "published" },
      temporary: false,
      // Salaries only, of everyone who held a position during the year (request 18).
      wages: false,
      payTypes: false,
      headcount: { kind: "year" },
    });
    expect(file.labels.job).toEqual({ one: "job title", many: "job titles" });
    for (const y of file.years) {
      expect(y.wages).toEqual({ total: 0, regular: 0, overtime: 0, other: 0 });
      expect(y.peoplePaid).toBe(0);
      expect(y.temporary).toBe(0);
    }
    expect(file.latest.place.averageTenure).toBeNull();
    expect(file.definitions.wages).toContain("publishes no wages paid");
  });

  it("passes every check: agencies add up in every year", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    const tree = file.reconciliation.filter((r) => r.check === "tree_sum").map((r) => r.year);
    expect(tree).toEqual(YEARS);
    // No wages in the file, so no wage split or wage total to check.
    expect(file.reconciliation.some((r) => r.check === "wage_split")).toBe(false);
    expect(file.reconciliation.some((r) => r.check === "source_total")).toBe(false);
  });

  it("has the fiscal 2026 headline figures", () => {
    const y = lastOf(file.years);
    expect(y.headcount).toBe(49_040);
    expect(y.fullTimeSalary).toEqual({ count: 48_040, average: 99_921, median: 92_964 });
    expect(y.schedule).toEqual({ fullTime: 48_040, partTime: 995, other: 5 });
    expect(firstOf(file.latest.agencies).name).toBe("HUMAN SERVICES, DEPARTMENT OF");
    expect(firstOf(file.latest.agencies).n).toBe(12_013);
  });

  it.runIf(hasRaw(join(RAW, "fy2026.json")))(
    "recounts fiscal 2026 from the cached grouped rows",
    () => {
      type G = Record<string, string | undefined>;
      const state: G[] = readSodaRows(join(RAW, "fy2026.json"));
      const lottery = readSodaRows(join(RAW, "lottery.json")).filter(
        (g) => g.fiscal_year === "2026",
      );
      const totals: G[] = readSodaRows(join(RAW, "totals.json"));
      let people = 0;
      let rows = 0;
      const rates: number[] = [];
      const add = (n: number, schedule: string, job: string, salary: string | undefined) => {
        rows += n;
        if (schedule === "Hire Date and Term Date on Same Day" || job === "VOLUNTEER") return;
        people += n;
        const s = Number(salary ?? 0);
        if (schedule === "FULL TIME" && s > 0) for (let i = 0; i < n; i++) rates.push(s);
      };
      for (const g of state)
        add(
          Number(g.n),
          must(g.full_part_time, "g.full_part_time"),
          must(g.classification, "g.classification"),
          g.annual_salary,
        );
      const stateRows = rows;
      for (const g of lottery)
        add(
          Number(g.n),
          must(g.full_part_time, "g.full_part_time"),
          must(g.classification, "g.classification"),
          g.salary,
        );
      // The groups add up to the portal's own row count for the year.
      expect(stateRows).toBe(
        Number(
          must(
            totals.find((t) => t.fiscal_year === "2026"),
            "totals.find(…)",
          ).rows,
        ),
      );
      rates.sort((a, b) => a - b);
      const y = lastOf(file.years);
      expect(people).toBe(y.headcount);
      expect(rates.length).toBe(must(y.fullTimeSalary, "y.fullTimeSalary").count);
      const mid = rates.length / 2;
      const median =
        rates.length % 2
          ? itemAt(rates, (rates.length - 1) / 2)
          : (itemAt(rates, mid - 1) + itemAt(rates, mid)) / 2;
      expect(Math.round(median)).toBe(must(y.fullTimeSalary, "y.fullTimeSalary").median);
      expect(Math.round(rates.reduce((a, b) => a + b, 0) / rates.length)).toBe(
        must(y.fullTimeSalary, "y.fullTimeSalary").average,
      );
    },
    60_000,
  );

  it("reconciles with Census's survey in the documented bands, every year both have", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => r.year)).toEqual(YEARS.slice(0, -1));
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
      expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
      expect(r.note).toContain("Oregon Health & Science University");
    }
    // The file has no wages: its annual salaries stand in against Census's March payroll.
    const pay = file.reconciliation.filter((r) => r.check === "aspep_payroll");
    expect(pay.map((r) => r.year)).toEqual(YEARS.slice(0, -1));
    for (const r of pay) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(OR_SALARY_BAND.min);
      expect(r.ratio).toBeLessThanOrEqual(OR_SALARY_BAND.max);
      expect(r.note).toContain("annual salaries");
      expect(r.ours).toBeGreaterThan(3_000_000_000);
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
    // Oregon's file has no level between agency and classification.
    expect(L.agencies.every((a) => a.divisions === null)).toBe(true);
    expect(must(L.otherJobs, "L.otherJobs").groups).toBeGreaterThan(0);
    expect(file.suppression.note).toContain("fewer than 3 people");
    expect(file.gaps.map((g) => g.topic)).toEqual(expect.arrayContaining(["age", "benefits"]));
    expect(file.coverage.excludes.join(" ")).toContain("public universities");
  });

  it("holds no employee names or IDs", () => {
    // The person keys are made in memory ("s2026:12:3", "l2026:4:0"): none is in the file.
    expect(raw).not.toMatch(/"[sl]20\d\d:\d+:\d+"/);
    expect(raw).not.toMatch(/"\d{7,}"/);
    const keys = new Set<string>();
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      return v;
    });
    for (const k of ["person", "employee", "employeeName", "lastName", "firstName"])
      expect(keys.has(k)).toBe(false);
  });

  it("has a source for every receipt and check, and records the accepted terms", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "41.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      expect(ids.has(r.sourceId) || r.sourceId.startsWith("workforce-")).toBe(true);
    for (const s of sources) {
      expect(s.terms).toContain("accepted by the site owner on December 15, 2026");
      expect(s.terms).toContain("Public Domain");
    }
    // Every download is a SoQL aggregation on the portal: grouped rows with a count, or sums.
    for (const s of sources.filter((x) => x.sha256 !== null)) {
      expect(s.url).toMatch(
        /^https:\/\/data\.oregon\.gov\/resource\/(4cmg-5yp4|a4i6-ntr6)\.json\?/,
      );
      expect(new URL(s.url).searchParams.get("$query")).toMatch(/ GROUP BY /);
    }
  });
});
