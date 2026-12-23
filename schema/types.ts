// The data contract shared by the pipeline and the site.
// Every place's data file (data/places/<id>.json) and the national index (data/index.json)
// must validate against these types (runtime checks live in schema/validate.ts).
// Change this file only through a reviewed change: both sides depend on it.

export const SCHEMA_VERSION = 1;

/** A number that may be missing for a reason. Never use 0 to mean "unknown". */
export type Amount =
  | { kind: "value"; amount: number } // whole US dollars (nominal, for the record's fiscal year)
  | { kind: "not_reported" } // the source has no figure for this place and year
  | { kind: "not_applicable" } // this government doesn't provide the service (see Responsibilities)
  | { kind: "outside_basis" }; // the activity may exist but the record's accounting basis excludes it (e.g. utilities outside Census general spending)

/** Census place / state FIPS codes. Federal = "us". State = 2 digits ("27"). City = 7 digits ("2743000"). */
export type PlaceId = string;
export type PlaceKind = "federal" | "state" | "city";

export interface Place {
  id: PlaceId;
  kind: PlaceKind;
  name: string; // "Minnesota", "Minneapolis"
  stateId: PlaceId | null; // parent state for cities; null for states and federal
  slug: string; // URL path: "mn", "mn/minneapolis", "federal"
  population: Record<string, number>; // fiscal year (as string) -> population for that year
  fiscalYear: { startMonth: number; endMonth: number }; // e.g. Minnesota {7, 6}
}

/** Which level of government a record describes. */
export type Scope =
  | "federal"
  | "state_government" // the state government alone
  | "state_and_local" // state plus all local governments in it (Census removes transfers between them)
  | "city_government";

export const SPENDING_FUNCTIONS = [
  "k12_education",
  "higher_education",
  "public_welfare", // includes Medicaid vendor payments and cash assistance
  "health",
  "hospitals",
  "highways",
  "transit",
  "police",
  "fire",
  "corrections",
  "natural_resources",
  "parks_recreation",
  "housing_community_development",
  "sewerage_solid_waste",
  "utilities", // water, electric, gas, transit-utility as Census defines
  "interest_on_debt",
  "government_administration",
  "other",
] as const;
export type SpendingFunction = (typeof SPENDING_FUNCTIONS)[number];

export const REVENUE_SOURCES = [
  "property_tax",
  "sales_tax",
  "individual_income_tax",
  "corporate_income_tax",
  "other_taxes",
  "federal_aid",
  "state_aid", // for local governments
  "local_aid", // for state governments
  "charges_fees",
  "utility_revenue",
  "insurance_trust_revenue", // pensions, unemployment insurance
  "other_revenue",
] as const;
export type RevenueSource = (typeof REVENUE_SOURCES)[number];

/** Treasury's 19 budget functions (Monthly Treasury Statement, Table 9). Federal records only. */
export const FEDERAL_FUNCTIONS = [
  "national_defense",
  "international_affairs",
  "general_science_space_technology",
  "energy",
  "natural_resources_environment",
  "agriculture",
  "commerce_housing_credit",
  "transportation",
  "community_regional_development",
  "education_training_employment_social_services",
  "health",
  "medicare",
  "income_security",
  "social_security",
  "veterans_benefits_services",
  "administration_of_justice",
  "general_government",
  "net_interest",
  "undistributed_offsetting_receipts",
] as const;
export type FederalFunction = (typeof FEDERAL_FUNCTIONS)[number];

/**
 * What "debt" means in a record. Only records with the same kind are ever compared.
 * - held_by_public: federal debt held by the public (excludes debt held by trust funds)
 * - gross_outstanding: Census total debt outstanding, long- and short-term (states, cities)
 * A record without debtKind is gross_outstanding.
 */
export type DebtKind = "held_by_public" | "gross_outstanding";

/** Where a number came from. Stored once per field mapping, not per number. */
export interface SourceRef {
  sourceId: string; // id of a Source in data/sources/<pipeline>.json, e.g. "census-aslgf-2024"
  items: string[]; // the source's own line or item codes summed into this field
  /** Instead of repeating items in every record: id of a mapping table in data/mappings/<id>.json
   *  whose entry for this field path lists the items. Then items may be empty. */
  mapping?: string;
  note?: string;
}

export interface FinanceRecord {
  placeId: PlaceId;
  scope: Scope;
  fiscalYear: number; // the year the fiscal year ends
  basis: "census_general" | "acfr_government_wide" | "treasury_mts"; // accounting basis, always shown
  revenue: { total: Amount; bySource: Record<RevenueSource, Amount> };
  spending: {
    total: Amount;
    byFunction: Record<SpendingFunction, Amount>;
    /** Federal records only: Treasury's own breakdown, which byFunction cannot hold faithfully. */
    byFederalFunction?: Record<FederalFunction, Amount>;
  };
  debtOutstanding: Amount;
  debtKind?: DebtKind;
  receipts: Record<string, SourceRef>; // field path ("spending.byFunction.police") -> source
  notes: string[]; // plain-English caveats shown with the record
  /** City records: how much of the record Census estimated (imputed) for want of a survey response. */
  imputedShare?: ImputedShare;
  /** Figures Census is known to understate, found by checking the government's audited report. */
  understates?: Understatement[];
  /**
   * Fields that are entirely Census's estimate in this record (every item behind them has Census's
   * flag I), so a change to or from this year is the estimate's as much as the government's.
   */
  estimated?: "debtOutstanding"[];
}

/**
 * A figure in a record that Census is known to understate: checked against the government's own
 * audited annual report (docs/data-anomalies.md), Census leaves out a large part of it. A page says
 * so up front, as it does when `ImputedShare.mostlyEstimated`.
 */
export interface Understatement {
  /** Field path, as in `receipts`: "spending.byFunction.housing_community_development", or
   *  "debtOutstanding". */
  field: string;
  /** One plain-English sentence for the first screen: what Census counts, and what the audit shows. */
  note: string;
}

/**
 * How much of a record Census estimated (Census item flag I) because it had no survey response
 * from the government for those items. A page should say so up front when `mostlyEstimated`.
 */
export interface ImputedShare {
  imputedItems: number;
  totalItems: number;
  /** imputedItems / totalItems, 0 to 1, to 4 decimal places. */
  itemShare: number;
  /** Share of the record's general revenue and general spending dollars in estimated items, 0 to 1. */
  dollarShare: number;
  /** Half or more of the items, or of the dollars, are Census's estimate. */
  mostlyEstimated: boolean;
}

export type ServiceStatus = "direct" | "separate_body" | "not_provided" | "unknown";
export const SERVICES = [
  "k12_schools",
  "higher_education",
  "hospitals",
  "police",
  "fire",
  "corrections",
  "transit",
  "water_utility",
  "electric_utility",
  "sewer",
  "housing",
  "public_welfare",
] as const;
export type Service = (typeof SERVICES)[number];

/**
 * The service each spending function pays for, where there is one: the one table the cities
 * pipeline (a function with no spending, for a service the city doesn't run, doesn't apply) and the
 * site's "who runs what" both read. Water and electric utilities share one function ("utilities"),
 * so neither has an entry.
 */
export const FUNCTION_SERVICE: Readonly<Partial<Record<SpendingFunction, Service>>> = {
  k12_education: "k12_schools",
  higher_education: "higher_education",
  hospitals: "hospitals",
  police: "police",
  fire: "fire",
  corrections: "corrections",
  transit: "transit",
  housing_community_development: "housing",
  public_welfare: "public_welfare",
  sewerage_solid_waste: "sewer",
};

/** "Who runs what": comparisons only use services both places run the same way. */
export interface Responsibilities {
  placeId: PlaceId;
  services: Record<Service, ServiceStatus>;
  receipts: Record<Service, SourceRef | null>;
}

/**
 * What says when the publisher last updated a source (docs/source-dates.md):
 * - portal-metadata: the open-data portal's own record (Socrata rowsUpdatedAt, ArcGIS
 *   dataLastEditDate or an item's modified, CKAN last_modified or metadata_modified);
 * - http-last-modified: the publisher's server's Last-Modified header for the file;
 * - document-date: a date printed in the document ("Released January 2025"), with its page;
 * - release: the publisher's stated release date (a Census table's release);
 * - not-stated: none of these was found; `detail` says where we looked.
 */
export type SourceUpdatedBasis =
  "portal-metadata" | "http-last-modified" | "document-date" | "release" | "not-stated";

export type SourceUpdated =
  | {
      /** ISO date, or "YYYY-MM" or "YYYY" when that is all the source gives. Never guessed. */
      date: string;
      basis: Exclude<SourceUpdatedBasis, "not-stated">;
      /** Which field, header or printed line, and where. */
      detail?: string;
      /** When we read the portal's metadata or the header (ISO date), if not at retrieval. */
      checked?: string;
    }
  | { date: null; basis: "not-stated"; detail: string; checked?: string };

export interface Source {
  id: string;
  name: string; // "US Census Bureau, Annual Survey of State and Local Government Finances"
  dataset: string; // table or file name
  url: string; // https, the exact page or file
  coversYear: number;
  retrieved: string; // ISO date
  sha256: string | null; // fingerprint of the raw file
  terms: string; // reuse terms, e.g. "Public domain (US government work)"
  /**
   * The publisher's page for the dataset, document or report, for a reader (a portal's dataset
   * page, the budget office's page listing the book), or null with `pageWhy`. May equal `url`
   * when the address we read is itself that page. Required in every receipts file
   * (validateSources); a pipeline assembling a receipt may leave it to stampReceipts
   * (pipeline/lib/receipts.ts), which fills it before the file is written.
   */
  page?: string | null;
  /** Why there is no page, when `page` is null. */
  pageWhy?: string;
  /** When the publisher last updated it. Required in every receipts file, as `page` is. */
  sourceUpdated?: SourceUpdated;
}

/** A receipt as every file under data/sources/ holds it: with its page and publisher's date. */
export type StampedSource = Source & { page: string | null; sourceUpdated: SourceUpdated };

/** One file per place: data/places/<id>.json */
export interface PlaceFile {
  schemaVersion: typeof SCHEMA_VERSION;
  place: Place;
  records: FinanceRecord[];
  responsibilities: Responsibilities | null;
}

/** Compact national index for the map, search and compare tool: data/index.json */
export interface IndexEntry {
  id: PlaceId;
  kind: PlaceKind;
  name: string;
  slug: string;
  latestYear: number | null;
  spendingPerResident: number | null; // latest year, nominal dollars
}
