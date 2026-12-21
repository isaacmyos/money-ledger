// Los Angeles's payroll file (data/payroll/0644000.json): it validates, every reconciliation check
// holds, the latest year's headline figures equal sums done by hand from the Controller's rows, it
// reconciles with Census's survey in the documented band, and it holds aggregates only.
import { createReadStream, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { csvRecords } from "../../pipeline/checkbooks/lib/csv-stream.ts";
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
const raw = readFileSync(join(ROOT, "data", "payroll", "0644000.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/0644000.json");
const YEARS = Array.from({ length: 7 }, (_, i) => 2017 + i);
const RAW = join(ROOT, "data", "raw", "payroll", "la");

async function rows(year: number): Promise<Record<string, string>[]> {
  const out: Record<string, string>[] = [];
  for await (const r of csvRecords(
    createReadStream(join(RAW, `${year}.csv`), { encoding: "utf8" }),
  ))
    out.push(r);
  return out;
}

describe("Los Angeles payroll", () => {
  it("covers calendar 2017 to 2023 on the shared bins", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect(file.yearBasis).toEqual({ kind: "calendar" });
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    expect(file.latest.year).toBe(2023);
    expect(file.kind).toBe("city");
    for (const y of file.years) expect(y.headcountDate).toBe(`${y.year}-12-31`);
    // 2024 and 2025 are held back, and the notes say why.
    const notes = file.notes.join(" ");
    expect(notes).toContain("2024 is not shown");
    expect(notes).toContain("2025 is not shown");
  });

  it("passes every check: wage split, the portal's own sums, agencies add up", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    for (const check of ["wage_split", "source_total", "tree_sum"] as const) {
      const years = file.reconciliation.filter((r) => r.check === check).map((r) => r.year);
      expect(years, check).toEqual(YEARS);
    }
  });

  it("has the 2023 headline figures", () => {
    const y = lastOf(file.years);
    expect(y.headcount).toBe(59_323);
    expect(y.peoplePaid).toBe(63_275);
    expect(y.wages).toEqual({
      total: 7_050_863_837,
      regular: 5_417_596_810,
      overtime: 1_030_344_632,
      other: 602_922_394,
    });
    // No pay rate, hire date or appointment type is published.
    expect(y.fullTimeSalary).toBeNull();
    expect(file.latest.place.averageTenure).toBeNull();
    expect(y.temporary).toBe(0);
    // The portal's own SoQL sum of total pay for 2023 (totals.json) is the same to the dollar.
    const st = must(
      file.reconciliation.find((r) => r.check === "source_total" && r.year === 2023),
      "file.reconciliation.find(…)",
    );
    expect(st.theirs).toBe(7_050_863_837);
  });

  it.runIf(hasRaw(join(RAW, "2023.csv"), join(RAW, "2024.csv")))(
    "recounts 2023 from the cached rows",
    async () => {
      const r23 = await rows(2023);
      const regular24 = new Map<string, number>();
      for (const r of await rows(2024))
        regular24.set(
          must(r.record_nbr, "r.record_nbr"),
          (regular24.get(must(r.record_nbr, "r.record_nbr")) ?? 0) +
            Math.round(Number(r.regular_pay || 0) * 100),
        );
      let cents = 0;
      let overtime = 0;
      const people = new Set<string>();
      const paid = new Map<string, number>();
      for (const r of r23) {
        const t = Math.round(Number(r.total_pay || 0) * 100);
        cents += t;
        overtime += Math.round(Number(r.overtime_pay || 0) * 100);
        paid.set(
          must(r.record_nbr, "r.record_nbr"),
          (paid.get(must(r.record_nbr, "r.record_nbr")) ?? 0) + t,
        );
        if (
          r.job_status === "ACTIVE" ||
          (regular24.get(must(r.record_nbr, "r.record_nbr")) ?? 0) > 0
        )
          people.add(must(r.record_nbr, "r.record_nbr"));
      }
      const y = lastOf(file.years);
      expect(Math.round(cents / 100)).toBe(y.wages.total);
      expect(Math.round(overtime / 100)).toBe(y.wages.overtime);
      expect(people.size).toBe(y.headcount);
      expect([...paid.values()].filter((v) => v > 0).length).toBe(y.peoplePaid);
      // Water and Power, Airports and Harbor are in the file and in the tree.
      for (const code of ["98", "4", "42"])
        expect(file.latest.agencies.some((a) => a.code === code)).toBe(true);
    },
    60_000,
  );

  it("reconciles with Census's city government count in the documented band, every year", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => r.year)).toEqual(YEARS);
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
      expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
      expect(r.note).toContain("city government employees");
      expect(r.note).toContain("Water and Power");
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
    // Los Angeles's file has no level between department and title.
    expect(L.agencies.every((a) => a.divisions === null)).toBe(true);
    expect(must(L.otherJobs, "L.otherJobs").groups).toBeGreaterThan(0);
    expect(file.suppression.note).toContain("fewer than 3 people");
    expect(file.gaps.map((g) => g.topic)).toEqual(
      expect.arrayContaining(["age", "benefits", "hours", "demographics"]),
    );
  });

  it("holds no employee names or IDs", () => {
    // RECORD_NBR is 10 to 14 digits: no string of seven or more digits but the place's id.
    expect(raw.replace('"placeId": "0644000"', "")).not.toMatch(/"\d{7,}"/);
    expect(raw).not.toMatch(/"(person|record_nbr|last_name|first_name)"\s*:/);
    const keys = new Set<string>();
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      return v;
    });
    for (const k of ["person", "employee", "employeeName", "lastName", "firstName", "recordNbr"])
      expect(keys.has(k)).toBe(false);
  });

  it("has a source for every receipt and check, and no query asks for a name", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "0644000.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      expect(ids.has(r.sourceId) || r.sourceId.startsWith("workforce-")).toBe(true);
    for (const s of sources.filter((x) => x.sha256 !== null)) {
      expect(s.url).toMatch(
        /^https:\/\/controllerdata\.lacity\.org\/resource\/g9h8-fvhu\.(csv|json)\?/,
      );
      const q = must(new URL(s.url).searchParams.get("$query"), "$query");
      expect(q).not.toMatch(/last_name|first_name|gender|ethnicity/);
    }
    expect(sources.every((s) => s.terms.includes("Creative Commons Attribution 4.0"))).toBe(true);
  });
});
