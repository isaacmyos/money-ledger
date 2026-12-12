// Shape of the workforce files in data/workforce/: state and local government employees and their
// March payroll from the Census Annual Survey of Public Employment & Payroll (ASPEP), by function.
// The pipeline (pipeline/workforce/) writes only data that validates here; see
// docs/workforce-method.md for what the figures mean.
import { z } from "zod";
import { SPENDING_FUNCTIONS, type SpendingFunction } from "./types.ts";
import { ValidationError } from "./validate.ts";

export const WORKFORCE_SCHEMA_VERSION = 1;

/**
 * ASPEP's functional categories: the leaf lines Census publishes, which add up to its total.
 * Census's subtotals (police, fire, education, elementary and secondary, higher education) are
 * sums of these and are checked, not stored.
 */
export const WORKFORCE_FUNCTIONS = [
  "financial_administration",
  "other_government_administration",
  "judicial_legal",
  "police_officers",
  "police_other",
  "firefighters",
  "fire_other",
  "corrections",
  "highways",
  "air_transportation",
  "sea_inland_ports",
  "public_welfare",
  "health",
  "hospitals",
  "social_insurance_administration",
  "solid_waste",
  "sewerage",
  "parks_recreation",
  "housing_community_development",
  "natural_resources",
  "water_supply",
  "electric_power",
  "gas_supply",
  "transit",
  "k12_instruction",
  "k12_other",
  "higher_education_instruction",
  "higher_education_other",
  "education_other",
  "libraries",
  "state_liquor_stores",
  "all_other",
] as const;
export type WorkforceFunction = (typeof WORKFORCE_FUNCTIONS)[number];

export interface WorkforceFunctionInfo {
  /** Census's label, exactly as in its tables. */
  label: string;
  /** Item code in the Individual Unit Files (and the 2012-2013 estimate files). */
  item: string;
  /** AGG_DESC code in Census's published time-series tables (GS00EMP01, GS00EMP02). */
  aggDesc: string;
  /** The site's spending function this workforce function belongs to (docs/workforce-method.md). */
  spendingFunction: SpendingFunction;
}

export const WORKFORCE_FUNCTION_INFO: Readonly<Record<WorkforceFunction, WorkforceFunctionInfo>> = {
  financial_administration: {
    label: "Financial Administration",
    item: "023",
    aggDesc: "EP0045",
    spendingFunction: "government_administration",
  },
  other_government_administration: {
    label: "Other Government Administration",
    item: "029",
    aggDesc: "EP0085",
    spendingFunction: "government_administration",
  },
  judicial_legal: {
    label: "Judicial and Legal",
    item: "025",
    aggDesc: "EP0125",
    spendingFunction: "government_administration",
  },
  police_officers: {
    label: "Police Protection - Persons with Power of Arrest",
    item: "062",
    aggDesc: "EP0205",
    spendingFunction: "police",
  },
  police_other: {
    label: "Police Protection - Other",
    item: "162",
    aggDesc: "EP0245",
    spendingFunction: "police",
  },
  firefighters: {
    label: "Fire Protection - Firefighters",
    item: "024",
    aggDesc: "EP0325",
    spendingFunction: "fire",
  },
  fire_other: {
    label: "Fire Protection - Other",
    item: "124",
    aggDesc: "EP0365",
    spendingFunction: "fire",
  },
  corrections: {
    label: "Corrections",
    item: "005",
    aggDesc: "EP0405",
    spendingFunction: "corrections",
  },
  highways: { label: "Highways", item: "044", aggDesc: "EP0445", spendingFunction: "highways" },
  air_transportation: {
    label: "Air Transportation",
    item: "001",
    aggDesc: "EP0485",
    spendingFunction: "other",
  },
  sea_inland_ports: {
    label: "Sea and Inland Port Facilities",
    item: "087",
    aggDesc: "EP0525",
    spendingFunction: "other",
  },
  public_welfare: {
    label: "Public Welfare",
    item: "079",
    aggDesc: "EP0565",
    spendingFunction: "public_welfare",
  },
  health: { label: "Health", item: "032", aggDesc: "EP0605", spendingFunction: "health" },
  hospitals: {
    label: "Hospitals",
    item: "040",
    aggDesc: "EP0645",
    spendingFunction: "hospitals",
  },
  social_insurance_administration: {
    label: "Social Insurance Administration",
    item: "022",
    aggDesc: "EP0685",
    spendingFunction: "other",
  },
  solid_waste: {
    label: "Solid Waste Management",
    item: "081",
    aggDesc: "EP0725",
    spendingFunction: "sewerage_solid_waste",
  },
  sewerage: {
    label: "Sewerage",
    item: "080",
    aggDesc: "EP0765",
    spendingFunction: "sewerage_solid_waste",
  },
  parks_recreation: {
    label: "Parks and Recreation",
    item: "061",
    aggDesc: "EP0805",
    spendingFunction: "parks_recreation",
  },
  housing_community_development: {
    label: "Housing and Community Development",
    item: "050",
    aggDesc: "EP0845",
    spendingFunction: "housing_community_development",
  },
  natural_resources: {
    label: "Natural Resources",
    item: "059",
    aggDesc: "EP0885",
    spendingFunction: "natural_resources",
  },
  water_supply: {
    label: "Water Supply",
    item: "091",
    aggDesc: "EP0925",
    spendingFunction: "utilities",
  },
  electric_power: {
    label: "Electric Power",
    item: "092",
    aggDesc: "EP0965",
    spendingFunction: "utilities",
  },
  gas_supply: {
    label: "Gas Supply",
    item: "093",
    aggDesc: "EP1005",
    spendingFunction: "utilities",
  },
  transit: { label: "Transit", item: "094", aggDesc: "EP1045", spendingFunction: "transit" },
  k12_instruction: {
    label: "Education - Elementary and Secondary Instructional",
    item: "012",
    aggDesc: "EP1165",
    spendingFunction: "k12_education",
  },
  k12_other: {
    label: "Education - Elementary and Secondary Other",
    item: "112",
    aggDesc: "EP1205",
    spendingFunction: "k12_education",
  },
  higher_education_instruction: {
    label: "Education - Higher Education Instructional",
    item: "018",
    aggDesc: "EP1285",
    spendingFunction: "higher_education",
  },
  higher_education_other: {
    label: "Education - Higher Education Other",
    item: "016",
    aggDesc: "EP1325",
    spendingFunction: "higher_education",
  },
  education_other: {
    label: "Education - Other",
    item: "021",
    aggDesc: "EP1365",
    spendingFunction: "other",
  },
  libraries: { label: "Libraries", item: "052", aggDesc: "EP1405", spendingFunction: "other" },
  state_liquor_stores: {
    label: "State liquor stores",
    item: "090",
    aggDesc: "EP1445",
    spendingFunction: "other",
  },
  all_other: {
    label: "All other and unallocable",
    item: "089",
    aggDesc: "EP1485",
    spendingFunction: "other",
  },
};

/** Census's total line: item 000 in the unit files, EP0005 in the published tables. */
export const TOTAL_LINE = {
  label: "Total - All Government Employment Functions",
  item: "000",
  aggDesc: "EP0005",
} as const;

/** Census's published subtotals, each the sum of its leaf functions. */
export const WORKFORCE_SUBTOTALS = [
  {
    label: "Police Protection Total",
    aggDesc: "EP0165",
    parts: ["police_officers", "police_other"],
  },
  { label: "Fire Protection Total", aggDesc: "EP0285", parts: ["firefighters", "fire_other"] },
  {
    label: "Education - Elementary and Secondary Total",
    aggDesc: "EP1125",
    parts: ["k12_instruction", "k12_other"],
  },
  {
    label: "Education - Higher Education Total",
    aggDesc: "EP1245",
    parts: ["higher_education_instruction", "higher_education_other"],
  },
  {
    label: "Education Total",
    aggDesc: "EP1085",
    parts: [
      "k12_instruction",
      "k12_other",
      "higher_education_instruction",
      "higher_education_other",
      "education_other",
    ],
  },
] as const satisfies readonly { label: string; aggDesc: string; parts: WorkforceFunction[] }[];

/** Spending functions with no workforce line: no employees are classed there. */
export const NO_WORKFORCE_LINE: readonly SpendingFunction[] = SPENDING_FUNCTIONS.filter(
  (f) => !Object.values(WORKFORCE_FUNCTION_INFO).some((i) => i.spendingFunction === f),
);

export const WORKFORCE_SCOPES = ["state_government", "state_and_local", "city_government"] as const;
export type WorkforceScope = (typeof WORKFORCE_SCOPES)[number];

// Every key is required: a missing key is a missing record, never a zero.
const keyedBy = <const K extends readonly [string, ...string[]], V extends z.ZodType>(
  keys: K,
  value: V,
) => z.strictObject(Object.fromEntries(keys.map((k) => [k, value])) as Record<K[number], V>);

/** A count or whole-dollar amount that may be missing for a reason. Never 0 for "unknown". */
const quantity = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("value"), amount: z.number().int().nonnegative() }),
  z.strictObject({ kind: z.literal("not_reported") }),
  z.strictObject({ kind: z.literal("not_applicable") }),
]);
/** A derived ratio (one decimal place, or whole dollars): never stored as 0 for "unknown". */
const ratio = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("value"), amount: z.number().nonnegative() }),
  z.strictObject({ kind: z.literal("not_reported") }),
  z.strictObject({ kind: z.literal("not_applicable") }),
]);
export type Quantity = z.infer<typeof quantity>;
export type Ratio = z.infer<typeof ratio>;

/** A record's totals. Payroll is March payroll (a 31-day month), not annual pay. */
const totals = z.strictObject({
  fullTimeEmployees: quantity,
  partTimeEmployees: quantity,
  fullTimeEquivalent: quantity,
  fullTimeMarchPayroll: quantity,
  partTimeMarchPayroll: quantity,
  totalEmployees: quantity,
  totalMarchPayroll: quantity,
});
export type WorkforceTotals = z.infer<typeof totals>;

const count = z.number().int().nonnegative();
/**
 * One function line, compact because a record has 32 of them: full-time employees (ft), part-time
 * employees (pt), full-time equivalent (fte; null where Census's file has none, which means not
 * reported, never zero), full-time and part-time March payroll in whole dollars (ftPay, ptPay).
 * A function Census doesn't list for a government has zeros: its total is the sum of the listed
 * lines, so an unlisted function is a recorded zero.
 */
const functionLine = z.strictObject({
  ft: count,
  pt: count,
  fte: count.nullable(),
  ftPay: count,
  ptPay: count,
});
export type FunctionLine = z.infer<typeof functionLine>;

/** The function lines, or why the record has none. */
const byFunction = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("value"), lines: keyedBy(WORKFORCE_FUNCTIONS, functionLine) }),
  z.strictObject({ kind: z.literal("not_reported") }),
  z.strictObject({ kind: z.literal("not_applicable") }),
]);
export type WorkforceByFunction = z.infer<typeof byFunction>;

const receipt = z.strictObject({
  sourceId: z.string().regex(/^[a-z0-9-]+$/),
  /**
   * The source's own codes: an AGG_DESC line, a Census unit ID and item, a population row. For the
   * function lines, the column of data/workforce/functions.json that holds each line's code.
   */
  items: z.array(z.string().min(1)).min(1),
  note: z.string().min(1).optional(),
});

const population = z.strictObject({
  count: z.number().int().positive(),
  /** July 1 of this year: the same calendar year as the March pay period. */
  year: z.number().int(),
  area: z.string().min(1),
});

/** The Census government a city's figures come from (city records only). */
const censusUnit = z.strictObject({
  /** ASPEP's 14-character ID (Census's alphabetical state code, type, county, unit). */
  id: z.string().regex(/^\d{14}$/),
  /** ASPEP's 6-digit "new individual unit ID", in files from 2021 on; null before. */
  newId: z
    .string()
    .regex(/^\d{6}$/)
    .nullable(),
  name: z.string().min(1),
  /** Share of the unit's full-time employees, across its function lines, that Census imputed. */
  imputedFullTimeShare: z.number().min(0).max(1),
});

const derived = z.strictObject({
  /** Full-time plus part-time employees per 10,000 residents (same-year population). */
  employeesPer10kResidents: ratio,
  /** Full-time equivalent employees per 10,000 residents (same-year population). */
  fullTimeEquivalentPer10kResidents: ratio,
  /** Full-time March payroll divided by full-time employees: one month's pay, whole dollars. */
  averageFullTimeMarchPay: ratio,
});

export const workforceRecord = z.strictObject({
  placeId: z.string().regex(/^(\d{2}|\d{7})$/),
  scope: z.enum(WORKFORCE_SCOPES),
  /** The survey year: employees and payroll for the pay period including March 12 of this year. */
  year: z.number().int().min(2012),
  /** "March 2024": the label every figure carries. */
  payPeriod: z.string().regex(/^March \d{4}$/),
  totals,
  byFunction,
  population: population.nullable(),
  derived,
  censusUnit: censusUnit.optional(),
  receipts: z.strictObject({
    totals: receipt,
    byFunction: receipt,
    population: receipt.nullable(),
  }),
  notes: z.array(z.string().min(1)),
});
export type WorkforceRecord = z.infer<typeof workforceRecord>;

export const workforceFile = z.strictObject({
  schemaVersion: z.literal(WORKFORCE_SCHEMA_VERSION),
  place: z.strictObject({
    id: z.string().regex(/^(\d{2}|\d{7})$/),
    kind: z.enum(["state", "city"]),
    name: z.string().min(1),
    stateId: z
      .string()
      .regex(/^\d{2}$/)
      .nullable(),
  }),
  records: z.array(workforceRecord).min(1),
});
export type WorkforceFile = z.infer<typeof workforceFile>;

/** data/workforce/functions.json: the function table, for readers of the data. */
export const workforceFunctionTable = z.strictObject({
  description: z.string().min(1),
  labels: z.record(z.string(), z.string().min(1)),
  functions: z.array(
    z.strictObject({
      id: z.enum(WORKFORCE_FUNCTIONS),
      label: z.string().min(1),
      item: z.string().regex(/^\d{3}$/),
      aggDesc: z.string().regex(/^EP\d{4}$/),
      spendingFunction: z.enum(SPENDING_FUNCTIONS),
    }),
  ),
  noWorkforceLine: z.array(z.enum(SPENDING_FUNCTIONS)),
});
export type WorkforceFunctionTable = z.infer<typeof workforceFunctionTable>;

const publishedFigures = z.strictObject({
  fullTimeEmployees: z.number().int().nonnegative(),
  fullTimeMarchPayroll: z.number().int().nonnegative(),
  partTimeEmployees: z.number().int().nonnegative(),
  partTimeMarchPayroll: z.number().int().nonnegative(),
  fullTimeEquivalent: z.number().int().nonnegative(),
  totalEmployees: z.number().int().nonnegative(),
  totalMarchPayroll: z.number().int().nonnegative(),
});
export type PublishedFigures = z.infer<typeof publishedFigures>;

/**
 * data/workforce/published-totals.json: the totals of Census's own per-year state tables, so the
 * tests can reconcile the records without the raw files (as data/census/published-lines.json does).
 */
export const publishedTotals = z.strictObject({
  description: z.string().min(1),
  tables: z.array(
    z.strictObject({
      year: z.number().int(),
      scope: z.enum(["state_government", "state_and_local"]),
      sourceId: z.string().regex(/^[a-z0-9-]+$/),
      /** State FIPS -> the table's total line. */
      totals: z.record(z.string().regex(/^\d{2}$/), publishedFigures),
    }),
  ),
});
export type PublishedTotals = z.infer<typeof publishedTotals>;

export function validateWorkforceFile(input: unknown, label = "workforce file"): WorkforceFile {
  const result = workforceFile.safeParse(input);
  if (!result.success) throw new ValidationError(label, result.error);
  return result.data;
}
