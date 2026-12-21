// Virginia Beach's payroll file (data/payroll/5182000.json): it validates, every check holds, the
// headline figures equal a hand count of the cached pages, it reconciles with Census's city
// government in the documented band, it declares what the table doesn't publish, and it holds
// aggregates only.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  positionsUrl,
  rowsUrl,
  VB_ASPEP_BAND,
  VB_TERMS,
} from "../../pipeline/payroll/va-virginia-beach/config.ts";
import { isoDate, payCents, payForm } from "../../pipeline/payroll/va-virginia-beach/read.ts";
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
import { readArcgis } from "../../pipeline/lib/arcgis.ts";
import { z } from "zod";

const ROOT = join(import.meta.dirname, "..", "..");
const raw = readFileSync(join(ROOT, "data", "payroll", "5182000.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/5182000.json");
const RAW = join(ROOT, "data", "raw", "payroll", "virginiabeach");

/** A cached page of rows, every column text (or empty). */
const textRows = z.object({
  features: z.array(z.object({ attributes: z.record(z.string(), z.string().nullable()) })),
});

describe("Virginia Beach payroll", () => {
  it("is one roster, filed under calendar 2026, and declares what the table doesn't publish", () => {
    expect(file.years.map((y) => y.year)).toEqual([2026]);
    expect(file.yearBasis).toEqual({ kind: "calendar" });
    expect(file.kind).toBe("city");
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    const y = firstOf(file.years);
    // The day the City last updated the table: the roster's date, printed as "last updated".
    expect(y.headcountDate).toBe("2026-12-14");
    expect(y.fullTimeSalary).toBeNull();
    expect(y.wages).toEqual({ total: 0, regular: 0, overtime: 0, other: 0 });
    expect(y.peoplePaid).toBe(0);
    expect(y.temporary).toBe(0);
    expect(file.fields).toEqual({
      payRates: false,
      ratesWithoutSchedule: true,
      hireDates: true,
      schedule: { kind: "none" },
      temporary: false,
      wages: false,
      payTypes: false,
      headcount: { kind: "roster", cadence: "monthly", updated: "stated" },
    });
    // Supervisory organizations are units of each department: divisions, by the default label.
    expect(file.labels.division).toEqual({ one: "division", many: "divisions" });
    // No reader text names the internal day.
    const reader = JSON.stringify([file.definitions, file.coverage, file.gaps, file.notes]);
    expect(reader).not.toContain("December 14");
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
    expect(y.headcount).toBe(7_682);
    expect(file.latest.place.n).toBe(7_682);
    expect(file.latest.place.averageTenure).toBe(10.4);
    expect(file.latest.agencies.length).toBe(39);
    expect(y.agencies[0]).toMatchObject({ name: "PARKS AND RECREATION", n: 1_382 });
    expect(file.latest.jobs[0]).toMatchObject({ name: "Master Police Officer II", n: 244 });
  });

  it("reads pay forms and dates as written", () => {
    expect(payCents("5,029.60", "t")).toBe(502_960);
    expect(payCents("19.4", "t")).toBe(1_940);
    expect(payCents("0", "t")).toBe(0);
    expect(() => payCents("$20", "t")).toThrow();
    expect(payForm(2_082, "t")).toBe("hourly");
    expect(payForm(502_960, "t")).toBe("biweekly");
    expect(payForm(0, "t")).toBe("zero");
    expect(() => payForm(8_500_000, "t")).toThrow();
    expect(isoDate("8/20/2021", "t")).toBe("2021-08-20");
    expect(() => isoDate("2/30/2021", "t")).toThrow();
  });

  it.runIf(hasRaw(join(RAW, "rows-000.json")))(
    "equals a hand count of the cached rows",
    () => {
      const byDept = new Map<string, number>();
      const tenure: number[] = [];
      let rows = 0;
      for (const name of readdirSync(RAW).filter((n) => /^rows-\d{3}\.json$/.test(n))) {
        const page = readArcgis(join(RAW, name), textRows);
        for (const { attributes: a } of page.features) {
          rows++;
          expect(Object.keys(a)).not.toContain("Position_ID");
          if (Number(must(a.Base_Pay, "a.Base_Pay").replace(/,/g, "")) === 0) continue;
          byDept.set(
            must(a.Department, "a.Department"),
            (byDept.get(must(a.Department, "a.Department")) ?? 0) + 1,
          );
          const [m, d, yy] = must(a.Initial_Hire_Date, "a.Initial_Hire_Date")
            .split("/")
            .map(Number);
          tenure.push(
            (Date.UTC(2026, 11, 14) - Date.UTC(must(yy, "yy"), must(m, "m") - 1, d)) /
              86_400_000 /
              365.2425,
          );
        }
      }
      expect(rows).toBe(7_709);
      const n = [...byDept.values()].reduce((s, x) => s + x, 0);
      expect(n).toBe(firstOf(file.years).headcount);
      expect(Math.round((tenure.reduce((s, x) => s + x, 0) / tenure.length) * 10) / 10).toBe(
        file.latest.place.averageTenure,
      );
      for (const a of file.latest.agencies) expect(byDept.get(a.name), a.name).toBe(a.n);
      // The server's own count by department, before rows at zero are left out.
      const server = readArcgis(
        join(RAW, "departments.json"),
        z.object({ features: z.array(z.object({ attributes: z.object({ n: z.number() }) })) }),
      );
      expect(server.features.reduce((s, f) => s + f.attributes.n, 0)).toBe(7_709);
    },
    60_000,
  );

  it("reconciles with Census's city government in the documented band", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head).toHaveLength(1);
    const r = firstOf(head);
    expect(file.aspepBand).toMatchObject({ min: VB_ASPEP_BAND.min, max: VB_ASPEP_BAND.max });
    expect(r.status).toBe("explained");
    expect(r.theirs).toBe(19_630);
    expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
    expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
    expect(r.note).toContain("March 2025");
    expect(r.note).toContain("city government employees");
    expect(r.note).toContain("without elementary and secondary education the ratio is 1.03");
    expect(r.note).not.toContain("state government");
    expect(file.aspepBand.justification).toContain("Virginia Beach City Public Schools");
    expect(file.reconciliation.some((x) => x.check === "aspep_payroll")).toBe(false);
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
    expect(file.suppression.note).toContain("fewer than 3 people");
    expect(file.suppression.note).toContain("divisions");
    expect(file.coverage.excludes.join(" ")).toContain("Virginia Beach City Public Schools");
  });

  it("holds no employee names or IDs", () => {
    expect(raw).not.toMatch(/Position_ID"|"person"|row:\d/i);
    const keys = new Set<string>();
    const strings: string[] = [];
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      if (typeof v === "string") strings.push(v);
      return v;
    });
    for (const k of ["person", "employee", "employeeName", "positionId", "Position_ID"])
      expect(keys.has(k)).toBe(false);
    expect(strings.filter((s) => /^\d{4,}$/.test(s) && s !== file.placeId)).toEqual([]);
  });

  it("has a source for every receipt and check, records the owner's acceptance, fetches no ID", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "5182000.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      if (!r.check.startsWith("aspep")) expect(ids.has(r.sourceId), r.sourceId).toBe(true);
    for (const s of sources) {
      expect(s.terms).toBe(VB_TERMS);
      expect(s.terms).toContain("accepted by the site owner on December 14, 2026");
      expect(s.terms).toContain("Neither the City of Virginia Beach nor the Office");
    }
    // Rows are fetched without Position_ID; position numbers only come back as a count.
    const q = new URL(rowsUrl(0)).searchParams;
    expect(q.get("outFields")).not.toContain("Position_ID");
    expect(new URL(positionsUrl).searchParams.get("returnCountOnly")).toBe("true");
    for (const s of sources.filter((x) => x.url.includes("/FeatureServer/0/"))) {
      const p = new URL(s.url).searchParams;
      if ((p.get("outFields") ?? "").includes("Position_ID"))
        expect(p.get("returnCountOnly")).toBe("true");
    }
  });
});
