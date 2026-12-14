// City of Providence, Rhode Island: "City of Providence Expenditures" on the City's open data
// portal (data.providenceri.gov, Socrata, u4ks-kiwa), published by the City's Finance Department.
// Field meanings were checked against the values on December 14, 2026
// (docs/checkbooks-adding-a-state.md, step 2):
//
// - One row per invoice line of a payment: fiscal_year (the City's fiscal year, July to June, named
//   for the year it ends), fiscal_period (1 = July ... 12 = June), date (the payment date), service
//   (the paying department or, for special funds, the fund, marked "(Alt-fund)"), department (the
//   division or school, with its account number), program, expense_category (the expense account,
//   "name (number)"), description (the invoice description), amount, entry_type ("AP/" or "AP/AD";
//   no payment carries both), fund, vendor_name and vendor_id (the payee), payment_id,
//   payment_method ("System Check" or "Epayables"), payment_status (every row "Reconciled") and
//   invoice_id.
// - The description field can name people (reimbursements, claims), so it is never read: no query
//   selects or groups by it.
// - The Providence Public School District's payments are in the dataset (service "Prov. Public
//   Schools"), with the school accounts of the Rhode Island Uniform Chart of Accounts (five-digit
//   numbers such as 55660, "Tuition to Charter Schools"); the City's own departments use the City's
//   accounts. A few account numbers are used in both charts with different names (53402 is "GARBAGE
//   PICK UP" and "Legal Services"), so the category rules match the account's name.
// - Payment dates can fall after the fiscal year ends (invoices of the year paid in July or later),
//   and a handful before it begins; each line is counted in its fiscal_year.
// - Payroll is not in the dataset: it holds payments to vendors. A few pay accounts (salaries,
//   overtime, FICA) appear with small amounts.
// - No entity type and no withheld-name label. People are named as payees (claims, refunds,
//   reimbursements, retirees' rollovers, election officials, referees); the shared detector
//   withholds their names.
// - Negative lines (credits) are netted; there is no void or cancel flag.
import { nameKey } from "../lib/normalize.ts";
import { classifyName } from "../lib/person.ts";
import type { PrivacyConfig } from "../lib/privacy.ts";

export const PROVIDENCE = {
  /** Code for file names (data/sources/checkbooks-providence.json and the raw manifest). */
  code: "providence",
  placeId: "4459000",
  state: "RI",
  name: "Providence",
  /** The City's fiscal year runs July to June and is named for the year it ends. */
  fiscalYearStartMonth: 7,
  domain: "data.providenceri.gov",
  dataset: "u4ks-kiwa",
  datasetUrl: "https://data.providenceri.gov/d/u4ks-kiwa",
  /** Raw files: data/raw/checkbooks/<placeId>/ (not committed). */
  rawDir: "data/raw/checkbooks/4459000",
  /** FY2017 (July 2016), the dataset's first fiscal year. */
  firstYear: 2017,
  /** The latest complete fiscal year: FY2027 (July 2026 to June 2027) is in progress. */
  lastYear: 2026,
  topPayees: 100,
  /** data.providenceri.gov's robots.txt sets "Crawl-delay: 1" for every agent; we keep more. */
  crawlDelayMs: 1500,
  terms:
    "No license: the dataset's metadata on the portal names none (license unspecified), so it is used as a public record of the City of Providence, with attribution. The dataset's description says it lists vendor payments made since FY2017; its data owner is the City of Providence Finance Department, updated monthly. The portal's footer links the platform's own Terms of Service (Socrata, for account holders) and the City's Open Providence page, which states no terms of use or license; no click-through, banner, form or login stands before the data, and nothing was clicked or accepted (checked December 14, 2026). Attribution: City of Providence, Providence Open Data (data.providenceri.gov).",
} as const;

/**
 * The City's audited governmental-funds expenditures: the statistical section's Schedule 4,
 * "Changes in Fund Balances - Governmental Funds, Last Ten Fiscal Years" (modified accrual basis),
 * Total Expenditures, in thousands of dollars, from the Annual Comprehensive Financial Report for
 * the fiscal year ended June 30, 2025 (FY2016-FY2025). Education (the School Department) is in the
 * governmental funds.
 */
export const PROVIDENCE_ACFR = {
  pageUrl: "https://www.providenceri.gov/controllers-office/financial-reports/",
  reports: [
    {
      id: "providence-acfr-fy2025",
      fiscalYear: 2025,
      title: "Annual Comprehensive Financial Report, fiscal year ended June 30, 2025",
      url: "https://www.providenceri.gov/wp-content/uploads/2026/01/FY25-Signed-Final-Report-and-Financial-Statements.pdf",
      file: "FY25-Signed-Final-Report-and-Financial-Statements.pdf",
      table:
        "Statistical Section, Schedule 4, 'Changes in Fund Balances - Governmental Funds, Last Ten Fiscal Years' (printed page 121)",
      years: [2016, 2025] as const,
    },
  ],
  totalExpendituresThousands: {
    2016: 791_048,
    2017: 823_635,
    2018: 833_606,
    2019: 846_247,
    2020: 988_895,
    2021: 937_885,
    2022: 1_032_523,
    2023: 1_148_185,
    2024: 1_186_135,
    2025: 1_115_706,
  } as Readonly<Record<number, number>>,
} as const;

/** The ACFR report whose table holds a fiscal year. */
export const acfrReportFor = (fy: number) =>
  PROVIDENCE_ACFR.reports.find((r) => fy >= r.years[0] && fy <= r.years[1]);

/** FY2016 and earlier are not in the expenditures dataset. */
export const PROVIDENCE_MISSING_YEARS: { fiscalYear: number; reason: string }[] = [
  {
    fiscalYear: 2015,
    reason:
      "The City of Providence Expenditures dataset (u4ks-kiwa) starts with FY2017 (July 2016); its description says it lists vendor payments made since FY2017. The portal's older Expenditure by Department table (akdv-76zs, FY2010-FY2014) has no payees.",
  },
  {
    fiscalYear: 2016,
    reason:
      "The City of Providence Expenditures dataset (u4ks-kiwa) starts with FY2017 (July 2016); no payment-level dataset for FY2016 is published on the portal.",
  },
];

// Reviewed with run.ts --review (December 14, 2026): companies, nonprofits, schools and public
// bodies whose names carry no legal form or institution word the detector reads. Left out as
// doubtful: firms named for people (law, accounting, architecture and trade firms carrying
// founders' surnames), and names that are only initials or a label.
const KNOWN_ORGANIZATIONS: ReadonlySet<string> = new Set(
  [
    "SODEXO-SCHOOL DEPARTMENT",
    "SODEXO-CITY OF PROV ONLY",
    "OCEAN STATE ACADEMY CRANSTON",
    "OCEAN STATE ACADEMY LEARNING",
    "THE VILLAGE GREEN CHARTER SCHO",
    "CONDUENT STATE & LOCAL",
    "CONDUENT STATE & LOCAL SOLUTIO",
    "CDW GOVERNMENT",
    "THE COLLEGE BOARD",
    "URBAN COLLABORATIVE",
    "THE MET",
    "SPURWINK RI",
    "NRG BUSINESS MARKETING",
    "FLEET MASTER",
    "CROSSROADS RHODE ISLAND",
    "BLUE CROSS/BLUE SHIELD OF RI",
    "BLUE CROSS & BLUE SHIELD OF RI",
    "ACHIEVEMENT FIRST",
    "ACCESS POINT RI",
    "SONITROL",
    "SONITROL NEW ENGLAND",
    "BLUE MEDICARE RX",
    "PRISM STREETLIGHTS",
    "CUSTOM COMPUTER SPECIALIST",
    "PASA",
    "ENCORE FIRE SUPPRESSION",
    "Providence Preparatory",
    "NUESTRO MUNDO PUBLICE CHARTER",
    "ECONOMY MOVERS & STORAGE",
    "AT&T",
    "YOUTHBUILD PREPARATORY",
    "VERIZON",
    "VERIZON NEW ENGLAND",
    "FIRSTWORKS",
    "BOYS & GIRLS CLUBS OF PROV",
    "CENGAGE LEARNINIG",
    "ALLIANZ LIFE",
    "TD AMERITRADE",
    "PROVIDENCE JOURNAL",
    "NEW ENGLAND BASECAMP",
    "EXXON MOBIL",
    "ABLE INDUSTRIAL SWEEPING",
    "RHODE ISLAND ZOOLOGICAL SOC",
    "REAL ESTATE RESEARCH",
    "RAD SPORTS",
    "NEWSELA",
    "NEW ENGLAND PSYCHOLOGICAL",
    "House of Hope CDC",
    "HIGH OUTPUT",
    "DOWNTOWN PROVIDENCE PARK",
    "DESIGNX RI",
    "COLUMBUS DOOR",
    "CELL STAFF",
    "C3 Wellbeing",
    "BUILDING FUTURES",
  ].map(nameKey),
);
const KNOWN_GOVERNMENTS: ReadonlySet<string> = new Set(
  ["RIPTA", "DCYF", "RIHEBC", "RHODE ISLAND TRAFFIC TRIBUNAL"].map(nameKey),
);

/** Names are published as written (cut at 30 characters); spacing is tidied. */
export const providenceCleanName = (raw: string): string => raw.replace(/\s+/g, " ").trim();

/** The type given to a payee whose name joins a person's name to another ("56 ASSOC & JANE
 *  QUIMBY, JR"): counted with payments to individuals. */
export const JOINT_PERSON_TYPE = "name joined with a person's name (& or AND)";

/**
 * A payee name that joins a person's name to another with "&" or "AND": the payee may be a firm,
 * but the name carries a person's, so it is counted with payments to individuals. Names whose
 * parts are surnames only ("QUIMBY & ZEPHYR, LLP") are left to the shared detector.
 */
export function providenceJointPerson(raw: string): boolean {
  const parts = providenceCleanName(raw).split(/\s+(?:&|AND)\s+/i);
  if (parts.length < 2) return false;
  return parts.some((p) => classifyName(p.replace(/[,\s]+$/, "")).kind === "person");
}

/** The type of a payee, from its name as published. */
export const providencePayeeType = (raw: string): string | null =>
  providenceJointPerson(raw) ? JOINT_PERSON_TYPE : null;

export const PROVIDENCE_PRIVACY: PrivacyConfig = {
  redactedLabels: [],
  bulkLabels: [],
  isIndividualType: (t) => t === JOINT_PERSON_TYPE,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  knownOrganizations: KNOWN_ORGANIZATIONS,
  knownGovernments: KNOWN_GOVERNMENTS,
  cleanName: providenceCleanName,
};

/** Readable names for services the dataset spells in capitals or with typos, by the published
 *  label without its "(Alt-fund)" mark. */
export const PROVIDENCE_AGENCY_NAMES: Readonly<Record<string, string>> = {
  "Prov. Public Schools": "Providence Public Schools",
  "COMMUNITY DEVELPMT BLOCK GRANT": "Community Development Block Grant Fund",
  "SPECIAL NEIGHBORHOOD FUND": "Special Neighborhood Fund",
  "PRA FUND": "PRA Fund",
  "LEAD GRANT FUND": "Lead Grant Fund",
  "NEIGHBORHODD HOUSING FUND": "Neighborhood Housing Fund",
  "PEDP-COMMERCIAL": "PEDP Commercial Fund",
  "PEDP-INDUSTRIAL": "PEDP Industrial Fund",
  "BOTANICAL GARDENS OPERATIONS": "Botanical Gardens Operations Fund",
  "Rw Park Casino Fund": "Roger Williams Park Casino Fund",
  "BuildInsp-Revolving": "Building Inspection Revolving Fund",
  "General (Non-Departmental)": "General (Non-Departmental)",
};
