// Austin's Workforce file (data/payroll/4805000.json): a count of the City's employees by department
// and job title, with every pay, rate, tenure, schedule and appointment field declared absent. It
// validates, every check holds, the latest year's figures equal sums done by hand from the cached
// counts, it reconciles with Census's city government count in the documented band, and it holds
// aggregates only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  AUS,
  AUS_YEARS,
  ROW_COLUMNS,
  rowsQuery,
  totalsQuery,
} from "../../pipeline/payroll/tx-austin/config.ts";
import { MIN_GROUP, validatePayrollFile, type PayrollFile } from "../../schema/payroll.ts";
import { validateSources } from "../../schema/validate.ts";
import { hasRaw } from "../support/raw.ts";
import { firstOf, itemAt, lastOf, must } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const PATH = join(ROOT, "data", "payroll", "4805000.json");
const SOURCES = join(ROOT, "data", "sources", "payroll", "4805000.json");
const RAW = join(ROOT, "data", "raw", "payroll", "austin", "counts.csv");
const YEARS = Array.from({ length: 15 }, (_, i) => 2010 + i);

describe("Austin's query never asks for a person's details", () => {
  it("asks only for counts by year, department, title, staffing level and class", () => {
    expect(AUS_YEARS).toEqual(YEARS);
    expect(AUS.heldBack).toEqual([2025]);
    for (const q of [rowsQuery, totalsQuery]) {
      expect(q).toMatch(/GROUP BY hr_f_year_id/);
      for (const col of ["ethnicity", "gender", "age", "average_age"])
        expect(q, col).not.toContain(col);
    }
    expect([...ROW_COLUMNS]).toEqual([
      "year",
      "department",
      "title",
      "level",
      "class",
      "n",
      "rows",
    ]);
  });
});

describe("Austin workforce file", () => {
  const raw = readFileSync(PATH, "utf8");
  const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/4805000.json");

  it("covers fiscal 2010 to 2024, October to September, its count day unstated", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect(file.yearBasis).toEqual({ kind: "fiscal", startMonth: 10 });
    expect(file.kind).toBe("city");
    for (const y of file.years) expect(y.headcountDate).toBe(`${y.year}-09-30`);
    // The held-back year and the unknown counting day are said in reader text.
    expect(file.notes.join(" ")).toContain("Fiscal 2025 is held back");
    expect(file.definitions.headcount).toContain("doesn't say on which day");
    // The year-end date is only where the count is filed: no reader text names it.
    expect(JSON.stringify(file)).not.toMatch(/September 30|last day/);
  });

  it("declares every field the counts don't publish", () => {
    expect(file.fields).toEqual({
      payRates: false,
      hireDates: false,
      schedule: { kind: "none" },
      temporary: false,
      wages: false,
      payTypes: false,
      headcount: { kind: "date", stated: false },
    });
    for (const y of file.years) {
      expect(y.wages).toEqual({ total: 0, regular: 0, overtime: 0, other: 0 });
      expect(y.peoplePaid).toBe(0);
      expect(y.fullTimeSalary).toBeNull();
      expect(y.fte).toBeNull();
      expect(y.temporary).toBe(0);
    }
    expect(file.latest.place.averageTenure).toBeNull();
    for (const a of file.latest.agencies) expect(a.divisions, a.name).toBeNull();
  });

  it("passes every check: departments add up, and each year equals the portal's own sum", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    const tree = file.reconciliation.filter((r) => r.check === "tree_sum");
    expect(tree.map((r) => r.year)).toEqual(YEARS);
    const cross = file.reconciliation.filter((r) => r.check === "published_crosscheck");
    expect(cross.map((r) => r.year)).toEqual(YEARS);
    for (const r of cross) expect(r.ours).toBe(r.theirs);
    expect(file.reconciliation.some((r) => r.check === "aspep_payroll")).toBe(false);
  });

  it("has the fiscal 2024 headline figures", () => {
    const y = lastOf(file.years);
    expect(y.headcount).toBe(14_407);
    expect(firstOf(file.years).headcount).toBe(10_911);
    const L = file.latest;
    expect(L.agencies.length).toBe(34);
    expect(L.agencies.slice(0, 4).map((a) => [a.name, a.n])).toEqual([
      ["Police", 2_047],
      ["Austin Energy", 1_771],
      ["Fire", 1_401],
      ["Austin Water", 1_264],
    ]);
    expect(L.jobs[0]).toMatchObject({ name: "Police Officer", n: 778 });
  });

  it.runIf(hasRaw(RAW))(
    "recounts fiscal 2024 from the cached counts",
    () => {
      const lines = readFileSync(RAW, "utf8").trim().split("\n");
      expect(lines[0]).toBe(ROW_COLUMNS.map((c) => `"${c}"`).join(","));
      let n = 0;
      const byDept = new Map<string, number>();
      for (const line of lines.slice(1)) {
        const cells = must(line.match(/"((?:[^"]|"")*)"/g), "line.match(…)").map((c) =>
          c.slice(1, -1),
        );
        if (cells[0] !== "2024") continue;
        const k = Number(cells[5]);
        n += k;
        byDept.set(itemAt(cells, 1), (byDept.get(itemAt(cells, 1)) ?? 0) + k);
      }
      expect(n).toBe(lastOf(file.years).headcount);
      for (const a of file.latest.agencies) expect(byDept.get(a.name), a.name).toBe(a.n);
    },
    60_000,
  );

  it("reconciles with Census's city government count in the documented band", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => r.year)).toEqual(YEARS.filter((y) => y >= 2012));
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
      expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
      expect(r.note).toContain("city government employees");
      expect(r.note).toContain("Austin Energy");
    }
  });

  it("lists no group under the suppression size", () => {
    const L = file.latest;
    const groups = [
      ...L.agencies,
      ...L.jobs,
      ...L.agencies.flatMap((a) => a.jobs),
      ...file.years.flatMap((y) => y.agencies),
    ];
    for (const g of groups) expect(g.n, g.name).toBeGreaterThanOrEqual(MIN_GROUP);
    expect(must(L.otherJobs, "L.otherJobs").groups).toBeGreaterThan(0);
    expect(file.suppression.note).toContain("fewer than 3 people");
  });

  it("holds no names or IDs", () => {
    // The place's own Census id is the one seven-digit string.
    expect(raw.replaceAll(`"${AUS.placeId}"`, "")).not.toMatch(/"\d{7,}"/);
    expect(raw).not.toMatch(/"(person|employee|employee_name|row)"\s*:/);
    expect(raw).not.toMatch(/\b20\d\d:\d+\b/);
  });

  it("has a source for every receipt and check, with the terms", () => {
    const sources = validateSources(JSON.parse(readFileSync(SOURCES, "utf8")));
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
    for (const r of file.reconciliation)
      expect(ids.has(r.sourceId) || r.sourceId.startsWith("workforce-")).toBe(true);
    for (const s of sources) {
      expect(s.terms).toContain(AUS.termsPage);
      expect(s.terms).toContain("accepted by the site owner on December 15, 2026");
    }
  });
});
