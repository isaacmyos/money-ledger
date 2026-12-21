// California Department of Finance (DOF) summary schedules, as eBudget publishes them with the
// Governor's Budget (January) and again "at <year> Budget Act" with the enacted budget. Each
// schedule is its own PDF, in thousands of dollars except positions. The ones read here:
//
// - Schedule 1, General Budget Summary: for each of three years (a row group headed "2026-27"),
//   General Fund and special fund revenues and transfers, and expenditures by General Fund,
//   special funds and selected bond funds with their total.
// - Schedule 4, Position and Salary Cost Estimates: positions and salary dollars by agency, six
//   figures per row (positions for three years, then dollars for three years).
// - Schedule 8, Comparative Statement of Revenues: General Fund, special funds and total for
//   three years (nine figures per row), each revenue source on a row coded "4110200-...", grouped
//   by category, closed by "TOTALS, REVENUES, TRANSFERS AND LOANS".
// - Schedule 9, Comparative Statement of Expenditures: General Fund, special funds, selected bond
//   funds, their budget total and federal funds for three years (fifteen figures per row). Each
//   department ("0110-Senate") prints a "Totals,0110-Senate" row, each agency a
//   "TOTALS, LEGISLATIVE, JUDICIAL, AND EXECUTIVE" row, and the schedule a "GRAND TOTAL" row
//   followed by the grand total's split into state operations, local assistance and capital outlay.
//
// Rows are read from pdftotext -layout text: a label, then exactly the schedule's number of
// figures. "$", "$ --" and "- $1,290,755" are joined to their figure. A line with no figures is a
// heading or the wrapped end of the label above it. Every group is added up against its printed
// total in every column before anything is returned, so a row read wrongly stops the place.
import type { PlaceContext } from "../lib/place.ts";
import { itemAt } from "../../../shared/must.ts";

/** A row: its label as printed (wrapped parts joined), and its figures ("--" for none). */
export interface ScheduleRow {
  label: string;
  figures: string[];
  page: number;
  pageLabel: string;
}

interface TextItem {
  kind: "text";
  text: string;
  /** A blank line or the page header comes between this line and the one before it. */
  afterBreak: boolean;
}
interface RowItem extends ScheduleRow {
  kind: "row";
  afterBreak: boolean;
}
type Item = TextItem | RowItem;

const NUMBER = /^-?\d[\d,]*(\.\d+)?$/;
const DASH = "--";

/** Header, footer and note lines repeated on every page; they hold no rows. */
const CHROME = [
  /^\s*SCHEDULE \d+[A-Z]?\b/i,
  /COMPARATIVE STATEMENT OF/,
  /GENERAL BUDGET SUMMARY/,
  /POSITION AND SALARY COST ESTIMATES/,
  /\((Dollars|In) (in|In) Thousands\)|\(In Thousands\)|\(Excludes Staff Benefits\)/,
  /Page \d+ of \d+/,
  /^\s*(January|February|March|April|May|June|July|August|September|October|November|December) \d{4}\s*$/,
  /^\s*Note:/,
];

/**
 * The words of a line, with "$" and a negative total's "-" joined to their figure: "$ 154,186",
 * "$184,471", "$ -7,075,319", "- $1,290,755" (one space after the dash) and "$ --". A dash
 * standing apart in a label ("Excise Tax -        $177,475") stays in the label.
 */
function words(text: string): string[] {
  return text
    .replace(/(^|\s)- \$(?=\d)/g, "$1-")
    .replace(/\$ ?(?=-?\d|--)/g, "")
    .trim()
    .split(/\s+/);
}

/** The label and trailing figures of a line. */
export function splitScheduleLine(text: string): { label: string; figures: string[] } {
  const ws = words(text);
  const figures: string[] = [];
  while (ws.length > 0) {
    const last = itemAt(ws, -1);
    if (last !== DASH && !NUMBER.test(last)) break;
    figures.unshift(last);
    ws.pop();
  }
  return { label: ws.join(" "), figures };
}

/** A printed figure as a number (in the schedule's unit); a dash is zero. */
export function scheduleFigure(figure: string): number {
  if (figure === DASH) return 0;
  if (!NUMBER.test(figure)) throw new Error(`not a figure: ${figure}`);
  return Number(figure.replace(/,/g, ""));
}

function pageLabelOf(text: string, page: number): string {
  const folio = /Page (\d+) of (\d+)/.exec(text);
  return folio ? `schedule page ${folio[1]} of ${folio[2]}` : `PDF page ${page}`;
}

/** Every row and text line of the pages, in order. A line with another count of figures stops the read. */
function readItems(
  ctx: PlaceContext,
  doc: string,
  pages: number[],
  columns: number,
  extraChrome: RegExp[] = [],
  /** Stop after the row whose label matches (footnotes below it are not read). */
  stop?: RegExp,
): Item[] {
  const items: Item[] = [];
  for (const page of pages) {
    const text = ctx.pageText(doc, page);
    const pageLabel = pageLabelOf(text, page);
    let afterBreak = true;
    for (const [i, line] of text.split("\n").entries()) {
      if (line.trim() === "" || [...CHROME, ...extraChrome].some((re) => re.test(line))) {
        afterBreak = true;
        continue;
      }
      const split = splitScheduleLine(line);
      let { label, figures } = split;
      // A label may end in a number ("5195-State-Local Realignment, 1991"): a bare integer with no
      // thousands separator, right after the label, on a line with one figure too many (a row) or
      // with only such numbers (a heading), belongs to the label.
      const bare = (f: string | undefined) => f !== undefined && /^\d{1,4}$/.test(f);
      if (label !== "" && figures.length === columns + 1 && bare(figures[0])) {
        label = `${label} ${figures[0]}`;
        figures = figures.slice(1);
      } else if (label !== "" && figures.length < columns && figures.every(bare)) {
        label = [label, ...figures].join(" ");
        figures = [];
      }
      if (figures.length === 0) items.push({ kind: "text", text: label, afterBreak });
      else if (figures.length === columns) {
        items.push({ kind: "row", label, figures, page, pageLabel, afterBreak });
        if (stop?.test(label)) return items;
      } else
        throw new Error(
          `${doc} p${page} line ${i + 1} has ${figures.length} figures, expected ${columns}: "${line.trim()}"`,
        );
      afterBreak = false;
    }
  }
  return items;
}

/** Each column of `parts` adds up to `total`, within the rounding of the printed figures. */
function addsUp(what: string, parts: ScheduleRow[], total: ScheduleRow): void {
  const slack = (parts.length + 1) / 2 + 1e-6;
  total.figures.forEach((figure, c) => {
    const want = scheduleFigure(figure);
    const sum = parts.reduce((acc, r) => acc + scheduleFigure(itemAt(r.figures, c)), 0);
    if (Math.abs(sum - want) > slack)
      throw new Error(
        `${what}: column ${c + 1} of ${parts.length} rows adds up to ${sum}, "${total.label}" prints ${want}`,
      );
  });
}

const isCaps = (s: string) => /[A-Z]/.test(s) && !/[a-z]/.test(s);

// ---- Schedule 9 ----

export const SCH9_COLUMNS = 15;
/** Budget-year columns of Schedule 9 (0-based): the last of its three years. */
export const SCH9 = {
  generalFund: 10,
  specialFunds: 11,
  bondFunds: 12,
  budgetTotal: 13,
  federalFunds: 14,
} as const;

export interface Schedule9 {
  /** "Totals,0110-Senate" rows, in order. */
  departments: ScheduleRow[];
  /** "TOTALS, TRANSPORTATION" rows, in order. */
  agencies: ScheduleRow[];
  grandTotal: ScheduleRow;
  /** The grand total split into "State Operations", "Local Assistance", "Capital Outlay". */
  categories: ScheduleRow[];
}

const DEPARTMENT_TOTAL = /^Totals, ?\d{4}-\S/;
const AGENCY_TOTAL = /^TOTALS, [A-Z]/;
const CATEGORY = /^(State Operations|Local Assistance|Capital Outlay|Unclassified)$/;

export function readSchedule9(ctx: PlaceContext, doc: string, pages: number[]): Schedule9 {
  const items = readItems(ctx, doc, pages, SCH9_COLUMNS, [
    /^\s*Actual \d{4}-\d{2}\s+Estimated/,
    /^\s*General\s+Special\s+Selected/,
    /^\s*Fund\s+Funds\s+Bond Funds/,
  ]);
  const departments: ScheduleRow[] = [];
  const agencies: ScheduleRow[] = [];
  let inAgency: ScheduleRow[] = [];
  let grandTotal: ScheduleRow | null = null;
  const categories: ScheduleRow[] = [];
  for (const [i, item] of items.entries()) {
    if (item.kind !== "row") continue;
    const prev = items[i - 1];
    const next = items[i + 1];
    let label = item.label;
    // An agency total whose label wraps around its figures: "TOTALS, ENVIRONMENTAL" / figures / "PROTECTION".
    if (label === "") {
      if (prev?.kind !== "text" || !AGENCY_TOTAL.test(prev.text))
        throw new Error(`${doc} p${item.page}: a row of figures with no label`);
      label = prev.text;
    }
    if (grandTotal) {
      if (!CATEGORY.test(label))
        throw new Error(`${doc}: unexpected row after GRAND TOTAL: ${label}`);
      categories.push({ ...item, label });
      continue;
    }
    if (DEPARTMENT_TOTAL.test(label)) {
      const row = { ...item, label };
      departments.push(row);
      inAgency.push(row);
    } else if (AGENCY_TOTAL.test(label)) {
      if (next?.kind === "text" && !next.afterBreak && isCaps(next.text))
        label = `${label} ${next.text}`;
      const row = { ...item, label };
      addsUp(`${doc} ${label}`, inAgency, row);
      agencies.push(row);
      inAgency = [];
    } else if (label === "GRAND TOTAL") {
      grandTotal = { ...item, label };
      if (inAgency.length > 0)
        throw new Error(`${doc}: departments after the last agency total: ${inAgency[0]?.label}`);
      addsUp(`${doc} GRAND TOTAL (agencies)`, agencies, grandTotal);
      addsUp(`${doc} GRAND TOTAL (departments)`, departments, grandTotal);
    }
  }
  if (!grandTotal) throw new Error(`${doc}: no GRAND TOTAL row`);
  if (categories.length === 0) throw new Error(`${doc}: no split of the grand total`);
  addsUp(`${doc} GRAND TOTAL (categories)`, categories, grandTotal);
  return { departments, agencies, grandTotal, categories };
}

// ---- Schedule 8 ----

export const SCH8_COLUMNS = 9;
/** Budget-year columns of Schedule 8 (0-based). */
export const SCH8 = { generalFund: 6, specialFunds: 7, total: 8 } as const;

export interface Schedule8 {
  /** Each revenue source ("4116200-Personal Income Tax"), then "Loans" and "Revenue Transfers". */
  sources: ScheduleRow[];
  /** Major taxes and licenses, each group of minor revenues, then loans and revenue transfers. */
  categories: ScheduleRow[];
  /** "TOTALS, REVENUES, TRANSFERS AND LOANS". */
  grandTotal: ScheduleRow;
}

const SOURCE = /^\d{7}-\S/;
/** How a row's label starts when it is printed on the row's own line. */
const ROW_START = /^(\d{7}-\S|TOTALS, |Totals, |Loans$|Revenue Transfers$)/;
const TRANSFER = /^(Loans|Revenue Transfers)$/;
const GRAND_REVENUE = /^TOTALS, REVENUES, TRANSFERS AND LOANS$/;
/** The revenue categories whose totals are read; the other totals are subtotals of them. */
const REVENUE_CATEGORIES = [
  "MAJOR TAXES AND LICENSES",
  "REGULATORY TAXES AND LICENSES",
  "REVENUE FROM LOCAL AGENCIES",
  "SERVICES TO THE PUBLIC",
  "USE OF PROPERTY AND MONEY",
  "INVESTMENT INCOME",
  "MISCELLANEOUS",
];
const REVENUE_TOTALS = [
  ...REVENUE_CATEGORIES,
  "MINOR REVENUES",
  "REVENUES",
  "TRANSFERS AND LOANS",
  "REVENUES, TRANSFERS AND LOANS",
];
const TOTAL_PREFIX = /^(TOTALS|Totals), /;
const REVENUE_CATEGORY = new RegExp(`^(TOTALS|Totals), (${REVENUE_CATEGORIES.join("|")})$`);

/**
 * Whether `text` continues the label above it. A total's label wraps only into one of the totals
 * the schedule prints ("TOTALS, REVENUE FROM LOCAL" / "AGENCIES"); a heading in capitals right
 * below a total ("SERVICES TO THE PUBLIC") starts the next group instead.
 */
function wraps(label: string, text: string): boolean {
  if (!TOTAL_PREFIX.test(label)) return true;
  const joined = `${label} ${text}`.replace(TOTAL_PREFIX, "");
  return REVENUE_TOTALS.some((name) => name === joined || name.startsWith(`${joined} `));
}

export function readSchedule8(ctx: PlaceContext, doc: string, pages: number[]): Schedule8 {
  const items = readItems(ctx, doc, pages, SCH8_COLUMNS, [
    /^\s*Actuals \d{4}-\d{2}\s+Estimated/,
    /^\s*General\s+Special/,
    /^\s*Sources\s+Fund\s+Funds/,
  ]);
  // A row's label may wrap onto the lines right below it ("4110200-Alcoholic Beverage" /
  // "Excise Tax - Beer and Wine"), or start on the line above its figures ("Revenue Transfers" /
  // figures, or "TOTALS, REVENUES, TRANSFERS AND" / "LOANS  $140,399,605 ..."). Wrapped lines
  // carry no figures and follow without a blank line.
  const startsRow = (label: string) => ROW_START.test(label);
  const prefixOf = new Set<number>();
  items.forEach((item, i) => {
    const next = items[i + 1];
    if (item.kind === "text" && next?.kind === "row" && !next.afterBreak && !startsRow(next.label))
      prefixOf.add(i);
  });
  const rows: ScheduleRow[] = [];
  let last: ScheduleRow | null = null;
  for (const [i, item] of items.entries()) {
    if (item.kind === "row") {
      let label = item.label;
      if (!startsRow(label)) {
        const prev = items[i - 1];
        if (!prefixOf.has(i - 1) || prev?.kind !== "text")
          throw new Error(`${doc} p${item.page}: a row of figures with no label ("${label}")`);
        label = [prev.text, label].filter((x) => x !== "").join(" ");
      }
      last = { label, figures: item.figures, page: item.page, pageLabel: item.pageLabel };
      rows.push(last);
    } else if (prefixOf.has(i)) last = null;
    else if (last && !item.afterBreak && wraps(last.label, item.text))
      last.label = `${last.label} ${item.text}`;
    else last = null;
  }
  const grandTotal = rows.find((r) => GRAND_REVENUE.test(r.label));
  if (!grandTotal) throw new Error(`${doc}: no "TOTALS, REVENUES, TRANSFERS AND LOANS" row`);
  const upTo = rows.slice(0, rows.indexOf(grandTotal));
  const transfers = upTo.filter((r) => TRANSFER.test(r.label));
  const sources = [...upTo.filter((r) => SOURCE.test(r.label)), ...transfers];
  const categories = [...upTo.filter((r) => REVENUE_CATEGORY.test(r.label)), ...transfers];
  const names = categories.map((r) => r.label.replace(TOTAL_PREFIX, ""));
  for (const name of [...REVENUE_CATEGORIES, "Loans", "Revenue Transfers"])
    if (names.filter((n) => n === name).length !== 1)
      throw new Error(
        `${doc}: revenue category ${name} is printed ${names.filter((n) => n === name).length} times`,
      );
  addsUp(`${doc} revenue sources`, sources, grandTotal);
  addsUp(`${doc} revenue categories`, categories, grandTotal);
  return { sources, categories, grandTotal };
}

// ---- Schedule 4 ----

export const SCH4_COLUMNS = 6;
/** Budget-year positions column of Schedule 4 (0-based). */
export const SCH4_POSITIONS = 2;

export interface Schedule4 {
  /** Each agency row; the "SUBTOTAL, ..." rows are left out. */
  agencies: ScheduleRow[];
  grandTotal: ScheduleRow;
}

export function readSchedule4(ctx: PlaceContext, doc: string, page: number): Schedule4 {
  const items = readItems(
    ctx,
    doc,
    [page],
    SCH4_COLUMNS,
    [
      /^\s*Positions\s+Dollars/,
      /^\s*Actuals?\s+Estimated\s+Proposed/,
      /^\s*\d{4}-\d{2}\*?\s+\d{4}-\d{2}/,
    ],
    /^GRAND TOTAL$/,
  );
  const rows = items.filter((i): i is RowItem => i.kind === "row");
  const end = rows.findIndex((r) => r.label === "GRAND TOTAL");
  if (end < 0) throw new Error(`${doc}: no GRAND TOTAL row`);
  const strip = ({ label, figures, page: p, pageLabel }: ScheduleRow): ScheduleRow => ({
    label,
    figures,
    page: p,
    pageLabel,
  });
  const agencies = rows
    .slice(0, end)
    .filter((r) => !r.label.startsWith("SUBTOTAL,"))
    .map(strip);
  const grandTotal = strip(itemAt(rows, end));
  for (const a of agencies)
    if (a.label === "") throw new Error(`${doc}: a row of figures with no label`);
  // Positions are printed to tenths and dollars to thousands; allow half a unit per figure.
  grandTotal.figures.forEach((figure, c) => {
    const slack = ((agencies.length + 1) / 2) * (c < 3 ? 0.1 : 1) + 1e-6;
    const sum = agencies.reduce((acc, r) => acc + scheduleFigure(itemAt(r.figures, c)), 0);
    if (Math.abs(sum - scheduleFigure(figure)) > slack)
      throw new Error(
        `${doc}: Schedule 4 column ${c + 1} adds up to ${sum}, GRAND TOTAL prints ${figure}`,
      );
  });
  return { agencies, grandTotal };
}

// ---- Schedule 1 ----

export interface Schedule1Year {
  /** "Revenues and transfers": reference, General Fund, special funds. */
  revenues: ScheduleRow;
  /** "Expenditures": reference, General Fund, special funds, selected bond funds, total. */
  expenditures: ScheduleRow;
}

/** Schedule 1's rows for one year, from the row group headed with that year ("2026-27"). */
export function readSchedule1(ctx: PlaceContext, doc: string, year: string): Schedule1Year {
  const text = ctx.pageText(doc, 1);
  const lines = text.split("\n");
  const pageLabel = pageLabelOf(text, 1);
  const heads = lines.flatMap((l, i) => (/^\s*\d{4}-\d{2}\s*$/.test(l) ? [i] : []));
  const at = heads.find((i) => lines[i]?.trim() === year);
  if (at === undefined) throw new Error(`${doc}: no row group for ${year}`);
  const end = heads.find((i) => i > at) ?? lines.length;
  const find = (label: RegExp, count: number): ScheduleRow => {
    const found = lines
      .slice(at + 1, end)
      .map(splitScheduleLine)
      .filter((r) => label.test(r.label));
    const row = found[0];
    if (found.length !== 1 || !row)
      throw new Error(`${doc} ${year}: ${found.length} rows match ${label}`);
    if (row.figures.length !== count)
      throw new Error(
        `${doc} ${year}: "${row.label}" has ${row.figures.length} figures, expected ${count}`,
      );
    return { ...row, page: 1, pageLabel };
  };
  const revenues = find(/^Revenues and transfers$/, 3);
  const expenditures = find(/^Expenditures$/, 5);
  const [, gf, sf, bond, total] = expenditures.figures.map(scheduleFigure);
  if (Math.abs((gf ?? 0) + (sf ?? 0) + (bond ?? 0) - (total ?? 0)) > 2)
    throw new Error(`${doc} ${year}: expenditures do not add up to the expenditure total`);
  return { revenues, expenditures };
}

/** The schedule's title as printed on its first line ("SCHEDULE 9 AT 2026 BUDGET ACT"), footnote mark dropped. */
export function scheduleTitle(ctx: PlaceContext, doc: string): string {
  const line = ctx
    .pageText(doc, 1)
    .split("\n")
    .find((l) => /^\s*SCHEDULE \d+[A-Z]?\b/i.test(l));
  if (!line) throw new Error(`${doc}: no schedule title`);
  return line
    .trim()
    .replace(/\s+/g, " ")
    .replace(/ \d\/$/, "");
}

/**
 * The stage a schedule's edition is, from its title: "AT 2026-27 GOVERNOR'S BUDGET" is the
 * proposal, "AT 2026 BUDGET ACT" the enacted budget. Column headers ("Estimated 2026-27") are the
 * same in both editions and never decide the stage.
 */
export function editionStage(title: string): "proposed" | "adopted" {
  if (/^SCHEDULE \d+[A-Z]? AT (19|20)\d{2}-\d{2} GOVERNOR'S BUDGET$/.test(title)) return "proposed";
  if (/^SCHEDULE \d+[A-Z]? AT (19|20)\d{2} BUDGET ACT$/.test(title)) return "adopted";
  throw new Error(`not a Governor's Budget or Budget Act schedule: "${title}"`);
}

/** Throws unless page 1 of the schedule prints `header` (a column header the place file relies on). */
export function requireHeader(ctx: PlaceContext, doc: string, header: RegExp): void {
  if (!header.test(ctx.pageText(doc, 1).replace(/[ \t]+/g, " ")))
    throw new Error(`${doc}: column header ${header} not printed`);
}
