// District of Columbia: "Payments from PASS" on Open Data DC (opendata.dc.gov, an ArcGIS Hub site),
// ArcGIS item 3ab69ad2cbf049b1851f14cb2fcdd440, served as the non-spatial table
// DCGIS_DATA/Government_Operations/MapServer/17 ("PASS Payments") on maps2.dcgis.dc.gov. The
// layer's description: "payment information that the District of Columbia Government made to
// vendors". The item is licensed CC BY 4.0, with the credit "Office of Contracting and
// Procurement".
//
// Robots (December 14, 2026, with our User-Agent): maps2.dcgis.dc.gov answers /robots.txt with
// HTTP 404 (no robots file: allowed, RFC 9309). opendata.dc.gov has one "*" group (Crawl-delay 60;
// disallows /sites/, /admin/, /sessions/, /groups/, /people/, /workspace/) and is not fetched by
// the pipeline. www.arcgis.com has an empty "*" group. cfo.dc.gov (the ACFR) has one "*" group,
// the Drupal default, which disallows /core/, /profiles/, /admin/, /search/, /user/ paths and
// README files, not /sites/default/files/. No file names our agent or any of Claude's agents.
// maps2 sets no crawl delay; the pipeline still waits 2.5 seconds between its requests.
//
// The table's statistics queries ignore resultOffset (every page is the first 1,000 groups), so
// the payee sums are read in keyset pages: each page asks for SUPPLIERNAME at or after the last
// name of the page before, and every year's pages must add up to the table's own count and sum.
//
// Field meanings are in run.ts (checked against the values).
import type { PrivacyConfig } from "../lib/privacy.ts";
import { nameKey } from "../lib/normalize.ts";

export const DC = {
  /** Code for file names (data/sources/checkbooks-dc.json and the raw manifest). */
  code: "dc",
  placeId: "11",
  state: "DC",
  name: "District of Columbia",
  /** The District's fiscal year runs from October 1 to September 30, named for the year it ends. */
  fiscalYearStartMonth: 10,
  item: "3ab69ad2cbf049b1851f14cb2fcdd440",
  layerUrl:
    "https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Government_Operations/MapServer/17",
  /** Raw files: data/raw/checkbooks/<placeId>/ (not committed). */
  rawDir: "data/raw/checkbooks/11",
  firstYear: 2017,
  lastYear: 2022,
  topPayees: 100,
  /** The table answers at most this many rows (groups) a query. */
  maxRecordCount: 1000,
  /** Milliseconds between requests to maps2.dcgis.dc.gov (it sets no crawl delay). */
  minIntervalMs: 2500,
  terms:
    "Creative Commons Attribution 4.0 International (CC BY 4.0), as the item's license on Open Data DC states; credit: Office of Contracting and Procurement, District of Columbia",
} as const;

/** The item's page on Open Data DC, for people (not fetched). */
export const itemPage = `https://opendata.dc.gov/datasets/${DC.item}/about`;

/** The item's metadata (title, license, credit, description), from ArcGIS Online. */
export const itemMetadataUrl = `https://www.arcgis.com/sharing/rest/content/items/${DC.item}?f=json`;

/** The table's own description of its fields. */
export const layerInfoUrl = `${DC.layerUrl}?f=json`;

/**
 * Years inside FY2017-FY2022 that the file leaves out: none. FY2016 and earlier are not in the
 * table, and FY2023 onward are left out for the change described in DC_LATER_YEARS.
 */
export const DC_MISSING_YEARS: { fiscalYear: number; reason: string }[] = [];

/**
 * What the table holds after the covered years, for the coverage notes (checked by run.ts): from
 * FY2023 almost only transaction code 225 lines (payments against purchase orders), with new
 * payment types ("Check", "Electronic"), and PAYMENTAMOUNT becomes the whole payment, repeated on
 * each voucher line, while the voucher lines shown cover only part of each payment. Checked by
 * query on December 14, 2026.
 */
export const DC_LATER_YEARS = {
  firstYear: 2023,
  /** FY2023 onward: transaction codes present. */
  transactionCodes: ["225"],
} as const;

/**
 * FY2025 Annual Comprehensive Financial Report, statistical section, Exhibit S-1D "Changes in
 * Fund Balances - Governmental Funds - Last Ten Fiscal Years" (modified accrual basis, $000s), row
 * "Total expenditures": in the section file "Financial Trends", PDF page 10 (printed page 217).
 */
export const DC_ACFR = {
  url: "https://cfo.dc.gov/sites/default/files/dc/sites/ocfo/page_content/attachments/FY%202025%20ACFR%20021826_ADA%20Compliant_Financial%20Trends.pdf",
  path: "data/raw/checkbooks/11/acfr/fy2025-acfr-financial-trends.pdf",
  page: "https://cfo.dc.gov/page/annual-comprehensive-financial-report-2025",
  pdfPage: 10,
  printedPage: 217,
} as const;

/** Total governmental funds expenditures, in thousands, by fiscal year (the years compared). */
export const DC_ACFR_EXPENDITURES: Readonly<Record<number, number>> = {
  2017: 13_362_745,
  2018: 14_045_997,
  2019: 14_583_735,
  2020: 16_018_636,
  2021: 17_164_764,
  2022: 19_765_983,
};

/**
 * Names the table puts in place of a payee's name. "REIMBURSEMENT PAYEE" (a few hundred dollars)
 * is the only one among FY2017-FY2022 payees: no "CONFIDENTIAL", "UNDISCLOSED", "REDACTED" or
 * similar label appears (checked on December 14, 2026).
 */
export const DC_REDACTED_LABELS: readonly string[] = ["REIMBURSEMENT PAYEE"];

/**
 * Spacing differs between spellings of the same payee; the name is read with single spaces. The
 * District writes "PCS" (public charter school) after charter schools' names, often after a comma
 * ("SEED,PCS"); it is written out, so the name reads as the school it is.
 */
export function dcCleanName(raw: string): string {
  return raw
    .replace(/\s+/g, " ")
    .trim()
    .replace(/(?:\s+|\s*,\s*)P\.?C\.?S\.?$/i, " PUBLIC CHARTER SCHOOL");
}

export const DC_PRIVACY: PrivacyConfig = {
  redactedLabels: DC_REDACTED_LABELS,
  bulkLabels: [],
  // The table records no payee type.
  isIndividualType: () => false,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  // Reviewed with run.ts --review (December 14, 2026): organizations among the top payees whose
  // names carry no legal form or institution word (some are cut short by the table): public
  // charter schools written without "PCS", Medicaid managed-care organizations, a security
  // services company, IT and claims-processing contractors, a nursing and rehabilitation center
  // and the transit operator of the DC Circulator. Also listed: organizations whose names the
  // shared rules read as governments ("DISTRICT OF COLUMBIA", "CITY" in a charter school's name).
  // Left out as doubtful: "BENNING CORRIDOR TITLEHOLDER," (a cut-off name) and "PREVENTIVE
  // MEASURES", whose kind the name does not show.
  knownOrganizations: new Set(
    [
      "ACHIEVEMENT PREPARATORY ACADEM",
      "DEMOCRACY PREP CONGRESS HEIGHT",
      "INGENUITY PREP",
      "AMERIGROUP",
      "UNITEDHEALTHCARE OF THE MID-AT",
      "UNIVERSAL PROTECTION SVC",
      "SCIENCE APPLICATIONS INTERNATI",
      "BRINTON WOODS OF ROCK CREEK",
      "RATP DEV N.A./MCDONALD TR",
      "AMERIHEALTH DISTRICT OF COLUMB",
      "AMERIGROUP DIST OF COLUMBIA",
      "CENTER CITY PUBLIC CHARTER SCHOOL",
      "CAPITAL CITY PUBLIC CHARTER SCHOOL",
      "CONDUENT STATE AND LOCAL SOL",
    ].map(nameKey),
  ),
  // Public bodies the shared rules read as organizations: the Washington Convention and Sports
  // Authority (Events DC, its name cut short by the table), the District's public schools, the DC
  // Health Benefit Exchange Authority and the DC Housing Finance Agency.
  knownGovernments: new Set(
    [
      "WASHINGTON CONVENTION AND SPOR",
      "DC PUBLIC SCHOOLS",
      "D.C. PUBLIC SCHOOLS",
      "DC HEALTH BENEFIT EXCHANGE AUT",
      "DC HOUSING FINANCE AGENCY",
    ].map(nameKey),
  ),
  cleanName: dcCleanName,
};

/** Readable names for the District's agency labels, where the shared rules would read them wrongly. */
export const DC_AGENCY_NAMES: Readonly<Record<string, string>> = {};

/** Acronyms kept in capitals in agency names. */
export const DC_ACRONYMS: ReadonlySet<string> = new Set(["DC"]);
