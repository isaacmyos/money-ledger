// Readers for Kentucky's budget summary pages (Office of State Budget Director, OSBD). OSBD prints
// the same summaries in the Governor's Executive Budget and in the enacted Budget of the
// Commonwealth: a "General Fund Summary" (resources, appropriations by branch, balance) and the
// "Commonwealth of Kentucky" and "Executive Branch" summaries (source of funds; expenditures by
// class, by fund source and by unit). Each is a grid of figures under column headers such as
// "Enacted" over "FY 2027".
//
// The pdftotext -layout text of these pages has a few habits this reader deals with, and nothing
// else: stray marks left by the publishing software ("S", "SSS", "FY4_Detail_ExpByU", a "P" glued
// to "PEXPENDITURES", a dash glyph "—" between figures), figures that wrap onto the following lines
// (the 2026-2028 Commonwealth summary), labels that wrap onto a line with no figures ("Education and
// Workforce" / "Development"), and rows that leave the earlier columns blank. Blank cells are
// placed by where each figure ends, against the columns of the rows that print every figure.
import { figureValue } from "../lib/layout.ts";
import type { PlaceContext } from "../lib/place.ts";

/** Marks the publishing software leaves among the words of a line; never part of a label or figure. */
const JUNK = /^(S+|—|–|FY\d_Detail_\w+)$/;
/**
 * A printed figure: "1,234", "(1,234)", "-12,370,000", "0", or a lone dash for none. Every amount in
 * these summaries has thousands separators, so a bare year ("FY 2026") is never read as a figure.
 */
const FIGURE = /^(\(?-?\d{1,3}(,\d{3})+\)?|0|-)$/;

export interface Word {
  text: string;
  /** Character offset just past the word's end on its line. */
  end: number;
}

/** The words of a line with their end offsets, junk marks dropped and dash glyphs split off. */
export function wordsOf(line: string): Word[] {
  const out: Word[] = [];
  for (const m of line.matchAll(/\S+/g)) {
    const start = m.index;
    // "—12,007,179,600" and "10,418,739,873—": the dash glyph is a mark, not a sign.
    for (const part of m[0].split(/(?=—)|(?<=—)/)) {
      const offset = start + m[0].indexOf(part);
      if (part === "" || JUNK.test(part)) continue;
      out.push({ text: part, end: offset + part.length });
    }
  }
  return out;
}

export interface Row {
  label: string;
  /** Figures as printed with where each ends; a row may wrap onto later lines. */
  figures: Word[];
  /** The page the row's label is printed on (1-based PDF index). */
  page: number;
  /** Whether the figures came from more than one line. */
  wrapped: boolean;
}

/** Split a line into its label and the run of figures that ends it. */
export function splitLine(line: string): { label: string; figures: Word[] } {
  const words = wordsOf(line);
  let first = words.length;
  while (first > 0 && FIGURE.test(words[first - 1]?.text ?? "")) first--;
  const rest = words.slice(first);
  return {
    label: words
      .slice(0, first)
      .map((w) => w.text)
      .join(" "),
    figures: rest,
  };
}

/** Column headers as printed: the stage words over each "FY 20xx", joined ("Enacted FY 2027"). */
export interface Columns {
  labels: string[];
  /** Where each column's "FY 20xx" ends on the header line. */
  ends: number[];
}

const STAGE_HEADER = /^(Actual|Revised|Enacted|Recommended|Requested)$/;

/** The column headers of a summary page: the line of "FY 20xx" and the stage words above it. */
export function readColumns(text: string): Columns {
  const lines = text.split("\n");
  // The year line holds only "FY 20xx" (some pages print "RESOURCES" at its left).
  const yearAt = lines.findIndex((l) => /^\s*(RESOURCES\s+)?FY 20\d\d(\s+FY 20\d\d)*\s*$/.test(l));
  if (yearAt < 0) throw new Error("no line of FY 20xx column headers");
  const yearLine = lines[yearAt] ?? "";
  const years = [...yearLine.matchAll(/FY 20\d\d/g)].map((m) => ({
    text: m[0],
    end: m.index + m[0].length,
  }));
  let stageAt = yearAt - 1;
  while (stageAt >= 0 && (lines[stageAt] ?? "").trim() === "") stageAt--;
  const stageWords = wordsOf(lines[stageAt] ?? "").filter((w) => STAGE_HEADER.test(w.text));
  const stageLine = wordsOf(lines[stageAt] ?? "");
  if (stageLine.length !== stageWords.length)
    throw new Error(`the line above the years is not a line of stage words: "${lines[stageAt]}"`);
  // Each stage word belongs to the year whose end is nearest its own (headers are right-aligned).
  const labels = years.map((y) => y.text);
  const taken = new Set<number>();
  for (const w of stageWords) {
    let best = -1;
    for (const [i, y] of years.entries())
      if (best < 0 || Math.abs(y.end - w.end) < Math.abs((years[best]?.end ?? 0) - w.end)) best = i;
    const y = years[best];
    if (!y || Math.abs(y.end - w.end) > 6 || taken.has(best))
      throw new Error(`stage word "${w.text}" sits over no single year column`);
    taken.add(best);
    labels[best] = `${w.text} ${y.text}`;
  }
  return { labels, ends: years.map((y) => y.end) };
}

/** The index of the column `FY <fy>` headed with `stageWord` (or with no stage word at all). */
export function columnIndex(columns: Columns, fy: number, stageWord: string): number {
  const matches = columns.labels
    .map((label, i) => ({ label, i }))
    .filter(({ label }) => label === `${stageWord} FY ${fy}` || label === `FY ${fy}`);
  const only = matches[0];
  if (matches.length !== 1 || !only)
    throw new Error(`no single "${stageWord} FY ${fy}" column among ${columns.labels.join(", ")}`);
  return only.i;
}

/**
 * The rows of one section of a summary ("EXPENDITURES BY UNIT"), from its header line to its total
 * row, over one or more pages (a header repeated at the top of the next page is passed over).
 */
export function readSection(
  pages: { page: number; text: string }[],
  header: RegExp,
  total: RegExp,
): Row[] {
  const rows: Row[] = [];
  let started = false;
  for (const { page, text } of pages) {
    for (const line of text.split("\n")) {
      if (line.trim() === "") continue;
      if (header.test(line.trim())) {
        if (started && rows.length === 0) continue;
        started = true;
        continue;
      }
      if (!started) continue;
      const { label, figures } = splitLine(line);
      const prev = rows.at(-1);
      if (label === "" && figures.length === 0) continue;
      // The page's folio, alone on its line.
      if (figures.length === 0 && /^(\d{1,4}|[ivx]{1,5})$/.test(label)) continue;
      if (label === "") {
        // Figures wrapped onto their own line belong to the row above.
        if (!prev) throw new Error(`figures with no row above: "${line.trim()}"`);
        prev.figures.push(...figures);
        prev.wrapped = true;
        continue;
      }
      if (figures.length === 0) {
        // A label with no figures: the header's second line ("SOURCE") before any row, or the
        // rest of the label above ("Education and Workforce" / "Development").
        if (prev) prev.label = `${prev.label} ${label}`;
        continue;
      }
      rows.push({ label, figures, page, wrapped: false });
      if (total.test(label)) return rows;
    }
  }
  throw new Error(`no total row ${total} after ${header}`);
}

/**
 * Each row's figure for every column, null where the row prints nothing there. A row printing every
 * column is read in order; a shorter row is placed by where its figures end, against the columns of
 * the section's full rows (or the header's, when no row is full).
 */
export function placeFigures(rows: Row[], columns: Columns): (number | null)[][] {
  const n = columns.labels.length;
  const full = rows.filter((r) => r.figures.length === n && !r.wrapped);
  const ends = columns.labels.map((_, i) => {
    if (full.length === 0) return columns.ends[i] ?? 0;
    const sorted = full.map((r) => r.figures[i]?.end ?? 0).sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)] ?? 0;
  });
  return rows.map((r) => {
    if (r.figures.length > n)
      throw new Error(`"${r.label}" has ${r.figures.length} figures, expected ${n}`);
    if (r.figures.length === n) return r.figures.map((f) => figureValue(f.text));
    if (r.wrapped) throw new Error(`"${r.label}" wraps and leaves columns blank`);
    const out: (number | null)[] = new Array<number | null>(n).fill(null);
    const used = new Set<number>();
    for (const f of r.figures) {
      let best = 0;
      for (let i = 1; i < n; i++)
        if (Math.abs((ends[i] ?? 0) - f.end) < Math.abs((ends[best] ?? 0) - f.end)) best = i;
      if (Math.abs((ends[best] ?? 0) - f.end) > 4 || used.has(best))
        throw new Error(`"${r.label}": figure ${f.text} is under no single column`);
      used.add(best);
      out[best] = figureValue(f.text);
    }
    return out;
  });
}

/** Rows of the General Fund Summary page (every line with figures), with their figures placed. */
export function gfSummaryRows(
  text: string,
  columns: Columns,
): { label: string; values: (number | null)[]; section: string }[] {
  const out: { label: string; values: (number | null)[]; section: string }[] = [];
  let section = "";
  const rows: Row[] = [];
  const sections: string[] = [];
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue;
    if (/^\s*(RESOURCES\s+)?FY 20\d\d/.test(line)) continue;
    const { label, figures } = splitLine(line);
    if (/^(RESOURCES|APPROPRIATIONS)$/.test(label) && figures.length === 0) section = label;
    if (figures.length === 0 || label === "") continue;
    rows.push({ label, figures, page: 0, wrapped: false });
    sections.push(section);
  }
  const values = placeFigures(rows, columns);
  for (const [i, r] of rows.entries())
    out.push({ label: r.label, values: values[i] ?? [], section: sections[i] ?? "" });
  return out;
}

/** The page's own printed folio: the last line holding only a number (or roman numeral). */
export function folioOf(ctx: PlaceContext, doc: string, page: number): string {
  const lines = ctx
    .pageText(doc, page)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
  const last = lines.at(-1) ?? "";
  return /^(\d{1,4}|[ivx]{1,5})$/.test(last) ? `printed page ${last}` : `PDF page ${page}`;
}

// ---- the General Assembly's bill record (apps.legislature.ky.gov/record/<session>/<bill>.html) ----

/**
 * The quote for an action on the bill record: from the action's date (MM/DD/YY) to the end of the
 * first `action` after it, with no other date between. Throws when the record does not say so.
 */
export function recordQuote(text: string, date: string, action: string, nth = 1): string {
  const [y, m, d] = date.split("-");
  const stamp = `${m}/${d}/${(y ?? "").slice(2)}`;
  const at = text.indexOf(`${stamp} `);
  if (at < 0) throw new Error(`the record has no action dated ${stamp}`);
  const next = text.slice(at + stamp.length).search(/\b\d\d\/\d\d\/\d\d\b/);
  const day = next < 0 ? text.slice(at) : text.slice(at, at + stamp.length + next);
  let from = 0;
  let found = -1;
  for (let i = 0; i < nth; i++) {
    found = day.indexOf(action, from);
    if (found < 0) throw new Error(`the record's ${stamp} actions do not include "${action}"`);
    from = found + action.length;
  }
  return day.slice(0, found + action.length).trim();
}

// ---- the official General Fund revenue estimate by source ----

/** A figure of the revenue estimate tables: "5,382,800,000", "$5,319.2", "-26.6", "0.0". */
const REVENUE_FIGURE = /^\$?-?(\d{1,3}(,\d{3})*|\d+)(\.\d+)?$/;

export interface RevenueEstimateTable {
  /** "General Fund Official Revenue Estimate FY2026 - FY2028", with "(Millions of Dollars)" if printed. */
  title: string;
  /** 1 for whole dollars, 1000000 for millions. */
  scale: number;
  /** Each figure column's header: "FY25 Actual", "FY27 Estimate", "%Chg". */
  columns: string[];
  rows: { label: string; values: number[] }[];
}

/**
 * The General Fund table "Official Revenue Estimate FY20xx - FY20xx" of the Budget in Brief: the
 * title, the years over "Actual"/"Estimate %Chg", and its rows to the first total (a Road Fund table
 * may follow on the same page). Every row prints every column.
 */
export function readRevenueEstimate(text: string): RevenueEstimateTable {
  const lines = text.split("\n");
  const at = lines.findIndex(
    (l, i) =>
      l.trim() === "General Fund" &&
      /^Official Revenue Estimate FY20\d\d - FY20\d\d$/.test((lines[i + 1] ?? "").trim()),
  );
  if (at < 0)
    throw new Error('no "General Fund / Official Revenue Estimate FY20xx - FY20xx" table');
  let title = `General Fund ${(lines[at + 1] ?? "").trim()}`;
  let i = at + 2;
  while ((lines[i] ?? "").trim() === "") i++;
  let scale = 1;
  if ((lines[i] ?? "").trim() === "(Millions of Dollars)") {
    title += " (Millions of Dollars)";
    scale = 1_000_000;
    i++;
    while ((lines[i] ?? "").trim() === "") i++;
  }
  const years = (lines[i] ?? "").trim().split(/\s+/);
  const heads = (lines[i + 1] ?? "").trim().split(/\s+/);
  if (
    !years.every((y) => /^FY\d\d$/.test(y)) ||
    !heads.every((h) => /^(Actual|Estimate|%Chg)$/.test(h))
  )
    throw new Error(`${title}: unexpected column headers`);
  const columns: string[] = [];
  let y = 0;
  for (const h of heads) {
    if (h === "%Chg") columns.push("%Chg");
    else columns.push(`${years[y++] ?? "?"} ${h}`);
  }
  if (y !== years.length)
    throw new Error(`${title}: ${years.length} years over ${y} figure columns`);
  const rows: { label: string; values: number[] }[] = [];
  for (const line of lines.slice(i + 2)) {
    const words = line
      .trim()
      .split(/\s+/)
      .filter((w) => w !== "");
    if (words.length === 0) continue;
    let first = words.length;
    while (first > 0 && REVENUE_FIGURE.test(words[first - 1] ?? "")) first--;
    const label = words.slice(0, first).join(" ");
    const figures = words.slice(first);
    if (figures.length === 0) continue;
    if (figures.length !== columns.length)
      throw new Error(
        `${title}: "${line.trim()}" has ${figures.length} figures, expected ${columns.length}`,
      );
    if (label === "") throw new Error(`${title}: figures with no label`);
    rows.push({ label, values: figures.map((f) => Number(f.replace(/[$,]/g, ""))) });
    if (/^Total( General Fund)?$/.test(label)) return { title, scale, columns, rows };
  }
  throw new Error(`${title}: no total row`);
}
