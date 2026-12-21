// Table 3-1 of the Office of Revenue Analysis's Revenue chapter ("General Fund Revenue(s), Fiscal
// Years ..."), in thousands: actual, revised, the budget year's "Original" estimate, then
// projections. The budget year's column is the revenue the budget is built on (the CFO's
// certified estimate plus the revenue effect of the policy proposals the budget adopts), recorded
// as a budgeted revenue estimate under the lead's ruling.
//
// Its parts: Taxes, General Purpose Non-Tax Revenues and the Transfer from Lottery (the Local
// Fund), Dedicated Taxes and Special Purpose (O-Type) Revenues, and Revenue Policy Proposals; they
// add to "Total Revenue with Proposals". The level-change, percent and baseline subtotal rows are
// not lines. The edition is read from the page's footer ("FY 2027 Approved Budget and Financial
// Plan"): a chapter from another edition is refused.
import type { BudgetLine, BudgetTable } from "../../../schema/budgets.ts";
import { figureValue } from "../lib/layout.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { PlaceContext } from "../lib/place.ts";
import { itemAt, must } from "../../../shared/must.ts";

const LINES: RegExp[] = [
  /^Taxes(?: \(net\))?$/,
  /^General Purpose Non-Tax Revenues$/,
  /^Transfer from Lottery(?: \(net\))?$/,
  /^Dedicated Taxes$/,
  /^Special Purpose \(O-Type\) Revenues$/,
  /^Revenue Policy Proposals$/,
];
const TOTAL = /^Total Revenue with Proposals$/;

const FIGURE = /^(?:\(?-?[\d,]+\)?|-)$/;

/** A row: its label and the figures printed after it. */
function rowOf(line: string): { label: string; figures: string[] } {
  const tokens = line.trim().split(/\s+/);
  const figures: string[] = [];
  while (tokens.length > 0 && FIGURE.test(itemAt(tokens, -1)))
    figures.unshift(must(tokens.pop(), "an item of tokens"));
  return { label: tokens.join(" "), figures };
}

export interface RevenueTableSpec {
  doc: string;
  fy: number;
  /** "FY 2027 Approved Budget and Financial Plan": the edition the footer must name. */
  edition: string;
}

/** The PDF page that prints Table 3-1. */
export function table31Page(ctx: PlaceContext, doc: string): number {
  const pages = ctx.doc(doc).document.pages ?? 0;
  for (let p = 1; p <= Math.min(pages, 6); p++) {
    const text = ctx.pageText(doc, p);
    if (/^\s*Table 3-1\s*$/m.test(text) && text.includes("Type of Revenue")) return p;
  }
  throw new Error(`${doc}: Table 3-1 not found in the first pages`);
}

export function revenueTable(
  ctx: PlaceContext,
  spec: RevenueTableSpec,
  basisKey: string,
): BudgetTable {
  const page = table31Page(ctx, spec.doc);
  const text = ctx.pageText(spec.doc, page);
  if (!text.replace(/\s+/g, " ").includes(spec.edition))
    throw new Error(`${spec.doc} p${page}: the footer does not name "${spec.edition}"`);
  const lines = text.split("\n");
  const at = (re: RegExp) => lines.findIndex((l) => re.test(l.trim()));
  const titleAt = at(/^Table 3-1$/);
  const title = `Table 3-1, ${(lines[titleAt + 1] ?? "").trim()}`;
  const headerAt = at(/^Type of Revenue\b/);
  const years = (lines[headerAt - 1] ?? "").trim().split(/\s{2,}/);
  const kinds = (lines[headerAt] ?? "")
    .trim()
    .replace(/^Type of Revenue\s+/, "")
    .split(/\s+/);
  if (years.length !== 6 || kinds.length !== 6)
    throw new Error(`${spec.doc} p${page}: Table 3-1's header is not six columns`);
  const col = years.indexOf(`FY ${spec.fy}`);
  if (col < 0 || kinds[col] !== "Original")
    throw new Error(`${spec.doc} p${page}: FY ${spec.fy} is not the "Original" column`);
  // Rows leave the actual year blank where it has no figure, so columns are counted from the right.
  const fromRight = years.length - col;
  const columnLabel = `FY ${spec.fy} Original`;
  const folio = `3-${page}`;
  if (!lines.some((l) => l.trim() === folio))
    throw new Error(`${spec.doc} p${page}: the page's folio is not ${folio}`);
  const pageLabel = `printed page ${folio}`;
  const value = (label: string, figures: string[]) => {
    const f = figures[figures.length - fromRight];
    if (f === undefined)
      throw new Error(`${spec.doc} p${page}: "${label}" has no FY ${spec.fy} figure`);
    const v = figureValue(f);
    if (v === null) return 0;
    return Math.round(v * 1000);
  };
  const cite = (row: string) => ({
    doc: spec.doc,
    page,
    pageLabel,
    table: title,
    row,
    column: columnLabel,
  });
  const out: BudgetLine[] = [];
  for (const want of LINES) {
    const rows = lines
      .map(rowOf)
      .filter((r) => want.test(r.label) && r.figures.length >= fromRight);
    const row = rows[0];
    if (rows.length !== 1 || !row)
      throw new Error(`${spec.doc} p${page}: ${rows.length} rows match ${want}`);
    const amount = value(row.label, row.figures);
    if (amount === 0) continue;
    const { key, name } = normalizeLabel(row.label);
    out.push({ key, name, original: row.label, amount, receipt: cite(row.label) });
  }
  const totals = lines.map(rowOf).filter((r) => TOTAL.test(r.label));
  const total = totals[0];
  if (totals.length !== 1 || !total) throw new Error(`${spec.doc} p${page}: no single total row`);
  return {
    id: "general-fund-revenue-by-type",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey,
    precision: 1000,
    title: `Budgeted revenue estimate (${title})`,
    total: { amount: value(total.label, total.figures), receipt: cite(total.label) },
    lines: out,
  };
}
