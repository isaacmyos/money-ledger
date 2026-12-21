// Chicago's payroll file (data/payroll/1714000.json): it validates, every reconciliation check
// holds, the latest year's headline figures equal a hand sum of the cached payroll costing file, it
// reconciles with Census's survey in the documented bands, and it holds aggregates only.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { csvFileRecords } from "../../pipeline/checkbooks/lib/csv-stream.ts";
import { CHI_PAY_ELEMENTS, CHI_TERMS } from "../../pipeline/payroll/il-chicago/config.ts";
import { scheduleOf, stripCode } from "../../pipeline/payroll/il-chicago/read.ts";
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
import { z } from "zod";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const raw = readFileSync(join(ROOT, "data", "payroll", "1714000.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/1714000.json");
const RAW = join(ROOT, "data", "raw", "payroll", "chicago");
const YEARS = [2023, 2024, 2025];

describe("Chicago payroll", () => {
  it("covers calendar 2023 to 2025 on the shared bins", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect(file.yearBasis).toEqual({ kind: "calendar" });
    expect(file.kind).toBe("city");
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    expect(file.latest.year).toBe(2025);
    for (const y of file.years) {
      expect(y.headcountDate).toBe(`${y.year}-12-31`);
      // No pay rates or hire dates in the file.
      expect(y.fullTimeSalary).toBeNull();
    }
    expect(file.latest.place.averageTenure).toBeNull();
    expect(file.notes.join(" ")).toContain("2026 isn't shown");
  });

  it("passes every check: wage split, the portal's own totals, agencies add up", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    for (const check of ["wage_split", "source_total", "tree_sum"] as const) {
      const rs = file.reconciliation.filter((r) => r.check === check);
      expect(
        rs.map((r) => r.year),
        check,
      ).toEqual(YEARS);
      for (const r of rs) expect(r.status).toBe("pass");
    }
    const portal = file.reconciliation.filter((r) => r.check === "published_crosscheck");
    expect(portal).toHaveLength(YEARS.length * 3);
    expect(portal.every((r) => r.status === "pass")).toBe(true);
  });

  it("has the latest year's headline figures", () => {
    const y = lastOf(file.years);
    expect(y.headcount).toBe(32_156);
    expect(y.peoplePaid).toBe(37_466);
    expect(y.medianWagesPaid).toBe(120_437);
    expect(y.wages.total).toBe(4_392_965_967);
    expect(y.wages.regular).toBe(3_368_130_590);
    expect(y.wages.overtime).toBe(521_421_807);
    expect(y.wages.other).toBe(503_413_569);
    expect(firstOf(y.agencies).name).toBe("Chicago Police Department");
    expect(firstOf(y.agencies).n).toBe(12_384);
  });

  it("maps every pay element, leaving out only reimbursements", () => {
    // The raw cache isn't in the repo; check every downloaded pay element only where it is.
    if (existsSync(join(RAW, "totals.json"))) {
      const totals = readJson(
        join(RAW, "totals.json"),
        z.array(z.looseObject({ pay_element: z.string() })),
      );
      for (const t of totals) expect(CHI_PAY_ELEMENTS.has(t.pay_element), t.pay_element).toBe(true);
    }
    const left = [...CHI_PAY_ELEMENTS].filter(([, k]) => k === null).map(([e]) => e);
    expect(left.sort()).toEqual(["EXPENSE REIMBURSEMENT", "MILEAGE", "REQ CERT RENEWAL"]);
    expect(CHI_PAY_ELEMENTS.get("REGULAR SALARY")).toBe("regular");
    expect(CHI_PAY_ELEMENTS.get("OT FLSA")).toBe("overtime");
    expect(CHI_PAY_ELEMENTS.get("PR YR RETRO PEN")).toBe("other");
  });

  it("reads names and schedules", () => {
    expect(stripCode("D57 - Chicago Police Department", "D57")).toBe("Chicago Police Department");
    expect(stripCode("T9161 - POLICE OFFICER", "T9161")).toBe("POLICE OFFICER");
    const roster = {
      byTitle: new Map([
        ["LIBRARY PAGE", { full: 0, part: 136 }],
        ["POOL MOTOR TRUCK DRIVER", { full: 818, part: 129 }],
      ]),
      full: 818,
      part: 265,
    };
    expect(scheduleOf("LIBRARY PAGE", roster)).toBe("part_time");
    expect(scheduleOf("POOL MOTOR TRUCK DRIVER", roster)).toBe("full_time");
    expect(scheduleOf("A TITLE NO LONGER USED", roster)).toBe("other");
  });

  it.runIf(hasRaw(join(RAW, "py2025.csv")))(
    "equals a hand sum of the cached 2025 file",
    async () => {
      const last = new Map<string, number>();
      const paid = new Map<string, number>();
      let totalCents = 0;
      let otCents = 0;
      for await (const r of csvFileRecords(join(RAW, "py2025.csv"))) {
        expect(Object.keys(r).some((k) => /name|^employee$/i.test(k))).toBe(false);
        const kind = CHI_PAY_ELEMENTS.get(must(r.pay_element, "r.pay_element"));
        expect(kind, r.pay_element).not.toBeUndefined();
        if (kind === null) continue;
        const cents = Math.round(Number(r.paid) * 100);
        const id = must(r.employee_dataset_id, "r.employee_dataset_id");
        totalCents += cents;
        if (kind === "overtime") otCents += cents;
        paid.set(id, (paid.get(id) ?? 0) + cents);
        if (kind === "regular") {
          const key = `${id}\t${r.department_code}\t${r.title_code}`;
          last.set(key, (last.get(key) ?? 0) + Math.round(Number(r.paid_last_period) * 100));
        }
      }
      const active = new Set([...last].filter(([, c]) => c > 0).map(([k]) => k.split("\t")[0]));
      const y = lastOf(file.years);
      expect(active.size).toBe(y.headcount);
      expect([...paid.values()].filter((c) => c > 0).length).toBe(y.peoplePaid);
      expect(Math.abs(Math.round(totalCents / 100) - y.wages.total)).toBeLessThanOrEqual(1);
      expect(Math.abs(Math.round(otCents / 100) - y.wages.overtime)).toBeLessThanOrEqual(1);
    },
    60_000,
  );

  it("reconciles with Census's city government in the documented bands, every year", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => r.year)).toEqual(YEARS);
    expect(file.aspepBand).toMatchObject({ min: 0.95, max: 1.1 });
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
      expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
      expect(r.note).toContain("city government employees");
      expect(r.note).not.toContain("state government");
    }
    const wages = file.reconciliation.filter((r) => r.check === "aspep_payroll");
    expect(wages.map((r) => r.year)).toEqual(YEARS);
    for (const r of wages) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(14.4);
      expect(r.ratio).toBeLessThanOrEqual(16.6);
      expect(r.note).toContain("pension");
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
    expect(groups.length).toBeGreaterThan(1000);
    for (const g of groups) expect(g.n, g.name).toBeGreaterThanOrEqual(MIN_GROUP);
    for (const a of L.agencies) expect(a.divisions).toBeNull();
    expect(must(L.otherJobs, "L.otherJobs").groups).toBeGreaterThan(0);
    expect(file.suppression.note).toContain("fewer than 3 people");
    expect(file.gaps.map((g) => g.topic)).toEqual(expect.arrayContaining(["age", "benefits"]));
    expect(file.coverage.excludes.join(" ")).toContain("Chicago Public Schools");
  });

  it("holds no employee names or IDs", () => {
    // The receipts name the ID column (employee_dataset_id) in their queries, never a value of it.
    expect(raw).not.toMatch(/last_name|first_name|"person"/i);
    const keys = new Set<string>();
    const strings: string[] = [];
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      if (typeof v === "string") strings.push(v);
      return v;
    });
    for (const k of ["person", "employee", "employeeDatasetId", "employeeName"])
      expect(keys.has(k)).toBe(false);
    // The City's employee dataset IDs are 14 hexadecimal characters.
    expect(strings.filter((s) => /\b[0-9A-F]{14}\b/.test(s))).toEqual([]);
    expect(strings.filter((s) => /^\d{4,}$/.test(s) && s !== file.placeId)).toEqual([]);
  });

  it("has a source for every receipt and check, records the owner's acceptance, asks for no name", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "1714000.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      if (!r.check.startsWith("aspep")) expect(ids.has(r.sourceId), r.sourceId).toBe(true);
    for (const s of sources) {
      expect(s.terms).toBe(CHI_TERMS);
      expect(s.terms).toContain("accepted by the site owner on December 15, 2026");
    }
    for (const s of sources.filter((x) => x.sha256 !== null)) {
      expect(s.url).toMatch(
        /^https:\/\/data\.cityofchicago\.org\/resource\/(dawh-m56b|xzkq-xp2w)\.(csv|json)\?/,
      );
      const q = decodeURIComponent(s.url);
      // Neither the employee column (ID joined to the name) nor any name is requested.
      expect(q).not.toMatch(/\bemployee\b(?!_dataset_id)|\bname\b/i);
    }
  });
});
