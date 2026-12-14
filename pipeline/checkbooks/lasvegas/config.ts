// City of Las Vegas, Nevada: the "Open Checkbook" on the City's ArcGIS Online open data, ArcGIS
// item 6740ebe7690d410294468aca67ee1b57 (owner Opendata_lasvegas), served as the hosted table view
// Processed_Checkbook_Table_View/FeatureServer/0 ("Soc_Processed_Checkbook") on
// services1.arcgis.com. Fields: DEPARTMENT, VENDOR, EXPENDITURE_ACTIVITY_TYPE, FUND_TYPE,
// TRANSACTION_DATE, TRANSACTION_AMOUNT, FISCAL_MONTH, FISCAL_YEAR. The item states no license.
//
// Robots (December 14, 2026, with our User-Agent): services1.arcgis.com answers /robots.txt with
// HTTP 403 "Invalid URL", the ArcGIS service's own answer for any path that is not a service (no
// CloudFront, Akamai or Cloudflare page; the service itself answers 200), so the host has no
// robots file (RFC 9309: a 4xx means no rules). www.arcgis.com has one "*" group with no rules.
// files.lasvegasnevada.gov (the ACFR) answers /robots.txt with 404 (no robots file). No file names
// our agent or any of Claude's agents, and none sets a crawl delay; the pipeline still waits
// 1.5 seconds between its requests.
//
// THE TABLE HOLDS THE CHECKBOOK MANY TIMES OVER. On December 14, 2026 it had 29,001,162 rows
// (OBJECTID 177,285,487 to 206,286,648), but one copy of the checkbook is about 385,000 rows: the
// City's nightly job appends a full new copy without removing the old ones (the same payments,
// with the same dates and amounts, recur about every 384,000 OBJECTIDs, and the last three copies
// give the same count and sum for every fiscal year FY2015-FY2026, to the cent). Only OBJECTID is
// indexed, and a statistics query over the whole table (or one fiscal year of it) times out after
// 55 seconds. So the pipeline reads only the newest copy, LATEST_LOAD below, and checks it against
// the two copies before it (fetch.ts, run.ts).
//
// Field meanings are in run.ts (checked against the values).
import type { PrivacyConfig } from "../lib/privacy.ts";
import { nameKey } from "../lib/normalize.ts";

export const LV = {
  /** Code for file names (data/sources/checkbooks-lasvegas.json and the raw manifest). */
  code: "lasvegas",
  placeId: "3240000",
  state: "NV",
  name: "Las Vegas",
  /** The City's fiscal year runs from July 1 to June 30, named for the year it ends. */
  fiscalYearStartMonth: 7,
  item: "6740ebe7690d410294468aca67ee1b57",
  layerUrl:
    "https://services1.arcgis.com/F1v0ufATbBQScMtY/arcgis/rest/services/Processed_Checkbook_Table_View/FeatureServer/0",
  /** Raw files: data/raw/checkbooks/<placeId>/ (not committed). */
  rawDir: "data/raw/checkbooks/3240000",
  firstYear: 2015,
  lastYear: 2026,
  topPayees: 100,
  /** The table answers at most this many rows (groups) a query. */
  maxRecordCount: 2000,
  /** Milliseconds between requests to services1.arcgis.com (it sets no crawl delay). */
  minIntervalMs: 1500,
  terms:
    "No license stated: the ArcGIS item's license and access fields are empty (checked December 14, 2026). Public record of the City of Las Vegas, Nevada.",
} as const;

/**
 * The newest copy of the checkbook in the table (OBJECTID range, inclusive), found on December 14,
 * 2026. It starts right after the end of the copy before it: that copy ends with a run of 274
 * payments dated December 10 and 11, 2026 that stops at OBJECTID 205,901,953, and the next row
 * starts the new copy's payments of November 2015. The two copies before it are PREVIOUS_LOADS.
 * fetch.ts caches the queries that show this, and run.ts checks them.
 */
export const LATEST_LOAD = { first: 205_901_954, last: 206_286_648 } as const;

/** The two copies before LATEST_LOAD, newest first, found the same way. */
export const PREVIOUS_LOADS = [
  { first: 205_515_628, last: 205_901_953 },
  { first: 205_132_354, last: 205_515_627 },
] as const;

/** The table's size when LATEST_LOAD was found (checked again by every online run). */
export const TABLE_WHEN_READ = {
  rows: 29_001_162,
  firstObjectId: 177_285_487,
  lastObjectId: 206_286_648,
} as const;

/** The item's page on the City's open data site, for people (not fetched). */
export const itemPage = `https://opendata.lasvegasnevada.gov/datasets/${LV.item}`;

/** The item's metadata (title, license, description), from ArcGIS Online. */
export const itemMetadataUrl = `https://www.arcgis.com/sharing/rest/content/items/${LV.item}?f=json`;

/** The table's own description of its fields. */
export const layerInfoUrl = `${LV.layerUrl}?f=json`;

/** Years inside FY2015-FY2026 that the file leaves out: none. */
export const LV_MISSING_YEARS: { fiscalYear: number; reason: string }[] = [];

/**
 * FY2025 Annual Comprehensive Financial Report, statistical section, "Changes in Fund Balances of
 * Governmental Funds, Last Ten Fiscal Years" (modified accrual basis, in thousands), row "Total
 * expenditures": PDF page 247 (printed page 219).
 */
export const LV_ACFR = {
  url: "https://files.lasvegasnevada.gov/finance/2025%20Fiscal%20Year/CLV_Annual_Comprehensive_Financial_Report-2025-final-March-5-2026.pdf",
  path: "data/raw/checkbooks/3240000/acfr/clv-fy2025-acfr.pdf",
  pdfPage: 247,
  printedPage: 219,
} as const;

/** Total governmental funds expenditures, in thousands, by fiscal year (the years compared). */
export const LV_ACFR_EXPENDITURES: Readonly<Record<number, number>> = {
  2016: 745_288,
  2017: 701_134,
  2018: 757_748,
  2019: 835_636,
  2020: 1_115_024,
  2021: 920_065,
  2022: 900_940,
  2023: 953_958,
  2024: 1_183_089,
  2025: 1_222_982,
};

/**
 * Names the table puts in place of a payee's name. None was found among FY2015-FY2026 payees: no
 * "CONFIDENTIAL", "UNDISCLOSED", "REDACTED" or similar label appears (checked on December 14,
 * 2026). An empty name is withheld by the shared rules.
 */
export const LV_REDACTED_LABELS: readonly string[] = [];

/** Spacing differs between spellings of the same payee; the name is read with single spaces. */
export function lvCleanName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

/**
 * Payee names the City uses for payments recorded under a program instead of the person or
 * business paid: "CLV BUILDING AND SAFETY REFUND OR", "CLV RENT ASSIST OR", "CLV SID REFUND OR",
 * "OCA REFUND OR" (refunds, rental assistance, small business grants, unclaimed money). They are
 * shown as not itemized, under the City's label.
 */
export const ONE_TIME_LABEL = /^(CLV|OCA)\b.*\bOR$/i;

const BASE_PRIVACY: PrivacyConfig = {
  redactedLabels: LV_REDACTED_LABELS,
  bulkLabels: [],
  // The table records no payee type.
  isIndividualType: () => false,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  // Reviewed with run.ts --review (December 14, 2026): organizations among the top payees whose
  // names carry no legal form or institution word: a workers' compensation claims administrator
  // (CCMSI), title companies, car and truck dealers, engineering firms (Brown and Caldwell, VTN
  // Nevada), telephone companies, suppliers, nonprofits (the Salvation Army, Rebuilding Together,
  // Aid for AIDS of Nevada) and a nonprofit veterans' housing program the shared rules read as a
  // government (Veterans Village). Left out as doubtful: "HOVANEC ETHNEY" (may be a person) and
  // "BUILD A BETTER LAS VEGAS" (its kind is not clear from the name).
  knownOrganizations: new Set(
    [
      "CCMSI",
      "CHICAGO TITLE",
      "EQUITY TITLE OF NEVADA",
      "FINDLAY CHEVROLET",
      "GAUDIN FORD",
      "JONES WEST FORD",
      "SIERRA TRUCK BODY & EQUIP",
      "FIRETRUCKS UNLIMITED",
      "REDSKY FIRE APPARATUS",
      "FARBER SPECIALTY VEHICLES",
      "MUSCO SPORTS LIGHTING",
      "BROWN AND CALDWELL",
      "VTN NEVADA",
      "CENTURYLINK",
      "AT&T",
      "DELL",
      "GRAINGER",
      "POLYDYNE",
      "PROTIVITI",
      "CK MASONRY DBA CK SPRAYERS",
      "ROBERTSON INSTALLATIONS",
      "FORCE INDUSTRIAL MECHANICAL",
      "NURSECORE OF LAS VEGAS",
      "HENRIKSEN BUTLER NEVADA",
      "SALVATION ARMY",
      "SALVATION ARMY THE",
      "REBUILDING TOGETHER",
      "AID FOR AIDS OF NEVADA",
      "VETERANS VILLAGE",
    ].map(nameKey),
  ),
  // Public bodies the shared rules do not read as governments: the Las Vegas Convention and
  // Visitors Authority (paid the room taxes it levies), the State's Division of Industrial
  // Relations, the Public Employees' Retirement System of Nevada and the U.S. Postal Service.
  knownGovernments: new Set(
    [
      "LAS VEGAS CONVENTION & VISITORS AUTH",
      "DIVISION OF INDUSTRIAL RELATIONS",
      "PUBLIC EMPLOYEES RETIREMENT SYSTEM",
      "UNITED STATES POSTAL SERVICE",
      "UNITED STATES POSTMASTER",
    ].map(nameKey),
  ),
  cleanName: lvCleanName,
};

/** The privacy rules for a year, with the City's program labels among its payees as not itemized. */
export function lvPrivacy(payeeNames: Iterable<string>): PrivacyConfig {
  const labels = new Set<string>();
  for (const n of payeeNames) {
    const clean = lvCleanName(n);
    if (ONE_TIME_LABEL.test(clean)) labels.add(clean);
  }
  return { ...BASE_PRIVACY, bulkLabels: [...labels].sort() };
}

/** The privacy rules with no program labels (tests and single names). */
export const LV_PRIVACY: PrivacyConfig = BASE_PRIVACY;

/**
 * Readable names for the City's department labels. The table spells some departments two ways
 * ("Public Works", "PUBLIC WORKS") and cuts some names short, ending them in " S".
 */
export const LV_AGENCY_NAMES: Readonly<Record<string, string>> = {
  "PRC - PARKS RECREATION AND CULTURAL AFFAIRS S": "Parks, Recreation and Cultural Affairs",
  "Office of Cultural Affairs S": "Office of Cultural Affairs",
  "OFFICE OF GOVERNMENT AND COMMUNITY AFFAIRS S": "Office of Government and Community Affairs",
  "OFFICE OF PHILANTHROPIC INITIATIVES S": "Office of Philanthropic Initiatives",
  "Development Services S": "Development Services",
  "Emergency Management S": "Emergency Management",
  "L.V.C.I.C. S": "Las Vegas Community Investment Corporation",
  "NON- DEPARTMENTAL EXPENDITURES": "Non-Departmental Expenditures",
  "CITY WIDE": "Citywide accounts",
  "Planning & Development": "Planning and Development",
  "B&S IT CIP Projects": "Building and Safety IT Capital Projects",
  "L.V. Medical District Corp - Operations": "Las Vegas Medical District Corporation, Operations",
};

/** Acronyms kept in capitals in department names. */
export const LV_ACRONYMS: ReadonlySet<string> = new Set(["CIP", "IT"]);
