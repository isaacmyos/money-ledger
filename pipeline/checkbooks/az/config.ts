// Arizona: the Arizona Financial Transparency Portal's "Fiscal Year Downloads" (OpenBooks), an
// OpenGov-hosted CKAN dataset of bulk files, one or more per fiscal year, each holding every
// transaction the state's accounting system (AFIS) posted that year: expenditures ("EX") and
// revenues ("RV"). Field meanings were checked against values (docs/checkbooks-adding-a-state.md,
// step 2); see the notes beside each constant.
import type { PrivacyConfig } from "../lib/privacy.ts";
import type { RatioBand } from "../lib/reconcile.ts";
import { nameKey } from "../../../shared/names.ts";

export const AZ = {
  st: "az",
  fips: "04",
  postal: "AZ",
  name: "Arizona",
  fiscalYearStartMonth: 7,
  rawDir: "data/raw/checkbooks/04",
  /** The dataset page (HTML refuses automated requests with 403; the CKAN API answers). */
  datasetPage: "https://azprod.ogopendata.com/dataset/fiscal-year-downloads",
  packageApi: "https://azprod.ogopendata.com/api/3/action/package_show?id=fiscal-year-downloads",
  explorer:
    "https://controlpanel.opengov.com/transparency-reporting/az/cbc89011-9082-4045-bcb1-3dc86eac9543/19408524-f170-4f6d-9a12-dd9311755403",
  /** The first fiscal year with a download, and the last complete one (FY2026 ended June 2026;
   *  its files run through period 13, the year-end close). */
  firstYear: 2017,
  lastYear: 2026,
  topPayees: 100,
} as const;

/** Columns used, lowercased: the FY2017-FY2021 files capitalize them ("Fiscal_year"). */
export const COLUMNS = {
  type: "transaction_type",
  fiscalYear: "fiscal_year",
  period: "fiscal_period",
  postingDate: "posting_date",
  agencyCode: "department_code",
  agency: "organization_level_1_name",
  cat1Code: "category_level_1_code",
  cat1: "category_level_1_name",
  cat2Code: "category_level_2_code",
  cat2: "category_level_2_name",
  cat3Code: "category_level_3_code",
  cat3: "category_level_3_name",
  fund1: "fund_1_name",
  payee: "payee_customer_vendor_name",
  paymentMethod: "payment_method",
  amount: "amount",
  recordNumber: "record_number",
} as const;

/** "Spending" is every expenditure line (transaction_type EX); revenue lines (RV) are left out. */
export const EXPENDITURE_TYPE = "EX";

/** The payee label AFIS gives lines that pay no outside party (payroll, cost allocation, internal
 *  charges and journal entries). */
export const NO_PAYEE_LABEL = "N/A";
/** The vendor record AFIS uses for one-time payees, whose names it does not publish. */
export const MISC_VENDOR_LABEL = "MISCELLANEOUS VENDOR";
/** Our label for lines with an empty payee: the FY2017 and FY2018 files leave the payee empty where
 *  later files write N/A (payroll and other lines that pay no outside party). */
export const EMPTY_PAYEE_LABEL = "(no payee recorded)";

export const AZ_PRIVACY: PrivacyConfig = {
  // The portal replaces protected payees (public assistance recipients, foster and child-care
  // providers, people paid benefits) with "NAME REDACTED".
  redactedLabels: ["NAME REDACTED"],
  bulkLabels: [NO_PAYEE_LABEL, MISC_VENDOR_LABEL, EMPTY_PAYEE_LABEL],
  // The files carry no payee entity type (vendor_id_code is an account number).
  isIndividualType: () => false,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  // The FY2018 file escapes commas and quotes in names with a backslash ("IPA\, INC.").
  cleanName: (raw) =>
    raw
      .replace(/\\(?=[,"])/g, "")
      .replace(/\s+/g, " ")
      .trim(),
  // Reviewed with run.ts --review (2026-12-12): health plans, hospitals, clinics and an
  // advertising agency whose names carry no legal form or institutional word. "VALORIT" is left
  // out: the name alone does not say what it is.
  knownOrganizations: new Set<string>(
    [
      "MERCY CARE",
      "MERCY MARICOPA INTEGRATED CARE",
      "MERCY MARICOPA INTERGRATED CARE",
      "CENPATICO INTERGRATED CARE",
      "EVERCARE SELECT",
      "ARIZONA PHYSICIANS IPA/UHC-CRS RI ONLY",
      "ARIZONA PHYSICIANS IPA/UHC-CRS PBH",
      "ARIZONA PHYSICIANS IPA/UHC-CRS FI",
      "PHX MEM HOSP DBA PHX HLT PLN",
      "HONORHEALTH",
      "BANNER-UMC PHOENIX CAMPUS",
      "HU HU KAM MEMORIAL HOSP",
      "FORT DEFIANCE IND. HOSP.",
      "EL RIO SANTA CRUZ NEIGHBO",
      "THWAJIK KE OUTPATIENT",
      "ONE POINT PSYCHIATRIC SER",
      "SUNRISE NATIVE WELLNESS",
      "FOR A BETTER YOU WELLNESS",
      "OFF MADISON AVE",
    ].map(nameKey),
  ),
  // Public bodies: Indian Health Service facilities, a tribal government, and state programs
  // (the Department of Child Safety's Comprehensive Medical and Dental Program; the Department of
  // Health Services' behavioral health services).
  knownGovernments: new Set<string>(
    [
      "IHS WHITERIVER",
      "IHS PHOENIX INDIAN MED CT",
      "THE NAVAJO NATION",
      "DCS/CMDP",
      "DHS-BHS SMI INT",
    ].map(nameKey),
  ),
};

/** Acronyms kept uppercase in agency names. */
export const AZ_ACRONYMS = new Set(["AHCCCS", "ASRS", "AZ", "II"]);

/** Readable names where the AFIS label is too cut down to expand by rule. */
export const AZ_AGENCY_NAMES: Readonly<Record<string, string>> = {
  AHCCCS: "Arizona Health Care Cost Containment System (AHCCCS)",
};

/** Terms: the dataset carries no license (its CKAN license field is empty) and the portal posts
 *  no terms of use that the workspace can read (its pages refuse automated requests). */
export const AZ_TERMS =
  "No license stated: the CKAN record of the Fiscal Year Downloads dataset has an empty license field, and the portal states no terms of use; public records of the State of Arizona (Arizona Public Records Law, A.R.S. 39-121)";

/**
 * The portal explorer's saved view "A Summary of Expenditure and Revenue by Fiscal Year"
 * (Summary table, row EX), read in a browser on 2026-12-12; the page said "Data Updated Dec 05,
 * 2026". It is the portal's own total of the same accounting data: the downloads equal it to the
 * cent for every year but FY2017 (see gaps).
 */
export const AZ_EXPLORER = {
  retrieved: "2026-12-12",
  dataset:
    'Saved view "A Summary of Expenditure and Revenue by Fiscal Year", Summary table, row EX (Amount by fiscal year, all filters removed), read in a browser on 2026-12-12 with "Data Updated Dec 05, 2026" on the page; the view is a JavaScript application, so no file hash',
  /** Cents, as shown ($34,244,642,260.01 for FY2017). FY2012-FY2016 are shown in the explorer
   *  only; FY2027 is the year to date. */
  expenditureCents: {
    2012: 3_036_172_837_083,
    2013: 2_861_332_066_645,
    2014: 3_135_286_632_252,
    2015: 3_525_299_544_679,
    2016: 3_564_869_847_779,
    2017: 3_424_464_226_001,
    2018: 3_552_548_884_514,
    2019: 3_681_442_932_197,
    2020: 4_137_898_737_262,
    2021: 4_720_359_979_748,
    2022: 5_444_006_194_727,
    2023: 5_823_703_881_076,
    2024: 5_964_498_426_753,
    2025: 5_912_281_376_288,
    2026: 6_364_864_696_940,
    2027: 2_280_025_214_270,
  } as Readonly<Record<number, number>>,
  /** Years whose download differs from the explorer, with what is known. */
  gaps: {
    2017: "The revenue (RV) lines of the FY2017 download equal the explorer's revenue total to the cent, so the gap is in expenditure lines only; the portal does not say which entries the explorer holds beyond the download (made 2025-11-13, while the explorer was refreshed 2026-12-05).",
  } as Readonly<Record<number, string>>,
} as const;

/**
 * The State's ACFR for FY2024 (General Accounting Office), statistical section, Schedule 2,
 * "Changes in Net Position for the Last Ten Fiscal Years" (accrual basis, thousands), PDF pages 320
 * and 321 (printed pages 312 and 313). gao.az.gov refuses this workspace (403), so its ACFR page was
 * opened in a browser on 2026-12-12; the FY2024 report is linked there as a Google Drive file,
 * which the workspace can download, and the figures were read from that file.
 */
export const AZ_ACFR = {
  url: "https://drive.google.com/uc?export=download&id=14FYCgTQPsu77pxLtz41E_Ba_0hCuMhwA",
  page: "https://gao.az.gov/financials/acfr",
  sha256: "4d328249c8bbaa143ce2d5825a10fe0794056336062ebdc34387a6d9a13636a3",
  label:
    "State of Arizona ACFR for the fiscal year ended June 30, 2024 (General Accounting Office; linked from https://gao.az.gov/financials/acfr as a Google Drive file)",
  dataset:
    'Statistical section, Schedule 2 "Changes in Net Position for the Last Ten Fiscal Years" (PDF pages 320 and 321, printed pages 312 and 313; accrual basis, in thousands): row "Total Governmental Activities Expenses", FY2015-FY2024 (FY2020-FY2023 as restated); linked from https://gao.az.gov/financials/acfr',
  /** Governmental activities, total expenses (thousands). */
  governmentalExpenses: {
    2015: 26_996_484,
    2016: 28_304_642,
    2017: 29_277_768,
    2018: 30_536_536,
    2019: 31_538_403,
    2020: 34_525_874,
    2021: 40_646_662,
    2022: 46_177_114,
    2023: 52_305_777,
    2024: 53_190_224,
  } as Readonly<Record<number, number>>,
} as const;

/** Checkbook against Census state general expenditure. Observed FY2017-FY2024: see the file. */
export const AZ_CENSUS_BAND: RatioBand = {
  low: 0.8,
  high: 1.2,
  maxDrift: 0.1,
  explanation:
    "Expected gap: the checkbook holds every expenditure entry in AFIS, the state accounting system, including payroll, transfers between state funds and agencies (operating and federal transfers out, which the receiving fund spends again) and debt principal, which Census general expenditure leaves out or counts once; Census in turn counts the three state universities' own spending, of which AFIS holds only the state's distributions to them, and bodies that keep their own books (the retirement systems' benefit payments, the Arizona Power Authority). The two roughly offset, so the checkbook sits near Census.",
};

/** Checkbook against the ACFR's governmental activities expenses. */
export const AZ_ACFR_BAND: RatioBand = {
  low: 1.0,
  high: 1.35,
  maxDrift: 0.1,
  explanation:
    "Expected gap: the ACFR's governmental activities expenses are accrual-basis expenses of the governmental funds, after eliminating transfers between funds and excluding the universities, the unemployment fund, the lottery and other business-type activities; the checkbook holds AFIS's cash-basis expenditure entries of every fund, including transfers out, debt principal, capital purchases (the ACFR shows depreciation instead), the state's distributions to the universities and lottery prizes, so it sits above.",
};

export const AZ_MISSING_YEARS = [
  {
    fiscalYear: 2015,
    reason:
      "Not published as a download: the Fiscal Year Downloads start with fiscal year 2017; the portal's explorer shows totals for fiscal years 2012-2016 ($35.3 billion of expenditures in 2015) but offers no bulk file for them.",
  },
  {
    fiscalYear: 2016,
    reason:
      "Not published as a download: the Fiscal Year Downloads start with fiscal year 2017; the portal's explorer shows totals for fiscal years 2012-2016 ($35.6 billion of expenditures in 2016) but offers no bulk file for them.",
  },
  {
    fiscalYear: 2027,
    reason:
      "Not complete: fiscal year 2027 (July 2026 to June 2027) is in the portal's explorer only, through October 2026, with no download yet.",
  },
];

export const AZ_SCOPE = {
  includes: [
    "Every expenditure entry (transaction type EX) the Arizona Accounting Information System (AFIS) recorded for state agencies, boards and commissions, as published in the Arizona Financial Transparency Portal's Fiscal Year Downloads.",
    "Payroll: salaries, wages, leave and employer-paid benefits, as totals by agency and object code; these lines carry no payee (N/A), and no person's pay is shown.",
    "AHCCCS (Arizona's Medicaid agency) payments to health plans and providers, school aid paid by the Department of Education, highway user revenue shared with counties and cities, and public assistance paid by the Departments of Economic Security and Child Safety.",
    "The state's distributions to Arizona State University, the University of Arizona and Northern Arizona University (recorded under each university), but not the universities' own spending.",
    "Transfers between state funds and agencies and cost allocation entries, which the receiving fund spends again (shown as transfers between state accounts), and debt principal and interest.",
  ],
  excludes: [
    "The universities' own spending from tuition, grants and other funds, which they record in their own systems; the portal shows only summary data for them.",
    "Bodies outside AFIS, such as the Public Safety Personnel Retirement System and the Arizona Power Authority; pension benefits paid by the Arizona State Retirement System's own systems.",
    "Revenue entries (transaction type RV), which the same files hold.",
    "Fiscal years 2015 and 2016 (shown in the portal's explorer, but not published as downloads) and fiscal year 2027 (not complete).",
    "Names of people: payees the portal lists as NAME REDACTED (public assistance recipients, foster and child-care providers and other protected payees) and names that read as a person's are counted together as payments to individuals.",
  ],
};

export const AZ_NOTES: string[] = [
  "The downloads are the state's accounting entries, not a list of checks: they include payroll, cost allocations, transfers between funds and year-end adjustments, some of them negative, all summed as recorded. Payment methods recorded include ACH, warrant, internal and journal voucher entries.",
  "Each fiscal year is the files' own fiscal_year column (July to June); FY2022 to FY2025 are published in two parts and FY2026 in three; each year's parts together equal the explorer's total for the year, so no part repeats another.",
  "AHCCCS's Medicaid payments are recorded by health plan and provider (object 6855), less drug rebates (object 6857, negative).",
  "Payees: lines without an outside payee (payroll, cost allocation, internal charges) carry the payee N/A (in the FY2017 and FY2018 files, also an empty payee), and one-time vendors carry MISCELLANEOUS VENDOR; all are shown as not itemized. Payees the portal lists as NAME REDACTED are counted with payments to individuals.",
  "The FY2019 and FY2020 downloads have no object code, department code or fiscal period columns; their rows take the object code that the same category names carry in the other years, and months come from the posting date in every year.",
  "Some FY2018 text fields escape quotation marks with a backslash; the reader accepts that form only when the line then splits into the header's number of columns.",
];

export type { RatioBand };
