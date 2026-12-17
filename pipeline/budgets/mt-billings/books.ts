// Readers for the City of Billings's budget book tables (pdftotext -layout text of one page). The
// books print the same four summary pages every year:
// - "SUMMARY / ALL FUNDS / OPERATING BUDGET / FY yy", by fund type: one column per fund type
//   (GENERAL, SPECIAL REVENUE, DEBT SERVICE, CAPITAL PROJECTS, ENTERPRISE, INTERNAL SERVICE,
//   PERMANENT), with TOTAL REVENUES and TOTAL EXPENDITURES rows and no total column;
// - the same title with the citywide columns BUDGET FY yy, BUDGET FY yy-1, INCREASE (DECREASE),
//   ACTUAL FY yy-2: revenue by class and expenditure by category, with their totals;
// - "GENERAL OPERATING FUND / SUMMARY": APPROVED BUDGET FY yy, APPROVED BUDGET FY yy-1, INCREASE
//   (DECREASE), ACTUAL FY yy-2;
// - "GENERAL OPERATING FUND / OPERATING BUDGET / FUND 0100": ACTUAL, ACTUAL, BUDGET, ESTIMATE and
//   APPROVED columns, revenue by class and expenditure by department.
// Cells may be blank (a department that no longer exists), so a row with fewer figures than columns
// places each figure under the column whose header it is printed beneath (the nearest right edge);
// a row that cannot be placed that way stops the reader.
import { figureValue } from "../lib/layout.ts";

/** A printed figure with its row label and page. `amount` is null for a dash or a blank cell. */
export interface Printed {
  label: string;
  amount: number | null;
  page: number;
}

export interface PageText {
  page: number;
  text: string;
}

const FIGURE = /^(\(?-?\d[\d,]*\)?|[-–—])$/;

interface Token {
  text: string;
  start: number;
  end: number;
}

function tokens(line: string): Token[] {
  return [...line.matchAll(/\S+/g)].map((m) => ({
    text: m[0],
    start: m.index ?? 0,
    end: (m.index ?? 0) + m[0].length,
  }));
}

/** The label and the figures (with their right edges) of one table line. */
function splitLine(line: string): { label: string; figures: Token[] } {
  const words = tokens(line);
  const figures: Token[] = [];
  while (words.length > 0) {
    const last = words[words.length - 1] as Token;
    if (last.text === "$") {
      words.pop();
      continue;
    }
    const bare = last.text.replace(/^\$/, "");
    if (!FIGURE.test(bare)) break;
    figures.unshift({ ...last, text: bare });
    words.pop();
  }
  return { label: words.map((w) => w.text).join(" "), figures };
}

/** The page's folio ("printed page 230"), from the last line that is only a number. */
export function folio(text: string, page: number): string {
  const lines = text.split("\n").map((l) => l.trim());
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i] as string;
    if (l === "") continue;
    const m = /^(\d{1,3})$/.exec(l);
    if (m) return `printed page ${m[1]}`;
    if (lines.length - i > 4) break;
  }
  return `PDF page ${page}`;
}

/** The page's title: its first lines up to the column headers, joined. */
export function pageTitle(text: string, lines: number): string {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "")
    .slice(0, lines)
    .join(" ")
    .replace(/\s+/g, " ");
}

const HEADER_WORD = /^(ACTUAL|BUDGET|ESTIMATE|APPROVED|INCREASE|\(DECREASE\)|FY|\d\d)$/;

export interface ColumnTable {
  /** Column labels, top header line first ("APPROVED BUDGET FY 27"). */
  columns: string[];
  revenues: { rows: Printed[][]; total: Printed[] };
  expenditures: { rows: Printed[][]; total: Printed[] };
}

/**
 * A summary page with year columns: header lines made only of ACTUAL / BUDGET / ESTIMATE /
 * APPROVED / INCREASE (DECREASE) / FY yy, then REVENUES: ... TOTAL REVENUE(S) and EXPENDITURES:
 * ... TOTAL EXPENDITURES. Each row is returned as one Printed per column.
 */
export function readColumnTable(p: PageText): ColumnTable {
  const lines = p.text.split("\n");
  const firstData = lines.findIndex((l) => /^\s*FUND BALANCE[ -]+BEGINNING/.test(l));
  if (firstData < 0) throw new Error(`page ${p.page}: no FUND BALANCE BEGINNING row`);
  const header: Token[][] = [];
  for (let i = firstData - 1; i >= 0; i--) {
    const line = lines[i] as string;
    if (line.trim() === "") {
      if (header.length > 0) break;
      continue;
    }
    const t = tokens(line);
    if (!t.every((w) => HEADER_WORD.test(w.text))) break;
    header.unshift(t);
  }
  if (header.length === 0) throw new Error(`page ${p.page}: no column header`);
  // "FY 27" is two words; join them so each column has one word per header line.
  const cells = header.map((line) => {
    const out: Token[] = [];
    for (const w of line) {
      const prev = out[out.length - 1];
      if (prev && prev.text === "FY" && /^\d\d$/.test(w.text))
        out[out.length - 1] = { text: `FY ${w.text}`, start: prev.start, end: w.end };
      else out.push(w);
    }
    return out;
  });
  const widest = cells.reduce((a, b) => (b.length > a.length ? b : a));
  const anchors = widest.map((w) => w.end);
  const center = (w: Token) => (w.start + w.end) / 2;
  const anchorCenters = widest.map(center);
  const labels: string[][] = anchors.map(() => []);
  for (const line of cells)
    for (const w of line) {
      let best = 0;
      for (let k = 1; k < anchorCenters.length; k++)
        if (
          Math.abs(center(w) - (anchorCenters[k] as number)) <
          Math.abs(center(w) - (anchorCenters[best] as number))
        )
          best = k;
      (labels[best] as string[]).push(w.text);
    }
  const columns = labels.map((l) => l.join(" "));

  const place = (i: number, line: string): Printed[] => {
    const { label, figures } = splitLine(line);
    const out: Printed[] = anchors.map(() => ({ label, amount: null, page: p.page }));
    if (figures.length === anchors.length) {
      figures.forEach((f, k) => ((out[k] as Printed).amount = figureValue(f.text)));
      return out;
    }
    const used = new Set<number>();
    for (const f of figures) {
      let best = 0;
      for (let k = 1; k < anchors.length; k++)
        if (Math.abs(f.end - (anchors[k] as number)) < Math.abs(f.end - (anchors[best] as number)))
          best = k;
      if (used.has(best) || Math.abs(f.end - (anchors[best] as number)) > 9)
        throw new Error(
          `page ${p.page} line ${i + 1}: cannot place "${f.text}" ("${line.trim()}")`,
        );
      used.add(best);
      (out[best] as Printed).amount = figureValue(f.text);
    }
    return out;
  };

  const section = (open: RegExp, close: RegExp) => {
    const from = lines.findIndex((l) => open.test(l));
    if (from < 0) throw new Error(`page ${p.page}: no ${open} line`);
    const rows: Printed[][] = [];
    for (let i = from + 1; i < lines.length; i++) {
      const line = lines[i] as string;
      if (line.trim() === "") continue;
      const row = place(i, line);
      if (close.test(line)) return { rows, total: row };
      if ((row[0] as Printed).label === "")
        throw new Error(`page ${p.page} line ${i + 1}: figures with no label`);
      rows.push(row);
    }
    throw new Error(`page ${p.page}: no ${close} line`);
  };
  return {
    columns,
    revenues: section(/^\s*REVENUES:\s*$/, /^\s*TOTAL REVENUES?\b/),
    expenditures: section(/^\s*EXPENDITURES:\s*$/, /^\s*TOTAL EXPENDITURES\b/),
  };
}

export const FUND_TYPES = [
  "GENERAL",
  "SPECIAL REVENUE",
  "DEBT SERVICE",
  "CAPITAL PROJECTS",
  "ENTERPRISE",
  "INTERNAL SERVICE",
  "PERMANENT",
] as const;

/**
 * The fund-type page: the TOTAL REVENUES and TOTAL EXPENDITURES rows, one figure per fund type.
 * The two header lines must read "SPECIAL DEBT CAPITAL INTERNAL" over "GENERAL REVENUE SERVICE
 * PROJECTS ENTERPRISE SERVICE PERMANENT".
 */
export function readFundTypeTotals(p: PageText): {
  revenues: Printed[];
  expenditures: Printed[];
} {
  const lines = p.text.split("\n").map((l) => l.trim().replace(/\s+/g, " "));
  const lower = lines.findIndex(
    (l) => l === "GENERAL REVENUE SERVICE PROJECTS ENTERPRISE SERVICE PERMANENT",
  );
  const upper = lines
    .slice(0, lower)
    .filter((l) => l !== "")
    .at(-1);
  if (lower < 0 || upper !== "SPECIAL DEBT CAPITAL INTERNAL")
    throw new Error(`page ${p.page}: the fund-type header is not as expected`);
  const row = (re: RegExp): Printed[] => {
    const found = p.text.split("\n").filter((l) => re.test(l));
    if (found.length !== 1) throw new Error(`page ${p.page}: ${found.length} lines match ${re}`);
    const { label, figures } = splitLine(found[0] as string);
    if (figures.length !== FUND_TYPES.length)
      throw new Error(`page ${p.page}: "${label}" has ${figures.length} figures, expected 7`);
    return figures.map((f) => ({ label, amount: figureValue(f.text), page: p.page }));
  };
  return {
    revenues: row(/^\s*TOTAL REVENUES\b/),
    expenditures: row(/^\s*TOTAL EXPENDITURES\b/),
  };
}
