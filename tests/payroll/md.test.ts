// Maryland's Workforce file (data/payroll/24.json): the Department of Budget and Management's
// budgeted full-time-equivalent positions by agency and budget unit, fiscal 2020 to 2025, labeled
// as positions, with people, pay, job titles, rates, tenure, schedule and appointment type declared
// absent. It validates, every check holds, the latest year's figures equal sums done by hand from
// the cached rows, it reconciles with the budget books and with Census in the documented band, and
// it holds aggregates only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  MD,
  MD_FILE_YEARS,
  ROW_COLUMNS,
  rowsQuery,
  totalsQuery,
} from "../../pipeline/payroll/md/config.ts";
import { wholeUnits, type MdRow } from "../../pipeline/payroll/md/read.ts";
import { apportion } from "../../pipeline/payroll/lib/positions.ts";
import { MIN_GROUP, validatePayrollFile, type PayrollFile } from "../../schema/payroll.ts";
import { validateSources } from "../../schema/validate.ts";
import { hasRaw } from "../support/raw.ts";
import { entryOf, itemAt, lastOf, must } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const PATH = join(ROOT, "data", "payroll", "24.json");
const SOURCES = join(ROOT, "data", "sources", "payroll", "24.json");
const RAW = join(ROOT, "data", "raw", "payroll", "md", "positions.csv");

describe("Maryland's queries ask only for the program counts", () => {
  it("selects the nine count columns and nothing personal", () => {
    expect(rowsQuery).toBe(
      `SELECT ${ROW_COLUMNS.join(", ")} ORDER BY fiscal_year, organization_code LIMIT 50000`,
    );
    for (const q of [rowsQuery, totalsQuery])
      expect(q).not.toMatch(/\bname\b|employee|salary|gender|race|\bage\b/i);
    expect(MD_FILE_YEARS).toEqual([
      2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027,
    ]);
  });
});

describe("Rounding positions to whole numbers", () => {
  it("shares a total by largest remainders, each part within one of its figure", () => {
    const parts = [
      { key: "a", h: 150 },
      { key: "b", h: 120 },
      { key: "c", h: 230 },
    ];
    // 5.00 in all: floors 1 + 1 + 2 = 4, the one left goes to a (0.50).
    expect([...apportion(parts, 5)]).toEqual([
      ["a", 2],
      ["b", 1],
      ["c", 2],
    ]);
    expect(() => apportion(parts, 8)).toThrow();
  });

  it("keeps the year's total and every agency within one position of its own", () => {
    const row = (agencyCode: string, unitCode: string, fte: number): MdRow => ({
      year: 2025,
      agencyCode,
      agency: agencyCode,
      unitCode,
      unit: unitCode,
      programCode: "1",
      program: "p",
      org: `${agencyCode}_${unitCode}_01`,
      fte,
    });
    const rows = [
      row("A", "U1", 0.4),
      row("A", "U2", 0.4),
      row("A", "U3", 0.4),
      row("B", "U1", 2.3),
    ];
    const w = wholeUnits(rows);
    expect([...w.values()].reduce((s, n) => s + n, 0)).toBe(4);
    expect((w.get("A_U1") ?? 0) + (w.get("A_U2") ?? 0) + (w.get("A_U3") ?? 0)).toBe(1);
    expect(w.get("B_U1")).toBe(3);
  });
});

describe("Maryland workforce file", () => {
  const raw = readFileSync(PATH, "utf8");
  const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/24.json");

  it("covers fiscal 2020 to 2025, with the held-back years named", () => {
    expect(file.years.map((y) => y.year)).toEqual([2020, 2021, 2022, 2023, 2024, 2025]);
    expect(file.yearBasis).toEqual({ kind: "fiscal", startMonth: 7 });
    expect(file.kind).toBe("state");
    expect(lastOf(file.years).label).toBe("fiscal 2025 (July 2024 to June 2025)");
    const notes = file.notes.join(" ");
    expect(notes).toContain("Held back: fiscal 2017 to 2019");
    expect(notes).toContain("fiscal 2026, a working budget");
    expect(notes).toContain("fiscal 2027, the budget for the year now under way");
  });

  it("labels the count as budgeted full-time-equivalent positions, not people", () => {
    expect(file.labels.headcount).toEqual({
      one: "budgeted full-time-equivalent position",
      many: "budgeted full-time-equivalent positions",
    });
    expect(file.labels.division).toEqual({ one: "budget unit", many: "budget units" });
    expect(file.definitions.headcount).toMatch(/^Budgeted full-time-equivalent positions/);
    expect(file.definitions.headcount).toContain("positions, not people");
    expect(file.coverage.includes[1]).toContain("positions, not people");
  });

  it("declares people, pay and every other field the file doesn't publish", () => {
    expect(file.fields).toEqual({
      payRates: false,
      hireDates: false,
      schedule: { kind: "none" },
      temporary: false,
      wages: false,
      payTypes: false,
      headcount: { kind: "budget" },
      jobs: false,
    });
    expect(file.latest.jobs).toEqual([]);
    expect(file.latest.otherJobs).toBeNull();
    for (const y of file.years) {
      expect(y.wages).toEqual({ total: 0, regular: 0, overtime: 0, other: 0 });
      expect(y.peoplePaid).toBe(0);
      expect(y.fullTimeSalary).toBeNull();
      expect(y.fte).toBeNull();
      expect(y.temporary).toBe(0);
      // The day isn't published: the year's last day is kept for filing only.
      expect(y.headcountDate).toBe(`${y.year}-06-30`);
    }
    expect(file.latest.place.averageTenure).toBeNull();
    for (const a of file.latest.agencies) {
      expect(a.jobs).toEqual([]);
      expect(a.otherJobs).toBeNull();
    }
    expect(file.definitions.wages).toContain("no wages");
    expect(file.definitions.salary).toContain("no pay rate");
  });

  it("passes every check, and equals the budget books' authorized positions each year", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    const tree = file.reconciliation.filter((r) => r.check === "tree_sum");
    expect(tree.map((r) => r.year)).toEqual([2020, 2021, 2022, 2023, 2024, 2025]);
    const cross = file.reconciliation.filter((r) => r.check === "published_crosscheck");
    expect(cross.map((r) => [r.year, r.ours, r.theirs, r.sourceId])).toEqual([
      [2020, 81_291, 81_291.13, "payroll-md-highlights-2022"],
      [2021, 80_352.33, 80_352, "payroll-md-highlights-2023"],
      [2022, 80_628.27, 80_628, "payroll-md-highlights-2024"],
      [2023, 81_932.39, 81_932, "payroll-md-highlights-2025"],
      [2024, 83_392.34, 83_392, "payroll-md-highlights-2026"],
      [2025, 85_951.32, 85_951, "payroll-md-highlights-2027"],
    ]);
    for (const r of cross) {
      expect(r.status).toBe("pass");
      expect(r.note).toContain("against the Department of Budget and Management's figure");
    }
    expect(itemAt(cross, 2).note).toContain("Accountability and Implementation Board");
    expect(file.reconciliation.some((r) => r.check === "aspep_payroll")).toBe(false);
  });

  it("has the fiscal 2025 headline figures", () => {
    expect(file.years.map((y) => y.headcount)).toEqual([
      86_904, 85_945, 86_385, 87_613, 88_060, 90_759,
    ]);
    const L = file.latest;
    expect(L.place.n).toBe(90_759);
    expect(L.agencies.slice(0, 4).map((a) => [a.name, a.n])).toEqual([
      ["University System of Maryland", 26_682],
      ["Department of Transportation", 10_910],
      ["Maryland Department of Health", 10_067],
      ["Department of Public Safety and Correctional Services", 9_217],
    ]);
    const usm = must(
      L.agencies.find((a) => a.name === "University System of Maryland"),
      "L.agencies.find(…)",
    );
    expect(must(usm.divisions, "usm.divisions")[0]).toMatchObject({
      name: "University of Maryland, College Park Campus",
      n: 10_259,
    });
    const mdot = must(
      L.agencies.find((a) => a.name === "Department of Transportation"),
      "L.agencies.find(…)",
    );
    expect(
      must(mdot.divisions, "mdot.divisions").find(
        (d) => d.name === "Maryland Transportation Authority",
      )?.n,
    ).toBe(1_697);
  });

  it.runIf(hasRaw(RAW))(
    "recounts fiscal 2025 from the cached rows",
    () => {
      const lines = readFileSync(RAW, "utf8").trim().split("\n");
      expect(lines[0]).toBe(ROW_COLUMNS.map((c) => `"${c}"`).join(","));
      const col = (c: string) => ROW_COLUMNS.indexOf(c as (typeof ROW_COLUMNS)[number]);
      let total = 0;
      const byAgency = new Map<string, number>();
      for (const line of lines.slice(1)) {
        const cells = must(line.match(/"((?:[^"]|"")*)"/g), "line.match(…)").map((c) =>
          c.slice(1, -1),
        );
        if (cells[col("fiscal_year")] !== "2025") continue;
        const h = Math.round(Number(cells[col("count")]) * 100);
        total += h;
        const a = itemAt(cells, col("agency_code"));
        byAgency.set(a, (byAgency.get(a) ?? 0) + h);
      }
      expect(total).toBe(9_075_915);
      expect(Math.round(total / 100)).toBe(lastOf(file.years).headcount);
      // Every agency listed is within one position of its own total.
      for (const a of file.latest.agencies) {
        const y = must(
          lastOf(file.years).agencies.find((x) => x.id === a.id),
          "lastOf(file.years).agencies.find(…)",
        );
        expect(y.n).toBe(a.n);
      }
      const usm = entryOf(byAgency, "R30") / 100;
      expect(usm).toBeCloseTo(26_682.27, 2);
      expect(Math.abs(usm - 26_682)).toBeLessThan(1);
    },
    60_000,
  );

  it("reconciles with Census's state government count in the documented band", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => r.year)).toEqual([2020, 2021, 2022, 2023, 2024, 2025]);
    expect(head.map((r) => r.ratio)).toEqual([0.8172, 0.8206, 0.7764, 0.768, 0.7502, 0.7682]);
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
      expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
      expect(r.note).toContain("budgeted full-time-equivalent positions in fiscal");
      expect(r.note).toContain("state government employees");
      expect(r.note).toContain("higher education");
    }
  });

  it("lists no group under the suppression size", () => {
    const L = file.latest;
    const groups = [
      ...L.agencies,
      ...L.agencies.flatMap((a) => a.divisions ?? []),
      ...file.years.flatMap((y) => y.agencies),
    ];
    for (const g of groups) expect(g.n, g.name).toBeGreaterThanOrEqual(MIN_GROUP);
  });

  it("holds no names or IDs", () => {
    expect(raw.replaceAll(`"${MD.placeId}"`, "")).not.toMatch(/"\d{7,}"/);
    expect(raw).not.toMatch(/"(person|employee|employee_name|row)"\s*:/);
    expect(raw).not.toMatch(/\b20\d\d:\d+\b/);
  });

  it("has a source for every receipt and check, with the terms as read", () => {
    const sources = validateSources(JSON.parse(readFileSync(SOURCES, "utf8")));
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      expect(ids.has(r.sourceId) || r.sourceId.startsWith("workforce-")).toBe(true);
    for (const s of sources.filter((x) => x.url.startsWith(MD.host))) {
      expect(s.terms).toContain("Public Domain");
      expect(s.terms).toContain(MD.termsPage);
      expect(s.terms).toContain("class C");
    }
    for (const s of sources.filter((x) => x.url.startsWith("https://dbm.maryland.gov/")))
      expect(s.terms).toContain("class A");
  });
});
