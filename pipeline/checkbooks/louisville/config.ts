// Louisville/Jefferson County Metro Government: the "Expenditures Data For Fiscal Year <year>"
// datasets on Louisville Metro's open data portal (data.louisvilleky.gov, an ArcGIS Hub), one
// ArcGIS feature service per fiscal year, each holding one non-spatial table. Published by
// Louisville Metro Management and Budget; the item descriptions say the tables hold "all
// expenditures by agency", with "Payee: Recipient of payment amount" and "Extended_Amount: dollar
// amount paid to payee" (data dictionary of the FY2018-FY2027 items), so they are payments with
// payees. The portal's CSV download of a table (Hub download API) is the raw file; the table's own
// statistics query (count and sum of the amount) is the independent total.
//
// Robots (checked 2026-12-14):
// - data.louisvilleky.gov/robots.txt: "User-agent: *", "Crawl-delay: 60", Disallow /sites/,
//   /admin/, /sessions/, /groups/, /people/, /workspace/. No group names our agent or any AI
//   crawler, and there are no file-type rules. /api/download/ is allowed; the pipeline waits 60
//   seconds between any two requests to this host, across runs (a time stamp in the raw folder).
// - services1.arcgis.com (the feature services, and the CSV files the Hub redirects to under
//   /replicafilescache/) answers /robots.txt with HTTP 403 "Invalid URL" from the ArcGIS service
//   itself (not a bot-protection page; the service answers our User-Agent normally), which the
//   robots guard reads as no robots.txt (RFC 9309: 4xx). The export files redirect once more, to
//   a signed URL on Esri's file storage (stg-arcgisazurecdataprod1.az.arcgis.com), whose
//   /robots.txt answers HTTP 409 (Azure "Public access is not permitted"): no robots.txt either.
// - www.arcgis.com/robots.txt has an empty "User-agent: *" group (item metadata and the portal's
//   "Terms Of Use and License" page item were read there).
// - louisvilleky.gov (budget books, the ACFR) answers robots.txt with a Cloudflare 403: blocked,
//   not used. app.fac.gov's robots.txt disallows everything ("Disallow: /"), and emma.msrb.org
//   answers robots.txt with a 403, so no ACFR could be read (see LOU_ACFR_NOTE).
//
// Field meanings are in run.ts (checked against the values of every file).
import type { PrivacyConfig } from "../lib/privacy.ts";
import { nameKey } from "../lib/normalize.ts";

export const LOU = {
  /** Code for file names (data/sources/checkbooks-louisville.json and the raw manifest). */
  code: "louisville",
  placeId: "2148003",
  state: "KY",
  name: "Louisville/Jefferson County Metro Government",
  /** Fiscal year July 1 to June 30, named for the year it ends. */
  fiscalYearStartMonth: 7,
  hub: "data.louisvilleky.gov",
  services: "https://services1.arcgis.com/79kfd2K6fskCAkyg/arcgis/rest/services",
  /** Raw files: data/raw/checkbooks/<placeId>/ (not committed). */
  rawDir: "data/raw/checkbooks/2148003",
  firstYear: 2015,
  /** FY2027 (July 2026 onward) is in progress and not used. */
  lastYear: 2026,
  topPayees: 100,
  /** Seconds between requests to the Hub (its robots.txt Crawl-delay). */
  hubCrawlDelaySeconds: 60,
  terms:
    "Open Data Commons Public Domain Dedication and License (PDDL) 1.0: Louisville Metro's open data portal says its open datasets are published under the PDDL, with no copyright or attribution requirements (portal page 'Terms Of Use and License', ArcGIS item d71a5507a1d04a679c7c49861d52a9eb, read December 14, 2026); the dataset items link to that page as their license",
} as const;

/** The table layouts: FY2015-FY2017 from the City's former financial system, FY2018 onward. */
export type LouLayout = "legacy" | "current";

export interface LouTable {
  /** ArcGIS item id of the "Expenditures Data For Fiscal Year <year>" feature service. */
  item: string;
  service: string;
  layout: LouLayout;
}

const legacy = (fy: number, item: string): LouTable => ({
  item,
  service: `Louisville_Metro_KY_Expenditures_Data_For_Fiscal_Year_${fy}`,
  layout: "legacy",
});
const current = (service: string, item: string): LouTable => ({
  item,
  service,
  layout: "current",
});

/** The table of each fiscal year (services directory of org 79kfd2K6fskCAkyg, 2026-12-14). */
export const LOU_TABLES: Readonly<Record<number, LouTable>> = {
  2015: legacy(2015, "50d983a7f72e4338a6f96820426c99d5"),
  2016: legacy(2016, "333bef28704941f18da160b0d076999e"),
  2017: legacy(2017, "a6a1adb07fd74c829fee349843b7b1cd"),
  2018: current("eExpenditures_2018", "ce4886ba813b45d5bbec526ce333deac"),
  2019: current("eExpenditures_2019", "3eb35456511f43fbb1b868010b687050"),
  2020: current("eExpenditures_2020", "4d13ea7e6b394fa2b39dbc518176e3d9"),
  2021: current("eExpenditures_2021", "9508453e80564778a6cf3ee9db68a293"),
  2022: current("eExpenditures_2022", "fa1c478cbb8744b097ea9e62cb8d56fa"),
  2023: current("eExpenditures_2023", "9951a61b869c496082512fb56187c07b"),
  2024: current("eExpenditures2024", "44e69aac32eb49dc9948448824d6f002"),
  2025: current("eExpenditures_2025", "260d9a7e84dc4460b75915a264d3a2f6"),
  2026: current("eExpenditures_2026", "3fa7db06f0ff41b8a9debef5f03f9b1e"),
};

export const table = (fy: number): LouTable => {
  const t = LOU_TABLES[fy];
  if (!t) throw new Error(`No Louisville expenditures table listed for FY${fy}`);
  return t;
};

/** The amount field of a layout: the line's dollars. */
export const amountField = (layout: LouLayout): string =>
  layout === "legacy" ? "DistributionAmt" : "extended_amount";

/** The portal's CSV download of a year's table (the Hub answers with a redirect to the file). */
export const csvUrl = (fy: number): string =>
  `https://${LOU.hub}/api/download/v1/items/${table(fy).item}/csv?layers=0`;

/** The item's page on the portal, for people. */
export const itemPage = (fy: number): string => `https://${LOU.hub}/datasets/${table(fy).item}_0`;

export const layerUrl = (fy: number): string =>
  `${LOU.services}/${table(fy).service}/FeatureServer/0`;

/** The table's own count and sum of the amount field: the independent total. */
export const totalUrl = (fy: number): string => {
  const field = amountField(table(fy).layout);
  const stats = JSON.stringify([
    { statisticType: "count", onStatisticField: "ObjectId", outStatisticFieldName: "lines" },
    { statisticType: "sum", onStatisticField: field, outStatisticFieldName: "total" },
  ]);
  return `${layerUrl(fy)}/query?where=1%3D1&outStatistics=${encodeURIComponent(stats)}&f=json`;
};

export const csvFileName = (fy: number) => `expenditures-${fy}.csv`;

/** Every fiscal year from 2015 to 2026 is published. */
export const LOU_MISSING_YEARS: { fiscalYear: number; reason: string }[] = [];

/** Why no ACFR comparison is made. */
export const LOU_ACFR_NOTE =
  "No ACFR comparison: Louisville Metro publishes its Annual Comprehensive Financial Report on louisvilleky.gov, which answers the workspace (robots.txt included) with a Cloudflare 403; the Federal Audit Clearinghouse's app.fac.gov disallows every path to all agents in its robots.txt, and emma.msrb.org answers robots.txt with a 403 (checked 2026-12-14). The open data portal holds no ACFR.";

/**
 * Spacing differs between spellings of the same payee, and some new-system names carry the
 * remit-to address ("KENTUCKY STATE TREASURER - Remit-To: EXCISE TAX SECTION ..."): the name is
 * read without it.
 */
export function louCleanName(raw: string): string {
  return raw
    .replace(/\s+-\s*Remit-To:.*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** The new system names employees it reimburses "Employee: <name>" (FY2023 on). */
export const EMPLOYEE_TYPE = 'Employee (payee named "Employee: ...")';

/** The source's own mark of a person, read from the payee name: [] when there is none. */
export function louPayeeTypes(raw: string): string[] {
  return /^\s*Employee\s*:/i.test(raw) ? [EMPLOYEE_TYPE] : [];
}

export const LOU_PRIVACY: PrivacyConfig = {
  // The tables write "CONFIDENTIAL" in place of withheld payees (FY2020 on).
  redactedLabels: ["CONFIDENTIAL"],
  bulkLabels: [],
  isIndividualType: (t) => t === EMPLOYEE_TYPE,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  // Reviewed with run.ts --review (2026-12-14): companies, nonprofits and a governmental insurance
  // pool among the top payees whose names carry no legal form or institutional word. Left out as
  // doubtful: "WILLIAM J SIMMONS FOUNDATION", which carries a person's full name.
  knownOrganizations: new Set(
    [
      "LG&E",
      "FLEETONE",
      "LOUISVILLE AREA GOVERNMENTAL SELF",
      "WAYSIDE CHRISTIAN MISSION",
      "GRESHAM SMITH",
      "CHURCHILL DOWNS",
      "HUMANA",
      "DAVENPORT AVIATION",
      "MPC PROMOTIONS",
      "WELLSPRING",
      "LIFE LINE EMERGENCY VEHICLES",
      "BLUEGRASS UNIFORMS",
      "COURIER JOURNAL",
      "FEED LOUISVILLE",
      "PRICE WEBER MARKETING",
      "LUSK MECHANICALCONTRACTORS",
      "MULLOY COMMERCIAL REAL ESTATE",
      "WHP TRAININGTOWERS",
      "REBOUND",
      "PRECISION CONCRETE CUTTING OF KY",
    ].map(nameKey),
  ),
  knownGovernments: new Set([].map(nameKey)),
  cleanName: louCleanName,
};
