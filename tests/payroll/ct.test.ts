// Connecticut's payroll file (data/payroll/09.json): it validates, every reconciliation check holds,
// the latest year's headline figures equal a hand sum of the cached data.ct.gov files, it
// reconciles with Census's survey in the documented band, and it holds aggregates only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { csvFileRecords } from "../../pipeline/checkbooks/lib/csv-stream.ts";
import { CT_CLASSES } from "../../pipeline/payroll/ct/config.ts";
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
import { entryOf, itemAt, lastOf, must } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const raw = readFileSync(join(ROOT, "data", "payroll", "09.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/09.json");
const RAW = join(ROOT, "data", "raw", "payroll", "ct");
const YEARS = Array.from({ length: 11 }, (_, i) => 2015 + i);

describe("Connecticut payroll", () => {
  it("covers calendar 2015 to 2025 on the shared bins", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect(file.yearBasis).toEqual({ kind: "calendar" });
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    expect(file.latest.year).toBe(2025);
    for (const y of file.years) expect(y.headcountDate).toBe(`${y.year}-12-31`);
  });

  it("passes every check: wage split, the portal's own sums, agencies add up", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    for (const check of ["wage_split", "source_total", "tree_sum"] as const) {
      const years = file.reconciliation.filter((r) => r.check === check).map((r) => r.year);
      expect(years, check).toEqual(YEARS);
    }
    const portal = file.reconciliation.filter((r) => r.check === "published_crosscheck");
    expect(portal).toHaveLength(YEARS.length * 2);
    expect(portal.every((r) => r.status === "pass")).toBe(true);
  });

  it("has the latest year's headline figures", () => {
    const y = lastOf(file.years);
    expect(y.headcount).toBe(62_908);
    expect(y.peoplePaid).toBe(77_410);
    expect(y.fullTimeSalary?.median).toBe(81_998);
    expect(y.wages.total).toBe(6_025_663_000);
    expect(y.wages.overtime).toBe(399_186_896);
  });

  it.runIf(hasRaw(join(RAW, "pay-2025.csv"), join(RAW, "december-2025.csv")))(
    "equals a hand sum of the cached 2025 files",
    async () => {
      // People: records joined by the portal's person key.
      const parent = new Map<string, string>();
      const root = (x: string): string => {
        while (parent.has(x) && parent.get(x) !== x) x = entryOf(parent, x);
        return x;
      };
      const gross = new Map<string, number>();
      let totalCents = 0;
      let otCents = 0;
      const cents = (s: string) => Math.round(Number(s) * 100);
      for await (const r of csvFileRecords(join(RAW, "pay-2025.csv"))) {
        expect(Object.keys(r).some((k) => k.includes("name"))).toBe(false);
        const a = root(must(r.rec, "r.rec"));
        const b = root(must(r.person, "r.person"));
        if (a !== b) parent.set(a < b ? b : a, a < b ? a : b);
        gross.set(
          must(r.rec, "r.rec"),
          (gross.get(must(r.rec, "r.rec")) ?? 0) + cents(must(r.gross_pay, "r.gross_pay")),
        );
        totalCents += cents(must(r.gross_pay, "r.gross_pay"));
        otCents += cents(must(r.overtime_pay, "r.overtime_pay"));
      }
      const paid = new Map<string, number>();
      for (const [rec, g] of gross) paid.set(root(rec), (paid.get(root(rec)) ?? 0) + g);
      // Employed on December 31: December regular pay and no termination date by then.
      const recs = new Map<
        string,
        { regular: number; term: string; last: string; best: Record<string, string> }
      >();
      for await (const r of csvFileRecords(join(RAW, "december-2025.csv"))) {
        const e = recs.get(must(r.rec, "r.rec")) ?? { regular: 0, term: "", last: "", best: r };
        e.regular += cents(must(r.december_regular, "r.december_regular"));
        const t = (r.terminated ?? "").slice(0, 10);
        if (t > e.term) e.term = t;
        if (
          must(r.last_check, "r.last_check") > e.last ||
          (r.last_check === e.last &&
            cents(must(r.december_regular, "r.december_regular")) >
              cents(must(e.best.december_regular, "e.best.december_regular")))
        ) {
          e.last = must(r.last_check, "r.last_check");
          e.best = r;
        }
        recs.set(must(r.rec, "r.rec"), e);
      }
      const people = new Set<string>();
      const salaries: number[] = [];
      for (const [rec, e] of recs) {
        if (e.regular <= 0 || (e.term !== "" && e.term <= "2025-12-31")) continue;
        people.add(root(rec));
        const rate = Number(e.best.rate);
        const other =
          CT_CLASSES[must(e.best.employee_class, "e.best.employee_class")]?.other === true;
        if (e.best.schedule === "F" && !other && rate > 0)
          salaries.push(Math.round(rate * 100) / 100);
      }
      salaries.sort((a, b) => a - b);
      const h = salaries.length >> 1;
      const median = Math.round(
        salaries.length % 2 === 1
          ? itemAt(salaries, h)
          : (itemAt(salaries, h - 1) + itemAt(salaries, h)) / 2,
      );
      const y = lastOf(file.years);
      expect(people.size).toBe(y.headcount);
      expect([...paid.values()].filter((g) => g > 0).length).toBe(y.peoplePaid);
      expect(Math.round(totalCents / 100)).toBe(y.wages.total);
      expect(Math.round(otCents / 100)).toBe(y.wages.overtime);
      expect(salaries.length).toBe(must(y.fullTimeSalary, "y.fullTimeSalary").count);
      expect(median).toBe(must(y.fullTimeSalary, "y.fullTimeSalary").median);
    },
    60_000,
  );

  it("reconciles with Census's survey in the documented band, every year", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => r.year)).toEqual(YEARS);
    expect(file.aspepBand).toMatchObject({ min: 0.72, max: 0.95 });
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
      expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
      expect(r.note).toContain("University of Connecticut");
    }
    const wages = file.reconciliation.filter((r) => r.check === "aspep_payroll");
    expect(wages).toHaveLength(head.length);
    expect(wages.every((r) => r.status === "explained")).toBe(true);
    for (const r of wages) expect(r.ratio).toBeGreaterThan(11);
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
  });

  it("holds no employee names or IDs", () => {
    // The receipts quote the SoQL, whose PARTITION BY and GROUP BY name the name columns (names
    // are grouped on, never selected); nothing else does.
    expect(raw.replace(/"query": "[^"]*"/g, "")).not.toMatch(
      /last_name|first_name|middle_initial|name_suffix|"person":|"rec":/i,
    );
    // The file's record identifiers are 32 hexadecimal characters; none is in the output.
    expect(raw).not.toMatch(/[0-9A-F]{32}/i);
    const keys = new Set<string>();
    const strings: string[] = [];
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      if (typeof v === "string") strings.push(v);
      return v;
    });
    for (const k of ["person", "employee", "employeeName", "emplid", "rec"])
      expect(keys.has(k)).toBe(false);
    expect(strings.filter((s) => /^\d{4,}$/.test(s))).toEqual([]);
  });

  it("has a source for every receipt and check, and never asks for a name", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "09.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      if (!r.check.startsWith("aspep")) expect(ids.has(r.sourceId), r.sourceId).toBe(true);
    for (const s of sources.filter((x) => x.sha256 !== null)) {
      expect(s.url).toMatch(/^https:\/\/data\.ct\.gov\/resource\/9m78-yc88\.(csv|json)\?/);
      // Names appear only inside PARTITION BY, never selected.
      const q = decodeURIComponent(s.url);
      const select = q.slice(
        q.indexOf("SELECT"),
        q.indexOf(" WHERE ") > 0 ? q.indexOf(" WHERE ") : undefined,
      );
      expect(select.replace(/PARTITION BY [^)]*\)/, "")).not.toMatch(
        /last_name|first_name|middle_initial|name_suffix/,
      );
    }
  });
});
