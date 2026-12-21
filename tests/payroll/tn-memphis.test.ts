// Memphis's payroll file (data/payroll/4748000.json): it validates, every check holds, the headline
// figures equal a hand count of the cached answers, it reconciles with Census's city government in
// the documented band, it declares what the table doesn't publish, and it holds aggregates only.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  groupsUrl,
  MEM_ASPEP_BAND,
  MEM_TERMS,
  namesUrl,
  repeatedNamesUrl,
} from "../../pipeline/payroll/tn-memphis/config.ts";
import { memPositions } from "../../pipeline/payroll/tn-memphis/read.ts";
import {
  MIN_GROUP,
  SALARY_BINS,
  TENURE_BINS,
  validatePayrollFile,
  type PayrollFile,
} from "../../schema/payroll.ts";
import { validateSources } from "../../schema/validate.ts";
import { hasRaw } from "../support/raw.ts";
import { firstOf, itemAt, must } from "../../shared/must.ts";
import { arcgisStatsAnswer, readArcgis } from "../../pipeline/lib/arcgis.ts";
import { z } from "zod";

const ROOT = join(import.meta.dirname, "..", "..");
const raw = readFileSync(join(ROOT, "data", "payroll", "4748000.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/4748000.json");
const RAW = join(ROOT, "data", "raw", "payroll", "memphis");

/** A cached group answer: its columns (no name column may be among them) and its rows. */
const groupAnswer = arcgisStatsAnswer.extend({ fields: z.array(z.object({ name: z.string() })) });

describe("Memphis payroll", () => {
  it("is one roster, filed under calendar 2025, and declares what the table doesn't publish", () => {
    expect(file.years.map((y) => y.year)).toEqual([2025]);
    expect(file.yearBasis).toEqual({ kind: "calendar" });
    expect(file.kind).toBe("city");
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    const y = firstOf(file.years);
    // The day the City loaded the table: the roster's date, printed as "last updated".
    expect(y.headcountDate).toBe("2025-09-30");
    expect(y.wages).toEqual({ total: 0, regular: 0, overtime: 0, other: 0 });
    expect(y.peoplePaid).toBe(0);
    expect(y.temporary).toBe(0);
    expect(file.fields).toEqual({
      payRates: true,
      hireDates: false,
      schedule: { kind: "published" },
      temporary: false,
      wages: false,
      payTypes: false,
      headcount: { kind: "roster", cadence: "annual", updated: "stated", asOf: "2025-01" },
    });
    expect(file.labels).toEqual({
      job: { one: "job title", many: "job titles" },
      division: { one: "division", many: "divisions" },
    });
    expect(file.latest.place.averageTenure).toBeNull();
    expect(file.latest.agencies.every((a) => (a.divisions ?? []).length === 0)).toBe(true);
    const reader = JSON.stringify([file.definitions, file.coverage, file.gaps, file.notes]);
    expect(reader).toContain("Data is as of January 2025");
    expect(reader).not.toMatch(/\$0(?![\dK.,])/);
  });

  it("passes every check", () => {
    expect(file.reconciliation.map((r) => r.check)).toEqual(["tree_sum", "aspep_headcount"]);
    expect(
      must(
        file.reconciliation.find((r) => r.check === "tree_sum"),
        "file.reconciliation.find(…)",
      ).status,
    ).toBe("pass");
    expect(file.reconciliation.every((r) => r.status !== "fail")).toBe(true);
  });

  it("has the headline figures", () => {
    const y = firstOf(file.years);
    expect(y.headcount).toBe(8_202);
    expect(y.schedule).toEqual({ fullTime: 6_846, partTime: 1_356, other: 0 });
    expect(y.fullTimeSalary).toEqual({ count: 6_846, average: 69_743, median: 72_496 });
    expect(file.latest.agencies.length).toBe(17);
    expect(y.agencies[0]).toMatchObject({ name: "Police Services", n: 2_717 });
    expect(file.latest.jobs[0]).toMatchObject({ name: "Police Officer II", n: 1_098 });
  });

  it("turns groups into employees, with salaries for regular employees only", () => {
    const ps = memPositions([
      { division: "D", title: "T", category: "Regular", salary: 50_000, rate: null, n: 2 },
      { division: "D", title: "P", category: "Part-Time", salary: null, rate: 15, n: 1 },
    ]);
    expect(ps).toHaveLength(3);
    expect(ps.map((p) => [p.schedule, p.annualRate])).toEqual([
      ["full_time", 50_000],
      ["full_time", 50_000],
      ["part_time", null],
    ]);
    expect(new Set(ps.map((p) => p.person)).size).toBe(3);
  });

  it.runIf(hasRaw(join(RAW, "groups")))(
    "equals a hand count of the cached answers",
    () => {
      const byDivision = new Map<string, number>();
      const salaries: number[] = [];
      let rows = 0;
      let partTime = 0;
      for (const name of readdirSync(join(RAW, "groups"))) {
        const answer = readArcgis(join(RAW, "groups", name), groupAnswer);
        expect(answer.fields.map((x) => x.name)).not.toContain("Person_Name");
        for (const { attributes: a } of answer.features) {
          const n = a.n as number;
          rows += n;
          byDivision.set(
            a.Division_Name as string,
            (byDivision.get(a.Division_Name as string) ?? 0) + n,
          );
          if (a.Category === "Regular")
            for (let k = 0; k < n; k++) salaries.push(a.Annual_Salary as number);
          else partTime += n;
        }
      }
      expect(rows).toBe(8_202);
      expect(rows).toBe(firstOf(file.years).headcount);
      expect(partTime).toBe(1_356);
      salaries.sort((a, b) => a - b);
      const m = salaries.length / 2;
      expect(Math.round((itemAt(salaries, m - 1) + itemAt(salaries, m)) / 2)).toBe(
        must(firstOf(file.years).fullTimeSalary, "firstOf(file.years).fullTimeSalary").median,
      );
      expect(Math.round(salaries.reduce((s, x) => s + x, 0) / salaries.length)).toBe(
        must(firstOf(file.years).fullTimeSalary, "firstOf(file.years).fullTimeSalary").average,
      );
      for (const a of file.latest.agencies) expect(byDivision.get(a.name), a.name).toBe(a.n);
      // The server's own count by division.
      const server = readArcgis(
        join(RAW, "by-division.json"),
        z.object({ features: z.array(z.object({ attributes: z.object({ n: z.number() }) })) }),
      );
      expect(server.features.reduce((s, x) => s + x.attributes.n, 0)).toBe(8_202);
      // The name queries came back as bare counts.
      for (const n of [
        "names-count.json",
        "repeated-names.json",
        "repeated-names-regular.json",
        "repeated-names-part-time.json",
        "repeated-names-same-job.json",
      ])
        expect(JSON.parse(readFileSync(join(RAW, n), "utf8"))).toEqual({
          count: expect.anything() as unknown,
        });
    },
    60_000,
  );

  it("reconciles with Census's city government in the documented band", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head).toHaveLength(1);
    const r = firstOf(head);
    expect(file.aspepBand).toMatchObject({ min: MEM_ASPEP_BAND.min, max: MEM_ASPEP_BAND.max });
    expect(r.status).toBe("explained");
    expect(r.theirs).toBe(11_308);
    expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
    expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
    expect(r.note).toContain("March 2025");
    expect(r.note).toContain("city government employees");
    expect(r.note).toContain(
      "without electric power, gas supply, water supply and transit the ratio is 0.99",
    );
    expect(r.note).not.toContain("state government");
    expect(file.aspepBand.justification).toContain("Memphis Light, Gas and Water");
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
    expect(file.coverage.excludes.join(" ")).toContain("Memphis Light, Gas and Water");
  });

  it("holds no employee names or IDs", () => {
    expect(raw).not.toMatch(/Person_Name"|"person"|g\d+:\d+/i);
    const keys = new Set<string>();
    const strings: string[] = [];
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      if (typeof v === "string") strings.push(v);
      return v;
    });
    for (const k of ["person", "employee", "employeeName", "Person_Name"])
      expect(keys.has(k)).toBe(false);
    expect(strings.filter((s) => /^\d{4,}$/.test(s) && s !== file.placeId)).toEqual([]);
  });

  it("has a source for every receipt and check, and never asks for a name", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "4748000.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      if (!r.check.startsWith("aspep")) expect(ids.has(r.sourceId), r.sourceId).toBe(true);
    for (const s of sources) {
      expect(s.terms).toBe(MEM_TERMS);
      expect(s.terms).toContain("class A");
    }
    // Grouped answers never group by the name; the name queries are counts only.
    const g = new URL(groupsUrl("Police Services")).searchParams;
    expect(g.get("groupByFieldsForStatistics")).not.toContain("Person_Name");
    expect(g.get("outFields")).toBeNull();
    for (const u of [
      namesUrl,
      repeatedNamesUrl(null),
      repeatedNamesUrl("Regular"),
      repeatedNamesUrl(null, "Division_Name,Job_Title"),
    ])
      expect(new URL(u).searchParams.get("returnCountOnly")).toBe("true");
  });
});
