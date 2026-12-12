// Readers for Wyoming's budget documents (pipeline/budgets/wy/56.ts): the Legislative Service
// Office's bill summary of the general appropriations act ("Summary/Major Elements": the act's
// appropriations by source of funds, with the Governor's line-item vetoes shown in place), LSO's
// Fiscal Profile (the "Goldenrod" report, General Fund detail page), and the bill digest (the
// bill's history of actions). Each reader works on pdftotext -layout text of one page and stops
// on anything it does not expect.
import { figureValue } from "../lib/layout.ts";

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

/** A "$1,234,567" figure, with an optional "*" footnote marker after it. */
const MONEY = /\$\s?(\d{1,3}(?:,\d{3})+)\*?/g;

export interface SummaryRow {
  /** The row label as printed (without the trailing colon). */
  label: string;
  /** The figure in force: the act's figure, or the figure LSO prints under it after a veto. */
  amount: number;
  /** 1-based line within the page text of the figure in force. */
  line: number;
  /** When a veto changed the row: the figure as passed (printed struck through) and LSO's note. */
  asPassed?: { amount: number; note: string | null };
}

export interface FundSummary {
  rows: SummaryRow[];
  total: SummaryRow;
  /** The bracketed veto notes printed beside changed rows, as printed. */
  vetoNotes: string[];
}

const moneyOf = (text: string): { amount: number; end: number }[] =>
  [...text.matchAll(MONEY)].map((m) => ({
    amount: figureValue((m[1] ?? "").replace(/,/g, "")) ?? NaN,
    end: (m.index ?? 0) + m[0].length,
  }));

/**
 * The act's appropriations by source of funds from LSO's bill summary: the rows after "This act
 * (bill) contains the following appropriations", up to the "Total Appropriations" row. Where the
 * Governor's line-item veto changed a figure, LSO prints the figure as passed (struck through,
 * with a bracketed note such as "[Reduced by Governor's Veto]") and the figure in force on the
 * next line by itself; the figure in force is read, and the one as passed kept for the notes.
 */
export function readFundSummary(text: string): FundSummary {
  const lines = text.split("\n");
  const start = lines.findIndex((l) =>
    /This (act|bill) contains the following appropriations/.test(l),
  );
  if (start < 0) throw new Error("summary: no appropriations by source of funds");
  const rows: SummaryRow[] = [];
  const vetoNotes: string[] = [];
  let total: SummaryRow | null = null;
  for (let i = start + 1; i < lines.length && total === null; i++) {
    const line = lines[i] ?? "";
    if (line.trim() === "" || /^\s*Total Appropriations\*?:\s*$/.test(line)) continue;
    // The heading may wrap onto a second line ("... contingent upon the / enactment of other legislation:").
    if (rows.length === 0 && /:\s*$/.test(line) && moneyOf(line).length === 0) continue;
    const figures = moneyOf(line);
    if (figures.length === 0) throw new Error(`summary: unexpected line "${line.trim()}"`);
    const first = figures[0];
    if (figures.length !== 1 || first === undefined)
      throw new Error(`summary: "${line.trim()}" holds ${figures.length} figures, expected 1`);
    const label = line
      .slice(0, line.indexOf("$"))
      .replace(/[\s:*]+$/, "")
      .trim();
    if (label === "") throw new Error(`summary: a figure with no label on line ${i + 1}`);
    const note = /\[([^\]]*veto[^\]]*)\]/i.exec(line)?.[1] ?? null;
    if (
      line
        .slice(first.end)
        .replace(/\[[^\]]*\]/g, "")
        .trim() !== ""
    )
      throw new Error(`summary: text after the figure on "${line.trim()}"`);
    let row: SummaryRow = { label, amount: first.amount, line: i + 1 };
    // A line holding a figure and nothing else replaces the row above: the figure in force.
    const next = lines[i + 1] ?? "";
    const nextFigures = moneyOf(next);
    if (nextFigures.length === 1 && next.replace(MONEY, "").trim() === "") {
      const replaced = nextFigures[0];
      if (replaced === undefined) throw new Error("unreachable");
      row = {
        label,
        amount: replaced.amount,
        line: i + 2,
        asPassed: { amount: first.amount, note },
      };
      i++;
    } else if (note !== null)
      throw new Error(`summary: "${label}" carries a veto note but no figure in force under it`);
    if (note !== null) vetoNotes.push(`${label}: ${note}`);
    if (/^Total Appropriations/.test(label)) total = row;
    else rows.push(row);
  }
  if (total === null) throw new Error("summary: no Total Appropriations row");
  if (rows.length < 3) throw new Error(`summary: ${rows.length} rows by source of funds`);
  // A replaced figure needs a veto note somewhere in the table: replacements come only from vetoes.
  if ([...rows, total].some((r) => r.asPassed) && vetoNotes.length === 0)
    throw new Error("summary: figures replaced with no veto note");
  return { rows, total, vetoNotes };
}

export interface ProfileColumn {
  /** The three header lines of the column, top to bottom, as printed ("BY 27-28", "Gov's Rec", "Oct. CREG Status"). */
  header: readonly [string, string, string];
}

export interface ProfileFigure {
  label: string;
  /** As printed: appropriations are printed in parentheses, as deductions from revenue. */
  printed: number;
  line: number;
}

/** Where `needle` ends on `line`, for every occurrence. */
function endsOf(line: string, needle: string): number[] {
  const out: number[] = [];
  for (let i = line.indexOf(needle); i >= 0; i = line.indexOf(needle, i + 1))
    out.push(i + needle.length);
  return out;
}

/**
 * One figure from the Fiscal Profile's General Fund detail ("Fiscal Profile of Traditional Funding
 * Sources"): the row whose label matches `row`, in the column whose three header lines are
 * `column.header`. The profile prints its columns right-aligned under their headers, so the figure
 * is the one ending within a few characters of where the column's header lines end; a row with a
 * blank cell there, or two candidates, stops the reader.
 */
export function readProfileFigure(text: string, row: RegExp, column: ProfileColumn): ProfileFigure {
  const lines = text.split("\n");
  const [top, middle, bottom] = column.header;
  // The header lines: the first line printing `top`, then `middle` and `bottom` below it.
  const topAt = lines.findIndex((l) => l.includes(top));
  if (topAt < 0) throw new Error(`profile: no header "${top}"`);
  const middleLine = lines[topAt + 1] ?? "";
  const bottomLine = lines[topAt + 2] ?? "";
  const tops = endsOf(lines[topAt] ?? "", top);
  const middles = endsOf(middleLine, middle);
  const bottoms = endsOf(bottomLine, bottom);
  const near = (a: number, list: number[], slack: number) =>
    list.some((b) => Math.abs(a - b) <= slack);
  const ends = bottoms.filter((b) => near(b, tops, 6) && near(b, middles, 6));
  const end = ends[0];
  if (ends.length !== 1 || end === undefined)
    throw new Error(`profile: ${ends.length} columns headed "${top} / ${middle} / ${bottom}"`);
  const matches = lines
    .map((l, i) => ({ l, i }))
    .filter(({ l, i }) => i > topAt + 2 && row.test(l));
  const hit = matches[0];
  if (matches.length !== 1 || hit === undefined)
    throw new Error(`profile: ${matches.length} rows match ${row}`);
  const figures = [...hit.l.matchAll(/\(?\$[\d,]+\)?/g)].map((m) => ({
    text: m[0],
    end: (m.index ?? 0) + m[0].length,
  }));
  const inColumn = figures.filter((f) => Math.abs(f.end - end) <= 4);
  const figure = inColumn[0];
  if (inColumn.length !== 1 || figure === undefined)
    throw new Error(
      `profile: ${inColumn.length} figures under "${bottom}" on "${collapse(hit.l)}"`,
    );
  const printed = figureValue(figure.text);
  if (printed === null) throw new Error("profile: a dash");
  const label = collapse(
    hit.l.slice(0, hit.l.indexOf("$") >= 0 ? hit.l.search(/\(?\$/) : undefined),
  )
    .replace(/^\d+\s+/, "")
    .trim();
  return { label, printed, line: hit.i + 1 };
}

/**
 * The bill digest's action on one date: the line "<m/d/yyyy> <action>" whose action matches
 * `action`. Returns the date (YYYY-MM-DD) and the line as printed (whitespace collapsed).
 */
export function digestAction(text: string, action: RegExp): { date: string; quote: string } | null {
  for (const raw of text.split("\n")) {
    const m = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(.*\S)\s*$/.exec(raw);
    if (!m || !action.test(m[4] ?? "")) continue;
    const pad = (s: string | undefined) => (s ?? "").padStart(2, "0");
    return { date: `${m[3]}-${pad(m[1])}-${pad(m[2])}`, quote: collapse(raw) };
  }
  return null;
}
