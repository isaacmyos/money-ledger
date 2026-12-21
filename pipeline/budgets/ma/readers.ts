// Readers for Massachusetts budget data, all machine-readable, so no figure is read from a PDF:
//
// - budget.digital.mass.gov, the Executive Office for Administration and Finance's budget sites. The
//   Governor's recommendation (govbudget/fyNN) and the enacted budget summary (summary/fyNN) are
//   Gatsby sites; each page's tables are served as page data (page-data/<page>/page-data.json), the
//   JSON the page renders: headers, rows and the printed "Total" row, in whole dollars (FTE for
//   employment levels, millions of dollars for Section 1A). A figure's receipt is that JSON file.
// - CTHRU Budgets on cthru.data.socrata.com, the Comptroller's budget-to-actual dataset
//   (kv7m-35wn), one row per appropriation account and fund. It prints no totals, so each table is
//   a grouped sum and each total an ungrouped sum, both computed by Socrata (as New York's
//   data.ny.gov tables are); each query's URL is its own document with its own sha256.
//
// Every reader checks its input before anything is recorded: the column header is the one the
// place file expects, figures are whole numbers where they should be, rows have labels, and no two
// rows of a table share a label.
import type { BudgetCite, BudgetLine, BudgetTable, BudgetValue } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import { tidyName } from "../lib/normalize.ts";
import type { PlaceContext } from "../lib/place.ts";
import { itemAt } from "../../../shared/must.ts";

export const BUDGET_SITE = "https://budget.digital.mass.gov";
export const CTHRU_HOST = "https://cthru.data.socrata.com";
/** CTHRU Budgets: "Budget_Actual_With_Other_Spending_Authorizationv3_Gen2". */
export const CTHRU_BUDGETS = "kv7m-35wn";

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function need<T>(value: T | undefined | null, what: string): T {
  if (value === undefined || value === null) throw new Error(`missing ${what}`);
  return value;
}

/** The page's content object (result.data.content) of a Gatsby page-data file. */
export function pageContent(json: unknown, doc: string): Json {
  const content =
    isObject(json) && isObject(json.result) && isObject(json.result.data)
      ? json.result.data.content
      : undefined;
  if (!isObject(content)) throw new Error(`${doc} is not budget.digital.mass.gov page data`);
  return content;
}

/** The site's own title ("Governor's FY27 Budget Recommendation", "Summary FY27 Budget"). */
export function siteTitle(json: unknown, doc: string): string {
  const meta =
    isObject(json) &&
    isObject(json.result) &&
    isObject(json.result.data) &&
    isObject(json.result.data.site) &&
    isObject(json.result.data.site.siteMetadata)
      ? json.result.data.site.siteMetadata.title
      : undefined;
  if (typeof meta !== "string") throw new Error(`${doc} has no site title`);
  return meta;
}

interface Header {
  name: string;
  value: string;
  footnote?: string | null;
}

interface SummaryTab {
  headers: Header[];
  total: Json;
  data: Json[];
  footnotes: { index: string; text: string }[];
}

function summaryTab(content: Json, tab: string, doc: string): SummaryTab {
  const t = content[tab];
  if (!isObject(t) || !Array.isArray(t.headers) || !Array.isArray(t.data) || !isObject(t.total))
    throw new Error(`${doc}: no "${tab}" table`);
  return {
    headers: t.headers as Header[],
    total: t.total,
    data: t.data as Json[],
    footnotes: Array.isArray(t.footnotes) ? (t.footnotes as SummaryTab["footnotes"]) : [],
  };
}

/** A whole number as the page data stores it; null for a blank cell. */
export function wholeNumber(value: unknown, where: string): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" || !Number.isSafeInteger(value))
    throw new Error(`${where}: expected a whole number, got ${JSON.stringify(value)}`);
  return value;
}

/** Visible text of a page-data label: tags removed, entities decoded, spacing collapsed. */
export function visibleLabel(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The column header as a reader sees it. Where the header carries a footnote that spells out an
 * abbreviation ("FY 2027 GAA", footnote "GAA: General Appropriations Act"), the footnote is
 * appended in parentheses, as printed under the table.
 */
function headerLabel(tab: SummaryTab, header: Header, withFootnote: boolean): string {
  if (!withFootnote || !header.footnote) return header.name;
  const note = tab.footnotes.find((f) => f.index === header.footnote);
  if (!note) throw new Error(`footnote ${header.footnote} of "${header.name}" not found`);
  return `${header.name} (${note.text})`;
}

/**
 * One column of a statewide summary tab (Budget Summary, Employment Levels) as a table by state
 * organization (government area), with the tab's printed "Total" row as its total. `header` is the
 * column header as the place file expects it; the reader refuses the page if it differs. Blank and
 * zero cells are left out (the organization has no figure in that column).
 */
export function summaryTable(
  ctx: PlaceContext,
  meta: TableMeta & {
    tab: string;
    field: string;
    header: string;
    /** Append the header's footnote (an abbreviation spelled out) to the column label. */
    footnoteInLabel?: boolean;
  },
): { table: BudgetTable; column: string } {
  const content = pageContent(ctx.json(meta.doc), meta.doc);
  const tab = summaryTab(content, meta.tab, meta.doc);
  const header = tab.headers.find((h) => h.value === meta.field);
  if (!header) throw new Error(`${meta.id}: ${meta.doc} has no column ${meta.field}`);
  if (header.name !== meta.header)
    throw new Error(
      `${meta.id}: column ${meta.field} is headed "${header.name}", expected "${meta.header}"`,
    );
  const column = headerLabel(tab, header, meta.footnoteInLabel ?? false);
  const lines: BudgetLine[] = [];
  const seen = new Set<string>();
  for (const row of tab.data) {
    const label = row.organization;
    if (typeof label !== "string" || label.trim() === "")
      throw new Error(`${meta.id}: a row of ${meta.doc} has no organization`);
    if (seen.has(label)) throw new Error(`${meta.id}: "${label}" is listed twice`);
    seen.add(label);
    const amount = wholeNumber(row[meta.field], `${meta.doc} ${label}`);
    if (amount === null || amount === 0) continue;
    lines.push(lineOf(meta, label, amount, column));
  }
  if (tab.total.organization !== "Total")
    throw new Error(`${meta.id}: ${meta.doc}'s total row is not labeled "Total"`);
  const total = need(wholeNumber(tab.total[meta.field], `${meta.doc} Total`), `${meta.id} total`);
  const receipt: BudgetCite = {
    doc: meta.doc,
    page: null,
    pageLabel: meta.pageLabel,
    table: meta.title,
    row: "Total",
    column,
  };
  return {
    table: {
      id: meta.id,
      measure: meta.measure,
      scope: meta.scope,
      dimension: meta.dimension,
      basisKey: meta.basisKey,
      precision: meta.precision,
      title: meta.title,
      total: { amount: total, receipt },
      lines,
    },
    column,
  };
}

/** The totals row of a summary tab, for notes (conference, vetoes, overrides). */
export function summaryTotal(ctx: PlaceContext, doc: string, tab: string, field: string): number {
  const t = summaryTab(pageContent(ctx.json(doc), doc), tab, doc);
  return need(wholeNumber(t.total[field], `${doc} Total ${field}`), `${doc} ${tab} ${field}`);
}

/** A tab's footnote texts, for notes. */
export function summaryFootnotes(ctx: PlaceContext, doc: string, tab: string): string[] {
  return summaryTab(pageContent(ctx.json(doc), doc), tab, doc).footnotes.map((f) => f.text);
}

// ---- Section 1A, Revenue by Source and Fund (millions of dollars) ----

/** "Surtax Transfer to Education and Transportation Fund***" -> without the footnote stars. */
export function dropFootnoteStars(label: string): string {
  return label.replace(/\s*\*+$/, "");
}

const MILLION = 1_000_000;

/** A figure in millions to one decimal, as dollars. */
export function millions(value: unknown, where: string): number {
  if (typeof value !== "number" || !Number.isFinite(value))
    throw new Error(`${where}: expected a figure in millions, got ${JSON.stringify(value)}`);
  const tenths = Math.round(value * 10);
  if (Math.abs(tenths - value * 10) > 1e-6)
    throw new Error(`${where}: ${value} has more than one decimal`);
  return tenths * (MILLION / 10);
}

/**
 * Section 1A's revenue by source for one fund column: every source row of its four tables (taxes,
 * tax transfers, the Governor's tax initiatives, non-tax revenue), and the "Grand Total" row as the
 * total. Subtotal rows (the rows of the section's summary table, such as "Tax Transfers" and "Total
 * Taxes Available") are not lines. Before anything is recorded, each table's sources must add up to
 * its printed subtotal, where it prints one, within the rounding of the figures.
 */
export function section1aTable(
  ctx: PlaceContext,
  meta: TableMeta & { field: string; header: string },
): { table: BudgetTable; totalTitle: string } {
  const content = pageContent(ctx.json(meta.doc), meta.doc);
  const summary = content.totalTable;
  const tables = content.tables;
  if (!isObject(summary) || !Array.isArray(summary.data) || !Array.isArray(tables))
    throw new Error(`${meta.doc} is not a Section 1A page`);
  const totalTitle = String(summary.title);
  const headers = summary.headers as Header[];
  const header = headers.find((h) => h.value === meta.field);
  if (!header || header.name !== meta.header)
    throw new Error(`${meta.id}: column ${meta.field} is not headed "${meta.header}"`);
  const subtotals = new Set((summary.data as Json[]).map((r) => visibleLabel(String(r.source))));
  const lines: BudgetLine[] = [];
  const seen = new Set<string>();
  let grand: { value: number; table: string } | null = null;
  for (const t of tables as Json[]) {
    const tableTitle = visibleLabel(String(t.title));
    const rows = need(t.data as Json[] | undefined, `${meta.doc} rows of ${tableTitle}`);
    const tHeader = (t.headers as Header[]).find((h) => h.value === meta.field);
    if (!tHeader || tHeader.name !== meta.header)
      throw new Error(`${meta.id}: table "${tableTitle}" has no column "${meta.header}"`);
    let sum = 0;
    let count = 0;
    let subtotal: number | null = null;
    const labels = rows.map((r) => visibleLabel(String(r.source)));
    let lastUnique = "";
    for (const [i, row] of rows.entries()) {
      const label = itemAt(labels, i);
      if (label === "") throw new Error(`${meta.id}: a row of "${tableTitle}" has no source`);
      // FY 2020's tax initiatives print "Transferred to Off-Budget Trusts" under each initiative
      // whose revenue is transferred: such a repeated row is named for the row above it.
      const repeated = labels.filter((l) => l === label).length > 1;
      if (!repeated) lastUnique = label;
      const value = millions(row[meta.field], `${meta.doc} ${label}`);
      if (label === "Grand Total") {
        if (grand) throw new Error(`${meta.id}: two Grand Total rows`);
        grand = { value, table: tableTitle };
        continue;
      }
      if (subtotals.has(label)) {
        if (subtotal === null) subtotal = value;
        continue;
      }
      sum += value;
      count += 1;
      const original = dropFootnoteStars(label);
      if (repeated && lastUnique === "")
        throw new Error(`${meta.id}: "${label}" repeats in "${tableTitle}" with no row above it`);
      const named = repeated ? `${dropFootnoteStars(lastUnique)}: ${original}` : original;
      if (seen.has(named)) throw new Error(`${meta.id}: source "${named}" is listed twice`);
      seen.add(named);
      if (value === 0) continue;
      const line = lineOf(
        { ...meta, title: `${totalTitle}: ${tableTitle}` },
        named,
        value,
        meta.header,
      );
      lines.push(
        repeated ? { ...line, original, receipt: { ...line.receipt, row: original } } : line,
      );
    }
    // A table's first subtotal row is its own ("Tax Transfers"); a later one ("Fiscal 2027
    // Consensus Tax Revenue Available for Budget") is a running total across tables.
    const slack = ((MILLION / 10) * (count + 1)) / 2;
    if (subtotal !== null && Math.abs(sum - subtotal) > slack)
      throw new Error(
        `${meta.id}: the sources of "${tableTitle}" add up to ${sum}, its subtotal is ${subtotal}`,
      );
  }
  if (!grand) throw new Error(`${meta.id}: no Grand Total row`);
  const receipt: BudgetCite = {
    doc: meta.doc,
    page: null,
    pageLabel: meta.pageLabel,
    table: `${totalTitle}: ${grand.table}`,
    row: "Grand Total",
    column: meta.header,
  };
  return {
    table: {
      id: meta.id,
      measure: meta.measure,
      scope: meta.scope,
      dimension: meta.dimension,
      basisKey: meta.basisKey,
      precision: meta.precision,
      title: meta.title,
      total: { amount: grand.value, receipt },
      lines,
    },
    totalTitle,
  };
}

// ---- CTHRU Budgets (Socrata) ----

export interface CthruQuery {
  fiscalYear: number;
  /** Group by this text column; omit for a single sum. */
  group?: string | undefined;
  /** An extra SoQL condition, such as fund_number='0010'. */
  where?: string | undefined;
}

/** The field summed: the Comptroller's "Original Enacted Budget" of each account. */
export const ENACTED_FIELD = "original_enacted_budget";

/**
 * The SODA query URL for the sum of the original enacted budget in one fiscal year, grouped by
 * `group` when given and ordered by it, so the bytes are the same on every download.
 */
export function cthruUrl(q: CthruQuery): string {
  const where = [`fiscal_year=${q.fiscalYear}`, ...(q.where ? [q.where] : [])].join(" AND ");
  const params: [string, string][] = [
    [
      "$select",
      q.group ? `${q.group}, sum(${ENACTED_FIELD}) AS amount` : `sum(${ENACTED_FIELD}) AS amount`,
    ],
    ["$where", where],
  ];
  if (q.group) params.push(["$group", q.group], ["$order", q.group], ["$limit", "5000"]);
  const query = params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
  return `${CTHRU_HOST}/resource/${CTHRU_BUDGETS}.json?${query}`;
}

/** A whole-dollar sum as Socrata returns it ("60229836980" or "60229836980.0"). */
export function socrataDollars(value: unknown, where: string): number {
  if (typeof value !== "string" || !/^-?\d+(\.0+)?$/.test(value))
    throw new Error(`${where}: expected a whole-dollar sum, got ${JSON.stringify(value)}`);
  const amount = Number(value);
  if (!Number.isSafeInteger(amount)) throw new Error(`${where}: ${value} is out of range`);
  return amount;
}

function socrataRows(ctx: PlaceContext, doc: string): Json[] {
  const json = ctx.json(doc);
  if (!Array.isArray(json) || !json.every(isObject))
    throw new Error(`${doc} is not a list of Socrata rows`);
  return json;
}

export interface CthruCite {
  doc: string;
  pageLabel: string;
  table: string;
  column: string;
}

/** The single figure of an ungrouped sum query. */
export function cthruSum(ctx: PlaceContext, at: CthruCite): BudgetValue {
  const rows = socrataRows(ctx, at.doc);
  if (rows.length !== 1) throw new Error(`${at.doc}: expected one row, got ${rows.length}`);
  return {
    amount: socrataDollars(rows[0]?.amount, at.doc),
    receipt: {
      doc: at.doc,
      page: null,
      pageLabel: at.pageLabel,
      table: at.table,
      row: null,
      column: at.column,
    },
  };
}

/**
 * Display names for labels the Comptroller's system prints in capitals with a few words in lower
 * case ("DEPARTMENT of AGRICULTURAL RESOURCES"), which the shared tidying keeps as printed because
 * they are not all capitals: the same title-casing it gives all-capital labels. Labels in ordinary
 * mixed case ("Division of Occupational Licensure") are left alone.
 */
export function shoutingAliases(labels: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const label of labels) {
    const letters = label.replace(/[^A-Za-z]/g, "");
    const upper = label.replace(/[^A-Z]/g, "").length;
    if (!/[a-z]/.test(label) || letters.length === 0 || upper / letters.length < 0.8) continue;
    out[tidyName(label)] = tidyName(label.toUpperCase());
  }
  return out;
}

/**
 * A table from a grouped sum query (`meta.doc`), one line per group, and its total from the
 * ungrouped sum query over the same rows (`total`). A group summing to zero is left out (an account
 * with no enacted appropriation that year); it changes no sum.
 */
export function cthruTable(
  ctx: PlaceContext,
  meta: TableMeta & { group: string; column: string; total: CthruCite },
): BudgetTable {
  if (meta.page !== null) throw new Error(`${meta.id}: a query document has no page`);
  const rows = socrataRows(ctx, meta.doc);
  const labels: string[] = [];
  for (const row of rows) {
    const label = row[meta.group];
    if (typeof label !== "string" || label.trim() === "")
      throw new Error(`${meta.id}: a row of ${meta.doc} has no ${meta.group}`);
    labels.push(label);
  }
  if (new Set(labels).size !== labels.length)
    throw new Error(`${meta.id}: a group is listed twice`);
  const aliases = { ...shoutingAliases(labels), ...(meta.aliases ?? {}) };
  const lines: BudgetLine[] = [];
  rows.forEach((row, i) => {
    const label = itemAt(labels, i);
    const amount = socrataDollars(row.amount, `${meta.doc} ${label}`);
    if (amount !== 0) lines.push(lineOf({ ...meta, aliases }, label, amount, meta.column));
  });
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: cthruSum(ctx, meta.total),
    lines,
  };
}
