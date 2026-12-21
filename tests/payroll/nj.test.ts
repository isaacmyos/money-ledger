// New Jersey's payroll file (data/payroll/34.json): it validates, every reconciliation check holds,
// the latest year's headline figures equal a hand sum of the cached YourMoney file, it reconciles
// with Census's survey in the documented band, and it holds aggregates only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { csvFileRecords } from "../../pipeline/checkbooks/lib/csv-stream.ts";
import {
  MIN_DIVISION,
  MIN_GROUP,
  SALARY_BINS,
  TENURE_BINS,
  validatePayrollFile,
  type PayrollFile,
} from "../../schema/payroll.ts";
import { validateSources } from "../../schema/validate.ts";
import { hasRaw } from "../support/raw.ts";
import { itemAt, lastOf, must } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const raw = readFileSync(join(ROOT, "data", "payroll", "34.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/34.json");
const RAW = join(ROOT, "data", "raw", "payroll", "nj");
const YEARS = Array.from({ length: 16 }, (_, i) => 2010 + i);

describe("New Jersey payroll", () => {
  it("covers calendar 2010 to 2025 on the shared bins", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect(file.yearBasis).toEqual({ kind: "calendar" });
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    expect(file.latest.year).toBe(2025);
    for (const y of file.years) expect(y.headcountDate).toBe(`${y.year}-12-31`);
  });

  it("passes every check: wage split, the file's own totals, agencies add up, the DETAIL rows", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    for (const check of ["wage_split", "source_total", "tree_sum"] as const) {
      const years = file.reconciliation.filter((r) => r.check === check).map((r) => r.year);
      expect(years, check).toEqual(YEARS);
    }
    const detail = file.reconciliation.filter((r) => r.check === "published_crosscheck");
    expect(detail).toHaveLength(YEARS.length * 2);
    expect(detail.every((r) => r.status === "pass")).toBe(true);
  });

  it("has the latest year's headline figures", () => {
    const y = lastOf(file.years);
    expect(y.headcount).toBe(65_560);
    expect(y.peoplePaid).toBe(77_265);
    expect(y.fullTimeSalary?.median).toBe(84_017);
    expect(y.wages.total).toBe(5_905_316_951);
    expect(y.wages.overtime).toBe(412_582_116);
  });

  it.runIf(hasRaw(join(RAW, "master-2025.csv"), join(RAW, "master-2026.csv")))(
    "equals a hand sum of the cached 2025 and 2026 files",
    async () => {
      const paid2026 = new Set<string>();
      for await (const r of csvFileRecords(join(RAW, "master-2026.csv")))
        if (Number(r.master_ytd_regular_pay) > 0) paid2026.add(must(r.payroll_id, "r.payroll_id"));
      let headcount = 0;
      let peoplePaid = 0;
      let totalCents = 0;
      let otCents = 0;
      const salaries: number[] = [];
      for await (const r of csvFileRecords(join(RAW, "master-2025.csv"))) {
        expect(Object.keys(r).some((k) => k.includes("name") && !k.endsWith("_desc"))).toBe(false);
        const earn = Number(r.master_ytd_earnings);
        totalCents += Math.round(earn * 100);
        otCents += Math.round(Number(r.master_ytd_overtime_payments) * 100);
        if (earn > 0) peoplePaid++;
        if (!paid2026.has(must(r.payroll_id, "r.payroll_id"))) continue;
        headcount++;
        const s = Number(r.salary_hourly_rate);
        if (r.compensation_method === "ANNUAL SALARY" && s > 0) salaries.push(s);
      }
      salaries.sort((a, b) => a - b);
      const h = salaries.length >> 1;
      const median = Math.round(
        salaries.length % 2 === 1
          ? itemAt(salaries, h)
          : (itemAt(salaries, h - 1) + itemAt(salaries, h)) / 2,
      );
      const y = lastOf(file.years);
      expect(headcount).toBe(y.headcount);
      expect(peoplePaid).toBe(y.peoplePaid);
      expect(Math.round(totalCents / 100)).toBe(y.wages.total);
      expect(Math.round(otCents / 100)).toBe(y.wages.overtime);
      expect(salaries.length).toBe(must(y.fullTimeSalary, "y.fullTimeSalary").count);
      expect(median).toBe(must(y.fullTimeSalary, "y.fullTimeSalary").median);
    },
    60_000,
  );

  it("reconciles with Census's survey in the documented band, every year both have", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => r.year)).toEqual(YEARS.filter((y) => y >= 2012));
    expect(file.aspepBand).toMatchObject({ min: 0.38, max: 0.5 });
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
      expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
      expect(r.note).toContain("colleges and universities");
    }
    const wages = file.reconciliation.filter((r) => r.check === "aspep_payroll");
    expect(wages).toHaveLength(head.length);
    expect(wages.every((r) => r.status === "explained")).toBe(true);
    for (const r of wages) expect(r.ratio).toBeGreaterThan(5);
  });

  it("lists no group under the suppression size, and says so", () => {
    const L = file.latest;
    const groups = [
      ...L.agencies,
      ...L.jobs,
      ...L.agencies.flatMap((a) => [...a.jobs, ...(a.divisions ?? [])]),
      ...L.agencies.flatMap((a) => (a.divisions ?? []).flatMap((d) => d.jobs)),
      ...file.years.flatMap((y) => y.agencies),
    ];
    expect(groups.length).toBeGreaterThan(3000);
    for (const g of groups) expect(g.n, g.name).toBeGreaterThanOrEqual(MIN_GROUP);
    for (const a of L.agencies)
      for (const d of a.divisions ?? []) expect(d.n).toBeGreaterThanOrEqual(MIN_DIVISION);
    expect(must(L.otherJobs, "L.otherJobs").groups).toBeGreaterThan(0);
    expect(file.suppression.note).toContain("fewer than 3 people");
    expect(file.gaps.map((g) => g.topic)).toEqual(expect.arrayContaining(["age", "benefits"]));
    expect(file.coverage.excludes.join(" ")).toContain("independent authorities");
  });

  it("holds no employee names or IDs", () => {
    // The receipts name the PAYROLL_ID column; no name column and no person key appears.
    expect(raw).not.toMatch(/full_name|last_name|first_name|middle_initial|"person"/i);
    const keys = new Set<string>();
    const strings: string[] = [];
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      if (typeof v === "string") strings.push(v);
      return v;
    });
    for (const k of ["person", "employee", "employeeName", "id_number", "payrollId"])
      expect(keys.has(k)).toBe(false);
    // No string in the file is a bare number (a payroll number would be one).
    expect(strings.filter((s) => /^\d{4,}$/.test(s))).toEqual([]);
  });

  it("has a source for every receipt and check", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "34.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      if (!r.check.startsWith("aspep")) expect(ids.has(r.sourceId), r.sourceId).toBe(true);
    for (const s of sources.filter((x) => x.sha256 !== null)) {
      expect(s.url).toMatch(/^https:\/\/data\.nj\.gov\/resource\/iqwc-r2w7\.csv\?/);
      expect(decodeURIComponent(s.url)).not.toMatch(/name(?!_desc)/i);
    }
  });
});
