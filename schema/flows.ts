// Shape of the federal money flow files in data/flows/ (zod schemas plus inferred types).
// Amounts are whole US dollars of federal obligations; per-person values are dollars with cents.
import { z } from "zod";
import { ValidationError } from "./validate.ts";

/**
 * Award types counted for a place: their place of performance is where the work or program is.
 * Direct payments are not among them: USAspending records Medicare Parts A, B and D where the
 * claims contractor or plan is, not where beneficiaries live (North Dakota would show $123,000
 * per resident), so they appear only in the national total.
 */
export const FLOW_TYPES = ["grants", "loans", "contracts", "other_financial_assistance"] as const;
export type FlowType = (typeof FLOW_TYPES)[number];

/** Award types kept only in the national total, never attributed to a place. */
export const NATIONAL_ONLY_TYPES = ["direct_payments"] as const;
export type NationalOnlyType = (typeof NATIONAL_ONLY_TYPES)[number];
export const ALL_AWARD_TYPES = [...FLOW_TYPES, ...NATIONAL_ONLY_TYPES] as const;
export type AwardType = (typeof ALL_AWARD_TYPES)[number];

export const RECIPIENT_GROUPS = [
  "state_government",
  "local_government",
  "tribal_government",
  "territory_government",
  "regional_organization",
  "authorities_and_commissions",
  "all_other_recipients",
] as const;
export type RecipientGroup = (typeof RECIPIENT_GROUPS)[number];

const dollars = z.number().int();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const perPerson = z.number().nullable(); // null: no same-year population estimate yet

const keyedBy = <const K extends readonly [string, ...string[]], V extends z.ZodType>(
  keys: K,
  value: V,
) => z.strictObject(Object.fromEntries(keys.map((k) => [k, value])) as Record<K[number], V>);

const row = z.strictObject({ code: z.string().min(1), name: z.string().min(1), amount: dollars });
/** Top rows plus "other": every row sums to `total`. `other` is what is left after the rows. */
const ranked = z.strictObject({ rows: z.array(row), other: dollars, total: dollars });

const recipients = z.strictObject({
  rows: keyedBy(RECIPIENT_GROUPS, dollars),
  total: dollars,
  /** Share of grant dollars awarded to state governments; null when the total is not positive. */
  stateGovernmentShare: z.number().min(0).max(1).nullable(),
  localGovernmentShare: z.number().min(0).max(1).nullable(),
  /** Public universities are classed as higher education, not government, so they are outside the rows above. */
  memoPublicHigherEducation: dollars,
});

/** Who received a city's federal money (all award types), so a city is never credited with
 *  money that went to state agencies, school districts or universities located in it. */
export const RECIPIENT_SPLIT = [
  "city_government", // the city government and its departments
  "other_local_public", // school districts, counties, housing and transit authorities, tribes
  "state_government", // state agencies located in the city
  "everyone_else", // universities, nonprofits, businesses, individuals
] as const;
export type RecipientSplit = (typeof RECIPIENT_SPLIT)[number];

const byRecipient = z.strictObject({
  rows: keyedBy(RECIPIENT_SPLIT, dollars),
  /** Equals byType.total. */
  total: dollars,
  /** The city government's own UEIs (from its single audit); departments are the recipients
   *  whose SAM parent is one of these. */
  cityGovernmentUeis: z.array(z.string().regex(/^[A-Z0-9]{12}$/)).min(1),
  /** The government's legal names (from the audit) matched against recipient names. */
  cityGovernmentNames: z.array(z.string().min(1)).min(1),
  /** Every recipient counted in city_government, whole dollars each (the row is apportioned). */
  cityGovernmentRecipients: z.array(
    z.strictObject({
      name: z.string().min(1),
      uei: z.string().nullable(),
      amount: dollars,
      matchedBy: z.enum(["uei", "name"]),
    }),
  ),
  /** The city is its state's capital: state agencies based there run statewide programs. */
  stateCapital: z.boolean(),
  /** state_government / total, to 4 places; negative where state agencies' obligations net to
   *  less than zero (deobligations); null when the total is not positive. */
  stateGovernmentShare: z.number().max(1).nullable(),
});

export const flowsPlaceFile = z
  .strictObject({
    schemaVersion: z.literal(1),
    placeId: z.string().min(1),
    placeKind: z.enum(["state", "city"]),
    name: z.string().min(1),
    fiscalYear: z.number().int(),
    period: z.strictObject({ start: isoDate, end: isoDate }),
    population: z
      .strictObject({ year: z.number().int(), value: z.number().int().positive() })
      .nullable(),
    byType: z.strictObject({ ...keyedBy(FLOW_TYPES, dollars).shape, total: dollars }),
    perPerson: z.strictObject({ ...keyedBy(FLOW_TYPES, perPerson).shape, total: perPerson }),
    grants: z.strictObject({
      total: dollars,
      byAgency: ranked,
      byProgram: ranked,
      byRecipientType: recipients,
    }),
    sourceIds: z.array(z.string().min(1)).min(1),
    notes: z.array(z.string()),
    /** City files only. */
    byRecipient: byRecipient.optional(),
    /** City files only: the amount to lead with, equal to byRecipient.rows.city_government. */
    headline: dollars.optional(),
  })
  .refine(
    (f) =>
      f.placeKind === "city"
        ? f.byRecipient !== undefined &&
          f.headline === f.byRecipient.rows.city_government &&
          f.byRecipient.total === f.byType.total
        : f.byRecipient === undefined && f.headline === undefined,
    { message: "city files need byRecipient and a headline equal to the city government row" },
  );

const nationalRow = z.strictObject({
  id: z.string().min(1), // state FIPS, territory code, "foreign" or "unattributed"
  name: z.string().min(1),
  kind: z.enum(["state", "territory", "foreign", "unattributed"]),
  amount: dollars,
});

export const flowsNationalFile = z.strictObject({
  schemaVersion: z.literal(1),
  fiscalYear: z.number().int(),
  period: z.strictObject({ start: isoDate, end: isoDate }),
  /** USAspending's own totals with no place filter. Rows of every place type add up to them;
   *  direct payments have a total only (see NATIONAL_ONLY_TYPES). */
  nationalTotals: keyedBy(ALL_AWARD_TYPES, dollars),
  byType: keyedBy(FLOW_TYPES, z.array(nationalRow)),
  sourceIds: z.array(z.string().min(1)).min(1),
  yearChoice: z.string().min(1),
  notes: z.array(z.string()),
});

/** A year's amounts by award type, aligned with the trend file's `years`. */
const typeSeries = z.strictObject({
  ...keyedBy(FLOW_TYPES, z.array(dollars)).shape,
  total: z.array(dollars),
});

/**
 * data/flows/trend.json: the same measure as the place files (obligations by place of
 * performance, no direct payments) for every federal fiscal year from the first trend year.
 * Every series is aligned with `years`; a year whose awards agencies are still reporting is
 * marked, never mixed in with the settled years.
 */
export const flowsTrendFile = z
  .strictObject({
    schemaVersion: z.literal(1),
    years: z
      .array(
        z.strictObject({
          fiscalYear: z.number().int(),
          period: z.strictObject({ start: isoDate, end: isoDate }),
          /** complete: closed and past USAspending's reporting lag; reporting: agencies are
           *  still reporting its awards, so its figures are what USAspending held on `asOf`. */
          status: z.enum(["complete", "reporting"]),
          asOf: isoDate,
        }),
      )
      .min(2),
    /** USAspending's own totals with no place filter, direct payments included. */
    national: keyedBy(ALL_AWARD_TYPES, z.array(dollars)),
    places: z.array(
      z.strictObject({
        placeId: z.string().min(1),
        placeKind: z.enum(["state", "city"]),
        name: z.string().min(1),
        /** state: apportioned like the state files; city_all_recipients: every recipient whose
         *  award names the city as its place of performance, not the city government alone. */
        basis: z.enum(["state", "city_all_recipients"]),
        amounts: typeSeries,
      }),
    ),
    sourceIds: z.array(z.string().min(1)).min(1),
    notes: z.array(z.string()),
  })
  .superRefine((f, ctx) => {
    const n = f.years.length;
    f.years.forEach((y, i) => {
      if (i > 0 && y.fiscalYear !== f.years[i - 1]!.fiscalYear + 1)
        ctx.addIssue({ code: "custom", message: `years must run one by one (${y.fiscalYear})` });
      if (y.status === "reporting" && i !== n - 1)
        ctx.addIssue({ code: "custom", message: "only the last year can still be reporting" });
    });
    for (const type of ALL_AWARD_TYPES)
      if (f.national[type].length !== n)
        ctx.addIssue({ code: "custom", message: `national ${type} needs ${n} years` });
    for (const p of f.places) {
      for (const key of [...FLOW_TYPES, "total"] as const)
        if (p.amounts[key].length !== n)
          ctx.addIssue({ code: "custom", message: `${p.name} ${key} needs ${n} years` });
      p.amounts.total.forEach((total, i) => {
        const sum = FLOW_TYPES.reduce((t, type) => t + (p.amounts[type][i] ?? 0), 0);
        if (sum !== total)
          ctx.addIssue({ code: "custom", message: `${p.name}: types don't add up in year ${i}` });
      });
    }
  });

export type FlowsTrendFile = z.infer<typeof flowsTrendFile>;
export type FlowsPlaceFile = z.infer<typeof flowsPlaceFile>;
export type FlowsNationalFile = z.infer<typeof flowsNationalFile>;
export type FlowsRankedBreakdown = z.infer<typeof ranked>;

function validator<T>(schema: z.ZodType<T>, defaultLabel: string) {
  return (input: unknown, label = defaultLabel): T => {
    const result = schema.safeParse(input);
    if (!result.success) throw new ValidationError(label, result.error);
    return result.data;
  };
}

export const validateFlowsPlaceFile = validator(flowsPlaceFile, "flows place file");
export const validateFlowsNationalFile = validator(flowsNationalFile, "flows national file");
export const validateFlowsTrendFile = validator(flowsTrendFile, "flows trend file");
