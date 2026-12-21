// Reader for Metro Nashville's budget ordinance as the Council adopted it, printed in Appendix 1 of
// each Operating Budget Book. The ordinance is a marked-up substitute of the Mayor's recommended
// ordinance: where the Council changed a figure, the Council's figure is underlined and the Mayor's
// recommended figure is printed on the next line, struck through; a row the Council added has an
// underlined label, a row it deleted a struck-through label. Unchanged figures are printed once.
//
// pdftotext keeps none of those marks, so this reads the page with pdfplumber (marks.py), which
// reports for each word whether a rule strikes it through or underlines it. A table is read from
// one or more pages: lines are grouped by height, the figure columns found from where the figures
// end (they are right-aligned), and each row keeps its label, the unstruck figure in the chosen
// column (the adopted figure) and the struck figure below it (the Mayor's recommended), if any.
// Subtotal rows whose label is printed between their two figures are read too. A struck figure
// with no row to belong to, or a struck figure beside an unstruck label, stops the place.
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { parseJson } from "../../../shared/read-json.ts";
import { entryOf } from "../../../shared/must.ts";

const HERE = dirname(fileURLToPath(import.meta.url));

const markedWord = z.object({
  text: z.string(),
  x0: z.number(),
  x1: z.number(),
  top: z.number(),
  bottom: z.number(),
  struck: z.boolean(),
  under: z.boolean(),
});
export type MarkedWord = z.infer<typeof markedWord>;

const markedPage = z.object({ width: z.number(), words: z.array(markedWord) });
export type MarkedPage = z.infer<typeof markedPage>;

const pageCache = new Map<string, MarkedPage>();

/** The marked words of PDF pages (1-based), read once per file and page. */
export function markedPages(absPath: string, pages: number[]): Map<number, MarkedPage> {
  const missing = pages.filter((p) => !pageCache.has(`${absPath}#${p}`));
  if (missing.length > 0) {
    const out = execFileSync(
      "python3",
      ["-I", join(HERE, "marks.py"), absPath, ...missing.map(String)],
      { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
    );
    const parsed = parseJson(out, z.record(z.string(), markedPage), `marks of ${absPath}`);
    for (const [page, value] of Object.entries(parsed)) pageCache.set(`${absPath}#${page}`, value);
  }
  return new Map(pages.map((p) => [p, entryOf(pageCache, `${absPath}#${p}`)]));
}

export interface MarkedLine {
  top: number;
  words: MarkedWord[];
}

/** Words grouped into printed lines (tops within 2 points), each line's words left to right. */
export function linesOf(words: readonly MarkedWord[]): MarkedLine[] {
  const sorted = [...words].sort((a, b) => a.top - b.top || a.x0 - b.x0);
  const lines: MarkedLine[] = [];
  for (const w of sorted) {
    const line = lines.at(-1);
    if (line && Math.abs(w.top - line.top) <= 2) line.words.push(w);
    else lines.push({ top: w.top, words: [w] });
  }
  for (const line of lines) {
    line.words.sort((a, b) => a.x0 - b.x0);
    line.words = joinSplitFigures(line.words);
  }
  return lines;
}

/**
 * pdfplumber sometimes splits a figure where the PDF spaces its characters apart ("7" "7,471,100"
 * for 77,471,100; "1" ",460,000" for 1,460,000). Rejoin a word of one to three digits with a word
 * that starts with a digit or a comma when the two touch (less than 1.5 points apart).
 */
export function joinSplitFigures(words: readonly MarkedWord[]): MarkedWord[] {
  const out: MarkedWord[] = [];
  for (const w of words) {
    const prev = out.at(-1);
    if (prev && /^\$?\d{1,3}$/.test(prev.text) && /^,?\d/.test(w.text) && w.x0 - prev.x1 < 1.5) {
      const text = w.text.startsWith(",") ? prev.text + w.text : `${prev.text}${w.text}`;
      out[out.length - 1] = {
        ...prev,
        text,
        x1: w.x1,
        top: Math.min(prev.top, w.top),
        bottom: Math.max(prev.bottom, w.bottom),
        struck: prev.struck || w.struck,
        under: prev.under || w.under,
      };
    } else out.push(w);
  }
  return out;
}

const FIGURE = /^\$?\(?\$?-?\d{1,3}(,\d{3})*\)?$|^--$/;
export const isFigure = (text: string): boolean => FIGURE.test(text);

/** A printed figure as a number: "$1,234" is 1234, "(1,234)" is -1234, "--" is null. */
export function figureAmount(text: string): number | null {
  if (text === "--") return null;
  const negative = text.includes("(") || text.includes("-");
  const digits = text.replace(/[^\d]/g, "");
  if (digits === "") throw new Error(`not a figure: ${text}`);
  return (negative ? -1 : 1) * Number(digits);
}

interface Column {
  /** Where the column's figures end (right-aligned). */
  right: number;
  /** The leftmost start of a figure in the column. */
  left: number;
}

/** The figure columns of a set of lines: figures whose right ends lie within 6 points. */
export function figureColumns(lines: readonly MarkedLine[], minFigures = 3): Column[] {
  const ends = lines
    .flatMap((l) => l.words.filter((w) => isFigure(w.text)))
    .sort((a, b) => a.x1 - b.x1);
  const groups: MarkedWord[][] = [];
  for (const w of ends) {
    const group = groups.at(-1);
    const last = group?.at(-1);
    if (group && last && w.x1 - last.x1 <= 6) group.push(w);
    else groups.push([w]);
  }
  return groups
    .filter((g) => g.length >= minFigures)
    .map((g) => ({
      right: g.reduce((acc, w) => acc + w.x1, 0) / g.length,
      left: Math.min(...g.map((w) => w.x0)),
    }));
}

export interface OrdinanceRow {
  /** The row label as printed, words joined with single spaces. */
  label: string;
  /** The label is struck through: a row the Council deleted. */
  labelStruck: boolean;
  /** The label is underlined: a row the Council added. */
  labelAdded: boolean;
  /** The unstruck figure in the column, as printed (the figure the Council adopted). */
  value: string | null;
  /** The struck-through figure under it, as printed (the Mayor's recommended figure). */
  struckValue: string | null;
  page: number;
}

export interface OrdinanceTableSpec {
  /** Pages in order; the table runs from the first to the last. */
  pages: number[];
  /** On each page, rows begin after the first line whose text matches this. */
  start: RegExp;
  /** On the first page only, rows begin after this line instead (a table lower on a shared page). */
  firstStart?: RegExp;
  /** On each page, rows end before the first line after the start that matches this (a footer). */
  stop?: RegExp;
  /** The total row's label, on the last page; the table ends with it. */
  end: RegExp;
  /** Which figure column, 0-based from the left; -1 is the rightmost. */
  column: number;
  /**
   * The figure column the row labels end before (default 0, the leftmost). A schedule with one
   * figure column and figures quoted in its footnotes gives -1, so a footnote figure is not taken
   * for a column.
   */
  labelsBefore?: number;
}

export interface OrdinanceTable {
  rows: OrdinanceRow[];
  total: OrdinanceRow;
}

const lineText = (words: readonly MarkedWord[]) =>
  words
    .map((w) => w.text)
    .join(" ")
    .trim();
const most = (words: readonly MarkedWord[], mark: "struck" | "under") =>
  words.length > 0 && words.filter((w) => w[mark]).length * 2 > words.length;
/** A department ("1031", or "31" before FY 2027) or business-unit code at the start of a row. */
export const CODE = /^(\d{2}(\d{2})?(\d{6})?|TBD)$/;

/** Read one table of the marked-up ordinance. */
export function readOrdinanceTable(
  absPath: string,
  spec: OrdinanceTableSpec,
  where: string,
): OrdinanceTable {
  const pages = markedPages(absPath, spec.pages);
  const region: { page: number; line: MarkedLine }[] = [];
  for (const [i, page] of spec.pages.entries()) {
    const lines = linesOf(entryOf(pages, page).words);
    const startAt = i === 0 && spec.firstStart ? spec.firstStart : spec.start;
    const first = lines.findIndex((l) => startAt.test(lineText(l.words)));
    if (first < 0) throw new Error(`${where}: no line matching ${startAt} on p${page}`);
    for (const line of lines.slice(first + 1)) {
      if (spec.stop?.test(lineText(line.words))) break;
      region.push({ page, line });
    }
  }
  return rowsOf(region, spec, where);
}

/** The rows of a table from its lines (each with its page), as readOrdinanceTable reads them. */
export function rowsOf(
  region: readonly { page: number; line: MarkedLine }[],
  spec: Pick<OrdinanceTableSpec, "column" | "labelsBefore" | "end" | "pages">,
  where: string,
): OrdinanceTable {
  const columns = figureColumns(region.map((r) => r.line));
  const column = spec.column < 0 ? columns.at(spec.column) : columns[spec.column];
  const bound = spec.labelsBefore ?? 0;
  const leftmost = bound < 0 ? columns.at(bound) : columns[bound];
  if (!column || !leftmost) throw new Error(`${where}: no figure column ${spec.column}`);

  const rows: OrdinanceRow[] = [];
  let last: OrdinanceRow | null = null;
  let wrapped: string | null = null;
  let total: OrdinanceRow | null = null;
  for (const { page, line } of region) {
    const words = line.words.filter((w) => w.text !== "$");
    const fig = words.find((w) => isFigure(w.text) && Math.abs(w.x1 - column.right) <= 4) ?? null;
    const labelWords = words.filter((w) => w.x1 < leftmost.left - 1);
    const label = lineText(labelWords);
    const anyFigure = words.some((w) => isFigure(w.text) && w.x0 >= leftmost.left - 1);
    if (total) {
      // The struck figure printed under the total row, if any, ends the table.
      if (fig?.struck && label === "" && total.struckValue === null) total.struckValue = fig.text;
      break;
    }
    const labelStruck = most(labelWords, "struck");
    // A struck figure beside unstruck text that is not a row (a footnote's last line) belongs to
    // the row above, as a struck figure on a line of its own does.
    const strayText = fig?.struck === true && !labelStruck && !CODE.test(labelWords[0]?.text ?? "");
    if (fig && label !== "" && !strayText) {
      if (fig.struck && !labelStruck)
        throw new Error(`${where} p${page}: struck figure ${fig.text} beside "${label}"`);
      // Where the Council struck some words of a label and kept others, the label is the words
      // it kept ("Judgements Judgments and Losses" reads "Judgments and Losses").
      const kept = labelWords.filter((w) => !w.struck);
      let full = labelStruck || kept.length === 0 ? label : lineText(kept);
      if (wrapped && !CODE.test(labelWords[0]?.text ?? "")) full = `${wrapped} ${full}`;
      wrapped = null;
      last = {
        label: full,
        labelStruck,
        labelAdded: most(labelWords, "under") && !labelStruck,
        value: fig.struck ? null : fig.text,
        struckValue: fig.struck ? fig.text : null,
        page,
      };
      rows.push(last);
    } else if (fig) {
      if (fig.struck) {
        if (!last || last.struckValue !== null)
          throw new Error(`${where} p${page}: struck figure ${fig.text} belongs to no row`);
        last.struckValue = fig.text;
      } else {
        // A figure whose label is printed on the next line (a subtotal between its two figures).
        last = {
          label: "",
          labelStruck: false,
          labelAdded: false,
          value: fig.text,
          struckValue: null,
          page,
        };
        rows.push(last);
      }
    } else if (label !== "") {
      if (last && last.label === "") last.label = label;
      else if (anyFigure) {
        last = {
          label,
          labelStruck: most(labelWords, "struck"),
          labelAdded: false,
          value: null,
          struckValue: null,
          page,
        };
        rows.push(last);
      } else if (CODE.test(labelWords[0]?.text ?? "")) wrapped = label;
      else wrapped = null;
    }
    if (last && spec.end.test(last.label) && page === spec.pages.at(-1)) {
      total = last;
      rows.pop();
    }
  }
  if (!total)
    throw new Error(
      `${where}: total row ${spec.end} not found; last rows: ${rows
        .slice(-3)
        .map((r) => r.label)
        .join(" / ")}`,
    );
  // A subtotal may be printed with no label at all (FY 2024's economic development subtotal); it
  // is kept with an empty label, so it can never be taken for a department.
  return { rows, total };
}

/** The figure the Council adopted for a row, or null (a deleted row, or none printed). */
export function adoptedOf(row: OrdinanceRow): number | null {
  if (row.labelStruck || row.value === null) return null;
  return figureAmount(row.value);
}

/** The Mayor's recommended figure for a row: the struck figure, else the unchanged one. */
export function recommendedOf(row: OrdinanceRow): number | null {
  if (row.struckValue !== null) return figureAmount(row.struckValue);
  if (row.labelAdded || row.value === null) return null;
  return figureAmount(row.value);
}
