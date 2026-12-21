// New York's workforce file (data/payroll/36.json): it validates, every check holds, the headline
// figures equal a hand count of the cached server-side sums, it reconciles with Census's state
// government in the documented band, it declares what the listing doesn't publish, and it holds
// aggregates only. Every query the adapter makes is a sum on the State's server.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  agenciesQuery,
  groupsQuery,
  MULTIPLE,
  NY_ASPEP_BAND,
  NY_TERMS,
  sunyQuery,
  totalsQuery,
} from "../../pipeline/payroll/ny/config.ts";
import { agencyName, nyPositions } from "../../pipeline/payroll/ny/read.ts";
import { MIN_GROUP, validatePayrollFile, type PayrollFile } from "../../schema/payroll.ts";
import { validateSources } from "../../schema/validate.ts";
import { hasRaw } from "../support/raw.ts";
import { firstOf, must } from "../../shared/must.ts";
import { cellText, count } from "../../pipeline/payroll/lib/counted.ts";
import { readSodaRows } from "../../pipeline/lib/soda.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const raw = readFileSync(join(ROOT, "data", "payroll", "36.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/36.json");
const RAW = join(ROOT, "data", "raw", "payroll", "ny");

describe("New York workforce file", () => {
  it("is one listing, filed under calendar 2026, and declares what it doesn't publish", () => {
    expect(file.years.map((y) => y.year)).toEqual([2026]);
    expect(file.yearBasis).toEqual({ kind: "calendar" });
    expect(file.kind).toBe("state");
    const y = firstOf(file.years);
    // The day the Department last updated the listing: the roster's date, printed as "last updated".
    expect(y.headcountDate).toBe("2026-10-02");
    expect(y.fullTimeSalary).toBeNull();
    expect(y.wages).toEqual({ total: 0, regular: 0, overtime: 0, other: 0 });
    expect(y.peoplePaid).toBe(0);
    expect(y.temporary).toBe(0);
    expect(file.fields).toEqual({
      payRates: false,
      hireDates: false,
      schedule: { kind: "none" },
      temporary: false,
      wages: false,
      payTypes: false,
      headcount: { kind: "roster", cadence: "semiannual", updated: "stated" },
    });
    expect(file.latest.place.averageTenure).toBeNull();
    expect(file.latest.agencies.every((a) => a.divisions === null)).toBe(true);
    const reader = JSON.stringify([file.definitions, file.coverage, file.gaps, file.notes]);
    expect(reader).not.toMatch(/\$0(?![\dK.,])/);
    expect(reader).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(file.definitions.headcount).toMatch(/filled positions/i);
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
    expect(y.headcount).toBe(149_898);
    expect(file.latest.place.n).toBe(149_898);
    // Titles used in more than one agency come under the listing's own "Multiple Agencies".
    expect(y.agencies[0]).toMatchObject({ name: "Multiple Agencies", n: 72_187 });
    const by = (name: string) =>
      must(
        file.latest.agencies.find((a) => a.name === name),
        "file.latest.agencies.find(…)",
      );
    expect(by("Multiple Agencies").code).toBe(MULTIPLE);
    expect(by("Corrections - M/O+Facs").n).toBe(13_809);
    expect(by("State Police, Division of").n).toBe(5_740);
    expect(by("SUNY-Admin,Coll+Univs").n).toBe(5_872);
    expect(by("No agency given")).toMatchObject({ code: null, n: 36 });
    expect(by("Agency code 01XXX").n).toBe(173);
  });

  it("reads counts and names as written and makes one position per filled position", () => {
    expect(count("149898", "t")).toBe(149_898);
    expect(() => count("1.5", "t")).toThrow();
    expect(() => count(undefined, "t")).toThrow();
    expect(cellText(" P&R Long Island  Park-Special ")).toBe("P&R Long Island Park-Special");
    expect(agencyName("01XXX", "")).toBe("Agency code 01XXX");
    expect(agencyName(null, "")).toBe("No agency given");
    expect(agencyName("08000", "Civil Service, Department of")).toBe(
      "Civil Service, Department of",
    );
    const p = nyPositions([
      { code: "08000", agency: "A", title: "T", level: null, jurisdiction: null, n: 3 },
    ]);
    expect(p).toHaveLength(3);
    expect(new Set(p.map((x) => x.person)).size).toBe(3);
    expect(p.every((x) => x.annualRate === null && x.hired === null && !x.temporary)).toBe(true);
  });

  it.runIf(hasRaw(join(RAW, "groups.json")))(
    "equals a hand count of the cached sums",
    () => {
      const groups = readSodaRows(join(RAW, "groups.json"));
      const byAgency = new Map<string, number>();
      const byTitle = new Map<string, number>();
      for (const g of groups) {
        const agency = agencyName(cellText(g.agency_code) || null, cellText(g.agency_description));
        byAgency.set(agency, (byAgency.get(agency) ?? 0) + Number(g.n));
        byTitle.set(
          cellText(g.title_name),
          (byTitle.get(cellText(g.title_name)) ?? 0) + Number(g.n),
        );
      }
      const n = [...byAgency.values()].reduce((s, x) => s + x, 0);
      expect(n).toBe(149_898);
      expect(n).toBe(firstOf(file.years).headcount);
      for (const a of file.latest.agencies) expect(byAgency.get(a.name), a.name).toBe(a.n);
      for (const j of file.latest.jobs) expect(byTitle.get(j.name), j.name).toBe(j.n);
      expect(byTitle.size).toBe(3_441);
      const totals = readSodaRows(join(RAW, "totals.json"));
      expect(totals[0]).toEqual({
        titles: "4729",
        filled_titles: "3441",
        n: "149898",
        codes: "4729",
        agencies: "131",
      });
      // No cached answer has a name column (the listing has none).
      for (const name of ["groups.json", "agencies.json", "totals.json", "suny.json"]) {
        const t = readFileSync(join(RAW, name), "utf8");
        expect(t).not.toMatch(/last_name|first_name|"name"/);
      }
    },
    60_000,
  );

  it("reconciles with Census's state government in the documented band", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head).toHaveLength(1);
    const r = firstOf(head);
    expect(file.aspepBand).toMatchObject({ min: NY_ASPEP_BAND.min, max: NY_ASPEP_BAND.max });
    expect(r.status).toBe("explained");
    expect(r.theirs).toBe(277_366);
    expect(r.ratio).toBe(0.5404);
    expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
    expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
    expect(r.note).toContain("March 2025");
    expect(r.note).toContain("state government employees");
    expect(file.aspepBand.justification).toContain("156,021");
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
    expect(groups.length).toBeGreaterThan(1_000);
    for (const g of groups) expect(g.n, g.name).toBeGreaterThanOrEqual(MIN_GROUP);
    expect(must(L.otherJobs, "L.otherJobs").groups).toBeGreaterThan(0);
    expect(must(L.otherAgencies, "L.otherAgencies").groups).toBeGreaterThan(0);
    expect(file.suppression.note).toContain("fewer than 3 filled positions");
  });

  it("holds no employee names or IDs", () => {
    expect(raw).not.toMatch(/last_name|first_name|"person"|g\d+:\d+/i);
    const keys = new Set<string>();
    const strings: string[] = [];
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      if (typeof v === "string") strings.push(v);
      return v;
    });
    for (const k of ["person", "employee", "employeeName", "last_name", "first_name"])
      expect(keys.has(k)).toBe(false);
    // Agency codes are five characters; nothing longer that looks like an ID.
    expect(strings.filter((s) => /^\d{6,}$/.test(s))).toEqual([]);
  });

  it("has a source for every receipt and check, records the terms, and sums on the server", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "36.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      if (!r.check.startsWith("aspep")) expect(ids.has(r.sourceId), r.sourceId).toBe(true);
    for (const s of sources) {
      expect(s.terms).toBe(NY_TERMS);
      expect(s.terms).toContain("Class B");
      expect(s.terms).toContain("accepted the terms of every class-B host on December 15, 2026");
    }
    // Every data query is an aggregate: a sum or count, grouped on the server.
    for (const q of [groupsQuery, agenciesQuery, sunyQuery]) {
      expect(q).toMatch(/\bsum\(/);
      expect(q).toMatch(/GROUP BY/);
    }
    expect(totalsQuery).toMatch(/^SELECT count\(\*\)/);
  });
});
