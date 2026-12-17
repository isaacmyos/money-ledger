// The table totals the ArcGIS checkbooks check themselves against: a statistics query that counts
// and sums the payments table on the City's server (pipeline/lib/arcgis.ts builds its URL).
import { z } from "zod";
import { readArcgisRows } from "../../lib/arcgis.ts";
import { parseCents } from "../../lib/money.ts";

export interface TableTotal {
  lines: number;
  cents: number;
}

/** `lines` and `total`; the sum is null when the table has no rows. */
const totalRow = z.object({ lines: z.number(), total: z.number().nullable() });

/** The service sums in floating point; its total is rounded to the cent here. */
const toTotal = (a: z.infer<typeof totalRow>): TableTotal => ({
  lines: a.lines,
  cents: parseCents((a.total ?? 0).toFixed(2)),
});

/** A statistics answer with one row, `lines` and `total`. */
export function readTableTotal(path: string): TableTotal {
  const a = readArcgisRows(path, totalRow)[0];
  if (a === undefined) throw new Error(`${path}: statistics query failed`);
  return toTotal(a);
}

/** A statistics answer with one row per fiscal year (`fiscal_year`, `lines`, `total`). */
export function readTableTotals(path: string): Map<number, TableTotal> {
  const rows = readArcgisRows(path, totalRow.extend({ fiscal_year: z.number() }));
  if (rows.length === 0) throw new Error(`${path}: statistics query failed`);
  return new Map(rows.map((a) => [a.fiscal_year, toTotal(a)]));
}
