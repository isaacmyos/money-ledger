// Maryland's checkbook: coverage, category rules on reviewed cases, the independent total, the
// privacy handling of joint payee names, and totals recomputed from the cached raw pages (and the
// ACFR figures from the cached PDF) where they exist.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { classifyPayee } from "../../pipeline/checkbooks/lib/privacy.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";
import {
  MD_CATEGORY_RULES,
  mdCodedRow,
  mdPayeeGroup,
} from "../../pipeline/checkbooks/md/categories.ts";
import {
  MD_ACFR,
  MD_ACFR_EXPENSES,
  MD_PRIVACY,
  mdAgencyName,
  mdCleanName,
} from "../../pipeline/checkbooks/md/config.ts";
import { hasRaw } from "../support/raw.ts";
import { hasCommand } from "../support/commands.ts";
import { capture, must } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const md = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "24.json")));
const YEARS = [...Array(19).keys()].map((i) => 2008 + i);

describe("Maryland", () => {
  it("covers FY2008 to FY2026, to the dollar, with categories and payees but no months", () => {
    expect(md.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(md.coverage.missingYears).toEqual([]);
    for (const y of md.years) {
      expect(y.precision).toBe(1);
      expect(y.paymentCount).toBeNull();
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees && y.payees.rows.length).toBe(100);
      expect(y.monthly.kind).toBe("not_reported");
      expect(y.monthly.kind === "not_reported" && y.monthly.note).toMatch(/fiscal period 1/);
    }
  });

  it("equals the dataset's own yearly total, queried separately, every year", () => {
    const totals = md.reconciliation.filter((r) => r.check === "source_total");
    expect(totals.map((r) => r.fiscalYear)).toEqual(YEARS);
    expect(totals.every((r) => r.status === "pass")).toBe(true);
    // Published totals checked by hand on 2026-12-12 (fiscal_year, sum(amount)).
    const byYear = new Map(md.years.map((y) => [y.fiscalYear, y.total]));
    expect(byYear.get(2008)).toBe(19_879_214_691);
    expect(byYear.get(2015)).toBe(27_191_588_192);
    expect(byYear.get(2021)).toBe(34_670_078_096);
    expect(byYear.get(2025)).toBe(43_703_480_470);
  });

  it("compares FY2016-FY2025 with the ACFR and FY2012-FY2024 with Census, all explained", () => {
    const acfr = md.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    expect(acfr.map((r) => r.fiscalYear)).toEqual([...Array(10).keys()].map((i) => 2016 + i));
    for (const r of acfr) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThan(0.7);
      expect(r.ratio).toBeLessThan(0.82);
    }
    const census = md.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual([...Array(13).keys()].map((i) => 2012 + i));
    for (const r of census) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThan(0.64);
      expect(r.ratio).toBeLessThan(0.76);
    }
  });

  it("withholds people every year", () => {
    for (const log of md.redactionLog.years) {
      const people = log.byReason.find((r) => r.reason === "person_like_name");
      expect(people?.payees ?? 0, `FY${log.fiscalYear}`).toBeGreaterThan(1000);
    }
  });

  it("counts a payee recorded with a person as that person", () => {
    expect(mdCleanName("ELLA D BROWN/ALL STATE RENOVATIONS & NEW HOMES")).toBe("ELLA D BROWN");
    expect(mdCleanName("CASSANDRA JOHNSON/AFFORDABLE HOME IMPROVEMENTS LLC")).toBe(
      "CASSANDRA JOHNSON",
    );
    expect(mdCleanName("GILL-SIMPSON/ARINC JV")).toBe("GILL-SIMPSON/ARINC JV");
    expect(mdCleanName("ANNE  ARUNDEL COUNTY")).toBe("ANNE ARUNDEL COUNTY");
    const joint = mdCleanName("CASSANDRA JOHNSON/AFFORDABLE HOME IMPROVEMENTS LLC");
    expect(classifyPayee(joint, [], MD_PRIVACY).bucket).toBe("individual");
    expect(classifyPayee("WMATA", [], MD_PRIVACY)).toMatchObject({
      bucket: "candidate",
      kind: "government",
      verified: true,
    });
  });

  it("names agencies readably and keeps the state's spellings", () => {
    expect(mdAgencyName("MARYLAND DEPARTMENT OF HEALTH, MDH")).toBe(
      "Maryland Department of Health",
    );
    expect(mdAgencyName("DEPARTMENT OF NATURAL RESOURCES-CAPITAL")).toBe(
      "Department of Natural Resources (Capital)",
    );
    expect(mdAgencyName("STATE HIGHWAY ADMIN")).toBe("State Highway Administration");
    const fy2023 = must(
      md.years.find((y) => y.fiscalYear === 2023),
      "md.years.find(…)",
    );
    const health = must(
      fy2023.byAgency.find((a) => a.name === "Maryland Department of Health"),
      "fy2023.byAgency.find(…)",
    );
    expect(health.originalNames).toEqual(
      expect.arrayContaining([
        "MARYLAND DEPARTMENT OF HEALTH",
        "MARYLAND DEPARTMENT OF HEALTH, MDH",
      ]),
    );
  });

  const raw = join(ROOT, "data", "raw", "checkbooks", "md");
  it.runIf(hasRaw(raw))(
    "matches totals recomputed from the cached raw pages, and the manifest",
    async () => {
      const manifest = readJson(
        join(ROOT, "data", "raw-manifests", "checkbooks", "24.json"),
        manifestSchema,
      );
      for (const e of manifest.entries)
        expect((await hashFile(join(ROOT, e.path))).sha256, e.path).toBe(e.sha256);
      // Our own reader: every query ends each line with "<amount>","<rows>".
      const sumFile = (path: string) => {
        let cents = 0n;
        for (const line of readFileSync(path, "utf8").split("\n").slice(1)) {
          if (line.trim() === "") continue;
          const m = /"(\d+)(?:\.(\d+))?","\d+"$/.exec(line);
          if (!m) throw new Error(`${path}: unexpected line ${line}`);
          cents += BigInt(capture(m, 1)) * 100n + BigInt(((m[2] ?? "") + "00").slice(0, 2));
        }
        return cents;
      };
      for (const y of md.years) {
        const dir = join(raw, `fy${y.fiscalYear}`);
        const files = readdirSync(dir);
        for (const q of ["ledger", "payees", "total"]) {
          const cents = files
            .filter((f) => f.startsWith(`${q}-`) && f.endsWith(".csv"))
            .reduce((s, f) => s + sumFile(join(dir, f)), 0n);
          expect(Math.round(Number(cents) / 100), `FY${y.fiscalYear} ${q}`).toBe(y.total);
        }
      }
    },
  );

  const pdf = join(ROOT, MD_ACFR.path);
  it.runIf(hasRaw(pdf) && hasCommand("pdftotext"))(
    "reads the ACFR's ten-year governmental expenses from the cached PDF",
    () => {
      const text = execFileSync(
        "pdftotext",
        ["-f", MD_ACFR.pdfPage, "-l", MD_ACFR.pdfPage, "-layout", pdf, "-"],
        { encoding: "utf8" },
      );
      expect(text).toContain("Changes in Net Position");
      const line = must(
        text.split("\n").find((l) => /^\s*Expenses \.+/.test(l)),
        "text.split('\n').find(…)",
      );
      const values = [...line.matchAll(/[\d,]{6,}/g)].map((m) => Number(m[0].replace(/,/g, "")));
      expect(values).toEqual(
        Object.entries(MD_ACFR_EXPENSES)
          .sort((a, b) => Number(b[0]) - Number(a[0]))
          .map(([, v]) => v),
      );
    },
  );
});

describe("Maryland rules", () => {
  checkRules(MD_CATEGORY_RULES);
  const map = (agency: string, agencyCode: string, vendor: string) =>
    mapCategory(MD_CATEGORY_RULES, mdCodedRow({ agency, agencyCode, vendor }).row);

  // Checked by hand against the agencies' budget codes and what each payee is, 2026-12-12.
  it.each([
    ["MARYLAND DEPARTMENT OF HEALTH", "M00", "PRIORITY PARTNERS MCO", "medical_care"],
    ["DHMH-GENERAL ACCOUNTING", "Vendor Payment", "THE JOHNS HOPKINS HOSPITAL INC", "medical_care"],
    [
      "MARYLAND DEPARTMENT OF HEALTH",
      "M00",
      "CENTER FOR MEDICARE & MEDICAID SERVICES",
      "medical_care",
    ],
    [
      "MARYLAND DEPARTMENT OF HEALTH",
      "M00",
      "PRINCE GEORGE'S COUNTY HEALTH DEPARTMENT",
      "aid_to_local_governments",
    ],
    [
      "MARYLAND DEPARTMENT OF HEALTH, MDH",
      "610",
      "WHITING TURNER CONTRACTING COMPANY",
      "construction",
    ],
    ["MARYLAND HEALTH BENEFIT EXCHANGE", "D78", "CAREFIRST BLUECHOICE INC", "medical_care"],
    ["MARYLAND HEALTH BENEFIT EXCHANGE", "D78", "DELOITTE CONSULTING LLP", "contractors_and_it"],
    [
      "STATE DEPARTMENT OF EDUCATION",
      "R00",
      "BOARD OF EDUCATION OF PRINCE GEORGES COUNTY MD",
      "aid_to_schools",
    ],
    ["MARYLAND STATE DEPARTMENT OF EDUCATION", "Vendor Payment", "HCPPS", "aid_to_schools"],
    ["STATE DEPARTMENT OF EDUCATION", "R00", "MOUNT RAINIER POLICE DEPARTMENT", "aid_to_schools"],
    ["STATE DEPARTMENT OF EDUCATION", "R00", "MD ST RETIREMENT WORKING FUND", "pensions"],
    ["STATE DEPARTMENT OF EDUCATION", "R00", "KINDER CARE", "aid_to_individuals"],
    ["STATE DEPARTMENT OF EDUCATION", "R00", "NCS PEARSON INC", "contractors_and_it"],
    [
      "STATE DEPARTMENT OF EDUCATION",
      "R00",
      "MARYLAND FAMILY NETWORK INC",
      "grants_to_organizations",
    ],
    [
      "IAC ON SCHOOL CONSTRUCTION - CAPITAL",
      "614",
      "BOARD OF EDUCATION OF CECIL COUNTY",
      "aid_to_schools",
    ],
    ["REDEMPTION AND INTEREST ON STATE BONDS", "X00", "DEPOSITORY TRUST COMPANY", "debt_payments"],
    ["MDOT THE SECRETARY'S OFFICE", "J01", "DEPOSITORY TRUST COMPANY", "debt_payments"],
    ["MDOT THE SECRETARY'S OFFICE", "J01", "WMATA", "aid_to_local_governments"],
    ["STATE HIGHWAY ADMIN", "J02", "ALLAN MYERS MD INC", "construction"],
    [
      "STATE HIGHWAY ADMIN",
      "J02",
      "BALTIMORE CITY DIRECTOR OF FINANCE",
      "aid_to_local_governments",
    ],
    [
      "MARYLAND TRANSPORTATION AUTHORITY",
      "J11",
      "STATE HIGHWAY ADMINISTRATION",
      "transfers_within_government",
    ],
    ["MARYLAND TRANSIT ADMINISTRATION", "J05", "MV TRANSPORTATION INC", "contractors_and_it"],
    ["MARYLAND TRANSIT ADMINISTRATION", "J05", "PURPLE LINE TRANSIT PARTNERS", "construction"],
    ["MARYLAND TRANSIT ADMINISTRATION", "J05", "CAREFIRST OF MARYLAND INC", "insurance_and_claims"],
    ["MARYLAND HIGHER EDUCATION COMMISSION", "R62", "MONTGOMERY COLLEGE", "higher_education"],
    [
      "DEPT OF HOUSING & COMMUNITY DEVELOPMENT",
      "S00",
      "ROCK CREEK PRESERVATION LLC",
      "grants_to_organizations",
    ],
    ["DEPARTMENT OF HUMAN SERVICES", "N00", "BALTIMORE GAS & ELECTRIC", "aid_to_individuals"],
    ["DEPARTMENT OF HUMAN SERVICES", "N00", "SECOND FAMILY INC", "aid_to_individuals"],
    ["COMPTROLLER OF MARYLAND", "E00", "US BANK CORPORATE PAYMENT SYSTEMS", "agency_operations"],
    ["DEPARTMENT OF GENERAL SERVICES- CAPITAL", "602", "THE CHRISTMAN COMPANY", "construction"],
    [
      "PAYMENTS TO CIVIL DIVISIONS OF THE STATE",
      "A15",
      "BALTIMORE CITY DIRECTOR OF FINANCE",
      "aid_to_local_governments",
    ],
    [
      "DEPT OF PUBLIC SAFETY & CORRECTIONAL SVC",
      "Q00",
      "CENTURION OF MARYLAND LLC",
      "contractors_and_it",
    ],
    ["DEPT OF PUBLIC SAFETY & CORRECTIONAL SVC", "Q00", "SYSCO BALTIMORE LLC", "agency_operations"],
    ["STATE TREASURER'S OFFICE", "E20", "AON RISK SERVICES COMPANIES INC", "insurance_and_claims"],
    ["MARYLAND STADIUM AUTHORITY", "D28", "ZB NATIONAL ASSOCIATION", "debt_payments"],
  ])("%s %s %s → %s", (agency, code, vendor, category) => {
    expect(map(agency, code, vendor).category).toBe(category);
  });

  it("reads payee kinds from names", () => {
    expect(mdPayeeGroup("BALTIMORE COUNTY MARYLAND")).toBe("local_government");
    expect(mdPayeeGroup("HARFORD COUNTY CHAMBER OF COMMERCE INC")).not.toBe("local_government");
    expect(mdPayeeGroup("COMMUNITY COLLEGE OF BALTIMORE COUNTY")).toBe("college");
    expect(mdPayeeGroup("BALTIMORE CITY PUBLIC SCHOOLS")).toBe("school_system");
    expect(mdPayeeGroup("MICHAEL J. HARRIS")).toBe("person");
  });
});
