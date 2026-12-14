// City of Austin, Texas: the "Austin Finance Online eCheckbook" dataset on the City's open data
// portal (data.austintexas.gov, Socrata, 8c6z-qnmj), published by Austin Financial Services. Field
// meanings were checked against the values on December 14, 2026 (docs/checkbooks-adding-a-state.md,
// step 2):
//
// - One row per accounting line of a check or electronic payment: fy_dc (the City's fiscal year,
//   October to September, named for the year it ends), per_cd (accounting period, 1 = October ...
//   12 = September; cal_year and cal_month are that period's calendar month), the department
//   (dept_cd, dept_nm), fund, division and group, the object category (ocat_cd: 152 Contractuals,
//   154 Commodities, 158 Non-CIP Capital, 0 Transfers) and object (obj_cd, obj_nm), the payee's legal
//   name (lgl_nm) and vendor code (vend_cust_cd), the commodity, the check or EFT issue date
//   (chk_eft_iss_dt), the check status (cvl_chk_sta_dv: Paid, Outstanding or Escheat) and amount.
// - Every row is a vendor payment (vend_cust_ind is always "V"). There are no salary or benefit
//   objects: payroll is not in the dataset. FY2009 (October 2008) is the first fiscal year; FY2027
//   is in progress on December 14, 2026.
// - Check status: "Paid" (cleared), "Outstanding" (issued, not yet cleared; electronic payments to
//   bond paying agents stay "Outstanding") and "Escheat" (an uncashed check turned over to the State
//   as unclaimed property, under $76,000 a year). There is no void or cancel status; under 450
//   lines a year are negative (credits). Every status is counted.
// - The dataset's description says certain Austin Energy transactions are left out as competitive
//   matters (Texas Government Code section 552.133 and Council Resolution 20051201-002), so some line
//   amounts are less than the check amount. Austin Energy's fuel and purchased-power payments do not
//   appear.
// - No entity type and no withheld-name label. People are named as payees ("LAST, FIRST"), mostly
//   under the shared one-time vendor codes MIS0000001-MIS0000870 (refunds, rebates, reimbursements,
//   settlements); companies are paid under those codes too.
// - Object numbers are stable; a few objects were renamed over the years (6825 "Grants to
//   subrecipients" and "Grants to others/subrecipients"), so the rules match the number.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { nameKey } from "../lib/normalize.ts";
import { classifyName } from "../lib/person.ts";
import type { PrivacyConfig } from "../lib/privacy.ts";

export const AUSTIN = {
  /** Code for file names (data/sources/checkbooks-austin.json and the raw manifest). */
  code: "austin",
  placeId: "4805000",
  state: "TX",
  name: "Austin",
  /** The City's fiscal year runs October to September and is named for the year it ends. */
  fiscalYearStartMonth: 10,
  domain: "data.austintexas.gov",
  dataset: "8c6z-qnmj",
  datasetUrl: "https://data.austintexas.gov/d/8c6z-qnmj",
  /** Raw files: data/raw/checkbooks/<placeId>/ (not committed). */
  rawDir: "data/raw/checkbooks/4805000",
  /** FY2009 (October 2008), the dataset's first fiscal year. */
  firstYear: 2009,
  /** The latest complete fiscal year: FY2027 (October 2026 to September 2027) is in progress. */
  lastYear: 2026,
  topPayees: 100,
  /** data.austintexas.gov's robots.txt sets "Crawl-delay: 1"; we keep a little more. */
  crawlDelayMs: 1100,
  terms:
    "Public domain: the dataset's license is 'See Terms of Use', and the portal's City of Austin Open Data Terms of Use (https://data.austintexas.gov/stories/s/ranj-cccq) say that, unless noted in the metadata, datasets on the portal are in the public domain and offered free and without restriction; the terms ask that credit be given. The City makes no warranty as to completeness or accuracy, and the dataset says it is for informational purposes only. Attribution: City of Austin Open Data Portal (data.austintexas.gov), Austin Financial Services.",
} as const;

/**
 * The City's audited governmental-funds expenditures: the statistical section's Table 5, "Changes
 * in Fund Balances, Governmental Funds, Last Ten Fiscal Years" (modified accrual basis), Total
 * expenditures, in thousands of dollars, from two reports: the FY2014 Comprehensive Annual
 * Financial Report (FY2005-FY2014) and the FY2024 Annual Comprehensive Financial Report
 * (FY2015-FY2024). The FY2025 report is linked from the City's page only through a share link whose
 * path robots.txt disallows, so FY2025 and FY2026 are not compared.
 */
export const AUSTIN_ACFR = {
  pageUrl: "https://www.austintexas.gov/financial-services/financial-reports",
  reports: [
    {
      id: "austin-acfr-fy2014",
      fiscalYear: 2014,
      title: "Comprehensive Annual Financial Report, fiscal year ended September 30, 2014",
      url: "https://austin.widen.net/content/b4kf8zwsjw/pdf/comprehensive_annual_financial_report_2014.pdf",
      file: "comprehensive_annual_financial_report_2014.pdf",
      table:
        "Statistical Section, Table 5, 'Changes in Fund Balances, Governmental Funds, Last Ten Fiscal Years' (printed page 206)",
      years: [2009, 2014] as const,
    },
    {
      id: "austin-acfr-fy2024",
      fiscalYear: 2024,
      title: "Annual Comprehensive Financial Report, year ended September 30, 2024",
      url: "https://austin.widen.net/content/etv0g3zthq/pdf/FY2024-City-of-Austin-ACFR.pdf",
      file: "FY2024-City-of-Austin-ACFR.pdf",
      table:
        "Statistical Section, Table 5, 'Changes in Fund Balances, Governmental Funds, Last Ten Fiscal Years' (printed pages 281-282)",
      years: [2015, 2024] as const,
    },
  ],
  totalExpendituresThousands: {
    2009: 929_971,
    2010: 1_007_937,
    2011: 1_030_485,
    2012: 1_089_050,
    2013: 1_189_557,
    2014: 1_291_757,
    2015: 1_296_816,
    2016: 1_351_421,
    2017: 1_362_870,
    2018: 1_435_081,
    2019: 1_516_579,
    2020: 1_858_901,
    2021: 2_096_506,
    2022: 2_049_538,
    2023: 2_232_619,
    2024: 2_881_179,
  } as Readonly<Record<number, number>>,
} as const;

/** The ACFR report whose table holds a fiscal year. */
export const acfrReportFor = (fy: number) =>
  AUSTIN_ACFR.reports.find((r) => fy >= r.years[0] && fy <= r.years[1]);

/** FY2008 and earlier are not in the dataset; the recipe asks for FY2015 on, and we have more. */
export const AUSTIN_MISSING_YEARS: { fiscalYear: number; reason: string }[] = [];

/** Census given names, from the shared detector's list, for a lone first name after "FOR". */
const GIVEN: ReadonlySet<string> = new Set(
  (
    JSON.parse(
      readFileSync(join(import.meta.dirname, "..", "lib", "given-names.json"), "utf8"),
    ) as { names: string[] }
  ).names,
);

/** Words that mark a payment made to someone for, or jointly with, another party. */
const ON_BEHALF =
  /(\bclaimant\b|\bo\/b\/o\b|\bobo\b|\bf\/b\/o\b|\bfbo\b|for the\s+benefit of|on behalf of|in trust for|trustee for|trust account for|\battorneys? for\b|\bc\/o\b|\battn\b|\battention\b|next friend|individually|guardian|\ba minor\b|\bppa\b|\bheirs?\b)/i;

/**
 * A payment recorded to a firm for a named person, or to several payees jointly: a subrogation or
 * settlement paid "for claimant", "o/b/o", "for the benefit of", "on behalf of" or "in trust for"
 * someone, "c/o" or "attn" a person; a name cut off after "and" or "for", or holding a semicolon
 * (joint payees); or a name that joins a person's name to another with "and", "&" or "for"
 * ("Sam Quimby and Quimby Law", "UNITED CREDIT UNION FOR JANE"). The payee may be a firm, but the
 * name carries a person's, so it is counted with payments to individuals.
 */
export function austinOnBehalfOfPerson(raw: string): boolean {
  const name = raw.replace(/\s+/g, " ").trim();
  if (ON_BEHALF.test(name)) return true;
  if (/(\band|\bfor)[,;]?$/i.test(name) || name.includes(";")) return true;
  const parts = name.split(/ (?:and|for) /i);
  if (parts.length < 2) return false;
  if (parts.some((p) => classifyName(p).kind === "person")) return true;
  // "... FOR JANE": a lone given name after "for".
  const afterFor = name.split(/ for /i).slice(1);
  return afterFor.some((p) => {
    const w = p.trim().toUpperCase();
    return /^[A-Z]+$/.test(w) && GIVEN.has(w);
  });
}

/** The type given to payees paid for a named person: counted with payments to individuals. */
export const ON_BEHALF_TYPE =
  "paid for or jointly with a named person (claimant, o/b/o, in trust for, c/o, joint payees)";

/** The state type of a payee, from its name as published: the on-behalf form or none. */
export const austinPayeeType = (raw: string): string | null =>
  austinOnBehalfOfPerson(raw) ? ON_BEHALF_TYPE : null;

/**
 * Names are published as written; spacing is tidied, and a legal form the City writes with spaces
 * at the end of a name ("AUSTIN COMMERCIAL L P", "DENUCCI CONSTRUCTORS L L C") is joined ("LP",
 * "LLC", "LLP"), so the detector reads it as a legal form and not as a person's initials. It is not
 * joined after a given name ("QUIMBY JANE L P" stays as written, and reads as a person).
 */
export function austinCleanName(raw: string): string {
  const name = raw.replace(/\s+/g, " ").trim();
  const m = /^(.*\S) (L L C|L L P|L P)([.,]?)$/i.exec(name);
  if (!m) return name;
  const before = m[1]!
    .split(" ")
    .at(-1)!
    .replace(/[^A-Za-z]/g, "")
    .toUpperCase();
  if (before.length <= 1 || GIVEN.has(before)) return name;
  return `${m[1]} ${m[2]!.replace(/ /g, "")}${m[3]}`;
}

export const AUSTIN_PRIVACY: PrivacyConfig = {
  redactedLabels: [],
  bulkLabels: [],
  isIndividualType: (t) => t === ON_BEHALF_TYPE,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  // Reviewed with run.ts --review (December 14, 2026): companies and nonprofits whose names carry
  // no legal form or institution word the detector reads.
  // Left out as doubtful: firms named for people ("David E. Harvey Builders", law firms named for
  // their partners, "HILB ROGAL & HOBBS").
  knownOrganizations: new Set(
    [
      "WATERLOO GREENWAY CONSERVANCY",
      "AUSTIN CONVENTION & VISITORS",
      "BLUE CROSS BLUE SHIELD OF TEXAS",
      "EL BUEN SAMARITANO EPISCOPAL MISSION",
      "Urban Alchemy",
      "WALLER CREEK CONSERVANCY",
      "LANDAMERICA AUSTIN TITLE",
      "CARITAS OF AUSTIN",
      "PEOPLEFUND",
      "SALVATION ARMY",
      "AT&T",
      "CALDWELL COUNTRY CHEVROLET",
      "PBS&J",
      "APPLEONE",
    ].map(nameKey),
  ),
  knownGovernments: new Set(([] as string[]).map(nameKey)),
  cleanName: austinCleanName,
};

/** Readable names for department labels the dataset spells differently over the years. */
export const AUSTIN_AGENCY_NAMES: Readonly<Record<string, string>> = {};
