// Shape of the public pension files in data/pensions/ (zod schemas plus inferred types).
// Source: Census's Annual Survey of Public Pensions (ASPP), state- and locally-administered
// defined-benefit systems. Money is whole US dollars; people and systems are whole counts.
// Missing is never zero: a figure Census doesn't have is `not_reported`, and a level of government
// with no systems at all (Hawaii has no locally administered systems) is `not_applicable`.
import { z } from "zod";
import { ValidationError } from "./validate.ts";

/** The three levels Census tabulates: all systems in the state, those the state runs, and local ones. */
export const PENSION_LEVELS = ["state_and_local", "state", "local"] as const;
export type PensionLevel = (typeof PENSION_LEVELS)[number];

/** Dollar measures, each one of Census's published lines (see pipeline/pensions/items.ts). */
export const PENSION_DOLLAR_MEASURES = [
  "assets", // total cash and investments
  "employeeContributions",
  "governmentContributions",
  "benefitsPaid",
] as const;
export type PensionDollarMeasure = (typeof PENSION_DOLLAR_MEASURES)[number];

/** Head counts. Beneficiaries are people receiving regular payments: retirees, disabled members, survivors. */
export const PENSION_COUNT_MEASURES = ["activeMembers", "beneficiaries"] as const;
export type PensionCountMeasure = (typeof PENSION_COUNT_MEASURES)[number];

/** Census's government type codes in the unit files, in words. */
export const GOVERNMENT_TYPES = [
  "state",
  "county",
  "municipal",
  "township",
  "special_district",
  "school_district",
] as const;
export type GovernmentType = (typeof GOVERNMENT_TYPES)[number];

const surveyYear = z.number().int().min(2012).max(2100);
const share = z.number().min(0).max(1).nullable();

export const pensionAmount = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("value"), amount: z.number().int() }),
  z.strictObject({ kind: z.literal("not_reported") }),
  z.strictObject({ kind: z.literal("not_applicable") }),
]);
export type PensionAmount = z.infer<typeof pensionAmount>;

export const pensionCount = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("value"), count: z.number().int().nonnegative() }),
  z.strictObject({ kind: z.literal("not_reported") }),
  z.strictObject({ kind: z.literal("not_applicable") }),
]);
export type PensionCount = z.infer<typeof pensionCount>;

const keyed = <const K extends readonly [string, ...string[]], V extends z.ZodType>(
  keys: K,
  value: V,
) => z.strictObject(Object.fromEntries(keys.map((k) => [k, value])) as Record<K[number], V>);

const MEASURES = [...PENSION_DOLLAR_MEASURES, ...PENSION_COUNT_MEASURES] as const;

/** One level of government in one state and year, as Census published it. */
const levelFigures = z.strictObject({
  ...keyed(PENSION_DOLLAR_MEASURES, pensionAmount).shape,
  ...keyed(PENSION_COUNT_MEASURES, pensionCount).shape,
  systems: pensionCount,
  /** Census's coefficient of variation, in percent, for each figure; null when Census gives none.
   *  Zero in Census of Governments years (2012, 2017, 2022) and for state-run systems. */
  cvPercent: keyed(MEASURES, z.number().nonnegative().nullable()),
});

const stateYear = z.strictObject({
  surveyYear,
  /** The fiscal years the survey year covers, in words. */
  period: z.string().min(1),
  /** Census of Governments years count every system; other years are a sample. */
  censusOfGovernments: z.boolean(),
  sourceId: z.string().min(1),
  levels: keyed(PENSION_LEVELS, levelFigures),
  /** Who runs the systems: the state's share of systems and of assets (0 to 1, 4 decimals). */
  administration: z.strictObject({ stateShareOfSystems: share, stateShareOfAssets: share }),
  notes: z.array(z.string()),
});

/** GASB 67 accounting figures the plan reported to Census (unit-file items RP01 and RP15). */
const gasb = z.strictObject({
  fiduciaryNetPosition: pensionAmount,
  totalPensionLiability: pensionAmount,
  /** Fiduciary net position / total pension liability, 4 decimals; null unless both are values.
   *  Negative when a plan reports a negative net position. */
  fundedRatio: z.number().nullable(),
});

const systemYear = z.strictObject({
  surveyYear,
  /** Census's sampling weight: 1 when Census counts the system with certainty. */
  weight: z.number().positive(),
  ...keyed(PENSION_DOLLAR_MEASURES, pensionAmount).shape,
  ...keyed(PENSION_COUNT_MEASURES, pensionCount).shape,
  gasb,
  /** Fields Census estimated (imputed) rather than took from the system's report. */
  estimated: z.array(z.enum([...MEASURES, "fiduciaryNetPosition", "totalPensionLiability"])),
  notes: z.array(z.string()),
});

export const pensionSystem = z.strictObject({
  /** Census's six-digit pension system id (PID6), stable across the 2017-2025 unit files. */
  censusId: z.string().regex(/^\d{6}$/),
  name: z.string().min(1),
  state: z.string().regex(/^[A-Z]{2}$/),
  governmentType: z.enum(GOVERNMENT_TYPES),
  administeredBy: z.enum(["state", "local"]),
  /** City files: how the system was tied to the city government. */
  attribution: z.enum(["census_parent_id", "name"]).optional(),
  years: z.array(systemYear).min(1),
});
export type PensionSystem = z.infer<typeof pensionSystem>;

/** Funded status summed over systems that reported both GASB figures. */
const fundedYear = z.strictObject({
  surveyYear,
  systemsReporting: z.number().int().nonnegative(),
  systemsTotal: z.number().int().nonnegative(),
  /** Share of the group's cash and investments held by the reporting systems (0 to 1). */
  assetsCovered: share,
  fiduciaryNetPosition: pensionAmount,
  totalPensionLiability: pensionAmount,
  /** Total pension liability minus fiduciary net position (GASB's "net pension liability"). */
  unfundedLiability: pensionAmount,
  fundedRatio: z.number().nonnegative().nullable(),
  /** Systems left out of the sums, with the reason. */
  excluded: z.array(z.strictObject({ censusId: z.string(), reason: z.string().min(1) })),
});

const place = z.strictObject({
  id: z.string().regex(/^\d{2}$|^\d{7}$/),
  kind: z.enum(["state", "city"]),
  name: z.string().min(1),
  slug: z.string().min(1),
  stateId: z
    .string()
    .regex(/^\d{2}$/)
    .nullable(),
});

export const statePensionFile = z.strictObject({
  schemaVersion: z.literal(1),
  place: place.refine((p) => p.kind === "state" && p.stateId === null),
  years: z.array(stateYear).min(1),
  /** State-administered systems, one entry per system, from the unit files. */
  systems: z.array(pensionSystem),
  /** Funded status of the state-administered systems. */
  funded: z.array(fundedYear),
  sourceIds: z.array(z.string().min(1)).min(1),
  notes: z.array(z.string()),
});
export type StatePensionFile = z.infer<typeof statePensionFile>;

const cityYear = z.strictObject({
  surveyYear,
  /** Systems expected in this year's unit file, and those Census has. */
  systemsExpected: z.number().int().nonnegative(),
  systemsInFile: z.number().int().nonnegative(),
  ...keyed(PENSION_DOLLAR_MEASURES, pensionAmount).shape,
  ...keyed(PENSION_COUNT_MEASURES, pensionCount).shape,
  funded: fundedYear,
  notes: z.array(z.string()),
});

export const cityPensionFile = z.strictObject({
  schemaVersion: z.literal(1),
  place: place.refine((p) => p.kind === "city" && p.stateId !== null),
  /** The city government as Census's 2016 directory names it, and its nine-digit parent code. */
  censusGovernment: z.strictObject({
    name: z.string().min(1),
    parentId: z.string().regex(/^\d{9}$/),
  }),
  systems: z.array(pensionSystem),
  years: z.array(cityYear),
  sourceIds: z.array(z.string().min(1)).min(1),
  notes: z.array(z.string()),
});
export type CityPensionFile = z.infer<typeof cityPensionFile>;

/** Census's first-release summary tables, thousands of dollars (and whole counts), for reconciliation. */
export const publishedSummary = z.record(
  z.string().regex(/^\d{4}$/),
  z.record(
    z.string().regex(/^\d{2}$/),
    keyed(PENSION_LEVELS, z.record(z.string(), z.number().int())),
  ),
);
export type PublishedSummary = z.infer<typeof publishedSummary>;

function validator<T>(schema: z.ZodType<T>, defaultLabel: string) {
  return (input: unknown, label = defaultLabel): T => {
    const result = schema.safeParse(input);
    if (!result.success) throw new ValidationError(label, result.error);
    return result.data;
  };
}

export const validateStatePensionFile = validator(statePensionFile, "state pension file");
export const validateCityPensionFile = validator(cityPensionFile, "city pension file");
export const validatePublishedSummary = validator(publishedSummary, "published pension summary");
