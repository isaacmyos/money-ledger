// Texas's Workforce file (data/payroll/48.json): the State Auditor's Office's annual average
// full-time equivalent employees by state agency and higher education institution, fiscal 2015 to
// 2025, labeled as full-time equivalents, with people, pay, job titles, rates, tenure, schedule and
// appointment type declared absent. The reader keeps names and figures together and checks the
// tables against their own subtotals; the file validates, every check holds, the latest year's
// figures equal the report's own lines read by hand, it reconciles with Census in the documented
// band, and it holds aggregates only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TX, TX_REPORTS, reportPath } from "../../pipeline/payroll/tx/config.ts";
import { apportion, cleanName, overviewText, tenthsOf } from "../../pipeline/payroll/tx/read.ts";
import { MIN_GROUP, validatePayrollFile, type PayrollFile } from "../../schema/payroll.ts";
import { validateSources } from "../../schema/validate.ts";
import { hasRaw } from "../support/raw.ts";
import { capture, entryOf, lastOf } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const PATH = join(ROOT, "data", "payroll", "48.json");
const SOURCES = join(ROOT, "data", "sources", "payroll", "48.json");
const RAW25 = join(ROOT, reportPath("26-704"));
const YEARS = [2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025];

describe("Reading the reports' tables", () => {
  it("reads figures in tenths and drops footnote letters from names", () => {
    expect(tenthsOf("151,436.2")).toBe(1_514_362);
    expect(tenthsOf("(1.1)")).toBe(-11);
    expect(tenthsOf("-")).toBe(0);
    expect(cleanName("Board of Architectural m Examiners")).toBe(
      "Board of Architectural Examiners",
    );
    expect(cleanName("Texas Woman’s University i")).toBe("Texas Woman's University");
    expect(cleanName("Thirteenth Court of Appeals District, Corpus Christi – Edinburg")).toBe(
      "Thirteenth Court of Appeals District, Corpus Christi - Edinburg",
    );
    expect(cleanName("School of the Deaf")).toBe("School for the Deaf");
  });

  it("shares a total by largest remainders, each part within one of its figure", () => {
    const parts = [
      { key: "a", tenths: 15 },
      { key: "b", tenths: 12 },
      { key: "c", tenths: 23 },
    ];
    // 5.0 in all: floors 1 + 1 + 2 = 4, the one left goes to a (0.5).
    expect([...apportion(parts, 5)]).toEqual([
      ["a", 2],
      ["b", 1],
      ["c", 2],
    ]);
    expect(() => apportion(parts, 8)).toThrow();
  });

  it("lists one report a fiscal year, fiscal 2015 to 2025", () => {
    expect(TX_REPORTS.map((r) => r.year)).toEqual(YEARS);
    expect(TX_REPORTS.at(-1)).toMatchObject({ report: "26-704" });
  });
});

describe("Texas workforce file", () => {
  const raw = readFileSync(PATH, "utf8");
  const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/48.json");

  it("covers fiscal 2015 to 2025, September to August", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect(file.yearBasis).toEqual({ kind: "fiscal", startMonth: 9 });
    expect(file.kind).toBe("state");
    expect(lastOf(file.years).label).toBe("fiscal 2025 (September 2024 to August 2025)");
    expect(file.notes.join(" ")).toContain("Fiscal 2011 to 2014");
  });

  it("labels the count as full-time equivalents, not people, with no count day", () => {
    expect(file.labels.headcount).toEqual({
      one: "full-time equivalent employee",
      many: "full-time equivalent employees",
    });
    expect(file.definitions.headcount).toMatch(/^Full-time equivalent employees/);
    expect(file.definitions.headcount).toContain("not people, and not a count on any one day");
    expect(file.coverage.includes[1]).toContain("These are full-time equivalents, not people.");
  });

  it("declares people, pay and every other field the reports don't publish", () => {
    expect(file.fields).toEqual({
      payRates: false,
      hireDates: false,
      schedule: { kind: "none" },
      temporary: false,
      wages: false,
      payTypes: false,
      headcount: { kind: "average", over: "quarters", by: "the State Auditor" },
      jobs: false,
    });
    expect(file.latest.jobs).toEqual([]);
    expect(file.latest.otherJobs).toBeNull();
    for (const y of file.years) {
      expect(y.wages).toEqual({ total: 0, regular: 0, overtime: 0, other: 0 });
      expect(y.peoplePaid).toBe(0);
      expect(y.fullTimeSalary).toBeNull();
      expect(y.temporary).toBe(0);
      // A yearly average has no day: the year's last day is kept for filing only.
      expect(y.headcountDate).toBe(`${y.year}-08-31`);
    }
    for (const a of file.latest.agencies) {
      expect(a.jobs).toEqual([]);
      expect(a.divisions).toBeNull();
    }
    expect(file.definitions.wages).toContain("no wages");
    expect(file.definitions.salary).toContain("no pay rate");
  });

  it("passes every check, and equals each report's stated totals", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    const tree = file.reconciliation.filter((r) => r.check === "tree_sum");
    expect(tree.map((r) => r.year)).toEqual(YEARS);
    const cross = file.reconciliation.filter((r) => r.check === "published_crosscheck");
    expect(cross.map((r) => [r.year, r.ours, r.theirs])).toEqual([
      [2015, 315_961.6, 315_961.6],
      [2016, 323_418.6, 323_418.6],
      [2017, 327_015.7, 327_015.7],
      [2018, 324_368.7, 324_368.7],
      [2019, 328_396.3, 328_396.3],
      [2020, 333_072.1, 333_072.1],
      [2021, 330_909.1, 330_909.1],
      [2022, 328_119.9, 328_119.9],
      [2023, 341_304.6, 341_304.6],
      [2024, 358_441.6, 358_441.6],
      [2025, 370_866.6, 370_866.6],
    ]);
    for (const r of cross) {
      expect(r.status).toBe("pass");
      expect(r.sourceId).toBe(TX.reportSourceId(r.year));
    }
    expect(lastOf(cross).note).toContain(
      "151,436.2 at state agencies, 219,430.4 at higher education",
    );
    expect(file.reconciliation.some((r) => r.check === "aspep_payroll")).toBe(false);
  });

  it("has the fiscal 2025 headline figures", () => {
    expect(file.years.map((y) => y.headcount)).toEqual([
      315_962, 323_419, 327_016, 324_369, 328_396, 333_072, 330_909, 328_120, 341_305, 358_442,
      370_867,
    ]);
    const L = file.latest;
    expect(L.place.n).toBe(370_867);
    expect(L.agencies.length).toBe(190);
    expect(L.otherAgencies).toBeNull();
    expect(L.agencies.slice(0, 5).map((a) => [a.name, a.n])).toEqual([
      ["Health and Human Services Commission", 37_857],
      ["Department of Criminal Justice", 32_212],
      ["The University of Texas M.D. Anderson Cancer Center", 26_307],
      ["The University of Texas Southwestern Medical Center", 23_257],
      ["The University of Texas at Austin", 19_026],
    ]);
  });

  it.runIf(hasRaw(RAW25))(
    "reads fiscal 2025's figures as the report prints them",
    () => {
      const text = overviewText(RAW25, 9999);
      // The overview's totals, and lines of the two appendix tables, read off the plain text.
      expect(text).toContain("370,866.6");
      const line = (name: string) => {
        const m = new RegExp(
          `^\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s+([\\d,]+\\.\\d)\\s`,
          "m",
        ).exec(text);
        if (m === null) throw new Error(`no line for ${name}`);
        return Number(capture(m, 1).replace(/,/g, ""));
      };
      const byName = new Map(file.latest.agencies.map((a) => [a.name, a.n]));
      for (const [name, fte] of [
        ["Department of Criminal Justice", 32_211.7],
        ["Health and Human Services Commission", 37_856.5],
        ["Department of Public Safety", 10_854.0],
        ["The University of Texas at Austin", 19_025.9],
        ["Texas A&M University", 12_733.6],
        ["Optometry Board", 5.5],
      ] as const) {
        expect(line(name), name).toBe(fte);
        expect(Math.abs(entryOf(byName, name) - fte), name).toBeLessThan(1);
      }
      // The two tables' totals add up to the headline.
      expect(Math.round(151_436.2 + 219_430.4)).toBe(lastOf(file.years).headcount);
    },
    60_000,
  );

  it("reconciles with Census's state government count in the documented band", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => r.year)).toEqual(YEARS);
    expect(head.map((r) => r.ratio)).toEqual([
      0.8812, 0.8854, 0.8912, 0.8993, 0.8822, 0.8837, 0.9041, 0.9196, 0.9247, 0.9391, 0.9362,
    ]);
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio!).toBeGreaterThanOrEqual(file.aspepBand.min);
      expect(r.ratio!).toBeLessThanOrEqual(file.aspepBand.max);
      expect(r.note).toContain("full-time equivalent employees in fiscal");
      expect(r.note).toContain("state government employees");
      expect(r.note).toContain("part-time");
    }
  });

  it("lists no group under the suppression size", () => {
    const groups = [...file.latest.agencies, ...file.years.flatMap((y) => y.agencies)];
    for (const g of groups) expect(g.n, g.name).toBeGreaterThanOrEqual(MIN_GROUP);
  });

  it("holds no names or IDs", () => {
    expect(raw.replaceAll(`"${TX.placeId}"`, "")).not.toMatch(/"\d{7,}"/);
    expect(raw).not.toMatch(/"(person|employee|employee_name|row)"\s*:/);
    expect(raw).not.toMatch(/\b20\d\d:\d+\b/);
  });

  it("has a source for every receipt and check, with the terms as read", () => {
    const sources = validateSources(JSON.parse(readFileSync(SOURCES, "utf8")));
    const ids = new Set(sources.map((s) => s.id));
    expect(sources.length).toBe(YEARS.length);
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      expect(ids.has(r.sourceId) || r.sourceId.startsWith("workforce-")).toBe(true);
    for (const s of sources) {
      expect(s.url.startsWith(`${TX.host}/Reports/Main/`)).toBe(true);
      expect(s.terms).toContain("reports are not copyrighted");
      expect(s.terms).toContain("class A");
    }
  });
});
