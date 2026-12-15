// Shape of a place's payee ledger, data/checkbooks/payees/<place id>.json: every organization its
// checkbook paid, by fiscal year, and who each agency paid. The checkbook file beside it
// (schema/checkbook.ts) keeps the year's totals and the 100 largest payees; this file is the long
// list behind them, built by the same run (pipeline/checkbooks/lib/ledger.ts) from the same rows.
//
// Privacy is the checkbook's: rows are organizations only, by positive evidence. Payments to
// people are only ever in each year's `individuals` (one line, INDIVIDUALS_LABEL), and so are
// each agency's; names not confirmed as organizations are only ever in `held`.
import { z } from "zod";
import { ValidationError } from "./validate.ts";

export const PAYEE_LEDGER_SCHEMA_VERSION = 1;

/**
 * Payees listed by name: largest bytes the file may take. Past it, the run raises the threshold
 * (THRESHOLD_STEPS) until the file fits, and says so in `threshold.reason`. The site serves the
 * same rows in chunks, so this also bounds a place's payee pages in dist/ (site/pages/payees.ts).
 */
export const PAYEE_LEDGER_MAX_BYTES = 3_000_000;
/** Thresholds tried in turn, in dollars in a payee's largest year: every payee first. */
export const THRESHOLD_STEPS = [0, 1_000, 5_000, 10_000, 25_000, 50_000, 100_000, 250_000] as const;
/** Years of agency × payee kept, the latest first. */
export const AGENCY_PAYEE_YEARS = 3;

const dollars = z.number().int().refine(Number.isSafeInteger, "amount out of range");
const count = z.number().int().nonnegative();
const fiscalYear = z.number().int().min(1990).max(2100);

const ledgerYear = z.strictObject({
  fiscalYear,
  /** "State fiscal year 2025 (July 2024 to June 2025)". */
  label: z.string().min(1),
  complete: z.boolean(),
  /** 1 when exact; otherwise the rounding step of the year's total (the checkbook file's). */
  precision: z.number().int().positive(),
  /** The year's total, as in the checkbook file. */
  total: dollars,
  /** Organizations listed by name with a payment this year. */
  listed: count,
  /** Every payment to a person, and every payee the source withheld: one line. */
  individuals: dollars,
  individualsPayees: count.nullable(),
  /** Bulk lines the source records without a payee. */
  notItemized: dollars,
  /** Names not confirmed as organizations, held back. */
  held: dollars,
  heldPayees: count,
  /** Organizations under the threshold in every year. */
  below: dollars,
  belowPayees: count,
  /** What the source doesn't list by payee (below its own threshold), and rounding. */
  other: dollars,
});

/** [name, "o" organization | "g" government, amount per year (0 when not paid), ...the source's
 *  other spellings]. */
const payee = z
  .tuple([z.string().min(1), z.enum(["o", "g"]), z.array(dollars)])
  .rest(z.string().min(1));

const agencyYear = z.strictObject({
  fiscalYear,
  /** What the agency paid in the rows that name it: its pairs, not always its checkbook total. */
  total: dollars,
  /** [index into payees, amount], largest first. */
  payees: z.array(z.tuple([count, dollars])),
  individuals: dollars,
  notItemized: dollars,
  held: dollars,
  /** Payees under the threshold, payees the year's list doesn't have, and rounding. */
  other: dollars,
});

const agency = z.strictObject({
  /** The id of the agency's row in the checkbook file. */
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(1),
  years: z.array(agencyYear).min(1),
});

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

export const payeeLedgerSchema = z
  .strictObject({
    schemaVersion: z.literal(PAYEE_LEDGER_SCHEMA_VERSION),
    placeId: z.string().regex(/^(\d{2}|\d{7})$/),
    state: z.string().regex(/^[A-Z]{2}$/),
    name: z.string().min(1),
    fiscalYearStartMonth: z.number().int().min(1).max(12),
    /** Payees are listed when paid at least `dollars` in one of the years. */
    threshold: z.strictObject({ dollars: count, reason: z.string().min(1) }),
    years: z.array(ledgerYear).min(1),
    /** Largest in the latest year first, then by all years together. */
    payees: z.array(payee),
    /** The years with agency × payee, ascending; empty when the source has none. */
    agencyYears: z.array(fiscalYear),
    /** Largest in the latest agency year first. */
    agencies: z.array(agency),
    notes: z.array(z.string().min(1)),
  })
  .superRefine((f, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    const n = f.years.length;
    if (f.years.some((y, i) => i > 0 && y.fiscalYear <= f.years[i - 1]!.fiscalYear))
      issue("years must be ascending and unique");
    for (const p of f.payees) if (p[2].length !== n) issue(`${p[0]}: ${p[2].length} amounts`);
    f.years.forEach((y, i) => {
      let listed = 0;
      let rows = 0;
      for (const p of f.payees) {
        const a = p[2][i]!;
        rows += a;
        if (a !== 0) listed++;
      }
      if (listed !== y.listed) issue(`FY${y.fiscalYear}: ${listed} payees listed, not ${y.listed}`);
      const all = rows + y.individuals + y.notItemized + y.held + y.below + y.other;
      if (all !== y.total) issue(`FY${y.fiscalYear}: rows and lines sum to ${all}, not ${y.total}`);
    });
    const years = new Set(f.years.map((y) => y.fiscalYear));
    if (f.agencyYears.some((y, i) => !years.has(y) || (i > 0 && y <= f.agencyYears[i - 1]!)))
      issue("agencyYears must be ascending years of the file");
    if (f.agencyYears.length === 0 && f.agencies.length > 0) issue("agencies without agencyYears");
    const ids = new Set<string>();
    for (const a of f.agencies) {
      if (ids.has(a.id)) issue(`agency ${a.id} twice`);
      ids.add(a.id);
      for (const y of a.years) {
        if (!f.agencyYears.includes(y.fiscalYear)) issue(`${a.id}: FY${y.fiscalYear}`);
        const all =
          sum(y.payees.map((p) => p[1])) + y.individuals + y.notItemized + y.held + y.other;
        if (all !== y.total) issue(`${a.id} FY${y.fiscalYear}: sums to ${all}, not ${y.total}`);
        for (const [i] of y.payees) if (i >= f.payees.length) issue(`${a.id}: payee ${i}`);
      }
    }
  });

export type PayeeLedgerFile = z.infer<typeof payeeLedgerSchema>;
export type PayeeLedgerYear = z.infer<typeof ledgerYear>;
export type PayeeLedgerAgency = z.infer<typeof agency>;
export type PayeeLedgerRow = z.infer<typeof payee>;

export function validatePayeeLedger(input: unknown, label = "payee ledger"): PayeeLedgerFile {
  const result = payeeLedgerSchema.safeParse(input);
  if (!result.success) throw new ValidationError(label, result.error);
  return result.data;
}
