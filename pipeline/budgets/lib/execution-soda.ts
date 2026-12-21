// Execution tables from a Socrata dataset that holds budget and actual columns on the same rows
// (Los Angeles's City Budget and Expenditures, Massachusetts's CTHRU Budgets, Mesa's Open Budget
// Expenses, Austin's Program Budget). Each table is two SoQL queries the portal answers: the sums
// grouped by agency (or by agency and program), and the same sums over all the rows, which the
// lines must add up to. The as-of date is the dataset's own "data last updated" from its metadata.
import { z } from "zod";
import {
  executionShare,
  fiscalYearEnd,
  type BudgetScope,
  type ExecutionBudgetKind,
  type ExecutionColumn,
  type ExecutionDimension,
  type ExecutionLine,
  type ExecutionTable,
} from "../../../schema/budgets.ts";
import { checkJson } from "../../../shared/read-json.ts";
import { sodaQueryUrl } from "../../lib/soda.ts";
import type { ExecutionContext, ExecutionDocSpec } from "./execution.ts";
import { normalizeLabel } from "./normalize.ts";
import { itemAt } from "../../../shared/must.ts";

export interface SodaDataset {
  /** "https://data.lacity.org" */
  host: string;
  /** "uyzw-yi8n" */
  id: string;
  name: string;
}

/** A column read from the dataset: the field summed, under the publisher's name and definition. */
export type SodaColumn = ExecutionColumn;

export interface SodaTableSpec {
  id: string;
  fiscalYear: number;
  scope: BudgetScope;
  basisKey: string;
  basis: string;
  dimension: ExecutionDimension;
  title: string;
  budgetKind: ExecutionBudgetKind;
  /** The SoQL condition selecting the year's rows in scope. */
  where: string;
  /** The field naming each line; for a program table, the program's field. */
  group: string;
  /** A program table: the field naming the agency each program belongs to. */
  parent?: string;
  columns: { budget: SodaColumn; spent: SodaColumn | null; encumbered: SodaColumn | null };
  /** Renames that need judgment, keyed by the tidied name (normalize.ts). */
  aliases?: Readonly<Record<string, string>>;
  notes?: string[];
  /** Dollars per unit of the summed column: 1000 for a dataset in thousands (Delaware's). */
  scale?: number;
  /**
   * The publisher's data dictionary, a PDF document of the place, for columns the dataset itself
   * leaves undefined: each such definition must be printed on that page, word for word.
   */
  dictionary?: { doc: string; page: number };
}

/** The ids of a table's two documents, whatever portal answers them. */
export const docId = (t: { id: string }, part: "lines" | "total") => `${t.id}-${part}`;

const sums = (t: SodaTableSpec): string =>
  [
    `sum(${t.columns.budget.field}) AS budget`,
    t.columns.spent === null ? null : `sum(${t.columns.spent.field}) AS spent`,
    t.columns.encumbered === null ? null : `sum(${t.columns.encumbered.field}) AS encumbered`,
    "count(*) AS rows",
  ]
    .filter((x) => x !== null)
    .join(", ");

/** The SoQL of a table's grouped sums, ordered so the bytes are the same on every download. */
export function linesQuery(t: SodaTableSpec): string {
  const groups = t.parent === undefined ? [t.group] : [t.parent, t.group];
  const select = groups.map((g, i) => `${g} AS ${i === groups.length - 1 ? "label" : "parent"}`);
  return `SELECT ${select.join(", ")}, ${sums(t)} WHERE ${t.where} GROUP BY ${groups.join(", ")} ORDER BY ${groups.join(", ")} LIMIT 50000`;
}

export const totalQuery = (t: SodaTableSpec): string => `SELECT ${sums(t)} WHERE ${t.where}`;

/** The documents a table needs: its grouped query and its total query. */
export function sodaDocuments(ds: SodaDataset, t: SodaTableSpec): ExecutionDocSpec[] {
  return (["lines", "total"] as const).map((part) => ({
    id: docId(t, part),
    title: `${ds.name} (${ds.host.replace("https://", "")} ${ds.id}): ${t.title}, fiscal year ${t.fiscalYear}, ${part === "lines" ? `sums by ${t.parent === undefined ? t.group : `${t.parent} and ${t.group}`}` : "sums over the same rows"} (SoQL query)`,
    url: sodaQueryUrl(ds.host, ds.id, "json", part === "lines" ? linesQuery(t) : totalQuery(t)),
    format: "json" as const,
    file: `${docId(t, part)}.json`,
    coversYear: t.fiscalYear,
  }));
}

/**
 * The dataset's view document (/api/views/<id>.json): its columns with the publisher's own
 * definitions, which the tables quote, and the time its rows were last updated, the as-of date.
 */
export const sodaMetadataDocument = (ds: SodaDataset, year: number): ExecutionDocSpec => ({
  id: "metadata",
  title: `${ds.name} (${ds.host.replace("https://", "")} ${ds.id}): the dataset's description, column definitions and the time its rows were last updated`,
  url: `${ds.host}/api/views/${ds.id}.json`,
  format: "json",
  file: "metadata.json",
  coversYear: year,
});

const view = z.object({
  rowsUpdatedAt: z.number().int().positive(),
  columns: z.array(z.object({ fieldName: z.string(), description: z.string().optional() })),
});

/** The date the dataset's rows were last updated, from its view document (YYYY-MM-DD, UTC). */
export function sodaAsOf(ctx: ExecutionContext): string {
  const m = checkJson(ctx.json("metadata"), view, "metadata");
  return new Date(m.rowsUpdatedAt * 1000).toISOString().slice(0, 10);
}

const flat = (s: string): string => s.replace(/\s+/g, " ").trim();

/**
 * Confirms that each column's quoted definition is the publisher's, word for word: the dataset's
 * own column description, or, where that is empty, the line of the table's data dictionary.
 */
export function confirmDefinitions(ctx: ExecutionContext, t: SodaTableSpec): void {
  const m = checkJson(ctx.json("metadata"), view, "metadata");
  for (const c of [t.columns.budget, t.columns.spent, t.columns.encumbered]) {
    if (c === null) continue;
    const col = m.columns.find((x) => x.fieldName === c.field);
    if (col === undefined) throw new Error(`${t.id}: the dataset has no column ${c.field}`);
    const own = flat(col.description ?? "");
    if (own === "" && c.definition !== null && t.dictionary !== undefined) {
      if (!flat(ctx.pageText(t.dictionary.doc, t.dictionary.page)).includes(c.definition))
        throw new Error(`${t.id}: the data dictionary doesn't print "${c.definition}"`);
      continue;
    }
    if (c.definition === null ? own !== "" : own !== c.definition)
      throw new Error(`${t.id}: ${c.field}'s definition is "${own}", not "${c.definition ?? ""}"`);
  }
}

const row = z.record(z.string(), z.string());

/**
 * A SoQL sum in cents, rounded: the portal sums floating-point columns, so a total can come back as
 * "62494276028.440000573277843104" while its lines carry their own rounding.
 */
const rawCents = (s: string | undefined): number => {
  const n = Number(s ?? "0");
  if (!Number.isFinite(n)) throw new Error(`not a SoQL sum: ${s}`);
  return Math.round(n * 100);
};

/** A table's lines and total, read from its two cached queries and checked against each other. */
export function sodaTable(
  ctx: ExecutionContext,
  t: SodaTableSpec,
  asOf: { date: string; basis: string; startMonth: number },
): ExecutionTable | null {
  confirmDefinitions(ctx, t);
  const rows = checkJson(ctx.json(docId(t, "lines")), z.array(row), docId(t, "lines"));
  const totals = checkJson(ctx.json(docId(t, "total")), z.array(row).length(1), docId(t, "total"));
  return tableFromSums(t, rows, itemAt(totals, 0), asOf);
}

/**
 * A table from its grouped sums and its total, in the shape the SoQL queries answer (label,
 * parent, budget, spent, encumbered and rows, as text): shared by the readers of other portals,
 * which turn their answers into this shape (execution-arcgis.ts, execution-ckan.ts).
 */
export function tableFromSums(
  t: SodaTableSpec,
  rows: readonly Record<string, string>[],
  total: Record<string, string>,
  asOf: { date: string; basis: string; startMonth: number },
): ExecutionTable | null {
  const scale = t.scale ?? 1;
  const centsOf = (s: string | undefined): number => Math.round(rawCents(s) * scale);
  const dollars = (s: string | undefined): number | null =>
    s === undefined ? null : Math.round(centsOf(s) / 100);
  if (rows.length === 0 || Number(total.rows ?? "0") === 0) return null;
  const counted = rows.reduce((a, r) => a + Number(r.rows ?? "0"), 0);
  if (counted !== Number(total.rows))
    throw new Error(`${t.id}: the lines count ${counted} rows, the total ${total.rows}`);
  // Sums in cents first: the lines must add to the total before anything is rounded to dollars,
  // within a cent a line for the portal's floating-point sums.
  for (const col of ["budget", "spent", "encumbered"] as const) {
    if (t.columns[col] === null) continue;
    const sum = rows.reduce((a, r) => a + centsOf(r[col]), 0);
    if (Math.abs(sum - centsOf(total[col])) > rows.length)
      throw new Error(
        `${t.id}: ${col} lines sum to ${sum} cents, the portal's total ${total[col]}`,
      );
  }
  const lines: ExecutionLine[] = [];
  for (const r of rows) {
    const label = r.label?.trim();
    if (label === undefined || label === "")
      throw new Error(`${t.id}: a row has no ${t.group}; name it in the place's aliases`);
    const budget = dollars(r.budget);
    const spent = t.columns.spent === null ? null : dollars(r.spent);
    const encumbered = t.columns.encumbered === null ? null : dollars(r.encumbered);
    // A line with nothing in any column is not a line (the budget books leave such rows out too).
    if ([budget, spent, encumbered].every((x) => x === null || x === 0)) continue;
    const own = normalizeLabel(label, t.aliases);
    const parentLabel = r.parent?.trim();
    const parent =
      t.parent === undefined
        ? undefined
        : parentLabel === undefined || parentLabel === ""
          ? (() => {
              throw new Error(`${t.id}: ${label} has no ${t.parent}`);
            })()
          : { ...normalizeLabel(parentLabel, t.aliases), original: parentLabel };
    const key = parent === undefined ? own.key : `${parent.key}--${own.key}`;
    if (lines.some((l) => l.key === key))
      throw new Error(`${t.id}: two lines normalize to ${key}; add an alias`);
    lines.push({
      key,
      name: own.name,
      original: label,
      ...(parent === undefined ? {} : { parent }),
      budget,
      spent,
      encumbered,
      share: executionShare(budget, spent),
      doc: docId(t, "lines"),
    });
  }
  const tb = dollars(total.budget);
  const ts = t.columns.spent === null ? null : dollars(total.spent);
  return {
    id: t.id,
    fiscalYear: t.fiscalYear,
    status: asOf.date <= fiscalYearEnd(t.fiscalYear, asOf.startMonth) ? "in_progress" : "ended",
    asOf: asOf.date,
    asOfBasis: asOf.basis,
    scope: t.scope,
    basisKey: t.basisKey,
    basis: t.basis,
    dimension: t.dimension,
    title: t.title,
    budgetKind: t.budgetKind,
    columns: t.columns,
    total: {
      budget: tb,
      spent: ts,
      encumbered: t.columns.encumbered === null ? null : dollars(total.encumbered),
      share: executionShare(tb, ts),
      doc: docId(t, "total"),
    },
    lines,
    notes: t.notes ?? [],
  };
}
