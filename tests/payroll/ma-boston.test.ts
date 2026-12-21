// Boston's payroll file (data/payroll/2507000.json): it validates, every reconciliation check holds,
// the latest year's headline figures equal sums done by hand from the City's rows, it reconciles
// with Census's survey in the documented band, and it holds aggregates only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { bosCents } from "../../pipeline/payroll/ma-boston/read.ts";
import {
  BOS_FILE_CHECK,
  departmentSide,
  PAY_COLUMNS,
  rowsQuery,
} from "../../pipeline/payroll/ma-boston/config.ts";
import {
  MIN_GROUP,
  SALARY_BINS,
  TENURE_BINS,
  validatePayrollFile,
  type PayrollFile,
} from "../../schema/payroll.ts";
import { validateSources } from "../../schema/validate.ts";
import { hasRaw } from "../support/raw.ts";
import { capture, itemAt, lastOf, must, recordEntry } from "../../shared/must.ts";
import { z } from "zod";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const raw = readFileSync(join(ROOT, "data", "payroll", "2507000.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/2507000.json");
const YEARS = Array.from({ length: 15 }, (_, i) => 2011 + i);
const RAW = join(ROOT, "data", "raw", "payroll", "boston");

/** A cell of the cached CKAN answer. */
const cell = z.union([z.string(), z.number(), z.null()]);

describe("Boston payroll", () => {
  it("covers calendar 2011 to 2025 on the shared bins", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect(file.yearBasis).toEqual({ kind: "calendar" });
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    expect(file.latest.year).toBe(2025);
    expect(file.kind).toBe("city");
    for (const y of file.years) expect(y.headcountDate).toBe(`${y.year}-12-31`);
  });

  it("says what the file publishes: wages split three ways, no rates, hire dates or schedule", () => {
    expect(file.fields).toEqual({
      payRates: false,
      hireDates: false,
      schedule: { kind: "none" },
      temporary: false,
      wages: true,
      payTypes: true,
      headcount: { kind: "year" },
    });
    // Boston Public Schools' divisions are its schools and central offices: units of the agency.
    expect(file.labels.division).toEqual({ one: "division", many: "divisions" });
    for (const y of file.years) {
      expect(y.fullTimeSalary).toBeNull();
      expect(y.temporary).toBe(0);
    }
    expect(file.latest.place.averageTenure).toBeNull();
  });

  it("passes every check: wage split, the file's own total, agencies add up, the published files", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    for (const check of ["wage_split", "source_total", "tree_sum"] as const) {
      const years = file.reconciliation.filter((r) => r.check === check).map((r) => r.year);
      expect(years, check).toEqual(YEARS);
    }
    // Two cross-checks a year against the City's published file: its rows and its total.
    const cross = file.reconciliation.filter((r) => r.check === "published_crosscheck");
    expect(cross.length).toBe(30);
    for (const y of YEARS) {
      const total = cross.find(
        (r) => r.year === y && r.ours === itemAt(file.years, y - 2011).wages.total,
      );
      expect(total?.theirs, `${y}`).toBe(
        Math.round(recordEntry(BOS_FILE_CHECK, y).totalCents / 100),
      );
    }
  });

  it("has the 2025 headline figures", () => {
    const y = lastOf(file.years);
    expect(y.headcount).toBe(24_845);
    expect(y.peoplePaid).toBe(25_327);
    expect(y.wages).toEqual({
      total: 2_455_548_219,
      regular: 2_059_309_751,
      overtime: 183_319_197,
      other: 212_919_271,
    });
    expect(y.medianWagesPaid).toBe(90_806);
    // The City's published 2025 file, its total column summed, to the cent.
    expect(recordEntry(BOS_FILE_CHECK, 2025).totalCents).toBe(245_554_821_885);
  });

  it.runIf(hasRaw(join(RAW, "2025.json")))(
    "recounts 2025 from the cached rows",
    () => {
      const json = readJson(
        join(RAW, "2025.json"),
        z.looseObject({
          result: z.looseObject({
            fields: z.array(z.looseObject({ id: z.string() })),
            // The columns read here; others (an "unnamed" flag) pass through.
            records: z.array(
              z.looseObject({
                row: cell,
                person: cell,
                total: cell,
                overtime: cell,
                regular: cell,
                injured: cell,
              }),
            ),
          }),
        }),
      );
      // The answer holds no name column.
      const cols = json.result.fields.map((f) => f.id);
      expect(cols.map((c) => c.toLowerCase())).not.toContain("name");
      let cents = 0;
      let overtime = 0;
      const regular = new Map<string, number>();
      const paid = new Map<string, number>();
      for (const r of json.result.records) {
        const where = `row ${r.row}`;
        const t = bosCents(r.total, where);
        cents += t;
        overtime += bosCents(r.overtime, where);
        const key = String(r.person);
        paid.set(key, (paid.get(key) ?? 0) + t);
        regular.set(
          key,
          (regular.get(key) ?? 0) + bosCents(r.regular, where) + bosCents(r.injured, where),
        );
      }
      const y = lastOf(file.years);
      expect(Math.round(cents / 100)).toBe(y.wages.total);
      expect(Math.round(overtime / 100)).toBe(y.wages.overtime);
      expect([...regular.values()].filter((v) => v > 0).length).toBe(y.headcount);
      expect([...paid.values()].filter((v) => v > 0).length).toBe(y.peoplePaid);
    },
    60_000,
  );

  it("puts the Boston Public Schools together as one agency, its schools and offices as divisions", () => {
    const L = file.latest;
    const bps = must(
      L.agencies.find((a) => a.name === "Boston Public Schools"),
      "L.agencies.find(…)",
    );
    expect(bps.n).toBe(14_898);
    expect(must(bps.divisions, "bps.divisions").length).toBeGreaterThan(100);
    const units = must(bps.divisions, "bps.divisions").map((d) => d.name);
    for (const u of ["Special Education", "Transportation", "Boston Latin", "Curley K-8"])
      expect(units, u).toContain(u);
    for (const a of ["Boston Police Department", "Boston Fire Department", "Boston Public Library"])
      expect(L.agencies.find((x) => x.name === a)?.divisions ?? null, a).toBeNull();
    // Every year has one Boston Public Schools row, 2011 to 2013 (one department in the file) too.
    for (const y of file.years)
      expect(y.agencies.filter((a) => a.name === "Boston Public Schools").length).toBe(1);
    // The classifier: the schools' offices and schools, the City's departments, and nothing unknown.
    expect(departmentSide("Transportation")).toBe("schools");
    expect(departmentSide("Transportation Department")).toBe("city");
    expect(departmentSide("Traffic Division")).toBe("city");
    expect(departmentSide("Facilities Management")).toBe("schools");
    expect(departmentSide("Property Management")).toBe("city");
    expect(departmentSide("BPS Substitute Teachers/Nurs")).toBe("schools");
    expect(departmentSide("Gardner Pilot  Academy")).toBe("schools");
    expect(departmentSide("Off of Part  Budgeting")).toBe("city");
    expect(departmentSide("A Department Nobody Has Heard Of")).toBeUndefined();
  });

  it("reconciles with Census's city government count in the documented band, every year", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => r.year)).toEqual(YEARS.slice(1));
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
      expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
      expect(r.note).toContain("city government employees");
      expect(r.note).toContain("Boston Public Schools");
    }
    const wages = file.reconciliation.filter((r) => r.check === "aspep_payroll");
    expect(wages.map((r) => r.year)).toEqual(YEARS.slice(1));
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
    expect(file.suppression.note).toContain("fewer than 3 people");
    expect(file.gaps.map((g) => g.topic)).toEqual(
      expect.arrayContaining(["age", "benefits", "hours", "demographics"]),
    );
  });

  it("holds no employee names or IDs", () => {
    expect(raw.replace('"placeId": "2507000"', "")).not.toMatch(/"\d{7,}"/);
    expect(raw).not.toMatch(/"(person|name_key|employee|row)"\s*:/);
    const keys = new Set<string>();
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      return v;
    });
    for (const k of ["person", "employee", "employeeName", "NAME", "row", "unnamed"])
      expect(keys.has(k)).toBe(false);
  });

  it("has a source for every receipt and check, no query returns a name, and the terms are recorded", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "2507000.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      expect(ids.has(r.sourceId) || r.sourceId.startsWith("workforce-")).toBe(true);
    for (const y of YEARS) {
      // The name column appears only inside the window function, never as a returned column.
      const q = rowsQuery(y);
      const name = capture(must(/PARTITION BY ("[^"]+")\)/.exec(q), "a match"), 1);
      expect(q.split(name).length - 1, `${y}`).toBe(2);
      expect(q).toContain(`(${name} IS NULL) AS unnamed`);
      for (const k of PAY_COLUMNS) expect(q).toContain(`AS ${k}`);
    }
    for (const s of sources.filter((x) => x.sha256 !== null && x.id.includes("earnings-")))
      expect(s.url).toMatch(/^https:\/\/data\.boston\.gov\/api\/3\/action\/datastore_search_sql\?/);
    for (const s of sources) {
      expect(s.terms).toContain("Public Domain Dedication and License (PDDL)");
      expect(s.terms).toContain("accepted by the site owner on December 15, 2026");
    }
  });
});
