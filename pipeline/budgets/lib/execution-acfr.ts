// Figures read from an annual comprehensive financial report's budgetary comparison schedule, the
// audited second figure a place's spending is set against (lib/execution.ts, reconciliation). A
// figure is one printed row and column of one page: the page must carry the schedule's title, the
// row must be printed once, and the amount is converted from the unit the schedule states.
import type { ExecutionContext } from "./execution.ts";
import { itemAt } from "../../../shared/must.ts";

export interface AcfrCell {
  doc: string;
  /** 1-based PDF page index. */
  page: number;
  /** Text the page must contain (the schedule's title, the fund and the year), each on its own. */
  mustContain: string[];
  /** The row's printed label, at the start of a line. */
  row: RegExp;
  /** Which figure on the row (0-based, left to right). */
  column: number;
  /** The column's header as printed, for the receipt. */
  columnLabel: string;
  /** Dollars per printed unit: 1000 for "in thousands". */
  scale: number;
}

/** "1,234", "$1,234", "(1,234)" or "--" (zero) as a number. */
function figureOf(token: string): number {
  const t = token.replace(/\$/g, "");
  if (/^-+$/.test(t)) return 0;
  const negative = /^\(.*\)$/.test(t);
  const n = Number(t.replace(/[(),]/g, ""));
  if (!Number.isFinite(n)) throw new Error(`not a figure: ${token}`);
  return negative ? -n : n;
}

/** The amount in a printed cell, in whole dollars, and where it is (for a receipt). */
export function acfrFigure(
  ctx: ExecutionContext,
  cell: AcfrCell,
): { amount: number; where: string } {
  const text = ctx.pageText(cell.doc, cell.page);
  const flat = text.replace(/\s+/g, " ");
  for (const s of cell.mustContain)
    if (!flat.includes(s)) throw new Error(`${cell.doc} p${cell.page}: "${s}" is not on the page`);
  const lines = text.split("\n").filter((l) => cell.row.test(l.trim()));
  if (lines.length !== 1)
    throw new Error(`${cell.doc} p${cell.page}: ${lines.length} rows match ${cell.row}`);
  const line = itemAt(lines, 0).trim();
  const label = line.replace(/\s{2,}.*$/, "").trim();
  const tokens = line
    .slice(label.length)
    .split(/\s+/)
    .filter((x) => x !== "" && x !== "$");
  const token = tokens[cell.column];
  if (token === undefined)
    throw new Error(`${cell.doc} p${cell.page}: row "${label}" has no figure ${cell.column}`);
  const doc = ctx.document(cell.doc);
  return {
    amount: Math.round(figureOf(token) * cell.scale),
    where: `${doc.title}, PDF page ${cell.page}, row "${label}", column "${cell.columnLabel}" (${token}${cell.scale === 1000 ? ", in thousands" : ""})`,
  };
}
