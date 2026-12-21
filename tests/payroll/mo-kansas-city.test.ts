// Kansas City's Workforce file (data/payroll/2938000.json): the City's count of filled positions
// by department on June 7, 2021 and June 15, 2022, with every job, pay, rate, tenure, schedule and
// appointment field declared absent. It validates, every check holds, the latest year's figures
// equal sums done by hand from the cached counts, it reconciles with Census's city government count
// in the documented band, and it holds aggregates only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  KC,
  KC_COUNTS,
  KC_YEARS,
  ROW_COLUMNS,
  TOTAL_ROW,
  countsQuery,
} from "../../pipeline/payroll/mo-kansas-city/config.ts";
import { MIN_GROUP, validatePayrollFile, type PayrollFile } from "../../schema/payroll.ts";
import { validateSources } from "../../schema/validate.ts";
import { hasRaw } from "../support/raw.ts";
import { firstOf, itemAt } from "../../shared/must.ts";
import { z } from "zod";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const PATH = join(ROOT, "data", "payroll", "2938000.json");
const SOURCES = join(ROOT, "data", "sources", "payroll", "2938000.json");
const RAW = join(ROOT, "data", "raw", "payroll", "kansascity", "counts.csv");
const COLUMNS = join(ROOT, "data", "raw", "payroll", "kansascity", "columns.json");

describe("Kansas City's query asks only for the department counts", () => {
  it("reads the count columns by name, June 2021 and June 2022 as the years", () => {
    expect(KC_YEARS).toEqual([2021, 2022]);
    expect(KC_COUNTS.filter((c) => c.year !== null).map((c) => c.date)).toEqual([
      "2021-06-07",
      "2022-06-15",
    ]);
    expect([...ROW_COLUMNS]).toEqual([
      "department",
      "jun_2021",
      "oct_2021",
      "mar_2022",
      "jun_2022",
      "autumn_2024",
    ]);
    expect(countsQuery).toMatch(/^SELECT department, /);
    expect(countsQuery).not.toMatch(/name|employee|gender|race|age/i);
  });
});

describe("Kansas City workforce file", () => {
  const raw = readFileSync(PATH, "utf8");
  const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/2938000.json");

  it("covers 2021 and 2022, each counted on its stated June day", () => {
    expect(file.years.map((y) => y.year)).toEqual([2021, 2022]);
    expect(file.yearBasis).toEqual({ kind: "calendar" });
    expect(file.kind).toBe("city");
    expect(file.years.map((y) => y.headcountDate)).toEqual(["2021-06-07", "2022-06-15"]);
    expect(file.definitions.headcount).toContain("June 7, 2021 and June 15, 2022");
    // The held-back counts are named in the notes.
    const notes = file.notes.join(" ");
    for (const d of ["October 15, 2021", "March 21, 2022", "autumn 2024"])
      expect(notes).toContain(d);
    expect(notes).toContain("held back");
  });

  it("declares every field the counts don't publish, and the missing job level", () => {
    expect(file.fields).toEqual({
      payRates: false,
      hireDates: false,
      schedule: { kind: "none" },
      temporary: false,
      wages: false,
      payTypes: false,
      headcount: { kind: "date" },
      jobs: false,
    });
    expect(file.latest.jobs).toEqual([]);
    expect(file.latest.otherJobs).toBeNull();
    expect(file.suppression.note).toMatch(/^Agencies with fewer than 3 people/);
    for (const y of file.years) {
      expect(y.wages).toEqual({ total: 0, regular: 0, overtime: 0, other: 0 });
      expect(y.peoplePaid).toBe(0);
      expect(y.fullTimeSalary).toBeNull();
      expect(y.fte).toBeNull();
      expect(y.temporary).toBe(0);
    }
    expect(file.latest.place.averageTenure).toBeNull();
    for (const a of file.latest.agencies) {
      expect(a.divisions, a.name).toBeNull();
      // No job level: no job list anywhere.
      expect(a.jobs).toEqual([]);
      expect(a.otherJobs).toBeNull();
    }
  });

  it("passes every check: departments add up, and each year equals the City's total row", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    const tree = file.reconciliation.filter((r) => r.check === "tree_sum");
    expect(tree.map((r) => r.year)).toEqual([2021, 2022]);
    const cross = file.reconciliation.filter((r) => r.check === "published_crosscheck");
    expect(cross.map((r) => [r.year, r.ours, r.theirs])).toEqual([
      [2021, 4_241, 4_241],
      [2022, 4_022, 4_022],
    ]);
    expect(file.reconciliation.some((r) => r.check === "aspep_payroll")).toBe(false);
  });

  it("has the June 15, 2022 headline figures", () => {
    expect(file.years.map((y) => y.headcount)).toEqual([4_241, 4_022]);
    const L = file.latest;
    expect(L.agencies.length).toBe(20);
    expect(L.otherAgencies).toBeNull();
    expect(L.agencies.slice(0, 4).map((a) => [a.name, a.n])).toEqual([
      ["KCFD", 1_236],
      ["KC Water", 741],
      ["Aviation", 368],
      ["Public Works", 358],
    ]);
    // Housing has no count on June 7, 2021.
    expect(firstOf(file.years).agencies.some((a) => a.name === "Housing")).toBe(false);
    expect(itemAt(file.years, 1).agencies.find((a) => a.name === "Housing")?.n).toBe(29);
  });

  it.runIf(hasRaw(RAW, COLUMNS))(
    "recounts June 15, 2022 from the cached counts, and the dates from the column descriptions",
    () => {
      const lines = readFileSync(RAW, "utf8").trim().split("\n");
      expect(lines[0]).toBe(ROW_COLUMNS.map((c) => `"${c}"`).join(","));
      let n = 0;
      let total = 0;
      const byDept = new Map<string, number>();
      for (const line of lines.slice(1)) {
        const cells = line.split(",").map((c) => c.replace(/^"|"$/g, ""));
        const k = Number(cells[4] || 0);
        if (cells[0] === TOTAL_ROW) {
          total = k;
          continue;
        }
        n += k;
        byDept.set(firstOf(cells), k);
      }
      expect(n).toBe(4_022);
      expect(total).toBe(4_022);
      for (const a of file.latest.agencies) expect(byDept.get(a.name), a.name).toBe(a.n);
      const cols = readJson(
        COLUMNS,
        z.array(z.looseObject({ fieldName: z.string(), description: z.string().optional() })),
      );
      const desc = new Map(cols.map((c) => [c.fieldName, c.description]));
      expect(desc.get("_2021_06_07t00_00_00_000")).toBe("Employee count as of 6-7-2021");
      expect(desc.has("_6_15_2022")).toBe(true);
    },
    60_000,
  );

  it("reconciles with Census's city government count in the documented band", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => r.year)).toEqual([2021, 2022]);
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio!).toBeGreaterThanOrEqual(file.aspepBand.min);
      expect(r.ratio!).toBeLessThanOrEqual(file.aspepBand.max);
      expect(r.note).toContain("city government employees");
      expect(r.note).toContain("Kansas City Police Department");
    }
    expect(head.map((r) => r.ratio)).toEqual([0.6906, 0.7081]);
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
    expect(file.suppression.note).toContain("fewer than 3 people");
  });

  it("holds no names or IDs", () => {
    // The place's own Census id is the one seven-digit string.
    expect(raw.replaceAll(`"${KC.placeId}"`, "")).not.toMatch(/"\d{7,}"/);
    expect(raw).not.toMatch(/"(person|employee|employee_name|row)"\s*:/);
    expect(raw).not.toMatch(/\b20\d\d:\d+\b/);
  });

  it("has a source for every receipt and check, with the accepted terms and the disclaimer", () => {
    const sources = validateSources(JSON.parse(readFileSync(SOURCES, "utf8")));
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
    for (const r of file.reconciliation)
      expect(ids.has(r.sourceId) || r.sourceId.startsWith("workforce-")).toBe(true);
    for (const s of sources) {
      expect(s.terms).toContain(KC.termsPage);
      expect(s.terms).toContain("indemnify and hold harmless the City");
      expect(s.terms).toContain("accepted the terms of every class-B host on December 15, 2026");
      expect(s.terms).toContain("This site provides applications using data");
    }
  });
});
