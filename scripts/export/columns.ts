// The column definitions every output of the bulk export is generated from: the CSV headers, the
// Parquet and DuckDB types, the DuckDB COMMENTs, the Frictionless datapackage.json and the
// datasheet's table list. A table is the core columns, the same in every fact table, plus its own.

/** DuckDB types the export uses, with the Frictionless type each maps to. */
export const TYPES = {
  VARCHAR: "string",
  BIGINT: "integer",
  INTEGER: "integer",
  DOUBLE: "number",
  BOOLEAN: "boolean",
  DATE: "date",
} as const;
export type ColumnType = keyof typeof TYPES;

export interface Column {
  name: string;
  type: ColumnType;
  description: string;
  /** Allowed values, when the column is an enumeration (datapackage constraints.enum). */
  values?: readonly string[];
  /** Never null (datapackage constraints.required). */
  required?: true;
}

/** A cell as the extractors produce it; null is an empty field in CSV and NULL elsewhere. */
export type Cell = string | number | boolean | null;
export type Row = Record<string, Cell>;

export const PLACE_KINDS = [
  "federal",
  "state",
  "city",
  "local_unit",
  "national",
  "territory",
  "other",
] as const;

/**
 * What a row's figure is, in time:
 * - final: a closed period, as the publisher reports it;
 * - so_far: a period still running, counted to `as_of` (a checkbook year in progress, a budget
 *   year's spending to date, Treasury's year to date);
 * - in_progress: a closed period whose publisher is still adding to it (USAspending's latest year,
 *   a Census sample year, subawards not yet settled);
 * - planned: a budget, capital plan or appropriation: what a government intends, not what it spent;
 * - forecast: a publisher's estimate for a year not yet closed (tax expenditure projections).
 */
export const STATUSES = ["final", "so_far", "in_progress", "planned", "forecast"] as const;
export type Status = (typeof STATUSES)[number];

/** Why a row has no value. Never zero: a missing figure is null with one of these. */
export const MISSING = [
  "not_reported",
  "not_applicable",
  "outside_basis",
  "not_stated",
  "small",
  "included_elsewhere",
  "suppressed",
] as const;
export type Missing = (typeof MISSING)[number];

export const UNITS = [
  "usd",
  "count",
  "fte",
  "ratio",
  "percent",
  "index",
  "days",
  "years",
  "flag",
  "text",
] as const;
export type Unit = (typeof UNITS)[number];

/** License classes, from most open to most restricted (license.ts). */
export const LICENSE_CLASSES = [
  "public_domain",
  "public_record",
  "attribution",
  "terms_of_use",
  "share_alike",
  "noncommercial",
  "noncommercial_no_derivatives",
] as const;
export type LicenseClass = (typeof LICENSE_CLASSES)[number];

/** The classes the commercial-safe bundle leaves out. */
export const NON_COMMERCIAL: readonly LicenseClass[] = [
  "noncommercial",
  "noncommercial_no_derivatives",
];

/**
 * The classes neither bundle holds: a NoDerivatives license (Oklahoma's budget books) doesn't
 * allow sharing its figures rearranged into tables, so those rows are left out of both, and the
 * datasheet says where to get them from the publisher.
 */
export const WITHHELD: readonly LicenseClass[] = ["noncommercial_no_derivatives"];

/** Columns every fact table has, in this order, before its own. */
export const CORE: readonly Column[] = [
  {
    name: "dataset",
    type: "VARCHAR",
    required: true,
    description: "The table this row belongs to (the site's dataset).",
  },
  {
    name: "place_id",
    type: "VARCHAR",
    required: true,
    description:
      'Whose figure it is: "us" for the federal government or the nation, a state\'s two-digit FIPS code ("27"), a city\'s seven-digit Census place code ("2743000"), or a local government\'s Census unit ID (12 or 14 digits).',
  },
  { name: "place_name", type: "VARCHAR", required: true, description: "The place's name." },
  {
    name: "place_kind",
    type: "VARCHAR",
    required: true,
    values: PLACE_KINDS,
    description:
      "federal (the US government), state, city, local_unit (a county, town, special or school district), national (the whole country across governments), territory, other (foreign, unattributed).",
  },
  {
    name: "state_id",
    type: "VARCHAR",
    description: "The two-digit FIPS code of the state a city or local unit is in; null otherwise.",
  },
  {
    name: "scope",
    type: "VARCHAR",
    description:
      "Which government or part of it the figure covers, as the source defines it: state_government, state_and_local, city_government, federal; for budgets all_funds or general_fund; for other datasets the source's own coverage. Never add rows of different scopes.",
  },
  {
    name: "measure",
    type: "VARCHAR",
    required: true,
    description:
      'What is measured, as a dotted key ("spending.total", "spending.byFunction.police", "payees.amount"). The same key means the same thing within a table only.',
  },
  {
    name: "measure_label",
    type: "VARCHAR",
    description: "The measure in the site's plain words, where it has one.",
  },
  {
    name: "fiscal_year",
    type: "INTEGER",
    description:
      "The year the figure belongs to: a fiscal year is named for the calendar year it ends in. Calendar years and survey years are given here too; year_label says which.",
  },
  {
    name: "year_label",
    type: "VARCHAR",
    description:
      'The year as the source or the site names it ("State fiscal year 2024 (July 2023 to June 2024)").',
  },
  {
    name: "period_start",
    type: "DATE",
    description: "First day of the period, where known.",
  },
  { name: "period_end", type: "DATE", description: "Last day of the period, where known." },
  {
    name: "as_of",
    type: "DATE",
    description:
      "For a figure counted to a date (status so_far or in_progress, a roster, a list read on a day): that date.",
  },
  {
    name: "value",
    type: "DOUBLE",
    description: "The figure, in `unit`. Null when the source has none: then `missing` says why.",
  },
  {
    name: "unit",
    type: "VARCHAR",
    required: true,
    values: UNITS,
    description: "The unit of `value`.",
  },
  {
    name: "amount_usd",
    type: "BIGINT",
    description:
      "The figure in whole nominal US dollars of its own year, when `unit` is usd (values in thousands are multiplied out); null otherwise. Not adjusted for inflation.",
  },
  {
    name: "missing",
    type: "VARCHAR",
    values: MISSING,
    description:
      "Why `value` is null: not_reported (the source has no figure), not_applicable (the government doesn't do this), outside_basis (the accounting basis leaves it out), not_stated, small (below the publisher's stated floor), included_elsewhere (counted in another line), suppressed (a group under 3 people). Missing is never zero.",
  },
  {
    name: "status",
    type: "VARCHAR",
    required: true,
    values: STATUSES,
    description:
      "final, so_far (a period still running, counted to as_of), in_progress (a closed period the publisher is still adding to), planned (a budget or plan, not spending), forecast (an estimate for a year not closed).",
  },
  {
    name: "precision",
    type: "DOUBLE",
    description:
      "The rounding step of the figure in its unit (1000 for Census local unit files, which are in thousands of dollars; a budget book's printed unit); null when exact.",
  },
  {
    name: "source_id",
    type: "VARCHAR",
    required: true,
    description: "The receipt this figure comes from: a row of the sources table.",
  },
  {
    name: "source_ids",
    type: "VARCHAR",
    required: true,
    description:
      "The receipts behind the record the row belongs to, separated by semicolons: all of a file's receipts when it has a few and its figures are read across them, otherwise the row's own (or its record's). source_id is the one that holds this figure.",
  },
  {
    name: "license",
    type: "VARCHAR",
    required: true,
    description:
      "The license or terms the row carries from its source (and, for a file derived from a licensed source, that source's license), as DATA-LICENSE.md and the receipts state.",
  },
  {
    name: "license_class",
    type: "VARCHAR",
    required: true,
    values: LICENSE_CLASSES,
    description:
      'The license in one word: public_domain, public_record (no license stated), attribution, terms_of_use (terms that bind by use; no license), share_alike, noncommercial, noncommercial_no_derivatives. Rows under noncommercial_no_derivatives are in neither bundle (the datasheet\'s "Not in the bundle"); the commercial-safe bundle also leaves out noncommercial rows.',
  },
  {
    name: "data_file",
    type: "VARCHAR",
    required: true,
    description: "The committed file in the project's data/ folder the row was read from.",
  },
];

export interface TableDef {
  /** The table's name, and its file names: census.parquet, census.csv.gz. */
  name: string;
  title: string;
  /** What one row is, and what the table covers. */
  description: string;
  /** The method doc for the dataset, a path in the repository. */
  method: string;
  /** Columns after the core ones. */
  extra: readonly Column[];
  /** A reference table (sources, places) has its own columns only, no core columns. */
  reference?: true;
}

/** Every column of a table, in file order. */
export function columnsOf(def: TableDef): readonly Column[] {
  return def.reference ? def.extra : [...CORE, ...def.extra];
}

/** Shorthands for extra columns. */
export const text = (name: string, description: string): Column => ({
  name,
  type: "VARCHAR",
  description,
});
export const int = (name: string, description: string): Column => ({
  name,
  type: "BIGINT",
  description,
});
export const num = (name: string, description: string): Column => ({
  name,
  type: "DOUBLE",
  description,
});
export const bool = (name: string, description: string): Column => ({
  name,
  type: "BOOLEAN",
  description,
});
