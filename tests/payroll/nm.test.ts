// New Mexico's payroll file (data/payroll/35.json): it validates, every reconciliation check holds,
// the latest year's headline figures equal counts done by hand from the cached export, it
// reconciles with Census's survey in the documented bands, it declares what the State's file
// doesn't publish, and it holds aggregates only. The cached exports hold no name column.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { csvFileRecords } from "../../pipeline/checkbooks/lib/csv-stream.ts";
import { NM_COLUMNS, NM_HELD_BACK, NM_SALARY_BAND } from "../../pipeline/payroll/nm/config.ts";
import { nameKind, withoutNames } from "../../pipeline/payroll/nm/fetch.ts";
import { nmAmount, nmDate, toCents } from "../../pipeline/payroll/nm/read.ts";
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
const raw = readFileSync(join(ROOT, "data", "payroll", "35.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/35.json");
const YEARS = [2022, 2023, 2024, 2025, 2026];
const RAW = join(ROOT, "data", "raw", "payroll", "nm");
const CSV_2026 = join(RAW, "employees-fy2026.csv");

async function* from(...chunks: string[]): AsyncGenerator<string> {
  for (const c of chunks) yield c;
}
async function collect(gen: AsyncGenerator<string>): Promise<string> {
  let s = "";
  for await (const x of gen) s += x;
  return s;
}

describe("New Mexico payroll", () => {
  it("covers fiscal 2022 to 2026 on the shared bins, holding back the rest with a note", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect(file.yearBasis).toEqual({ kind: "fiscal", startMonth: 7 });
    expect(file.kind).toBe("state");
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    expect(file.latest.year).toBe(2026);
    for (const y of file.years) expect(y.headcountDate).toBe(`${y.year}-06-30`);
    for (const fy of [2011, 2014, 2020, 2021, 2027]) expect(NM_HELD_BACK[fy]).toBeDefined();
    expect(file.notes[0]).toContain("Fiscal 2011 to 2021 are on the Sunshine Portal but not here");
    expect(file.notes[0]).toContain("Legislature's staff");
    expect(file.notes[1]).toContain("Fiscal 2027");
  });

  it("declares what the file doesn't publish: wages, full-time salaries, service dates, a schedule, appointments", () => {
    expect(file.fields).toEqual({
      payRates: false,
      ratesWithoutSchedule: true,
      hireDates: false,
      schedule: { kind: "none" },
      temporary: false,
      wages: false,
      payTypes: false,
      headcount: { kind: "date" },
    });
    const L = file.latest;
    for (const g of [L.place, ...L.agencies, ...L.jobs]) {
      expect(g.salary, g.name).toBeNull();
      expect(g.averageTenure, g.name).toBeNull();
      expect(g.wages, g.name).toBe(0);
      expect(g.temporary, g.name).toBe(0);
    }
    for (const y of file.years) {
      expect(y.wages).toEqual({ total: 0, regular: 0, overtime: 0, other: 0 });
      expect(y.peoplePaid).toBe(0);
      expect(y.fullTimeSalary).toBeNull();
    }
    expect(file.definitions.wages).toContain("publishes no wages paid");
    expect(file.definitions.tenure).toContain("Position Hire Date");
  });

  it("passes every check: agencies add up, and counts and salaries equal the portal's own summary", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    const tree = file.reconciliation.filter((r) => r.check === "tree_sum").map((r) => r.year);
    expect(tree).toEqual(YEARS);
    const cross = file.reconciliation.filter((r) => r.check === "published_crosscheck");
    expect(cross.map((r) => r.year)).toEqual(YEARS.flatMap((y) => [y, y]));
    for (const r of cross) expect(r.ours).toBe(r.theirs);
    // No wages in the file, so no wage split or wage total to check.
    expect(file.reconciliation.some((r) => r.check === "wage_split")).toBe(false);
    expect(file.reconciliation.some((r) => r.check === "source_total")).toBe(false);
  });

  it("has the fiscal 2026 headline figures", () => {
    const y = lastOf(file.years);
    expect(y.headcount).toBe(24_578);
    expect(firstOf(file.latest.agencies).name).toBe("Department of Health");
    expect(firstOf(file.latest.agencies).n).toBe(2_765);
    const salaries = must(
      file.reconciliation.find(
        (r) => r.check === "published_crosscheck" && r.year === 2026 && r.ours > 1e9,
      ),
      "file.reconciliation.find(…)",
    );
    expect(salaries.ours).toBe(1_910_974_864);
  });

  it.runIf(hasRaw(CSV_2026))(
    "recounts fiscal 2026 from the cached export, which has no name column",
    async () => {
      let header: string[] | null = null;
      let filled = 0;
      let vacant = 0;
      let health = 0;
      let salary = 0n;
      const titles = new Set<string>();
      for await (const r of csvFileRecords(CSV_2026)) {
        header ??= Object.keys(r);
        if (r.Status === "Vacant") {
          vacant++;
          continue;
        }
        filled++;
        salary += nmAmount(must(r["Annual Salary"], "r['Annual Salary']"), `row ${r.Row}`);
        titles.add(must(r.Position, "r.Position").replace(/\s+/g, " ").trim());
        if (r.Organization === "Department of Health") health++;
      }
      expect(header).toEqual([...NM_COLUMNS]);
      expect(must(header, "header").some((h) => /name/i.test(h) && h !== "Name Kind")).toBe(false);
      const y = lastOf(file.years);
      expect(filled).toBe(y.headcount);
      expect(vacant).toBe(5_773);
      expect(health).toBe(
        must(
          file.latest.agencies.find((a) => a.name === "Department of Health"),
          "file.latest.agencies.find(…)",
        ).n,
      );
      expect(Math.round(toCents(salary) / 100)).toBe(1_910_974_864);
      const listed = file.latest.jobs.length + (file.latest.otherJobs?.groups ?? 0);
      expect(listed).toBe(titles.size);
    },
    60_000,
  );

  it("reconciles with Census's survey in the documented bands, every year both have", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => r.year)).toEqual(YEARS.slice(0, -1));
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
      expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
      expect(r.note).toContain("universities");
    }
    // The file has no wages: its annual salaries stand in against Census's March payroll.
    const pay = file.reconciliation.filter((r) => r.check === "aspep_payroll");
    expect(pay.map((r) => r.year)).toEqual(YEARS.slice(0, -1));
    for (const r of pay) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(NM_SALARY_BAND.min);
      expect(r.ratio).toBeLessThanOrEqual(NM_SALARY_BAND.max);
      expect(r.note).toContain("annual salaries");
    }
  });

  it("lists no group under the suppression size, and says so", () => {
    const L = file.latest;
    const groups = [
      ...L.agencies,
      ...L.jobs,
      ...L.agencies.flatMap((a) => a.jobs),
      ...file.years.flatMap((y) => y.agencies),
    ];
    expect(groups.length).toBeGreaterThan(1000);
    for (const g of groups) expect(g.n, g.name).toBeGreaterThanOrEqual(MIN_GROUP);
    // The file has no level between agency and job title.
    expect(L.agencies.every((a) => a.divisions === null)).toBe(true);
    expect(must(L.otherJobs, "L.otherJobs").groups).toBeGreaterThan(0);
    expect(must(L.otherAgencies, "L.otherAgencies").groups).toBeGreaterThan(0);
    expect(file.suppression.note).toContain("fewer than 3 people");
    expect(file.coverage.excludes.join(" ")).toContain("universities");
  });

  it("holds no employee names or IDs", () => {
    // The person keys are row numbers made in memory ("r123"): none is in the file.
    expect(raw).not.toMatch(/"r\d+"/);
    expect(raw).not.toMatch(/"\d{7,}"/);
    expect(raw).not.toMatch(/Classified Employee"|VACANT \*\*\*/);
    const keys = new Set<string>();
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      return v;
    });
    for (const k of ["person", "employee", "employeeName", "name_kind", "lastName", "firstName"])
      expect(keys.has(k)).toBe(false);
  });

  it("drops the name column as a file streams in, keeping only the kind of name", async () => {
    const out = await collect(
      withoutNames(
        from(
          "Name,Position,Organization,Position Hire Date,Status,Mid Point Salary,Annual Salary\r\n",
          "Classified Employee,Patrolman,Department of Public Safety,01/02/2024,Filled,60000,65000\r\n",
          '"DOE, JANE",Director,Office of the Governor,07/01/2023,Filled,150000,160000\r\n',
          "*** VACANT ***,Attorney,Public Defender,,Vacant,90000,0\r\n",
        ),
      ),
    );
    expect(out).toBe(
      [
        "Row,Name Kind,Position,Organization,Position Hire Date,Status,Mid Point Salary,Annual Salary",
        "1,classified,Patrolman,Department of Public Safety,01/02/2024,Filled,60000,65000",
        "2,named,Director,Office of the Governor,07/01/2023,Filled,150000,160000",
        "3,vacant,Attorney,Public Defender,,Vacant,90000,0",
        "",
      ].join("\n"),
    );
    expect(out).not.toMatch(/DOE|JANE/i);
    expect(nameKind("  classified  employee ")).toBe("classified");
    await expect(collect(withoutNames(from("Position,Annual Salary\n")))).rejects.toThrow(
      /No Name column/,
    );
    await expect(collect(withoutNames(from("Name,Position,Last Name\nA,B,C\n")))).rejects.toThrow(
      /A second name column/,
    );
  });

  it("reads both date styles and amounts exactly", () => {
    expect(nmDate("08/31/2024", "t")).toBe("2024-08-31");
    expect(nmDate("Jun 16, 2007", "t")).toBe("2007-06-16");
    expect(() => nmDate("2024-08-31", "t")).toThrow();
    expect(toCents(nmAmount("97507.31952", "t") + nmAmount("0.005", "t"))).toBe(9_750_732);
    expect(toCents(nmAmount("95000", "t"))).toBe(9_500_000);
  });

  it("has a source for every receipt and check, with the State's terms", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "35.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      expect(ids.has(r.sourceId) || r.sourceId.startsWith("workforce-")).toBe(true);
    for (const s of sources) {
      expect(s.terms).toContain("Sunshine Portal Transparency Act");
      expect(s.url).toMatch(/^https:\/\/ssp\.nm\.gov\//);
    }
  });
});
