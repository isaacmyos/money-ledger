// Baltimore City, Maryland: "Open Checkbook FY2022 Through Present" on Open Baltimore, the City's
// open data portal (data.baltimorecity.gov, an ArcGIS Hub), ArcGIS item
// f11a8992be0e4b8e8c80fd846b776114, one non-spatial table
// (OpenCheckbookFY2022_Through_Present/FeatureServer/0). The item's summary: "city payments to
// suppliers from August FY22 through the present day, updating daily". Each row is one supplier
// invoice paid on a check or electronic payment (Check_Number, Payment_Date, Supplier_Name,
// Supplier_Invoice_Number), with the part of the payment for that invoice (Payment_Amount_split:
// "individual supplier invoice amounts that comprise the total payment amount associated with a
// unique Check Number") and the agency, fund, cost center and Workday spend category charged. So
// these are payments with payees. Payment dates run from August 10, 2022.
//
// Not used: the "Open Checkbook FY2020 Dataset" and "Open Checkbook FY2021 Dataset" items
// (b5ba33ffb51d41d4a1a1caba029cdb97, 5c14e56f10de4a59a20b7fd38b27529a). The portal's Open
// Checkbook Data Dictionary (item 010aa288f74c413b8bcc565cacadebb5) says they are monthly
// extracts of "all expenses in the general ledger" of the former system (Dynamics GP), filtered to
// purchases with vendors, dated by the general-ledger transaction: expense entries (with cost
// transfers between accounts), not payments. FY2021 covers July 2020 to March 2021 only.
//
// Robots (checked December 14, 2026, with our User-Agent):
// - data.baltimorecity.gov/robots.txt: one group, "User-agent: *", "Crawl-delay: 60", Disallow
//   /sites/, /admin/, /sessions/, /groups/, /people/, /workspace/. No group names our agent or any
//   of Claude's. /api/download/ is allowed. Every request to this host (robots.txt included) waits
//   until 60 seconds have passed since the previous one, across runs (a time stamp in the raw
//   folder).
// - services1.arcgis.com (the feature service, its statistics queries, and the export files the
//   Hub redirects to under /replicafilescache/) answers /robots.txt with HTTP 403 "Invalid URL"
//   from the ArcGIS service itself, not a bot-protection page: no robots.txt (RFC 9309: 4xx). The
//   export redirects once more, to a signed URL on Esri's file storage
//   (stg-arcgisazurecdataprod1.az.arcgis.com), whose robots.txt answers HTTP 409 ("Public access
//   is not permitted"): none either.
// - www.arcgis.com/robots.txt has an empty "User-agent: *" group (item metadata).
// - s3.amazonaws.com, where the City keeps its ACFRs (bucket baltimorecity.gov.if-us-east-1),
//   answers robots.txt with HTTP 403 AccessDenied from S3 itself: no robots.txt. The ACFR is
//   linked from www.baltimorecity.gov/finance/our-work/documents-reports; www.baltimorecity.gov's
//   robots.txt disallows /media/, which is not used.
//
// Field meanings are in run.ts (checked against the values of every row).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PrivacyConfig } from "../lib/privacy.ts";
import { nameKey } from "../lib/normalize.ts";

export const BAL = {
  /** Code for file names (data/sources/checkbooks-baltimore.json and the raw manifest). */
  code: "baltimore",
  placeId: "2404000",
  state: "MD",
  name: "Baltimore",
  /** Fiscal year July 1 to June 30, named for the year it ends. */
  fiscalYearStartMonth: 7,
  item: "f11a8992be0e4b8e8c80fd846b776114",
  layer: 0,
  hub: "data.baltimorecity.gov",
  layerUrl:
    "https://services1.arcgis.com/UWYHeuuJISiGmgXx/arcgis/rest/services/OpenCheckbookFY2022_Through_Present/FeatureServer/0",
  /** Raw files: data/raw/checkbooks/<placeId>/ (not committed). */
  rawDir: "data/raw/checkbooks/2404000",
  csvFile: "open-checkbook-fy2022-through-present.csv",
  /** FY2023 starts on August 10, 2022 (see BAL_FIRST_PAYMENT). */
  firstYear: 2023,
  /** FY2027 (July 2026 onward) is in progress and not used. */
  lastYear: 2026,
  topPayees: 100,
  /** Seconds between requests to the Hub (its robots.txt Crawl-delay). */
  hubCrawlDelaySeconds: 60,
  terms:
    "Public record, published by the City of Baltimore on Open Baltimore with no license attached to the item (ArcGIS item licenseInfo and accessInformation are empty, read December 14, 2026)",
} as const;

/** The first payment date in the table, and what is missing before it. */
export const BAL_FIRST_PAYMENT = {
  date: "2022-08-10",
  words: "August 10, 2022",
  missing: "July 1 to August 9, 2022",
} as const;

/** The portal's CSV download of the table (the Hub answers with a redirect to the file). */
export const csvUrl = `https://${BAL.hub}/api/download/v1/items/${BAL.item}/csv?layers=${BAL.layer}`;

/** The item's page on the portal, for people. */
export const itemPage = `https://${BAL.hub}/datasets/${BAL.item}`;

/** The first and last day of a fiscal year, as ISO dates. */
export const yearBounds = (fy: number) => ({ from: `${fy - 1}-07-01`, to: `${fy}-07-01` });

/**
 * The table's own count and sum of Payment_Amount_split for the payments dated in a fiscal year:
 * the independent total. Payment dates are stored as midnight in Baltimore written in UTC (04:00
 * or 05:00), so whole UTC days bound the year exactly.
 */
export const totalUrl = (fy: number): string => {
  const { from, to } = yearBounds(fy);
  const stats = JSON.stringify([
    { statisticType: "count", onStatisticField: "ID", outStatisticFieldName: "lines" },
    {
      statisticType: "sum",
      onStatisticField: "Payment_Amount_split",
      outStatisticFieldName: "total",
    },
  ]);
  const where = `Payment_Date >= TIMESTAMP '${from} 00:00:00' AND Payment_Date < TIMESTAMP '${to} 00:00:00'`;
  return `${BAL.layerUrl}/query?where=${encodeURIComponent(where)}&outStatistics=${encodeURIComponent(stats)}&f=json`;
};

/** Years the portal does not publish as payments. */
export const BAL_MISSING_YEARS: { fiscalYear: number; reason: string }[] = [
  ...[2015, 2016, 2017, 2018, 2019].map((fiscalYear) => ({
    fiscalYear,
    reason:
      "Open Baltimore publishes no checkbook for fiscal years before FY2020; the Open Checkbook began with FY2020 (initial release April 14, 2021).",
  })),
  {
    fiscalYear: 2020,
    reason:
      'The "Open Checkbook FY2020 Dataset" holds general-ledger expense entries of the former financial system (Dynamics GP) filtered to purchases with vendors, dated by the ledger transaction, with cost transfers between accounts (Open Checkbook Data Dictionary): expenses, not payments, so it is not used.',
  },
  {
    fiscalYear: 2021,
    reason:
      'The "Open Checkbook FY2021 Dataset" holds the same general-ledger expense entries as FY2020, for July 2020 to March 2021 only: expenses, not payments, so it is not used.',
  },
  {
    fiscalYear: 2022,
    reason:
      'No payments dated July 2021 to June 2022 are published: the current table ("FY2022 Through Present") starts with payments of August 10, 2022, in FY2023, and the FY2021 dataset ends in March 2021.',
  },
];

/** The City's audited governmental-funds expenditures (thousands), from its ACFR. */
export const BAL_ACFR = {
  id: "baltimore-acfr-fy2025",
  pageUrl: "https://www.baltimorecity.gov/finance/our-work/documents-reports",
  url: "https://s3.amazonaws.com/baltimorecity.gov.if-us-east-1/s3fs-public/2025-12/City%20of%20Baltimore%20Audited%20ACFR%20FY%2725%20Final.pdf",
  file: "acfr/city-of-baltimore-acfr-fy2025.pdf",
  title: "Annual Comprehensive Financial Report, fiscal year ended June 30, 2025",
  table:
    "Statistical Section, 'Changes in Fund Balances - Governmental Funds, Last Ten Fiscal Years' (printed page 163), row 'Total expenditures all governmental funds'",
  years: [2016, 2025] as const,
  totalExpendituresThousands: {
    2016: 2_205_852,
    2017: 2_192_891,
    2018: 2_186_455,
    2019: 2_470_648,
    2020: 2_515_624,
    2021: 2_716_119,
    2022: 2_702_306,
    2023: 2_834_103,
    2024: 3_006_059,
    2025: 3_273_696,
  } as Readonly<Record<number, number>>,
} as const;

/** Census given names, from the shared detector's list. */
const GIVEN: ReadonlySet<string> = new Set(
  (
    JSON.parse(
      readFileSync(join(import.meta.dirname, "..", "lib", "given-names.json"), "utf8"),
    ) as { names: string[] }
  ).names,
);

/**
 * Names are read with single spaces and without the quotes some carry. A legal form written with
 * periods at the end of a name ("Wheelabrator Baltimore, L.P.") is joined ("LP", "LLC", "LLP"),
 * which the shared detector would otherwise read as a person's initials, as Dallas does; not when
 * a lone letter or a given name comes right before it without a comma ("John Smith L.P.").
 */
export function balCleanName(raw: string): string {
  const name = raw
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^"+|"+$/g, "")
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

export const BAL_PRIVACY: PrivacyConfig = {
  // The table has no withheld-name label, no bulk line and no entity type.
  redactedLabels: [],
  bulkLabels: [],
  isIndividualType: () => false,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  // Reviewed with run.ts --review (December 14, 2026): companies and a nonprofit among the top
  // payees whose names carry no legal form or institutional word: a water-main contractor, the
  // gas and electric utility (Baltimore Gas and Electric), a construction joint venture, a
  // demolition contractor, a utility-billing software firm, a medical equipment maker, vehicle
  // leasing, telephone, truck and uniform suppliers, the casino (paid by Housing and Community
  // Development for capital site work) and Catholic Charities.
  knownOrganizations: new Set(
    [
      "Spiniello Companies",
      "BGE",
      "Renda / J. Bros A Joint Venture",
      "K&K Adams",
      "Itineris",
      "Stryker",
      "All Car Leasing",
      "Verizon Business",
      "Maryland Industrial Trucks",
      "Associated Catholic Charities",
      "Galls",
      "HORSESHOE BALTIMORE CASINO",
      "Peterbilt of Baltimore",
    ].map(nameKey),
  ),
  // Public bodies whose names carry no government word the detector reads: the State Department
  // of Assessments and Taxation and the Housing Authority of Baltimore City.
  knownGovernments: new Set(["SDAT", "HABC"].map(nameKey)),
  cleanName: balCleanName,
};
