// San Francisco's payroll file (data/payroll/0667000.json): it validates, every reconciliation
// check holds, the latest year's headline figures equal sums done by hand from the Controller's
// rows, it reconciles with Census's survey in the documented band, and it holds aggregates only.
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
const raw = readFileSync(join(ROOT, "data", "payroll", "0667000.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/0667000.json");
const YEARS = Array.from({ length: 9 }, (_, i) => 2017 + i);
const RAW = join(ROOT, "data", "raw", "payroll", "sf");

describe("San Francisco payroll", () => {
  it("covers calendar 2017 to 2025 on the shared bins", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect(file.yearBasis).toEqual({ kind: "calendar" });
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    expect(file.latest.year).toBe(2025);
    expect(file.kind).toBe("city");
    for (const y of file.years) expect(y.headcountDate).toBe(`${y.year}-12-31`);
  });

  it("passes every check: wage split, the portal's own sums, agencies add up", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    for (const check of ["wage_split", "source_total", "tree_sum"] as const) {
      const years = file.reconciliation.filter((r) => r.check === check).map((r) => r.year);
      expect(years, check).toEqual(YEARS);
    }
  });

  it("has the 2025 headline figures", () => {
    const y = lastOf(file.years);
    expect(y.headcount).toBe(36_150);
    expect(y.peoplePaid).toBe(39_987);
    expect(y.wages).toEqual({
      total: 5_397_507_982,
      regular: 4_648_412_562,
      overtime: 482_541_497,
      other: 266_553_923,
    });
    expect(y.medianWagesPaid).toBe(122_330);
    // No pay rate or hire date is published.
    expect(y.fullTimeSalary).toBeNull();
    expect(file.latest.place.averageTenure).toBeNull();
    // The portal's own SoQL sum of total salary for calendar 2025 (totals.json), to the dollar.
    const st = must(
      file.reconciliation.find((r) => r.check === "source_total" && r.year === 2025),
      "file.reconciliation.find(…)",
    );
    expect(st.theirs).toBe(5_397_507_982);
  });

  it.runIf(hasRaw(join(RAW, "2025.csv")))(
    "recounts 2025 from the cached rows",
    async () => {
      let cents = 0;
      let overtime = 0;
      const people = new Set<string>();
      const paid = new Map<string, number>();
      for await (const r of csvRecords(
        createReadStream(join(RAW, "2025.csv"), { encoding: "utf8" }),
      )) {
        expect(r.employee_identifier).toBeUndefined();
        const t = Math.round(Number(r.total_salary || 0) * 100);
        cents += t;
        overtime += Math.round(Number(r.overtime || 0) * 100);
        paid.set(must(r.person, "r.person"), (paid.get(must(r.person, "r.person")) ?? 0) + t);
        if (r.next_paid === "1") people.add(must(r.person, "r.person"));
      }
      const y = lastOf(file.years);
      expect(Math.round(cents / 100)).toBe(y.wages.total);
      expect(Math.round(overtime / 100)).toBe(y.wages.overtime);
      expect(people.size).toBe(y.headcount);
      expect([...paid.values()].filter((v) => v > 0).length).toBe(y.peoplePaid);
    },
    60_000,
  );

  it("maps departments to agencies and job families to divisions", () => {
    const L = file.latest;
    const by = (code: string) => L.agencies.find((a) => a.code === code);
    // The consolidated city and county: city and county departments alike.
    for (const code of ["POL", "FIR", "MTA", "AIR", "PUC", "DPH", "SHF", "HSA", "DAT", "PDR"])
      expect(by(code), code).toBeDefined();
    const health = must(by("DPH"), "by('DPH')");
    expect(health.name).toBe("Public Health");
    expect(must(health.divisions, "health.divisions").map((d) => d.name)).toContain("Nursing");
    expect(
      must(must(by("POL"), "by('POL')").divisions, "must(by('POL'), 'by('POL')').divisions").map(
        (d) => d.name,
      ),
    ).toContain("Police Services");
    // A renamed department keeps one row under its code, with the latest name.
    expect(must(by("ADM"), "by('ADM')").name).toBe("City Administrator");
    for (const y of file.years) expect(y.agencies.filter((a) => a.id === "police").length).toBe(1);
  });

  it("reconciles with Census's city government count in the documented band, every year", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => r.year)).toEqual(YEARS);
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
      expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
      expect(r.note).toContain("city government employees");
      expect(r.note).toContain("consolidated city and county");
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
      ...L.agencies.flatMap((a) => a.divisions ?? []),
      ...L.agencies.flatMap((a) => (a.divisions ?? []).flatMap((d) => d.jobs)),
      ...file.years.flatMap((y) => y.agencies),
    ];
    expect(groups.length).toBeGreaterThan(1000);
    for (const g of groups) expect(g.n, g.name).toBeGreaterThanOrEqual(MIN_GROUP);
    expect(must(L.otherJobs, "L.otherJobs").groups).toBeGreaterThan(0);
    expect(must(L.otherAgencies, "L.otherAgencies").groups).toBeGreaterThan(0);
    expect(file.suppression.note).toContain("fewer than 3 people");
    expect(file.gaps.map((g) => g.topic)).toEqual(
      expect.arrayContaining(["age", "benefits", "hours", "demographics"]),
    );
  });

  it("holds no employee names or IDs", () => {
    // The person key is a Socrata row identifier ("row-xxxx_xxxx~xxxx"): none may appear.
    expect(raw).not.toMatch(/row-[a-z0-9]{4}[-_~]/);
    expect(raw.replace('"placeId": "0667000"', "")).not.toMatch(/"\d{7,}"/);
    expect(raw).not.toMatch(/"(person|employee_identifier|employee|name_key)"\s*:/);
    const keys = new Set<string>();
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      return v;
    });
    for (const k of ["person", "employee", "employeeName", "employee_identifier", "rid"])
      expect(keys.has(k)).toBe(false);
  });

  it("has a source for every receipt and check, no query downloads a name, and the terms are recorded", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "0667000.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      expect(ids.has(r.sourceId) || r.sourceId.startsWith("workforce-")).toBe(true);
    for (const s of sources.filter((x) => x.sha256 !== null)) {
      expect(s.url).toMatch(/^https:\/\/data\.sf\.gov\/resource\/88g8-5mnd\.(csv|json)\?/);
      const q = must(new URL(s.url).searchParams.get("$query"), "$query");
      // The name is used only inside window functions on the portal; the final SELECT never has it.
      const final = lastOf(q.split("|>"));
      expect(final).not.toMatch(/employee_identifier/);
      for (const m of q.matchAll(/employee_identifier/g))
        expect(q.slice(Math.max(0, m.index - 14), m.index)).toMatch(/PARTITION BY $/);
    }
    for (const s of sources) {
      expect(s.terms).toContain("Public Domain Dedication and License (PDDL)");
      expect(s.terms).toContain("accepted by the site owner on December 15, 2026");
    }
  });
});
