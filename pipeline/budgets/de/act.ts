// Section 1 of a Delaware operating budget bill or act: the appropriations by department. Both
// the Governor's recommended bill and the act as enacted print it the same way (Office of the
// Controller General's format): for each department, its units' lines, then a row
//
//   <personnel: NSF ASF GF>   TOTAL -- DEPARTMENT OF STATE   <$ ASF>   <$ GF>
//
// with the positions authorized for the department on the left of the label (by fund) and its
// appropriations in thousands of dollars on the right (by fund). A department with no figure in a
// fund leaves that column blank, so each figure is placed by its position under the page's column
// header ("NSF ASF GF ... ASF GF ASF GF"; the Department of Transportation's page reads "NSF TFO
// TFC ... GF TFO"). After the departments, a TOTALS page prints TOTAL -- DEPARTMENTS, TOTAL --
// HIGHER EDUCATION, TOTAL -- PUBLIC EDUCATION and the GRAND TOTAL, by fund.
//
// Funds, as Section 7 of the act defines them: GF, General Fund; ASF, Appropriated Special Funds;
// NSF, Non-appropriated Special Funds (positions only: Section 1 appropriates no NSF dollars);
// TFO, Trust Fund Operations, and TFC, Trust Fund Capital (the Transportation Trust Fund).
//
// Everything here works on page text (pdftotext -layout), so tests can feed it fixture text. The
// reader checks itself: every fund's department figures must add up exactly to the GRAND TOTAL's
// figure for that fund (and the TOTALS page's three rows to the GRAND TOTAL), or it stops.
import { figureValue } from "../lib/layout.ts";
import { capture, itemAt, oneOf } from "../../../shared/must.ts";

export const FUNDS = ["TFO", "TFC", "NSF", "ASF", "GF"] as const;
export type Fund = (typeof FUNDS)[number];

/** A figure as printed, its value and where its last character sits on the line. */
export interface PlacedFigure {
  printed: string;
  value: number;
  end: number;
}

/** One department row (or a TOTALS row), its figures placed under their funds. */
export interface Section1Row {
  page: number;
  /** The row label as printed, wrapped lines joined: "TOTAL -- DEPARTMENT OF STATE". */
  label: string;
  /** The department's name as printed: "DEPARTMENT OF STATE". */
  name: string;
  /** Authorized positions by fund (FTE, one decimal). */
  positions: Partial<Record<Fund, PlacedFigure>>;
  /** Appropriations by fund, in thousands of dollars (one decimal). */
  dollars: Partial<Record<Fund, PlacedFigure>>;
}

const FUND_TOKEN = /\b(NSF|ASF|GF|TFO|TFC)\b/g;
const FIGURE = /\(?-?\d{1,3}(?:,\d{3})*\.\d\)?/g;
/** How far (in characters) a right-aligned figure may sit from its column header's last letter. */
const MAX_OFFSET = 14;

/**
 * Blank out a printed line number at the start of a line (the bill numbers every line; the
 * number is an integer, while every figure in Section 1 has one decimal), keeping positions.
 */
export function stripLineNumber(line: string): string {
  const m = /^(\s*)(\d{1,3})(\s+)(?=\S)/.exec(line);
  if (m && !line.slice(m[0].length).startsWith("."))
    return " ".repeat(m[0].length) + line.slice(m[0].length);
  return line;
}

function figuresIn(line: string, from: number, to: number): PlacedFigure[] {
  const out: PlacedFigure[] = [];
  for (const m of line.slice(0, to).matchAll(FIGURE)) {
    if (m.index < from) continue;
    const value = figureValue(m[0]);
    if (value === null) continue;
    out.push({ printed: m[0], value, end: m.index + m[0].length });
  }
  return out;
}

interface HeaderToken {
  fund: Fund;
  end: number;
}

function headerTokens(line: string): HeaderToken[] {
  return [...line.matchAll(FUND_TOKEN)].map((m) => ({
    fund: oneOf(capture(m, 1), FUNDS, "a fund"),
    end: m.index + m[0].length,
  }));
}

/** Place each figure under the nearest header token on its side of the label. */
function place(
  figures: PlacedFigure[],
  tokens: HeaderToken[],
  where: string,
): Partial<Record<Fund, PlacedFigure>> {
  const out: Partial<Record<Fund, PlacedFigure>> = {};
  for (const f of figures) {
    let best: HeaderToken | undefined;
    for (const t of tokens)
      if (!best || Math.abs(t.end - f.end) < Math.abs(best.end - f.end)) best = t;
    if (!best || Math.abs(best.end - f.end) > MAX_OFFSET)
      throw new Error(`${where}: no column header above ${f.printed}`);
    if (out[best.fund]) throw new Error(`${where}: two figures under ${best.fund}`);
    out[best.fund] = f;
  }
  return out;
}

const DEPARTMENT_TOTAL = /TOTAL -- ([A-Z][A-Z ,'&.-]*[A-Z,])(?=\s{2,}|\s*$)/;
const WRAPPED_NAME = /^\s*[A-Z][A-Z ,'&.-]*[A-Z,]\s*$/;

/** The department rows printed on one page of Section 1 (uppercase TOTAL -- rows). */
export function departmentRows(text: string, page: number): Section1Row[] {
  const lines = text.split("\n").map(stripLineNumber);
  const rows: Section1Row[] = [];
  let header: HeaderToken[] | null = null;
  for (const [i, line] of lines.entries()) {
    if (header === null && (line.match(FUND_TOKEN) ?? []).length >= 3) header = headerTokens(line);
    const m = DEPARTMENT_TOTAL.exec(line);
    if (m?.index === undefined) continue;
    if (header === null) throw new Error(`page ${page}: a TOTAL row before the column header`);
    let name = capture(m, 1);
    const labelStart = m.index;
    // A long name wraps onto the next lines, indented under the label.
    for (let k = i + 1; k < lines.length; k++) {
      const next = itemAt(lines, k);
      const indent = next.length - next.trimStart().length;
      if (!WRAPPED_NAME.test(next) || Math.abs(indent - (labelStart + 9)) > 8) break;
      name = `${name} ${next.trim()}`;
    }
    const labelEnd = labelStart + m[0].length;
    const where = `page ${page}, TOTAL -- ${name}`;
    rows.push({
      page,
      label: `TOTAL -- ${name}`,
      name,
      positions: place(
        figuresIn(line, 0, labelStart),
        header.filter((t) => t.end <= labelStart),
        where,
      ),
      dollars: place(
        figuresIn(line, labelEnd, line.length),
        header.filter((t) => t.end > labelStart),
        where,
      ),
    });
  }
  return rows;
}

/** The TOTALS page: TOTAL -- DEPARTMENTS, HIGHER EDUCATION, PUBLIC EDUCATION and GRAND TOTAL. */
export function totalsRows(text: string, page: number): Section1Row[] {
  const lines = text.split("\n").map(stripLineNumber);
  const headerLine = lines.find((l) => (l.match(FUND_TOKEN) ?? []).length >= 6);
  if (!headerLine) throw new Error(`page ${page}: no TOTALS column header`);
  const header = headerTokens(headerLine);
  const rows: Section1Row[] = [];
  for (const line of lines) {
    const m =
      /(TOTAL -- (DEPARTMENTS|HIGHER EDUCATION|PUBLIC EDUCATION)|GRAND TOTAL)(?=\s{2,}|\s*$)/.exec(
        line,
      );
    if (m?.index === undefined) continue;
    const label = capture(m, 1);
    const where = `page ${page}, ${label}`;
    rows.push({
      page,
      label,
      name: m[2] ?? label,
      positions: place(
        figuresIn(line, 0, m.index),
        header.filter((t) => t.end <= m.index),
        where,
      ),
      dollars: place(
        figuresIn(line, m.index + label.length, line.length),
        header.filter((t) => t.end > m.index),
        where,
      ),
    });
  }
  const labels = rows.map((r) => r.label);
  const want = [
    "TOTAL -- DEPARTMENTS",
    "TOTAL -- HIGHER EDUCATION",
    "TOTAL -- PUBLIC EDUCATION",
    "GRAND TOTAL",
  ];
  if (labels.join("|") !== want.join("|"))
    throw new Error(`page ${page}: TOTALS rows are ${labels.join(", ")}`);
  return rows;
}

export interface Section1 {
  departments: Section1Row[];
  totals: Section1Row[];
  grandTotal: Section1Row;
  /** PDF pages: the first department page and the TOTALS page. */
  firstPage: number;
  totalsPage: number;
}

const tenths = (v: number) => Math.round(v * 10);

/**
 * Read Section 1 of a bill or act. `pageText(n)` gives page n's text; `pages` is the page count.
 * Section 1 runs from the page that opens "(01-00-00) LEGISLATIVE" to the first page with the
 * GRAND TOTAL.
 */
export function readSection1(pageText: (page: number) => string, pages: number): Section1 {
  let firstPage = 0;
  let totalsPage = 0;
  for (let p = 1; p <= pages && totalsPage === 0; p++) {
    const text = pageText(p);
    if (firstPage === 0 && /\(01-00-00\)\s+LEGISLATIVE/.test(text)) firstPage = p;
    if (firstPage !== 0 && text.includes("GRAND TOTAL")) totalsPage = p;
  }
  if (firstPage === 0 || totalsPage === 0) throw new Error("Section 1 not found");
  const departments: Section1Row[] = [];
  for (let p = firstPage; p < totalsPage; p++) departments.push(...departmentRows(pageText(p), p));
  const totals = totalsRows(pageText(totalsPage), totalsPage);
  const grandTotal = itemAt(totals, 3);
  // The departments add up to the GRAND TOTAL, fund by fund, and so do the TOTALS rows.
  for (const kind of ["positions", "dollars"] as const)
    for (const fund of FUNDS) {
      const want = tenths(grandTotal[kind][fund]?.value ?? 0);
      const deps = departments.reduce((a, r) => a + tenths(r[kind][fund]?.value ?? 0), 0);
      const parts = totals.slice(0, 3).reduce((a, r) => a + tenths(r[kind][fund]?.value ?? 0), 0);
      if (deps !== want || parts !== want)
        throw new Error(
          `Section 1 ${kind} ${fund}: departments add up to ${deps / 10}, the TOTALS rows to ${parts / 10}, the GRAND TOTAL is ${want / 10}`,
        );
    }
  if (new Set(departments.map((d) => d.name)).size !== departments.length)
    throw new Error("Section 1: a department is printed twice");
  return { departments, totals, grandTotal, firstPage, totalsPage };
}
