// City and County of Denver: the Checkbook datasets on the City's open data portal (Denver Open
// Data, opendata-geospatialdenver.hub.arcgis.com), one ArcGIS feature service per calendar year,
// "2018 Checkbook" to "2025 Checkbook". Each service holds one non-spatial table. The portal's CSV
// download of a table (Hub download API) is the raw file; the table's own statistics query
// (count and sum of Amount) is the independent total.
//
// Robots (2026-12-12): opendata-geospatialdenver.hub.arcgis.com/robots.txt allows /api/ for all
// agents with "Crawl-delay: 60", so the pipeline waits 60 seconds between requests to the Hub;
// services1.arcgis.com has no robots.txt (HTTP 403 on /robots.txt); www.denvergov.org disallows
// none of the files used here (the ACFR PDFs are under /files/assets/).
//
// Field meanings are in fetch.ts and run.ts (checked against the values of every file).
import type { PrivacyConfig } from "../lib/privacy.ts";
import { nameKey } from "../lib/normalize.ts";

export const DEN = {
  /** Code for file names (data/sources/checkbooks-denver.json and the raw manifest). */
  code: "denver",
  placeId: "0820000",
  state: "CO",
  name: "Denver",
  /** The City's fiscal year is the calendar year. */
  fiscalYearStartMonth: 1,
  hub: "opendata-geospatialdenver.hub.arcgis.com",
  services: "https://services1.arcgis.com/zdB7qR0BtYrg0Xpl/arcgis/rest/services",
  /** Raw files: data/raw/checkbooks/<placeId>/ (not committed). */
  rawDir: "data/raw/checkbooks/0820000",
  firstYear: 2018,
  /** The latest complete year published: the 2025 table holds 28,000 rows (see DEN_PARTIAL). */
  lastYear: 2024,
  topPayees: 100,
  /** Seconds between requests to the Hub (its robots.txt Crawl-delay). */
  hubCrawlDelaySeconds: 60,
  terms:
    "Public record, published by the City and County of Denver on Denver Open Data with no license attached; the items' use constraints say the data is provided as is, without warranty, and the user bears the risk of its use",
} as const;

export interface DenTable {
  /** ArcGIS item id of the "<year> Checkbook" feature service. */
  item: string;
  service: string;
  layer: number;
}

/** The checkbook table of each year (ArcGIS sharing search, orgid zdB7qR0BtYrg0Xpl, 2026-12-12). */
export const DEN_TABLES: Readonly<Record<number, DenTable>> = {
  2018: { item: "e3fd8ff006c74f1b9081e3064eb05a1e", service: "ODC_checkbook_2018", layer: 34 },
  2019: { item: "f26c0c60db124862978f6fbb65505e2d", service: "ODC_checkbook_2019", layer: 35 },
  2020: { item: "8751b6eced9b423f8b93799a0c0ddf57", service: "ODC_checkbook_2020", layer: 36 },
  2021: { item: "2eaca84771fb4cd4be9dae369c79845b", service: "ODC_checkbook_2021", layer: 37 },
  2022: { item: "b8b1aaf546344ced89797e60dc6f5cda", service: "ODC_checkbook_2022", layer: 38 },
  2023: { item: "641303d7be0b445e9069f3b8ae8a1292", service: "ODC_checkbook_2023", layer: 39 },
  2024: { item: "f849b2a44a974645b487d6532bc1d8c1", service: "Checkbook_2024", layer: 0 },
};

/** The 2025 table, not used: published partially (see the coverage notes in run.ts). */
export const DEN_PARTIAL = {
  year: 2025,
  item: "8e56599ffc24475bb139c2893552931c",
  service: "ODC_checkbook_2025",
  layer: 33,
  rows: 28_000,
  /** Payment dates in the table (statistics queries by month, 2026-12-12). */
  dates: "January 2 to March 10, 2025",
} as const;

const table = (fy: number): DenTable => {
  const t = DEN_TABLES[fy];
  if (!t) throw new Error(`No Denver checkbook table listed for ${fy}`);
  return t;
};

/** The portal's CSV download of a year's table (the Hub answers with a redirect to the file). */
export const csvUrl = (fy: number): string => {
  const t = table(fy);
  return `https://${DEN.hub}/api/download/v1/items/${t.item}/csv?layers=${t.layer}`;
};

/** The item's page on the portal, for people. */
export const itemPage = (fy: number): string =>
  `https://${DEN.hub}/datasets/${table(fy).item}_${table(fy).layer}`;

export const layerUrl = (fy: number): string =>
  `${DEN.services}/${table(fy).service}/FeatureServer/${table(fy).layer}`;

/** The table's own count and sum of Amount: the independent total. */
export const totalUrl = (fy: number): string => {
  const stats = JSON.stringify([
    { statisticType: "count", onStatisticField: "Amount", outStatisticFieldName: "lines" },
    { statisticType: "sum", onStatisticField: "Amount", outStatisticFieldName: "total" },
  ]);
  return `${layerUrl(fy)}/query?where=1%3D1&outStatistics=${encodeURIComponent(stats)}&f=json`;
};

export const csvFileName = (fy: number) => `checkbook-${fy}.csv`;

/** Every calendar year from 2018, the portal's first checkbook year, to 2024 is published. */
export const DEN_MISSING_YEARS: { fiscalYear: number; reason: string }[] = [];

/**
 * Spacing differs between spellings of the same payee, and some vendor records put "DBA" before
 * the trade name ("DBA PUBLIC SERVICE COMPANY OF COLORADO"): the name is read without it.
 */
export function denCleanName(raw: string): string {
  return raw
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^DBA (?=\S)/i, "");
}

export const DEN_PRIVACY: PrivacyConfig = {
  redactedLabels: [],
  bulkLabels: [],
  isIndividualType: () => false,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  // Reviewed with run.ts --review (2026-12-12): companies, insurers and nonprofits among the top
  // payees whose names carry no legal form or institutional word. Left out as doubtful: "NCTF
  // DENVER", whose kind the name does not show.
  knownOrganizations: new Set(
    [
      "KAISER PERMANENTE",
      "VISIT DENVER",
      "AECOM",
      "THE SALVATION ARMY",
      "ARTHUR J GALLAGHER RISK MANAGEMENT SERVI",
      "STANDARD LIFE",
      "HILL PETROLEUM",
      "RHINEHART OIL",
      "URBAN PEAK DENVER",
      "WELLPOWER",
      "ANM",
      "SHALOM DENVER",
      "TRANSWEST TRUCK TRAILER RV",
      "FRONT RANGE FIRE APPARATUS",
      "HAMON INFRASTRUCTURE",
    ].map(nameKey),
  ),
  // Public bodies with no government word the detector reads: a district whose name the tables cut
  // short ("DISTRIC"), the regional wastewater district under its new name, and the Denver Health
  // and Hospital Authority, a political subdivision of the State.
  knownGovernments: new Set(
    [
      "URBAN DRAINAGE AND FLOOD CONTROL DISTRIC",
      "METRO WATER RECOVERY",
      "DENVER HEALTH MEDICAL CENTER",
    ].map(nameKey),
  ),
  cleanName: denCleanName,
};

/** Readable names for department labels the tables cut to 40 characters or abbreviate. */
export const DEN_AGENCY_NAMES: Readonly<Record<string, string>> = {
  DOTI: "Department of Transportation and Infrastructure",
  "DOTI Asphalt Plant": "Department of Transportation and Infrastructure Asphalt Plant",
  "Denver Department of Public Health and E": "Denver Department of Public Health and Environment",
  "Department of Housing Stability (HOST)": "Department of Housing Stability",
  "Office of Climate Action Sustainability":
    "Office of Climate Action, Sustainability and Resiliency",
  "Human Services Developmental Disabilitie": "Human Services Developmental Disabilities",
  "Denver Economic Development and Opportun": "Denver Economic Development and Opportunity",
  "Performance Based Infrastructure Office": "Performance Based Infrastructure Office",
  "Mayor's Office of Education and Children": "Mayor's Office of Education and Children",
  "Payment Poision Center": "Payment Poison Center",
  "Office of the Clerk & Recorder": "Office of the Clerk and Recorder",
  "Department of Excise & License": "Department of Excise and License",
  "Human Rights - Community Relations": "Human Rights and Community Relations",
};

/**
 * The City's audited governmental-funds expenditures: the 2025 ACFR's statistical section, "Changes
 * in Fund Balances of Governmental Funds, Last Ten Years", Total expenditures (the latest ACFR on
 * 2026-12-12). In thousands of dollars.
 */
export const DEN_ACFR = {
  url: "https://www.denvergov.org/files/assets/public/v/1/finance/documents/financial-reports/acfr/ccd-2025-acfr.pdf",
  file: "ccd-2025-acfr.pdf",
  /** The table's first page: PDF page 272, printed page 262 (read from the page image). */
  pdfPage: 272,
  printedPage: 262,
  totalExpendituresThousands: {
    2018: 2_292_826,
    2019: 2_539_250,
    2020: 2_578_271,
    2021: 2_644_862,
    2022: 2_938_180,
    2023: 3_515_479,
    2024: 3_866_990,
    2025: 3_605_607,
  } as Readonly<Record<number, number>>,
} as const;
