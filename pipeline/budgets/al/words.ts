// Words of a PDF page with their positions, from poppler's pdftotext -tsv (the same extractor the
// pipeline reads page text with, in its word-box mode). The Legislative Services Agency's
// comparison sheets are spreadsheets printed to PDF: a cell may be blank, so a figure's column is
// known only from where it stands. Figures are right-aligned in their cells, so every figure of
// one column ends at the same x.
import { execFileSync } from "node:child_process";
import { firstItems, itemAt } from "../../../shared/must.ts";

export interface Word {
  x0: number;
  x1: number;
  top: number;
  bottom: number;
  text: string;
}

/** One printed line: words whose vertical centers are within a few points, left to right. */
export interface WordLine {
  center: number;
  words: Word[];
}

/** Parse pdftotext -tsv output: the word rows (level 5) of one page. */
export function parseTsv(tsv: string): Word[] {
  const words: Word[] = [];
  for (const row of tsv.split("\n").slice(1)) {
    const cols = row.split("\t");
    if (cols[0] !== "5" || cols.length < 12) continue;
    const [left, top, width, height] = firstItems(cols.slice(6, 10).map(Number), 4);
    const text = cols.slice(11).join("\t");
    if (text.trim() === "") continue;
    words.push({ x0: left, x1: left + width, top, bottom: top + height, text });
  }
  return words;
}

const cache = new Map<string, Word[]>();

/** The words of one page (1-based) of a PDF. */
export function pdfPageWords(path: string, page: number): Word[] {
  const key = `${path}#${page}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const tsv = execFileSync(
    "pdftotext",
    ["-tsv", "-f", String(page), "-l", String(page), path, "-"],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  const words = parseTsv(tsv);
  cache.set(key, words);
  return words;
}

/** Group words into printed lines by their vertical centers (within `tolerance` points). */
export function wordLines(words: Word[], tolerance = 4): WordLine[] {
  const sorted = [...words].sort((a, b) => a.top + a.bottom - (b.top + b.bottom));
  const lines: WordLine[] = [];
  for (const w of sorted) {
    const center = (w.top + w.bottom) / 2;
    const last = lines.at(-1);
    if (last && Math.abs(center - last.center) <= tolerance) last.words.push(w);
    else lines.push({ center, words: [w] });
  }
  for (const l of lines) l.words.sort((a, b) => a.x0 - b.x0);
  return lines;
}

/** A figure as Alabama's tables print it: "1,234", "-1,234", "(1,234)", "0". */
export const FIGURE = /^\(?-?(\d{1,3}(,\d{3})*|\d+)\)?$/;

export function figureValue(text: string): number {
  if (!FIGURE.test(text)) throw new Error(`not a figure: ${text}`);
  const negative = text.startsWith("(") || text.startsWith("-");
  const value = Number(text.replace(/[(),-]/g, ""));
  return negative ? -value : value;
}

/**
 * Right edges of figure columns among `words`: x positions where at least `min` figures end
 * within 3 points of each other, left to right. Figures are right-aligned in their cells.
 */
export function figureEdges(words: Word[], min: number, minX = 150): number[] {
  const xs = words
    .filter((w) => FIGURE.test(w.text) && w.x0 > minX)
    .map((w) => w.x1)
    .sort((a, b) => a - b);
  const clusters: number[][] = [];
  for (const x of xs) {
    const last = clusters.at(-1);
    if (last && x - itemAt(last, -1) <= 3) last.push(x);
    else clusters.push([x]);
  }
  return clusters.filter((c) => c.length >= min).map((c) => Math.max(...c));
}

/** The column (index into `edges`) a figure word stands in, or null when it is in none. */
export function columnOf(w: Word, edges: number[]): number | null {
  if (!FIGURE.test(w.text)) return null;
  const k = edges.findIndex((e) => Math.abs(w.x1 - e) <= 3);
  return k < 0 ? null : k;
}
