// Minnesota's payroll file (data/payroll/27.json): it validates, every reconciliation check holds,
// the figures equal the Minnesota Money Ledger's from the same MMB files, it reconciles with
// Census's survey in the documented band, and it holds aggregates only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MN_SITE_FIGURES } from "../../pipeline/payroll/mn/config.ts";
import {
  MIN_DIVISION,
  MIN_GROUP,
  SALARY_BINS,
  TENURE_BINS,
  validatePayrollFile,
  type PayrollFile,
} from "../../schema/payroll.ts";
import { validateSources } from "../../schema/validate.ts";
import { firstOf, lastOf, must } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const raw = readFileSync(join(ROOT, "data", "payroll", "27.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/27.json");

describe("Minnesota payroll", () => {
  it("covers fiscal 2016 to 2026 on the shared bins", () => {
    expect(file.years.map((y) => y.year)).toEqual([
      2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026,
    ]);
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    expect(file.latest.year).toBe(2026);
    // MMB's files publish everything the pages show.
    expect(file.fields).toEqual({
      payRates: true,
      hireDates: true,
      schedule: { kind: "published" },
      temporary: true,
      wages: true,
      payTypes: true,
      headcount: { kind: "date" },
    });
  });

  it("passes every check: wage split, the file's own totals, agencies add up", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    for (const check of ["wage_split", "source_total", "tree_sum"] as const) {
      const years = file.reconciliation.filter((r) => r.check === check).map((r) => r.year);
      expect(years, check).toEqual(file.years.map((y) => y.year));
    }
  });

  it("equals the Minnesota Money Ledger's employees, wages and overtime, fiscal 2020 to 2026", () => {
    for (const [fy, site] of Object.entries(MN_SITE_FIGURES)) {
      const y = must(
        file.years.find((x) => x.year === Number(fy)),
        "file.years.find(…)",
      );
      expect(y.headcount, fy).toBe(site.active);
      expect(Math.round(y.wages.total / 1e5) / 10, fy).toBeCloseTo(site.wagesMillions, 1);
      expect(Math.round(y.wages.overtime / 1e5) / 10, fy).toBeCloseTo(site.otMillions, 1);
    }
    // The headline figures of fiscal 2026, by hand from the MMB file.
    const y = lastOf(file.years);
    expect(y.headcount).toBe(60_373);
    expect(y.peoplePaid).toBe(69_125);
    expect(y.fullTimeSalary?.median).toBe(85_796);
    expect(y.wages.total).toBe(5_293_567_368);
  });

  it("reconciles with Census's survey in the documented band, every year both have", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => r.year)).toEqual([
      2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025,
    ]);
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
      expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
      expect(r.note).toContain("University of Minnesota");
    }
    const wages = file.reconciliation.filter((r) => r.check === "aspep_payroll");
    expect(wages.every((r) => r.status === "explained")).toBe(true);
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
    expect(groups.length).toBeGreaterThan(5000);
    for (const g of groups) expect(g.n, g.name).toBeGreaterThanOrEqual(MIN_GROUP);
    for (const a of L.agencies)
      for (const d of a.divisions ?? []) expect(d.n).toBeGreaterThanOrEqual(MIN_DIVISION);
    expect(file.suppression.note).toContain("fewer than 3 people");
    expect(file.gaps.map((g) => g.topic)).toEqual(expect.arrayContaining(["age", "benefits"]));
    expect(file.coverage.excludes.join(" ")).toContain("University of Minnesota");
  });

  it("holds no employee names or IDs", () => {
    // MMB's TEMPORARY_ID is 12 digits; nothing that long appears anywhere in the file.
    expect(raw).not.toMatch(/\b\d{12}\b/);
    expect(raw).not.toMatch(/TEMPORARY_ID"|EMPLOYEE_NAME"|"person"/);
    // Every name in the file is an agency, division or job title.
    const keys = new Set<string>();
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      return v;
    });
    for (const k of ["person", "employee", "employeeName", "id_number"])
      expect(keys.has(k)).toBe(false);
  });

  it("has a source for every receipt and check", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "27.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const s of sources.filter((x) => x.sha256 !== null))
      expect(s.url).toMatch(/^https:\/\/mn\.gov\/mmb-stat\/transparency\/employee-salary-data\//);
  });
});

describe("payroll schema", () => {
  /** A copy of the committed file to break, checked first so only the break can fail it. */
  const copy = (): PayrollFile => validatePayrollFile(JSON.parse(raw));

  it("refuses a listed group under the suppression size", () => {
    const f = copy();
    firstOf(f.latest.jobs).n = 2;
    expect(() => validatePayrollFile(f)).toThrow();
  });

  it("refuses bins that differ from the shared ones", () => {
    const f = copy();
    f.bins.salary = f.bins.salary.slice(1);
    expect(() => validatePayrollFile(f)).toThrow(/SALARY_BINS/);
  });

  it("refuses agencies that don't add up to the headcount, and a failed check", () => {
    const f = copy();
    firstOf(f.latest.agencies).n += 1;
    expect(() => validatePayrollFile(f)).toThrow(/add up/);
    const g = copy();
    firstOf(g.reconciliation).status = "fail";
    expect(() => validatePayrollFile(g)).toThrow(/failed/);
  });

  it("refuses ISO dates in reader text", () => {
    const f = copy();
    f.notes.push("Checked on 2026-12-15.");
    expect(() => validatePayrollFile(f)).toThrow(/dates in words/);
  });
});
