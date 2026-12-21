// Sacramento's checkbook (data/checkbooks/0664000.json): coverage and the sections the Checks Issued
// table cannot give, the service's own totals, the Census and ACFR bands, the name cleaning and
// person checks, and totals recomputed from the cached query results with this file's own reader
// (not the pipeline's). The shared file checks are in data.test.ts.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { classifyName } from "../../pipeline/checkbooks/lib/person.ts";
import { classifyPayee } from "../../pipeline/checkbooks/lib/privacy.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";
import {
  PERSON_DBA_TYPE,
  SAC,
  SAC_ACFR,
  SAC_AGENCY,
  SAC_PRIVACY,
  fiscalMonthRange,
  sacCleanName,
  sacPayeeType,
  yearWhere,
} from "../../pipeline/checkbooks/ca-sacramento/config.ts";
import { sacQueries } from "../../pipeline/checkbooks/ca-sacramento/fetch.ts";
import { PENSION_PAYEE, fiscalMonths } from "../../pipeline/checkbooks/ca-sacramento/run.ts";
import { hasRaw } from "../support/raw.ts";
import { firstOf, lastOf, recordEntry } from "../../shared/must.ts";
import { dateInWords } from "../../shared/months.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const RAW = join(ROOT, SAC.rawDir);
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const sac = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "0664000.json")));
const YEARS = [2023, 2024, 2025, 2026];

/**
 * The service's own count and sum for each fiscal year, read on December 14, 2026: FY2025 was also
 * queried by hand with curl, by check date (Check_Date >= July 1, 2024 and before July 1, 2025) and
 * by EXTRACT month, both giving 42,797 checks and $633,435,937.69.
 */
const SERVICE_TOTALS: Record<number, { checks: number; dollars: number }> = {
  2023: { checks: 42_359, dollars: 525_632_247 },
  2024: { checks: 42_701, dollars: 595_670_637 },
  2025: { checks: 42_797, dollars: 633_435_938 },
  2026: { checks: 43_894, dollars: 692_838_442 },
};

describe("Sacramento", () => {
  it("covers FY2023 to FY2026, July to June, exact to the cent, with no categories", () => {
    expect(sac.placeId).toBe("0664000");
    expect(sac.state).toBe("CA");
    expect(sac.fiscalYearStartMonth).toBe(7);
    expect(sac.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(sac.coverage.missingYears.map((m) => m.fiscalYear)).toEqual([
      2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022,
    ]);
    expect(lastOf(sac.coverage.missingYears).reason).toMatch(/December 9, 2021/);
    expect(sac.coverage.latestCompleteYear).toBe(2026);
    for (const y of sac.years) {
      expect(y.complete).toBe(true);
      expect(y.precision).toBe(1);
      expect(y.label).toBe(
        `City fiscal year ${y.fiscalYear} (July ${y.fiscalYear - 1} to June ${y.fiscalYear})`,
      );
      // No department, fund or account in the table: categories are not reported, one agency row.
      expect(Array.isArray(y.byCategory)).toBe(false);
      expect(!Array.isArray(y.byCategory) && y.byCategory.note).toMatch(/no department, fund/);
      expect(y.receipts.byCategory).toBeUndefined();
      expect(y.byAgency.map((a) => a.name)).toEqual([SAC_AGENCY]);
      expect(firstOf(y.byAgency).amount).toBe(y.total);
      expect("rows" in y.payees).toBe(true);
      expect(y.monthly.kind).toBe("value");
      if (y.monthly.kind === "value")
        expect(y.monthly.months.map((m) => m.month)).toEqual(fiscalMonths(y.fiscalYear));
    }
  });

  it("equals the service's own total every year, and every sum adds up", () => {
    const totals = sac.reconciliation.filter((r) => r.check === "source_total");
    expect(totals.map((r) => r.fiscalYear)).toEqual(YEARS);
    expect(totals.every((r) => r.status === "pass" && r.ours === r.theirs)).toBe(true);
    for (const y of sac.years) {
      expect(y.total, `FY${y.fiscalYear}`).toBe(recordEntry(SERVICE_TOTALS, y.fiscalYear).dollars);
      expect(y.paymentCount, `FY${y.fiscalYear}`).toBe(
        recordEntry(SERVICE_TOTALS, y.fiscalYear).checks,
      );
    }
    const sums = sac.reconciliation.filter((r) =>
      ["category_sum", "agency_sum", "payee_sum", "monthly_sum"].includes(r.check),
    );
    // No category_sum: categories are not reported.
    expect(sums).toHaveLength(3 * YEARS.length);
    expect(sums.every((r) => r.status === "pass")).toBe(true);
  });

  it("sits in its documented bands against Census and the audited governmental funds", () => {
    const census = sac.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual([2023, 2024]);
    expect([sac.coverage.censusRatioBand.min, sac.coverage.censusRatioBand.max]).toEqual([
      0.15, 0.45,
    ]);
    for (const r of census) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThan(0.25);
      expect(r.ratio).toBeLessThan(0.32);
    }
    const acfr = sac.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    expect(acfr.map((r) => r.fiscalYear)).toEqual([2023, 2024, 2025]);
    for (const r of acfr) {
      expect(r.status).toBe("explained");
      expect(r.sourceId).toBe("sacramento-acfr-fy2025");
      expect(r.theirs).toBe(recordEntry(SAC_ACFR.totalExpendituresThousands, r.fiscalYear) * 1000);
      expect(r.ratio).toBeGreaterThan(0.45);
      expect(r.ratio).toBeLessThan(0.6);
    }
  });

  it("says what the table leaves out, with dates in words", () => {
    const text = [...sac.coverage.scope.includes, ...sac.coverage.scope.excludes, ...sac.notes];
    expect(sac.coverage.scope.excludes.join(" ")).toMatch(/Payroll/);
    expect(sac.coverage.scope.excludes.join(" ")).toMatch(/CalPERS/);
    for (const t of [...text, ...sac.years.flatMap((y) => y.notes)])
      expect(t, t).not.toMatch(/\b\d{4}-\d{2}-\d{2}\b/);
    expect(dateInWords("2024-07-01")).toBe("July 1, 2024");
  });

  it("queries one fiscal year at a time, by the month of the check date", () => {
    expect(fiscalMonthRange(2025)).toEqual({ from: 202407, to: 202506 });
    expect(yearWhere(2025)).toBe(
      "EXTRACT(YEAR FROM Check_Date) * 100 + EXTRACT(MONTH FROM Check_Date) BETWEEN 202407 AND 202506",
    );
    const q = sacQueries(2025);
    const params = new URL(q.payees(2)).searchParams;
    expect(params.get("groupByFieldsForStatistics")).toBe("Payee_Name");
    expect(params.get("orderByFields")).toBe("Payee_Name");
    expect(params.get("resultOffset")).toBe("2000");
    expect(params.get("resultRecordCount")).toBe("1000");
    expect(new URL(q.total).searchParams.get("where")).toBe(yearWhere(2025));
    expect(fiscalMonths(2025)[0]).toBe("2024-07");
    expect(fiscalMonths(2025)[11]).toBe("2025-06");
  });
});

describe("Sacramento payee names", () => {
  it("takes off the export's quotes and nothing else", () => {
    expect(sacCleanName('"COUNTY OF SACRAMENTO"')).toBe("COUNTY OF SACRAMENTO");
    expect(sacCleanName('"ALLIANT INSURANCE SERVICES, INC."')).toBe(
      "ALLIANT INSURANCE SERVICES, INC.",
    );
    expect(sacCleanName("  NAPA  AUTO PARTS ")).toBe("NAPA AUTO PARTS");
    expect(sacCleanName('"\\"')).toBe("\\");
  });

  it("reads people as people (invented examples)", () => {
    expect(classifyName(sacCleanName('"QUIMBY, JANE"')).kind).toBe("person");
    expect(classifyName(sacCleanName("JANE QUIMBY")).kind).toBe("person");
    expect(classifyName(sacCleanName("JANE QUIMBY dba QUIMBY PAINTING")).kind).toBe("person");
    // A person's name in the possessive before "dba" is a sole proprietor.
    expect(sacPayeeType("JANE QUIMBY'S dba QUIMBY PAINTING INC.")).toBe(PERSON_DBA_TYPE);
    expect(sacPayeeType('"ROBERT QUIMBY\'S dba QUIMBY HAULING"')).toBe(PERSON_DBA_TYPE);
    expect(sacPayeeType("ACME TOOLS dba ACME")).toBeNull();
    expect(sacPayeeType("QUIMBY PAINTING INC.")).toBeNull();
    const cls = classifyPayee(
      sacCleanName("JANE QUIMBY'S dba QUIMBY PAINTING INC."),
      [PERSON_DBA_TYPE],
      SAC_PRIVACY,
    );
    expect(cls.bucket).toBe("individual");
    // An empty name is withheld.
    expect(classifyPayee(sacCleanName('"\\"'), [], SAC_PRIVACY).bucket).toBe("individual");
  });

  it("names reviewed organizations and public bodies by their review", () => {
    const kind = (name: string) => {
      const c = classifyPayee(sacCleanName(name), [], SAC_PRIVACY);
      return c.bucket === "candidate" && c.verified ? c.kind : c.bucket;
    };
    expect(kind("PG&E")).toBe("organization");
    expect(kind("GOLDEN STATE FIRE APPARATUS")).toBe("organization");
    expect(kind("CDW GOVERNMENT")).toBe("organization");
    expect(kind("SACRAMENTO AREA FLOOD CONTROL")).toBe("government");
    expect(kind("Sacramento Housing & Redevelopment")).toBe("government");
    expect(kind('"COUNTY OF SACRAMENTO"')).toBe("government");
    // Law firms named for a person are not reviewed: held, never listed.
    expect(kind("THE LAW OFFICES OF JANE Q QUIMBY")).not.toBe("organization");
  });

  it("finds CalPERS under its spellings, and not inside other words", () => {
    expect(PENSION_PAYEE.test("CALPERS")).toBe(true);
    expect(PENSION_PAYEE.test("CAL PERS")).toBe(true);
    expect(PENSION_PAYEE.test("CALIFORNIA PUBLIC EMPLOYEES' RETIREMENT SYSTEM")).toBe(true);
    expect(PENSION_PAYEE.test("COOPERATIVE PERSONNEL SERVICES dba")).toBe(false);
  });
});

type Attributes = Record<string, string | number | null>;
const features = (path: string) =>
  ((read(path) as { features?: { attributes: Attributes }[] }).features ?? []).map(
    (f) => f.attributes,
  );
/** Cents from a floating-point sum, by this file's own rounding. */
const cents = (v: string | number | null | undefined) => Math.round(Number(v ?? 0) * 100);

describe.runIf(hasRaw(RAW))("Sacramento raw files", () => {
  it("match the manifest's sha256", async () => {
    const manifest = readJson(
      join(ROOT, "data", "raw-manifests", "checkbooks", "0664000.json"),
      manifestSchema,
    );
    expect(manifest.entries.some((e) => e.path.endsWith(SAC_ACFR.file))).toBe(true);
    for (const e of manifest.entries)
      expect((await hashFile(join(ROOT, e.path))).sha256, e.path).toBe(e.sha256);
  }, 60_000);

  it("recompute each year's total, checks and months from the cached query pages", () => {
    for (const y of sac.years) {
      const dir = join(RAW, `fy${y.fiscalYear}`);
      const pages = readdirSync(dir).filter((f) => /^payees-\d{3}\.json$/.test(f));
      let total = 0;
      let checks = 0;
      const names = new Set<string>();
      for (const p of pages)
        for (const a of features(join(dir, p))) {
          total += cents(a.total);
          checks += Number(a.checks);
          names.add(String(a.Payee_Name));
        }
      expect(Math.round(total / 100), `FY${y.fiscalYear}`).toBe(y.total);
      expect(checks).toBe(y.paymentCount);
      expect(names.size).toBe((read(join(dir, "payee-count.json")) as { count: number }).count);
      const own = firstOf(features(join(dir, "total.json")));
      expect(Number(own.checks)).toBe(checks);
      expect(Math.abs(cents(own.total) - total)).toBeLessThanOrEqual(1);
      const months = features(join(dir, "monthly.json"));
      expect(months.reduce((s, m) => s + cents(m.total), 0)).toBe(total);
      expect(months.map((m) => `${m.EXPR_1}-${String(m.EXPR_2).padStart(2, "0")}`)).toEqual(
        fiscalMonths(y.fiscalYear),
      );
      // Every check date is local midnight in Sacramento (07:00 or 08:00 UTC).
      for (const t of features(join(dir, "times.json")))
        expect(["7:0", "8:0"]).toContain(`${t.EXPR_1}:${t.EXPR_2}`);
    }
  }, 60_000);
});
