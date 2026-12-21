// Mesa's payroll file (data/payroll/0446000.json): it validates, every check holds, the headline
// figures equal a hand count of the cached server-side counts, it reconciles with Census's city
// government in the documented band, it declares what the roster doesn't publish, and it holds
// aggregates only. The roster has no name column, and no query asks for one.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  countQuery,
  departmentsQuery,
  groupsQuery,
  MESA_ASPEP_BAND,
  MESA_TERMS,
  totalsQuery,
  turnoverQuery,
} from "../../pipeline/payroll/az-mesa/config.ts";
import { PART_TIME_TITLE, SEASONAL_TITLE } from "../../pipeline/payroll/az-mesa/read.ts";
import { MIN_GROUP, validatePayrollFile, type PayrollFile } from "../../schema/payroll.ts";
import { validateSources } from "../../schema/validate.ts";
import { hasRaw } from "../support/raw.ts";
import { firstOf, must } from "../../shared/must.ts";
import { count, countedPositions } from "../../pipeline/payroll/lib/counted.ts";
import { readSodaRows } from "../../pipeline/lib/soda.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const raw = readFileSync(join(ROOT, "data", "payroll", "0446000.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/0446000.json");
const RAW = join(ROOT, "data", "raw", "payroll", "mesa");

/** The SELECT list of a SoQL query, up to its first GROUP BY or ORDER BY (what comes back). */
const returned = (q: string) =>
  firstOf(q.replace(/^\s*SELECT\s+/i, "").split(/\s+(GROUP BY|ORDER BY|HAVING|LIMIT)\s+/i));

describe("Mesa payroll", () => {
  it("is one roster, filed under calendar 2026, and declares what the roster doesn't publish", () => {
    expect(file.years.map((y) => y.year)).toEqual([2026]);
    expect(file.yearBasis).toEqual({ kind: "calendar" });
    expect(file.kind).toBe("city");
    const y = firstOf(file.years);
    // The day the City last updated the view: the roster's date, printed as "last updated".
    expect(y.headcountDate).toBe("2026-12-07");
    expect(y.fullTimeSalary).toBeNull();
    expect(y.wages).toEqual({ total: 0, regular: 0, overtime: 0, other: 0 });
    expect(y.peoplePaid).toBe(0);
    expect(y.temporary).toBe(0);
    expect(file.fields).toEqual({
      payRates: false,
      hireDates: false,
      schedule: { kind: "none" },
      temporary: false,
      wages: false,
      payTypes: false,
      headcount: { kind: "roster", cadence: "irregular", updated: "stated" },
    });
    expect(file.latest.place.averageTenure).toBeNull();
    expect(file.latest.agencies.every((a) => a.divisions === null)).toBe(true);
    const reader = JSON.stringify([file.definitions, file.coverage, file.gaps, file.notes]);
    expect(reader).not.toMatch(/\$\d/);
    expect(reader).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it("passes every check", () => {
    expect(file.reconciliation.map((r) => r.check)).toEqual([
      "tree_sum",
      "aspep_headcount",
      "published_crosscheck",
    ]);
    expect(
      must(
        file.reconciliation.find((r) => r.check === "tree_sum"),
        "file.reconciliation.find(…)",
      ).status,
    ).toBe("pass");
    const pub = must(
      file.reconciliation.find((r) => r.check === "published_crosscheck"),
      "file.reconciliation.find(…)",
    );
    expect(pub).toMatchObject({ status: "pass", ours: 5_314, theirs: 5_314 });
    expect(file.reconciliation.every((r) => r.status !== "fail")).toBe(true);
  });

  it("has the headline figures", () => {
    const y = firstOf(file.years);
    expect(y.headcount).toBe(5_314);
    expect(file.latest.place.n).toBe(5_314);
    expect(y.agencies[0]).toMatchObject({ name: "Police", n: 1_372 });
    expect(
      must(
        file.latest.agencies.find((a) => a.name === "Mesa Fire & Medical"),
        "file.latest.agencies.find(…)",
      ).n,
    ).toBe(842);
    expect(
      must(
        file.latest.agencies.find((a) => a.name === "Solid Waste"),
        "file.latest.agencies.find(…)",
      ).n,
    ).toBe(150);
    // 34 departments, all at least 3 people (Transit Services has 3).
    expect(file.latest.agencies.length).toBe(34);
    expect(file.latest.otherAgencies).toBeNull();
  });

  it("reads counts as written and makes one position per employee counted", () => {
    expect(count("5314", "t")).toBe(5_314);
    expect(() => count("1.5", "t")).toThrow();
    expect(() => count(undefined, "t")).toThrow();
    const p = countedPositions([{ department: "D", title: "T", n: 3 }]);
    expect(p).toHaveLength(3);
    expect(new Set(p.map((x) => x.person)).size).toBe(3);
    expect(p.every((x) => x.annualRate === null && x.hired === null && !x.temporary)).toBe(true);
    // Title marks, read for the notes only.
    expect(PART_TIME_TITLE.test("RECREATION ASST - PT-NB")).toBe(true);
    expect(PART_TIME_TITLE.test("LIBRARY CLERK - PART-TIME")).toBe(true);
    expect(PART_TIME_TITLE.test("DEPT DIRECTOR")).toBe(false);
    expect(PART_TIME_TITLE.test("SCRIPT WRITER")).toBe(false);
    expect(SEASONAL_TITLE.test("LIFEGUARD - SEASONAL-NB")).toBe(true);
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
      expect(n).toBe(5_314);
      expect(n).toBe(firstOf(file.years).headcount);
      for (const a of file.latest.agencies) expect(byDept.get(a.name), a.name).toBe(a.n);
      for (const j of file.latest.jobs) expect(byTitle.get(j.name), j.name).toBe(j.n);
      const totals = readSodaRows(join(RAW, "totals.json"));
      expect(totals[0]).toEqual({
        n: "5314",
        with_department: "5314",
        with_title: "5314",
        departments: "34",
        titles: "872",
        municipalities: "1",
        place: "City of Mesa",
      });
      expect(byTitle.size).toBe(872);
      expect(JSON.parse(readFileSync(join(RAW, "count.json"), "utf8"))).toEqual([
        { count_control_id: "5314" },
      ]);
    },
    60_000,
  );

  it("reconciles with Census's city government in the documented band", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head).toHaveLength(1);
    const r = firstOf(head);
    expect(file.aspepBand).toMatchObject({ min: MESA_ASPEP_BAND.min, max: MESA_ASPEP_BAND.max });
    expect(r.status).toBe("explained");
    expect(r.theirs).toBe(4_847);
    expect(r.ratio).toBe(1.0963);
    expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
    expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
    expect(r.note).toContain("March 2025");
    expect(r.note).toContain("city government employees");
    expect(r.note).not.toContain("state government");
    expect(file.aspepBand.justification).toContain("part-time or seasonal");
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
    expect(groups.length).toBeGreaterThan(300);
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
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "0446000.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      if (!r.check.startsWith("aspep")) expect(ids.has(r.sourceId), r.sourceId).toBe(true);
    for (const s of sources) {
      expect(s.terms).toBe(MESA_TERMS);
      // Both the license (non-commercial) and the class-B portal terms the owner accepted.
      expect(s.terms).toContain("Creative Commons Attribution-NonCommercial-ShareAlike 3.0");
      expect(s.terms).toContain("class B");
      expect(s.terms).toContain("accepted by the site owner on December 15, 2026");
    }
    // Only counts and grouping columns come back; the turnover query reads counts only.
    for (const q of [groupsQuery, departmentsQuery, totalsQuery, countQuery, turnoverQuery])
      expect(returned(q)).not.toMatch(/name|termination|rate/i);
  });
});
