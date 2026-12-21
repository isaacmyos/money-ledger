// Philadelphia's payroll file (data/payroll/4260000.json): it validates, every reconciliation check
// holds, the latest year's headline figures equal sums done by hand from the City's rows, it
// reconciles with Census's survey in the documented band, and it holds aggregates only.
import { createReadStream, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { csvRecords } from "../../pipeline/checkbooks/lib/csv-stream.ts";
import { PHL_PART_TIME_TITLES } from "../../pipeline/payroll/pa-philadelphia/config.ts";
import { centsOf } from "../../pipeline/payroll/pa-philadelphia/read.ts";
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
const raw = readFileSync(join(ROOT, "data", "payroll", "4260000.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/4260000.json");
// 2019 and 2026 are partial; 2023's first half is incomplete (held back, see the notes).
const YEARS = [2020, 2021, 2022, 2024, 2025];
const RAW_2025 = join(ROOT, "data", "raw", "payroll", "philadelphia", "2025.csv");
const PAY = [
  "base_gross_pay_qtd",
  "overtime_gross_pay_qtd",
  "longevity_gross_pay_qtd",
  "post_separation_gross_pay_qtd",
  "miscellaneous_gross_pay_qtd",
];

describe("Philadelphia payroll", () => {
  it("covers calendar 2020 to 2025 without 2023, on the shared bins", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    expect(file.yearBasis).toEqual({ kind: "calendar" });
    expect(file.latest.year).toBe(2025);
    expect(file.kind).toBe("city");
    expect(lastOf(file.years).headcountDate).toBe("2025-12-31");
    expect(file.notes.join(" ")).toContain("2023 is not shown");
  });

  it("passes every check: wage split, the portal's own sums, agencies add up", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    for (const check of ["wage_split", "source_total", "tree_sum"] as const) {
      const years = file.reconciliation.filter((r) => r.check === check).map((r) => r.year);
      expect(years, check).toEqual(YEARS);
    }
  });

  it("has the 2025 headline figures summed by hand from the City's rows", () => {
    const y = lastOf(file.years);
    expect(y.headcount).toBe(31_716);
    expect(y.peoplePaid).toBe(36_093);
    expect(y.fullTimeSalary).toEqual({ count: 29_621, average: 76_212, median: 74_060 });
    // Regular and other pay after netting the one entry-and-reversal row (see the notes).
    expect(y.wages).toEqual({
      total: 2_842_785_453,
      regular: 2_176_837_000,
      overtime: 408_696_677,
      other: 257_251_775,
    });
    expect(y.schedule).toEqual({ fullTime: 29_621, partTime: 779, other: 1_316 });
    // The portal's own sums for 2025's four quarters (totals.csv) are the same to the dollar.
    const st = must(
      file.reconciliation.find((r) => r.check === "source_total" && r.year === 2025),
      "file.reconciliation.find(…)",
    );
    expect(st.theirs).toBe(2_842_785_453);
  });

  it.runIf(hasRaw(RAW_2025))(
    "recounts 2025 from the cached rows",
    async () => {
      let cents = 0;
      const people = new Set<string>();
      const rates: number[] = [];
      for await (const r of csvRecords(createReadStream(RAW_2025, { encoding: "utf8" }))) {
        for (const k of PAY) cents += centsOf(r[k]);
        if (r.quarter !== "4" || centsOf(r.base_gross_pay_qtd) <= 0) continue;
        people.add(must(r.person, "r.person"));
        if (r.salary_type === "Salaried" && !PHL_PART_TIME_TITLES.has(must(r.title, "r.title")))
          rates.push(Number(r.base_salary));
      }
      rates.sort((a, b) => a - b);
      const y = lastOf(file.years);
      expect(Math.round(cents / 100)).toBe(y.wages.total);
      expect(people.size).toBe(y.headcount);
      expect(rates.length).toBe(must(y.fullTimeSalary, "y.fullTimeSalary").count);
      expect(rates[(rates.length - 1) / 2]).toBe(must(y.fullTimeSalary, "y.fullTimeSalary").median);
    },
    60_000,
  );

  it("reconciles with Census's city government in the documented band, every year both have", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => r.year)).toEqual(YEARS);
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
      expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
      expect(r.note).toContain("city government employees");
      expect(r.note).toContain("Philadelphia Gas Works");
    }
    const wages = file.reconciliation.filter((r) => r.check === "aspep_payroll");
    expect(wages.map((r) => r.year)).toEqual(YEARS);
    expect(wages.every((r) => r.status === "explained")).toBe(true);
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
    // The City's file has no level between department and title.
    expect(L.agencies.every((a) => a.divisions === null)).toBe(true);
    expect(must(L.otherJobs, "L.otherJobs").groups).toBeGreaterThan(0);
    expect(file.suppression.note).toContain("fewer than 3 people");
    // No hire dates: no tenure anywhere.
    expect(L.place.averageTenure).toBeNull();
    expect(file.gaps.map((g) => g.topic)).toEqual(expect.arrayContaining(["age", "benefits"]));
    expect(file.coverage.excludes.join(" ")).toContain("Philadelphia Gas Works");
  });

  it("holds no employee names or IDs", () => {
    // The person key is a Carto row id; no string of seven or more digits but the place's id.
    expect(raw.replace('"placeId": "4260000"', "")).not.toMatch(/"\d{7,}"/);
    expect(raw).not.toMatch(/"(person|last_name|first_name|public_id)"\s*:/);
    const keys = new Set<string>();
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      return v;
    });
    for (const k of ["person", "employee", "employeeName", "lastName", "firstName", "publicId"])
      expect(keys.has(k)).toBe(false);
  });

  it("has a source for every receipt and check, and no query returns a name", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "4260000.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      expect(ids.has(r.sourceId) || r.sourceId.startsWith("workforce-")).toBe(true);
    for (const s of sources)
      expect(s.terms).toContain("accepted by the site owner on December 15, 2026");
    const queried = sources.filter((x) => x.sha256 !== null);
    expect(queried.length).toBe(YEARS.length + 2);
    for (const s of queried) {
      expect(s.url).toMatch(/^https:\/\/phl\.carto\.com\/api\/v2\/sql\?format=csv&q=/);
      // Names and the City's person number are used only inside the portal's person key.
      const q = must(new URL(s.url).searchParams.get("q"), "q");
      const returned = firstOf(
        q.replace(/^SELECT CASE .*? END AS person,/, "SELECT").split(" FROM "),
      );
      expect(returned).not.toMatch(/last_name|first_name|public_id|SELECT \*|, \*/);
    }
  });
});
