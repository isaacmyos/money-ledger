// Shape of the federal money flow files in data/flows/ (zod schemas plus inferred types).
// Amounts are whole US dollars of federal obligations; per-person values are dollars with cents.
import { z } from "zod";
import { ValidationError } from "./validate.ts";

export const FLOW_TYPES = [
  "grants",
  "direct_payments",
  "loans",
  "contracts",
  "other_financial_assistance",
] as const;
export type FlowType = (typeof FLOW_TYPES)[number];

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

export const flowsPlaceFile = z.strictObject({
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
});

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
  /** Every row of every type adds up to `nationalTotals`, which USAspending reports with no place filter. */
  nationalTotals: keyedBy(FLOW_TYPES, dollars),
  byType: keyedBy(FLOW_TYPES, z.array(nationalRow)),
  sourceIds: z.array(z.string().min(1)).min(1),
  yearChoice: z.string().min(1),
  notes: z.array(z.string()),
});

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
