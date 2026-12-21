// Phoenix's payroll file (data/payroll/0455000.json): it validates, every reconciliation check
// holds, the latest year's headline figures equal sums done by hand from the cached CSV, it
// reconciles with Census's survey in the documented bands, it declares what the City's file
// doesn't publish, and it holds aggregates only. The cached CSVs hold no name column.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { csvFileRecords } from "../../pipeline/checkbooks/lib/csv-stream.ts";
import {
  PHX_COLUMNS,
  PHX_WAGE_BAND,
  PHX_WAGE_BAND_2016,
} from "../../pipeline/payroll/az-phoenix/config.ts";
import { withoutNames } from "../../pipeline/payroll/az-phoenix/fetch.ts";
import { phxCents } from "../../pipeline/payroll/az-phoenix/read.ts";
import {
  MIN_GROUP,
  SALARY_BINS,
  TENURE_BINS,
  validatePayrollFile,
  type PayrollFile,
} from "../../schema/payroll.ts";
import { validateSources } from "../../schema/validate.ts";
import { hasRaw } from "../support/raw.ts";
import { lastOf, must } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const raw = readFileSync(join(ROOT, "data", "payroll", "0455000.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/0455000.json");
const YEARS = [2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025];
const RAW = join(ROOT, "data", "raw", "payroll", "phoenix");
const CSV_2025 = join(RAW, "compensation-2025.csv");

async function* from(...chunks: string[]): AsyncGenerator<string> {
  for (const c of chunks) yield c;
}
async function collect(gen: AsyncGenerator<string>): Promise<string> {
  let s = "";
  for await (const x of gen) s += x;
  return s;
}

describe("Phoenix payroll", () => {
  it("covers calendar 2016 to 2025 on the shared bins, counting the whole year", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect(file.yearBasis).toEqual({ kind: "calendar" });
    expect(file.kind).toBe("city");
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    expect(file.latest.year).toBe(2025);
    for (const y of file.years) expect(y.headcountDate).toBe(`${y.year}-12-31`);
  });

  it("declares what the file doesn't publish: rates, hire dates, a pay split, a schedule, appointments", () => {
    expect(file.fields).toEqual({
      payRates: false,
      hireDates: false,
      schedule: { kind: "none" },
      temporary: false,
      wages: true,
      payTypes: false,
      headcount: { kind: "year" },
    });
    const L = file.latest;
    for (const g of [L.place, ...L.agencies, ...L.jobs]) {
      expect(g.salary, g.name).toBeNull();
      expect(g.averageTenure, g.name).toBeNull();
      expect(g.overtime, g.name).toBe(0);
      expect(g.temporary, g.name).toBe(0);
    }
    for (const y of file.years) {
      expect(y.fullTimeSalary).toBeNull();
      expect(y.wages.overtime).toBe(0);
      expect(y.wages.other).toBe(0);
      expect(y.peoplePaid).toBe(y.headcount);
    }
  });

  it("passes every check: wage split, the file's own column, agencies add up", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    for (const check of ["wage_split", "source_total", "tree_sum"] as const) {
      const years = file.reconciliation.filter((r) => r.check === check).map((r) => r.year);
      expect(years, check).toEqual(YEARS);
    }
  });

  it("has the 2025 headline figures", () => {
    const y = lastOf(file.years);
    expect(y.headcount).toBe(16_478);
    expect(y.wages).toEqual({
      total: 1_388_743_089,
      regular: 1_388_743_089,
      overtime: 0,
      other: 0,
    });
    expect(y.medianWagesPaid).toBe(79_856);
    expect(y.paid100k).toBe(5_556);
    expect(y.paid150k).toBe(1_702);
    const police = must(
      file.latest.agencies.find((a) => a.name === "Police Department"),
      "file.latest.agencies.find(…)",
    );
    expect(police.n).toBe(4_296);
  });

  it.runIf(hasRaw(CSV_2025))(
    "recounts 2025 from the cached CSV, which has no name column",
    async () => {
      let cents = 0;
      const paid: number[] = [];
      let header: string[] | null = null;
      for await (const r of csvFileRecords(CSV_2025)) {
        header ??= Object.keys(r);
        const c = phxCents(must(r.Compensation, "r.Compensation"), `row ${r.Row}`);
        cents += c;
        if (c > 0) paid.push(c);
      }
      expect(header).toEqual([...PHX_COLUMNS]);
      expect(must(header, "header").some((h) => /name/i.test(h))).toBe(false);
      const y = lastOf(file.years);
      expect(Math.round(cents / 100)).toBe(y.wages.total);
      expect(paid.length).toBe(y.headcount);
      expect(paid.filter((c) => c >= 15_000_000).length).toBe(y.paid150k);
    },
    60_000,
  );

  it("drops the name column as a file streams in, keeping a row number and a same-name key", async () => {
    const out = await collect(
      withoutNames(
        from(
          "﻿Name,Benefits Category,Department,Job Title,Compensation\r\n",
          'DOE, JANE,004,Police Department,Police Officer,"1,000.00"\r\n'.replace(
            "DOE, JANE",
            '"DOE, JANE"',
          ),
          '"SMITH, J",999,Library Department,Library Page,10.00\r\n',
          '"doe,  jane",005,Fire Department,Firefighter 56hr,"2,000.00"\r\n',
          ",999,Library Department,Library Page,5.00\r\n",
        ),
      ),
    );
    expect(out).toBe(
      [
        "Row,Person,Benefits Category,Department,Job Title,Compensation",
        '1,1,004,Police Department,Police Officer,"1,000.00"',
        "2,2,999,Library Department,Library Page,10.00",
        '3,1,005,Fire Department,Firefighter 56hr,"2,000.00"',
        "4,4,999,Library Department,Library Page,5.00",
        "",
      ].join("\n"),
    );
    expect(out).not.toMatch(/DOE|SMITH/i);
    await expect(collect(withoutNames(from("Department,Compensation\n")))).rejects.toThrow(
      /No Name column/,
    );
    await expect(
      collect(withoutNames(from("Name,Supervisor Name,Compensation\n"))),
    ).rejects.toThrow(/second name column/);
  });

  it("reads the files' amounts as written", () => {
    expect(phxCents("110,190.59", "x")).toBe(11_019_059);
    expect(phxCents("-1,244.40", "x")).toBe(-124_440);
    expect(phxCents(" (3,469.86)", "x")).toBe(-346_986);
    expect(phxCents(" -   ", "x")).toBe(0);
    expect(() => phxCents("", "x")).toThrow(/not an amount/);
  });

  it("counts the parks department's three payroll departments as one agency", () => {
    const L = file.latest;
    const parks = must(
      L.agencies.find((a) => a.name === "Parks and Recreation"),
      "L.agencies.find(…)",
    );
    expect(
      must(parks.divisions, "parks.divisions")
        .map((d) => d.name)
        .sort(),
    ).toEqual([
      "Parks & Rec. Part-time EEs",
      "Parks & Recreation: Aquatics",
      "Parks and Recreation Dept.",
    ]);
    expect(must(parks.divisions, "parks.divisions").reduce((s, d) => s + d.n, 0)).toBe(parks.n);
    for (const a of L.agencies.filter((x) => x !== parks)) expect(a.divisions, a.name).toBeNull();
    // The City Court is counted as the Municipal Court, so it appears once a year.
    for (const y of file.years) {
      expect(y.agencies.some((a) => a.name === "City Court")).toBe(false);
      expect(y.agencies.filter((a) => a.name === "Municipal Court").length).toBe(1);
    }
  });

  it("reconciles with Census's city government in the documented bands, every year", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => r.year)).toEqual(YEARS);
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
      expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
      expect(r.note).toContain("city government employees");
    }
    const wages = file.reconciliation.filter((r) => r.check === "aspep_payroll");
    expect(wages.map((r) => r.year)).toEqual(YEARS);
    for (const r of wages) {
      const band = r.year === 2016 ? PHX_WAGE_BAND_2016 : PHX_WAGE_BAND;
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(band.min);
      expect(r.ratio).toBeLessThanOrEqual(band.max);
      expect(r.note).toContain("imputed");
    }
    expect(file.notes.join(" ")).toContain("imputed all of the City's full-time employees");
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
    expect(groups.length).toBeGreaterThan(500);
    for (const g of groups) expect(g.n, g.name).toBeGreaterThanOrEqual(MIN_GROUP);
    expect(must(L.otherJobs, "L.otherJobs").groups).toBeGreaterThan(0);
    // The Employee Relations Board has one employee: folded, never named.
    expect(L.agencies.some((a) => a.name.includes("Employee Relations"))).toBe(false);
    expect(must(L.otherAgencies, "L.otherAgencies").n).toBe(1);
    expect(file.suppression.note).toContain("fewer than 3 people");
    expect(file.gaps.map((g) => g.topic)).toEqual(
      expect.arrayContaining(["age", "benefits", "hours", "demographics"]),
    );
  });

  it("holds no employee names or IDs", () => {
    expect(raw.replace('"placeId": "0455000"', "")).not.toMatch(/"\d{7,}"/);
    expect(raw).not.toMatch(/"(person|sameNameAs|employee|row|Name)"\s*:/);
    const keys = new Set<string>();
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      return v;
    });
    for (const k of ["person", "employee", "employeeName", "Name", "row", "sameNameAs"])
      expect(keys.has(k)).toBe(false);
  });

  it("has a source for every receipt and check, and the accepted terms are recorded", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "0455000.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      expect(ids.has(r.sourceId) || r.sourceId.startsWith("workforce-")).toBe(true);
    expect(sources.map((s) => s.coversYear)).toEqual(YEARS);
    for (const s of sources) {
      expect(s.url).toMatch(
        /^https:\/\/www\.phoenixopendata\.com\/dataset\/employee-compensation\/resource\/[0-9a-f-]{36}\/download$/,
      );
      expect(s.terms).toContain("hold the City harmless");
      expect(s.terms).toContain("accepted these terms on December 15, 2026");
    }
  });
});
