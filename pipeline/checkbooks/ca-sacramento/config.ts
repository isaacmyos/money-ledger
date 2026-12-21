// City of Sacramento, California: "Checks Issued" on the City's open data portal
// (data.cityofsacramento.org, an ArcGIS Hub), ArcGIS item d9db8b64ad22495dbc13cc18279fffad, one
// non-spatial table (issuedchecks/FeatureServer/0) published by the City's Publisher_SacCity
// account. The item's description: "Accounts Payable (Commercial) checks issued by the City of
// Sacramento." Field meanings were checked against the values on December 14, 2026
// (docs/checkbooks-adding-a-state.md, step 2):
//
// - Five fields: OBJECTID, Check_Date, Check_Number, Payee_Name (up to 50 characters, cut there),
//   Check_Amount. One row per check: 212,810 rows and 212,810 distinct check numbers. There is no
//   department, fund, account, invoice or payee type column, so no agencies or categories can be
//   read from it.
// - Check_Date is stored as local midnight in Sacramento (07:00 or 08:00 UTC, the only times in the
//   table), so its UTC calendar date is the local one; years and months are read with EXTRACT on
//   it, and a fiscal year is the twelve months July to June it ends in.
// - Checks run from December 9, 2021 to the present (December 9, 2026 when checked); the item was
//   created in 2017, so earlier checks are no longer in the table. FY2022 (July 2021 to June 2022)
//   is only partly covered and is left out; FY2027 is in progress.
// - Amounts are dollars and cents and never negative. 611 checks have a zero amount, 71 of them
//   numbered with a "Z" prefix; they add nothing to any sum and are counted as checks.
// - Two check-number series run side by side (0000051974 upward and 0000696464 upward); the item
//   does not say what tells them apart, and both are summed.
// - Names are written as the City's system holds them: companies, public bodies and people
//   (refunds, reimbursements, settlements). A name with a comma is wrapped in double quotes
//   ("\"COUNTY OF SACRAMENTO\""), which are taken off. No name is withheld or marked as a person,
//   so people are found by the shared name detector (lib/person.ts) only.
//
// Robots (checked December 14, 2026, with our User-Agent):
// - services5.arcgis.com (the feature service and its statistics queries) answers /robots.txt
//   with HTTP 403 "Invalid URL" from the ArcGIS service itself (Azure Front Door headers, no
//   challenge page), not a bot-protection block: no robots.txt (RFC 9309: 4xx), as for Baltimore's
//   services1.arcgis.com. The queries are answered normally. Requests are spaced a second apart.
// - www.arcgis.com/robots.txt has an empty "User-agent: *" group (item metadata).
// - www.cityofsacramento.gov (the ACFR) answers /robots.txt with HTTP 404: no robots.txt.
// - data.cityofsacramento.org (the Hub) has one "User-agent: *" group with "Crawl-delay: 60" and
//   Disallows for /sites/, /admin/, /sessions/, /groups/, /people/ and /workspace/; nothing is
//   fetched from it. No group on any of these hosts names our agent or one of Claude's.
import { classifyName } from "../lib/person.ts";
import type { PrivacyConfig } from "../lib/privacy.ts";
import { nameKey } from "../../../shared/names.ts";
import { capture } from "../../../shared/must.ts";

export const SAC = {
  /** The raw manifest's label ("checkbooks-sacramento"), kept from the first run. */
  code: "sacramento",
  placeId: "0664000",
  state: "CA",
  name: "Sacramento",
  /** Fiscal year July 1 to June 30, named for the year it ends. */
  fiscalYearStartMonth: 7,
  item: "d9db8b64ad22495dbc13cc18279fffad",
  layerUrl:
    "https://services5.arcgis.com/54falWtcpty3V47Z/arcgis/rest/services/issuedchecks/FeatureServer/0",
  /** The item's page on the City's portal, for people. */
  pageUrl: "https://data.cityofsacramento.org/datasets/d9db8b64ad22495dbc13cc18279fffad_0/about",
  /** Raw files: data/raw/checkbooks/<placeId>/ (not committed). */
  rawDir: "data/raw/checkbooks/0664000",
  /** FY2023 (July 2022 to June 2023), the first fiscal year the table covers in full. */
  firstYear: 2023,
  /** FY2027 (July 2026 onward) is in progress and not used. */
  lastYear: 2026,
  topPayees: 100,
  /** Rows per page of a grouped statistics query (the layer's maxRecordCount). */
  pageSize: 1000,
  /** Milliseconds between requests to the feature service (it has no robots.txt or stated limit). */
  serviceIntervalMs: 1000,
  terms:
    "Public record published by the City of Sacramento on its open data portal; no license is attached. The item's license field reads: 'All maps and data provided are subject to Terms of Use identified in the City of Sacramento Open Data Policy at https://www.cityofsacramento.org/transparency. The map and data are provided for informational purposes only.' The City's Open Data Terms of Use (https://www.cityofsacramento.gov/content/dam/portal/it/gis/open-data/OpenDataTermsOfUse.pdf) say that machine-consuming or downloading and using the data signifies acceptance, disclaim all warranties, and ask users to indemnify the City; they grant no license and reserve the City's intellectual property rights. Nothing was clicked or accepted: the data was read through the public query API, with no click-through, form or login in the way.",
} as const;

/** The first check in the table, and what is missing before it. */
export const SAC_FIRST_CHECK = {
  words: "December 9, 2021",
  missing: "July 1 to December 8, 2021",
} as const;

/** Fiscal years the table does not cover in full, each with its reason. */
export const SAC_MISSING_YEARS: { fiscalYear: number; reason: string }[] = [
  ...Array.from({ length: 7 }, (_, i) => ({
    fiscalYear: 2015 + i,
    reason: `The Checks Issued table starts with checks dated ${SAC_FIRST_CHECK.words}; no checks from fiscal year ${2015 + i} are published in it.`,
  })),
  {
    fiscalYear: 2022,
    reason: `Only partly published: the Checks Issued table starts with checks dated ${SAC_FIRST_CHECK.words}, so checks of ${SAC_FIRST_CHECK.missing} are not in it.`,
  },
];

/** The fiscal year's months as yyyymm numbers, for the where clause: 2025 → 202407 to 202506. */
export function fiscalMonthRange(fy: number): { from: number; to: number } {
  return { from: (fy - 1) * 100 + 7, to: fy * 100 + 6 };
}

/** Every check of a fiscal year, by the calendar month of its check date. */
export function yearWhere(fy: number): string {
  const { from, to } = fiscalMonthRange(fy);
  return `EXTRACT(YEAR FROM Check_Date) * 100 + EXTRACT(MONTH FROM Check_Date) BETWEEN ${from} AND ${to}`;
}

/**
 * A payee name as shown and as read by the name detector: the double quotes the City's export puts
 * around names with a comma are taken off ("\"COUNTY OF SACRAMENTO\"" → "COUNTY OF SACRAMENTO"),
 * and spacing is tidied. Nothing else changes.
 */
export function sacCleanName(raw: string): string {
  let name = raw.replace(/\s+/g, " ").trim();
  if (/^".*"$/.test(name)) name = name.slice(1, -1).trim();
  return name.replace(/""/g, '"').replace(/\s+/g, " ").trim();
}

/** The type given to a business name that starts with a person's name in the possessive. */
export const PERSON_DBA_TYPE = "a person's name, in the possessive, doing business as a firm";

/**
 * A sole proprietor written as a person's name in the possessive before "dba" ("JANE DOE'S dba
 * DOE PAINTING"): the shared detector reads "doing business as" after a person's name, but not
 * after "DOE'S". The part before "dba", without the possessive, is read by the shared detector.
 */
export function sacPayeeType(raw: string): string | null {
  const m = /^(.*?)['’]S\s+dba\b/i.exec(sacCleanName(raw));
  if (!m) return null;
  return classifyName(capture(m, 1).trim()).kind === "person" ? PERSON_DBA_TYPE : null;
}

export const SAC_PRIVACY: PrivacyConfig = {
  redactedLabels: [],
  bulkLabels: [],
  isIndividualType: (t) => t === PERSON_DBA_TYPE,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  // Reviewed with run.ts --review (December 14, 2026): companies (utilities, engineering firms named
  // for their founders, a parts chain, an aggregates producer), a firefighters' union local, a
  // transportation management association and nonprofits, whose names carry no legal form or
  // institution word. Left out as doubtful: law firms named for their partners or for a person
  // ("Law Offices of" a full name). They stay counted in "other".
  knownOrganizations: new Set(
    [
      "PG&E",
      "NAPA AUTO PARTS",
      "AT&T",
      "TEICHERT AGGREGATES",
      "PSOMAS",
      "WOOD RODGERS",
      "BROWN AND CALDWELL",
      "SACRAMENTO AREA FIRE FIGHTERS LOCAL 522",
      "NORTH NATOMAS JIBE, WALK.BIKE.BUS.",
      "VOLUNTEERS OF AMERICA - N CA & N NV",
      "SACRAMENTO STEPS FORWARD",
      "IMPACT FOUNDRY",
      // Companies and a church whose names hold a word the shared check reads as governmental:
      // a fire-engine dealer, a computer reseller's public-sector arm, a nonprofit shelter.
      "GOLDEN STATE FIRE APPARATUS",
      "CDW GOVERNMENT",
      "CITY OF REFUGE SACRAMENTO",
    ].map(nameKey),
  ),
  // Public bodies with no institution word in their name, or one the shared check does not read as
  // governmental: the Sacramento Area Flood Control Agency, the Sacramento Housing and
  // Redevelopment Agency, the Sacramento Regional Fire/EMS Communications Center and the Public
  // Risk Innovation, Solutions, and Management pool (all joint powers authorities), their names
  // cut at 50 characters.
  knownGovernments: new Set(
    [
      "SACRAMENTO AREA FLOOD CONTROL",
      "SACRAMENTO HOUSING & REDEVELOPMENT",
      "SACRAMENTO REG. FIRE/EMS COMM.CENTER",
      "PUBLIC RISK INNOVATION, SOLUTIONS, AND",
    ].map(nameKey),
  ),
  cleanName: sacCleanName,
};

/** The one agency row: the table has no department column. */
export const SAC_AGENCY = "City of Sacramento (department not published)";

/**
 * The City's audited governmental-funds expenditures: the FY2025 ACFR's statistical section,
 * "Changes in Fund Balances, Governmental Funds, Last Ten Fiscal Years" (modified accrual basis),
 * Total Expenditures, in thousands of dollars. The FY2025 ACFR was the latest on the City's
 * Financial Reporting page on December 14, 2026.
 */
export const SAC_ACFR = {
  url: "https://www.cityofsacramento.gov/content/dam/portal/finance/Accounting/accounting-2025/City%20of%20Sacramento%202025%20ACFR.pdf",
  pageUrl: "https://www.cityofsacramento.gov/finance/accounting/reporting",
  file: "city-of-sacramento-2025-acfr.pdf",
  /** FY2016-FY2020 on PDF page 253, FY2021-FY2025 on 254 (printed pages 222-223). */
  pages: "PDF pages 253-254, printed pages 222-223",
  totalExpendituresThousands: {
    2016: 928_058,
    2017: 684_393,
    2018: 756_638,
    2019: 796_914,
    2020: 877_832,
    2021: 1_030_785,
    2022: 1_061_710,
    2023: 1_046_039,
    2024: 1_146_826,
    2025: 1_199_569,
  } as Readonly<Record<number, number>>,
} as const;
