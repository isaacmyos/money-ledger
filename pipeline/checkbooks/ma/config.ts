// Massachusetts: the Comptroller of the Commonwealth's CTHRU Statewide Spending dataset, published
// on Socrata at cthru.data.socrata.com as "Comptroller of the Commonwealth Spending" (pegc-naaa).
// Field meanings were checked against the values, not only the column labels:
// - `department` is the paying department ("DEPARTMENT OF PUBLIC HEALTH (DPH)").
// - `object_code` holds the object's code and name together ("(R10) MEDICAID"); `object` holds the
//   bare code ("R10"); `object_class` the two-letter class ("(RR) BENEFIT PROGRAMS").
// - `appropriation_name` is the appropriation (the program), with its account number in brackets.
// - `vendor` is the payee; `vendor_id` is not an id but a second name line or a placeholder
//   ("UNASSIGNED", "OF MEDFORD PC"), so it is not used.
// - The dataset has no payee entity type and no individual flag.
// - `budget_fiscal_year` is the fiscal year (July to June); period 13 is the closing period
//   (July and August after the year ends) and period 15 holds year-end adjustments.
import type { PrivacyConfig } from "../lib/privacy.ts";
import { fiscalPeriodMonth } from "../lib/normalize.ts";
import { nameKey } from "../../../shared/names.ts";
import { capture } from "../../../shared/must.ts";

export const MA = {
  st: "ma",
  fips: "25",
  postal: "MA",
  name: "Massachusetts",
  fiscalYearStartMonth: 7,
  domain: "cthru.data.socrata.com",
  dataset: "pegc-naaa",
  datasetUrl:
    "https://cthru.data.socrata.com/Government/Comptroller-of-the-Commonwealth-Spending/pegc-naaa",
  /** The dataset starts in FY2010. */
  firstYear: 2010,
  /** The latest complete fiscal year (FY2026 ended June 30, 2026; FY2027 is in progress). */
  lastYear: 2026,
  topPayees: 100,
} as const;

/** The Comptroller's FY2025 ACFR, for the state ledger comparison (see run.ts). */
export const MA_ACFR = {
  url: "https://www.macomptroller.org/wp-content/uploads/acfr_fy-2025.pdf",
  path: "data/raw/checkbooks/ma/acfr/acfr_fy-2025.pdf",
  pdfPages: "228–229",
} as const;

/**
 * "Total Commonwealth expenses" (primary government: governmental and business-type activities,
 * accrual basis), in thousands, from the FY2025 ACFR's statistical section, "Changes in Net
 * Position – Last Ten Fiscal Years" (PDF pages 228–229). FY2024 is as restated in that report.
 * tests/checkbooks/ma.test.ts re-reads these from the cached PDF when it is present.
 */
export const MA_ACFR_EXPENSES: Readonly<Record<number, number>> = {
  2016: 61_511_391,
  2017: 63_037_629,
  2018: 64_404_453,
  2019: 65_045_183,
  2020: 80_602_774,
  2021: 95_210_890,
  2022: 83_357_184,
  2023: 87_150_447,
  2024: 91_078_115,
  2025: 97_617_752,
};

// Department summary lines: payroll ("DPH - SUMMARY PAYROLL", "SUMMARY UMASS PAYROLL") and
// payments recorded from departments' own trust systems ("EOL - SUMMARY TRUST PAYMENT", which is
// unemployment benefits). cleanName folds each family into one label, so they group together.
const SUMMARY_PAYROLL = /^(?:[A-Z0-9]{2,4} - SUMMARY PAYROLL|SUMMARY [A-Z]+ PAYROLL)$/;
const SUMMARY_TRUST = /^[A-Z0-9]{2,4} - SUMMARY TRUST PAYMENT$/;
export const PAYROLL_LABEL = "Department summary payroll";
export const TRUST_LABEL = "Department summary trust payments";

/**
 * Lines recorded without a single payee: bulk payroll and trust runs, and lines whose vendor is an
 * object's name rather than a payee (pension, debt service, Medicaid and aid runs). The object
 * names are every one that appears as a vendor with $0.5 million or more in some year
 * (FY2010–FY2026), plus "GIC PAYMENTS" (the Group Insurance Commission's plan payments).
 */
export const MA_BULK_LABELS = [
  PAYROLL_LABEL,
  TRUST_LABEL,
  "RETIREMENT ALLOWANCE-TEACHERS",
  "RETIREMENT ALLOWANCE-STATE EMPLOYEES",
  "RETIREMENT ALLOWANCES",
  "BOND REDEMPTION (PRINCIPAL)",
  "BOND REDEMPTION (INTEREST)",
  "MINI-BOND REDEMP (INTEREST)",
  "PAYMENT TO REFUND BOND ESCROW AGENT",
  "OTHER DEBT SERVICES",
  "BOND SWAP PAYMENTS",
  "MEDICAID",
  "OTHER FINANCIAL ASSISTANCE TO STATE AUTHORITIES",
  "GRANTS TO PUBLIC ENTITIES",
  "MEDICAL & SURGICAL SUPPLIES",
  "PAYMENTS & REFUNDS",
  "PAYMENT OF UNCLAIMED FUNDS",
  "PENSION & INSURANCE RELATED EXPENDITURES",
  "ANNUITIES",
  "PAYMENT FROM TRACK ESCROW FUNDS",
  "OUTLAY OF EMPLOYEE WITHHOLDING",
  "JURY & WITNESS FEES",
  "GIC PAYMENTS",
] as const;

export function maCleanName(raw: string): string {
  const s = raw.replace(/\s+/g, " ").trim();
  const upper = s.toUpperCase();
  if (SUMMARY_PAYROLL.test(upper)) return PAYROLL_LABEL;
  if (SUMMARY_TRUST.test(upper)) return TRUST_LABEL;
  return s;
}

export const MA_PRIVACY: PrivacyConfig = {
  // CTHRU publishes no withheld-name label; payments to people appear under their names, which the
  // detector withholds, or inside the summary lines above.
  redactedLabels: [],
  bulkLabels: MA_BULK_LABELS,
  // CTHRU records no entity types.
  isIndividualType: () => false,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  // Reviewed with run.ts --review: names cut short by CTHRU's field width, and construction joint
  // ventures (JV) of contracting companies.
  knownOrganizations: new Set(
    [
      "MASSACHUSETTS BEH HLTH PRT",
      "TUFTS BENEFIT ADMINISTRATOR",
      "TOWARD INDEPENDENT LIVING &",
      "WHITE-SKANSKA-CONSIGLI JV",
      "WHITE - SKANSKA KOCH JV",
      "WHITE - KIEWIT JV",
      "WHITE-SCHIAVONE JV",
      "WALSH-MCCOURT JV1",
      "BHD-O&G-AETNA I-495 I-90 JV",
      "SPS-WALSH JV",
      "SPS-DW WHITE JV",
      "DWW SPS JV",
    ].map(nameKey),
  ),
  // Public bodies whose names carry no government word: the MBTA, the Boston Retirement System
  // ("BOSTON CONTRIBUTORY"), the Convention Center Authority, regional transit authorities, the
  // Cambridge Public Health Commission, the University, and quasi-public state agencies.
  knownGovernments: new Set(
    [
      "MBTA",
      "MASS BAY TRANSPORTATION AUTH",
      "BOSTON CONTRIBUTORY",
      "BOSTON RETIREMENT SYSTEM",
      "MASSACHUSETTS CONVENTION",
      "PIONEER VALLEY TRANSIT",
      "MONTACHUSETT REGIONAL",
      "GREATER ATTLEBORO TAUNTON REGIONAL",
      "CAMBRIDGE PUBLIC HEALTH",
      "UNIVERSITY OF MASS",
      "UNIVERSITY OF MASSACHUSETTS",
      "MASS DEVELOPMENT FINANCE AGENC",
      "MASSACHUSETTS HOUSING FINANCE AGENCY",
      "MASSACHUSETTS CLEAN ENERGY CENTER",
      "MASSACHUSETTS LIFE SCIENCES CENTER",
      "MASS TECHNOLOGY PARK CORP",
    ].map(nameKey),
  ),
  cleanName: maCleanName,
};

/** Acronyms kept uppercase in department names. */
export const MA_ACRONYMS = new Set(["MBTA", "UMASS", "MCCA", "II"]);

/** Readable names where the accounting label is cut short or reads poorly. */
export const MA_AGENCY_NAMES: Readonly<Record<string, string>> = {};

/** "DEPARTMENT OF PUBLIC HEALTH (DPH)" → "DEPARTMENT OF PUBLIC HEALTH": the code goes. */
export function maAgencyLabel(raw: string): string {
  return raw.replace(/\s*\([A-Z0-9]{2,4}\)\s*$/, "").trim();
}

/** "(R10) MEDICAID" → { code: "R10", name: "MEDICAID" }. */
export function splitCoded(text: string): { code: string; name: string } {
  const m = /^\(([^)]*)\)\s*(.*)$/.exec(text.trim());
  if (!m) return { code: text.trim(), name: text.trim() };
  return { code: capture(m, 1).trim(), name: (m[2] ?? "").trim() || capture(m, 1).trim() };
}

/**
 * Month of a line: the calendar month of its payment date; lines without a date (bond payments and
 * other journal entries) go by their fiscal period (1 is July), and undated lines in the closing
 * periods (13 and 15) to the fiscal year's last month, June.
 */
export function maMonth(fy: number, month: string, period: number): string {
  if (/^\d{4}-\d{2}$/.test(month)) return month;
  const p = period >= 1 && period <= 12 ? period : 12;
  return fiscalPeriodMonth(fy, p, MA.fiscalYearStartMonth);
}
