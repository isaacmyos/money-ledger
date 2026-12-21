// Massachusetts' checkbook: coverage, category rules on reviewed cases, the independent total, and
// totals recomputed from the cached raw pages (and the ACFR figures from the cached PDF) where they
// exist.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";
import { MA_CATEGORY_RULES, maCodedRow } from "../../pipeline/checkbooks/ma/categories.ts";
import {
  MA_ACFR,
  MA_ACFR_EXPENSES,
  maCleanName,
  maMonth,
  MA_PRIVACY,
} from "../../pipeline/checkbooks/ma/config.ts";
import { classifyPayee } from "../../pipeline/checkbooks/lib/privacy.ts";
import { hasRaw } from "../support/raw.ts";
import { hasCommand } from "../support/commands.ts";
import { itemAt, must } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const ma = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "25.json")));

// Reading and summing the cached raw pages takes several seconds, more when other work shares the
// machine, so these tests get a minute rather than vitest's default five seconds.
describe("Massachusetts", { timeout: 60_000 }, () => {
  it("covers FY2010 to FY2026, to the dollar, with months, categories and payees", () => {
    expect(ma.years.map((y) => y.fiscalYear)).toEqual([...Array(17).keys()].map((i) => 2010 + i));
    expect(ma.coverage.missingYears).toEqual([]);
    for (const y of ma.years) {
      expect(y.precision).toBe(1);
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees && y.payees.rows.length).toBe(100);
      expect(y.monthly.kind).toBe("value");
    }
  });

  it("equals CTHRU's own total, queried separately by payment method, every year", () => {
    const totals = ma.reconciliation.filter((r) => r.check === "source_total");
    expect(totals).toHaveLength(17);
    expect(totals.every((r) => r.status === "pass")).toBe(true);
    // Published totals checked by hand on 2026-12-12 (budget_fiscal_year, sum(amount)).
    const byYear = new Map(ma.years.map((y) => [y.fiscalYear, y.total]));
    expect(byYear.get(2015)).toBe(57_563_805_344);
    expect(byYear.get(2021)).toBe(92_301_035_259);
    expect(byYear.get(2025)).toBe(98_323_326_681);
  });

  it("compares FY2016-FY2025 with the ACFR and FY2012-FY2024 with Census, all explained", () => {
    const acfr = ma.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    expect(acfr.map((r) => r.fiscalYear)).toEqual([...Array(10).keys()].map((i) => 2016 + i));
    for (const r of acfr) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThan(0.95);
      expect(r.ratio).toBeLessThan(1.05);
    }
    const census = ma.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual([...Array(13).keys()].map((i) => 2012 + i));
    expect(census.every((r) => r.status === "explained")).toBe(true);
  });

  it("withholds people every year and lists summary lines as not itemized", () => {
    for (const log of ma.redactionLog.years) {
      const people = log.byReason.find((r) => r.reason === "person_like_name");
      expect(people?.payees ?? 0, `FY${log.fiscalYear}`).toBeGreaterThan(5000);
    }
    for (const y of ma.years) {
      if (!("rows" in y.payees)) continue;
      expect(y.payees.notItemized.labels).toContain("Department summary payroll");
      for (const r of y.payees.rows) expect(r.name).not.toMatch(/SUMMARY|RETIREMENT ALLOWANCE/);
    }
  });

  it("folds department summary lines and places undated lines in a month", () => {
    expect(maCleanName("DPH - SUMMARY PAYROLL")).toBe("Department summary payroll");
    expect(maCleanName("SUMMARY UMASS PAYROLL")).toBe("Department summary payroll");
    expect(maCleanName("EOL - SUMMARY TRUST PAYMENT")).toBe("Department summary trust payments");
    expect(maCleanName("CITY OF  BOSTON")).toBe("CITY OF BOSTON");
    expect(classifyPayee("GIC PAYMENTS", [], MA_PRIVACY).bucket).toBe("not_itemized");
    expect(maMonth(2025, "2024-08", 2)).toBe("2024-08");
    expect(maMonth(2025, "", 1)).toBe("2024-07");
    expect(maMonth(2025, "", 13)).toBe("2025-06");
  });

  const raw = join(ROOT, "data", "raw", "checkbooks", "ma");
  it.runIf(hasRaw(raw))(
    "matches totals recomputed from the cached raw pages, and the manifest",
    async () => {
      const manifest = readJson(
        join(ROOT, "data", "raw-manifests", "checkbooks", "25.json"),
        manifestSchema,
      );
      for (const e of manifest.entries)
        expect((await hashFile(join(ROOT, e.path))).sha256, e.path).toBe(e.sha256);
      // Our own reader: the amount is the second-to-last field of each line, never quoted with
      // commas inside, so it can be cut from the end of the line.
      const sumFile = (path: string) => {
        const lines = readFileSync(path, "utf8").split("\n").slice(1);
        let cents = 0n;
        for (const line of lines) {
          if (line.trim() === "") continue;
          const fields = line.split(",");
          const amount = itemAt(fields, -2).replace(/"/g, "");
          const [whole, frac = ""] = amount.replace("-", "").split(".");
          const c = BigInt(must(whole, "whole")) * 100n + BigInt((frac + "00").slice(0, 2));
          cents += amount.startsWith("-") ? -c : c;
        }
        return cents;
      };
      for (const y of ma.years) {
        const dir = join(raw, `fy${y.fiscalYear}`);
        const files = readdirSync(dir);
        for (const q of ["ledger", "payees", "monthly", "status"]) {
          const cents = files
            .filter((f) => f.startsWith(`${q}-`) && f.endsWith(".csv"))
            .reduce((s, f) => s + sumFile(join(dir, f)), 0n);
          expect(Math.round(Number(cents) / 100), `FY${y.fiscalYear} ${q}`).toBe(y.total);
        }
      }
    },
  );

  const pdf = join(ROOT, MA_ACFR.path);
  it.runIf(hasRaw(pdf) && hasCommand("pdftotext"))(
    "reads the ACFR's ten-year expenses from the cached PDF",
    () => {
      const [first, last] = MA_ACFR.pdfPages.split("–");
      const text = execFileSync(
        "pdftotext",
        ["-f", must(first, "first"), "-l", must(last, "last"), "-layout", pdf, "-"],
        {
          encoding: "utf8",
        },
      );
      expect(text).toContain("Total Commonwealth expenses");
      for (const [fy, thousands] of Object.entries(MA_ACFR_EXPENSES))
        expect(text, `FY${fy}`).toContain(thousands.toLocaleString("en-US"));
    },
  );
});

describe("Massachusetts rules", () => {
  checkRules(MA_CATEGORY_RULES);
  const map = (objectClass: string, objectLabel: string, agency: string, program: string) =>
    mapCategory(MA_CATEGORY_RULES, maCodedRow({ agency, program, objectClass, objectLabel }).row)
      .category;
  const EHS = "EXECUTIVE OFFICE OF HEALTH AND HUMAN SERVICES (EHS)";
  const DOR = "DEPARTMENT OF REVENUE (DOR)";

  it.each([
    [
      "(RR) BENEFIT PROGRAMS",
      "(R10) MEDICAID",
      EHS,
      "(40000500) MANAGED CARE PLAN",
      "medical_care",
    ],
    [
      "(RR) BENEFIT PROGRAMS",
      "(R17) UNEMPLOYMENT BENEFITS",
      "EXECUTIVE OFFICE OF LABOR AND WORKFORCE DEVELOPMENT (EOL)",
      "(70030192) UNEMPLOYMENT TRUST",
      "aid_to_individuals",
    ],
    [
      "(DD) PENSION & INSURANCE RELATED EX",
      "(D04) RETIREMENT ALLOWANCE-TEACHERS",
      "TEACHERS RETIREMENT BOARD (TRB)",
      "(11081020) TEACHER RETIREMENT BD COMM PENSION",
      "pensions",
    ],
    [
      "(DD) PENSION & INSURANCE RELATED EX",
      "(D06) EMPLOYEE HEALTH & LIFE INSURANCE",
      "GROUP INSURANCE COMMISSION (GIC)",
      "(11085200) GROUP INSURANCE PREMIUM AND PLAN COSTS",
      "insurance_and_claims",
    ],
    [
      "(PP) STATE AID/POL SUB",
      "(P04) CHERRY SHEET DISTRIBUTIONS",
      DOR,
      "(70610008) REIMBURSEMENT OF SCHOOL AID TO CITIES",
      "aid_to_schools",
    ],
    [
      "(PP) STATE AID/POL SUB",
      "(P04) CHERRY SHEET DISTRIBUTIONS",
      DOR,
      "(12332350) UNRESTRICTED GENERAL GOVERNMENT LOCAL AID",
      "aid_to_local_governments",
    ],
    [
      "(PP) STATE AID/POL SUB",
      "(P01) GRANTS TO PUBLIC ENTITIES",
      "OFFICE OF THE STATE TREASURER (TRE)",
      "(06107220) SCHOOL MODERNIZATION & RECONSTRUCTION",
      "aid_to_schools",
    ],
    [
      "(PP) STATE AID/POL SUB",
      "(P01) GRANTS TO PUBLIC ENTITIES",
      "DEPARTMENT OF ELEMENTARY & SECONDARY EDUCATION (DOE)",
      "(70431001) TITLE I GRANTS TO LOCAL EDUC AGENCIES",
      "aid_to_schools",
    ],
    [
      "(PP) STATE AID/POL SUB",
      "(P06) OTHER FINANCIAL ASSISTANCE TO STATE AUTHORITIES",
      "OFFICE OF THE STATE TREASURER (TRE)",
      "(60059987) MBTA STATE & LOCAL CONTRIBUTION PAYMENT",
      "aid_to_local_governments",
    ],
    [
      "(PP) STATE AID/POL SUB",
      "(P06) OTHER FINANCIAL ASSISTANCE TO STATE AUTHORITIES",
      "EXECUTIVE OFFICE FOR ADMINISTRATION AND FINANCE (ANF)",
      "(15995819) COMMONWEALTH CARE TRUST FUND",
      "medical_care",
    ],
    [
      "(PP) STATE AID/POL SUB",
      "(PP1) GRANTS TO NON-PUBLIC ENTITIES",
      "DEPARTMENT OF ENERGY RESOURCES (ENE)",
      "(20000113) REGIONAL GREENHOUSE GAS INITIATIVE AUCTION",
      "grants_to_organizations",
    ],
    [
      "(MM) PURCHASED CLIENT/PROGRAM SVCS",
      "(MM3) PURCH.H&SS FOR CLIT.MED/HC REL",
      "DEPARTMENT OF DEVELOPMENTAL SERVICES (DMR)",
      "(59202000) RESIDENTIAL AND DAY COMPONENT",
      "aid_to_individuals",
    ],
    [
      "(AA) REGULAR EMPLOYEE COMPENSATION",
      "(A01) SALARIES: INCLUSIVE",
      "DEPARTMENT OF PUBLIC HEALTH (DPH)",
      "(45100600) ENVIRONMENTAL HEALTH SERVICES",
      "agency_operations",
    ],
    [
      "(SS) DEBT PAYMENT",
      "(S01) BOND REDEMPTION (PRINCIPAL)",
      "OFFICE OF THE STATE TREASURER (TRE)",
      "(07519999) DEBT SERVICE",
      "debt_payments",
    ],
    [
      "(NN) INFRASTRUCTURE:",
      "(N21) HIGHWAY HORIZONTAL/LATERAL CONSTRUCTION",
      "MASSACHUSETTS DEPARTMENT OF TRANSPORTATION (DOT)",
      "(60001001) HIGHWAYS",
      "construction",
    ],
    [
      "(NN) INFRASTRUCTURE:",
      "(N80) SNOW AND ICE HIRED EQUIPMENT AND REMOVAL",
      "MASSACHUSETTS DEPARTMENT OF TRANSPORTATION (DOT)",
      "(60000102) SNOW AND ICE",
      "agency_operations",
    ],
    [
      "(UU) IT NON-PAYROLL EXPENSES",
      "(U11) INFORMATION TECHNOLOGY (IT) CONTRACT SERVICES",
      EHS,
      "(40001700) HEALTH AND HUMAN SERVICES INFORMATION TECHNOLOGY",
      "contractors_and_it",
    ],
    [
      "(HH) CONSULTANT SVCS (TO DEPTS)",
      "(H19) MANAGEMENT CONSULTANTS",
      EHS,
      "(40000300) EXECUTIVE OFFICE OF HEALTH AND HUMAN SERVICES",
      "contractors_and_it",
    ],
    [
      "(RR) BENEFIT PROGRAMS",
      "(R87) CASH WITH CAMPUS",
      "UNIVERSITY OF MASSACHUSETTS SYSTEM (UMS)",
      "(70100001) UMASS TRUST",
      "higher_education",
    ],
    [
      "(TT) LOANS AND SPECIAL PAYMENTS",
      "(T05) INITIAL PAYMENT OF PRIZES TO AWARDEES",
      "LOTTERY AND GAMING COMMISSION (LOT)",
      "(06407001) BALANCE, JULY 1",
      "other",
    ],
    [
      "(DD) PENSION & INSURANCE RELATED EX",
      "(D09) FRINGE BENEFIT COST RECOUPMENT",
      "UNIVERSITY OF MASSACHUSETTS SYSTEM (UMS)",
      "(70100001) UMASS TRUST",
      "transfers_within_government",
    ],
    [
      "(TT) LOANS AND SPECIAL PAYMENTS",
      "(T90) OPERATING TRANSFER",
      "OFFICE OF THE COMPTROLLER (CTR)",
      "(17000000) TRANSFER",
      "transfers_within_government",
    ],
    [
      "(RR) BENEFIT PROGRAMS",
      "(R24) PUBLIC COUNSEL",
      "COMMITTEE FOR PUBLIC COUNSEL SERVICES (CPC)",
      "(03211510) COMPENSATION OF PRIVATE COUNSEL",
      "contractors_and_it",
    ],
  ])("maps %s %s (%s, %s) to %s", (objectClass, objectLabel, agency, program, expected) => {
    expect(map(objectClass, objectLabel, agency, program)).toBe(expected);
  });
});
