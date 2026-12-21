// Seattle's payroll file (data/payroll/5363000.json): it validates, every check holds, the headline
// figures equal a hand count of the cached server-side counts, it reconciles with Census's city
// government in the documented band, it declares what the file doesn't publish, and it holds
// aggregates only. No query the adapter makes returns a name.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  demographicsQuery,
  departmentsQuery,
  groupsQuery,
  namesQuery,
  repeatsQuery,
  SEA_ASPEP_BAND,
  SEA_TERMS,
  totalsQuery,
} from "../../pipeline/payroll/wa-seattle/config.ts";
import { MIN_GROUP, validatePayrollFile, type PayrollFile } from "../../schema/payroll.ts";
import { validateSources } from "../../schema/validate.ts";
import { hasRaw } from "../support/raw.ts";
import { firstOf, lastOf, must } from "../../shared/must.ts";
import { count, countedPositions } from "../../pipeline/payroll/lib/counted.ts";
import { readSodaRows } from "../../pipeline/lib/soda.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const raw = readFileSync(join(ROOT, "data", "payroll", "5363000.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/5363000.json");
const RAW = join(ROOT, "data", "raw", "payroll", "seattle");

/** The SELECT list of a SoQL query, up to its first GROUP BY or chain (what comes back). */
const returned = (q: string) =>
  firstOf(
    lastOf(q.split("|>"))
      .replace(/^\s*SELECT\s+/i, "")
      .split(/\s+(GROUP BY|ORDER BY|HAVING|LIMIT)\s+/i),
  );

describe("Seattle payroll", () => {
  it("is one roster, filed under calendar 2026, and declares what the file doesn't publish", () => {
    expect(file.years.map((y) => y.year)).toEqual([2026]);
    expect(file.yearBasis).toEqual({ kind: "calendar" });
    expect(file.kind).toBe("city");
    const y = firstOf(file.years);
    // The day the City last updated the file: the roster's date, printed as "last updated".
    expect(y.headcountDate).toBe("2026-11-23");
    expect(y.fullTimeSalary).toBeNull();
    expect(y.wages).toEqual({ total: 0, regular: 0, overtime: 0, other: 0 });
    expect(y.peoplePaid).toBe(0);
    expect(y.temporary).toBe(0);
    expect(file.fields).toEqual({
      payRates: false,
      ratesWithoutSchedule: true,
      hireDates: false,
      schedule: { kind: "none" },
      temporary: false,
      wages: false,
      payTypes: false,
      headcount: { kind: "roster", cadence: "monthly", updated: "stated" },
    });
    expect(file.latest.place.averageTenure).toBeNull();
    expect(file.latest.agencies.every((a) => (a.divisions ?? []).length === 0)).toBe(true);
    const reader = JSON.stringify([file.definitions, file.coverage, file.gaps, file.notes]);
    expect(reader).not.toMatch(/\$0(?![\dK.,])/);
    expect(reader).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it("passes every check", () => {
    expect(file.reconciliation.map((r) => r.check)).toEqual(["tree_sum", "aspep_headcount"]);
    expect(
      must(
        file.reconciliation.find((r) => r.check === "tree_sum"),
        "file.reconciliation.find(…)",
      ).status,
    ).toBe("pass");
    expect(file.reconciliation.every((r) => r.status !== "fail")).toBe(true);
  });

  it("has the headline figures", () => {
    const y = firstOf(file.years);
    expect(y.headcount).toBe(14_534);
    expect(file.latest.place.n).toBe(14_534);
    expect(y.agencies[0]).toMatchObject({ name: "Parks and Recreation Department", n: 1_986 });
    expect(
      must(
        file.latest.agencies.find((a) => a.name === "Seattle City Light"),
        "file.latest.agencies.find(…)",
      ).n,
    ).toBe(1_817);
    expect(
      must(
        file.latest.agencies.find((a) => a.name === "Seattle Public Utilities"),
        "file.latest.agencies.find(…)",
      ).n,
    ).toBe(1_611);
    // 41 departments; Economic and Revenue Forecasts (2 people) is folded.
    expect(file.latest.agencies.length).toBe(40);
    expect(file.latest.otherAgencies).toMatchObject({ groups: 1, n: 2 });
  });

  it("reads counts as written and makes one position per employee counted", () => {
    expect(count("14534", "t")).toBe(14_534);
    expect(() => count("1.5", "t")).toThrow();
    expect(() => count(undefined, "t")).toThrow();
    const p = countedPositions([{ department: "D", title: "T", n: 3 }]);
    expect(p).toHaveLength(3);
    expect(new Set(p.map((x) => x.person)).size).toBe(3);
    expect(p.every((x) => x.annualRate === null && x.hired === null && !x.temporary)).toBe(true);
  });

  it.runIf(hasRaw(join(RAW, "groups.json")))(
    "equals a hand count of the cached counts",
    () => {
      const groups = readSodaRows(join(RAW, "groups.json"));
      const byDept = new Map<string, number>();
      const byTitle = new Map<string, number>();
      for (const g of groups) {
        expect(Object.keys(g).sort()).toEqual(["department", "job_title", "n"]);
        byDept.set(
          must(g.department, "g.department"),
          (byDept.get(must(g.department, "g.department")) ?? 0) + Number(g.n),
        );
        byTitle.set(
          must(g.job_title, "g.job_title"),
          (byTitle.get(must(g.job_title, "g.job_title")) ?? 0) + Number(g.n),
        );
      }
      const n = [...byDept.values()].reduce((s, x) => s + x, 0);
      expect(n).toBe(14_534);
      expect(n).toBe(firstOf(file.years).headcount);
      for (const a of file.latest.agencies) expect(byDept.get(a.name), a.name).toBe(a.n);
      for (const j of file.latest.jobs) expect(byTitle.get(j.name), j.name).toBe(j.n);
      const totals = readSodaRows(join(RAW, "totals.json"));
      expect(totals[0]).toEqual({ n: "14534", rated: "14534", departments: "41", titles: "1207" });
      expect(byTitle.size).toBe(1_207);
      // The counts-only files carry no name column.
      for (const name of ["names.json", "repeats.json", "demographics.json"]) {
        const text = readFileSync(join(RAW, name), "utf8");
        expect(text).not.toMatch(/last_name|first_name|xlatlongname|"age"/);
      }
    },
    60_000,
  );

  it("reconciles with Census's city government in the documented band", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head).toHaveLength(1);
    const r = firstOf(head);
    expect(file.aspepBand).toMatchObject({ min: SEA_ASPEP_BAND.min, max: SEA_ASPEP_BAND.max });
    expect(r.status).toBe("explained");
    expect(r.theirs).toBe(13_318);
    expect(r.ratio).toBe(1.0913);
    expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
    expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
    expect(r.note).toContain("March 2025");
    expect(r.note).toContain("city government employees");
    expect(r.note).not.toContain("state government");
    expect(file.aspepBand.justification).toContain(
      "Seattle City Light and Seattle Public Utilities",
    );
    expect(file.reconciliation.some((x) => x.check === "aspep_payroll")).toBe(false);
  });

  it("lists no group under the suppression size, and says so", () => {
    const L = file.latest;
    const groups = [
      ...L.agencies,
      ...L.jobs,
      ...L.agencies.flatMap((a) => a.jobs),
      ...file.years.flatMap((y) => y.agencies),
    ];
    expect(groups.length).toBeGreaterThan(500);
    for (const g of groups) expect(g.n, g.name).toBeGreaterThanOrEqual(MIN_GROUP);
    expect(must(L.otherJobs, "L.otherJobs").groups).toBeGreaterThan(0);
    expect(file.suppression.note).toContain("fewer than 3 people");
  });

  it("holds no employee names or IDs", () => {
    expect(raw).not.toMatch(/last_name|first_name|"person"|g\d+:\d+/i);
    const keys = new Set<string>();
    const strings: string[] = [];
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      if (typeof v === "string") strings.push(v);
      return v;
    });
    for (const k of ["person", "employee", "employeeName", "last_name", "first_name"])
      expect(keys.has(k)).toBe(false);
    expect(strings.filter((s) => /^\d{4,}$/.test(s) && s !== file.placeId)).toEqual([]);
  });

  it("has a source for every receipt and check, records the terms, and fetches no name", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "5363000.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      if (!r.check.startsWith("aspep")) expect(ids.has(r.sourceId), r.sourceId).toBe(true);
    for (const s of sources) {
      expect(s.terms).toBe(SEA_TERMS);
      expect(s.terms).toContain("Public Domain");
      expect(s.terms).toContain("class A");
    }
    // Names are grouped on the server at most; no query returns them, and none returns a rate.
    for (const q of [groupsQuery, departmentsQuery, totalsQuery, namesQuery, repeatsQuery]) {
      expect(returned(q)).not.toMatch(/last_name|first_name/);
      expect(returned(q)).not.toMatch(/(^|,\s*)hourly_rate/);
    }
    expect(returned(demographicsQuery)).not.toMatch(/xlatlongname|age|sex|hourly_rt/);
    expect(returned(repeatsQuery)).toBe("c, dd, tt, count(*) AS names");
    expect(returned(namesQuery)).toBe("count(*) AS names, sum(c) AS n");
  });
});
