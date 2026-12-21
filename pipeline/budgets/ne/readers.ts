// Readers for Nebraska's budget documents. Each reads pdftotext -layout text of one or more pages
// and returns the rows a table prints, with the page each row is on, so the place file (./31.ts)
// can give every figure a receipt. Nothing here decides which column or table a figure comes
// from: the place file does.
//
// - The Legislative Fiscal Office's (LFO) biennial budget report, "As Enacted":
//   - readTypedTable: General Fund appropriations by agency, one row per agency and type (Oper,
//     Aid, Const, Total), and the summary rows OPERATIONS, STATE AID, CONSTRUCTION and TOTAL
//     GENERAL FUNDS.
//   - readBlockTable: appropriations by agency, all funds, one block per agency (Gen, Cash, Fed,
//     Rev and Total rows, the agency's name printed down the left of the block), and the STATE
//     TOTALS block.
//   - readRevenueRow: a row of the "Actual and Projected General Fund Revenues" table, which
//     prints fiscal years as rows and revenue sources as columns.
// - The Governor's budget (the Department of Administrative Services' State Budget Division):
//   - readGovernorTable: General Funds or All Funds by agency, seven figure columns.
//   - readStatusRow: one row of the General Fund Financial Status.
import { figureValue } from "../lib/layout.ts";
import { capture, must, oneOf } from "../../../shared/must.ts";

/** A printed figure: "1,234", "(1,234)", "-1.5%", "0", or a dash; "na" where a percent is undefined. */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?%?|[-–—]|na)$/;
const MONEY = /^\(?-?\d[\d,]*\)?$/;
/** A fiscal-year label in a column header: "FY2025-26", "FY 2025-26", "FY 2023‐24" (U+2010). */
export const FY_HEADER = /FY ?\d{4}[-‐]\d{2}/g;

export interface Token {
  text: string;
  start: number;
  end: number;
}

/**
 * The words of a line, with where each starts and ends. Figures the layout prints without a space
 * between them ("2.2%(49,157,061)", "0.7%160,833,151", "(3,112,000)-100.0%") are split apart: a
 * percent or a closing parenthesis ends a figure.
 */
export function tokens(line: string): Token[] {
  const out: Token[] = [];
  for (const m of line.matchAll(/\S+/g)) {
    let at = m.index;
    for (const part of m[0].split(/(?<=%)(?=[\d(-])|(?<=\))(?=[-\d(])/)) {
      out.push({ text: part, start: at, end: at + part.length });
      at += part.length;
    }
  }
  return out;
}

const isFigure = (t: string) => FIGURE.test(t.replace(/\$/g, ""));

/** A figure as a number (a dash is 0, as the books print a dash for none). */
export function amountOf(figure: string): number {
  if (figure === "na") throw new Error(`"na" is not an amount`);
  return figureValue(figure.replace(/\$/g, "")) ?? 0;
}

/** The page's printed folio: "Page | 69", "Page 108", or a bare number on the last line. */
export function folio(text: string, page: number): string {
  const lines = text.split("\n").filter((l) => l.trim() !== "");
  const last = (lines.at(-1) ?? "").trim();
  const m = /Page\s*\|?\s*(\d+)$/.exec(last) ?? /^(\d{1,3})$/.exec(last);
  return m?.[1] ? `printed page ${m[1]}` : `PDF page ${page}`;
}

/**
 * The end offsets of the fiscal-year labels in the page's column header (the first line printing
 * at least three of them), for finding a figure under its header when a row leaves a column blank.
 */
export function headerEnds(text: string): number[] | null {
  for (const line of text.split("\n")) {
    const ends = [...line.matchAll(FY_HEADER)].map((m) => m.index + m[0].length);
    if (ends.length >= 3) return ends;
  }
  return null;
}

/**
 * The figures of the wanted columns of a row. A row printing every column is read by position in
 * the row; a row that leaves some blank (a new appropriation with no prior year) is read by where
 * each figure ends, under its column's fiscal-year label (`under`, indexes into the header's
 * labels); a blank column is null. Throws when a figure cannot be placed.
 */
export function pickColumns(
  figures: Token[],
  spec: { count: number; wanted: number[]; under: number[]; ends: number[] | null },
  where: string,
): (string | null)[] {
  if (figures.length === spec.count) return spec.wanted.map((i) => figures[i]?.text ?? null);
  if (!spec.ends) throw new Error(`${where}: ${figures.length} figures and no column header`);
  const ends = spec.ends;
  return spec.under.map((h) => {
    const at = ends[h];
    if (at === undefined) throw new Error(`${where}: the header has no column ${h}`);
    // Figures are right-aligned a character or three past the end of the label above them.
    const near = figures.filter((f) => f.end >= at - 2 && f.end <= at + 5);
    if (near.length > 1) throw new Error(`${where}: two figures under column ${h}`);
    const f = near[0];
    if (f && !MONEY.test(f.text)) throw new Error(`${where}: "${f.text}" under column ${h}`);
    return f ? f.text : null;
  });
}

// ---- LFO: General Fund appropriations by agency and type ----

export interface TypedRow {
  /** The agency number as printed ("03"), null for construction and summary rows. */
  number: string | null;
  /** The row label as printed, without the type: "#03 Legislative Council", "Construction-Total". */
  label: string;
  type: "Oper" | "Aid" | "Const" | "Total" | "Summary";
  values: (string | null)[];
  page: number;
}

export interface TypedTableSpec {
  /** How many figures a full row prints after the type. */
  count: number;
  /** The wanted columns, by position among a full row's figures. */
  wanted: number[];
  /** The same columns, as indexes into the header line's fiscal-year labels. */
  under: number[];
}

const TYPED_AGENCY = /^\s*(#\s?)?(\d{2,3})\s+(.+?)\s+(Oper|Aid|Const|Total)\s+(\S.*)$/;
const TYPED_CONSTRUCTION = /^\s*(Construction-(?:Reaffirm|New|Total))\s+(Const|Total)\s+(\S.*)$/;
const TYPED_SUMMARY = /^\s*(OPERATIONS|STATE AID|CONSTRUCTION|TOTAL GENERAL FUNDS)\s+(\S.*)$/;

function figuresAfter(line: string, from: number): Token[] {
  return tokens(line).filter((t) => t.start >= from && isFigure(t.text));
}

/** Every agency, construction and summary row of the General Fund table on the given pages. */
export function readTypedTable(
  pages: { page: number; text: string }[],
  spec: TypedTableSpec,
): TypedRow[] {
  const rows: TypedRow[] = [];
  for (const { page, text } of pages) {
    const ends = headerEnds(text);
    for (const line of text.split("\n")) {
      const where = `p${page} "${line.trim()}"`;
      const read = (from: number) =>
        pickColumns(figuresAfter(line, from), { ...spec, ends }, where);
      const a = TYPED_AGENCY.exec(line);
      if (a) {
        const from = line.length - (a[5]?.length ?? 0);
        rows.push({
          number: a[2] ?? null,
          label: `${a[1] ?? ""}${a[2]} ${(a[3] ?? "").trim()}`,
          type: a[4] as TypedRow["type"],
          values: read(from),
          page,
        });
        continue;
      }
      const c = TYPED_CONSTRUCTION.exec(line);
      if (c) {
        rows.push({
          number: null,
          label: c[1] ?? "",
          type: c[2] as TypedRow["type"],
          values: read(line.length - (c[3]?.length ?? 0)),
          page,
        });
        continue;
      }
      const s = TYPED_SUMMARY.exec(line);
      if (s) {
        rows.push({
          number: null,
          label: s[1] ?? "",
          type: "Summary",
          values: read(line.length - (s[2]?.length ?? 0)),
          page,
        });
      }
    }
  }
  return rows;
}

// ---- LFO: appropriations by agency, all funds (one block per agency) ----

const FUND_ROWS = ["Gen", "Cash", "Fed", "Rev", "Total"] as const;
type FundRow = (typeof FUND_ROWS)[number];

export interface Block {
  /** The agency number as printed ("3"), null for STATE TOTALS. */
  number: string | null;
  /** The label as printed, the lines of the name joined with one space: "3 Legislative Council". */
  label: string;
  rows: Partial<Record<FundRow, { values: (string | null)[]; page: number }>>;
  page: number;
}

const FUND_ROW = /^(.*?)\s(Gen|Cash|Fed|Rev|Total)\s+(?=[\d(-])/;

/**
 * Every block of the all-funds table on the given pages. A block opens at its first fund row and
 * closes at its Total row; the text left of the fund column on its rows is the agency's number and
 * name, and a short line of text immediately above the first row (a name printed above its
 * number, "Lt.") belongs to it too. A block left open at the end of a page stops the reader.
 */
export function readBlockTable(
  pages: { page: number; text: string }[],
  spec: TypedTableSpec,
): Block[] {
  const blocks: Block[] = [];
  for (const { page, text } of pages) {
    const ends = headerEnds(text);
    const lines = text.split("\n");
    let open: { parts: string[]; rows: Block["rows"] } | null = null;
    for (const [i, line] of lines.entries()) {
      const m = FUND_ROW.exec(line);
      if (!m) {
        if (open && line.trim() !== "" && !/^[\s_]+$/.test(line)) {
          // A name line inside a block, with no figures ("Commission").
          if (/\d/.test(line))
            throw new Error(`p${page}: unexpected line in a block: "${line.trim()}"`);
          open.parts.push(line.trim());
        }
        continue;
      }
      const prefix = (m[1] ?? "").trim();
      const fund = oneOf(capture(m, 2), FUND_ROWS, "a fund row");
      const where = `p${page} "${line.trim()}"`;
      if (!open) {
        if (fund === "Total") throw new Error(`${where}: a Total row outside a block`);
        open = { parts: [], rows: {} };
        const above = (lines[i - 1] ?? "").trim();
        if (above !== "" && !/\d/.test(above) && above.length <= 20 && !/^[%\s]+$/.test(above))
          open.parts.push(above);
      }
      if (prefix !== "") open.parts.push(prefix);
      if (open.rows[fund]) throw new Error(`${where}: a second ${fund} row in one block`);
      const values = pickColumns(figuresAfter(line, m[0].length), { ...spec, ends }, where);
      open.rows[fund] = { values, page };
      if (fund === "Total") {
        const label = open.parts.join(" ").replace(/\s+/g, " ");
        // The number may follow a name line printed above it ("Lt. 8 Governor").
        const num = label.split(" ").find((w) => /^\d{1,3}$/.test(w));
        blocks.push({ number: num ?? null, label, rows: open.rows, page });
        open = null;
      }
    }
    if (open) throw new Error(`p${page}: a block runs past the end of the page`);
  }
  return blocks;
}

// ---- revenue: one fiscal year's row of a table with years as rows ----

/** The first `count` figures on the one line that opens with `row` ("FY 2025-26 NEFAB+bills"). */
export function readRevenueRow(text: string, row: string, count: number): string[] {
  const lines = text.split("\n").filter((l) => l.trim().startsWith(row));
  const line = lines[0];
  if (lines.length !== 1 || line === undefined)
    throw new Error(`${lines.length} lines open with "${row}", expected 1`);
  const rest = line.trim().slice(row.length);
  const figures = tokens(rest).map((t) => t.text);
  if (!figures.slice(0, count).every((f) => MONEY.test(f)))
    throw new Error(`"${row}": the first ${count} words are not all figures: ${rest.trim()}`);
  return figures.slice(0, count);
}

// ---- the Governor's tables ----

export interface GovernorRow {
  /** "003", null for the total row. */
  number: string | null;
  /** As printed, number included: "003 Legislative Council". */
  label: string;
  /** The seven columns; null where the row leaves a column blank. */
  figures: (string | null)[];
  page: number;
}

const GOVERNOR_COLUMNS = 7;

/** A line's label and its trailing figures, with where each figure ends. */
function splitRow(line: string): { label: string; figures: Token[] } {
  const all = tokens(line);
  const figures: Token[] = [];
  while (all.length > 0 && isFigure((all.at(-1)?.text ?? "").replace(/^\$/, ""))) {
    const t = must(all.pop(), "an item of all");
    figures.unshift({ ...t, text: t.text.replace(/^\$/, "") });
  }
  return { label: all.map((t) => t.text).join(" "), figures };
}

/**
 * The agency rows and the total row of the Governor's General Funds or All Funds table: each row
 * is the agency number, its name and seven figures (two years of actual expenditures, the current
 * appropriation, and the agency request and Governor's recommendation for each budget year). A
 * row that leaves a column blank is placed by where its figures end, against where the page's full
 * rows end each column.
 */
export function readGovernorTable(
  pages: { page: number; text: string }[],
  total: RegExp,
): { rows: GovernorRow[]; total: GovernorRow } {
  const rows: GovernorRow[] = [];
  let found: GovernorRow | null = null;
  for (const { page, text } of pages) {
    const split = text.split("\n").map((line) => ({ line, ...splitRow(line) }));
    const full = split.filter(
      (s) => /^\d{3}\s+\S/.test(s.label) && s.figures.length === GOVERNOR_COLUMNS,
    );
    // Each column's usual right edge on this page (the median over the full rows).
    const edges = Array.from({ length: GOVERNOR_COLUMNS }, (_, c) => {
      const ends = full.map((s) => s.figures[c]?.end ?? 0).sort((a, b) => a - b);
      return ends[Math.floor(ends.length / 2)] ?? 0;
    });
    const place = (s: (typeof split)[number]): (string | null)[] => {
      if (s.figures.length === GOVERNOR_COLUMNS) return s.figures.map((f) => f.text);
      const where = `p${page} "${s.line.trim()}"`;
      if (full.length < 3)
        throw new Error(`${where}: a short row and too few full rows to place it`);
      const out: (string | null)[] = Array.from({ length: GOVERNOR_COLUMNS }, () => null);
      for (const f of s.figures) {
        const c = edges.findIndex((e) => Math.abs(e - f.end) <= 3);
        if (c < 0 || out[c] !== null) throw new Error(`${where}: cannot place "${f.text}"`);
        out[c] = f.text;
      }
      return out;
    };
    for (const s of split) {
      const agency = /^(\d{3})\s+\S/.exec(s.label);
      if (agency && s.figures.length > 0) {
        rows.push({ number: agency[1] ?? null, label: s.label, figures: place(s), page });
      } else if (total.test(s.label)) {
        if (s.figures.length !== GOVERNOR_COLUMNS)
          throw new Error(`p${page} total row: ${s.figures.length} figures`);
        if (found) throw new Error(`p${page}: a second total row`);
        found = { number: null, label: s.label, figures: place(s), page };
      }
    }
  }
  if (!found) throw new Error(`no total row ${total}`);
  return { rows, total: found };
}

/** The figures of the one line of the General Fund Financial Status whose label matches `row`. */
export function readStatusRow(text: string, row: RegExp): { label: string; figures: string[] } {
  const lines = text.split("\n").filter((l) => row.test(l));
  const line = lines[0];
  if (lines.length !== 1 || line === undefined)
    throw new Error(`${lines.length} lines match ${row}, expected 1`);
  const words = tokens(line).map((t) => t.text.replace(/^\$/, ""));
  const figures: string[] = [];
  while (words.length > 0 && isFigure(words.at(-1) ?? ""))
    figures.unshift(must(words.pop(), "an item of words"));
  // The row's number ("8") opens the line; the label is the rest.
  const label = words.join(" ").replace(/^\d+[a-z]?\s+/, "");
  return { label, figures };
}

// ---- the stage of a document, from its edition ----

/**
 * The stage a document's own edition names, read from its first pages: the LFO's report "As
 * Enacted in the ... Legislature" is the adopted budget; the Governor's executive budget (its
 * recommendations) is the proposal. Anything else, or both, is refused.
 */
export function editionStage(text: string): "proposed" | "adopted" {
  const flat = text.replace(/\s+/g, " ");
  const adopted = /As Enacted in the \d{3}(st|nd|rd|th) Legislature/i.test(flat);
  // The Governor's tables head their budget-year columns "Governor's" over "Recommendation".
  const proposed =
    /Executive Budget/i.test(flat) || (/Governor['’]s/i.test(flat) && /Recommendation/i.test(flat));
  if (adopted === proposed) throw new Error("the document's edition names no stage, or both");
  return adopted ? "adopted" : "proposed";
}
