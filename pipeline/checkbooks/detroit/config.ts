// City of Detroit: "Open Checkbook Payments" on the City's open data portal (data.detroitmi.gov, an
// ArcGIS Hub site), ArcGIS item b064cbf3fd4c4ebc9ca74d15739a0820, one non-spatial table
// (Vendor_Spending/FeatureServer/0) holding every fiscal year the City published, FY2018 to FY2021.
// The item's description: "payments made by the City of Detroit to vendors, suppliers, and
// individuals providing goods and services to the City ... This data does not include City payroll
// and benefits expenses." The table was last edited on 2020-12-17 and has not been updated since.
//
// Robots (2026-12-14): data.detroitmi.gov/robots.txt and hub.arcgis.com/robots.txt disallow only
// /sites/, /admin/, /sessions/, /groups/, /people/ and /workspace/ for all agents, name no AI
// agent, have no file-type rules, and ask for "Crawl-delay: 60", so the pipeline waits 60 seconds
// between requests to the Hub. services2.arcgis.com has no robots.txt (HTTP 403 "Invalid URL" from
// the ArcGIS service host on /robots.txt, not a bot challenge); www.arcgis.com's robots.txt has an
// empty "User-agent: *" group. detroitmi.gov, where the City's ACFRs are, answers the workspace
// with a Cloudflare challenge (403), so it is not used.
//
// The portal's download link (data.detroitmi.gov/api/download/v1/items/<item>/csv?layers=0) answers
// with a redirect to the Hub's download API on hub.arcgis.com; the pipeline downloads from there.
//
// Field meanings are in run.ts (checked against the values of every row).
import type { PrivacyConfig } from "../lib/privacy.ts";
import { nameKey } from "../lib/normalize.ts";

export const DET = {
  /** Code for file names (data/sources/checkbooks-detroit.json and the raw manifest). */
  code: "detroit",
  placeId: "2622000",
  state: "MI",
  name: "Detroit",
  /** The City's fiscal year runs from July 1 to June 30 and is named for the year it ends. */
  fiscalYearStartMonth: 7,
  item: "b064cbf3fd4c4ebc9ca74d15739a0820",
  layer: 0,
  portal: "data.detroitmi.gov",
  hub: "hub.arcgis.com",
  layerUrl:
    "https://services2.arcgis.com/qvkbeam7Wirps6zC/arcgis/rest/services/Vendor_Spending/FeatureServer/0",
  /** Raw files: data/raw/checkbooks/<placeId>/ (not committed). */
  rawDir: "data/raw/checkbooks/2622000",
  csvFile: "open-checkbook-payments.csv",
  firstYear: 2018,
  /** FY2021 is published only in part (see DET_PARTIAL). */
  lastYear: 2020,
  topPayees: 100,
  /** Seconds between requests to the Hub (the Crawl-delay of its robots.txt). */
  hubCrawlDelaySeconds: 60,
  terms:
    "Public record, published by the City of Detroit (Office of the Chief Financial Officer) on its open data portal with no license attached to the item (ArcGIS item licenseInfo is empty)",
} as const;

/** FY2021 in the table: left out, since it holds two months of the year. */
export const DET_PARTIAL = {
  year: 2021,
  lines: 22_476,
  /** Accounting periods of its lines (period_name), and its dollars. */
  periods: "November and December 2020",
  dollars: "$152.5 million",
} as const;

/** The portal's own download link, which redirects to `csvUrl`. */
export const portalDownloadUrl = `https://${DET.portal}/api/download/v1/items/${DET.item}/csv?layers=${DET.layer}`;

/** The Hub's CSV export of the table: the raw file. */
export const csvUrl = `https://${DET.hub}/api/v3/datasets/${DET.item}_${DET.layer}/downloads/data?format=csv&spatialRefId=4326&where=1%3D1`;

/** The item's page on the portal, for people. */
export const itemPage = `https://${DET.portal}/datasets/${DET.item}`;

/** The item's metadata (title, description, license, last edit), from ArcGIS Online. */
export const itemMetadataUrl = `https://www.arcgis.com/sharing/rest/content/items/${DET.item}?f=json`;

/** The table's own count and sum of invoice_payment_dist_amount by fiscal_year: the independent total. */
export const totalsUrl = (() => {
  const stats = JSON.stringify([
    { statisticType: "count", onStatisticField: "ObjectId", outStatisticFieldName: "lines" },
    {
      statisticType: "sum",
      onStatisticField: "invoice_payment_dist_amount",
      outStatisticFieldName: "total",
    },
  ]);
  return `${DET.layerUrl}/query?where=1%3D1&outStatistics=${encodeURIComponent(stats)}&groupByFieldsForStatistics=fiscal_year&orderByFields=fiscal_year&f=json`;
})();

/** Years before FY2018 are not published as payments on the portal. */
export const DET_MISSING_YEARS: { fiscalYear: number; reason: string }[] = [];

/**
 * Names the City put in place of a payee's name. Every one stands for people (taxpayers owed
 * refunds, employees, poll workers, jurors, claimants), so they are counted only with payments to
 * individuals, as withheld names.
 */
export const DET_REDACTED_LABELS = [
  "Taxpayer",
  "Employee",
  "Employee Cost",
  "Employee Expense",
  "Poll Worker",
  "Juror",
  "Payee",
  "Refunds",
  "Training",
  "Travel",
  "Utility Customer",
  "Operating Supplies",
  "Vouchers",
] as const;

/** vendor_type values that mark payments to people (party_type PERSON marks them too). */
export const DET_PERSON_VENDOR_TYPES: ReadonlySet<string> = new Set([
  "ADVANCE PAY",
  "POLL WORKER",
  "JUROR",
  "GARNISHMENTS",
]);

/** The payee type the pipeline records: "<party_type>|<vendor_type>". */
export const payeeTypeOf = (partyType: string, vendorType: string): string =>
  `${partyType.trim()}|${vendorType.trim()}`;

export function detIsIndividualType(type: string): boolean {
  const [party, vendor] = type.split("|");
  return party === "PERSON" || DET_PERSON_VENDOR_TYPES.has(vendor ?? "");
}

/** Spacing differs between spellings of the same payee; the name is read with single spaces. */
export function detCleanName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

export const DET_PRIVACY: PrivacyConfig = {
  redactedLabels: DET_REDACTED_LABELS,
  bulkLabels: [],
  isIndividualType: detIsIndividualType,
  // party_type ORGANIZATION is also the type of people paid as suppliers, so it is not evidence.
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  // Reviewed with run.ts --review (2026-12-14): companies and nonprofits among the top payees whose
  // names carry no legal form or institutional word: insurers and a pharmacy benefit manager, a fuel
  // terminal, suppliers, a car dealership, an accounting firm, demolition and renovation
  // contractors, a museum and the downtown business improvement zone. Left out as doubtful:
  // "DOWNTOWN DETROIT BUSINESS" (a cut-short name) and "GROUNDWORK 0", whose kind the name does
  // not show.
  knownOrganizations: new Set(
    [
      "BLUE CROSS/BLUE SHIELD OF MICHIGAN",
      "CVS CAREMARK",
      "WATERFRONT PETROLEUM TERMINALCOMPANY",
      "METLIFE",
      "WatchGuard Video",
      "GRAINGER",
      "WOLVERINE FREIGHTLINER",
      "ERNST & YOUNG",
      "STAPLES BUSINESS ADVANTAGE",
      "GORNO FORD",
      "A.F.L.A.C.",
      "HOMRICH",
      "CROSS RENOVATION",
      "CHARLES H WRIGHT MUSEUM",
      "DOWNTOWN DETROIT BUSINESS IMPROVEMENT ZONE",
    ].map(nameKey),
  ),
  // Public bodies with no government word the detector reads: the City's own income tax division
  // (through which income tax refunds are paid), the Detroit Public Library (which receives its
  // property tax levy), the Detroit Land Bank Authority, the Detroit Transportation Corporation
  // (the People Mover) and the City's Economic Development Corporation, public bodies created
  // under state law. Not listed: the Detroit Economic Growth Corporation, a nonprofit.
  knownGovernments: new Set(
    [
      "DETROIT INCOME TAX",
      "DETROIT PUBLIC LIBRARY",
      "DETROIT LAND BANK AUTHORITY",
      "DETROIT TRANSPORTATION CORP",
      "ECONOMIC DEVELOPMENT CORPORATION",
    ].map(nameKey),
  ),
  cleanName: detCleanName,
};

/** Readable names for the City's agency labels, where the shared rules would read them wrongly. */
export const DET_AGENCY_NAMES: Readonly<Record<string, string>> = {};

/** Acronyms kept in capitals in agency names. */
export const DET_ACRONYMS: ReadonlySet<string> = new Set([]);
