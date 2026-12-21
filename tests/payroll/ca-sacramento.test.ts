// Sacramento's payroll file (data/payroll/0664000.json): it validates, every reconciliation check
// holds, the latest year's headline figures equal a hand sum of the cached pages, it reconciles with
// Census's city government in the documented bands, and it holds aggregates only.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  GROUP_FIELDS,
  rowsUrl,
  SAC,
  SAC_EARNING_CODES,
  SAC_TERMS,
  sacPayKind,
} from "../../pipeline/payroll/ca-sacramento/config.ts";
import {
  MIN_GROUP,
  SALARY_BINS,
  TENURE_BINS,
  validatePayrollFile,
  type PayrollFile,
} from "../../schema/payroll.ts";
import { validateSources } from "../../schema/validate.ts";
import { hasRaw } from "../support/raw.ts";
import { lastOf, must } from "../../shared/must.ts";
import { arcgisStatsAnswer, readArcgis } from "../../pipeline/lib/arcgis.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const raw = readFileSync(join(ROOT, "data", "payroll", "0664000.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/0664000.json");
const RAW = join(ROOT, "data", "raw", "payroll", "sacramento");
const YEARS = [2021, 2022, 2023];

describe("Sacramento payroll", () => {
  it("covers calendar 2021 to 2023, everyone paid regular pay in the year", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect(file.yearBasis).toEqual({ kind: "calendar" });
    expect(file.kind).toBe("city");
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    expect(file.latest.year).toBe(2023);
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
    });
    const notes = file.notes.join(" ");
    expect(notes).toContain("2021 holds 27 pay periods");
    expect(notes).toContain("one department, division and business title on every line");
    expect(notes).toContain("January 18, 2024");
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
    expect(server).toHaveLength(YEARS.length * 3);
    expect(server.every((r) => r.status === "pass")).toBe(true);
  });

  it("has the latest year's headline figures", () => {
    const y = lastOf(file.years);
    expect(y.headcount).toBe(5_727);
    expect(y.peoplePaid).toBe(5_775);
    expect(y.medianWagesPaid).toBe(76_092);
    expect(y.wages).toEqual({
      total: 477_649_590,
      regular: 363_870_919,
      overtime: 52_808_466,
      other: 60_970_205,
    });
    expect(y.agencies[0]).toMatchObject({ name: "Parks & Recreation Department", n: 1_491 });
    expect(y.agencies.map((a) => a.name)).not.toContain(SAC.pensionDepartment);
  });

  it("maps every earning code once, and leaves out what isn't pay", () => {
    expect(SAC_EARNING_CODES.size).toBe(284);
    expect(sacPayKind("REG")).toBe("regular");
    expect(sacPayKind("POT")).toBe("overtime");
    expect(sacPayKind("05O")).toBe("overtime");
    expect(sacPayKind("O05")).toBe("other");
    expect(sacPayKind("VAP")).toBe("other");
    expect(sacPayKind("SIK")).toBe("other");
    for (const c of ["1FB", "1FP", "1MC", "1SF", "CTA", "CTV"]) expect(sacPayKind(c)).toBeNull();
    expect(sacPayKind("ZZZ")).toBeUndefined();
  });

  it.runIf(hasRaw(join(RAW, "rows-2023-000.json")))(
    "equals a hand sum of the cached 2023 pages",
    () => {
      const regular = new Map<string, number>();
      const paid = new Map<string, number>();
      const kinds = { regular: 0, overtime: 0, other: 0 };
      for (const name of readdirSync(RAW).filter((n) => /^rows-2023-\d{3}\.json$/.test(n))) {
        const page = readArcgis(join(RAW, name), arcgisStatsAnswer);
        for (const { attributes: a } of page.features) {
          expect(Object.keys(a).sort()).toEqual(
            [...GROUP_FIELDS, "lines", "paid", "last_paid"].sort(),
          );
          if (a.Department_Name === SAC.pensionDepartment) continue;
          const kind = sacPayKind(String(a.Earning_Code));
          if (kind === null || kind === undefined) continue;
          const key = String(a.KEY1);
          const c = Math.round(Number(a.paid) * 100);
          kinds[kind] += c;
          paid.set(key, (paid.get(key) ?? 0) + c);
          if (kind === "regular") regular.set(key, (regular.get(key) ?? 0) + c);
        }
      }
      const y = lastOf(file.years);
      expect([...regular.values()].filter((v) => v > 0).length).toBe(y.headcount);
      expect([...paid.values()].filter((c) => c > 0).length).toBe(y.peoplePaid);
      expect(Math.round(kinds.regular / 100)).toBe(y.wages.regular);
      expect(Math.round(kinds.overtime / 100)).toBe(y.wages.overtime);
      expect(Math.round(kinds.other / 100)).toBe(y.wages.other);
    },
    60_000,
  );

  it("reconciles with Census's city government in the documented bands, every year", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => r.year)).toEqual(YEARS);
    expect(file.aspepBand).toMatchObject({ min: 1.15, max: 1.35 });
    expect(file.aspepBand.justification).toContain("pay period that includes March 12");
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(1.2);
      expect(r.ratio).toBeLessThanOrEqual(1.27);
      expect(r.note).toContain("city government employees");
      expect(r.note).not.toContain("state government");
    }
    const wages = file.reconciliation.filter((r) => r.check === "aspep_payroll");
    expect(wages.map((r) => r.year)).toEqual(YEARS);
    for (const r of wages) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(11.7);
      expect(r.ratio).toBeLessThanOrEqual(12.3);
      expect(r.note).toContain("26 biweekly pay periods");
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
    expect(file.coverage.excludes.join(" ")).toContain("SCERS Pension Payroll");
  });

  it("holds no employee names or IDs", () => {
    expect(raw).not.toMatch(/KEY1"|last_name|first_name|"person"|person_key"/i);
    const keys = new Set<string>();
    const strings: string[] = [];
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      if (typeof v === "string") strings.push(v);
      return v;
    });
    for (const k of ["person", "employee", "employeeName", "KEY1"]) expect(keys.has(k)).toBe(false);
    // No employee identifier or other ID-length number as a value.
    expect(strings.filter((s) => /^\d{4,}$/.test(s) && s !== file.placeId)).toEqual([]);
  });

  it("has a source for every receipt and check, records the owner's acceptance, asks for sums only", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "0664000.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      if (!r.check.startsWith("aspep")) expect(ids.has(r.sourceId), r.sourceId).toBe(true);
    for (const s of sources) {
      expect(s.terms).toBe(SAC_TERMS);
      expect(s.terms).toContain("accepted these terms on December 14, 2026");
    }
    // Every query to the table is a sum or a count computed on the server: no line comes back.
    const q = new URL(rowsUrl(2023, 0)).searchParams;
    expect(q.get("outStatistics")).toBeTruthy();
    expect(q.get("outFields")).toBeNull();
    for (const s of sources.filter((x) => x.url.includes("/FeatureServer/0/query"))) {
      const p = new URL(s.url).searchParams;
      expect(p.get("outStatistics") !== null || p.get("returnCountOnly") === "true", s.id).toBe(
        true,
      );
    }
  });
});
