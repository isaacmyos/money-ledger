// Nashville's payroll file (data/payroll/4752004.json): it validates, every reconciliation check
// holds, the latest year's headline figures equal a hand sum of the cached pages, it reconciles with
// Census's city government (the schools included) in the documented bands, and it holds aggregates
// only.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  NSH_AGENCIES,
  NSH_HELD_BACK,
  NSH_TERMS,
  PERSON_KEY_ANALYTIC,
  rowsUrl,
} from "../../pipeline/payroll/tn-nashville/config.ts";
import { parseBonus, unitAgency } from "../../pipeline/payroll/tn-nashville/read.ts";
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
const raw = readFileSync(join(ROOT, "data", "payroll", "4752004.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/4752004.json");
const RAW = join(ROOT, "data", "raw", "payroll", "nashville");
const YEARS = [2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2025];

describe("Nashville payroll", () => {
  it("covers fiscal 2015 to 2022 and 2025, holding back 2023 and 2024", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect([...NSH_HELD_BACK.keys()]).toEqual([2023, 2024]);
    expect(file.yearBasis).toEqual({ kind: "fiscal", startMonth: 7 });
    expect(file.kind).toBe("city");
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    expect(file.latest.year).toBe(2025);
    for (const y of file.years) {
      expect(y.headcountDate).toBe(`${y.year}-06-30`);
      expect(y.fullTimeSalary).toBeNull();
      expect(y.temporary).toBe(0);
    }
    expect(file.fields).toMatchObject({
      payRates: false,
      hireDates: false,
      schedule: { kind: "none" },
      temporary: false,
      headcount: { kind: "year" },
    });
    const notes = file.notes.join(" ");
    expect(notes).toContain("Fiscal 2023 (July 2022 to June 2023) isn't shown");
    expect(notes).toContain("Fiscal 2024 (July 2023 to June 2024) isn't shown");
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
    for (const r of file.reconciliation.filter((x) => x.check === "wage_split"))
      expect(r.note).toContain("to the dollar");
    const server = file.reconciliation.filter((r) => r.check === "published_crosscheck");
    expect(server).toHaveLength(YEARS.length * 3);
    expect(server.every((r) => r.status === "pass")).toBe(true);
  });

  it("has the latest year's headline figures", () => {
    const y = lastOf(file.years);
    expect(y.headcount).toBe(27_236);
    expect(y.peoplePaid).toBe(27_615);
    expect(y.medianWagesPaid).toBe(58_208);
    expect(y.wages.total).toBe(1_596_821_423);
    expect(y.wages.regular).toBe(1_485_722_952);
    expect(y.wages.overtime).toBe(54_845_779);
    expect(y.wages.other).toBe(56_252_692);
    expect(firstOf(y.agencies).name).toBe("Metro Nashville Public Schools");
    expect(firstOf(y.agencies).n).toBe(12_923);
  });

  it("reads bonuses as written and places business units in agencies", () => {
    expect(parseBonus(null)).toBe(0);
    expect(parseBonus("1000.00")).toBe(1000);
    expect(parseBonus("5200")).toBe(5200);
    expect(parseBonus(" 1,090.00 ")).toBe(1090);
    expect(parseBonus(" -   ")).toBe(0);
    expect(() => parseBonus("n/a")).toThrow();
    expect(unitAgency("POL Training Recruits")).toEqual({
      code: "POL",
      name: "Metro Nashville Police Department",
      division: "Training Recruits",
    });
    expect(unitAgency("MNPS* Supply Center").code).toBe("MNPS");
    expect(unitAgency("x - MNPS K Twelve Administration").division).toBe("K Twelve Administration");
    expect(unitAgency("MAYECD Barnes Fd for AffordHsg").code).toBe("MAY");
    expect(unitAgency("W&S Engineering Admin").code).toBe("W&S");
    expect(unitAgency("WS WM Metro Collection").code).toBe("WS");
    expect(() => unitAgency("ZZZ Somewhere")).toThrow();
    expect(new Set(NSH_AGENCIES.map((a) => a.code)).size).toBe(NSH_AGENCIES.length);
  });

  it.runIf(hasRaw(join(RAW, "rows-000.json")))(
    "equals a hand sum of the cached fiscal 2025 rows",
    () => {
      const regular = new Map<string, number>();
      const paid = new Map<string, number>();
      let totalCents = 0;
      let otCents = 0;
      for (const name of readdirSync(RAW).filter((n) => /^rows-\d{3}\.json$/.test(n))) {
        const page = readArcgis(join(RAW, name), arcgisStatsAnswer);
        for (const { attributes: a } of page.features) {
          expect(Object.keys(a).some((k) => /name/i.test(k))).toBe(false);
          if (a.Fiscal_Year !== 2025) continue;
          const key = String(a.person_key);
          const total = Math.round(Number(a.Total_Pay) * 100);
          totalCents += total;
          otCents += Math.round(Number(a.Overtime_Pay ?? 0) * 100);
          paid.set(key, (paid.get(key) ?? 0) + total);
          regular.set(key, (regular.get(key) ?? 0) + Number(a.Regular_Pay ?? 0));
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
    expect(file.aspepBand).toMatchObject({ min: 1.0, max: 1.2 });
    expect(file.aspepBand.justification).toContain("Metro Nashville Public Schools included");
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
      expect(r.ratio).toBeGreaterThanOrEqual(9.0);
      expect(r.ratio).toBeLessThanOrEqual(10.8);
      expect(r.note).toContain("Nashville Electric Service");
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
    expect(groups.length).toBeGreaterThan(1000);
    for (const g of groups) expect(g.n, g.name).toBeGreaterThanOrEqual(MIN_GROUP);
    expect(must(L.otherJobs, "L.otherJobs").groups).toBeGreaterThan(0);
    expect(file.suppression.note).toContain("fewer than 3 people");
    expect(file.gaps.map((g) => g.topic)).toEqual(expect.arrayContaining(["age", "benefits"]));
    expect(file.coverage.includes.join(" ")).toContain("Metro Nashville Public Schools");
    expect(file.coverage.excludes.join(" ")).toContain("Nashville Electric Service");
  });

  it("holds no employee names or IDs", () => {
    expect(raw).not.toMatch(/Employee_Name"|last_name|first_name|"person"|person_key"/i);
    const keys = new Set<string>();
    const strings: string[] = [];
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      if (typeof v === "string") strings.push(v);
      return v;
    });
    for (const k of ["person", "employee", "employeeName", "objectId"])
      expect(keys.has(k)).toBe(false);
    // No row number (the person key) or other ID-length number as a value.
    expect(strings.filter((s) => /^\d{4,}$/.test(s) && s !== file.placeId)).toEqual([]);
  });

  it("has a source for every receipt and check, records the owner's acceptance, asks for no name", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "4752004.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      if (!r.check.startsWith("aspep")) expect(ids.has(r.sourceId), r.sourceId).toBe(true);
    for (const s of sources) {
      expect(s.terms).toBe(NSH_TERMS);
      expect(s.terms).toContain("accepted by the site owner on December 15, 2026");
    }
    // The rows query returns no name: Employee_Name appears only inside the server-side window
    // (partitionBy) and, for the per-year counts, under returnCountOnly.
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
