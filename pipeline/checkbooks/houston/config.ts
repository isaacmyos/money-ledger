// City of Houston: the Checkbook dataset on the City's open data portal (data.houstontx.gov, CKAN
// package 4417c99b-bbba-4ecc-ba60-1a36ff4d8226), one CSV per fiscal year, "Checkbook 2018" to
// "Checkbook 2027". Field meanings were checked against the values of all ten files on 2026-12-12
// (docs/checkbooks-adding-a-state.md, step 2):
//
// - One row per line of a payment document (Payment Document Number), with the paying department
//   (Department ID and Name: 30 departments, one name per ID in every file), the fund, the GL
//   account (GL Account Number and Description), the payee (Vendor Name), the vendor's invoice
//   reference, the Clearing Date (MM/DD/YYYY) and the Amount (dollars and cents, never in
//   scientific notation). The ten files share one header.
// - Each file holds exactly one fiscal year: its Fiscal Year column has one value, and every
//   Clearing Date falls between July 1 and June 30 of that year. FY2027 (July 2026 on) is in progress.
// - A document's lines are not contiguous in the files, and a document does not net to zero: the
//   lines are the invoice lines a payment cleared. Besides expense accounts (5xxxxx), they hold the
//   vendor reconciliation account 211010 ("General Vendor - Primary Reconciliation Account") and
//   101061 ("JP - Vendor Disbursement - Checks", department 9999 "Constant In and Out"). Their lines
//   carry the same invoice reference as the expense lines they belong to and net against them:
//   retainage withheld from a construction estimate (about 5%, negative), and, on the payment that
//   releases it, the full estimate again with the part paid before (about 95%) as a negative 211010
//   line. So the lines of a year net to what was paid, and the expense lines alone would count
//   retained and earlier-paid amounts twice. run.ts folds each 211010 and 101061 line into the
//   expense lines of its own invoice (same document, payee and invoice reference), in proportion.
// - Other balance-sheet accounts are real payments: pension contributions (239xxx), payroll
//   deductions passed on to banks, insurers and unions (211030), employee health claims (246040),
//   inventory purchases (161090), capital assets (170xxx), refunds of fees (4xxxxx) and so on.
// - Payroll itself (net pay to employees) is not in the files.
// - No entity type. Withheld names: "*" (38,351 lines, $296 million in FY2018-FY2026, mostly Houston
//   Police Department technology, wireless and vehicle-lease purchases). One-time payees are
//   recorded under the City's own collective labels ("GENERAL ONE-TIME VENDOR", "Water Refund one
//   time vendor" and others), with no name.
// - Amounts are dollars and cents; 4-5% of lines a year are negative (retainage, credits, reversals).
import type { PrivacyConfig } from "../lib/privacy.ts";
import { nameKey } from "../lib/normalize.ts";

export const HOU = {
  /** Code for file names (data/sources/checkbooks-houston.json and the raw manifest). */
  code: "houston",
  placeId: "4835000",
  state: "TX",
  name: "Houston",
  /** The City's fiscal year runs July to June and is named for the year it ends. */
  fiscalYearStartMonth: 7,
  domain: "data.houstontx.gov",
  packageId: "4417c99b-bbba-4ecc-ba60-1a36ff4d8226",
  datasetUrl: "https://data.houstontx.gov/dataset/checkbook",
  /** Raw files: data/raw/checkbooks/<placeId>/ (not committed). */
  rawDir: "data/raw/checkbooks/4835000",
  /** The portal's first year ("This portal contains checkbook information from 2018 to present"). */
  firstYear: 2018,
  /** The latest complete fiscal year: FY2027 (July 2026 to June 2027) is in progress on 2026-12-12. */
  lastYear: 2026,
  topPayees: 100,
  terms:
    "Open Data Commons Attribution License (ODC-By) 1.0 (http://www.opendefinition.org/licenses/odc-by), as marked on the data.houstontx.gov Checkbook dataset; attribution: City of Houston open data portal",
} as const;

/** The CSV resource of each fiscal year in the Checkbook package (package_show, 2026-12-12). */
export const HOU_RESOURCES: Readonly<Record<number, string>> = {
  2018: "970b96f3-7374-4ada-9792-7be990c272b0",
  2019: "55221fae-507d-4535-aaa8-ac82848c956e",
  2020: "3e943d91-c03f-4871-a934-9d0b05c09d23",
  2021: "c215e952-dcdf-4313-b707-f6720eb5767c",
  2022: "9824304c-c11d-48bb-88d8-8870396d06b4",
  2023: "95120746-428c-4f7b-a601-fa46270c976e",
  2024: "e625535f-4e24-4527-a234-9e6f4ef93e3f",
  2025: "f8f743f5-d190-4d5a-b183-027082dc088f",
  2026: "371cca67-de22-4207-b5af-31cb3d567f04",
};

export const csvFileName = (fy: number) => `checkbook-${fy}.csv`;

export const resourceUrl = (fy: number): string => {
  const id = HOU_RESOURCES[fy];
  if (!id) throw new Error(`No Houston checkbook resource listed for FY${fy}`);
  return `https://${HOU.domain}/dataset/${HOU.packageId}/resource/${id}/download/${csvFileName(fy)}`;
};

/** Vendor-account lines that net against the invoice lines they clear (see the header). */
export const CLEARING_ACCOUNTS: ReadonlySet<string> = new Set(["211010", "101061"]);

/**
 * The City's audited governmental-funds expenditures: the FY2025 ACFR's statistical section,
 * "Changes in Fund Balances in Governmental Funds, Last Ten Fiscal Years", Total expenditures (the
 * latest ACFR published on 2026-12-12). In thousands of dollars.
 */
export const HOU_ACFR = {
  url: "https://www.houstontx.gov/sites/default/files/migrated/controller/acfr/acfr-fy2025.pdf",
  file: "acfr-fy2025.pdf",
  /** PDF pages: FY2016-FY2019 on 302, FY2020-FY2025 on 303 (printed pages 260-261). */
  pages: { 2016: 302, 2017: 302, 2018: 302, 2019: 302 } as Readonly<Record<number, number>>,
  totalExpendituresThousands: {
    2016: 3_195_328,
    2017: 3_131_249,
    2018: 4_539_920,
    2019: 3_381_128,
    2020: 3_539_007,
    2021: 3_967_595,
    2022: 4_018_653,
    2023: 3_928_131,
    2024: 4_051_374,
    2025: 4_982_273,
  } as Readonly<Record<number, number>>,
} as const;

export const acfrPage = (fy: number): number => HOU_ACFR.pages[fy] ?? 303;

/** Every fiscal year from FY2018, the portal's first, is published. */
export const HOU_MISSING_YEARS: { fiscalYear: number; reason: string }[] = [];

/**
 * The GL description as published, except for change-fund (petty cash) accounts 100000-100999,
 * whose descriptions name the employee who holds the fund ("HEALTH-CF-..."): never published.
 */
export function glLabel(gl: string, description: string): string {
  return /^100\d{3}$/.test(gl) ? "Change fund (petty cash), custodian not shown" : description;
}

/** The City's label for a withheld payee name. */
export const WITHHELD_STAR = "*";
/** How "*" is shown: as a collective line, not itemized, as New Jersey's "*" is. */
export const WITHHELD_LABEL = "Payee name not published by the City (*)";

/** The City's collective labels for one-time payees recorded without a name. */
export const ONE_TIME_LABELS = [
  "GENERAL ONE-TIME VENDOR",
  "Water Refund one time vendor",
  "Municipal Court One time vendor",
  "One Time Home Owner Assistance",
  "One Time Homeowner Reimbursement",
  "COURTS REFUNDS",
  "PARKING MANAGEMENT REFUNDS",
] as const;

/** Spacing differs between spellings of the same payee; "*" becomes a readable label. */
export function houCleanName(raw: string): string {
  const name = raw.replace(/\s+/g, " ").trim();
  return name === WITHHELD_STAR ? WITHHELD_LABEL : name;
}

export const HOU_PRIVACY: PrivacyConfig = {
  redactedLabels: [],
  bulkLabels: [WITHHELD_LABEL, ...ONE_TIME_LABELS],
  isIndividualType: () => false,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  // Reviewed with run.ts --review (2026-12-12): companies, insurers and nonprofits whose names carry
  // no legal form or institutional word. Left out as doubtful: a construction company and an
  // institute that carry a person's full name, and a name that reads as a person's.
  knownOrganizations: new Set(
    [
      "TDINDUSTRIES",
      "ONEAMERICA",
      "WORKQUEST",
      "GREAT-WEST LIFE & ANNUITY",
      "NEW SOUTH PARKING",
      "CATHOLIC CHARITIES OF THE",
      "BRENNTAG SOUTHWEST",
      "BAKERRIPLEY",
      "ANGEL BROTHERS ENTLTD",
    ].map(nameKey),
  ),
  // Public bodies with no person signal in their names: tax increment reinvestment zones'
  // redevelopment authorities and a river authority.
  knownGovernments: new Set(
    [
      "MIDTOWN REDEVELOPMENT",
      "GREATER GREENSPOINT",
      "MEMORIAL HEIGHTS REDEVELOPMENT",
      "MONTROSE RDA/ TIRZ 27",
      "SAINT GEORGE REDEVELOPMENT",
      "GULFGATE REDEVELOPMENT",
      "EAST DOWNTOWN REDEVELOPMENT",
      "TRINITY RIVER AUTH OF TEXAS",
    ].map(nameKey),
  ),
  cleanName: houCleanName,
};

/**
 * Public bodies the name detector reads as people, by a given name ("HOUSTON", "WARD", "HIRAM",
 * "KIRBY") or by initials ("HUMBLE I S D"). lib/privacy.ts would let knownGovernments override such
 * a verdict, but the shared test (tests/checkbooks/data.test.ts, "names no one") checks listed
 * names with the detector alone, so they stay with payments to individuals until the lead decides
 * (docs/checkbooks-requests.md, Houston 2). Reviewed 2026-12-12; not used by the pipeline.
 */
export const HOU_GOVERNMENTS_READ_AS_PEOPLE = [
  "UPPER KIRBY REDEVL AURTHORITY",
  "OST/ALMEDA CORRIDORS",
  "OST/ALMEDA CORRIDORS REDEVELOPMENT",
  "SOUTHWEST HOUSTON REDEV AUTH",
  "LAKE HOUSTON REDEVELOPMENT",
  "FOURTH WARD REDEVELOPMENT",
  "FIFTH WARD REDEVELOPMENT",
  "OLD SIXTH WARD REDEVELOPMENT",
  "LELAND WOODS REDEVELOPMENT",
  "HIRAM CLARKE/ FORT BEND",
  "HUMBLE I S D",
  "WESTON MUD",
  "HARRIS-GALVESTON",
] as const;

/** Readable names for department labels the files abbreviate. */
export const HOU_AGENCY_NAMES: Readonly<Record<string, string>> = {
  "HOUSTON POLICE DEPARTMENT-HPD": "Houston Police Department",
  "DEPT OF NEIGHBORHOODS (DON)": "Department of Neighborhoods",
  "HOUSTON FIRE DEPARTMENT (HFD)": "Houston Fire Department",
  "HOUSTON EMERGENCY CENTER (HEC)": "Houston Emergency Center",
  "HOUSTON PUBLIC WORKS - HPW": "Houston Public Works",
  "HOUSTON AIRPORT SYSTEM (HAS)": "Houston Airport System",
  "HOUSING AND COMMUNITY DEVP.": "Housing and Community Development",
  "CONVENTION AND ENTERTAINMENT": "Convention and Entertainment Facilities",
  "ADMN. & REGULATORY AFFAIRS": "Administration and Regulatory Affairs",
  "HOUSTON INFORMATION TECH SVCS": "Houston Information Technology Services",
  "HUMAN RESOURCES DEPT.": "Human Resources Department",
  "CITY CONTROLLER'S OFFICE": "City Controller's Office",
  "MAYOR'S OFFICE": "Mayor's Office",
  "CONSTANT IN AND OUT": "Constant In and Out (vendor disbursement clearing)",
};
