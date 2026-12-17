// Readers for Idaho's budget summaries.
//
// - The Legislative Services Office's Legislative Fiscal Report (LFR), "FY <year> Appropriation by
//   Fund Source by Agency": one page, agencies grouped under six functional areas ("1 Education"),
//   each area closed by a subtotal ("Total Education"), then "Statewide Total"; five figures a row
//   (FTP, General, Dedicated, Federal, Total). Read with the shared layout reader.
// - The LFR's "General Fund Revenue Collections and Estimates": revenue by source, five figures a
//   row (actual, then the January forecast and the forecast "With Law Changes" for two years), with
//   group headings ("Product Taxes") and their subtotals ("Total Product Taxes").
// - The Division of Financial Management's Executive Budget, Section C, "Agency Summary by Fund":
//   each agency's name on a line of its own, one line per fund type (General, Dedicated, Federal,
//   and in FY 2022 Other) and a "Total" line, six figures a line (FY <y-2> Approp and Actual,
//   FY <y-1> Approp and Estimate, FY <y> Request and Gov Rec); the last block is "Statewide Totals".
//   Page headers and footers repeat on every page. A block may run onto the next page.
import { figureValue } from "../lib/layout.ts";
import type { PlaceContext } from "../lib/place.ts";

/** A printed figure: "1,234", "$1,234", "(1,234)", "12.50", or a dash for none. */
const FIGURE = /^\$?\(?\$?\d[\d,]*(\.\d+)?\)?$|^[-–—]$/;

export interface PrintedRow {
  label: string;
  figures: string[];
  page: number;
  /** 1-based line within the page text. */
  line: number;
}

/** Split a line into its label and the run of figures that ends it (a lone "$" is dropped). */
export function splitRow(text: string): { label: string; figures: string[] } {
  const words = text
    .trim()
    .split(/\s+/)
    .filter((w) => w !== "$" && w !== "");
  let first = words.length;
  while (first > 0 && FIGURE.test(words[first - 1] ?? "")) first--;
  return { label: words.slice(0, first).join(" "), figures: words.slice(first) };
}

/**
 * The value of a printed figure, or null for a dash. A figure cut off where the PDF's column ends
 * ("10,468,298,": FY 2022's statewide total) is refused, never read as a smaller number.
 */
export function amountOf(figure: string): number | null {
  const text = figure.replace(/\$/g, "");
  if (/,\)?$/.test(text) || /,\d{1,2}(\D|$)/.test(text) || /,\d{4,}/.test(text))
    throw new Error(`figure "${figure}" is cut off or misprinted`);
  return figureValue(text);
}

// ---------------------------------------------------------------------------------------------
// Executive Budget, Section C: Agency Summary by Fund

export interface AgencyBlock {
  /** The agency's name as printed (wrapped lines joined with one space). */
  name: string;
  /** Fund type lines ("General", "Dedicated", "Federal", "Other"), in print order. */
  funds: PrintedRow[];
  /** The "Total" line; null when the block prints none. */
  total: PrintedRow | null;
}

const FUND_TYPES = /^(General|Dedicated|Federal|Other)$/;
/** Lines that are page furniture, not an agency's name. */
const FURNITURE =
  /^(-+\s*)+$|^Statewide (Summary )?Reports?\b|^Agency Summary( by Fund)?$|^Full.Time Positions$|^Budget Summary\b|^Agency Name\b|^Fund Type\b|^FY \d{4}\b|^(Approp|Actual|Estimate|Request|Gov Rec)\b|Section C\s*-\s*\d+|Executive Budget$|^\d+$/;

/**
 * Every agency block of an "Agency Summary by Fund" report, read from pages `first` to `last`.
 * Each fund and total line must print exactly six figures; any other line with figures stops the
 * reader, so nothing is skipped silently.
 */
export function readAgencySummaryByFund(
  ctx: PlaceContext,
  doc: string,
  first: number,
  last: number,
): AgencyBlock[] {
  const blocks: AgencyBlock[] = [];
  let name: string[] = [];
  let open: AgencyBlock | null = null;
  for (let page = first; page <= last; page++) {
    const lines = ctx.pageText(doc, page).split("\n");
    /** Where the last column ("Gov Rec") ends on this page, from the first full row. */
    let lastColumnEnd: number | null = null;
    const isLastColumn = (raw: string) =>
      lastColumnEnd !== null && Math.abs(raw.trimEnd().length - lastColumnEnd) <= 4;
    for (const [i, raw] of lines.entries()) {
      const text = raw.trim();
      if (text === "") continue;
      const { label, figures } = splitRow(text);
      if (figures.length === 0) {
        if (FURNITURE.test(text)) continue;
        if (open) {
          // A block with no total line ends at the next name (never seen; refused).
          throw new Error(`${doc} p${page}: "${text}" follows ${open.name} before its Total line`);
        }
        name.push(text);
        continue;
      }
      if (FURNITURE.test(text) && !FUND_TYPES.test(label) && label !== "Total") continue;
      // FY 2023 wraps a few wide figures of the earlier columns onto lines of their own
      // ("1,091,283,20" over "0"). Such a fragment is passed over only if it is not in the last
      // column, and the row it belongs to is then read for its last column only (below).
      if (label === "") {
        if (isLastColumn(raw))
          throw new Error(`${doc} p${page} line ${i + 1}: a figure wraps in the last column`);
        continue;
      }
      let row: PrintedRow;
      if (figures.length === 6) {
        lastColumnEnd ??= raw.trimEnd().length;
        row = { label, figures, page, line: i + 1 };
      } else if (figures.length > 0 && figures.length < 6 && isLastColumn(raw)) {
        // A row whose earlier figure wrapped away: only its last figure can be placed.
        row = {
          label,
          figures: [...Array<string>(6 - figures.length).fill("?"), ...figures],
          page,
          line: i + 1,
        };
      } else {
        throw new Error(`${doc} p${page} line ${i + 1}: "${text}" has ${figures.length} figures`);
      }
      if (FUND_TYPES.test(label)) {
        if (!open) {
          if (name.length === 0) throw new Error(`${doc} p${page}: fund line with no agency`);
          open = { name: name.join(" "), funds: [], total: null };
          name = [];
        }
        open.funds.push(row);
      } else if (label === "Total") {
        if (!open) throw new Error(`${doc} p${page}: Total line with no agency`);
        open.total = row;
        blocks.push(open);
        open = null;
      } else {
        throw new Error(`${doc} p${page} line ${i + 1}: unexpected row "${text}"`);
      }
    }
  }
  if (open) {
    // The statewide block of FY 2022 ends with a Total line too; a block left open is an error.
    throw new Error(`${doc}: block ${open.name} has no Total line`);
  }
  return blocks;
}

/** The agency's printed name without the agency number some editions print ("100 - Senate"). */
export function agencyName(printed: string): string {
  return printed.replace(/^\d{3}\s*-\s*/, "");
}

// ---------------------------------------------------------------------------------------------
// LFR: General Fund Revenue Collections and Estimates

export interface RevenueTable {
  rows: PrintedRow[];
  total: PrintedRow;
}

/**
 * The revenue sources of the LFR's revenue table: every row that prints five figures, from the
 * line under "REVENUE SOURCE" to "TOTAL REVENUES". Group headings print no figures; their
 * subtotals ("Total Product Taxes", "Total Miscellaneous Revenue") are left out because their
 * parts are read. A source that prints a single zero (a tax repealed, "Cigarette Tax 0") is left
 * out: it has no budget in the year. Any other short row stops the reader.
 */
export function readRevenueTable(ctx: PlaceContext, doc: string, page: number): RevenueTable {
  const lines = ctx.pageText(doc, page).split("\n");
  const start = lines.findIndex((l) => /^\s*REVENUE SOURCE\b/.test(l));
  if (start < 0) throw new Error(`${doc} p${page}: no REVENUE SOURCE header`);
  const rows: PrintedRow[] = [];
  /** Where the last column's figures end, from the first row that prints every column. */
  let lastColumnEnd: number | null = null;
  for (let i = start + 1; i < lines.length; i++) {
    const text = (lines[i] ?? "").trim();
    if (text === "" || /^[—–-]+(\s+[—–-]+)*$/.test(text)) continue;
    const { label, figures } = splitRow(text);
    if (figures.length === 0) continue; // a group heading
    if (/^TOTAL REVENUES\*?$/.test(label)) {
      if (figures.length !== 5) throw new Error(`${doc} p${page}: total row has ${figures.length}`);
      return { rows, total: { label, figures, page, line: i + 1 } };
    }
    // Subtotals of the rows above them ("Total Product Taxes", and in 2023 "Total Sales Tax").
    if (/^Total (Product Taxes|Miscellaneous Revenue|Sales Tax)$/.test(label)) continue;
    const end = (lines[i] ?? "").trimEnd().length;
    if (figures.length !== 5) {
      // A source printing only some columns ("Cigarette Tax 1,288,100 ... 0 ... 0", a tax
      // repealed; "H1-2022 Extraordinary Session" and 2025's "Plus (minus) for Legislative
      // Adopted Number", forecast columns only). Its budget-year figure
      // is the last one only if it ends where the last column ends; a blank there means no budget
      // in the year, and the row is left out. Columns are about 18 characters apart, and pdftotext
      // may shift a row by a few.
      const aligned = lastColumnEnd !== null && Math.abs(end - lastColumnEnd) <= 6;
      if (!aligned) continue;
      const padded = [...Array<string>(5 - figures.length).fill("-"), ...figures];
      rows.push({ label, figures: padded, page, line: i + 1 });
      continue;
    }
    lastColumnEnd ??= end;
    rows.push({ label, figures, page, line: i + 1 });
  }
  throw new Error(`${doc} p${page}: no TOTAL REVENUES row`);
}

/** The printed page label of an LFR page, from its footer ("2026 Idaho Legislative Fiscal Report 37 ..."). */
export function lfrFolio(ctx: PlaceContext, doc: string, page: number): string {
  const footer = ctx
    .pageText(doc, page)
    .split("\n")
    .filter((l) => l.trim() !== "")
    .at(-1);
  const m = footer?.match(/Legislative Fiscal Report\s+(\d+)\s+Statewide/);
  if (!m) throw new Error(`${doc} p${page}: no LFR folio in "${footer?.trim()}"`);
  return `printed page ${m[1]} (Statewide Reports)`;
}

/** The folio of an Executive Budget page ("Section A - 14"). */
export function ebFolio(ctx: PlaceContext, doc: string, page: number): string {
  const text = ctx.pageText(doc, page);
  const m = /Section ([ABC])\s*-\s*(\d+)/.exec(text);
  if (m) return `printed page ${m[1]}-${m[2]}`;
  // The FY 2025 edition prints a bare number between its footer's words.
  const bare =
    /(?:Budget Summary|Statewide Reports|Agency Summary)\s+(\d+)\s+FY \d{4} Executive Budget/.exec(
      text,
    );
  if (bare) return `printed page ${bare[1]}`;
  return `PDF page ${page}`;
}
