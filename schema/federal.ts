// Shapes of the federal-only files in data/federal/ (zod schemas plus inferred types).
// Amounts are whole dollars unless named "cents" (exactly as Treasury reports them).
import { z } from "zod";
import { ValidationError } from "./validate.ts";

const dollars = z.number().int();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const basis = z.literal("treasury_mts");
const outlaysBasis = z.literal("net");
const notes = z.array(z.string());

const totalWithCents = z.strictObject({ amount: dollars, cents: z.number().int() });

const functionLine = z.strictObject({
  code: z.string().min(1), // Treasury's line number in MTS Table 9, e.g. "2.14"
  name: z.string().min(1),
  amount: dollars, // rounded from cents
  cents: z.number().int(), // so sums can be checked without rounding
  /** Where the Ledger's standard lists put this line in places/us.json. */
  mappedTo: z.string().min(1),
});

const functionsFile = z.strictObject({
  fiscalYear: z.number().int(),
  basis,
  outlaysBasis,
  sourceId: z.string().min(1),
  totalOutlays: totalWithCents,
  totalReceipts: totalWithCents,
  outlays: z.array(functionLine),
  receipts: z.array(functionLine),
  notes,
});

const debtHeld = z.strictObject({ asOf: isoDate, amount: dollars });

const summaryYear = z.strictObject({
  fiscalYear: z.number().int(),
  receipts: dollars,
  outlays: dollars, // net outlays
  /** Receipts minus outlays; negative means a deficit. */
  balance: dollars,
  debtHeldByPublic: debtHeld,
  population: z.number().int().nonnegative().nullable(), // null: Census has not published that estimate
});

const summaryFile = z.strictObject({
  basis,
  outlaysBasis,
  years: z.array(summaryYear),
  latestDebtHeldByPublic: debtHeld,
  notes,
});

const ytdMonth = z.strictObject({
  month: z.number().int().min(1).max(12), // calendar month
  receipts: dollars,
  outlays: dollars,
  balance: dollars,
});

const ytdCategory = z.strictObject({
  code: z.string().min(1),
  name: z.string().min(1),
  amount: dollars,
});

const ytdYear = z.strictObject({
  fiscalYear: z.number().int(),
  months: z.array(ytdMonth),
  total: z.strictObject({ receipts: dollars, outlays: dollars, balance: dollars }),
  receiptsBySource: z.array(ytdCategory),
  outlaysByFunction: z.array(ytdCategory),
});

const ytdFile = z.strictObject({
  basis,
  outlaysBasis,
  currentFiscalYear: z.number().int(),
  dataThrough: isoDate, // last month-end reported
  dataThroughLabel: z.string().min(1), // "November 2026"
  monthsReported: z.number().int().min(1).max(12),
  /** Current year first, then the same months of the two prior fiscal years. */
  years: z.array(ytdYear),
  /** The Monthly Treasury Statement tables these figures come from, so each one has a receipt. */
  sourceIds: z.array(z.string().min(1)).min(1).optional(),
  notes,
});

export type FunctionLine = z.infer<typeof functionLine>;
export type ReceiptLine = FunctionLine;
export type FunctionsFile = z.infer<typeof functionsFile>;
export type SummaryYear = z.infer<typeof summaryYear>;
export type SummaryFile = z.infer<typeof summaryFile>;
export type YtdMonth = z.infer<typeof ytdMonth>;
export type YtdCategory = z.infer<typeof ytdCategory>;
export type YtdYear = z.infer<typeof ytdYear>;
export type YtdFile = z.infer<typeof ytdFile>;

function validator<T>(schema: z.ZodType<T>, defaultLabel: string) {
  return (input: unknown, label = defaultLabel): T => {
    const result = schema.safeParse(input);
    if (!result.success) throw new ValidationError(label, result.error);
    return result.data;
  };
}

export const validateFederalSummary = validator(summaryFile, "federal summary");
export const validateFederalYtd = validator(ytdFile, "federal year to date");
export const validateFederalFunctions = validator(functionsFile, "federal functions file");
