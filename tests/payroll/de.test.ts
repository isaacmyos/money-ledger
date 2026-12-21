// Delaware's Workforce file (data/payroll/10.json): the Office of Management and Budget's authorized
// full-time-equivalent positions by department and appropriation unit, fiscal 2016 to 2026, as
// enacted, without the school districts' and charter schools' positions; labeled as budgeted
// positions, as Maryland's is, with people, pay, job titles, rates, tenure, schedule and appointment
// type declared absent. It validates, every check holds, the latest year's figures equal sums done
// by hand from the cached rows, it reconciles with the budget acts and with Census in the
// documented band, and it holds aggregates only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DE,
  DE_FILE_YEARS,
  ROW_COLUMNS,
  SCHOOLS,
  rowsQuery,
  totalsQuery,
} from "../../pipeline/payroll/de/config.ts";
import { wholeUnits, type DeRow } from "../../pipeline/payroll/de/read.ts";
import { apportion } from "../../pipeline/payroll/lib/positions.ts";
import { MIN_GROUP, validatePayrollFile, type PayrollFile } from "../../schema/payroll.ts";
import { validateSources } from "../../schema/validate.ts";
import { hasRaw } from "../support/raw.ts";
import { entryOf, firstOf, itemAt, lastOf, must } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const PATH = join(ROOT, "data", "payroll", "10.json");
const SOURCES = join(ROOT, "data", "sources", "payroll", "10.json");
const RAW = join(ROOT, "data", "raw", "payroll", "de", "positions.csv");
const YEARS = [2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026];

describe("Delaware's queries ask only for the position counts", () => {
  it("selects the position rows' eight columns and nothing personal", () => {
    expect(rowsQuery).toBe(
      `SELECT ${ROW_COLUMNS.join(", ")} WHERE budgettype = 'POS' ORDER BY fiscalyear, deptid, fund LIMIT 50000`,
    );
    for (const q of [rowsQuery, totalsQuery])
      expect(q).not.toMatch(/\bname\b|employee|salary|gender|race|\bage\b/i);
    expect(DE_FILE_YEARS).toEqual(YEARS);
  });
});

describe("Rounding positions to whole numbers", () => {
  it("shares a total by largest remainders, each part within one of its figure", () => {
    const parts = [
      { key: "a", h: 150 },
      { key: "b", h: 120 },
      { key: "c", h: 230 },
    ];
    expect([...apportion(parts, 5)]).toEqual([
      ["a", 2],
      ["b", 1],
      ["c", 2],
    ]);
    expect(() => apportion(parts, 8)).toThrow();
  });

  it("keeps the year's total and every department within one position of its own", () => {
    const row = (deptid: string, fund: DeRow["fund"], fte: number): DeRow => ({
      year: 2026,
      deptid,
      department: deptid.slice(0, 2),
      apu: deptid.slice(0, 4),
      ipu: deptid,
      fund,
      fte,
    });
    const rows = [
      row("350101", "GF", 0.4),
      row("350201", "GF", 0.4),
      row("350301", "NSF", 0.4),
      row("380101", "GF", 2.3),
    ];
    const w = wholeUnits(rows);
    expect([...w.values()].reduce((s, n) => s + n, 0)).toBe(4);
    expect((w.get("3501") ?? 0) + (w.get("3502") ?? 0) + (w.get("3503") ?? 0)).toBe(1);
    expect(w.get("3801")).toBe(3);
  });
});

describe("Delaware workforce file", () => {
  const raw = readFileSync(PATH, "utf8");
  const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/10.json");

  it("covers fiscal 2016 to 2026, the State government only", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect(file.yearBasis).toEqual({ kind: "fiscal", startMonth: 7 });
    expect(file.kind).toBe("state");
    expect(lastOf(file.years).label).toBe("fiscal 2026 (July 2025 to June 2026)");
    const notes = file.notes.join(" ");
    expect(notes).toContain("District and Charter Operations");
    expect(notes).toContain("Census counts no elementary or secondary school staff");
    expect(file.coverage.excludes[0]).toContain("school districts and charter schools");
    expect(
      must(
        file.latest.agencies.find((a) => a.name === "Education"),
        "file.latest.agencies.find(…)",
      ).n,
    ).toBeLessThan(400);
  });

  it("labels the count exactly as Maryland's: budgeted full-time-equivalent positions", () => {
    const md = validatePayrollFile(
      JSON.parse(readFileSync(join(ROOT, "data", "payroll", "24.json"), "utf8")),
      "data/payroll/24.json",
    );
    expect(file.labels.headcount).toEqual(md.labels.headcount);
    expect(file.fields.headcount).toEqual(md.fields.headcount);
    expect(file.labels.headcount).toEqual({
      one: "budgeted full-time-equivalent position",
      many: "budgeted full-time-equivalent positions",
    });
    expect(file.labels.division).toEqual({
      one: "appropriation unit",
      many: "appropriation units",
    });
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

  it("passes every check, and equals Section 1 of each budget act", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    const tree = file.reconciliation.filter((r) => r.check === "tree_sum");
    expect(tree.map((r) => r.year)).toEqual(YEARS);
    const cross = file.reconciliation.filter((r) => r.check === "published_crosscheck");
    expect(cross.map((r) => [r.year, r.ours, r.theirs, r.sourceId])).toEqual([
      [2022, 33_650, 33_650, "payroll-de-act-2022"],
      [2023, 34_169.97, 34_170, "payroll-de-act-2023"],
      [2024, 34_805.97, 34_804, "payroll-de-act-2024"],
      [2025, 35_282, 35_282, "payroll-de-act-2025"],
      [2026, 35_474.9, 35_474.9, "payroll-de-act-2026"],
    ]);
    for (const r of cross) {
      expect(r.status).toBe("pass");
      expect(r.note).toContain("Section 1 of the Fiscal Year");
    }
    expect(itemAt(cross, 2).note).toContain("Safety and Homeland Security");
    expect(file.reconciliation.some((r) => r.check === "aspep_payroll")).toBe(false);
  });

  it("has the fiscal 2026 headline figures", () => {
    expect(file.years.map((y) => y.headcount)).toEqual([
      17_768, 17_742, 17_627, 17_754, 17_922, 18_001, 18_114, 18_374, 18_639, 18_790, 18_789,
    ]);
    const L = file.latest;
    expect(L.place.n).toBe(18_789);
    expect(L.agencies.slice(0, 3).map((a) => [a.name, a.n])).toEqual([
      ["Health and Social Services", 3_840],
      ["Correction", 2_641],
      ["Transportation", 1_882],
    ]);
    const prisons = firstOf(
      must(
        must(
          L.agencies.find((a) => a.name === "Correction"),
          "L.agencies.find(…)",
        ).divisions,
        "Correction",
      ),
    );
    expect(prisons).toMatchObject({ name: "Prisons", n: 1_904 });
    expect(
      must(
        L.agencies.find((a) => a.name === "Higher Education"),
        "L.agencies.find(…)",
      ).n,
    ).toBe(1_153);
  });

  it.runIf(hasRaw(RAW))(
    "recounts fiscal 2026 from the cached rows",
    () => {
      const lines = readFileSync(RAW, "utf8").trim().split("\n");
      expect(lines[0]).toBe(ROW_COLUMNS.map((c) => `"${c}"`).join(","));
      const col = (c: string) => ROW_COLUMNS.indexOf(c as (typeof ROW_COLUMNS)[number]);
      let total = 0;
      let schools = 0;
      const byDept = new Map<string, number>();
      for (const line of lines.slice(1)) {
        const cells = must(line.match(/"((?:[^"]|"")*)"/g), "line.match(…)").map((c) =>
          c.slice(1, -1),
        );
        if (cells[col("fiscalyear")] !== "2026") continue;
        const h = Math.round(Number(cells[col("amount")]) * 100);
        const id = itemAt(cells, col("deptid"));
        if (id.startsWith(SCHOOLS.prefix)) {
          schools += h;
          continue;
        }
        total += h;
        byDept.set(id.slice(0, 2), (byDept.get(id.slice(0, 2)) ?? 0) + h);
      }
      expect(total).toBe(1_878_880);
      expect(schools).toBe(1_668_610);
      expect(Math.round(total / 100)).toBe(lastOf(file.years).headcount);
      expect(entryOf(byDept, "35") / 100).toBeCloseTo(3_840.4, 2);
      for (const a of file.latest.agencies) {
        const y = must(
          lastOf(file.years).agencies.find((x) => x.id === a.id),
          "lastOf(file.years).agencies.find(…)",
        );
        expect(y.n).toBe(a.n);
      }
    },
    60_000,
  );

  it("reconciles with Census's state government count in the documented band", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => r.year)).toEqual(YEARS.slice(0, -1));
    expect(head.map((r) => r.ratio)).toEqual([
      0.5795, 0.5353, 0.54, 0.5496, 0.5558, 0.5995, 0.5983, 0.5946, 0.58, 0.5799,
    ]);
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
    expect(raw.replaceAll(`"${DE.placeId}"`, "")).not.toMatch(/"\d{6,}"/);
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
    for (const s of sources.filter((x) => x.url.startsWith(DE.host))) {
      expect(s.terms).toContain(DE.termsPage);
      expect(s.terms).toContain("class A");
      expect(s.terms).toContain("December 15, 2026");
    }
    for (const s of sources.filter((x) => x.url.startsWith("https://legis.delaware.gov/")))
      expect(s.terms).toContain("class A");
  });
});
