// Reader for the Vermont Department of Finance and Management's AFDETA reports: the appropriations
// bill line by line (each section's personal services, operating expenses and grants, its Total,
// then its "Source of funds" lines and "Total (Fund)"), followed by a total for each function
// ("Total General Government") and, at the end, "TOTALS - ALL APPROPRIATIONS (NOT PART OF BILL)".
//
// Two editions are read: the Governor's recommended AFDETA (one figure column, "2027 Governor's
// Recommend") and the Governor's Budget Adjustment AFDETA, whose first figure column is the
// appropriations act as passed ("Conference Committee As Passed"), followed by the Governor's
// adjustment, the adjusted total and, in later years, other adjustments and the final figure.
//
// pdftotext -layout keeps each figure column right-aligned, so every figure is placed in its column
// by where it ends on the line; the columns of a page are found from its Total rows, which print a
// figure or a dash in every column. The reader stops at the end of the first TOTALS block: the
// "OTHER BILLS" that some reports list after it are appropriations in other acts.
//
// It checks its own reading: each section's Total equals its Total (Fund) and the sum of its source
// lines; the sections add up to every function total and the function totals to the TOTALS block;
// the General fund lines add up the same way. Any difference stops the place.
import { figureValue } from "../lib/layout.ts";
import { capture, itemAt } from "../../../shared/must.ts";

export interface AfdetaFigure {
  value: number;
  printed: string;
}

export interface AfdetaRow {
  page: number;
  /** The report's KEY CODE (T1, GF, TT1...), where the edition prints one. */
  key: string | null;
  /** "B.100", "B.1100(a)(4)", "N/A"; null on the TOTALS block. */
  section: string | null;
  title: string;
  label: string;
  /** Figures by column (0 is the first figure column); null where the cell is blank. */
  cells: (AfdetaFigure | null)[];
}

export interface AfdetaLine {
  /** The Total row (or a function's or the report's total row). */
  total: AfdetaRow;
  /** The "General fund" source line, where the section has one. */
  generalFund: AfdetaRow | null;
  /** The source-of-funds lines (General fund, Special funds, ...), in order. */
  sources: AfdetaRow[];
}

export interface Afdeta {
  /** Every section of the bill: the base sections, then the one-time and other sections. */
  sections: AfdetaLine[];
  /** How many of `sections` are base sections, inside the functions. */
  baseCount: number;
  /** The functions' totals ("Total General Government"), which add up to `baseTotals`. */
  functions: AfdetaLine[];
  /** "TOTALS APPROPRIATIONS SECTIONS": the base sections. */
  baseTotals: AfdetaLine;
  /** "TOTALS - ALL APPROPRIATIONS": the whole bill. */
  totals: AfdetaLine;
}

const TOTALS_TITLE = "TOTALS - ALL APPROPRIATIONS (NOT PART OF BILL)";
const SECTIONS_TITLE = "TOTALS APPROPRIATIONS SECTIONS (NOT PART OF BILL)";
const BLOCKS = [TOTALS_TITLE, SECTIONS_TITLE];
const EXPENSE = /^(personal|operating|grants)\b/i;
const FIGURE = /^(\(?-?\d{1,3}(,\d{3})*(\.\d+)?\)?|-)$/;
const KEY = /^[A-Z][A-Z0-9_]{0,9}$/;
const SECTION_SRC = String.raw`(?:[A-Z]\.\d+(?:\.\d+)?(?:\([a-zA-Z0-9-]+\))*|N\/A)`;
const SECTION = new RegExp(`^${SECTION_SRC}$`);
/** A department key printed against the section ("LEGCOUNB.125"). */
const MERGED_SECTION = new RegExp(`^[A-Z_]{2,}(${SECTION_SRC})$`);
const DEPT_ID = /^\d{10}$/;
/** Lines that repeat the report's column headings on every page. */
const HEADING =
  /APPROPRIATIONS BILL|^\s*(KEY|CODE|Summary|Summar|Sec\. #|Committee As|Conference|Passed|Recommend|\d{4} Governor's)\b|Governor's\s*$|^\s*Page \d+( of \d+)?\s*$|\* \* \*|\*\*\*/;
/** Line labels, as the report prints them (a wrapped label keeps its first words on the first line). */
const LABEL =
  /^(Total \(Fund\)|Total \(|Total(?: [a-z][a-z ,&-]*)?|Source of funds|Personal services|Personal|Operating expenses|Operating|Grants|General fund)\b/;

interface Cell {
  text: string;
  start: number;
  end: number;
}

function cellsOf(line: string): Cell[] {
  const out: Cell[] = [];
  const re = /\S+(?: \S+)*/g;
  for (let m = re.exec(line); m; m = re.exec(line))
    out.push({ text: m[0], start: m.index, end: m.index + m[0].length });
  return out;
}

/** A figure cell may hold one figure or, where columns sit one space apart, several. */
function figuresOf(cell: Cell): Cell[] | null {
  const parts: Cell[] = [];
  const re = /\S+/g;
  for (let m = re.exec(cell.text); m; m = re.exec(cell.text)) {
    if (!FIGURE.test(m[0])) return null;
    parts.push({
      text: m[0],
      start: cell.start + m.index,
      end: cell.start + m.index + m[0].length,
    });
  }
  return parts;
}

interface Line {
  texts: Cell[];
  figures: Cell[];
}

function splitLine(line: string): Line {
  const cells = cellsOf(line);
  const figures: Cell[] = [];
  while (cells.length > 0) {
    const f = figuresOf(itemAt(cells, cells.length - 1));
    if (!f) break;
    figures.unshift(...f);
    cells.pop();
  }
  return { texts: cells, figures };
}

interface Start {
  key: string | null;
  section: string | null;
  deptId: string | null;
  /** Text cells after the codes. */
  rest: string[];
}

/** Whether a line opens a row: codes and a section, or the TOTALS block. */
function startOf(l: Line, keyed: boolean): Start | null {
  const texts = l.texts.map((c) => c.text);
  if (texts.length === 0) return null;
  const first = itemAt(l.texts, 0);
  let i = 0;
  let key: string | null = null;
  if (keyed && first.start <= 2 && KEY.test(itemAt(texts, 0))) {
    key = itemAt(texts, 0);
    i = 1;
  }
  // Summary and department keys, then the section and the department id.
  const tokens = texts.slice(i).flatMap((t) => t.split(" "));
  // "B.1100 (n)(5)": a section printed with a space before its subsection.
  for (let t = 1; t < Math.min(tokens.length, 6); t++)
    if (
      /^\([a-zA-Z0-9-]+\)/.test(itemAt(tokens, t)) &&
      /^[A-Z_]*[A-Z]\.\d/.test(itemAt(tokens, t - 1))
    ) {
      tokens.splice(t - 1, 2, `${tokens[t - 1]}${tokens[t]}`);
      break;
    }
  let j = 0;
  while (j < 3 && j < tokens.length && !SECTION.test(itemAt(tokens, j))) {
    const merged = MERGED_SECTION.exec(itemAt(tokens, j));
    if (merged) {
      tokens[j] = capture(merged, 1);
      break;
    }
    if (!KEY.test(itemAt(tokens, j))) break;
    j++;
  }
  // A section of an earlier act: "2024 Act 113 G.109(a)(2)".
  if (
    /^(19|20)\d\d$/.test(tokens[j] ?? "") &&
    tokens[j + 1] === "Act" &&
    /^\d{1,3}$/.test(tokens[j + 2] ?? "") &&
    SECTION.test(tokens[j + 3] ?? "")
  )
    tokens.splice(j, 4, tokens.slice(j, j + 4).join(" "));
  const sectionAt =
    j < tokens.length && (SECTION.test(itemAt(tokens, j)) || / Act \d/.test(itemAt(tokens, j)));
  if (sectionAt || (j < tokens.length && DEPT_ID.test(itemAt(tokens, j)))) {
    const section = sectionAt ? itemAt(tokens, j) : null;
    let k = sectionAt ? j + 1 : j;
    let deptId: string | null = null;
    if (k < tokens.length && DEPT_ID.test(itemAt(tokens, k))) deptId = itemAt(tokens, k++);
    const restText = tokens.slice(k).join(" ");
    return { key, section, deptId, rest: restCells(l, restText) };
  }
  const joined = texts.slice(i).join("  ");
  if (BLOCKS.some((b) => joined.startsWith(b)))
    return { key, section: null, deptId: null, rest: restCells(l, joined) };
  if (key && first.start <= 2) return { key, section: null, deptId: null, rest: texts.slice(1) };
  return null;
}

/** The text cells of a start line after its codes, split again at wide gaps. */
function restCells(l: Line, restText: string): string[] {
  const cells = l.texts.map((c) => c.text);
  // The codes may share a cell with the title; keep the tail of that cell.
  const out: string[] = [];
  let remaining = restText;
  for (const c of [...cells].reverse()) {
    if (remaining === "") break;
    if (remaining.endsWith(c)) {
      out.unshift(c);
      remaining = remaining.slice(0, -c.length).trimEnd();
    } else {
      out.unshift(remaining);
      remaining = "";
    }
  }
  return out.filter((t) => t !== "");
}

interface Record {
  page: number;
  start: Start;
  lines: Line[];
}

function recordsOf(pageText: string, page: number, keyed: boolean, prev: Record | null): Record[] {
  const out: Record[] = [];
  let current = prev;
  for (const raw of pageText.split("\n")) {
    // The bill ends here; other acts' appropriations follow.
    if (raw.includes("***OTHER BILLS***")) break;
    if (!raw.trim() || HEADING.test(raw)) continue;
    const l = splitLine(raw);
    const start = startOf(l, keyed);
    // A row whose codes and section stand alone on its first line continues on the next.
    const bare = current && current.start.deptId === null && current.start.rest.length === 0;
    if (start && bare && current && !start.key && current.lines.length === 1) {
      current.start = { ...current.start, deptId: start.deptId, rest: start.rest };
      current.lines.push(l);
    } else if (start) {
      current = { page, start, lines: [l] };
      out.push(current);
    } else if (current) current.lines.push(l);
    else if (l.figures.length > 0)
      throw new Error(`page ${page}: figures before the first row: ${raw.trim()}`);
  }
  return out;
}

/** The right edges of the page's figure columns, from its Total rows. */
function columnEdges(records: Record[]): number[] {
  const ends = records
    .filter((r) => r.lines.some((l) => l.texts.some((c) => /^Total\b/.test(c.text))))
    .flatMap((r) => r.lines.flatMap((l) => l.figures.map((f) => f.end)))
    .sort((a, b) => a - b);
  const edges: number[] = [];
  for (const e of ends) {
    const last = edges.at(-1);
    if (last !== undefined && e - last <= 3) edges[edges.length - 1] = Math.max(last, e);
    else edges.push(e);
  }
  return edges;
}

/** The label is the start line's last text; a title printed one space before it is split off. */
function labelOf(cells: string[]): { label: string; title: string[] } {
  const last = cells.at(-1) ?? "";
  if (!LABEL.test(last)) {
    const m =
      /^(.*\S) (Total|Personal services|Operating expenses|Grants|Source of funds|General fund)$/.exec(
        last,
      );
    if (m) return { label: capture(m, 2), title: [...cells.slice(0, -1), capture(m, 1)] };
  }
  return { label: last, title: cells.slice(0, -1) };
}

function rowOf(r: Record, edges: number[], context: string): AfdetaRow & { deptId: string | null } {
  // Codes alone on the first line: the row's text is on the next.
  const rest =
    r.start.rest.length > 0 ? r.start.rest : (r.lines[1]?.texts.map((c) => c.text) ?? []);
  let title: string;
  let label: string;
  const block = BLOCKS.find((b) => r.start.section === null && rest[0]?.startsWith(b));
  if (block && rest[0]) {
    title = block;
    const tail = [rest[0].slice(block.length).trim(), ...rest.slice(1)];
    const more = r.lines.slice(1).flatMap((l) => l.texts.map((c) => c.text));
    label = [...tail, ...more].filter((t) => t !== "").join(" ");
  } else {
    const split = labelOf(rest);
    label = split.label;
    // The title: the longest text printed with the row (a long title wraps onto later lines).
    const candidates = [
      split.title.join(" "),
      ...r.lines.slice(1).flatMap((l) => l.texts.map((c) => c.text)),
    ];
    title = candidates.reduce((a, b) => (b.length > a.length ? b : a), "");
  }
  const cells: (AfdetaFigure | null)[] = edges.map(() => null);
  for (const f of r.lines.flatMap((l) => l.figures)) {
    let best = -1;
    let dist = Infinity;
    for (const [j, e] of edges.entries()) {
      const d = Math.abs(e - f.end);
      if (d < dist) {
        dist = d;
        best = j;
      }
    }
    if (best < 0 || dist > 4)
      throw new Error(`${context} p${r.page}: figure ${f.text} on "${label}" is in no column`);
    if (cells[best])
      throw new Error(`${context} p${r.page}: two figures in one column ("${title}: ${label}")`);
    cells[best] = { value: figureValue(f.text) ?? 0, printed: f.text };
  }
  return {
    page: r.page,
    key: r.start.key,
    section: r.start.section,
    deptId: r.start.deptId,
    title,
    label,
    cells,
  };
}

const amount = (row: AfdetaRow, col: number): number => row.cells[col]?.value ?? 0;

type Kind = "expense" | "total" | "sources" | "source" | "fundTotal";

/**
 * What a row is. Editions with a KEY CODE say it there (PS, OE, GR; T1 and T2; GF...; a function's
 * rows add "T" in front, the TOTALS blocks "TT"); the others by the label's first words.
 */
function kindOf(r: AfdetaRow): Kind {
  if (r.label.startsWith("Source of funds") && !r.key) return "sources";
  if (r.key) {
    const k = r.key.replace(/^T{1,2}(?=PS$|OE$|GR$|T1$|T2$)/, "");
    if (k === "PS" || k === "OE" || k === "GR") return "expense";
    if (k === "T1") return "total";
    if (k === "T2") return "fundTotal";
    // A misprinted code (the FY 2023 adjustment report's "TT3" on Total General Education).
    if (/^Total\b/.test(r.label)) return "total";
    return "source";
  }
  if (r.label.startsWith("Source of funds")) return "sources";
  if (r.label.startsWith("Total (")) return "fundTotal";
  if (/^Total\b/.test(r.label)) return "total";
  if (EXPENSE.test(r.label)) return "expense";
  return "source";
}

function isGeneralFund(r: AfdetaRow): boolean {
  return r.key ? /^T{0,2}GF$/.test(r.key) : /^General fund\b/i.test(r.label);
}

/** The rows of a report, page by page, up to the end of its first TOTALS block. */
export function readAfdetaRows(
  pages: string[],
  context: string,
): (AfdetaRow & { deptId: string | null })[] {
  const keyed = pages.some((t) => /^\s*KEY\b/m.test(t));
  const out: (AfdetaRow & { deptId: string | null })[] = [];
  let inTotals = false;
  let sources = false;
  for (const [i, text] of pages.entries()) {
    const records = recordsOf(text, i + 1, keyed, null);
    const edges = columnEdges(records);
    for (const r of records) {
      const row = rowOf(r, edges, context);
      if (row.title === TOTALS_TITLE) inTotals = true;
      else if (inTotals) return out;
      out.push(row);
      if (inTotals && row.label === "Source of funds") sources = true;
      else if (inTotals && sources && /^Total\b/.test(row.label)) return resplit(out);
    }
  }
  return resplit(out);
}

/**
 * A title printed one space before its label leaves both in one cell ("... and Environm General
 * fund"). Labels printed on their own elsewhere in the report are known; such a cell is split at
 * the longest known label it ends with.
 */
function resplit<T extends AfdetaRow>(rows: T[]): T[] {
  const known = new Set(rows.filter((r) => r.title !== "").map((r) => r.label));
  for (const r of rows) {
    if (known.has(r.label) || r.title !== "") continue;
    const words = r.label.split(" ");
    for (let i = 1; i < words.length; i++) {
      const tail = words.slice(i).join(" ");
      if (known.has(tail)) {
        r.title = words.slice(0, i).join(" ");
        r.label = tail;
        break;
      }
    }
    if (r.title !== "") continue;
    // Printed with no space at all ("... LaboratoryPersonal services").
    const k = [...known]
      .filter((x) => x.length < r.label.length && r.label.endsWith(x))
      .sort((a, b) => b.length - a.length)[0];
    if (k) {
      r.title = r.label.slice(0, -k.length).trim();
      r.label = k;
    }
  }
  return rows;
}

/** Group rows into sections (same section and title), functions and the TOTALS block. */
export function readAfdeta(pages: string[], col: number, context: string): Afdeta {
  const rows = readAfdetaRows(pages, context);
  const groups: (AfdetaRow & { deptId: string | null })[][] = [];
  // A section's rows share a department id (its first rows may not print the section number), or,
  // for the functions and the TOTALS blocks, a section number and title. A section ends at its
  // Total (Fund) or second Total.
  const id = (r: AfdetaRow & { deptId: string | null }) => r.deptId ?? `|${r.title}`;
  let closed = false;
  for (const r of rows) {
    const g = groups.at(-1);
    const head = g?.[0];
    const k = kindOf(r);
    if (g && head && id(head) === id(r) && !closed) g.push(r);
    else {
      groups.push([r]);
      closed = false;
    }
    const cur = itemAt(groups, -1);
    if (k === "fundTotal" || (k === "total" && cur.some((x) => kindOf(x) === "sources")))
      closed = true;
  }
  // A long title wraps on some rows; every row of a section takes the longest printing of it.
  for (const g of groups) {
    const title = g.reduce((a, r) => (r.title.length > a.length ? r.title : a), "");
    for (const r of g) r.title = title;
  }
  const lineOf = (g: AfdetaRow[]): AfdetaLine => {
    const name = `${g[0]?.section ?? ""} ${g[0]?.title ?? ""}`.trim();
    const kinds = g.map(kindOf);
    // By kind, not position: the FY 2025 report prints one section's Grants line among its sources.
    const totals = g.filter((_, i) => kinds[i] === "total");
    const total = totals[0];
    if (!total) throw new Error(`${context}: ${name} has no Total row`);
    const fundTotal = g.find((_, i) => kinds[i] === "fundTotal") ?? totals[1] ?? null;
    if (totals.length > (g.some((_, i) => kinds[i] === "fundTotal") ? 1 : 2))
      throw new Error(`${context}: ${name} has more than one Total row`);
    const sources = g.filter((_, i) => kinds[i] === "source");
    const sum = sources.reduce((a, r) => a + amount(r, col), 0);
    if (sources.length > 0 && sum !== amount(total, col))
      throw new Error(
        `${context}: ${name}: source lines add up to ${sum}, its Total is ${amount(total, col)}`,
      );
    if (fundTotal && amount(fundTotal, col) !== amount(total, col))
      throw new Error(`${context}: ${name}: Total (Fund) differs from Total`);
    const gf = sources.filter(isGeneralFund);
    if (gf.length > 1) throw new Error(`${context}: ${name} has two General fund lines`);
    return { total, generalFund: gf[0] ?? null, sources };
  };
  const totalsGroup = groups.find((g) => g[0]?.title === TOTALS_TITLE);
  const baseGroup = groups.find((g) => g[0]?.title === SECTIONS_TITLE);
  if (!totalsGroup || !baseGroup)
    throw new Error(`${context}: no ${TOTALS_TITLE} or no ${SECTIONS_TITLE}`);
  const sections: AfdetaLine[] = [];
  const functions: AfdetaLine[] = [];
  const afterBase: AfdetaLine[] = [];
  let baseCount = -1;
  for (const g of groups) {
    if (g === totalsGroup) continue;
    if (g === baseGroup) {
      baseCount = sections.length;
      continue;
    }
    if (/^Total /i.test(g[0]?.title ?? "")) {
      // After the base sections, "Total One-Times" sums the one-time sections; the sections
      // themselves are read, and checked against the TOTALS block.
      if (baseCount < 0) functions.push(lineOf(g));
      else afterBase.push(lineOf(g));
    } else sections.push(lineOf(g));
  }
  const totals = lineOf(totalsGroup);
  const baseTotals = lineOf(baseGroup);
  const add = (ls: AfdetaLine[], f: (l: AfdetaLine) => number) => ls.reduce((a, l) => a + f(l), 0);
  const all = (l: AfdetaLine) => amount(l.total, col);
  const gf = (l: AfdetaLine) => (l.generalFund ? amount(l.generalFund, col) : 0);
  const want = (what: string, got: number, printed: number) => {
    if (got !== printed)
      throw new Error(`${context}: ${what} add up to ${got}, the report prints ${printed}`);
  };
  const base = sections.slice(0, baseCount);
  want("the base sections", add(base, all), all(baseTotals));
  want("the functions", add(functions, all), all(baseTotals));
  want("all sections", add(sections, all), all(totals));
  want("the base sections' General fund lines", add(base, gf), gf(baseTotals));
  want("the functions' General fund lines", add(functions, gf), gf(baseTotals));
  want("all sections' General fund lines", add(sections, gf), gf(totals));
  return { sections, baseCount, functions, baseTotals, totals };
}
