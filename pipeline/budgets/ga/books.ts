// Readers for Georgia's two budget documents, both published by the Governor's Office of Planning
// and Budget (opb.georgia.gov):
//
// - The Governor's Budget Report (proposed). Its statewide table "Expenditures and Appropriations:
//   Total Funds" runs over two pages, one row per department with four figures: two years of
//   expenditures, the current year's amended budget and the budget year's recommendation. A
//   department with no budget in a year prints nothing in that column (the Georgia State Financing
//   and Investment Commission in the budget year), so figures are placed in columns by where they
//   end on the line, never by counting. A department name too long for its cell wraps onto the
//   line below its figures ("Disabilities").
//
// - The General Appropriations Act for a fiscal year (adopted), as OPB posts it: the act as passed,
//   preceded by the Governor's veto and disregard statement. OPB has posted two layouts:
//   * "lc" (HB 911, HB 916, HB 974): numbered lines, one figure each. Part I lists the act's fund
//     sources ("1 Total Funds", "2 Federal Funds and Grants", ... "42 State General Funds"); each
//     section opens with "Section 17: Community Health, Department of" and its own Total Funds,
//     fund-source lines and State General Funds, before its first program ("17.1. ...").
//   * "tracking" (HB 81, HB 19, HB 68): the Senate Budget and Evaluation Office's version with four
//     columns, Governor, House, Senate and CC (the conference committee's figures, which are the
//     act). Part I, "Revenue Sources Available for Appropriation", prints a Revenue and a Change
//     figure for each version; each section prints a "Section Total - Final" block whose CC
//     column ends in TOTAL PUBLIC FUNDS. Part I's TOTAL PUBLIC FUNDS leaves out intra-state
//     government transfers, which it prints as their own total; the section totals include them.
//
// The text is pdftotext -layout output, one page at a time.

export type PageText = (page: number) => string;

/** A figure as printed: "$1,234", "1,234", "($1,234)". */
const FIGURE = /\(?\$?\d{1,3}(?:,\d{3})*\)?(?=\s|$)/g;

export function money(text: string): number {
  const digits = text.replace(/[$,()]/g, "");
  if (!/^\d+$/.test(digits)) throw new Error(`not a figure: ${text}`);
  const value = Number(digits);
  return text.trim().startsWith("(") ? -value : value;
}

interface Placed {
  text: string;
  /** Column just after the figure's last character. */
  end: number;
}

/** The figures at the right of a line, with where each ends, and the label before them. */
export function splitLine(line: string): { label: string; figures: Placed[] } {
  const figures: Placed[] = [];
  let labelEnd = line.length;
  // Walk the figures from the right; stop at the first word that is not one.
  const words = [...line.matchAll(/\S+/g)];
  for (let i = words.length - 1; i >= 0; i--) {
    const w = words[i];
    if (!w) break;
    const text = w[0];
    if (text === "$") {
      labelEnd = w.index ?? labelEnd;
      continue;
    }
    if (!new RegExp(`^${FIGURE.source}$`).test(text)) break;
    figures.unshift({ text, end: (w.index ?? 0) + text.length });
    labelEnd = w.index ?? labelEnd;
  }
  return { label: line.slice(0, labelEnd).replace(/\s+/g, " ").trim(), figures };
}

// ---- Governor's Budget Report ----

export interface ReportRow {
  /** The department as printed, a wrapped name joined with one space. */
  label: string;
  /** The figure in the wanted column, or null when the column is blank. */
  figure: string | null;
  page: number;
}

export interface ReportTable {
  rows: ReportRow[];
  total: ReportRow & { figure: string };
}

/** Headings and footers inside the table that are not departments. */
const REPORT_SKIP = /^(Legislative|Judicial|Executive) Branch$/;
const REPORT_FOOTER = /Governor['’]s Budget Report|Budget in Brief/;

/**
 * A statewide table of the Governor's Budget Report, read from `pages` (the first holds the start,
 * the last the total row). `header` matches the column-header line ("Departments/Agencies ...
 * Budget"); its last `columns` words are the columns, and `column` (0-based) is the one wanted.
 */
export function readReportTable(
  text: PageText,
  spec: {
    pages: number[];
    header: RegExp;
    columns: number;
    column: number;
    total: RegExp;
    /** Headings without figures to pass over, besides the branch headings. */
    skip?: RegExp;
  },
): ReportTable {
  const rows: ReportRow[] = [];
  for (const page of spec.pages) {
    const lines = text(page).split("\n");
    const at = lines.findIndex((l) => spec.header.test(l));
    if (at < 0) throw new Error(`p${page}: table header ${spec.header} not found`);
    // Where each column's figures end: the middle value over the page's rows that print every
    // column (header words are centered over their columns, so they are not used).
    const full = lines
      .slice(at + 1)
      .map((l) => splitLine(l).figures)
      .filter((f) => f.length === spec.columns);
    if (full.length === 0) throw new Error(`p${page}: no row prints all ${spec.columns} columns`);
    const edges = Array.from({ length: spec.columns }, (_, i) => {
      const ends = full.map((f) => f[i]?.end ?? 0).sort((a, b) => a - b);
      return ends[Math.floor(ends.length / 2)] ?? 0;
    });
    let pending = "";
    let lastWasRow = false;
    for (const line of lines.slice(at + 1)) {
      if (line.trim() === "") {
        lastWasRow = false;
        continue;
      }
      if (REPORT_FOOTER.test(line)) break;
      const { label, figures } = splitLine(line);
      if (figures.length === 0) {
        const prev = rows.at(-1);
        if (lastWasRow && prev && prev.page === page) prev.label = `${prev.label} ${label}`;
        else if (!REPORT_SKIP.test(label) && !spec.skip?.test(label))
          pending = pending ? `${pending} ${label}` : label;
        continue;
      }
      // The page's folio, which a one-page extraction may print on a line of its own.
      if (label === "" && figures.length === 1 && /^\d{1,3}$/.test(figures[0]?.text ?? ""))
        continue;
      if (label === "") throw new Error(`p${page}: figures with no label: "${line.trim()}"`);
      const cells: (string | null)[] = edges.map(() => null);
      for (const f of figures) {
        let best = -1;
        let distance = Infinity;
        for (const [i, edge] of edges.entries()) {
          const d = Math.abs(edge - f.end);
          if (d < distance) [best, distance] = [i, d];
        }
        if (distance > 5 || cells[best] !== null)
          throw new Error(`p${page}: cannot place "${f.text}" in a column: "${line.trim()}"`);
        cells[best] = f.text;
      }
      const row: ReportRow = {
        label: pending ? `${pending} ${label}` : label,
        figure: cells[spec.column] ?? null,
        page,
      };
      pending = "";
      lastWasRow = true;
      if (spec.total.test(row.label)) {
        if (page !== spec.pages.at(-1)) throw new Error(`p${page}: total row before the last page`);
        if (row.figure === null) throw new Error(`p${page}: the total row is blank`);
        return { rows, total: { ...row, figure: row.figure } };
      }
      rows.push(row);
    }
  }
  throw new Error(`total row ${spec.total} not found`);
}

// ---- General Appropriations Act ----

export type ActLayout = "lc" | "tracking";

/** One figure of an act, with the page it is printed on and the row label as printed. */
export interface ActFigure {
  row: string;
  figure: string;
  page: number;
}

export interface ActSection {
  number: number;
  /** The section's name as printed ("Community Health, Department of"). */
  name: string;
  /** The page holding the section heading. */
  page: number;
  totalFunds: ActFigure;
  stateGeneralFunds: ActFigure | null;
}

const SECTION = /^\s*Section (\d+): (.+?)\s*$/;
/** An lc program heading ("17.1. Departmental Administration") or the start of the next section. */
const LC_STOP = /^\s*\d+\.\d+\.\s|^\s*Section \d+:/;
const LC_LINE = /^\s*\d+\s+(.+?)\s+(\(?\$[\d,]+\)?)\s*$/;

function sectionHeading(lines: string[], i: number): { number: number; name: string } | null {
  const m = SECTION.exec(lines[i] ?? "");
  if (!m) return null;
  let name = m[2] ?? "";
  // A long name wraps after a comma ("Behavioral Health and Developmental Disabilities,").
  if (name.endsWith(",")) {
    const next = (lines[i + 1] ?? "").trim();
    if (next && splitLine(next).figures.length === 0) name = `${name} ${next}`;
  }
  return { number: Number(m[1]), name };
}

/**
 * Every section on `pages` that prints a section total (sections of general provisions print
 * none and are passed over). A section's block may run onto the next page.
 */
export function readActSections(text: PageText, layout: ActLayout, pages: number[]): ActSection[] {
  const out: ActSection[] = [];
  for (const page of pages) {
    const here = text(page).split("\n");
    const next = (() => {
      try {
        return text(page + 1).split("\n");
      } catch {
        return [];
      }
    })();
    let found = 0;
    for (const [i] of here.entries()) {
      const heading = sectionHeading(here, i);
      if (!heading) continue;
      found++;
      const block = [
        ...here.slice(i + 1).map((line) => ({ line, page })),
        ...next.map((line) => ({ line, page: page + 1 })),
      ];
      const section =
        layout === "lc" ? lcSection(heading, page, block) : trackingSection(heading, page, block);
      if (section) out.push(section);
    }
    if (found === 0) throw new Error(`p${page}: no section heading`);
  }
  return out;
}

interface BlockLine {
  line: string;
  page: number;
}

function lcSection(
  heading: { number: number; name: string },
  page: number,
  block: BlockLine[],
): ActSection | null {
  let totalFunds: ActFigure | null = null;
  let stateGeneralFunds: ActFigure | null = null;
  for (const { line, page: p } of block) {
    if (LC_STOP.test(line)) break;
    const m = LC_LINE.exec(line);
    if (!m) continue;
    const row = (m[1] ?? "").trim();
    const figure = m[2] ?? "";
    if (row === "Total Funds" && !totalFunds) totalFunds = { row, figure, page: p };
    if (row === "State General Funds" && !stateGeneralFunds)
      stateGeneralFunds = { row, figure, page: p };
  }
  if (!totalFunds) return null;
  return { ...heading, page, totalFunds, stateGeneralFunds };
}

function trackingSection(
  heading: { number: number; name: string },
  page: number,
  block: BlockLine[],
): ActSection | null {
  let final = false;
  let stateGeneralFunds: ActFigure | null = null;
  for (const { line, page: p } of block) {
    if (/^\s*Section \d+:/.test(line)) break;
    if (line.includes("Section Total - Final")) {
      final = true;
      continue;
    }
    if (!final) continue;
    const { label, figures } = splitLine(line);
    if (figures.length !== 4) continue;
    const cc = figures[3]?.text ?? "";
    if (label === "State General Funds" && !stateGeneralFunds)
      stateGeneralFunds = { row: label, figure: cc, page: p };
    if (label === "TOTAL PUBLIC FUNDS")
      return {
        ...heading,
        page,
        totalFunds: { row: label, figure: cc, page: p },
        stateGeneralFunds,
      };
  }
  return null;
}

/** Part I of an act: its fund-source lines, as printed, by label. */
export interface ActPartI {
  /** Every labeled figure of Part I in order: the act's figure (lc) or the CC Revenue (tracking). */
  rows: ActFigure[];
}

/**
 * Part I on `pages`. lc: numbered lines up to the first section heading. tracking: rows with eight
 * figures (Revenue and Change for each of the four versions); the CC Revenue is the seventh.
 */
export function readActPartI(text: PageText, layout: ActLayout, pages: number[]): ActPartI {
  const rows: ActFigure[] = [];
  for (const page of pages) {
    for (const line of text(page).split("\n")) {
      if (SECTION.test(line)) return { rows };
      if (layout === "lc") {
        const m = LC_LINE.exec(line);
        if (m) rows.push({ row: (m[1] ?? "").trim(), figure: m[2] ?? "", page });
        continue;
      }
      const { label, figures } = splitLine(line);
      if (figures.length === 8 && label !== "")
        rows.push({ row: label, figure: figures[6]?.text ?? "", page });
    }
  }
  return { rows };
}

/** The first Part I row with this label. */
export function partIRow(part: ActPartI, row: string): ActFigure {
  const found = part.rows.find((r) => r.row === row);
  if (!found) throw new Error(`Part I has no row "${row}"`);
  return found;
}

/** The printed folio of an act page ("Page 25", "Page 14 of 242"), or null. */
export function actFolio(pageText: string): string | null {
  const m = /\bPage (\d+)(?: of \d+)?\b/.exec(pageText.split("\n").slice(-6).join("\n"));
  return m ? (m[1] ?? null) : null;
}

// ---- The Governor's veto statement ----

/** One line-item veto: the section it strikes from and the state general funds it removes. */
export interface Veto {
  section: number;
  /** Where in the act: "page 150, line 4811". */
  where: string;
  figure: string;
  amount: number;
  /** The page of the statement printing the amount. */
  page: number;
  /**
   * The amount the statement's own account of the vetoed item says the General Assembly
   * appropriated or authorized ("authorizes the appropriation of $317,100 in debt service"), or
   * null when the item names none. A veto strikes the whole item, so the two should agree.
   */
  itemFigure: string | null;
}

/**
 * The line-item vetoes in the Governor's veto and disregard statement on `pages`. Each veto is a
 * sentence "I veto this authorization (page 150, line 4811) in the provisions relative to Section
 * 51: ... and the state general funds of $291,732." or "I veto this appropriation of only the state
 * general funds of $250,000 (page 237, line 364.100) in the provisions relative to Section 47: ...".
 * Every "I veto" must be read as one of these, or the statement is refused: a veto whose amount
 * cannot be read would otherwise be left in the adopted figures. `noise` matches running heads and
 * footers, which are dropped before sentences are joined across lines and pages.
 */
export function readVetoes(text: PageText, pages: number[], noise: RegExp): Veto[] {
  let joined = "";
  const starts: { page: number; at: number }[] = [];
  for (const page of pages) {
    starts.push({ page, at: joined.length });
    for (const line of text(page).split("\n")) {
      if (line.trim() === "" || noise.test(line)) continue;
      joined += ` ${line.trim()}`;
    }
  }
  const pageAt = (offset: number) => {
    let found = starts[0]?.page ?? 0;
    for (const s of starts) if (s.at <= offset) found = s.page;
    return found;
  };
  const sentence =
    /I veto (?:this|the) (?:authorization|appropriation)( of only the state general funds of (\$[\d,]+))? \((page \d+, line [\d.]+)\) in the provisions relative to Section (\d+):[^.$]*?(?:and the state general funds of (\$[\d,]+))?\./g;
  const vetoes: Veto[] = [];
  for (const m of joined.matchAll(sentence)) {
    const figure = m[2] ?? m[5];
    if (!figure) throw new Error(`a veto names no state general funds amount: "${m[0]}"`);
    const at = (m.index ?? 0) + m[0].lastIndexOf(figure);
    const before = joined.slice(0, m.index ?? 0);
    const itemStart = before.lastIndexOf(`Section ${m[4]}, pertaining to`);
    const item = itemStart >= 0 ? before.slice(itemStart) : "";
    const stated = /appropriat(?:e|ion of) (\$[\d,]+)/.exec(item);
    vetoes.push({
      itemFigure: stated?.[1] ?? null,
      section: Number(m[4]),
      where: m[3] ?? "",
      figure,
      amount: money(figure),
      page: pageAt(at),
    });
  }
  const said = joined.match(/\bI veto\b/g)?.length ?? 0;
  if (said !== vetoes.length)
    throw new Error(
      `the statement says "I veto" ${said} times but ${vetoes.length} vetoes were read`,
    );
  return vetoes;
}
