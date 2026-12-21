// Vermont's payroll file (data/payroll/50.json): it validates, every reconciliation check holds,
// the latest year's headline figures equal sums done by hand from the State's rows, it reconciles
// with Census's survey in the documented band, and it holds aggregates only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  datasetOf,
  ROW_COLUMNS,
  rowsQuery,
  totalsQuery,
  vtOrg,
  VT_HELD_BACK,
} from "../../pipeline/payroll/vt/config.ts";
import { vtCents } from "../../pipeline/payroll/vt/read.ts";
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

const ROOT = join(import.meta.dirname, "..", "..");
const raw = readFileSync(join(ROOT, "data", "payroll", "50.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/50.json");
const YEARS = Array.from({ length: 12 }, (_, i) => 2015 + i);
const RAW = join(ROOT, "data", "raw", "payroll", "vt");

describe("Vermont payroll", () => {
  it("covers fiscal 2015 to 2026 on the shared bins, and holds back fiscal 2009 to 2014", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect(file.yearBasis).toEqual({ kind: "fiscal", startMonth: 7 });
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    expect(file.latest.year).toBe(2026);
    expect(file.kind).toBe("state");
    for (const y of file.years) {
      expect(y.headcountDate).toBe(`${y.year}-06-30`);
      expect(y.periodStart).toBe(`${y.year - 1}-07-01`);
    }
    expect(VT_HELD_BACK.years).toEqual([2009, 2010, 2011, 2012, 2013, 2014]);
    expect(file.notes.join(" ")).toContain("Fiscal 2009 to 2014");
    expect(datasetOf(2015).id).toBe("69uf-6qeu");
    expect(datasetOf(2024).id).toBe("2is8-zt8g");
    expect(datasetOf(2026).id).toBe("g7qe-dtz3");
  });

  it("says what the file publishes: a pay split and job types, no rates, hire dates or schedule", () => {
    expect(file.fields).toEqual({
      payRates: false,
      hireDates: false,
      schedule: {
        kind: "proxy",
        from: "the job type (classified, exempt, temporary, contractual or General Assembly)",
        labels: {
          fullTime: "Classified or exempt",
          partTime: null,
          other: "Temporary, contractual or General Assembly",
        },
      },
      temporary: true,
      wages: true,
      payTypes: true,
      headcount: { kind: "year" },
    });
    for (const y of file.years) {
      expect(y.fullTimeSalary).toBeNull();
      expect(y.schedule.partTime).toBe(0);
      expect(y.temporary).toBeGreaterThan(0);
      expect(y.wages.overtime).toBeGreaterThan(0);
      expect(y.wages.other).toBeGreaterThan(0);
    }
    expect(file.latest.place.averageTenure).toBeNull();
    expect(file.latest.place.salary).toBeNull();
  });

  it("files stand-alone departments as agencies and an agency's departments as divisions", () => {
    expect(vtOrg("Agency of Human Services", "Corrections")).toEqual({
      agency: "Agency of Human Services",
      division: "Corrections",
    });
    expect(vtOrg("Independent", "Public Safety")).toEqual({
      agency: "Public Safety",
      division: null,
    });
    expect(vtOrg("Legislative", "Senate")).toEqual({ agency: "Legislative", division: "Senate" });
    expect(() => vtOrg("Somewhere Else", "X")).toThrow();
    const names = file.latest.agencies.map((a) => a.name);
    for (const n of ["Independent", "Elected", "Board/Commission/Council"])
      expect(names).not.toContain(n);
    const withDivisions = file.latest.agencies.filter((a) => a.divisions !== null);
    expect(withDivisions.map((a) => a.name)).toEqual(
      expect.arrayContaining(["Agency of Human Services", "Agency of Natural Resources"]),
    );
  });

  it("passes every check: wage split, the file's own total, agencies add up, the portal's sums", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    for (const check of ["wage_split", "source_total", "tree_sum"] as const) {
      const years = file.reconciliation.filter((r) => r.check === check).map((r) => r.year);
      expect(years, check).toEqual(YEARS);
    }
    // Two cross-checks a year against the portal's own figures: total pay summed and people.
    const cross = file.reconciliation.filter((r) => r.check === "published_crosscheck");
    expect(cross.length).toBe(24);
    for (const r of cross) expect(r.ours).toBe(r.theirs);
  });

  it("has the fiscal 2026 headline figures", () => {
    const y = lastOf(file.years);
    expect(y.headcount).toBe(12_039);
    expect(y.peoplePaid).toBe(12_039);
    expect(y.wages).toEqual({
      total: 830_164_239,
      regular: 767_750_171,
      overtime: 39_323_222,
      other: 23_090_845,
    });
    expect(y.medianWagesPaid).toBe(72_034);
    expect(y.paid100k).toBe(2_386);
    expect(y.paid150k).toBe(312);
    expect(y.schedule).toEqual({ fullTime: 10_147, partTime: 0, other: 1_892 });
    expect(y.temporary).toBe(1_713);
    const L = file.latest;
    expect(L.agencies.length).toBe(32);
    expect(firstOf(L.agencies).name).toBe("Agency of Human Services");
    expect(firstOf(L.agencies).n).toBe(4_115);
  });

  it.runIf(hasRaw(join(RAW, "fy2026.csv")))(
    "recounts fiscal 2026 from the cached rows",
    () => {
      const lines = readFileSync(join(RAW, "fy2026.csv"), "utf8").trim().split("\n");
      // The answer holds the name-free columns and nothing else.
      expect(lines[0]).toBe(ROW_COLUMNS.map((c) => `"${c}"`).join(","));
      const sums = { pay: 0, overtime: 0, other: 0, total: 0 };
      const paid = new Map<string, number>();
      for (const line of lines.slice(1)) {
        const cells = must(line.match(/"((?:[^"]|"")*)"|(?<=,|^)(?=,|$)/g), "line.match(…)").map(
          (c) => c.slice(1, -1),
        );
        expect(cells.length, line).toBe(ROW_COLUMNS.length);
        const [person, , , , , pay, overtime, other, total] = cells;
        sums.pay += vtCents(must(pay, "pay"), line);
        sums.overtime += vtCents(must(overtime, "overtime"), line);
        sums.other += vtCents(must(other, "other"), line);
        const t = vtCents(must(total, "total"), line);
        sums.total += t;
        paid.set(must(person, "person"), (paid.get(must(person, "person")) ?? 0) + t);
      }
      const y = lastOf(file.years);
      expect(lines.length - 1).toBe(13_262);
      expect(Math.round(sums.total / 100)).toBe(y.wages.total);
      expect(Math.round(sums.pay / 100)).toBe(y.wages.regular);
      expect(Math.round(sums.overtime / 100)).toBe(y.wages.overtime);
      expect(Math.round(sums.other / 100)).toBe(y.wages.other);
      expect(paid.size).toBe(12_057);
      expect([...paid.values()].filter((v) => v > 0).length).toBe(y.headcount);
    },
    60_000,
  );

  it("reconciles with Census's state government count in the documented band, every year", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => r.year)).toEqual(YEARS.filter((y) => y <= 2025));
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
      expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
      expect(r.note).toContain("state government employees");
      expect(r.note).toContain("University of Vermont");
    }
    const wages = file.reconciliation.filter((r) => r.check === "aspep_payroll");
    expect(wages.map((r) => r.year)).toEqual(YEARS.filter((y) => y <= 2025));
    for (const r of wages) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThan(6.8);
      expect(r.ratio).toBeLessThan(8);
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
    expect(must(L.otherAgencies, "L.otherAgencies").groups).toBeGreaterThan(0);
    expect(file.suppression.note).toContain("fewer than 3 people");
    expect(file.gaps.map((g) => g.topic)).toEqual(
      expect.arrayContaining(["age", "benefits", "hours", "demographics"]),
    );
  });

  it("holds no employee names or IDs", () => {
    expect(raw).not.toMatch(/"\d{7,}"/);
    expect(raw).not.toMatch(/row-[\w.~]{4}[-_.~]/);
    expect(raw).not.toMatch(/"(person|employee|name_of_employee|row)"\s*:/);
    const keys = new Set<string>();
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      return v;
    });
    for (const k of ["person", "employee", "employeeName", "row"]) expect(keys.has(k)).toBe(false);
  });

  it("has a source for every receipt and check, no query returns a name, and the terms are recorded", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "50.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      expect(ids.has(r.sourceId) || r.sourceId.startsWith("workforce-")).toBe(true);
    for (const y of YEARS) {
      // The name appears only inside the person key's window function, never as a returned column.
      const q = rowsQuery(y);
      expect(must(q.match(/\bname\b/g), "q.match(…)").length, `${y}`).toBe(1);
      expect(q).toMatch(/OVER \(PARTITION BY \w+, name, \w+\)\) AS person/);
      // The totals query returns only a count of names.
      const t = totalsQuery(y);
      expect(must(t.match(/\bname\b/g), "t.match(…)").length, `${y}`).toBe(1);
      expect(t).toMatch(/count\(DISTINCT case\(\w+ IS NULL, NULL, true, name\)\) AS multinames/);
    }
    for (const s of sources.filter((x) => x.sha256 !== null))
      expect(s.url).toMatch(
        /^https:\/\/data\.vermont\.gov\/resource\/[a-z0-9]{4}-[a-z0-9]{4}\.(csv|json)\?/,
      );
    for (const s of sources) {
      expect(s.terms).toContain("ODbL");
      expect(s.terms).toContain("accepted by the site owner on December 15, 2026");
    }
  });
});
