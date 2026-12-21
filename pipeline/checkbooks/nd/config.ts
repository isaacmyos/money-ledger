// North Dakota: the Office of Management and Budget's (OMB) Financial Transparency "Mass Download",
// one Excel workbook of checkbook lines per fiscal year (www.omb.nd.gov/financial-transparency/
// dashboards/mass-download). Field meanings were checked against the values, not only the column
// labels (docs/checkbooks-adding-a-state.md, step 2):
// - Columns: Biennium, Fiscal Year ("SFY-25"), Date (an Excel day number), Agency, Vendor, City,
//   State, Expenditure Category ("712000 - Grants, Benefits & Claims"; the code is missing before
//   FY2019), Detailed Expenditure Category, Fund (Description), CFDA Value (from FY2025), Amount.
//   Header spellings and the column count change between years, so columns are found by name.
// - Each workbook holds one state fiscal year (July to June); every line carries that year and a
//   payment date inside it. A workbook has several sheets of 65,000 rows, each with the header.
// - Agency is the paying state agency or university; "Unknown" (FY2020, FY2024-FY2026) is OMB's
//   label for lines without one (mostly purchasing-card lines).
// - Vendor is the payee. Where the name is withheld, OMB writes the line's own Detailed Expenditure
//   Category in its place ("Grants To Individuals", "Individual Tax Refund", "Scholarships"). For
//   employees and other people paid travel and the like, City is "Exempt" (address withheld). People
//   are otherwise written "LAST,FIRST MIDDLE"; public bodies often "BISMARCK,CITY OF".
// - Amounts are dollars with float noise ("322.70999999999998"); negative lines are refunds,
//   reversals and credits within the year.
// - From FY2026 the workbooks also carry OMB's ledger entries recorded without a payee (Vendor and
//   City "N/A"): revenues, payroll, transfers between funds and payments made through other
//   systems ($31.3 billion of entries in FY2026). They are not payments to a payee and are left out,
//   so FY2026 is read as the earlier years are.
// - FY2010-FY2013 workbooks hold $0.47-0.77 billion a year (against $5.1 billion in FY2014): school
//   aid, tax distributions and most grants are absent. They are not read.
import { classifyName } from "../lib/person.ts";
import type { PrivacyConfig } from "../lib/privacy.ts";
import { nameKey } from "../../../shared/names.ts";
import { capture, must } from "../../../shared/must.ts";

export const ND = {
  st: "nd",
  fips: "38",
  postal: "ND",
  name: "North Dakota",
  fiscalYearStartMonth: 7,
  rawDir: "data/raw/checkbooks/38",
  page: "https://www.omb.nd.gov/financial-transparency/dashboards/mass-download",
  /** FY2014 is the first workbook that holds the whole checkbook. */
  firstYear: 2014,
  /** The latest complete fiscal year (FY2026 ended June 30, 2026; FY2027 is in progress). */
  lastYear: 2026,
  topPayees: 100,
} as const;

/** Workbook URLs as the Mass Download page links them (checked 2026-12-12). */
export function workbookUrl(fy: number): string {
  const yy = String(fy % 100).padStart(2, "0");
  const site = fy >= 2026 ? "default" : "www";
  return `https://www.omb.nd.gov/sites/${site}/files/documents/financial-transparency/transparency/mass_download_fy${yy}.xlsx`;
}

export const workbookPath = (fy: number) =>
  `${ND.rawDir}/mass_download_fy${String(fy % 100).padStart(2, "0")}.xlsx`;

export const ND_MISSING_YEARS = [2010, 2011, 2012, 2013].map((fiscalYear) => ({
  fiscalYear,
  reason:
    "OMB's Mass Download workbook for this year holds only part of the checkbook ($0.47-0.77 billion a year for FY2010-FY2013, against $5.1 billion in FY2014): aid to school districts, tax distributions to local governments and most grants are absent, and OMB does not say why. The year is left out rather than shown as a partial total.",
}));

/** Vendor value of OMB's ledger entries without a payee (FY2026 onward); not payments. */
export const LEDGER_ENTRY_VENDOR = "N/A";

/** City value that marks a payee whose address OMB withholds: people (employees and others). */
export const EXEMPT_CITY = "Exempt";
export const EXEMPT_TYPE = "address withheld (City 'Exempt')";
/** "LAST,FIRST MIDDLE" with no organization signal: the form PeopleSoft gives people's names. */
export const PERSON_FORM_TYPE = "PeopleSoft person name form (LAST,FIRST)";
/** A public body by its name (a school district, county, city, township, water district or the
 *  state-owned bank): set from `ndPayeeType` in categories.ts, so such payees are listed as
 *  governments. Read only after every person check. */
export const PUBLIC_BODY_TYPE = "public body by name";

export function peopleSoftPersonForm(name: string): boolean {
  const n = name.trim();
  if (!/^[A-Za-z][A-Za-z' .-]*,[A-Za-z]/.test(n)) return false;
  return classifyName(n.replace(/,/g, " ")).kind !== "organization";
}

/**
 * Withheld-name labels (the line's own expense description written as the vendor) that stand for
 * many payees of every kind (companies, farms, estates as well as people): tax and fee refunds,
 * commodity check-off refunds, unclaimed property and credit payments. Shown as not itemized.
 * Every other withheld label stands for people (grants to individuals, scholarships, juror fees,
 * contract attorneys, students' travel) and is counted with payments to individuals.
 */
export function isBulkLabel(label: string): boolean {
  if (/individual|homestead/i.test(label)) return false;
  return /\b(refunds?|refun|unclaimed property|credit payments|assessments?)\b/i.test(label);
}

/** Expense codes for the category names OMB wrote without a code (FY2014-FY2018), as OMB codes
 *  the same names from FY2019. "Refunds" and "Transfers Out" are the expense accounts 714000 and
 *  722000 (the only ones of those names before FY2019). */
export const CATEGORY_CODES: Readonly<Record<string, string>> = {
  "Grants, Benefits & Claims": "712000",
  "Tax Dist to Government Units": "713000",
  "Other Capital Payments": "683000",
  Refunds: "714000",
  "Operating Fees and Services": "621000",
  "Transfers Out": "722000",
  "Professional Fees and Services": "623000",
  "Cost of Goods Sold": "651000",
  "IT Contractual Services and Re": "603000",
  "Land and Buildings": "682000",
  Travel: "521000",
  "IT - Data Processing": "601000",
  Utilities: "561000",
  "Bldg, Grounds, Vehicle Supply": "534000",
  "Supplies - IT Software": "531000",
  "Rentals/Leases - Bldg/Land": "582000",
  "Supply/Material - Professional": "532000",
  Repairs: "591000",
  "Waivers/Scholarships/Fellowshi": "661000",
  "Food and Clothing": "533000",
  "Motor Vehicles": "692000",
  "Subcontracts and Subrecipients": "624000",
  Insurance: "571000",
  "Equipment Over $5000": "691000",
  "IT - Communications": "602000",
  "Miscellaneous Supplies": "535000",
  "Professional Development": "611000",
  "Extra Repairs/Deferred Main": "684000",
  "Other Equipment under $5,000": "552000",
  "Medical, Dental and Optical": "625000",
  "Rentals/Leases-Equipment&Other": "581000",
  "IT Equipment under $5,000": "551000",
  Postage: "541000",
  Printing: "542000",
  "Office Supplies": "536000",
  "IT Equip / Software Over $5000": "693000",
  "Other Expenses": "632000",
  "Fringe Benefits": "516000",
  "Bond Payments": "701000",
  "IT Equipment Over $5000": "693000",
  "Salaries - Faculty": "515000",
  "Office Equip & Furniture-Under": "553000",
  "Miscellaneous Expenses": "631000",
  "Capital Assets": "681000",
  "Salaries - Permanent": "511000",
  "Travel International": "522000",
  "Other Additions/Deductions": "715001",
  "Salaries-Regular - Benefitted": "511000",
  "Participant Support": "622000",
  "Salaries - Other": "512000",
  "Non Operating Expenses": "671000",
  "Temporary Salaries": "513000",
  "Benefits Paid to Participants": "716020",
  "Temp-Salaries-NonBenefitted": "513000",
  Overtime: "514000",
  "Interest Expense": "641000",
};

/** Split OMB's "712000 - Grants, Benefits & Claims" into its code and name; an uncoded name takes
 *  its code from CATEGORY_CODES, and a blank category is "none". */
export function splitCategory(raw: string): { code: string; name: string } {
  const text = raw.trim();
  const m = /^(\d{6})\s*-\s*(.*)$/.exec(text);
  if (m) return { code: capture(m, 1), name: capture(m, 2).trim() };
  if (text === "") return { code: "none", name: "No expenditure category" };
  return { code: CATEGORY_CODES[text] ?? text, name: text };
}

/**
 * One name per agency across the years: OMB's labels changed in FY2021 ("Treasurer's Office" to
 * "State Treasurer", "Transportation, Department of" to "Department of Transportation"). Only
 * relabelings of the same agency are combined; renamed or merged agencies (the State Water
 * Commission and the Department of Water Resources) keep their own names.
 */
const AGENCY_NAMES: Readonly<Record<string, string>> = {
  "Agriculture Department": "Department of Agriculture",
  "Arts, ND Council on the": "Council on the Arts",
  "Attorney Generals Office": "Attorney General",
  "Auditors Office, ND State": "State Auditor's Office",
  "Barley Council": "Barley Council",
  "ND Barley Council": "Barley Council",
  "Commerce Department": "Department of Commerce",
  "Corrections & Rehab": "Department of Corrections and Rehabilitation",
  "Dept. of Corrections & Rehab.": "Department of Corrections and Rehabilitation",
  "Dairy Products Promotion Comm": "Dairy Promotion Commission",
  "Dairy Promotions Commission": "Dairy Promotion Commission",
  "Fair Association": "State Fair",
  "ND State Fair": "State Fair",
  "Historical Society ND, State": "State Historical Society",
  "Insurance Department": "Insurance Commissioner",
  "Information Technology Dept": "Information Technology Department",
  "Job Service": "Job Service North Dakota",
  "Job Service ND": "Job Service North Dakota",
  "Labor, Department of": "Department of Labor and Human Rights",
  "ND Depart of Labor&Human Right": "Department of Labor and Human Rights",
  "ND Department of Trust Lands": "Department of Trust Lands",
  "ND Horse Racing Commission": "Racing Commission",
  "ND Racing Commission": "Racing Commission",
  "ND Securities Department": "Securities Department",
  "ND Stockmen's Association": "Stockmen's Association",
  "ND Veterans' Home": "Veterans' Home",
  "Veterans Home": "Veterans' Home",
  "ND Wheat Commission": "Wheat Commission",
  "NDUS System Info Tech Services": "NDUS System Information Technology Services",
  "North Dakota State College Sci": "North Dakota State College of Science",
  "Office of Management and Bdgt": "Office of Management and Budget",
  "Office of Management & Budget": "Office of Management and Budget",
  "Parks and Recreation Dept": "Parks and Recreation Department",
  "Parks & Recreation": "Parks and Recreation Department",
  "Public Employees Retire System": "Public Employees Retirement System",
  "Retirement and Invest Office": "Retirement and Investment Office",
  "Retirement & Investment Office": "Retirement and Investment Office",
  "Seed Department": "State Seed Department",
  "Tax Commissioner": "State Tax Commissioner",
  "Tobacco Prevention & Control": "Tobacco Prevention and Control",
  "Transportation, Department of": "Department of Transportation",
  "Treasurer's Office": "State Treasurer",
  "Veterans Affairs Dept": "Department of Veterans Affairs",
  "Veterans Affairs": "Department of Veterans Affairs",
  "Veterinary Med Exam Brd": "Board of Veterinary Medical Examiners",
  "Water Commission, ND State": "State Water Commission",
  "Workforce Safety & Insurance": "Workforce Safety and Insurance",
  "Dry Pea & Lentil Council": "Dry Pea and Lentil Council",
  "Health Department": "Department of Health",
  Unknown: "Agency not recorded (OMB's 'Unknown')",
};

export function ndAgencyName(raw: string): string {
  const t = raw.trim();
  return AGENCY_NAMES[t] ?? t;
}

/** Strip quotes and padding; squeeze spaces. */
export function ndCleanName(raw: string): string {
  const name = raw
    .replace(/^"+|"+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  // The state-owned bank is written both ways; one name keeps it one payee.
  return name === "BANK OF ND" ? "BANK OF NORTH DAKOTA" : name;
}

/** "BISMARCK,CITY OF" → "CITY OF BISMARCK"; "TREASURERS OFFICE,ND" → "ND TREASURERS OFFICE". */
export function ndDisplayName(spelling: string): string {
  const m = /^([^,]+),\s*(.+)$/.exec(spelling);
  if (!m) return spelling;
  const [, head, tail] = m;
  if (
    / OF$/i.test(must(tail, "tail")) ||
    /^(ND|NORTH DAKOTA|STATE|NATL|US|UNITED STATES)$/i.test(must(tail, "tail"))
  )
    return `${tail} ${head}`;
  return spelling;
}

/**
 * Reviewed with `run.ts --review` (2026-12-12): organizations whose names carry no legal form or
 * institutional word. Each was checked against the agencies and expense details that paid it.
 */
const KNOWN_ORGANIZATIONS: string[] = [
  "ODNEY ADVERTISING", // advertising agency (Bismarck), paid for state tourism and campaigns
  "MINITEX", // library resource-sharing network, paid by the State Library and universities
  "BLUE CROSS BLUE SHIELD OF ND", // health insurer
  "GRAND FARM RESEARCH & EDUC INITIATIVE", // agricultural technology nonprofit (Fargo)
  "CATHOLIC CHARITIES NORTH DAKOTA", // social services nonprofit
];

/** Reviewed public bodies whose names carry no government word. */
const KNOWN_GOVERNMENTS: string[] = [
  "BANK OF ND", // Bank of North Dakota: the state-owned bank, which receives tax distributions for local governments
  "BANK OF NORTH DAKOTA",
];

export function ndPrivacy(withheldLabels: ReadonlySet<string>): PrivacyConfig {
  const labels = [...withheldLabels].sort();
  return {
    redactedLabels: labels.filter((l) => !isBulkLabel(l)),
    bulkLabels: labels.filter((l) => isBulkLabel(l)),
    isIndividualType: (t) => t === EXEMPT_TYPE || t === PERSON_FORM_TYPE,
    isOrganizationType: () => false,
    isGovernmentType: (t) => t === PUBLIC_BODY_TYPE,
    knownOrganizations: new Set(KNOWN_ORGANIZATIONS.map(nameKey)),
    knownGovernments: new Set(KNOWN_GOVERNMENTS.map(nameKey)),
    cleanName: ndCleanName,
  };
}

/**
 * FY2025 ACFR, Statistical Section, Schedule 4 "Changes in Fund Balances, Governmental Funds, Last
 * Ten Fiscal Years" (modified accrual), row "Total Expenditures", in dollars.
 */
export const ND_ACFR = {
  url: "https://www.omb.nd.gov/sites/www/files/documents/financial-transparency/cafr/2025-acfr.pdf",
  path: `${ND.rawDir}/acfr/2025-acfr.pdf`,
  printedPages: "232-233",
  pdfPages: "235-236",
} as const;

export const ND_ACFR_EXPENDITURES: Readonly<Record<number, number>> = {
  2016: 6_149_353_280,
  2017: 5_696_433_510,
  2018: 5_423_677_675,
  2019: 5_616_158_014,
  2020: 5_685_809_372,
  2021: 6_721_415_229,
  2022: 7_067_038_912,
  2023: 7_773_335_718,
  2024: 7_836_339_082,
  2025: 8_399_103_070,
};
