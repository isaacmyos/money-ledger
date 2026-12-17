// City of Chicago: the Department of Finance's Payments dataset on data.cityofchicago.org
// (s4vu-giwb). Field meanings were checked against the values (docs/checkbooks-adding-a-state.md,
// step 2), on 2026-12-12:
//
// - `check_date` is text. Payments of the last few years are itemized, dated "MM/DD/YYYY", with a
//   voucher number. Contract payments older than about two years are rolled up to one row per
//   vendor and contract number for the year, dated "YYYY", with no voucher number and no date.
//   Fiscal 2025 is fully itemized; in fiscal 2022-2024 contract payments are yearly rollups and
//   direct vouchers are itemized.
// - `contract_number` "DV" marks a direct voucher: a payment without a signed contract (debt
//   service, utilities, third-party payroll, court and legal settlements, small payments such as
//   travel reimbursements, as the dataset's column description says). Direct vouchers appear only
//   from 2022: the dataset holds none dated before 2022, so earlier years hold contract payments
//   alone (about half of what the City pays) and are not used.
// - `department_name` is blank on every direct voucher and on part of the contract payments. For a
//   contract payment, the contract's department in the Contracts dataset (rsxa-ify5) agreed with
//   the payment's own department wherever both were recorded (fiscal 2022 and 2025), so it fills
//   the blank. Otherwise the two digits after "PV" in the voucher number are the paying
//   department's number in the budget ordinance, named from that year's budget ordinance
//   appropriations dataset. In fiscal 2025's itemized payments that carry both, the number names
//   the payment's own department for $953 million; the other $231 million are the same number
//   under an older name in the payment record (department 38: "Dept of Assets Information and
//   Services" and "Dept of General Services", now Fleet and Facility Management; 06: "Dept of
//   Business & Information Services", now Technology and Innovation).
// - There is no object or expense code. Categories come from the contract's type in the Contracts
//   dataset and, for direct vouchers and ordinance agreements ("COMPTROLLER-OTHER"), from what the
//   payee is (pipeline/checkbooks/il-chicago/categories.ts).
// - No entity type and no redaction label: refunds, settlements and reimbursements to people are
//   listed under the person's name, so the name detector (lib/person.ts) decides who is a person.
// - Amounts are dollars and cents; a few rows are negative (corrections), under $0.1 million a year.
import type { PrivacyConfig } from "../lib/privacy.ts";
import { nameKey } from "../../../shared/names.ts";

export const CHI = {
  /** The raw manifest's label ("checkbooks-chicago"), kept from the first run. */
  code: "chicago",
  placeId: "1714000",
  state: "IL",
  name: "Chicago",
  /** The City's fiscal year is the calendar year. */
  fiscalYearStartMonth: 1,
  domain: "data.cityofchicago.org",
  dataset: "s4vu-giwb",
  datasetUrl: "https://data.cityofchicago.org/Administration-Finance/Payments/s4vu-giwb",
  contractsDataset: "rsxa-ify5",
  contractsUrl: "https://data.cityofchicago.org/Administration-Finance/Contracts/rsxa-ify5",
  /** Raw files: data/raw/checkbooks/<placeId>/ (not committed). */
  rawDir: "data/raw/checkbooks/1714000",
  firstYear: 2022,
  /** The latest complete fiscal year: calendar 2026 is still in progress on 2026-12-12. */
  lastYear: 2025,
  topPayees: 100,
  terms:
    "City of Chicago Data Portal Terms of Use (https://www.chicago.gov/city/en/narr/foia/data_disclaimer.html)",
} as const;

/** Budget ordinance appropriations datasets: department numbers and names, by fiscal year. */
export const CHI_BUDGET_DATASETS: Readonly<Record<number, string>> = {
  2022: "2cr6-8u6w",
  2023: "xbjh-7zvh",
  2024: "x394-e874",
  2025: "t59y-fr3k",
};

/** The 2022 ordinance dataset gives department names as acronyms ("DOF", "CDOT"); its numbers are
 *  named from the 2023 ordinance, after checking that each acronym is the same department. */
export const CHI_BUDGET_NAMES_FROM: Readonly<Record<number, number>> = { 2022: 2023 };

/** The Comptroller's ACFR pages on chicago.gov, one per fiscal year, which link each year's PDF. */
const ACFR_PAGE = (fy: number) =>
  `https://www.chicago.gov/city/en/depts/fin/supp_info/comprehensive_annualfinancialstatements/${fy}-financial-statements.html`;
const ACFR_PDF = "https://www.chicago.gov/content/dam/city/depts/fin/supp_info/CAFR";

/**
 * The City's audited governmental-funds expenditures (ACFR Exhibit 4, "Statement of Revenues,
 * Expenditures and Changes in Fund Balances, Governmental Funds", Total Governmental Funds column),
 * in thousands of dollars, compared with the checkbook only when the City's own ACFR PDF on
 * chicago.gov (linked from `page`) has been downloaded and shows the same total.
 *
 * The totals were first read from the City's single audit reports on the Federal Audit
 * Clearinghouse's web app (app.fac.gov), which hold the same audited statements. That site's
 * robots.txt disallows all crawling, so those copies were deleted and are not used. On 2026-12-12
 * chicago.gov's CDN refused all four ACFR PDFs to the pipeline's User-Agent (HTTP 403; the HTML
 * pages that link them load), so no year is compared until the City serves them: run.ts leaves the
 * comparison out with a note, and checks a downloaded PDF against these totals before using one.
 */
export const CHI_ACFR: Readonly<
  Record<number, { url: string; page: string; totalExpendituresThousands: number }>
> = {
  2022: {
    url: `${ACFR_PDF}/2022CAFR/ACFR_2022.pdf`,
    page: ACFR_PAGE(2022),
    totalExpendituresThousands: 9_953_090,
  },
  2023: {
    url: `${ACFR_PDF}/2023CAFR/ACFR_2023.pdf`,
    page: ACFR_PAGE(2023),
    totalExpendituresThousands: 12_532_385,
  },
  2024: {
    url: `${ACFR_PDF}/2024CAFR/ACFR_2024.pdf`,
    page: ACFR_PAGE(2024),
    totalExpendituresThousands: 13_004_877,
  },
  2025: {
    url: `${ACFR_PDF}/2025CAFR/2025%20ANNUAL%20COMPREHENSIVE%20FINANCIAL%20REPORT__v2.pdf`,
    page: ACFR_PAGE(2025),
    totalExpendituresThousands: 12_838_417,
  },
};

export const CHI_MISSING_YEARS = [2015, 2016, 2017, 2018, 2019, 2020, 2021].map((fiscalYear) => ({
  fiscalYear,
  reason:
    "Only contract payments are published for this year, rolled up by vendor and contract number. The Payments dataset (s4vu-giwb) holds no direct vouchers (debt service, pension contributions, utilities, settlements, refunds) dated before 2022, about half of what the City paid in 2022-2025, so a total for this year would not be comparable.",
}));

/** "U.S. BANK01 NATIONAL.ASSOCIATION", "AMERICAN AIRLINES 01": the system's two-digit vendor
 *  location suffix is stripped before grouping. */
export function chiCleanName(raw: string): string {
  return raw
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s?0\d$/, "")
    .trim();
}

export const CHI_PRIVACY: PrivacyConfig = {
  redactedLabels: [],
  bulkLabels: [],
  isIndividualType: () => false,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  // Reviewed with run.ts --review (2026-12-12): each is a company, nonprofit or credit union.
  knownOrganizations: new Set(
    [
      "BLUE CROSS & BLUE SHIELD",
      "MET LIFE",
      "CHICAGO PATROLMEN'S FCU",
      "ALL CHICAGO MAKING HOMELESSNESS HISTORY",
      "AECOM-DBS",
      "ABM Aviation",
      "mHUB",
      "CLARK-W.E. ONEIL JV",
    ].map(nameKey),
  ),
  knownGovernments: new Set([].map(nameKey)),
  cleanName: chiCleanName,
};

/** Readable names where the recorded department label needs more than the shared rules. */
export const CHI_AGENCY_NAMES: Readonly<Record<string, string>> = {
  "PLANNING & DEVELOPMENT": "Department of Planning and Development",
  "OHARE MODERNIZATION PROJECT": "O'Hare Modernization Program",
  "MAYORS OFFICE FOR PEOPLE WITH DISABILITIES": "Mayor's Office for People with Disabilities",
  "DEPT OF FLEET MGMT": "Department of Fleet Management",
  "FINANCE GENERAL": "Finance General",
};

/** Agency label for payments with no department recorded or found. */
export const NO_DEPARTMENT = "Department not recorded";
