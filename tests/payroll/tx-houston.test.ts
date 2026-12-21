// Houston's payroll file (data/payroll/4835000.json): it validates, every reconciliation check
// holds, the latest year's headline figures equal sums done by hand from the City's CSV, it
// reconciles with Census's survey in the documented band, and it holds aggregates only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { csvFileRecords } from "../../pipeline/checkbooks/lib/csv-stream.ts";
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
const raw = readFileSync(join(ROOT, "data", "payroll", "4835000.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/4835000.json");
const YEARS = [2018, 2019, 2020, 2021, 2022, 2023];
const CSV_2023 = join(ROOT, "data", "raw", "payroll", "houston", "payroll-2023.csv");

describe("Houston payroll", () => {
  it("covers calendar 2018 to 2023 on the shared bins", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect(file.yearBasis).toEqual({ kind: "calendar" });
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    expect(file.latest.year).toBe(2023);
    expect(file.kind).toBe("city");
    for (const y of file.years) expect(y.headcountDate).toBe(`${y.year}-12-31`);
    // 2024 and 2025 are held back, and the notes say why.
    const notes = file.notes.join(" ");
    expect(notes).toContain("2024 and 2025 are not shown");
    expect(notes).toContain("Fire Fighters' Association");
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
    expect(y.headcount).toBe(21_463);
    expect(y.peoplePaid).toBe(24_690);
    expect(y.wages).toEqual({
      total: 1_723_104_440,
      regular: 1_427_494_163,
      overtime: 161_231_932,
      other: 134_378_345,
    });
    expect(must(y.fullTimeSalary, "y.fullTimeSalary").median).toBe(70_117);
    // No hire date is published.
    expect(file.latest.place.averageTenure).toBeNull();
    expect(file.latest.place.tenureHist.every((n) => n === 0)).toBe(true);
    // The portal's own sum of Gross Pay for 2023 (datastore_search_sql) is the same to the dollar.
    const st = must(
      file.reconciliation.find((r) => r.check === "source_total" && r.year === 2023),
      "file.reconciliation.find(…)",
    );
    expect(st.theirs).toBe(1_723_104_440);
  });

  it.runIf(hasRaw(CSV_2023))(
    "recounts 2023 from the cached CSV",
    async () => {
      let gross = 0;
      let overtime = 0;
      const held = new Set<string>();
      const paid = new Map<string, number>();
      for await (const r of csvFileRecords(CSV_2023)) {
        const g = Math.round(Number(r["Gross Pay"] || 0) * 100);
        gross += g;
        overtime += Math.round(Number(r["Overtime Pay"] || 0) * 100);
        paid.set(must(r.Hash1, "r.Hash1"), (paid.get(must(r.Hash1, "r.Hash1")) ?? 0) + g);
        const end = must(r["Date Position Ended"], "r['Date Position Ended']").trim();
        const open = end === "" || Number(end.slice(-4)) > 2023 || end === "12/31/2023";
        if (r.Status === "Active" && open && must(r["Pay Grade"], "r['Pay Grade']").trim() !== "03")
          held.add(must(r.Hash1, "r.Hash1"));
      }
      const y = lastOf(file.years);
      expect(Math.round(gross / 100)).toBe(y.wages.total);
      expect(Math.round(overtime / 100)).toBe(y.wages.overtime);
      expect(held.size).toBe(y.headcount);
      expect([...paid.values()].filter((v) => v > 0).length).toBe(y.peoplePaid);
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
      expect(r.ratio).toBeGreaterThan(0.98);
      expect(r.ratio).toBeLessThan(1.03);
      expect(r.note).toContain("city government employees");
    }
    const wages = file.reconciliation.filter((r) => r.check === "aspep_payroll");
    expect(wages.map((r) => r.year)).toEqual(YEARS);
    for (const r of wages) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThan(13);
      expect(r.ratio).toBeLessThan(13.5);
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
    for (const g of groups) expect(g.n, g.name).toBeGreaterThanOrEqual(MIN_GROUP);
    // No level between department and job category; EEO job categories stand in for titles.
    expect(L.agencies.every((a) => a.divisions === null)).toBe(true);
    expect(L.jobs.map((j) => j.name)).toContain("Protective Service Workers");
    expect(L.jobs.length).toBeLessThanOrEqual(9);
    expect(L.agencies.filter((a) => a.otherJobs !== null).length).toBeGreaterThan(0);
    expect(file.suppression.note).toContain("fewer than 3 people");
    expect(file.gaps.map((g) => g.topic)).toEqual(
      expect.arrayContaining(["age", "benefits", "hours", "demographics"]),
    );
  });

  it("holds no employee names or IDs", () => {
    // Hash1 and Hash2 are 40 hexadecimal characters; no such string, and no string of seven or
    // more digits but the place's id.
    expect(raw).not.toMatch(/[0-9A-Fa-f]{32,}/);
    expect(raw.replace('"placeId": "4835000"', "")).not.toMatch(/"\d{7,}"/);
    const keys = new Set<string>();
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      return v;
    });
    for (const k of ["person", "hash1", "Hash1", "hash2", "Hash2", "employee", "birthYear"])
      expect(keys.has(k)).toBe(false);
  });

  it("has a source for every receipt and check, under the dataset's license", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "4835000.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      expect(ids.has(r.sourceId) || r.sourceId.startsWith("workforce-")).toBe(true);
    for (const s of sources) expect(s.url).toMatch(/^https:\/\/data\.houstontx\.gov\//);
    expect(sources.every((s) => s.terms.includes("ODC-By"))).toBe(true);
  });
});
