// Municipality of Anchorage, Alaska: the "Anchorage Open Checkbook" (ArcGIS Experience
// 42e4cb81516840549d521b0665385bb1), whose expenditure data is the hosted table
// MOA_OpenCheckbook_Hosted/FeatureServer/0, "OC_UnauditedExpenditure_NonPayroll", on
// services2.arcgis.com (ArcGIS item 400a5c30b05f43b2a7050f3e6fd8cf26, owner MOA_HostedServices).
// Fields: SourceFile, Fund, Location, Duplicate, Business_Area, Fiscal_Year, G_L_Account,
// Month_Fiscal_Period, Vendor_Name, PubDate, Amount. Neither item states a license or terms.
//
// Robots (December 14, 2026, with our User-Agent): services2.arcgis.com answers /robots.txt with
// HTTP 403 "Invalid URL", the ArcGIS service's own answer for any path that is not a service (no
// CloudFront, Akamai or Cloudflare page; the table answers 200), so the host has no robots file
// (RFC 9309: a 4xx means no rules). www.arcgis.com (item metadata) has one "*" group with no rules.
// www.muni.org and data.muni.org (the Municipality's own site, where its budget books and Annual
// Comprehensive Financial Report are) have groups naming ClaudeBot, anthropic-ai and Claude-Web with
// "Disallow: /", so nothing there was read. The Federal Audit Clearinghouse (app.fac.gov) disallows
// every path to all agents, and emma.msrb.org answers /robots.txt with a 403: no ACFR copy could be
// read (ANC_ACFR_NOTE). The pipeline waits 1.5 seconds between requests.
//
// WHAT A ROW IS. Not a check: each row is the month's total of unaudited general-ledger
// expenditure for one vendor in one fund, business area (department) and G/L account (FY2018-FY2025;
// a few combinations are split by the vendor's location). Rows without a vendor are internal
// postings: the contribution to the Anchorage School District, debt service, transfers between
// funds, retirement benefits, claims, and accounting entries (GASB 68, 75, 87 and 96 entries,
// depreciation, amortization). Amounts can be negative (reversals and corrections).
//
// THE TABLE CHANGES SCOPE TWICE (checked by statistics queries, December 14, 2026; run.ts checks
// it again from the cache):
// - FY2018-FY2022 come from full-year files ("OD0606 Unaudited Expenditure Non-Payroll.<year>.xlsx")
//   that also hold capital project funds' payments to contractors ($137 million named to vendors in
//   FY2022), balance-sheet postings (goods received, loan and lease payables, tax refunds: $122
//   million in FY2022) and large accounting entries (an OPEB accrual of $206 million in FY2018, a
//   lease entry of $73 million in FY2022). From FY2023 the files are year-to-date exports
//   ("... Non-Payroll YTD.<year>.xlsx") in which the capital project funds and the balance-sheet
//   accounts are all but empty; the FY2023 full-year file, kept in the table as Duplicate = 'Yes',
//   holds exactly the same rows. So vendor-named spending falls from $553 million (FY2022) to $237
//   million (FY2023) while Census shows no fall. FY2023-FY2025 share one scope; FY2018-FY2022 are
//   held back (ANC_HELD_YEARS_NOTE).
// - FY2026 (the calendar year 2026, still in progress) is published through December 9, 2026 in a
//   new layout: one row per posting instead of monthly sums (62,069 rows against 31,834 in FY2025),
//   fund, business area and account as bare codes without names, no locations, and 5,957 rows the
//   Municipality marks Duplicate = 'Yes'. It is left out as an incomplete year.
// Only Duplicate = 'No' rows are read.
//
// Field meanings are in run.ts (checked against the values).
import type { PrivacyConfig } from "../lib/privacy.ts";
import { nameKey } from "../lib/normalize.ts";
import { classifyName } from "../lib/person.ts";

export const ANC = {
  /** Code for file names (data/sources/checkbooks-anchorage.json and the raw manifest). */
  code: "anchorage",
  placeId: "0203000",
  state: "AK",
  name: "Anchorage",
  /** The Municipality's fiscal year is the calendar year. */
  fiscalYearStartMonth: 1,
  experienceItem: "42e4cb81516840549d521b0665385bb1",
  serviceItem: "400a5c30b05f43b2a7050f3e6fd8cf26",
  layerUrl:
    "https://services2.arcgis.com/Ce3DhLRthdwbHlfF/arcgis/rest/services/MOA_OpenCheckbook_Hosted/FeatureServer/0",
  /** Raw files: data/raw/checkbooks/<placeId>/ (not committed). */
  rawDir: "data/raw/checkbooks/0203000",
  /** The years built: one scope (the year-to-date exports). */
  firstYear: 2023,
  lastYear: 2025,
  /** Every year the table holds, for the scope checks. */
  tableFirstYear: 2018,
  tableLastYear: 2026,
  topPayees: 100,
  /** The table answers at most this many rows (groups) a query. */
  maxRecordCount: 2000,
  /** Milliseconds between requests to ArcGIS (no host sets a crawl delay). */
  minIntervalMs: 1500,
  terms:
    "No license stated: the ArcGIS items' license and access fields are empty, and the Open Checkbook shows no terms (checked December 14, 2026). Public record of the Municipality of Anchorage, published as unaudited figures.",
} as const;

/** The years the table publishes that are held back, with the reason shown to readers. */
export const ANC_HELD_YEARS = [2018, 2019, 2020, 2021, 2022] as const;

export const ANC_HELD_YEARS_NOTE =
  "Calendar years 2018 to 2022 are published in the Open Checkbook but held back: they come from full-year files that also hold capital project funds' payments to contractors, balance-sheet postings (goods received, loan and lease payables, tax refunds) and large accounting entries (an OPEB accrual of $206 million in 2018, a $73 million lease entry in 2022), which the year-to-date files used from 2023 on leave out. Shown side by side, the two would make spending look as if it fell by a third in 2023, when Census shows no fall. They will be added if the Municipality explains the change or publishes the older years in the newer scope.";

export const ANC_PARTIAL_YEAR_NOTE =
  "Calendar year 2026 is in progress (published through December 9, 2026) and in a new layout: one row per posting with bare codes for fund, department and account, and rows the Municipality marks as duplicates; it is left out.";

/** Why no ACFR comparison is made. */
export const ANC_ACFR_NOTE =
  "No ACFR comparison: the Municipality publishes its Annual Comprehensive Financial Report on www.muni.org, whose robots.txt disallows Claude's agents (ClaudeBot, anthropic-ai, Claude-Web) on every path; the Federal Audit Clearinghouse's app.fac.gov disallows every path to all agents, and emma.msrb.org answers robots.txt with a 403 (checked December 14, 2026). The ArcGIS items hold no ACFR.";

/** The item's page on ArcGIS Online, for people (not fetched). */
export const experiencePage = `https://experience.arcgis.com/experience/${ANC.experienceItem}/`;

/** The hosted service's item metadata (title, license, credits), from ArcGIS Online. */
export const itemMetadataUrl = `https://www.arcgis.com/sharing/rest/content/items/${ANC.serviceItem}?f=json`;

/** The table's own description of its fields. */
export const layerInfoUrl = `${ANC.layerUrl}?f=json`;

/** The payee label for rows with no vendor (internal postings); shown as not itemized. */
export const NO_VENDOR_LABEL =
  "No vendor recorded (contributions, debt service, transfers, benefits, claims and accounting entries)";

/**
 * Names the table puts in place of a payee's name: none found among FY2023-FY2025 vendor names (no
 * "CONFIDENTIAL", "REDACTED" or similar label; checked December 14, 2026). Rows without a vendor are
 * internal postings, not withheld names, and are shown under NO_VENDOR_LABEL.
 */
export const ANC_REDACTED_LABELS: readonly string[] = [];

/** Spacing differs between spellings of the same vendor; a missing vendor gets NO_VENDOR_LABEL. */
export function ancCleanName(raw: string | null | undefined): string {
  const clean = (raw ?? "").replace(/\s+/g, " ").trim();
  return clean === "" ? NO_VENDOR_LABEL : clean;
}

/**
 * Generic labels the table uses in place of a payee: refunds paid through the accounts payable
 * system under one vendor record. Shown as not itemized, under the label.
 */
export const ANC_BULK_LABELS: readonly string[] = [NO_VENDOR_LABEL, "Refunds"];

/** The type given to a payee whose name holds a person's name beside a business's (local rule). */
export const PERSON_IN_NAME_TYPE = "Name holds a person's name (Anchorage rule)";

/**
 * Some vendor names join a business and a person: "<firm> LLC <first> <last>", "<first> <last> DBA
 * <trade name>". The shared detector reads a legal form anywhere in the name as an organization, so
 * each part between legal forms and "DBA" is read on its own, and a part that reads as a person's
 * name (two words or more) makes the payee a person. It errs toward privacy: a trade name that
 * reads as a person's ("INA Display") is withheld too.
 */
export function ancPersonInName(raw: string): boolean {
  const parts = ancCleanName(raw)
    .split(
      /\s+(?:LLC|L\.L\.C\.|INC\.?|INCORPORATED|CORP\.?|PC|P\.C\.|LLP|LP|LTD|D\/?B\/?A|DBF)(?=\s|$)/i,
    )
    .map((p) => p.replace(/[,\s]+$/, "").trim())
    .filter((p) => p !== "");
  if (parts.length < 2) return false;
  // A single word ("Gale" in "Cengage Learning Inc dba Gale") is a trade name, not a person's name.
  return parts.some((p) => p.split(/\s+/).length >= 2 && classifyName(p).kind === "person");
}

/** The payee type of a vendor name, from the name as published (the table records none). */
export const ancPayeeType = (raw: string): string | null =>
  ancPersonInName(raw) ? PERSON_IN_NAME_TYPE : null;

export const ANC_PRIVACY: PrivacyConfig = {
  redactedLabels: ANC_REDACTED_LABELS,
  bulkLabels: ANC_BULK_LABELS,
  // The table records no payee type; ancPayeeType gives one only to names holding a person's.
  isIndividualType: (t) => t === PERSON_IN_NAME_TYPE,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  // Reviewed with run.ts --review (December 14, 2026): organizations among the top payees whose
  // names carry no legal form or institution word: a health insurer (Premera Blue Cross), the
  // visitors bureau (Visit Anchorage), utilities and telephone companies, fuel and parts suppliers
  // (some under the 18-character merchant names of purchase-card charges), a bus maker, a car wash,
  // and nonprofits (Covenant House Alaska, Boys & Girls Clubs, Standing Together Against Rape,
  // Abused Women's Aid in Crisis, Friends of Fish Creek), plus two companies the shared rules read
  // as governments (Axon, Key Government Finance). Left out as doubtful, so they stay in other:
  // names that hold a person's name ("<first> <last> DBA <trade name>", "<trade name> <first>
  // <last>") and a law office named for a person.
  knownOrganizations: new Set(
    [
      "Premera Blue Cross US Bank 1397",
      "Visit Anchorage",
      "Chugach Electric Association Inc",
      "Enstar Natural Gas Co",
      "Shoreside Petroleum Company Inc",
      "SHORESIDE PETROLEU",
      "MV Public Transportation Inc",
      "Anchorage Museum Association",
      "Covenant House Alaska",
      "Boys & Girls Clubs of Southcentral AK",
      "243A PURCELL TIRE",
      "NOODLUM EQUITIES PMB 29",
      "CHEVRON WEX",
      "Friends of Fish Creek",
      "Standing Together Against Rape",
      "Abused Womens Aid In Crisis",
      "ALASKAN LASER WASH",
      "NEW FLYER",
      "ALASKA COMMUNICATI",
      "ALASKA INDUSTRIAL",
      "GRAINGER",
      "ALASKA CARQUEST 15",
      "FACTORY MOTOR PART",
      "Axon Enterprise Incorparated Department 2018",
      "Axon Enterprise Inc Department 2018",
      "Key Government Finance",
    ].map(nameKey),
  ),
  knownGovernments: new Set<string>(),
  cleanName: ancCleanName,
};

/** Readable names for the Municipality's business areas (departments). */
export const ANC_AGENCY_NAMES: Readonly<Record<string, string>> = {
  CIVIC: "Civic (debt service)",
  "Parks & Recreation": "Parks and Recreation",
  Disposal: "Solid Waste Disposal",
  Refuse: "Refuse Collection",
  Hydroelectric: "Anchorage Hydropower",
  Port: "Port of Alaska",
  "Merrill Field": "Merrill Field Airport",
};

/** Acronyms kept in capitals in department names. */
export const ANC_ACRONYMS: ReadonlySet<string> = new Set<string>();
