// The cells and fields of a payroll table's rows as an ArcGIS table serves them (Louisville,
// Nashville, Las Vegas): every cell checked for its kind, and every row for the fields the place
// reads and for any field holding a name, which the layer never reads. And the columns of a CSV
// answer to a query that names its columns: exactly those, so a name column is never read.
import { entryOf, isOneOf } from "../../../shared/must.ts";

/** A text cell, spaces collapsed; null when blank. */
export function textCell(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string") throw new Error(`not text: ${JSON.stringify(v)}`);
  const t = v.replace(/\s+/g, " ").trim();
  return t === "" ? null : t;
}

/** A number cell; 0 when blank. */
export function amountCell(v: unknown, where: string): number {
  if (v === null || v === undefined) return 0;
  if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`${where}: not a number`);
  return v;
}

/** Fails on a field that could hold a person's name, or a field the place reads that is missing. */
export function checkRowFields(
  row: Readonly<Record<string, unknown>>,
  fields: readonly string[],
  where: string,
): void {
  for (const k of Object.keys(row))
    if (/name/i.test(k)) throw new Error(`${where}: a name field (${k})`);
  for (const k of fields) if (!(k in row)) throw new Error(`${where}: no ${k} field`);
}

/** A row's cell by column name. */
export type CellOf<C extends string> = (row: readonly string[], column: C) => string | undefined;

/**
 * The cells of a CSV whose header (trimmed) must list exactly `columns`, in any order: a missing
 * column or any other column stops the read. `where` prefixes the error ("fiscal 2024").
 */
export function exactColumns<C extends string>(
  header: readonly string[],
  columns: readonly C[],
  where?: string,
): CellOf<C> {
  const at = where === undefined ? "" : `${where}: `;
  const names = header.map((h) => h.trim());
  for (const c of columns)
    if (!names.includes(c)) throw new Error(`${at}no ${c} column (columns: ${names.join(", ")})`);
  for (const h of names)
    if (!isOneOf(columns, h))
      throw new Error(`${at}unexpected column ${h}: the answer must hold no other`);
  const index = new Map(columns.map((c) => [c, names.indexOf(c)]));
  return (row, column) => row[entryOf(index, column)];
}
