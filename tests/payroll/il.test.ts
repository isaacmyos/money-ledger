// Illinois's payroll file (data/payroll/17.json): it validates, every check holds, the headline
// figures equal a hand count of the cached roster, it reconciles with Census's state government in
// the documented bands, it declares what the roster doesn't publish, and it holds aggregates only.
import { createReadStream, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  hiresQuery,
  IL_ASPEP_BAND,
  IL_TERMS,
  IL_WAGE_BAND,
  repeatsQuery,
  rowsQuery,
  totalsQuery,
  agenciesQuery,
} from "../../pipeline/payroll/il/config.ts";
import { csvRows } from "../../pipeline/checkbooks/lib/csv-stream.ts";
import { ilCents } from "../../pipeline/payroll/il/read.ts";
import {
  MIN_GROUP,
  SALARY_BINS,
  TENURE_BINS,
  validatePayrollFile,
  type PayrollFile,
} from "../../schema/payroll.ts";
import { validateSources } from "../../schema/validate.ts";
import { hasRaw } from "../support/raw.ts";
import { firstOf, must } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const raw = readFileSync(join(ROOT, "data", "payroll", "17.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/17.json");
const ROWS = join(ROOT, "data", "raw", "payroll", "il", "rows.csv");

describe("Illinois payroll", () => {
  it("is one weekly roster, filed under calendar 2026, and declares what it doesn't publish", () => {
    expect(file.years.map((y) => y.year)).toEqual([2026]);
    expect(file.yearBasis).toEqual({ kind: "calendar" });
    expect(file.kind).toBe("state");
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    const y = firstOf(file.years);
    // The moment the State loaded the roster: printed as "last updated".
    expect(y.headcountDate).toBe("2026-12-13");
    expect(y.fullTimeSalary).toBeNull();
    expect(y.temporary).toBe(0);
    expect(y.wages.overtime).toBe(0);
    expect(y.wages.other).toBe(0);
    expect(file.fields).toEqual({
      payRates: false,
      ratesWithoutSchedule: true,
      hireDates: false,
      schedule: { kind: "none" },
      temporary: false,
      wages: true,
      payTypes: false,
      headcount: { kind: "roster", cadence: "weekly", updated: "stated" },
      payToDate: true,
    });
    expect(file.labels.division).toEqual({ one: "division", many: "divisions" });
    expect(file.latest.place.averageTenure).toBeNull();
    // Pay so far in the year, never a whole year's.
    expect(file.definitions.wages).toContain("year-to-date");
    expect(file.definitions.wages).toContain("not a whole year's pay");
  });

  it("passes every check", () => {
    expect(file.reconciliation.map((r) => r.check)).toEqual([
      "wage_split",
      "source_total",
      "tree_sum",
      "published_crosscheck",
      "published_crosscheck",
      "aspep_headcount",
      "aspep_payroll",
    ]);
    for (const r of file.reconciliation)
      expect(r.status, r.check).toBe(r.check.startsWith("aspep") ? "explained" : "pass");
  });

  it("has the headline figures", () => {
    const y = firstOf(file.years);
    expect(y.headcount).toBe(105_390);
    expect(y.peoplePaid).toBe(105_373);
    expect(y.wages.total).toBe(6_800_566_300);
    expect(y.wages.regular).toBe(6_800_566_300);
    expect(y.medianWagesPaid).toBe(60_100);
    expect(file.latest.place.n).toBe(105_390);
    expect(file.latest.agencies.length).toBe(73);
    expect(file.latest.otherAgencies).toMatchObject({ groups: 1, n: 2 });
    expect(y.agencies[0]).toMatchObject({ name: "HUMAN SERVICES", n: 53_829 });
    expect(file.latest.jobs[0]).toMatchObject({ name: "DOMESTIC WORKER", n: 38_234 });
  });

  it("reads amounts as written", () => {
    expect(ilCents("57000.00", "t")).toBe(5_700_000);
    expect(ilCents("0.00", "t")).toBe(0);
    expect(ilCents("88600", "t")).toBe(8_860_000);
    expect(() => ilCents("-100.00", "t")).toThrow();
    expect(() => ilCents("$100", "t")).toThrow();
  });

  it.runIf(hasRaw(ROWS))(
    "equals a hand count of the cached roster",
    async () => {
      const byAgency = new Map<string, number>();
      let n = -1;
      let cents = 0;
      for await (const r of csvRows(createReadStream(ROWS, { encoding: "utf8" }))) {
        if (++n === 0) {
          expect(r).toEqual(["agency", "division", "title", "rate", "gross"]);
          continue;
        }
        byAgency.set(firstOf(r), (byAgency.get(firstOf(r)) ?? 0) + 1);
        cents += Math.round(Number(r[4]) * 100);
      }
      expect(n).toBe(firstOf(file.years).headcount);
      expect(cents / 100).toBe(firstOf(file.years).wages.total);
      for (const a of file.latest.agencies) expect(byAgency.get(a.name), a.name).toBe(a.n);
    },
    60_000,
  );

  it("reconciles with Census's state government in the documented bands", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head).toHaveLength(1);
    const r = firstOf(head);
    expect(file.aspepBand).toMatchObject({ min: IL_ASPEP_BAND.min, max: IL_ASPEP_BAND.max });
    expect(r.theirs).toBe(162_664);
    expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
    expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
    expect(r.note).toContain("March 2025");
    expect(r.note).toContain("state government employees");
    expect(r.note).toContain("Without the 38,234 domestic workers");
    expect(file.aspepBand.justification).toContain("public universities");
    const pay = must(
      file.reconciliation.find((x) => x.check === "aspep_payroll"),
      "file.reconciliation.find(…)",
    );
    expect(pay.ratio).toBeGreaterThanOrEqual(IL_WAGE_BAND.min);
    expect(pay.ratio).toBeLessThanOrEqual(IL_WAGE_BAND.max);
    expect(pay.note).toContain("Pay so far in 2026");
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
    expect(groups.length).toBeGreaterThan(1000);
    for (const g of groups) expect(g.n, g.name).toBeGreaterThanOrEqual(MIN_GROUP);
    expect(must(L.otherJobs, "L.otherJobs").groups).toBeGreaterThan(0);
    expect(file.suppression.note).toContain("fewer than 3 people");
    expect(file.suppression.note).toContain("divisions");
    expect(file.coverage.excludes.join(" ")).toContain("public universities");
  });

  it("holds no employee names or IDs", () => {
    expect(raw).not.toMatch(/employee_name|"person"/i);
    const keys = new Set<string>();
    const strings: string[] = [];
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      if (typeof v === "string") strings.push(v);
      return v;
    });
    for (const k of ["person", "employee", "employeeName", "employee_name", "name_key"])
      expect(keys.has(k)).toBe(false);
    expect(strings.filter((s) => /^\d{4,}$/.test(s) && s !== file.placeId)).toEqual([]);
  });

  it("never asks the portal for a name, and records the terms", () => {
    // The rows and the portal's sums are fetched without the name column; the two queries that
    // touch it return counts only.
    for (const q of [rowsQuery, agenciesQuery, hiresQuery])
      expect(q).not.toContain("employee_name");
    expect(totalsQuery).toContain("count(DISTINCT employee_name) AS names");
    expect(repeatsQuery.split("|>")[1]).not.toContain("employee_name");
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "17.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      if (!r.check.startsWith("aspep")) expect(ids.has(r.sourceId), r.sourceId).toBe(true);
    for (const s of sources) {
      expect(s.terms).toBe(IL_TERMS);
      expect(s.terms).toContain("accepted by the site owner on December 15, 2026");
      expect(new URL(s.url).host).toBe("data.illinois.gov");
    }
  });
});
