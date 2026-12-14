// City of Fort Worth, Texas: the Accounts Payable Payment Register, published by Financial
// Management Services at https://www.fortworthtexas.gov/departments/finance/check-register as one
// XLSX workbook per fiscal year ("Annual Payment Registers", FY2021-FY2026) and monthly workbooks
// for the year in progress (FY2027). The page: "These registers show vendor payments for goods and
// services provided to the city, regardless of payment method. The City's fiscal year runs from
// October 1 through September 30 ... Fiscal Year spreadsheets are based on Payment Date, not
// Accounting Date. Data is not updated after posting, and any information that could reveal
// protected privacy details is excluded. Totals on this site may not match the City's budget or
// Annual Comprehensive Financial Report."
//
// Robots (checked December 14, 2026, with our User-Agent): www.fortworthtexas.gov/robots.txt has
// one group, "User-agent: *", with about 2,900 page-level Disallow lines (sliders, archived pages,
// test pages, a few finance pages such as /departments/finance/faq and the bid archives) and no
// Crawl-delay. No group names our agent or any of Claude's. Neither the register page, the
// financial reports page nor /files/assets/public/ (the workbooks and the ACFR) is disallowed.
// The files are served by the same host (no redirect, no bot protection page, no terms to accept).
// Requests are spaced at least two seconds apart anyway.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PrivacyConfig } from "../lib/privacy.ts";
import { nameKey } from "../lib/normalize.ts";

export const FTW = {
  /** Code for file names (data/sources/checkbooks-fortworth.json and the raw manifest). */
  code: "fortworth",
  placeId: "4827000",
  state: "TX",
  name: "Fort Worth",
  /** Fiscal year October 1 to September 30, named for the year it ends. */
  fiscalYearStartMonth: 10,
  host: "https://www.fortworthtexas.gov",
  pageUrl: "https://www.fortworthtexas.gov/departments/finance/check-register",
  /** Raw files: data/raw/checkbooks/<placeId>/ (not committed). */
  rawDir: "data/raw/checkbooks/4827000",
  firstYear: 2021,
  /** FY2027 (October 2026 onward) is in progress and published only as monthly files. */
  lastYear: 2026,
  topPayees: 100,
  /** Milliseconds between requests to the host (robots.txt sets no crawl delay). */
  pauseMs: 2000,
  terms:
    "Public record, published by the City of Fort Worth on its Accounts Payable Payment Register page with no license attached; the page asks no terms to be accepted (read December 14, 2026)",
} as const;

/** The yearly workbooks, as linked from the register page on December 14, 2026. */
export const FTW_FILES: Readonly<Record<number, string>> = {
  2021: "/files/assets/public/v/1/finance/documents/accounts-payable/fiscal-year-2021.xlsx",
  2022: "/files/assets/public/v/1/finance/documents/accounts-payable/fiscal_2022.xlsx",
  2023: "/files/assets/public/v/3/finance/documents/accounts-payable/fiscal-2023.xlsx",
  2024: "/files/assets/public/v/1/finance/documents/accounts-payable/z_ap_checkbook-fy24-vchrlines.xlsx",
  2025: "/files/assets/public/v/1/finance/documents/accounts-payable/z_ap_checkbook-fy25-vchrlines.xlsx",
  2026: "/files/assets/public/v/1/finance/documents/accounts-payable/fy2026-yearly-register/z_ap_checkbook-fy26_ran-2026.11.24.xlsx",
};

export const fileUrl = (fy: number): string => {
  const path = FTW_FILES[fy];
  if (!path) throw new Error(`No Fort Worth register for FY${fy}`);
  return `${FTW.host}${path}`;
};

export const fileRelPath = (fy: number) => `${FTW.rawDir}/register-fy${fy}.xlsx`;

/** Years before the first yearly register. */
export const FTW_MISSING_YEARS: { fiscalYear: number; reason: string }[] = [
  2015, 2016, 2017, 2018, 2019, 2020,
].map((fiscalYear) => ({
  fiscalYear,
  reason:
    "The City's Accounts Payable Payment Register page posts summary registers for the past five fiscal years and the current year's monthly registers; the oldest yearly register it links is FY2021, so earlier years are not published there.",
}));

/** The City's audited governmental-funds expenditures, from the FY2025 ACFR (filled in run.ts). */
export const FTW_ACFR = {
  id: "fortworth-acfr-fy2025",
  pageUrl: "https://www.fortworthtexas.gov/departments/finance/financial-reports",
  url: "https://www.fortworthtexas.gov/files/assets/public/v/1/finance/documents/financial-reporting/fy2025-acfr-digital-copy.pdf",
  file: "acfr/fy2025-acfr.pdf",
  title: "Annual Comprehensive Financial Report, fiscal year ended September 30, 2025",
} as const;

/** Census given names, from the shared detector's list. */
const GIVEN: ReadonlySet<string> = new Set(
  (
    JSON.parse(
      readFileSync(join(import.meta.dirname, "..", "lib", "given-names.json"), "utf8"),
    ) as { names: string[] }
  ).names,
);

/**
 * Names are read with single spaces. A legal form written as spaced letters at the end of a name
 * ("DELL MARKETING L P", "... L L C") is joined ("LP", "LLC", "LLP"), which the shared detector
 * would otherwise read as a person's initials; not when a lone letter or a given name comes right
 * before it ("JOHN SMITH L P" stays as written).
 */
export function ftwCleanName(raw: string): string {
  const name = raw.replace(/\s+/g, " ").trim();
  const m = /^(.*?\S)(,? )(L L C|L L P|L P)$/i.exec(name);
  if (!m) return name;
  const before = m[1]!
    .split(" ")
    .at(-1)!
    .replace(/[^A-Za-z]/g, "")
    .toUpperCase();
  if (before.length <= 1 || GIVEN.has(before)) return name;
  return `${m[1]}${m[2]}${m[3]!.replace(/ /g, "").toUpperCase()}`;
}

export const FTW_PRIVACY: PrivacyConfig = {
  // From February 25, 2026 the register writes "SINGLE EFT" in place of the payee of one-time
  // electronic payments (refunds, claim payments, cash bonds returned, developer reimbursements):
  // the name is withheld, so these rows count with payments to individuals.
  redactedLabels: ["SINGLE EFT"],
  bulkLabels: [],
  // The register has no entity type.
  isIndividualType: () => false,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  // Reviewed with run.ts --review (December 14, 2026): firms and a nonprofit among the top payees
  // whose names carry no legal form or institutional word: the City's workers' compensation claims
  // account with its administrator (Sedgwick), the Salvation Army, a site-work contractor, the
  // convention center's architects (a firm named for its founding partners) and an engineering firm.
  // Also nonprofits and businesses whose names carry a place word the detector reads as a
  // government ("... of Tarrant County", "Haltom City ..."): listed here, they count as
  // organizations, not public bodies.
  knownOrganizations: new Set(
    [
      "CFW WC Claims-Sedgwick/York",
      "THE SALVATION ARMY",
      "URBAN INFRACONSTRUCTION",
      "Thompson, Ventulett, Stainback",
      "Brown and Caldwell",
      "UNITED WAY OF TARRANT COUNTY",
      "TARRANT COUNTY HOMELESS COALITION",
      "SAFE HAVEN OF TARRANT COUNTY",
      "Family Pathfinders of Tarrant County",
      "TARRANT COUNTY COALITION FOR PEACE",
      "FORT WORTH POLICE BENEVOLENT ASSOCIATIO",
      "Fort Worth Police Athletic League",
      "NORTH TEXAS COMMISSION",
      "HALTOM CITY ANIMAL HOSPITAL",
      "COURT REPORTERS CLEARINGHOUSE",
      "INTERNATIONAL MUNICIPAL LAWYERS ASSOCIA",
    ].map(nameKey),
  ),
  knownGovernments: new Set<string>(),
  cleanName: ftwCleanName,
};
