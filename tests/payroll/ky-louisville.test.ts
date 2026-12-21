// Louisville's payroll file (data/payroll/2148003.json): it validates, every reconciliation check
// holds, the latest year's headline figures equal a hand sum of the cached pages, it reconciles with
// Census's city government (the merged Louisville/Jefferson County Metro Government) in the
// documented bands, and it holds aggregates only.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  LOU_AGENCIES,
  LOU_HELD_BACK,
  LOU_TERMS,
  PERSON_KEY_ANALYTIC,
  rowsUrl,
} from "../../pipeline/payroll/ky-louisville/config.ts";
import {
  departmentAgency,
  rowPay,
  type LouRow,
} from "../../pipeline/payroll/ky-louisville/read.ts";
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
import { arcgisStatsAnswer, readArcgis } from "../../pipeline/lib/arcgis.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const raw = readFileSync(join(ROOT, "data", "payroll", "2148003.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/2148003.json");
const RAW = join(ROOT, "data", "raw", "payroll", "louisville");
const YEARS = [2021, 2022, 2023, 2024, 2025];

describe("Louisville payroll", () => {
  it("covers calendar 2021 to 2025, holding back 2026", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect([...LOU_HELD_BACK.keys()]).toEqual([2026]);
    expect(file.yearBasis).toEqual({ kind: "calendar" });
    expect(file.kind).toBe("city");
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    expect(file.latest.year).toBe(2025);
    for (const y of file.years) {
      expect(y.headcountDate).toBe(`${y.year}-12-31`);
      expect(y.fullTimeSalary).toBeNull();
      expect(y.temporary).toBe(0);
    }
    expect(file.fields).toEqual({
      payRates: false,
      hireDates: false,
      schedule: { kind: "none" },
      temporary: false,
      wages: true,
      payTypes: true,
      headcount: { kind: "year" },
      // Every row has a rate, but no full- or part-time field to read salaries by (request 24).
      ratesWithoutSchedule: true,
    });
    expect(file.notes.join(" ")).toContain("Calendar 2026 isn't shown: the year isn't over.");
  });

  it("passes every check: wage split, the server's own totals, agencies add up", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    for (const check of ["wage_split", "source_total", "tree_sum"] as const) {
      const rs = file.reconciliation.filter((r) => r.check === check);
      expect(
        rs.map((r) => r.year),
        check,
      ).toEqual(YEARS);
      for (const r of rs) expect(r.status).toBe("pass");
    }
    const server = file.reconciliation.filter((r) => r.check === "published_crosscheck");
    expect(server).toHaveLength(YEARS.length * 4);
    expect(server.every((r) => r.status === "pass")).toBe(true);
    // 2021's two rows with no name count as a person each, on top of the distinct names.
    const people2021 = must(
      server.find((r) => r.year === 2021 && r.note.startsWith("People")),
      "server.find(…)",
    );
    expect(people2021.note).toContain("plus the 2 rows with no name");
  });

  it("has the latest year's headline figures", () => {
    const y = lastOf(file.years);
    expect(y.headcount).toBe(6_998);
    expect(y.peoplePaid).toBe(7_028);
    expect(y.wages.total).toBe(457_190_474);
    expect(y.wages.regular).toBe(377_988_516);
    expect(y.wages.overtime).toBe(59_154_023);
    expect(y.wages.other).toBe(20_047_935);
    expect(firstOf(y.agencies).name).toBe("Louisville Metro Police Department");
    expect(firstOf(y.agencies).n).toBe(1_558);
  });

  it("maps every department and splits pay so the parts equal the file's total", () => {
    expect(departmentAgency("Louisville Metro Police")).toEqual({
      code: "LMPD",
      name: "Louisville Metro Police Department",
    });
    expect(departmentAgency("Emergency Management Services").code).toBe("EMS");
    expect(departmentAgency("ES & MetroSafe").code).toBe("METROSAFE");
    expect(departmentAgency(null).code).toBe("NONE");
    expect(() => departmentAgency("Department of Nowhere")).toThrow();
    expect(new Set(LOU_AGENCIES.map((a) => a.code)).size).toBe(LOU_AGENCIES.length);
    const depts = LOU_AGENCIES.flatMap((a) => a.departments);
    expect(new Set(depts).size).toBe(depts.length);
    const r: LouRow = {
      objectId: 3,
      person: "3",
      year: 2021,
      department: "Louisville Fire",
      job: "Fire Apparatus Operator 56 Hr",
      annualRate: 61_697.79,
      regular: 38_566.37,
      overtime: 54_434.63,
      incentive: 14_479.22,
      total: 116_004.2,
    };
    const p = rowPay(r);
    expect(p.regular + p.overtime + p.other).toBeCloseTo(r.total, 6);
    expect(p.other).toBeCloseTo(14_479.22 + 8_523.98, 6);
  });

  it.runIf(hasRaw(join(RAW, "rows-000.json")))(
    "equals a hand sum of the cached 2025 rows",
    () => {
      const regular = new Map<string, number>();
      const paid = new Map<string, number>();
      let totalCents = 0;
      let otCents = 0;
      for (const name of readdirSync(RAW).filter((n) => /^rows-\d{3}\.json$/.test(n))) {
        const page = readArcgis(join(RAW, name), arcgisStatsAnswer);
        for (const { attributes: a } of page.features) {
          expect(Object.keys(a).some((k) => /name/i.test(k))).toBe(false);
          if (a.CalYear !== 2025) continue;
          const key = String(a.person_key);
          const total = Math.round(Number(a.YTD_Total) * 100);
          totalCents += total;
          otCents += Math.round(Number(a.Overtime_Rate ?? 0) * 100);
          paid.set(key, (paid.get(key) ?? 0) + total);
          regular.set(key, (regular.get(key) ?? 0) + Number(a.Regular_Rate ?? 0));
        }
      }
      const y = lastOf(file.years);
      expect([...regular.values()].filter((v) => v > 0).length).toBe(y.headcount);
      expect([...paid.values()].filter((c) => c > 0).length).toBe(y.peoplePaid);
      expect(Math.abs(Math.round(totalCents / 100) - y.wages.total)).toBeLessThanOrEqual(1);
      expect(Math.abs(Math.round(otCents / 100) - y.wages.overtime)).toBeLessThanOrEqual(1);
    },
    60_000,
  );

  it("reconciles with Census's city government in the documented bands, every year", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => r.year)).toEqual(YEARS);
    expect(file.aspepBand).toMatchObject({ min: 0.7, max: 0.9 });
    expect(file.aspepBand.justification).toContain("one municipal (city) government");
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
      expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
      expect(r.note).toContain("city government employees");
      expect(r.note).not.toContain("state government");
    }
    const wages = file.reconciliation.filter((r) => r.check === "aspep_payroll");
    expect(wages.map((r) => r.year)).toEqual(YEARS);
    for (const r of wages) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(7.8);
      expect(r.ratio).toBeLessThanOrEqual(9.9);
      expect(r.note).toContain("Transit Authority of River City");
    }
    expect(file.notes.join(" ")).toContain("Census files the merged government as one municipal");
  });

  it("lists no group under the suppression size, and says so", () => {
    const L = file.latest;
    const groups = [
      ...L.agencies,
      ...L.jobs,
      ...L.agencies.flatMap((a) => a.jobs),
      ...L.agencies.flatMap((a) => a.divisions ?? []),
      ...file.years.flatMap((y) => y.agencies),
    ];
    expect(groups.length).toBeGreaterThan(500);
    for (const g of groups) expect(g.n, g.name).toBeGreaterThanOrEqual(MIN_GROUP);
    expect(must(L.otherJobs, "L.otherJobs").groups).toBeGreaterThan(0);
    expect(L.agencies.every((a) => a.divisions === null)).toBe(true);
    expect(file.suppression.note).toContain("fewer than 3 people");
    expect(file.gaps.map((g) => g.topic)).toEqual(expect.arrayContaining(["age", "benefits"]));
    expect(file.coverage.excludes.join(" ")).toContain("Louisville Water Company");
  });

  it("holds no employee names or IDs", () => {
    expect(raw).not.toMatch(/Employee_Name"|"person"|person_key"/i);
    const keys = new Set<string>();
    const strings: string[] = [];
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      if (typeof v === "string") strings.push(v);
      return v;
    });
    for (const k of ["person", "employee", "employeeName", "objectId", "ObjectId"])
      expect(keys.has(k)).toBe(false);
    expect(strings.filter((s) => /^\d{4,}$/.test(s) && s !== file.placeId)).toEqual([]);
  });

  it("has a source for every receipt and check, records the terms, asks for no name", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "2148003.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      if (!r.check.startsWith("aspep")) expect(ids.has(r.sourceId), r.sourceId).toBe(true);
    for (const s of sources) {
      expect(s.terms).toBe(LOU_TERMS);
      expect(s.terms).toContain("Public Domain Dedication and License");
      expect(s.terms).toContain("couldn't be read");
    }
    // The rows query returns no name: Employee_Name appears only inside the server-side window
    // (partitionBy), in the blank-name filter and, for the per-year counts, under returnCountOnly.
    const q = new URL(rowsUrl(0)).searchParams;
    expect(q.get("outFields")).not.toMatch(/name/i);
    expect(q.get("outAnalytics")).toBe(PERSON_KEY_ANALYTIC);
    for (const s of sources.filter((x) => x.url.includes("/FeatureServer/0/"))) {
      const p = new URL(s.url).searchParams;
      if ((p.get("outFields") ?? "").includes("Employee_Name"))
        expect(p.get("returnCountOnly")).toBe("true");
    }
  });
});
