// Oklahoma's payroll file (data/payroll/40.json): it validates, every reconciliation check holds,
// the latest year's headline figures equal sums done by hand from the cached person list, it
// reconciles with Census's survey in the documented band, the queries never ask the portal for a
// name, the completeness rule holds back what it should, and the file holds aggregates only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  OK_CATEGORIES,
  OK_PAY_TYPES,
  OK_PUBLISHED,
  OK_YEARS,
} from "../../pipeline/payroll/ok/config.ts";
import {
  monthsSql,
  panelSql,
  peopleSql,
  personPath,
  personSql,
  SALT_PLACEHOLDER,
  sqlUrl,
} from "../../pipeline/payroll/ok/fetch.ts";
import {
  agencyCode,
  parsePersonRow,
  primaryCategory,
  type PanelRow,
} from "../../pipeline/payroll/ok/read.ts";
import { completeness } from "../../pipeline/payroll/ok/run.ts";
import {
  MIN_GROUP,
  SALARY_BINS,
  TENURE_BINS,
  validatePayrollFile,
  type PayrollFile,
} from "../../schema/payroll.ts";
import { validateSources } from "../../schema/validate.ts";
import { hasRaw } from "../support/raw.ts";
import { firstOf, itemAt, lastOf, must } from "../../shared/must.ts";
import { z } from "zod";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { parseJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const raw = readFileSync(join(ROOT, "data", "payroll", "40.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/40.json");
const YEARS = [2026];
const pages = (fy: number) =>
  Array.from({ length: 10 }, (_, i) => join(ROOT, personPath(fy, i))).filter((p) => hasRaw(p));

describe("Oklahoma payroll", () => {
  it("publishes fiscal 2026 (July to June), counting June 30; earlier complete years wait", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect(OK_PUBLISHED).toEqual(YEARS);
    // Complete, but from before the files listed fewer university staff.
    expect(OK_YEARS.filter((y) => y.status === "scope").map((y) => y.fy)).toEqual([
      2015, 2018, 2021,
    ]);
    expect(file.yearBasis).toEqual({ kind: "fiscal", startMonth: 7 });
    expect(file.kind).toBe("state");
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    for (const y of file.years) {
      expect(y.headcountDate).toBe(`${y.year}-06-30`);
      expect(y.periodStart).toBe(`${y.year - 1}-07-01`);
      expect(y.label).toMatch(/^fiscal \d{4} \(July \d{4} to June \d{4}\)$/);
    }
    // Every year read covers twelve report months, once each.
    for (const y of OK_YEARS) expect(y.tables.flatMap((t) => t.months)).toHaveLength(12);
  });

  it("declares what the files don't publish, and names the job level for what it is", () => {
    expect(file.fields).toEqual({
      payRates: false,
      hireDates: false,
      schedule: { kind: "none" },
      temporary: false,
      wages: true,
      payTypes: true,
      headcount: { kind: "date" },
    });
    expect(file.labels.job).toEqual({ one: "pay account", many: "pay accounts" });
    for (const y of file.years) {
      expect(y.fullTimeSalary).toBeNull();
      expect(y.temporary).toBe(0);
      expect(y.wages.overtime).toBeGreaterThan(0);
      expect(y.wages.other).toBeGreaterThan(0);
    }
    expect(file.latest.place.averageTenure).toBeNull();
    const names = new Set(OK_CATEGORIES.map((c) => c.name));
    for (const j of file.latest.jobs) expect(names.has(j.name), j.name).toBe(true);
    for (const a of file.latest.agencies) expect(a.divisions).toBeNull();
  });

  it("passes every check: wage split, the portal's own sums, agencies add up", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    for (const check of ["wage_split", "source_total", "tree_sum"] as const) {
      expect(
        file.reconciliation.filter((r) => r.check === check && r.status === "pass"),
      ).toHaveLength(1);
      const years = file.reconciliation.filter((r) => r.check === check).map((r) => r.year);
      expect(years, check).toEqual(YEARS);
    }
  });

  it("has the fiscal 2026 headline figures", () => {
    const y = lastOf(file.years);
    expect(y.headcount).toBe(64_493);
    expect(y.peoplePaid).toBe(86_217);
    expect(y.wages).toEqual({
      total: 4_413_388_607,
      regular: 4_249_482_215,
      overtime: 76_195_122,
      other: 87_711_270,
    });
    expect(y.medianWagesPaid).toBe(45_200);
    const L = file.latest;
    expect(L.agencies.length).toBe(143);
    expect(firstOf(L.agencies).name).toBe("OKLAHOMA STATE UNIVERSITY");
    expect(firstOf(L.agencies).code).toBe("01000");
    expect(firstOf(L.agencies).n).toBe(6_879);
  });

  it.runIf(pages(2026).length > 0)(
    "recounts fiscal 2026 from the cached person list",
    () => {
      let headcount = 0;
      let paid = 0;
      const sum = { regular: 0, overtime: 0, other: 0 };
      const keys = new Set<string>();
      for (const p of pages(2026)) {
        const text = readFileSync(p, "utf8");
        // The portal echoes the query; the cached copy has the salt masked.
        expect(text).not.toMatch(/'[0-9a-f]{32}'/);
        expect(text).toContain("'SALT'");
        const body = parseJson(
          text,
          z.looseObject({
            result: z.looseObject({ records: z.array(z.looseObject({ v: z.string() })) }),
          }),
          p,
        );
        for (const { v } of body.result.records) {
          // Each row: a 16-digit hash, an agency number and sums; nothing else.
          expect(v).toMatch(/^[0-9a-f]{16},\d{1,5}(,-?\d+(\.\d+)?){14}$/);
          const c = v.split(",");
          const cents = c.slice(2).map((x) => Math.round(Number(x) * 100));
          sum.regular += firstOf(cents);
          sum.overtime += itemAt(cents, 1);
          sum.other += itemAt(cents, 2);
          if (firstOf(cents) + itemAt(cents, 1) + itemAt(cents, 2) > 0) paid++;
          if (itemAt(cents, 4) > 0) headcount++;
          keys.add(`${c[0]}|${agencyCode(itemAt(c, 1))}`);
        }
      }
      const y = lastOf(file.years);
      expect(Math.round(sum.regular / 100)).toBe(y.wages.regular);
      expect(Math.round(sum.overtime / 100)).toBe(y.wages.overtime);
      expect(Math.round(sum.other / 100)).toBe(y.wages.other);
      expect(headcount).toBe(y.headcount);
      expect(paid).toBe(y.peoplePaid);
      expect(keys.size).toBe(86_280);
    },
    60_000,
  );

  it("never asks the portal for a name: names are hashed with a salt inside the query", () => {
    const y = must(
      OK_YEARS.find((x) => x.fy === 2026),
      "OK_YEARS.find(…)",
    );
    const person = personSql(y, "0123456789abcdef", 0);
    // The answer is one text value per row: the key, the agency and sums.
    expect(person).toMatch(
      /^SELECT concat_ws\(',',k,a,s0,s1,s2,s3,s4,s5,s6,s7,s8,s9,s10,s11,s12,s13\) v FROM /,
    );
    expect(person).toContain("left(md5(concat_ws('|','0123456789abcdef',l,f,m)),16) k");
    // The masked form, kept in the manifest, carries no salt.
    expect(personSql(y, SALT_PLACEHOLDER, 0)).not.toContain("0123456789abcdef");
    for (const sql of [monthsSql(y), panelSql(y), peopleSql(y)])
      expect(sql).toMatch(/^SELECT (t,r|mo,a,ac|mo,a),count\(\*\) n/);
    // Every query fits under the host's URL limit.
    for (const x of OK_YEARS)
      for (const sql of [monthsSql(x), panelSql(x), peopleSql(x), personSql(x, "f".repeat(32), 3)])
        expect(sqlUrl(sql).length).toBeLessThan(7_500);
  });

  it("reads agency numbers, rows and pay accounts the way the files write them", () => {
    expect(agencyCode("1000")).toBe("01000");
    expect(agencyCode('"01000"')).toBe("01000");
    expect(() => agencyCode("OSU")).toThrow(/agency number/);
    const row = parsePersonRow("0123456789abcdef,76000,100.5,2,3.25,0,50,0,0,0,0,0,90.5,10,0,0");
    expect(row).toMatchObject({ agency: "76000", regular: 10_050, overtime: 200, other: 325 });
    expect(primaryCategory(row.byAccount)).toBe("Sals-H.Ed Prof.(Non-Teach) Pay");
    expect(() => parsePersonRow("SMITH J,76000,1")).toThrow();
    // Every account the published years hold is mapped; the overtime account is overtime.
    expect(OK_PAY_TYPES["511270"]).toBe("overtime");
    expect(OK_PAY_TYPES["511110"]).toBe("regular");
    expect(OK_PAY_TYPES["585110"]).toBeNull();
  });

  it("holds back a year with a missing agency-month, and passes one without", () => {
    const row = (month: number, agency: string, dollars: number): PanelRow => ({
      month,
      agency,
      agencyName: agency === "01000" ? "OKLAHOMA STATE UNIVERSITY" : "GOVERNOR",
      account: "511110",
      accountName: "Sals-Regular Pay",
      lines: 10,
      cents: dollars * 100,
    });
    const full = Array.from({ length: 12 }, (_, m) => [
      row(m, "01000", 40e6),
      row(m, "30500", 2e5),
    ]).flat();
    expect(completeness(2026, full).passes).toBe(true);
    const hole = full.filter((r) => !(r.agency === "01000" && r.month === 4));
    const c = completeness(2026, hole);
    expect(c.passes).toBe(false);
    expect(c.missing.map((m) => m.month)).toEqual([4]);
    const noJune = full.filter((r) => !(r.agency === "01000" && r.month === 11));
    expect(completeness(2026, noJune).juneMissing.map((a) => a.agency)).toEqual(["01000"]);
    // An agency that ends during the year (merged or abolished) isn't missing.
    const ends = full.filter((r) => !(r.agency === "01000" && r.month >= 6));
    expect(completeness(2026, ends).missing).toEqual([]);
  });

  it("reconciles with Census's latest state government count in the documented band", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => [r.year, r.theirs])).toEqual([[2026, 80_238]]);
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBe(0.8038);
      expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
      expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
      expect(r.note).toContain("state government employees in March 2025, Census's latest survey");
    }
    expect(file.aspepBand).toMatchObject({ min: 0.74, max: 0.88 });
    const wages = file.reconciliation.filter((r) => r.check === "aspep_payroll");
    expect(wages.map((r) => r.ratio)).toEqual([11.6872]);
    expect(wages.every((r) => r.status === "explained")).toBe(true);
    const notes = file.notes.join(" ");
    expect(notes).toContain("the layer shows fiscal 2026 alone");
    expect(notes).toContain("0.88 to 0.93 times Census's count for the same March");
    expect(notes).toContain("Fiscal 2022 is held back");
    expect(notes).toContain("Fiscal 2025 is held back");
    expect(notes).toContain("no year mixes the two");
  });

  it("lists no group under the suppression size, and says so", () => {
    const L = file.latest;
    const groups = [
      ...L.agencies,
      ...L.jobs,
      ...L.agencies.flatMap((a) => a.jobs),
      ...file.years.flatMap((y) => y.agencies),
    ];
    expect(groups.length).toBeGreaterThan(500);
    for (const g of groups) expect(g.n, g.name).toBeGreaterThanOrEqual(MIN_GROUP);
    expect(must(L.otherAgencies, "L.otherAgencies").groups).toBeGreaterThan(0);
    expect(file.suppression.note).toContain("fewer than 3 people");
    expect(file.suppression.note).toContain("Pay accounts and agencies");
    expect(file.gaps.map((g) => g.topic)).toEqual(
      expect.arrayContaining(["age", "benefits", "hours", "demographics"]),
    );
  });

  it("holds no employee names or IDs", () => {
    expect(raw).not.toMatch(/"\d{7,}"/);
    expect(raw).not.toMatch(/"[A-Z'-]+, [A-Z'-]+"/);
    expect(raw).not.toMatch(/[0-9a-f]{16}/);
    const keys = new Set<string>();
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      return v;
    });
    for (const k of ["person", "key", "employee", "last", "LAST_NAME", "name_hash"])
      expect(keys.has(k)).toBe(false);
    // The manifest records the person lists' queries with the salt masked.
    const manifest = readFileSync(
      join(ROOT, "data", "raw-manifests", "payroll", "40.json"),
      "utf8",
    );
    const urls = parseJson(manifest, manifestSchema, "payroll/40.json").entries;
    const persons = urls.filter((e) => e.path.includes("/persons-"));
    expect(persons.length).toBeGreaterThan(0);
    for (const e of persons)
      expect(decodeURIComponent(e.url.replace(/\+/g, " "))).toContain("'SALT'");
  });

  it("has a source for every receipt and check, and records the route and terms", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "40.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      expect(ids.has(r.sourceId) || r.sourceId.startsWith("workforce-")).toBe(true);
    for (const s of sources) {
      expect(s.terms).toContain("datastore_search_sql");
      expect(s.terms).toContain("no name was downloaded");
    }
    expect(sources.map((s) => s.id)).toEqual(["payroll-ok-fy2026", "payroll-ok-page"]);
    expect(
      must(
        sources.find((s) => s.id === "payroll-ok-page"),
        "sources.find(…)",
      ).terms,
    ).toContain("Creative Commons Attribution");
    expect(
      must(
        sources.find((s) => s.id === "payroll-ok-fy2026"),
        "sources.find(…)",
      ).terms,
    ).toContain("lists no license");
  });
});
