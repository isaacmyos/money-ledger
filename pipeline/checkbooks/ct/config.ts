// Connecticut: the Office of the State Comptroller's Open Expenditures ledger on data.ct.gov.
// Field names below were checked against the values, not only the column labels: in this dataset
// the column labeled "program" holds the agency ("Dept. of Social Services") and the column labeled
// "department" holds the program or appropriation ("Medicaid"). See docs/checkbooks-adding-a-state.md.
import type { PrivacyConfig } from "../lib/privacy.ts";
import { nameKey } from "../../../shared/names.ts";

export const CT = {
  st: "ct",
  fips: "09",
  postal: "CT",
  name: "Connecticut",
  fiscalYearStartMonth: 7,
  domain: "data.ct.gov",
  /** "State of CT: Open Expenditures - Ledger Current", FY2020 onward, updated nightly. */
  dataset: "ajdm-rvz7",
  datasetUrl:
    "https://data.ct.gov/Government/State-of-CT-Open-Expenditures-Ledger-Current/ajdm-rvz7",
  /** "State of CT Expense Data 2012 – Present": the Comptroller's expense ledger by fund and program. */
  ledgerDataset: "43fc-9893",
  ledgerUrl: "https://data.ct.gov/Government/State-of-CT-Expense-Data-2012-Present/43fc-9893",
  firstYear: 2020,
  /** The latest complete fiscal year (FY2026 ended June 30, 2026). */
  lastYear: 2026,
  /** Payments the Comptroller lists as canceled are left out (they were never paid). */
  paidFilter: "payment_description = 'Paid'",
  agencyField: "program",
  programField: "department",
  topPayees: 100,
} as const;

export const CT_MISSING_YEARS = [2015, 2016, 2017, 2018, 2019].map((fiscalYear) => ({
  fiscalYear,
  reason:
    "Not published as payment records. The Comptroller's ledger datasets on data.ct.gov start in FY2020: the archive (avfh-2eg7), described as starting in FY2012, held the same FY2020-onward rows when checked on 2026-12-12, and the seven-year dataset it links to (jz5u-r6jf) requires a login.",
}));

const INDIVIDUAL_TYPES = new Set(["individual - sole proprietor"]);
const GOVERNMENT_TYPES = new Set(["governmental"]);
const ORGANIZATION_TYPES = new Set([
  "corporation",
  "not-for-profit",
  "llc - partnership",
  "llc - corporation",
  "partnership",
  "p-card merchant",
]);

export const CT_PRIVACY: PrivacyConfig = {
  // The Comptroller replaces protected payees (HIPAA, minors, statutory protections) with this.
  redactedLabels: ["Undisclosed"],
  bulkLabels: [],
  isIndividualType: (t) => INDIVIDUAL_TYPES.has(t.trim().toLowerCase()),
  // "LLC - Single Member" is left unverified: one-person companies are often named for their owner.
  isOrganizationType: (t) => ORGANIZATION_TYPES.has(t.trim().toLowerCase()),
  isGovernmentType: (t) => GOVERNMENT_TYPES.has(t.trim().toLowerCase()),
  knownOrganizations: new Set([].map(nameKey)),
};

/** Acronyms kept uppercase in agency names. */
export const CT_ACRONYMS = new Set(["CT", "CSU", "DAS", "DCF", "DOC", "OPS"]);

/** Readable names where the accounting label is too cut down to expand by rule. */
export const CT_AGENCY_NAMES: Readonly<Record<string, string>> = {
  "Dept of Energy & Environ Prot.": "Department of Energy and Environmental Protection",
  "Dept of Emrg Svc & Public Prot": "Department of Emergency Services and Public Protection",
  "Econ. & Community Development": "Department of Economic and Community Development",
  "Mental Health & Addiction Serv": "Department of Mental Health and Addiction Services",
  "Department of Development Serv": "Department of Developmental Services",
  "Dept. of Labor Unemploymt Div": "Department of Labor, Unemployment Division",
  "Paid Family Medical Leave Auth": "Paid Family and Medical Leave Authority",
  "CT Housing & Fin. Authority": "Connecticut Housing Finance Authority",
  "Capital Reg Dev Authority": "Capital Region Development Authority",
  "CT Tech Educ and Career Sys": "Connecticut Technical Education and Career System",
  "CT STATE COMMUNITY COLLEGE": "Connecticut State Community College",
  "CSU - Central": "Central Connecticut State University",
  "CSU - Southern": "Southern Connecticut State University",
  "CSU - Eastern": "Eastern Connecticut State University",
  "CSU - Western": "Western Connecticut State University",
  "Chief Medical Examiner's Offc": "Office of the Chief Medical Examiner",
  "Worker's Compensation Commiss.": "Workers' Compensation Commission",
  "Off of the Healthcare Advocate": "Office of the Healthcare Advocate",
  "Comm on WomenChilSenEquityOpty":
    "Commission on Women, Children, Seniors, Equity and Opportunity",
  "DCF-Solnit Children Cntr South": "Department of Children and Families, Solnit Center South",
  "DCF-Solnit Children Cntr North": "Department of Children and Families, Solnit Center North",
  "DOC - Correctional Industries": "Department of Correction, Correctional Industries",
  "DAS - Information Technology": "Department of Administrative Services, Information Technology",
  "Dept of Administrative Svcs": "Department of Administrative Services",
  "Office of Policy & Management": "Office of Policy and Management",
  "Aging and Disability Services": "Department of Aging and Disability Services",
  "Military Department-Combat Pay": "Military Department, Combat Pay",
  "Agricultural Experiment Sta": "Agricultural Experiment Station",
  "Office of Govt. Accountability": "Office of Governmental Accountability",
  "Human Rights & Opportunities": "Commission on Human Rights and Opportunities",
  "Elections Enforcement": "State Elections Enforcement Commission",
  "Renters Rebate": "Renters' Rebate Program",
  "UConn Health Center": "UConn Health",
  "Comm. College System Office": "Community College System Office",
  "Off. of Behav. Health Advocate": "Office of the Behavioral Health Advocate",
  "CT Airport Authority (OPS)": "Connecticut Airport Authority",
  "CT Innovations Inc": "Connecticut Innovations",
  "CCC - Northwestern": "Northwestern Connecticut Community College",
};

/** "CT Port Authority" → "Connecticut Port Authority"; "CCC - Tunxis" → "Tunxis Community College". */
export function ctAgencyLabel(raw: string): string {
  return raw
    .trim()
    .replace(/^CT /, "Connecticut ")
    .replace(/^CCC - (.+)$/, "$1 Community College");
}
