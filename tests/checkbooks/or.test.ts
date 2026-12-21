// Oregon's checkbook: coverage, category rules on reviewed cases, the independent totals, the ACFR
// figures re-read from the cached PDF, and totals recomputed from the cached raw pages where they
// exist.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { csvFileRecords } from "../../pipeline/checkbooks/lib/csv-stream.ts";
import { OR_CATEGORY_RULES, orCodedRow } from "../../pipeline/checkbooks/or/categories.ts";
import { OR_ACFR, OR_ACFR_EXPENSES } from "../../pipeline/checkbooks/or/config.ts";
import { hasRaw } from "../support/raw.ts";
import { hasCommand } from "../support/commands.ts";
import { firstOf, itemAt, must, recordEntry } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const or = validateCheckbookFile(
  JSON.parse(readFileSync(join(ROOT, "data", "checkbooks", "41.json"), "utf8")),
);
const YEARS = Array.from({ length: 13 }, (_, i) => 2014 + i);

describe("Oregon", () => {
  it("covers FY2014 to FY2026, to the dollar, with no months or payment counts", () => {
    expect(or.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(or.coverage.missingYears).toEqual([]);
    expect(or.coverage.latestCompleteYear).toBe(2026);
    for (const y of or.years) {
      expect(y.complete).toBe(true);
      expect(y.precision).toBe(1);
      expect(y.paymentCount).toBeNull();
      expect(y.monthly.kind).toBe("not_reported");
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees && y.payees.rows.length).toBe(100);
    }
  });

  it("matches the source's own total every year and explains every comparison", () => {
    const of = (check: string) => or.reconciliation.filter((r) => r.check === check);
    expect(of("source_total").map((r) => r.fiscalYear)).toEqual(YEARS);
    expect(of("source_total").every((r) => r.status === "pass")).toBe(true);
    expect(of("census_ratio").map((r) => r.fiscalYear)).toEqual(YEARS.slice(0, 11));
    expect(of("state_ledger_ratio").map((r) => r.fiscalYear)).toEqual(
      Object.keys(OR_ACFR_EXPENSES).map(Number),
    );
    for (const r of [...of("census_ratio"), ...of("state_ledger_ratio")])
      expect(r.status).toBe("explained");
    for (const r of of("census_ratio")) {
      expect(r.ratio).toBeGreaterThanOrEqual(or.coverage.censusRatioBand.min);
      expect(r.ratio).toBeLessThanOrEqual(or.coverage.censusRatioBand.max);
    }
  });

  it("flags blank-state payees as individuals only from FY2018, when the data starts using it", () => {
    for (const r of or.redactionLog.years) {
      const flagged = r.byReason.find((b) => b.reason === "state_flag_individual");
      const detected = r.byReason.find((b) => b.reason === "person_like_name");
      expect(detected?.payees ?? 0).toBeGreaterThan(1000);
      if (r.fiscalYear >= 2018) expect(flagged?.payees ?? 0).toBeGreaterThan(5000);
      else expect(flagged).toBeUndefined();
    }
  });

  it("names its readable agencies once per agency, with the Lottery in every year", () => {
    for (const y of or.years) {
      const names = y.byAgency.map((a) => a.name);
      expect(new Set(names).size).toBe(names.length);
      expect(names).toContain("Oregon State Lottery");
      expect(names).toContain("Oregon Department of Education");
    }
  });

  const pdf = join(ROOT, OR_ACFR.path);
  it.runIf(hasRaw(pdf) && hasCommand("pdftotext"))(
    "reads the ACFR's ten-year expenses from the cached PDF",
    () => {
      const [first, last] = OR_ACFR.pdfPages.split("–");
      const text = execFileSync(
        "pdftotext",
        ["-f", must(first, "first"), "-l", must(last, "last"), "-layout", pdf, "-"],
        {
          encoding: "utf8",
        },
      );
      const numbers = (line: string) =>
        [...line.matchAll(/\d{1,3}(?:,\d{3})+/g)].map((m) => Number(m[0].replace(/,/g, "")));
      const lines = text.split("\n");
      // FY2025-FY2022 on the "Total primary government expenses" line; FY2021-FY2016 on the
      // facing page's line that follows "Total business-type activities expenses" there.
      const recent = numbers(
        must(
          lines.find((l) => l.includes("Total primary government expenses")),
          "lines.find(…)",
        ),
      );
      const page2 = itemAt(text.split("\f"), 1).split("\n");
      const older = must(
        page2
          .map(numbers)
          .filter((n) => n.length === 6)
          .find((n) => firstOf(n) > 40_000_000),
        "page2 .map(numbers) .filter((n) => n.length === 6) .find(…)",
      );
      const found = [...recent, ...older];
      expect(found).toEqual(
        [2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017, 2016].map(
          (fy) => OR_ACFR_EXPENSES[fy],
        ),
      );
    },
  );

  const raw = join(ROOT, "data", "raw", "checkbooks", "or");
  it.runIf(hasRaw(raw))(
    "matches totals recomputed from the cached raw pages, whose hashes match the manifest",
    async () => {
      const manifest = readJson(
        join(ROOT, "data", "raw-manifests", "checkbooks", "41.json"),
        manifestSchema,
      );
      const hashes = new Map(manifest.entries.map((e) => [e.path, e.sha256]));
      // Whole cents from a decimal string, without the pipeline's parser.
      const cents = (s: string) => {
        const [whole = "0", frac = ""] = s.trim().replace(/^-/, "").split(".");
        const c = Number(whole) * 100 + Number((frac + "00").slice(0, 2));
        return s.trim().startsWith("-") ? -c : c;
      };
      for (const y of or.years) {
        const dir = join(raw, `fy${y.fiscalYear}`);
        let total = 0;
        for (const f of readdirSync(dir).sort()) {
          const rel = `data/raw/checkbooks/or/fy${y.fiscalYear}/${f}`;
          const digest = createHash("sha256")
            .update(readFileSync(join(dir, f)))
            .digest("hex");
          expect(digest).toBe(hashes.get(rel));
          const column = f.startsWith("sfma-p")
            ? "expense"
            : f.startsWith("lottery-p")
              ? "amount"
              : null;
          if (!column) continue;
          for await (const r of csvFileRecords(join(dir, f)))
            if ((r[column] ?? "").trim() !== "") total += cents(recordEntry(r, column));
        }
        expect(Math.round(total / 100)).toBe(y.total);
      }
    },
    120_000,
  );
});

describe("Oregon rules", () => {
  checkRules(OR_CATEGORY_RULES);
  const map = (
    expendClass: string,
    expendClassName: string,
    agencyCode: string,
    agency: string,
    vendor = "ACME INC",
    budgetClassName = "",
  ) =>
    mapCategory(
      OR_CATEGORY_RULES,
      orCodedRow({ expendClass, expendClassName, agencyCode, agency, budgetClassName, vendor }),
    ).category;

  // Checked by hand against the class names (SFMA expenditure classes, the Lottery's accounts).
  it.each([
    [
      "6600",
      "DISTRIBUTION TO LOCAL SCHOOL DISTRICTS",
      "581",
      "EDUCATION, DEPT OF",
      "MARION CO SCH DIST 24J",
      "aid_to_schools",
    ],
    [
      "6200",
      "INTRAAGENCY GENERAL FUND TRANSFER",
      "581",
      "EDUCATION, DEPT OF",
      "STATE OF OREGON DEPARTMENT OF EDUCATION",
      "transfers_within_government",
    ],
    [
      "4975",
      "AGENCY PROGRAM RELATED SERVICES",
      "443",
      "OREGON HEALTH AUTHORITY",
      "PROVIDENCE HEALTH PLAN",
      "insurance_and_claims",
    ],
    [
      "6900",
      "OTHER SPECIAL PAYMENTS",
      "443",
      "OREGON HEALTH AUTHORITY",
      "ODS HEALTH PLAN INC",
      "insurance_and_claims",
    ],
    [
      "6900",
      "OTHER SPECIAL PAYMENTS",
      "443",
      "OREGON HEALTH AUTHORITY",
      "CASCADIA BEHAVIORAL HEALTHCARE INC",
      "medical_care",
    ],
    [
      "4975",
      "AGENCY PROGRAM RELATED SERVICES",
      "443",
      "OREGON HEALTH AUTHORITY",
      "MCKESSON CORPORATION",
      "contractors_and_it",
    ],
    [
      "6900",
      "OTHER SPECIAL PAYMENTS",
      "100",
      "HUMAN SERVICES, DEPT OF",
      "PUBLIC PARTNERSHIP LLC",
      "medical_care",
    ],
    [
      "6800",
      "DISTRIBUTION TO INDIVIDUALS",
      "443",
      "OREGON HEALTH AUTHORITY",
      "DEPARTMENT OF HEALTH AND HUMAN SERVICES",
      "medical_care",
    ],
    [
      "6800",
      "DISTRIBUTION TO INDIVIDUALS",
      "459",
      "PUBLIC EMPS RETIREMENT SYS",
      "CITISTREET",
      "pensions",
    ],
    [
      "6725",
      "DISTRIBUTION TO NON-GOVERNMENTS",
      "459",
      "PUBLIC EMPS RETIREMENT SYS",
      "KAISER PERMANENTE",
      "insurance_and_claims",
    ],
    [
      "6800",
      "DISTRIBUTION TO INDIVIDUALS",
      "525",
      "HI-ED COORD CMSN",
      "ACME INC",
      "aid_to_individuals",
    ],
    [
      "6300",
      "DISTRIBUTION TO COUNTIES",
      "291",
      "CORRECTIONS, DEPT OF",
      "COUNTY OF LANE",
      "aid_to_local_governments",
    ],
    [
      "6820",
      "PAYMENTS TO COUNTIES",
      "443",
      "OREGON HEALTH AUTHORITY",
      "COUNTY OF MULTNOMAH",
      "aid_to_local_governments",
    ],
    [
      "6824",
      "PAYMENTS TO OTHER GOVERNMENTS",
      "100",
      "HUMAN SERVICES, DEPT OF",
      "LANE COUNCIL OF GOVERNMENTS",
      "aid_to_local_governments",
    ],
    [
      "4500",
      "PROFESSIONAL SERVICES NON-IT",
      "404",
      "PUBLIC DEFENSE SERVICES",
      "ACME INC",
      "contractors_and_it",
    ],
    [
      "7100",
      "PRINCIPAL-BONDS",
      "107",
      "ADMINISTRATIVE SRVCS, DEPT OF",
      "US BANK NATIONAL ASSOCIATION",
      "debt_payments",
    ],
    [
      "7410",
      "PRINCIPAL-TAX ANTICIPATION NOTES",
      "999",
      "CENTRAL AGY/STATE GENERAL FUND/BACKUP WH",
      "STATE GENERAL FUND",
      "debt_payments",
    ],
    [
      "7050",
      "RFND DBT PYM-ESCRW AGT FRM BND/COP PRCDS",
      "730",
      "TRANSPORTATION, DEPT OF",
      "US BANK NATIONAL ASSOCIATION",
      "debt_payments",
    ],
    [
      "6875",
      "LOANS MADE-OTHER",
      "914",
      "HOUSING & COMM SRVCS, DEPT OF",
      "ACME LLC",
      "debt_payments",
    ],
    [
      "6735",
      "DISTRIBUTION TO NON-PROFIT ORG",
      "914",
      "HOUSING & COMM SRVCS, DEPT OF",
      "ACME INC",
      "grants_to_organizations",
    ],
    [
      "6725",
      "DISTRIBUTION TO NON-GOVERNMENTS",
      "581",
      "DEPARTMENT OF EDUCATION",
      "WELLS FARGO BANK NORTHWEST NATIONAL ASSO",
      "other",
    ],
    [
      "6500",
      "DISTRIBUTION TO COMM COLLEGE DISTRICTS",
      "525",
      "HI-ED COORD CMSN",
      "PORTLAND COMMUNITY COLLEGE",
      "higher_education",
    ],
    [
      "6451",
      "DISTRIBUTION TO OREGON STATE UNIVERSITY",
      "525",
      "HI-ED COORD CMSN",
      "OREGON STATE UNIVERSITY",
      "higher_education",
    ],
    [
      "6093",
      "DISTRIBUTION TO OHSU (COMP UNIT)",
      "525",
      "HI-ED COORD CMSN",
      "OREGON HEALTH & SCIENCE UNIVERSITY",
      "higher_education",
    ],
    [
      "6082",
      "DISTRIBUTION TO DHS AGY 100",
      "588",
      "EARLY LEARNING & CARE, DEPT OF",
      "DEPT OF HUMAN SERVICES",
      "transfers_within_government",
    ],
    [
      "4600",
      "STATE GOVERNMENT SERVICE CHARGES",
      "100",
      "HUMAN SERVICES, DEPT OF",
      "DEPARTMENT OF ADMINISTRATIVE SERVICES",
      "transfers_within_government",
    ],
    [
      "4975",
      "AGENCY PROGRAM RELATED SERVICES",
      "730",
      "TRANSPORTATION, DEPT OF",
      "KIEWIT INFRASTRUCTURE WEST CO",
      "construction",
    ],
    [
      "5805",
      "BUILDINGS & IMPROVEMENTS>=$5K",
      "156",
      "LEGISLATIVE ADMIN CMTE",
      "ACME INC",
      "construction",
    ],
    [
      "4063",
      "LIQUOR COST OF GOODS SOLD",
      "845",
      "LIQUOR & CANNABIS COM, OR",
      "DIAGEO NA INC",
      "agency_operations",
    ],
    ["4825", "FUELS AND UTILITIES", "291", "CORRECTIONS, DEPT OF", "ACME INC", "agency_operations"],
    ["4901", "MEDICAL SERVICES", "291", "CORRECTIONS, DEPT OF", "ACME INC", "medical_care"],
    [
      "6900",
      "OTHER SPECIAL PAYMENTS",
      "415",
      "YOUTH AUTHORITY, OR",
      "ACME INC",
      "aid_to_individuals",
    ],
    [
      "6900",
      "OTHER SPECIAL PAYMENTS",
      "914",
      "HOUSING & COMM SRVCS, DEPT OF",
      "ACME INC",
      "grants_to_organizations",
    ],
    [
      "4685",
      "LIABITY EXPENDITURE-ATTORNEY SETTLEMENT",
      "107",
      "ADMINISTRATIVE SRVCS, DEPT OF",
      "ACME LLP",
      "other",
    ],
    [
      "3210",
      "PUBLIC EMPLOYEES RETIREMENT CONTRIBUTION",
      "100",
      "HUMAN SERVICES, DEPT OF",
      "PERS",
      "pensions",
    ],
    [
      "3263",
      "MEDICAL,DENTAL,LIFE INSURANCE",
      "100",
      "HUMAN SERVICES, DEPT OF",
      "ACME INC",
      "insurance_and_claims",
    ],
    [
      "66020",
      "Central Gaming System",
      "177",
      "OREGON STATE LOTTERY",
      "ACME INC",
      "contractors_and_it",
    ],
    ["19025", "Machinery and Equipment", "177", "OREGON STATE LOTTERY", "ACME INC", "construction"],
    [
      "24020",
      "PO Clearing Account",
      "177",
      "OREGON STATE LOTTERY",
      "ACME INC",
      "agency_operations",
    ],
    [
      "77030",
      "Oregon State Police Charges",
      "177",
      "OREGON STATE LOTTERY",
      "OREGON STATE POLICE",
      "transfers_within_government",
    ],
  ])("maps %s %s (%s %s, payee %s) to %s", (code, name, agencyCode, agency, vendor, expected) => {
    expect(map(code, name, agencyCode, agency, vendor)).toBe(expected);
  });
});
