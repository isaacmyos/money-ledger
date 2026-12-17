// Oklahoma: "State of Oklahoma Vendor Payments", published by the Office of Management and
// Enterprise Services (OMES) on the state's CKAN portal, data.ok.gov, one dataset per fiscal year.
// Field meanings were checked against the values, not only the labels
// (docs/checkbooks-adding-a-state.md, step 2):
// - Each line is one voucher line of a payment from the statewide PeopleSoft system: agency, payee
//   (VENDOR_NAME, NAME1 before FY2020), payment date, amount, fund, department and account.
// - FY2015-FY2019 files use the older layout (BUSINESS_UNIT, OCP_AGNCY_NAME, NAME1, dates as
//   "10-Jul-2014", FISCAL_YR_TAS = the calendar year of the payment, not the fiscal year); FY2020
//   and FY2021 the newer one (AGENCYNBR, AGENCYNAME, VENDOR_NAME, CALENDAR_YEAR/MONTH, dates as
//   "07/23/2020"). Every file holds one quarter of the fiscal year by payment date.
// - TRANSACTION_TYPE "P" and "N" are payments; "C", "W", "R" and "H" are cancellations, recorded as
//   negative lines with a CANCEL_DT; "B" (journal vouchers, style JRNL) carry zero amounts.
// - ACCOUNT is the six-digit object code of the state's chart of accounts (510000 personal
//   services, 520000 travel, 530000 administrative, 540000 property and debt, 550000 assistance
//   and program payments, 560000 transfers and other disbursements); ACCTDESCR its name.
// - Payees the state withholds are named "PROTECTED INFORMATION" (from FY2020) or left blank.
// - State payroll is in separate "State of Oklahoma Payroll" datasets, not in these files.
import type { PrivacyConfig } from "../lib/privacy.ts";
import { readableAgencyName } from "../lib/normalize.ts";
import { nameKey } from "../../../shared/names.ts";

export const OK = {
  st: "ok",
  fips: "40",
  postal: "OK",
  name: "Oklahoma",
  fiscalYearStartMonth: 7,
  rawDir: "data/raw/checkbooks/40",
  portal: "https://data.ok.gov",
  firstYear: 2017,
  /** The latest fiscal year whose published files hold the whole year (see OK_INCOMPLETE). */
  lastYear: 2021,
  topPayees: 100,
} as const;

export type OkLayout = "old" | "new";

export interface OkResource {
  quarter: number;
  /** CKAN resource id. */
  id: string;
  /** The file name in the resource's download URL. */
  file: string;
}

export interface OkYearSource {
  fiscalYear: number;
  /** CKAN dataset (package) name and id. */
  dataset: string;
  datasetId: string;
  layout: OkLayout;
  resources: readonly OkResource[];
}

/** The four quarterly files of each fiscal year, as listed by the CKAN API (package_show). */
export const OK_YEARS: readonly OkYearSource[] = [
  {
    fiscalYear: 2015,
    dataset: "state-of-oklahoma-vendor-payments-fiscal-year-2015",
    datasetId: "942447ee-7e25-447a-9816-57a2c4a36138",
    layout: "old",
    resources: [
      {
        quarter: 1,
        id: "670508e6-1274-40b0-85fd-c3331630e02e",
        file: "state-of-oklahoma-vendor-payments-fy2015-q1.csv",
      },
      {
        quarter: 2,
        id: "0052997a-27bb-4578-8722-901020117a17",
        file: "state-of-oklahoma-vendor-payments-fy2015-q2.csv",
      },
      {
        quarter: 3,
        id: "ce802faa-4433-43a1-80e3-8790d817744f",
        file: "state-of-oklahoma-vendor-payments-fy2015-q3.csv",
      },
      {
        quarter: 4,
        id: "394fee2e-10b2-4abd-9c5e-766fa708d15f",
        file: "state-of-oklahoma-vendor-payments-fy2015-q4.csv",
      },
    ],
  },
  {
    fiscalYear: 2016,
    dataset: "state-of-oklahoma-vendor-payments-fiscal-year-2016",
    datasetId: "6608c830-7f9e-4271-b7ff-9f65ff2599e5",
    layout: "old",
    resources: [
      {
        quarter: 1,
        id: "97e6ccdc-c63c-4948-9b36-e429bcd8f22a",
        file: "state-of-oklahoma-vendor-payments-fy2016-q1.csv",
      },
      {
        quarter: 2,
        id: "e1194782-2bfb-456d-8b27-00960c3693b5",
        file: "state-of-oklahoma-vendor-payments-fy2016-q2.csv",
      },
      {
        quarter: 3,
        id: "577c908a-75a6-4295-8cd3-3d9f688ceace",
        file: "state-of-oklahoma-vendor-payments-fy2016-q3.csv",
      },
      {
        quarter: 4,
        id: "c4a7fdc5-2dfe-44ff-a9d2-3eb1e37ab02a",
        file: "state-of-oklahoma-vendor-payments-fy2016-q4.csv",
      },
    ],
  },
  {
    fiscalYear: 2017,
    dataset: "state-of-oklahoma-vendor-payments-fiscal-year-2017",
    datasetId: "5ffe1582-6389-40e6-b6d9-48d55c7fb595",
    layout: "old",
    resources: [
      {
        quarter: 1,
        id: "02bd0d53-55cd-4848-86c3-aa69a022ae6f",
        file: "state-of-oklahoma-vendor-payments-fy2017-q1.csv",
      },
      {
        quarter: 2,
        id: "03d3ee59-a1df-43fd-8e64-07963a6fdfff",
        file: "state-of-oklahoma-vendor-payments-fy2017-q2.csv",
      },
      {
        quarter: 3,
        id: "8c829767-1488-44d1-a4d9-e645e072d22f",
        file: "state-of-oklahoma-vendor-payments-fy2017-q3.csv",
      },
      {
        quarter: 4,
        id: "f463cb59-8545-479f-8b73-af70654061c7",
        file: "state-of-oklahoma-vendor-payments-fy2017-q4.csv",
      },
    ],
  },
  {
    fiscalYear: 2018,
    dataset: "state-of-oklahoma-vendor-payments-fiscal-year-2018",
    datasetId: "976c2032-c70a-40d5-bdce-aa2fb08a88c4",
    layout: "old",
    resources: [
      {
        quarter: 1,
        id: "3deb1b89-7399-44df-90bc-8228a0dafd12",
        file: "state-of-oklahoma-vendor-payments-fy2018-q1.csv",
      },
      {
        quarter: 2,
        id: "79d4b5fd-69f5-458d-949c-23d1f5b2ac83",
        file: "state-of-oklahoma-vendor-payments-fy2018-q2.csv",
      },
      {
        quarter: 3,
        id: "7a275e08-e2d8-474f-8e92-408f101f4606",
        file: "state-of-oklahoma-vendor-payments-fy2018-q3.csv",
      },
      {
        quarter: 4,
        id: "514b4252-6ca5-4a65-bfcc-a37f8f435a27",
        file: "state-of-oklahoma-vendor-payments-fy2018-q4.csv",
      },
    ],
  },
  {
    fiscalYear: 2019,
    dataset: "state-of-oklahoma-vendor-payments-fiscal-year-2019",
    datasetId: "ca132f48-b1fc-4eb4-ba7d-f6715a69c5fa",
    layout: "old",
    resources: [
      {
        quarter: 1,
        id: "cc443616-15eb-4a1f-8d87-93e5711ac43c",
        file: "state-of-oklahoma-vendor-payments-fy2019-q1.csv",
      },
      {
        quarter: 2,
        id: "b34df7ae-1105-4610-bf1d-5a1f38e5a887",
        file: "state-of-oklahoma-vendor-payments-fy2019-q2.csv",
      },
      {
        quarter: 3,
        id: "ec659a74-0ded-453e-96d9-219a06f49b2b",
        file: "state-of-oklahoma-vendor-payments-fy2019-q3.csv",
      },
      {
        quarter: 4,
        id: "d4cc70f7-3d2f-4bd3-9291-fa205cdbb75e",
        file: "state-of-oklahoma-vendor-payments-fy2019-q4.csv",
      },
    ],
  },
  {
    fiscalYear: 2020,
    dataset: "state-of-oklahoma-vendor-payments-fy-2020",
    datasetId: "13ef5ae2-814c-42b0-a796-736f760bbd77",
    layout: "new",
    resources: [
      { quarter: 1, id: "3e65b38d-c42c-432e-9a30-da4bd3f5532a", file: "vendor_public_2020q1.csv" },
      { quarter: 2, id: "90e5895b-6175-4542-9904-ae2eadc4539d", file: "vendor_public_2020q2.csv" },
      { quarter: 3, id: "63653ab3-c138-4951-8d16-694aa51632bf", file: "vendor_public_2020q3.csv" },
      { quarter: 4, id: "f34182c7-6536-4236-aaed-d67b49532e0b", file: "vendor_public_2020q4.csv" },
    ],
  },
  {
    fiscalYear: 2021,
    dataset: "state-of-oklahoma-vendor-payments-fiscal-year-2021",
    datasetId: "d58f70a8-1885-418b-8d6c-02bb38f5c1c2",
    layout: "new",
    resources: [
      { quarter: 1, id: "449f837d-d576-49af-8f6d-3a69e5289964", file: "vendors_public_2021q1.csv" },
      { quarter: 2, id: "82ff6145-7791-4b89-a14e-032c56d7f5c6", file: "vendors_public_2021q2.csv" },
      { quarter: 3, id: "a0e66732-2da7-440f-a6fb-fae0d19bf2d6", file: "vendors_public_2021q3.csv" },
      { quarter: 4, id: "038c9118-fa1e-4759-84f1-50dffcedb163", file: "vendors_public_2021q4.csv" },
    ],
  },
];

export const resourceUrl = (y: { datasetId: string }, r: { id: string; file: string }) =>
  `${OK.portal}/dataset/${y.datasetId}/resource/${r.id}/download/${r.file}`;
export const datasetUrl = (y: { dataset: string }) => `${OK.portal}/dataset/${y.dataset}`;

/**
 * Fiscal years published on data.ok.gov whose files hold only part of the year's payments, so they
 * are not summed here (coverage.missingYears). From April 2022 the monthly files hold about a tenth
 * of the lines of earlier months (for example 8,340 lines and $259 million for June 2026, against
 * 77,211 lines and $744 million for July 2021), and some months hold almost nothing ($11,579 for
 * August 2023, $22,577 for April 2026); the dataset descriptions are unchanged, and the state's
 * Expenditure Summary shows no such drop. run.ts caches each file's DataStore count and sum and
 * states them in the missing-year reasons.
 */
export const OK_INCOMPLETE: readonly { fiscalYear: number; dataset: string; why: string }[] = [
  {
    fiscalYear: 2022,
    dataset: "state-of-oklahoma-vendor-payments-fy2022",
    why: "The July 2021 to March 2022 files are like earlier years', but the April, May and June 2022 files hold 1,244 to 2,236 lines and under $3.4 million together, so the year is incomplete.",
  },
  {
    fiscalYear: 2023,
    dataset: "state-of-oklahoma-vendor-payments-fiscal-year-2023",
    why: "Every monthly file holds about a tenth of the lines of a month before April 2022.",
  },
  {
    fiscalYear: 2024,
    dataset: "state-of-oklahoma-vendor-payments-fiscal-year-2024",
    why: "Every monthly file holds about a tenth of the lines of a month before April 2022, and the August 2023 file sums to $11,579.",
  },
  {
    fiscalYear: 2025,
    dataset: "state-of-oklahoma-vendor-payments-fiscal-year-2025",
    why: "Every monthly file holds about a tenth of the lines of a month before April 2022.",
  },
  {
    fiscalYear: 2026,
    dataset: "state-of-oklahoma-vendor-payments-fiscal-year-2026",
    why: "Every monthly file holds about a tenth of the lines of a month before April 2022, and the April 2026 file sums to $22,577.",
  },
];

/**
 * OMES's "Expenditure Summary" dataset on data.ok.gov: every agency's expenditures by general
 * ledger account, fund and accounting period, one CSV per fiscal year. It includes payroll
 * (major class 510000, personal services) and payments agencies make outside OMES, so it is the
 * state's own expense ledger for the state_ledger_ratio check.
 */
export const OK_LEDGER = {
  dataset: "expenditure-summary",
  datasetId: "3a481186-0cb2-4651-85af-34b4afb3712b",
  files: [
    {
      fiscalYear: 2015,
      id: "73ed7e1b-11cc-4106-94e4-4f7c348bc8c5",
      file: "data-expenditure-summary-fiscal-year-2015.csv",
    },
    {
      fiscalYear: 2016,
      id: "7f7aa52d-e3d0-4319-bde4-653eb26f1824",
      file: "data-expenditure-summary-fiscal-year-2016.csv",
    },
    {
      fiscalYear: 2017,
      id: "13487e43-c23c-4a2d-a537-f06af0da3a34",
      file: "data-expenditure-summary-fiscal-year-2017.csv",
    },
    {
      fiscalYear: 2018,
      id: "cf3e27a9-7a6a-4ef4-8fc6-00cf14c88adf",
      file: "data-expenditure-summary-fiscal-year-2018.csv",
    },
    {
      fiscalYear: 2019,
      id: "918c00d7-f101-469a-8519-d2243cabb6ab",
      file: "data-expenditure-summary-fiscal-year-2019.csv",
    },
    { fiscalYear: 2020, id: "4c871253-c978-4012-ac03-a1f31bf59866", file: "expenditures2020.csv" },
    {
      fiscalYear: 2021,
      id: "ee3403f5-d660-41fa-b505-62b8fa9e5a80",
      file: "expenditures-ledger-fy21.csv",
    },
  ],
} as const;

/** The state's label in place of a withheld payee (dataset descriptions: "payments related to
 *  'confidential matters' ... the payee name is replaced with 'Protected Information'"). */
export const OK_WITHHELD_LABELS = ["PROTECTED INFORMATION"] as const;

/** Squeeze spaces; the files carry no codes in payee names. */
export function okCleanName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

/** Reviewed with `run.ts --review` (2026-12-12): organizations whose names carry no legal form or
 *  institutional word. Each was checked against the agencies and accounts that paid it. */
const KNOWN_ORGANIZATIONS = [
  "MANHATTAN ROAD & BRIDGE COMPAN", // Manhattan Road & Bridge Company, highway contractor (name cut at 30 characters)
  "JE DUNN CONST", // JE Dunn Construction, building contractor
  "VI MARKETING AND BRANDING", // advertising agency, paid by the Tourism and Health departments
  "OG&E", // Oklahoma Gas and Electric, utility
  "BANCFIRST", // bank: incentive and program payments routed through it
  "BANCFIRST TRUST", // BancFirst's trust department
  "HEALTHSCOPE BENEFITS", // benefits administrator for the state's health plans
  "BLUE CROSS AND BLUE SHIELD OF OKLAHOMA", // health insurer
];

/** Reviewed public bodies whose names carry no government word. */
const KNOWN_GOVERNMENTS: string[] = [];

/** Lines recorded under a placeholder instead of a payee: "REFUND VENDOR" is the University of
 *  Oklahoma's, mostly for refunds of overpayments (about 600-700 lines a quarter), with a few other
 *  payments (an $84 million purchase of securities in FY2020); the files do not give the payees. */
export const OK_BULK_LABELS = ["REFUND VENDOR"] as const;

export const OK_PRIVACY: PrivacyConfig = {
  redactedLabels: OK_WITHHELD_LABELS,
  bulkLabels: OK_BULK_LABELS,
  // The vendor files record no payee type.
  isIndividualType: () => false,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  cleanName: okCleanName,
  knownOrganizations: new Set(KNOWN_ORGANIZATIONS.map(nameKey)),
  knownGovernments: new Set(KNOWN_GOVERNMENTS.map(nameKey)),
};

/** Readable names for the files' agency labels where the shared rules cannot spell them out. */
export const OK_AGENCY_NAMES: Readonly<Record<string, string>> = {
  "5/STATE BOND ADVISOR": "State Bond Advisor",
  "ALCOHOLIC BEV. LAWS ENFORCE.": "Alcoholic Beverage Laws Enforcement Commission",
  "BD OF LIC ALCOHOL & DRUG COUNS": "Board of Licensed Alcohol and Drug Counselors",
  "BD. OF CHEM. TEST ALCOHOL/DRUG": "Board of Tests for Alcohol and Drug Influence",
  "BD. OF EXAM. FOR LT CARE ADMIN.": "Board of Examiners for Long-Term Care Administrators",
  "BD. OF MED. LICENSURE & SUPV.": "Board of Medical Licensure and Supervision",
  "BD. OF PRIV. VOCATIONAL SCHOOLS": "Board of Private Vocational Schools",
  "BD. OF VETERINARY MED. EXAM.": "Board of Veterinary Medical Examiners",
  "BOARD OF BEHAVIOR HEALTH LICENSURE": "Board of Behavioral Health Licensure",
  "BOLL WEEVIL ERADICATION ORG.": "Boll Weevil Eradication Organization",
  "CNTR. FOR ADVANC. OF SCIENCE/TECHNOLOGY": "Center for the Advancement of Science and Technology",
  "COMPSOURCE OKLAHOMA": "CompSource Oklahoma",
  "COUNCIL ON LAW ENFC. ED. & TRNG.": "Council on Law Enforcement Education and Training",
  "DEPT OF AGRICULTURE FOOD & FORESTRY": "Department of Agriculture, Food and Forestry",
  "FIREFIGHTERS PENS. & RET. SYST.": "Firefighters Pension and Retirement System",
  "J. M. DAVIS ARMS & HIST. MUSEUM": "J. M. Davis Arms and Historical Museum",
  "J.D. MCCARTY CENTER": "J. D. McCarty Center",
  "LP GAS RES, MRKT. & SAFETY COMM.": "LP Gas Research, Marketing and Safety Commission",
  "N. E. OKLA. A & M COLLEGE": "Northeastern Oklahoma A&M College",
  "NATIVE AMER.CULTURAL & EDUC. AUTH-OK.": "Native American Cultural and Educational Authority",
  "OK. LAW ENFORCE. RET. SYSTEM": "Oklahoma Law Enforcement Retirement System",
  "OK. PUBLIC EMPLOYEES RET. SYS.": "Oklahoma Public Employees Retirement System",
  "OK. SCHOOL OF SCIENCE & MATH.": "Oklahoma School of Science and Mathematics",
  "OK. ST. BD. OF LIC. SOCIAL WORKERS": "State Board of Licensed Social Workers",
  "OKLA. BUREAU OF NARCOTICS AND DANGEROUS": "Bureau of Narcotics and Dangerous Drugs Control",
  "OKLA. EDUC. TELEVISION AUTH.": "Oklahoma Educational Television Authority",
  "OKLA. SPACE INDUSTRY DEV. AUTH.": "Oklahoma Space Industry Development Authority",
  "OKLAHOMA ST.BOARD OF DENTISTRY": "Board of Dentistry",
  "OSU-COLLEGE OF OSTEOPATHIC MED.": "OSU College of Osteopathic Medicine",
  "OSU-EXPERIMENT STATION": "OSU Agricultural Experiment Station",
  "OSU-EXTENSION DIVISION": "OSU Cooperative Extension Service",
  "OSU-OKLAHOMA CITY": "OSU-Oklahoma City",
  "OSU-TECHNICAL BRANCH, OKMULGEE": "OSU Institute of Technology, Okmulgee",
  "OSU-TULSA": "OSU-Tulsa",
  "OUHSC PROF. PRAC. PLAN.": "OU Health Sciences Center Professional Practice Plan",
  "PHYSICIAN MANPOWER TRNG. COMM.": "Physician Manpower Training Commission",
  "POLICE PENSION & RET. SYSTEM": "Police Pension and Retirement System",
  "PROF. ENGI. & LAND SURVEYORS":
    "Board of Licensure for Professional Engineers and Land Surveyors",
  "ROSE STATE COLEGE": "Rose State College",
  "S. E. OKLA. ST. UNIV.": "Southeastern Oklahoma State University",
  "S. W. OKLA. ST. UNIV.": "Southwestern Oklahoma State University",
  "ST. BD. OF CHIROPRACTIC EXAM.": "Board of Chiropractic Examiners",
  "ST. BD. OF PODIATRIC MED. EXAM.": "Board of Podiatric Medical Examiners",
  "ST.WIDE VIRTUAL CHARTER SCHOOL BOARD": "Statewide Virtual Charter School Board",
  "STATE BD. OF OSTEOPATHIC EXAM.": "Board of Osteopathic Examiners",
  "TOBACCO SETTLEMENT ENDMT TRUST": "Tobacco Settlement Endowment Trust",
  "UNIV.OF SCIENCE & ARTS OF OK": "University of Science and Arts of Oklahoma",
  "WORKER'S COMP. COMMISSION": "Workers' Compensation Commission",
  "WORKERS COMP COURT OF EXISTING CLAIMS": "Workers' Compensation Court of Existing Claims",
  "BD. OF PSYCHOLOGISTS EXAMINERS": "Board of Examiners of Psychologists",
  "USED MOTOR VEHICLE & PARTS": "Used Motor Vehicle and Parts Commission",
  "SPEECH-LANGUAGE PATHOLOGY & AUDIOLOGY":
    "Board of Examiners for Speech-Language Pathology and Audiology",
};

/** A readable agency name: an override above, or the label with "OKLA." spelled out. */
export function okAgencyName(raw: string): string {
  const label = raw.trim();
  const override = OK_AGENCY_NAMES[label];
  if (override) return override;
  const spelled = label
    .replace(/\bOKLA\.?(?=\s|$)/g, "OKLAHOMA")
    .replace(/^OK\.? (?=[A-Z])/g, "OKLAHOMA ")
    .replace(/\bCOMM\.(?=\s|$)/g, "COMMISSION");
  return readableAgencyName(spelled, new Set(["OSU", "OU", "OUHSC"]));
}
