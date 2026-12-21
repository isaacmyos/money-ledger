// Baltimore's payroll file (data/payroll/2404000.json): it validates, every check holds, the latest
// year's headline figures equal a hand sum of the cached salary table, it reconciles with Census's
// city government in the documented bands (Census counts the city schools, the file doesn't), and
// it holds aggregates only.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BAL_HELD_BACK,
  BAL_PUBLISHED,
  rowsUrl,
} from "../../pipeline/payroll/md-baltimore/config.ts";
import { baseAgencyName, offRoster } from "../../pipeline/payroll/md-baltimore/read.ts";
import { MIN_GROUP, validatePayrollFile, type PayrollFile } from "../../schema/payroll.ts";
import { validateSources } from "../../schema/validate.ts";
import { hasRaw } from "../support/raw.ts";
import { itemAt, lastOf, must } from "../../shared/must.ts";
import { arcgisCount, arcgisStatsAnswer, readArcgis } from "../../pipeline/lib/arcgis.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const RAW = join(ROOT, "data", "raw", "payroll", "baltimore");
const raw = readFileSync(join(ROOT, "data", "payroll", "2404000.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/2404000.json");
const YEARS = [2015, 2016, 2017, 2018, 2019, 2021, 2022, 2023, 2024, 2025];

describe("Baltimore payroll", () => {
  it("covers fiscal 2015 to 2025 without fiscal 2020, July to June", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect(BAL_PUBLISHED).toEqual(YEARS);
    expect([...BAL_HELD_BACK.keys()]).toEqual([2020]);
    expect(file.yearBasis).toEqual({ kind: "fiscal", startMonth: 7 });
    expect(lastOf(file.years).headcountDate).toBe("2025-06-30");
    expect(file.kind).toBe("city");
  });

  it("records what the file publishes: rates and hire dates, no schedule field, no appointment type", () => {
    expect(file.fields).toEqual({
      payRates: true,
      hireDates: true,
      schedule: {
        kind: "proxy",
        from: "the pay rate's basis: a yearly salary or, from fiscal 2021 on, an hourly rate",
        labels: { fullTime: "Paid a yearly salary", partTime: null, other: "Paid by the hour" },
      },
      temporary: false,
      // Gross pay only: no split into regular, overtime and other pay (request 19).
      wages: true,
      payTypes: false,
      headcount: { kind: "date" },
    });
    expect(file.labels).toEqual({
      job: { one: "job title", many: "job titles" },
      division: { one: "division", many: "divisions" },
    });
    // No level between agency and job title.
    expect(file.latest.agencies.every((a) => a.divisions === null)).toBe(true);
    // Gross pay is one figure: nothing is split into overtime or other pay.
    for (const y of file.years) expect([y.wages.overtime, y.wages.other]).toEqual([0, 0]);
    expect(
      must(
        file.gaps.find((g) => g.topic === "other"),
        "file.gaps.find(…)",
      ).text,
    ).toContain("overtime can't be shown");
  });

  it("passes every check: the service's own sums, agencies add up", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    for (const check of ["source_total", "tree_sum", "published_crosscheck"] as const) {
      const years = file.reconciliation.filter((r) => r.check === check).map((r) => r.year);
      expect(years, check).toEqual(YEARS);
    }
    // No regular/overtime split to check.
    expect(file.reconciliation.some((r) => r.check === "wage_split")).toBe(false);
  });

  it("applies the June 30 roster rule as the service's where clause does", () => {
    const g = {
      people: 1,
      AgencyID: "A99",
      AgencyName: "Police Department",
      JobTitle: "Police Officer",
      HireDate: 0,
      AnnualSalary: 70000,
      GrossPay: 1,
    };
    expect(offRoster(g)).toBeNull();
    expect(offRoster({ ...g, JobTitle: "NA" })).toBe("no title");
    expect(offRoster({ ...g, AnnualSalary: 0 })).toBe("no rate");
    expect(offRoster({ ...g, AgencyID: "N/A" })).toBe("no agency");
    expect(offRoster({ ...g, AgencyID: "O01", AgencyName: "O01_ELJ" })).toBe("election judge");
    expect(baseAgencyName("Mayors Office (001)")).toBe("Mayors Office");
    expect(baseAgencyName("HLTH-Health Dept. Location 113")).toBe("HLTH-Health Dept.");
    expect(baseAgencyName("Civil Rights & Wage Enforce (0")).toBe("Civil Rights & Wage Enforce");
  });

  it.runIf(hasRaw(join(RAW, "fy2025-p00.json")))(
    "equals a hand sum of the cached fiscal 2025 table",
    () => {
      const pages = readdirSync(RAW)
        .filter((n) => /^fy2025-p\d\d\.json$/.test(n))
        .sort();
      let rows = 0;
      let people = 0;
      let paid = 0;
      let cents = 0;
      const salaries: number[] = [];
      for (const p of pages) {
        const json = readArcgis(join(RAW, p), arcgisStatsAnswer);
        for (const { attributes: a } of json.features) {
          expect(Object.keys(a)).not.toContain("Name");
          const n = a.people as number;
          rows += n;
          const code = String(a.AgencyID ?? "").trim();
          const title = String(a.JobTitle ?? "").trim();
          const rate = (a.AnnualSalary as number | null) ?? 0;
          if (["", "N/A", "NA"].includes(code)) continue;
          if (String(a.AgencyName).endsWith("_ELJ")) continue;
          if (title === "" || title === "NA" || !(rate > 0)) continue;
          people += n;
          const gross = a.GrossPay as number | null;
          if (gross !== null) {
            cents += Math.round(gross * 100) * n;
            if (gross > 0) paid += n;
          }
          if (rate >= 200) for (let k = 0; k < n; k++) salaries.push(rate);
        }
      }
      salaries.sort((x, y) => x - y);
      const mid = salaries.length / 2;
      const median =
        salaries.length % 2 === 1
          ? itemAt(salaries, Math.floor(mid))
          : (itemAt(salaries, mid - 1) + itemAt(salaries, mid)) / 2;
      const y = lastOf(file.years);
      expect(rows).toBe(13_298);
      expect(people).toBe(y.headcount);
      expect(y.headcount).toBe(13_272);
      expect(paid).toBe(y.peoplePaid);
      expect(Math.abs(Math.round(cents / 100) - y.wages.total)).toBeLessThanOrEqual(1);
      expect(y.wages.total).toBe(1_074_390_251);
      expect(y.fullTimeSalary).toMatchObject({
        count: salaries.length,
        median: Math.round(median),
      });
      expect(must(y.fullTimeSalary, "y.fullTimeSalary").median).toBe(71_652);
      // Each row is one person: as many distinct name and hire-date pairs as rows.
      const distinct = readArcgis(join(RAW, "fy2025-distinct.json"), arcgisCount);
      expect(distinct.count).toBe(rows);
    },
    60_000,
  );

  it("reconciles with Census's city government in the documented bands, every year", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => r.year)).toEqual(YEARS);
    expect(file.aspepBand).toMatchObject({ min: 0.42, max: 0.58 });
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
      expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
      expect(r.note).toContain("city government employees");
      expect(r.note).toContain("Baltimore City Public Schools");
    }
    const wages = file.reconciliation.filter((r) => r.check === "aspep_payroll");
    expect(wages.map((r) => r.year)).toEqual(YEARS);
    expect(wages.every((r) => r.status === "explained")).toBe(true);
    expect(file.notes.join(" ")).toContain(
      "Census estimated all of the City's full-time employees",
    );
  });

  it("lists no group under the suppression size, and says so", () => {
    const L = file.latest;
    const groups = [
      ...L.jobs,
      ...L.agencies.flatMap((a) => a.jobs),
      ...L.agencies,
      ...file.years.flatMap((y) => y.agencies),
    ];
    expect(groups.length).toBeGreaterThan(1000);
    for (const g of groups) expect(g.n, g.name).toBeGreaterThanOrEqual(MIN_GROUP);
    expect(must(L.otherJobs, "L.otherJobs").n).toBeGreaterThan(0);
    expect(file.suppression.note).toContain("fewer than 3 people");
    expect(file.coverage.excludes.join(" ")).toContain("Baltimore City Public Schools");
  });

  it("holds no employee names or IDs", () => {
    // The table's row ID (its object ID) and names are never read; no key in the file holds one.
    expect(raw).not.toMatch(/"(Name|ID|person|HireDate)"/);
    const keys = new Set<string>();
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      return v;
    });
    for (const k of ["Name", "ID", "person", "employee", "employeeName"])
      expect(keys.has(k)).toBe(false);
    // The row queries never ask for the name column.
    expect(decodeURIComponent(rowsUrl(2025, 0))).not.toMatch(/[,=]Name\b/);
  });

  it("has a source for every receipt and check", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "2404000.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation.filter((c) => !c.check.startsWith("aspep")))
      expect(ids.has(r.sourceId), r.sourceId).toBe(true);
    for (const s of sources) {
      expect(s.url).toMatch(/^https:\/\/(services1|www)\.arcgis\.com\//);
      expect(s.terms).toContain("no license attached");
    }
  });
});
