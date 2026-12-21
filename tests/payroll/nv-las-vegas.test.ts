// Las Vegas's payroll file (data/payroll/3240000.json): it validates, every reconciliation check
// holds, the latest year's headline figures equal a hand sum of the cached pages, the table holds
// one copy of each year, it reconciles with Census's city government in the documented bands, and
// it holds aggregates only.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  LV_AGENCIES,
  LV_TERMS,
  PERSON_KEY_ANALYTIC,
  rowsUrl,
} from "../../pipeline/payroll/nv-las-vegas/config.ts";
import { organizationAgency, yearOf } from "../../pipeline/payroll/nv-las-vegas/read.ts";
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
import { arcgisStatsAnswer, readArcgis } from "../../pipeline/lib/arcgis.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const raw = readFileSync(join(ROOT, "data", "payroll", "3240000.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/3240000.json");
const RAW = join(ROOT, "data", "raw", "payroll", "lasvegas");
const YEARS = [2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025];

describe("Las Vegas payroll", () => {
  it("covers calendar 2016 to 2025, counting everyone paid base pay in the year", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect(file.yearBasis).toEqual({ kind: "calendar" });
    expect(file.kind).toBe("city");
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    expect(file.latest.year).toBe(2025);
    for (const y of file.years) {
      expect(y.headcountDate).toBe(`${y.year}-12-31`);
      expect(y.fullTimeSalary).toBeNull();
      expect(y.temporary).toBe(0);
      expect(y.schedule.partTime).toBe(0);
    }
    expect(file.fields).toMatchObject({
      payRates: false,
      hireDates: false,
      wages: true,
      payTypes: true,
      temporary: false,
      headcount: { kind: "year" },
      schedule: {
        kind: "proxy",
        labels: { fullTime: "Salaried work groups", partTime: null, other: "Hourly work group" },
      },
    });
    expect(file.definitions.tenure).toContain("no hire dates");
    expect(file.definitions.salary).toContain("no pay rate");
  });

  it("passes every check: wage split, the server's own totals and counts, agencies add up", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    for (const check of ["wage_split", "source_total", "tree_sum"] as const) {
      const rs = file.reconciliation.filter((r) => r.check === check);
      expect(
        rs.map((r) => r.year),
        check,
      ).toEqual(YEARS);
      for (const r of rs) expect(r.status).toBe("pass");
    }
    for (const r of file.reconciliation.filter((x) => x.check === "wage_split"))
      expect(r.note).toContain("to the dollar");
    const server = file.reconciliation.filter((r) => r.check === "published_crosscheck");
    expect(server).toHaveLength(YEARS.length * 4);
    expect(server.every((r) => r.status === "pass")).toBe(true);
  });

  it("has the latest year's headline figures", () => {
    const y = lastOf(file.years);
    expect(y.headcount).toBe(4_467);
    expect(y.peoplePaid).toBe(4_474);
    expect(y.medianWagesPaid).toBe(68_884);
    expect(y.wages.total).toBe(317_547_231);
    expect(y.wages.regular).toBe(255_607_853);
    expect(y.wages.overtime).toBe(38_311_390);
    expect(y.wages.other).toBe(23_627_988);
    expect(y.schedule).toEqual({ fullTime: 3_121, partTime: 0, other: 1_346 });
    expect(firstOf(y.agencies).name).toBe("Parks, Recreation and Cultural Affairs");
    expect(itemAt(y.agencies, 1).name).toBe("Department of Fire and Rescue");
  });

  it("reads years and places organizations in agencies", () => {
    expect(yearOf(1767211200000, "t")).toBe(2025);
    expect(yearOf(1483214400000, "t")).toBe(2016);
    expect(yearOf(1767297600000, "t")).toBeNull();
    expect(organizationAgency("FR - Suppression")).toEqual({
      code: "FR",
      name: "Department of Fire and Rescue",
      division: "Suppression",
    });
    expect(organizationAgency("CO Office of the City Council").division).toBe(
      "Office of the City Council",
    );
    expect(organizationAgency("CD_BS - Admin")).toEqual({
      code: "CD",
      name: "Community Development",
      division: "CD_BS - Admin",
    });
    expect(organizationAgency("PRC - Parks and Recreation").code).toBe("PRC");
    expect(organizationAgency("PR - Parks and Recreation").code).toBe("PR");
    expect(() => organizationAgency("ZZ - Somewhere")).toThrow();
    expect(new Set(LV_AGENCIES.map((a) => a.code)).size).toBe(LV_AGENCIES.length);
  });

  it.runIf(hasRaw(join(RAW, "rows-000.json")))(
    "equals a hand sum of the cached 2025 rows, one row a person, no repeated rows",
    () => {
      const base = new Map<string, number>();
      const paid = new Map<string, number>();
      const rows = new Set<string>();
      let n = 0;
      let grossCents = 0;
      let otCents = 0;
      for (const name of readdirSync(RAW).filter((x) => /^rows-\d{3}\.json$/.test(x))) {
        const page = readArcgis(join(RAW, name), arcgisStatsAnswer);
        for (const { attributes: a } of page.features) {
          expect(Object.keys(a).some((k) => /name/i.test(k))).toBe(false);
          if (a.Year_Ending !== 1767211200000) continue;
          n++;
          const { ObjectId: _id, ...rest } = a;
          rows.add(JSON.stringify(rest));
          const key = String(a.person_key);
          const gross = Math.round(Number(a.Gross_Wages) * 100);
          grossCents += gross;
          otCents += Math.round(Number(a.Overtime ?? 0) * 100);
          paid.set(key, (paid.get(key) ?? 0) + gross);
          base.set(key, (base.get(key) ?? 0) + Number(a.Base_Salary ?? 0));
        }
      }
      const y = lastOf(file.years);
      expect(n).toBe(4_474);
      expect(rows.size).toBe(n);
      expect(base.size).toBe(n);
      expect([...base.values()].filter((v) => v > 0).length).toBe(y.headcount);
      expect([...paid.values()].filter((c) => c > 0).length).toBe(y.peoplePaid);
      expect(Math.abs(Math.round(grossCents / 100) - y.wages.total)).toBeLessThanOrEqual(1);
      expect(Math.abs(Math.round(otCents / 100) - y.wages.overtime)).toBeLessThanOrEqual(1);
    },
    60_000,
  );

  it("reconciles with Census's city government in the documented bands, every year", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => r.year)).toEqual(YEARS);
    expect(file.aspepBand).toMatchObject({ min: 1.05, max: 1.4 });
    expect(file.aspepBand.justification).toContain("Metropolitan Police Department");
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(1.12);
      expect(r.ratio).toBeLessThanOrEqual(1.32);
      expect(r.note).toContain("city government employees");
      expect(r.note).not.toContain("state government");
    }
    const wages = file.reconciliation.filter((r) => r.check === "aspep_payroll");
    expect(wages.map((r) => r.year)).toEqual(YEARS);
    for (const r of wages) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(12.3);
      expect(r.ratio).toBeLessThanOrEqual(13.0);
      expect(r.note).toContain("longevity pay");
    }
  });

  it("lists no group under the suppression size, and says so", () => {
    const L = file.latest;
    const groups = [
      ...L.agencies,
      ...L.jobs,
      ...L.agencies.flatMap((a) => a.jobs),
      ...L.agencies.flatMap((a) => a.divisions ?? []),
      ...L.agencies.flatMap((a) => (a.divisions ?? []).flatMap((d) => d.jobs)),
      ...file.years.flatMap((y) => y.agencies),
    ];
    expect(groups.length).toBeGreaterThan(500);
    for (const g of groups) expect(g.n, g.name).toBeGreaterThanOrEqual(MIN_GROUP);
    expect(must(L.otherJobs, "L.otherJobs").groups).toBeGreaterThan(0);
    expect(file.suppression.note).toContain("fewer than 3 people");
    expect(file.gaps.map((g) => g.topic)).toEqual(expect.arrayContaining(["age", "benefits"]));
    expect(file.coverage.excludes.join(" ")).toContain("Las Vegas Metropolitan Police Department");
    expect(file.notes.join(" ")).toContain("checked for repeats");
  });

  it("holds no employee names or IDs", () => {
    expect(raw).not.toMatch(/Person_Name"|last_name|first_name|"person"|person_key"/i);
    const keys = new Set<string>();
    const strings: string[] = [];
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      if (typeof v === "string") strings.push(v);
      return v;
    });
    for (const k of ["person", "employee", "employeeName", "objectId", "ObjectId"])
      expect(keys.has(k)).toBe(false);
    // No row number (the person key) or other ID-length number as a value.
    expect(strings.filter((s) => /^\d{4,}$/.test(s) && s !== file.placeId)).toEqual([]);
  });

  it("has a source for every receipt and check, records the City's disclaimer, asks for no name", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "3240000.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      if (!r.check.startsWith("aspep")) expect(ids.has(r.sourceId), r.sourceId).toBe(true);
    for (const s of sources) {
      expect(s.terms).toBe(LV_TERMS);
      expect(s.terms).toContain("makes no warranty");
      expect(s.terms).not.toContain("accepted by the site owner");
    }
    // The rows query returns no name: Person_Name appears only inside the server-side window
    // (partitionBy) and, for the per-year counts, under returnCountOnly.
    const q = new URL(rowsUrl(0)).searchParams;
    expect(q.get("outFields")).not.toMatch(/name/i);
    expect(q.get("outAnalytics")).toBe(PERSON_KEY_ANALYTIC);
    for (const s of sources.filter((x) => x.url.includes("/FeatureServer/0/"))) {
      const p = new URL(s.url).searchParams;
      if ((p.get("outFields") ?? "").includes("Person_Name"))
        expect(p.get("returnCountOnly")).toBe("true");
    }
  });
});
