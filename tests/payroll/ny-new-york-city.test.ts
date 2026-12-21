// New York City's payroll file (data/payroll/3651000.json): it validates, every reconciliation
// check holds, the latest year's headline figures equal sums done by hand from OPA's rows, it
// reconciles with Census's survey in the documented band, and it holds aggregates only.
import { createReadStream, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { csvRecords } from "../../pipeline/checkbooks/lib/csv-stream.ts";
import { NYC_ON_PAYROLL } from "../../pipeline/payroll/ny-new-york-city/config.ts";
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
const raw = readFileSync(join(ROOT, "data", "payroll", "3651000.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/3651000.json");
const YEARS = Array.from({ length: 13 }, (_, i) => 2014 + i);
const RAW_2026 = join(ROOT, "data", "raw", "payroll", "nyc", "fy2026.csv");

describe("New York City payroll", () => {
  it("covers fiscal 2014 to 2026 on the shared bins", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    expect(file.latest.year).toBe(2026);
    expect(file.kind).toBe("city");
    expect(lastOf(file.years).headcountDate).toBe("2026-06-30");
  });

  it("passes every check: wage split, the portal's own sums, agencies add up", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    for (const check of ["wage_split", "source_total", "tree_sum"] as const) {
      const years = file.reconciliation.filter((r) => r.check === check).map((r) => r.year);
      expect(years, check).toEqual(YEARS);
    }
  });

  it("has the fiscal 2026 headline figures summed by hand from OPA's rows", () => {
    const y = lastOf(file.years);
    expect(y.headcount).toBe(424_538);
    expect(y.peoplePaid).toBe(473_294);
    expect(y.fullTimeSalary).toEqual({ count: 299_145, average: 94_675, median: 91_791 });
    expect(y.wages).toEqual({
      total: 36_464_528_679,
      regular: 30_943_372_945,
      overtime: 3_023_144_100,
      other: 2_498_011_635,
    });
    // The portal's own SoQL sums for fiscal 2026 (totals.json) are the same to the dollar.
    const st = must(
      file.reconciliation.find((r) => r.check === "source_total" && r.year === 2026),
      "file.reconciliation.find(…)",
    );
    expect(st.theirs).toBe(36_464_528_679);
  });

  it.runIf(hasRaw(RAW_2026))(
    "recounts fiscal 2026 from the cached rows",
    async () => {
      let cents = 0;
      const people = new Set<string>();
      const rates: number[] = [];
      for await (const r of csvRecords(createReadStream(RAW_2026, { encoding: "utf8" }))) {
        for (const k of ["regular_gross_paid", "total_ot_paid", "total_other_pay"])
          cents += Math.round(Number(r[k] || 0) * 100);
        if (!NYC_ON_PAYROLL.has(must(r.status, "r.status"))) continue;
        people.add(must(r.person, "r.person"));
        if (r.pay_basis === "per Annum" && Number(r.base_salary) > 0)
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

  it("reconciles with Census's survey in the documented band, every year both have", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => r.year)).toEqual(YEARS.slice(0, -1));
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
      expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
      expect(r.note).toContain("NYC Health + Hospitals");
    }
    const wages = file.reconciliation.filter((r) => r.check === "aspep_payroll");
    expect(wages.map((r) => r.year)).toEqual(YEARS.slice(0, -1));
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
    expect(groups.length).toBeGreaterThan(2000);
    for (const g of groups) expect(g.n, g.name).toBeGreaterThanOrEqual(MIN_GROUP);
    // New York City's file has no level between agency and title.
    expect(L.agencies.every((a) => a.divisions === null)).toBe(true);
    expect(must(L.otherJobs, "L.otherJobs").groups).toBeGreaterThan(0);
    expect(file.suppression.note).toContain("fewer than 3 people");
    expect(file.gaps.map((g) => g.topic)).toEqual(expect.arrayContaining(["age", "benefits"]));
    expect(file.coverage.excludes.join(" ")).toContain("NYC Health + Hospitals");
  });

  it("holds no employee names or IDs", () => {
    // The person key is a Socrata row identifier ("row-xxxx.xxxx.xxxx"): none is in the file.
    expect(raw).not.toMatch(/row-[a-z0-9]{4}[.~_-]/);
    // The file has no employee number; no string of seven or more digits but the place's id.
    expect(raw.replace('"placeId": "3651000"', "")).not.toMatch(/"\d{7,}"/);
    // Column names appear only in the receipts' query text, never as keys.
    expect(raw).not.toMatch(/"(person|last_name|first_name|mid_init)"\s*:/);
    const keys = new Set<string>();
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      return v;
    });
    for (const k of ["person", "employee", "employeeName", "lastName", "firstName"])
      expect(keys.has(k)).toBe(false);
  });

  it("has a source for every receipt and check", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "3651000.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      expect(ids.has(r.sourceId) || r.sourceId.startsWith("workforce-")).toBe(true);
    for (const s of sources.filter((x) => x.sha256 !== null))
      expect(s.url).toMatch(
        /^https:\/\/data\.cityofnewyork\.us\/resource\/k397-673e\.(csv|json)\?/,
      );
    // No query returns a name column: names are used only inside the portal's person key.
    for (const s of sources.filter((x) => x.url.includes("%24query="))) {
      const q = must(new URL(s.url).searchParams.get("$query"), "$query");
      const returned = firstOf(
        q.replace(/^SELECT case\(.*? AS person,/, "SELECT").split(" WHERE "),
      );
      expect(returned).not.toMatch(/last_name|first_name|mid_init/);
    }
  });
});
