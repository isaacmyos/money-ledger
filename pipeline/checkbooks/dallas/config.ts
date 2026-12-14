// City of Dallas, Texas: "Vendor Payments for Fiscal Year 2019 - Present" on the City's open data
// portal (www.dallasopendata.com, Socrata, x5ih-idh7), published by the City of Dallas. Field
// meanings were checked against the values on December 14, 2026 (docs/checkbooks-adding-a-state.md,
// step 2):
//
// - One row per accounting line of a payment document: rundate (the payment run date), fy (the
//   City's fiscal year, October to September, named for the year it ends), fm (fiscal month,
//   1 = October ... 12 = September, and 13 for a few year-end adjustment lines), docid (the payment
//   document: "AD" automated disbursements are checks, "EF" electronic funds transfers, "MD" manual
//   disbursements), chksubtot (the line's amount), vcode and vendor (the payee's vendor code and
//   name), the fund type, the department (dpt, department), activity, object group (ogrp,
//   objectgroup) and object (obj, object), the commodity and the invoice.
// - Despite its title, the dataset holds fiscal years FY2016 (October 2015) onward. The archived
//   dataset awax-wfz9 ("FY2016-2018") holds the same years with slightly smaller totals (it was last
//   updated in June 2020); x5ih-idh7 is used for every year, so all years come from one source.
//   FY2027 is in progress on December 14, 2026.
// - The dataset's description says certain transactions are withheld from the register because
//   vendors must stay anonymous, so totals will not match the budget or the Annual Comprehensive
//   Financial Report. Six lines in FY2017 and FY2018 have no vendor and no document (net $63,430);
//   they are counted as withheld payees.
// - Payroll is not in the dataset (Personnel Services lines are temporary help, stipends and a few
//   one-time payments). Debt service is mostly not in it either: bond principal and interest are
//   wired to the paying agents, and the City publishes its wire payments separately (FY2024 and
//   FY2025 only, as journal entries without payees). Contributions to the pension systems are wired
//   too.
// - No entity type and no withheld-name label. People are named as payees: City employees paid
//   reimbursements (vendor codes "EMP" followed by the employee number, and the older six-digit
//   codes 880000-889999), purchasing-card holders (codes beginning "PC"), and one-time payees under
//   the shared miscellaneous vendor codes ("MV" plus the department code: claims, refunds,
//   settlements), where companies are paid too.
// - Negative lines (credits and reversals) are netted; there is no void or cancel flag.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { nameKey } from "../lib/normalize.ts";
import { classifyName, looksGovernmental } from "../lib/person.ts";
import type { PrivacyConfig } from "../lib/privacy.ts";

export const DALLAS = {
  /** Code for file names (data/sources/checkbooks-dallas.json and the raw manifest). */
  code: "dallas",
  placeId: "4819000",
  state: "TX",
  name: "Dallas",
  /** The City's fiscal year runs October to September and is named for the year it ends. */
  fiscalYearStartMonth: 10,
  domain: "www.dallasopendata.com",
  dataset: "x5ih-idh7",
  datasetUrl: "https://www.dallasopendata.com/d/x5ih-idh7",
  /** Raw files: data/raw/checkbooks/<placeId>/ (not committed). */
  rawDir: "data/raw/checkbooks/4819000",
  /** FY2016 (October 2015), the dataset's first fiscal year. */
  firstYear: 2016,
  /** The latest complete fiscal year: FY2027 (October 2026 to September 2027) is in progress. */
  lastYear: 2026,
  topPayees: 100,
  /** www.dallasopendata.com's robots.txt sets "Crawl-delay: 1"; we keep more. */
  crawlDelayMs: 1500,
  terms:
    "Open Data Commons Attribution License (ODC-By 1.0): the dataset's license on the portal, with attribution to the City of Dallas. The dataset's description says the data is point-in-time raw data from the City's financial system and may be subject to change, and that certain transactions are withheld for vendor anonymity, so totals will not necessarily match the budget or the Annual Comprehensive Financial Report. Attribution: City of Dallas, Dallas OpenData (www.dallasopendata.com).",
  licenseName: "Open Data Commons Attribution License (ODC-By 1.0)",
} as const;

/**
 * The City's audited governmental-funds expenditures: the statistical section's "Changes in Fund
 * Balances of Governmental Funds, Last Ten Fiscal Years" (modified accrual basis), Total
 * expenditures, in thousands of dollars, from the Annual Comprehensive Financial Report for the
 * fiscal year ended September 30, 2024 (FY2015-FY2024; Sanitation moved to the enterprise funds in
 * FY2016 and Storm Water in FY2024). The FY2025 report was not in the City's Audited Financials
 * folder under the same name on December 14, 2026, so FY2025 and FY2026 are not compared.
 */
export const DALLAS_ACFR = {
  pageUrl:
    "https://dallascityhall.com/departments/budget/financialtransparency/Pages/Transparency-Stars.aspx",
  reports: [
    {
      id: "dallas-acfr-fy2024",
      fiscalYear: 2024,
      title: "Annual Comprehensive Financial Report, fiscal year ended September 30, 2024",
      url: "https://dallascityhall.com/departments/budget/financialtransparency/AuditedFinancials/Annual%20Comprehensive%20Financial%20Report%202024.pdf",
      file: "Annual-Comprehensive-Financial-Report-2024.pdf",
      table:
        "Statistical Section, Table 4, 'Changes in Fund Balances, Governmental Funds, Last Ten Fiscal Years' (printed pages 185-186)",
      years: [2015, 2024] as const,
    },
  ],
  totalExpendituresThousands: {
    2015: 1_755_682,
    2016: 1_782_973,
    2017: 1_816_451,
    2018: 2_004_092,
    2019: 2_127_670,
    2020: 2_288_389,
    2021: 2_636_600,
    2022: 2_680_083,
    2023: 2_803_186,
    2024: 2_792_190,
  } as Readonly<Record<number, number>>,
} as const;

/** The ACFR report whose table holds a fiscal year. */
export const acfrReportFor = (fy: number) =>
  DALLAS_ACFR.reports.find((r) => fy >= r.years[0] && fy <= r.years[1]);

/** FY2015 and earlier are not in the vendor payments dataset. */
export const DALLAS_MISSING_YEARS: { fiscalYear: number; reason: string }[] = [
  {
    fiscalYear: 2015,
    reason:
      "The Vendor Payments dataset (x5ih-idh7) starts with FY2016 (October 2015). The older City of Dallas Payment Register (64pp-jeba) lists checks for 2008 to 2016 with only the check total and vendor name, without department, object or fund, so it cannot give agencies or categories and is not used.",
  },
];

/** Census given names, from the shared detector's list, for a lone first name after "FOR". */
const GIVEN: ReadonlySet<string> = new Set(
  (
    JSON.parse(
      readFileSync(join(import.meta.dirname, "..", "lib", "given-names.json"), "utf8"),
    ) as { names: string[] }
  ).names,
);

// Reviewed with run.ts --review (December 14, 2026): companies, nonprofits and public bodies whose
// names carry no legal form or institution word the detector reads. Left out as doubtful: firms
// named for people (car dealerships and design firms named for their founders).
const KNOWN_ORGANIZATIONS: ReadonlySet<string> = new Set(
  [
    "BRIDGE STEPS",
    "Fair Park First",
    "FREEDOM DODGE",
    "FREEDOM CHEVROLET",
    "TDINDUSTRIES",
    "JE Dunn-Russell, a joint venture",
    "BLACK & VEATCH",
    "VETSOURCE MOBILITY",
    "RESTORATION SPECIALISTS",
    "PITNEY BOWES",
    "AUSTIN RIBBON AND COMPUTER",
    "AT&T",
  ].map(nameKey),
);
const KNOWN_GOVERNMENTS: ReadonlySet<string> = new Set(
  ["U.S. CUSTOMS AND BORDER PROTECTION"].map(nameKey),
);

/** Words that mark a payment made to someone for, or jointly with, another party. */
const ON_BEHALF =
  /(\bclaimant\b|\bo\/b\/o\b|\bobo\b|\bf\/b\/o\b|\bfbo\b|\ba\/s\/o\b|\baso\b|for the\s+benefit of|on behalf of|in trust for|trustee for|trust account for|\battorneys? for\b|\bc\/o\b|\battn\b|\battention\b|next friend|individually|guardian of|as guardian|guardian ad litem|\ba minor\b|\bppa\b|\bheirs?\b)/i;

/**
 * A payment recorded to a firm for a named person, or to several payees jointly. For every payee:
 * a claim or settlement paid "f/b/o", "o/b/o", "a/s/o", "for the benefit of", "on behalf of" or
 * "in trust for" someone, or "c/o" or "attn" a person. For one-time payees under the shared
 * miscellaneous vendor codes ("MV", where claims, refunds and settlements are paid), and for any
 * other payee whose whole name carries no organization evidence: a name cut off after "and", "&"
 * or "for", or holding a semicolon (joint payees), or a name that joins a person's name to another
 * with "and", "&" or "for" ("Sam Quimby and Quimby Law", "JUAN JOSE & LILIANA QUIMBY"). The payee
 * may be a firm, but the name carries a person's, so it is counted with payments to individuals.
 * Registered vendors whose names read as organizations ("ALAN PLUMMER AND ASSOCIATES, INC") are
 * left to the shared detector.
 */
export function dallasOnBehalfOfPerson(raw: string, vcode = ""): boolean {
  const name = dallasCleanName(raw);
  if (ON_BEHALF.test(name)) return true;
  const oneTime = /^MV/i.test(vcode.trim());
  const key = nameKey(name);
  if (KNOWN_ORGANIZATIONS.has(key) || KNOWN_GOVERNMENTS.has(key)) return false;
  if (!oneTime && (classifyName(name).kind === "organization" || looksGovernmental(name)))
    return false;
  if (/(\band|\bfor|&)[,;]?$/i.test(name) || name.includes(";")) return true;
  const parts = name.split(/ (?:and|&|for) /i);
  if (parts.length < 2) return false;
  if (parts.some((p) => classifyName(p).kind === "person")) return true;
  // "... FOR JANE" or "JANE & ...": a lone given name beside the joining word.
  return parts.some((p) => {
    const w = p.trim().toUpperCase();
    return /^[A-Z]+$/.test(w) && GIVEN.has(w);
  });
}

/** The type given to payees paid for a named person: counted with payments to individuals. */
export const ON_BEHALF_TYPE =
  "paid for or jointly with a named person (f/b/o, a/s/o, in trust for, c/o, joint payees)";
/** City employees paid reimbursements, under their employee vendor codes. */
export const EMPLOYEE_TYPE = "City employee (vendor code EMP or 880000-889999)";
/** Purchasing-card holders, recorded as the payee of card purchases. */
export const CARDHOLDER_TYPE = "purchasing-card holder (vendor code PC)";

/** Employee and cardholder vendor codes: the City's own record that the payee is a person. */
export function dallasVendorCodeType(vcode: string): string | null {
  const code = vcode.trim().toUpperCase();
  if (/^EMP/.test(code) || /^88\d{4}$/.test(code)) return EMPLOYEE_TYPE;
  if (/^PC/.test(code)) return CARDHOLDER_TYPE;
  return null;
}

/** The type of a payee, from its vendor code and its name as published. */
export const dallasPayeeType = (vendor: string, vcode: string): string | null =>
  dallasVendorCodeType(vcode) ?? (dallasOnBehalfOfPerson(vendor, vcode) ? ON_BEHALF_TYPE : null);

/** Names are published as written; spacing is tidied, and the caret some vendor names end with
 *  ("BAR CONSTRUCTORS INC ^") is dropped. A legal form written with periods at the end of a name
 *  ("AUSTIN BRIDGE & ROAD, L.P.", "WEAVER AND TIDWELL, L.L.P.") is joined ("LP", "LLP", "LLC"),
 *  so the detector reads it as a legal form and not as a person's initials. Without a comma before
 *  it, it is not joined after a lone initial or a given name ("QUIMBY JANE L.P." stays as written). */
export function dallasCleanName(raw: string): string {
  const name = raw
    .replace(/\s+/g, " ")
    .replace(/\s*\^$/, "")
    .trim();
  const m = /^(.*?\S)(,? )(L\. ?L\. ?C|L\. ?L\. ?P|L\. ?P)(\.?)$/i.exec(name);
  if (!m) return name;
  const before = m[1]!
    .split(" ")
    .at(-1)!
    .replace(/[^A-Za-z]/g, "")
    .toUpperCase();
  if (!m[2]!.startsWith(",") && (before.length <= 1 || GIVEN.has(before))) return name;
  return `${m[1]}${m[2]}${m[3]!.replace(/[. ]/g, "").toUpperCase()}`;
}

export const DALLAS_PRIVACY: PrivacyConfig = {
  redactedLabels: [],
  bulkLabels: [],
  isIndividualType: (t) => t === ON_BEHALF_TYPE || t === EMPLOYEE_TYPE || t === CARDHOLDER_TYPE,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  knownOrganizations: KNOWN_ORGANIZATIONS,
  knownGovernments: KNOWN_GOVERNMENTS,
  cleanName: dallasCleanName,
};

/** Readable names for departments the dataset spells differently over the years: the current
 *  spelling, by department code. */
export const DALLAS_AGENCY_NAMES: Readonly<Record<string, string>> = {
  "City Attorney": "City Attorney's Office",
  "City Auditor": "City Auditor's Office",
  "Office of Budget": "Office of Budget and Management Services",
  "Office of Financial Services": "Office of Budget and Management Services",
  "Municipal Court-Judiciary": "Judiciary",
  "Court & Detention Services": "Dallas Municipal Court",
  "Data Analytics and Business Intelligence": "Office of Data Analytics and Business Intelligence",
  "Dallas Fire Department": "Dallas Fire-Rescue",
  "Dallas Police Dept": "Dallas Police Department",
  "Communication & Info Svcs": "Information and Technology Services",
  "Water Utilities": "Dallas Water Utilities",
  "Equip & Bldg Svcs": "Equipment and Building Services",
  "Equipment & Fleet Management": "Equipment and Fleet Management",
  "Housing/Community Services": "Housing and Community Development",
  "Mayor & Council": "Mayor and City Council",
  "Management Services": "Office of Management Services",
  "Office Of Cultural Affairs": "Office of Arts and Culture",
  "Office Of Economic Development": "Office of Economic Development",
  "Office Of Emergency Management": "Office of Emergency Management",
  "Risk Management": "Office of Risk Management",
  "Public Works & Transporation": "Transportation and Public Works",
  "Park & Recreation": "Park and Recreation",
  "Planning & Urban Design": "Planning and Urban Design",
  "Purchasing/Bus. Diversity Dev": "Procurement Services",
  "Sanitation Svcs": "Sanitation Services",
  "City Secretary": "City Secretary's Office",
  "Streets Svcs": "Street Services",
  Transporation: "Transportation",
  "Convention And Event Services": "Convention and Event Services",
};
