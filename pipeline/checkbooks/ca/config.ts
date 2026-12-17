// California: Open FI$Cal's expenditure downloads (open.fiscal.ca.gov/download-expenditures.html),
// published by the Department of FI$Cal as monthly CSV files on Azure blob storage, listed by
// "pointer" CSV files that the download pages read. Field meanings were checked against values
// (docs/checkbooks-adding-a-state.md, step 2); see the notes beside each constant.
import type { PrivacyConfig } from "../lib/privacy.ts";
import type { RatioBand } from "../lib/reconcile.ts";
import { nameKey } from "../../../shared/names.ts";

const BLOB = "https://adwoutputfilesadlsstore.blob.core.windows.net/transparency";

export const CA = {
  st: "ca",
  fips: "06",
  postal: "CA",
  name: "California",
  fiscalYearStartMonth: 7,
  rawDir: "data/raw/checkbooks/06",
  downloadPage: "https://open.fiscal.ca.gov/download-expenditures.html",
  termsUrl: "https://open.fiscal.ca.gov/terms-of-use.html",
  /** Lists of the files behind the "Monthly Spending/Vendor Transaction Files" and "Department
   *  Spending Transaction Files" pages. */
  pointers: {
    spending: `${BLOB}/MonthlySpendingTransactionPointer/MonthlySpendingTransactionPointer.csv`,
    vendor: `${BLOB}/MonthlyVendorTransactionPointer/MonthlyVendorTransactionPointer.csv`,
    dept: `${BLOB}/DepartmentSpendingTransactionPointer/DepartmentSpendingTransactionPointer.csv`,
  },
  pointerPages: {
    spending: "https://open.fiscal.ca.gov/monthly_spending_transaction.html",
    vendor: "https://open.fiscal.ca.gov/monthly_vendor_transaction.html",
    dept: "https://open.fiscal.ca.gov/dept_spending_transaction.html",
  },
  /** FY2017 = "FY16" in Open FI$Cal's file names (July 2016 to June 2017): the first published.
   *  Its files and FY2018's and FY2019's are read for the coverage notes only (see CA_MISSING_YEARS). */
  firstFileYear: 2017,
  /** The first year with the large departments on FI$Cal: the first year shown. */
  firstYear: 2020,
  /** The latest complete fiscal year in the files (FY2025 = "FY24", July 2024 to June 2025). */
  lastYear: 2025,
  /** Years whose department files are summed for the independent total: the three shown years with
   *  the smallest downloads (about 47 GB together), since every year would double 115 GB. */
  deptTotalYears: [2020, 2021, 2024],
  topPayees: 100,
} as const;

/** Open FI$Cal names a fiscal year by the calendar year it begins in: FY2025 is "FY24". */
export const fileYear = (fy: number): string => String(fy - 1 - 2000).padStart(2, "0");

/** How the year's spending not on a vendor line is shown among payees. */
export const NOT_ITEMIZED_LABEL =
  "Spending recorded without a vendor name (payroll, accruals, journal entries and transfers)";

export const CA_PRIVACY: PrivacyConfig = {
  // Open FI$Cal replaces protected payees with "CONFIDENTIAL" (and a few lines have no name).
  redactedLabels: ["CONFIDENTIAL"],
  bulkLabels: [NOT_ITEMIZED_LABEL],
  // The vendor files carry no entity type.
  isIndividualType: () => false,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  // Reviewed with run.ts --review (2026-12-12): companies, joint ventures of construction companies
  // and public bodies whose names carry no evidence in their words. "DOI SINGLE PAY" is left out:
  // the label does not say who was paid.
  knownOrganizations: new Set<string>(
    [
      "SOCALGAS",
      "DRAGADOS FLATIRON JV",
      "TUTOR PERINI ZACHRY PARSONS",
      "SUKUT ODIN P31 JW BAMFORD",
      "GOODFELLOW-TEICHERT-ODIN A JV",
      "FORGEN DRC JV",
      "FIDUCIARY TRUST INTERNATL CA",
      // Organizations whose words read as a government's (see docs/checkbooks-requests.md).
      "YMCA OF SAN DIEGO COUNTY",
      "PRIME THERAPEUTICS STATE",
    ].map(nameKey),
  ),
  knownGovernments: new Set<string>(
    [
      "SAN JOAQUIN VALLEY UNIFIED AIR",
      "TREASR OF SAN LUIS OBISPO CNTY",
      "CHABOT-LAS POSITAS COMM",
      // Public bodies the name words do not mark as government.
      "COMMUNITY COLLEGES-BD OF GO",
      "INLAND EMPIRE UTILITIES AGENCY",
      "L A CNTY METRO TRANS AUTH",
      "PEN CORRIDOR JOINT POWERS BD",
      "RANCHO SANTIAGO COMM COLLEGE",
      "REGENTS OF THE UNIV OF CA",
      "REGENTS OF THE UNIV OF CA SF",
      "REGENTS OF UNIV OF CA DAVIS",
      "REGENTS OF UNIVERSITY OF CA",
      "SACRAMENTO CNTY OFFICE OF EDUC",
      "SAN DIEGO ASSN OF GOVERNMENTS",
      "SAN DIEGO CO HLTH & HUM SVC AG",
      "SAN DIEGO METRO TRANSIT SYSTEM MTS",
      "SO CA ASSN OF GOVERNMENTS",
      "US FOREST SERVICE",
      "USDA FOREST SERVICE",
      "OFC TECH & SLTNS INTEGRATION",
    ].map(nameKey),
  ),
};

/** Acronyms kept uppercase in agency names. */
export const CA_ACRONYMS = new Set(["CA", "CSU", "SF", "LA", "ABLE", "HOPE", "FI"]);

/** Readable names where FI$Cal's 30-character department label is too cut down to expand by rule. */
export const CA_AGENCY_NAMES: Readonly<Record<string, string>> = {
  "State Dept Hlth Care Services": "Department of Health Care Services",
  "Business & Economic Developmnt": "Governor's Office of Business and Economic Development",
  "Sec Gov't Operations Agency": "Government Operations Agency",
  "Bus Consmer Svcs & Hsng Secty": "Business, Consumer Services and Housing Agency",
  "Sec Transportation Agency": "California State Transportation Agency",
  "Sec Health & Human Services": "California Health and Human Services Agency",
  "Sec Natural Resources": "California Natural Resources Agency",
  "Sec Environment Protection": "California Environmental Protection Agency",
  "Sec LaborWorkforce Develop": "Labor and Workforce Development Agency",
  "Inspector General Office": "Office of the Inspector General",
  "Gov Ofc Serv and Community Eng": "Governor's Office of Service and Community Engagement",
  "Office of Emergency Services": "Governor's Office of Emergency Services",
  "Office of Lieutenant Governor": "Office of the Lieutenant Governor",
  "Debt & Investment Advisory Com": "California Debt and Investment Advisory Commission",
  "HOPE for Children Trust Acct": "HOPE for Children Trust Account",
  "Debt Limit Allocation Commitee": "California Debt Limit Allocation Committee",
  "Tax Credit Allocation Commitee": "California Tax Credit Allocation Committee",
  "Alternative Energy & Adv Trans":
    "Alternative Energy and Advanced Transportation Financing Authority",
  "Pollution Control Fin Auth": "California Pollution Control Financing Authority",
  "Health Facilities Fin Auth": "California Health Facilities Financing Authority",
  "CalSavers Retirement Savings B": "CalSavers Retirement Savings Board",
  "Dept of Finan Protec and Innov": "Department of Financial Protection and Innovation",
  "California Privacy Protection": "California Privacy Protection Agency",
  "Dept Alcoholic Beverage Cntrl": "Department of Alcoholic Beverage Control",
  "Alcoholic Beverage Cntl Appeal": "Alcoholic Beverage Control Appeals Board",
  "High-Speed Rail Auth Ofc Inspe": "High-Speed Rail Authority, Office of the Inspector General",
  "Dept of the CA Highway Patrol": "California Highway Patrol",
  "CAL FIRE": "CAL FIRE (Department of Forestry and Fire Protection)",
  "Office of Energy Infrastructur": "Office of Energy Infrastructure Safety",
  "Energy Resources Conservation": "California Energy Commission",
  "Santa Monica Mtns Conservancy": "Santa Monica Mountains Conservancy",
  "SF Bay Conservation Commission": "San Francisco Bay Conservation and Development Commission",
  "San Gabriel & Lower LA Rivers":
    "San Gabriel and Lower Los Angeles Rivers and Mountains Conservancy",
  "Coachella Valley Mtns Conser": "Coachella Valley Mountains Conservancy",
  "Sacramento-San Joaquin Delta": "Sacramento-San Joaquin Delta Conservancy",
  "State Water Resources Control": "State Water Resources Control Board",
  "Dept Toxic Substances Control": "Department of Toxic Substances Control",
  "Resources Recycling & Recovery": "Department of Resources Recycling and Recovery (CalRecycle)",
  "Env'l Health Hazard Assessment": "Office of Environmental Health Hazard Assessment",
  "Developmental Disabilities": "State Council on Developmental Disabilities",
  "Emergency Medical Service Auth": "Emergency Medical Services Authority",
  "Health Care Access and Informa": "Department of Health Care Access and Information",
  "Mental Health Srvcs Oversight": "Mental Health Services Oversight and Accountability Commission",
  "Community Srvcs & Development": "Department of Community Services and Development",
  "CA Health Benefit Exchange": "Covered California (Health Benefit Exchange)",
  "Independent Living Council": "State Independent Living Council",
  "State & Community Corrections": "Board of State and Community Corrections",
  "Institute for Regenerative Med": "California Institute for Regenerative Medicine",
  "Board of Trustees-Fiscal Mgmt": "California State University, Board of Trustees",
  "CSU Health Ben for Ret  Annuit":
    "California State University, Health Benefits for Retired Annuitants",
  "Polytechnic University Pomona": "California State Polytechnic University, Pomona",
  "Cal-Poly San Luis Obispo": "California Polytechnic State University, San Luis Obispo",
  "Community Colleges-Bd of Gov": "California Community Colleges, Board of Governors",
  "Employment Development Dept": "Employment Development Department",
  "CA Workforce Investment Board": "California Workforce Development Board",
  "Agricultural Labor Relation Bd": "Agricultural Labor Relations Board",
  "Dept of Tax and Fee Admin": "California Department of Tax and Fee Administration",
  "Victim Compensation Board CA": "California Victim Compensation Board",
  "Peace Officer Standards & Trng": "Commission on Peace Officer Standards and Training",
  "State Compensation Insurnce Fd": "State Compensation Insurance Fund",
  "Fair Political Practices Comm": "Fair Political Practices Commission",
  "Status of Women & Girls Comm": "Commission on the Status of Women and Girls",
  "Comm on Asian & Pacf Islndr Af": "Commission on Asian and Pacific Islander American Affairs",
  "Financial Information System":
    "Department of FI$Cal (Financial Information System for California)",
  "Commission on States Mandates": "Commission on State Mandates",
  "Teacher Credentialing Comm": "Commission on Teacher Credentialing",
  "Native American Heritage Comm": "Native American Heritage Commission",
  "Comm on Judicial Performance": "Commission on Judicial Performance",
  "Citizens Redistricting Comm": "Citizens Redistricting Commission",
  "Scholarshare Investment Board": "ScholarShare Investment Board",
  "Educational Facilities Auth": "California Educational Facilities Authority",
};

/** "CA State Library" → "California State Library"; "CSU Chico" → "California State University, Chico". */
export function caAgencyLabel(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, " ")
    .replace(/^CA /, "California ")
    .replace(/ of CA$/, " of California")
    .replace(/^CSU (.+)$/, "California State University, $1");
}

/**
 * The State Controller's ACFR for FY2025, statistical section, "Schedule of Changes in Net
 * Position, For the Past Ten Fiscal Years" (accrual basis, thousands). sco.ca.gov refuses this
 * workspace (a Cloudflare challenge), so the PDF was opened in a browser on 2026-12-12: its sha256
 * was computed there from the downloaded bytes, and the figures were read from PDF pages 326-329.
 */
export const CA_ACFR = {
  url: "https://www.sco.ca.gov/Files-ARD/ACFR/ACFR25web.pdf",
  retrieved: "2026-12-12",
  sha256: "9a55cb5b55cb03d353ce8d56934d0c5ce78468839ea81b1d69920658963eb6bd",
  bytes: 13_719_548,
  dataset:
    'Statistical section, "Schedule of Changes in Net Position, For the Past Ten Fiscal Years" (PDF pages 326-329; accrual basis, in thousands): governmental activities, row "Total expenses", FY2020-FY2025; read in a browser because sco.ca.gov refuses automated downloads, with the sha256 of the 13,719,548-byte PDF computed there',
  /** Governmental activities, total expenses (thousands). */
  governmentalExpenses: {
    2020: 343_711_901,
    2021: 492_780_843,
    2022: 419_137_076,
    2023: 404_441_937,
    2024: 437_257_435,
    2025: 474_805_489,
  } as Readonly<Record<number, number>>,
  /** Business-type activities, total expenses (thousands), for the notes: unemployment programs
   *  are 23.6, 55.7, 15.0, 15.5, 18.2 and 21.4 billion of these. */
  businessTypeExpenses: {
    2020: 43_241_873,
    2021: 76_237_350,
    2022: 36_169_313,
    2023: 37_441_160,
    2024: 41_338_958,
    2025: 45_175_135,
  } as Readonly<Record<number, number>>,
} as const;

/**
 * Checkbook (without the Employment Development Department's benefit lines) against Census general
 * expenditure. Observed FY2020-FY2024: 0.73-0.82, and 0.97 in FY2021.
 */
export const CA_CENSUS_BAND: RatioBand = {
  low: 0.65,
  high: 1.1,
  maxDrift: 0.25,
  explanation:
    "Expected gap: Census general expenditure counts every state department and the University of California's own spending, while Open FI$Cal leaves out departments that keep their own accounting systems (among them Transportation, Corrections and Rehabilitation, Motor Vehicles and Justice; Open FI$Cal puts its share at about 79% of budgetary expenditures), so the checkbook sits lower; the checkbook in turn holds expense transfers between funds and accruals that Census does not count as spending. Unemployment and disability benefits, which Census counts as insurance trust spending, are taken out before comparing. FY2021 sits highest (0.97): that year's checkbook holds the pandemic federal aid paid through the Department of Education and other departments (aid to schools $155 billion against $69 billion in FY2020).",
};

/**
 * Checkbook (without the Employment Development Department's benefit lines) against the ACFR's
 * governmental activities expenses. Observed FY2020-FY2025: 0.74-0.98.
 */
export const CA_ACFR_BAND: RatioBand = {
  low: 0.7,
  high: 1.05,
  maxDrift: 0.15,
  explanation:
    "Expected gap: the ACFR's governmental activities expenses are accrual-basis expenses of every department, including those outside Open FI$Cal (Transportation, Corrections and Rehabilitation and others) and non-cash expenses such as depreciation and pension and retiree health costs; the checkbook holds the spending entries of the departments in Open FI$Cal, including the California State University campuses, which the ACFR reports as business-type activities. The ratio rose from 0.74 in FY2021 to about 0.98 by FY2024; the files do not say why.",
};

export const CA_SCOPE = {
  includes: [
    "Every spending transaction in Open FI$Cal's monthly spending files from fiscal year 2020 (July 2019): the departments that keep their books in FI$Cal, plus some that report to it.",
    "Payroll: salaries, wages and staff benefits, as totals by department and account, never by person.",
    "Medi-Cal payments by the Department of Health Care Services, school apportionments by the Department of Education, unemployment and disability benefits paid by the Employment Development Department, and grants to counties, cities and other local agencies.",
    "Accounting entries that are not payments to anyone: expense transfers between funds, internal cost recoveries and adjustments, which can be negative.",
    "Payees from Open FI$Cal's monthly vendor files, the payment lines that carry a vendor name; spending without a vendor name is shown as not itemized.",
  ],
  excludes: [
    "Departments not in Open FI$Cal's list of included departments, which keep their own accounting systems, among them the Department of Transportation, the Department of Corrections and Rehabilitation, the Department of Motor Vehicles, the Department of Justice and the public employees' and teachers' retirement systems; Open FI$Cal says its data represent about 79% of the state's budgetary expenditures.",
    "California State Lottery prizes and retailer compensation paid by retailers (Open FI$Cal shows only part of Lottery spending).",
    "Fiscal years 2015 and 2016 (not published) and 2017 to 2019 (published only for the departments then on FI$Cal), and fiscal year 2026 (incomplete when the files were uploaded).",
    "Names of people and payees Open FI$Cal lists as CONFIDENTIAL: they are counted together as payments to individuals.",
  ],
};

export const CA_NOTES: string[] = [
  "Open FI$Cal's spending files are the state's accounting entries for spending, not a list of checks: they include payroll, accruals, transfers between funds and adjustments, some of them negative. Its vendor files hold the payment lines that carry a vendor name; the difference is shown among payees as not itemized.",
  "Departments moved onto FI$Cal in waves from 2016; the files for fiscal years 2017 to 2019 hold only the departments then on the system, so the checkbook starts in fiscal year 2020.",
  "Each fiscal year is the files' own fiscal year and accounting period (period 1 is July); entries posted after a month closes appear in that month's file, and the files were read as uploaded on 2026-08-01.",
  "Medi-Cal payments are recorded by the Department of Health Care Services by account and program, not by provider; unemployment and disability benefits by the Employment Development Department as totals, not by person.",
  "The Department of Education's expense transfers move school money between funds (tens of billions of dollars a year, positive and negative); they are shown as transfers between state accounts.",
  "Open FI$Cal publishes each month's file without vendor names for all spending and with vendor names for a subset; payees the state withholds are listed as CONFIDENTIAL and counted with payments to individuals.",
];
