// Shape of a state's tax breaks file, data/tax-breaks/<state fips>.json: the state's latest tax
// expenditure report, read table by table (docs/tax-breaks-method.md).
//
// A tax expenditure report estimates the revenue a state forgoes through each exemption,
// exclusion, deduction, credit or special rate. Each report keeps its own definitions, quoted in
// the file: what counts as a tax expenditure, what an estimate measures, and whether its estimates
// may be added. The file never adds estimates: a total appears only where the report prints one,
// with the report's own words about it. Reports of different states are never added or compared;
// their definitions differ.
//
// Missing is never zero: an estimate the report marks as negligible, unavailable, not in effect or
// counted in another line keeps that mark ("small", "na", "none", "incl"), never 0.
import { z } from "zod";
import { ValidationError } from "./validate.ts";

export const TAX_BREAKS_SCHEMA_VERSION = 1;

const dollars = z.number().int().refine(Number.isSafeInteger, "amount out of range");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "an ISO date");
const words = (min: number) => z.string().min(min);

/**
 * One estimate: whole dollars, or the report's own mark for a figure it doesn't give.
 * - "small": below the report's floor (`report.small` says what it is, "less than $50,000");
 * - "na": no estimate ("cannot be estimated", "not available");
 * - "none": not in effect that year, or not applicable;
 * - "incl": counted in another line's estimate.
 */
export const taxBreakCell = z.union([dollars, z.enum(["small", "na", "none", "incl"])]);
export type TaxBreakCell = z.infer<typeof taxBreakCell>;

const column = z.strictObject({
  /** The report's own column head: "FY 2026", "2019", "Forecast 2026". */
  key: words(1),
  /** In words: "Fiscal year 2026 (July 2025 to June 2026)", "Tax year 2019". */
  label: words(4),
  /** A year that hadn't ended when the report was published, or one the report calls a forecast. */
  forecast: z.boolean(),
});

const row = z.strictObject({
  /** The report's own number or legal citation for the line ("1.1.01", "151.313"); null without. */
  ref: z.string().min(1).nullable(),
  /** The tax break's name, in the report's words. */
  name: words(2),
  /** The heading the report lists it under ("Exemptions", "Health care supplies"); null without. */
  group: z.string().min(1).nullable(),
  values: z.array(taxBreakCell).min(1),
});

/** A total or subtotal the report prints, kept as printed (the site shows it only with its caveat). */
const printed = z.strictObject({
  label: words(2),
  values: z.array(taxBreakCell).min(1),
});

const table = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  /** The tax the breaks reduce, in the report's words: "Individual Income Tax". */
  tax: words(2),
  /** The report's own title for the table or chapter. */
  title: words(4),
  columns: z.array(column).min(1),
  rows: z.array(row).min(1),
  printed: z.array(printed),
});

/** A reconciliation: what the report prints against the sum of the lines read from it. */
const check = z.strictObject({
  /** Which printed figure, in words: "Table 1, Franchise Tax, sum of estimates, FY2025-26". */
  what: words(10),
  printed: dollars,
  extracted: dollars,
  /** Allowed difference, from the report's own rounding (one unit of rounding per line added). */
  tolerance: z.number().int().nonnegative(),
  /**
   * Where the report's own printed figure doesn't equal its own lines beyond rounding, what the
   * difference is, in words; null when they agree. Each such case is listed by name in the
   * state's reader, so a new difference still stops the run.
   */
  differs: z.string().min(20).nullable(),
});

const definition = z.strictObject({
  /** "Tax expenditure", "Estimate", "Adding estimates". */
  term: words(3),
  /** The report's own words, quoted exactly. */
  quote: words(40),
  /** Where in the report: "Introduction, page 1". */
  where: words(3),
});

const report = z.strictObject({
  title: words(8),
  publisher: words(4),
  /** The edition's year, as the report names it. */
  edition: z.number().int().min(2000).max(2100),
  /** When the report or its data was published, if it says. */
  published: isoDate.nullable(),
  /** The report's page on the publisher's site. */
  pageUrl: z.string().url(),
  /** The file read. */
  fileUrl: z.string().url(),
  /** How the file was read: a spreadsheet, the report's own web tables, or a PDF's text. */
  reading: z.enum(["spreadsheet", "html", "pdf"]),
  /** Units as the report gives them, and how this file stores them, in words. */
  unit: words(20),
  /** What "small" means in this report, in its words ("Less than $50,000"); null if never used. */
  small: z.string().min(3).nullable(),
  definitions: z.array(definition).min(1),
  /** Whether the report states a total of its estimates, and its own words on adding them. */
  totals: z.strictObject({ stated: z.boolean(), quote: words(30), where: words(3) }),
});

export const taxBreaksFileSchema = z
  .strictObject({
    schemaVersion: z.literal(TAX_BREAKS_SCHEMA_VERSION),
    placeId: z.string().regex(/^\d{2}$/, "a state's FIPS code"),
    name: words(2),
    report,
    tables: z.array(table).min(1),
    /** The report's own grand totals, only where it states them (report.totals.stated). */
    statedTotals: z.array(
      z.strictObject({ label: words(4), amount: dollars, quote: words(20), where: words(3) }),
    ),
    checks: z.array(check),
    sourceIds: z.array(z.string().min(1)).min(1),
    notes: z.array(z.string().min(1)),
  })
  .superRefine((f, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    const ids = new Set<string>();
    for (const t of f.tables) {
      if (ids.has(t.id)) issue(`two tables named ${t.id}`);
      ids.add(t.id);
      const n = t.columns.length;
      for (const r of t.rows)
        if (r.values.length !== n)
          issue(`${t.id} ${r.name}: ${r.values.length} values, ${n} columns`);
      for (const p of t.printed)
        if (p.values.length !== n) issue(`${t.id} ${p.label}: ${p.values.length} values`);
      if (f.report.small === null && t.rows.some((r) => r.values.includes("small")))
        issue(`${t.id}: "small" used, but the report's floor isn't stated`);
    }
    if (!f.report.totals.stated && f.statedTotals.length > 0)
      issue("totals listed, but the report doesn't state one");
    for (const c of f.checks)
      if (Math.abs(c.printed - c.extracted) > c.tolerance !== (c.differs !== null))
        issue(`${c.what}: printed ${c.printed}, read ${c.extracted}, differs: ${c.differs}`);
    // A PDF's text is read by position, so its lines must be checked against the report's own
    // printed totals; a spreadsheet or web table gives its cells as they are.
    if (f.report.reading === "pdf" && f.checks.length === 0)
      issue("a report read from a PDF needs checks against its printed totals");
  });

export type TaxBreaksFile = z.infer<typeof taxBreaksFileSchema>;
export type TaxBreakTable = z.infer<typeof table>;
export type TaxBreakRow = z.infer<typeof row>;
export type TaxBreakColumn = z.infer<typeof column>;
export type TaxBreakCheck = z.infer<typeof check>;

export function validateTaxBreaksFile(input: unknown, label = "tax breaks file"): TaxBreaksFile {
  const result = taxBreaksFileSchema.safeParse(input);
  if (!result.success) throw new ValidationError(label, result.error);
  return result.data;
}
