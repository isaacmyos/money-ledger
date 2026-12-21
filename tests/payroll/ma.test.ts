// Massachusetts's payroll file (data/payroll/25.json): it validates, every reconciliation check
// holds, the latest year's headline figures equal a hand sum of the cached CTHRU file, it reconciles
// with Census's survey in the documented band, and it holds aggregates only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { csvFileRecords } from "../../pipeline/checkbooks/lib/csv-stream.ts";
import { splitDepartment } from "../../pipeline/payroll/ma/read.ts";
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
const raw = readFileSync(join(ROOT, "data", "payroll", "25.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/25.json");
const RAW = join(ROOT, "data", "raw", "payroll", "ma");
// 2017 (the MBTA joined partway through) and 2024 (negatives blanked, position types missing) are
// held back.
const YEARS = [2010, 2011, 2012, 2013, 2014, 2015, 2016, 2018, 2019, 2020, 2021, 2022, 2023, 2025];

describe("Massachusetts payroll", () => {
  it("covers calendar 2010 to 2025, less 2017 and 2024, on the shared bins", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect(file.yearBasis).toEqual({ kind: "calendar" });
    expect(file.kind).toBe("state");
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    expect(file.latest.year).toBe(2025);
    for (const y of file.years) expect(y.headcountDate).toBe(`${y.year}-12-31`);
    const notes = file.notes.join(" ");
    expect(notes).toContain("2017 is left out");
    expect(notes).toContain("2024 is left out");
  });

  it("passes every check: wage split, the portal's own totals, agencies add up", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    for (const check of ["wage_split", "source_total", "tree_sum"] as const) {
      const years = file.reconciliation.filter((r) => r.check === check).map((r) => r.year);
      expect(years, check).toEqual(YEARS);
      for (const r of file.reconciliation.filter((x) => x.check === check))
        expect(r.status).toBe("pass");
    }
    const portal = file.reconciliation.filter((r) => r.check === "published_crosscheck");
    expect(portal).toHaveLength(YEARS.length * 2);
    expect(portal.every((r) => r.status === "pass")).toBe(true);
  });

  it("has the latest year's headline figures", () => {
    const y = lastOf(file.years);
    expect(y.headcount).toBe(113_101);
    expect(y.peoplePaid).toBe(134_700);
    expect(y.fullTimeSalary?.median).toBe(92_086);
    expect(y.wages.total).toBe(10_885_746_355);
    expect(y.wages.overtime).toBe(650_417_116);
    expect(firstOf(y.agencies).name).toBe("UNIVERSITY OF MASSACHUSETTS SYSTEM");
    expect(y.agencies.find((a) => a.name.includes("Transportation Authority"))?.n).toBe(8_053);
  });

  it("splits department names from their codes", () => {
    expect(splitDepartment("DEPARTMENT OF MENTAL HEALTH (DMH)")).toEqual({
      name: "DEPARTMENT OF MENTAL HEALTH",
      code: "DMH",
    });
    expect(splitDepartment("No code here")).toEqual({ name: "No code here", code: null });
  });

  it.runIf(hasRaw(join(RAW, "cy2025.csv")))(
    "equals a hand sum of the cached 2025 file",
    async () => {
      const ends = new Map<string, number>();
      for await (const r of csvFileRecords(join(RAW, "cy2025.csv")))
        ends.set(
          must(r.service_end, "r.service_end"),
          (ends.get(must(r.service_end, "r.service_end")) ?? 0) + 1,
        );
      const last = firstOf([...ends].sort((a, b) => b[1] - a[1]))[0];
      expect(last).toBe("20251213");
      const active = new Set<string>();
      const paid = new Map<string, number>();
      let totalCents = 0;
      let otCents = 0;
      const salaries: number[] = [];
      for await (const r of csvFileRecords(join(RAW, "cy2025.csv"))) {
        expect(Object.keys(r).some((k) => /name/i.test(k))).toBe(false);
        const cents = Math.round(Number(r.pay_total_actual) * 100);
        totalCents += cents;
        otCents += Math.round(Number(r.pay_overtime_actual) * 100);
        paid.set(
          must(r.trans_no, "r.trans_no"),
          (paid.get(must(r.trans_no, "r.trans_no")) ?? 0) + cents,
        );
        if (must(r.service_end, "r.service_end") < last) continue;
        active.add(must(r.trans_no, "r.trans_no"));
        const rate = Number(r.annual_rate);
        if (r.position_type === "Full Time Employee" && rate > 0) salaries.push(rate);
      }
      salaries.sort((a, b) => a - b);
      const h = salaries.length >> 1;
      const median = Math.round(
        salaries.length % 2 === 1
          ? itemAt(salaries, h)
          : (itemAt(salaries, h - 1) + itemAt(salaries, h)) / 2,
      );
      const y = lastOf(file.years);
      expect(active.size).toBe(y.headcount);
      expect([...paid.values()].filter((c) => c > 0).length).toBe(y.peoplePaid);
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
    expect(file.aspepBand).toMatchObject({ min: 0.75, max: 0.95 });
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
      expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
      expect(r.note).toContain("state government employees");
      expect(r.note).toContain("Massport");
    }
    const wages = file.reconciliation.filter((r) => r.check === "aspep_payroll");
    expect(wages).toHaveLength(head.length);
    for (const r of wages) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThan(11);
      expect(r.ratio).toBeLessThan(13.5);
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
    expect(groups.length).toBeGreaterThan(3000);
    for (const g of groups) expect(g.n, g.name).toBeGreaterThanOrEqual(MIN_GROUP);
    // The file has no level between department and job title.
    for (const a of L.agencies) expect(a.divisions).toBeNull();
    expect(must(L.otherJobs, "L.otherJobs").groups).toBeGreaterThan(0);
    expect(file.suppression.note).toContain("fewer than 3 people");
    expect(file.gaps.map((g) => g.topic)).toEqual(expect.arrayContaining(["age", "benefits"]));
    expect(file.coverage.excludes.join(" ")).toContain("Quasi-governmental");
  });

  it("holds no employee names or IDs", () => {
    expect(raw).not.toMatch(/name_last|name_first|last_name|first_name|"person"/i);
    const keys = new Set<string>();
    const strings: string[] = [];
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      if (typeof v === "string") strings.push(v);
      return v;
    });
    for (const k of ["person", "employee", "trans_no", "transNo", "employeeName"])
      expect(keys.has(k)).toBe(false);
    // No string in the file is a bare number (CTHRU's employee numbers are 11 digits).
    expect(strings.filter((s) => /^\d{4,}$/.test(s))).toEqual([]);
    expect(strings.filter((s) => /\d{11}/.test(s))).toEqual([]);
  });

  it("has a source for every receipt and check, and asks the portal for no name", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "25.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      if (!r.check.startsWith("aspep")) expect(ids.has(r.sourceId), r.sourceId).toBe(true);
    for (const s of sources.filter((x) => x.sha256 !== null)) {
      expect(s.url).toMatch(
        /^https:\/\/cthru\.data\.socrata\.com\/resource\/9ttk-7vz6\.(csv|json)\?/,
      );
      expect(decodeURIComponent(s.url)).not.toMatch(/name_(last|first)/i);
    }
  });
});
