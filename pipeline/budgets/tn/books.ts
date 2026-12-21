// Readers for the State of Tennessee's Budget Document, Volume 1 ("The Budget, Fiscal Year
// 2026-2027"), published each February by the Department of Finance and Administration (F&A). The
// summary tables of its Budget Overview and State Revenues sections are read from pdftotext -layout
// text, one page at a time:
//
// - "Comparison of Programs" (by department, six pages): each department's total, all funding
//   sources, in the Actual, Estimated and Recommended years, then two difference columns. Under
//   each department its funding sources (Appropriation, Federal, Current Services and Other
//   Revenue...) and, for K-12 and higher education, the lottery-funded and other programs, which
//   are part of the department's total. The non-General Fund programs (Transportation, Debt
//   Service, Capital Outlay, Facilities Revolving Fund, Cities and Counties) follow the General
//   Fund's grand total and close with "Total State Budget - All Programs".
// - "Departmental Comparison of Appropriations from State Revenues, Recurring and Non-Recurring"
//   (two pages): each department's state appropriation, the current year's ("2025-2026
//   Appropriation") and the budget year's recommendation (base, cost increases, total), in
//   twelve columns. Labels may wrap above and below their figures.
// - "Total State Budget, Comparison of Programs and Revenue Sources": the budget by program (General
//   Fund, Transportation, Debt Service, Capital Outlay, Facilities Revolving Fund, Cities and
//   Counties) and by revenue source (appropriation, bonds, federal, current services and other).
// - "Distribution of Estimated Revenue by Fund": the budget year's state revenue by source and fund.
// - "Comparison of Authorized Positions".
//
// Each reader checks its own input: the figures of every row it reads, the header it starts from,
// that the rows it keeps add up to the printed total. Anything unexpected throws, which blocks the
// place.
import { figureValue } from "../lib/layout.ts";
import { capture, firstItems, itemAt } from "../../../shared/must.ts";

/** A printed figure: "$1,234", "(1,234)", "(0.5%)", "-7.87%", "NA", or a dash. */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)%?\)?%?|[-–—]|NA)$/;

export interface Row {
  /** The label as printed on the figures' line (may be empty when the label wraps). */
  label: string;
  /** Spaces before the label (or before the first figure when there is no label). */
  indent: number;
  figures: string[];
  /** Whether a "$" is printed before the first figure. */
  dollar: boolean;
  /** 1-based line number on the page. */
  line: number;
}

/**
 * Split a line into its label and up to `columns` figures at its right end ("$" signs, standing
 * alone or before a number, are passed over). A line whose last word is not a figure has none and
 * gives null. Everything left of the figures is the label, so a footnote number printed after a
 * label ("Lottery-Funded Programs 1 $ 12,382,900 ...") stays in the label.
 */
export function splitRow(text: string, line: number, columns: number): Row | null {
  const words = text.trim().split(/\s+/);
  const figures: string[] = [];
  let dollar = false;
  let looseDollar = false;
  while (words.length > 0 && figures.length < columns) {
    const last = itemAt(words, -1);
    if (last === "$") {
      words.pop();
      looseDollar = true;
      continue;
    }
    const bare = last.replace(/^\$/, "");
    if (!FIGURE.test(bare)) break;
    figures.unshift(bare);
    words.pop();
    dollar = last.startsWith("$");
    looseDollar = false;
  }
  if (figures.length === 0) return null;
  while (words.at(-1) === "$") {
    words.pop();
    looseDollar = true;
  }
  dollar ||= looseDollar;
  const indent = text.length - text.trimStart().length;
  return { label: words.join(" "), indent, figures, dollar, line };
}

/** A figure's value in whole units; a dash or "NA" is null. */
export function value(figure: string): number | null {
  if (figure === "NA") return null;
  return figureValue(figure.replace(/%/g, ""));
}

function amountOf(row: { figures: string[] }, index: number, what: string): number {
  const figure = row.figures[index];
  if (figure === undefined) throw new Error(`${what}: no column ${index}`);
  const v = value(figure);
  if (v === null) throw new Error(`${what}: column ${index} prints "${figure}"`);
  return v;
}

/** The folio printed at the foot of a Budget Document page ("A-22"), as "printed page A-22". */
export function folioOf(pageText: string, page: number): string {
  const lines = pageText
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
  for (const l of [...lines.slice(-3)].reverse()) {
    const m = /^(?:\S.*\s{3,})?([A-Z]-\d{1,3}|[ivxl]+)$/.exec(l);
    if (m) return `printed page ${m[1]}`;
  }
  // The landscape pages of the Departmental Comparison print their folio between two rows.
  const alone = lines.filter((l) => /^[A-Z]-\d{1,3}$/.test(l));
  if (alone.length === 1) return `printed page ${alone[0]}`;
  return `PDF page ${page}`;
}

// ---- Comparison of Programs ----

export interface ProgramRow {
  /** The department or program as printed (a label wrapped over two lines is joined). */
  name: string;
  /** The allotment code, where printed ("301", "301.50"); null for the non-General Fund programs. */
  code: string | null;
  /** Actual, Estimated, Recommended, and the two differences, as printed. */
  figures: string[];
  page: number;
}

export interface ProgramsTable {
  /** Every department of the General Fund, then every other program, in printed order. */
  rows: ProgramRow[];
  /** "Grand Total - General Fund". */
  generalFundTotal: ProgramRow;
  /** "Total State Budget - All Programs". */
  total: ProgramRow;
}

const PROGRAMS_HEADER = /^\s*Code\s+Department\s+\d{4}-\d{4}\s+\d{4}-\d{4}\s+\d{4}-\d{4}/;
const CODE = /^(\d{3}(?:\.\d{2})?)\s+(.+)$/;

/**
 * The department rows of "Comparison of Programs" over its pages. A department row prints its
 * allotment code and five figures with a "$"; a name that wraps prints its first words alone on
 * the line above. The rows under a department (its funding sources, and the lottery-funded and
 * other programs inside its total) are passed over. After "Grand Total - General Fund" every row
 * printed with a "$" is a program of its own (Transportation, Debt Service Requirements...), up to
 * "Total State Budget - All Programs".
 */
export function readPrograms(pages: { page: number; text: string }[]): ProgramsTable {
  const rows: ProgramRow[] = [];
  let generalFundTotal: ProgramRow | null = null;
  let generalFundRows = 0;
  let total: ProgramRow | null = null;
  for (const { page, text } of pages) {
    const lines = text.split("\n");
    const start = lines.findIndex((l) => PROGRAMS_HEADER.test(l));
    if (start < 0) throw new Error(`Comparison of Programs: no column header on page ${page}`);
    let pendingCode: string | null = null;
    let pendingName = "";
    for (let i = start + 1; i < lines.length; i++) {
      const text = itemAt(lines, i);
      if (text.trim() === "") continue;
      const row = splitRow(text, i + 1, 5);
      if (!row) {
        const m = CODE.exec(text.trim());
        if (m && text.length - text.trimStart().length <= 3) {
          pendingCode = capture(m, 1);
          pendingName = capture(m, 2).trim();
        }
        continue;
      }
      if (!row.dollar) {
        pendingCode = null;
        continue;
      }
      if (row.figures.length !== 5)
        throw new Error(
          `Comparison of Programs p${page} line ${i + 1}: ${row.figures.length} figures, expected 5`,
        );
      let code: string | null = null;
      let name = row.label;
      const m = CODE.exec(row.label);
      if (m && row.indent <= 3) {
        code = capture(m, 1);
        name = capture(m, 2);
      } else if (pendingCode !== null && row.indent <= 12) {
        // "339 Mental Health and Substance Abuse" / "Services $ 783,210,500 ..."
        code = pendingCode;
        name = `${pendingName} ${row.label}`;
      }
      pendingCode = null;
      const entry: ProgramRow = { name: name.trim(), code, figures: row.figures, page };
      if (/^Grand Total - General Fund$/.test(entry.name)) {
        if (generalFundTotal) throw new Error("Comparison of Programs: two General Fund totals");
        generalFundTotal = entry;
        generalFundRows = rows.length;
        continue;
      }
      if (/^Total State Budget - All Programs$/.test(entry.name)) {
        total = entry;
        break;
      }
      if (code !== null || generalFundTotal !== null) rows.push(entry);
    }
    if (total) break;
  }
  if (!generalFundTotal) throw new Error("Comparison of Programs: no Grand Total - General Fund");
  if (!total) throw new Error("Comparison of Programs: no Total State Budget - All Programs");
  // The rows before the General Fund's grand total add up to it, and all rows to the total, in
  // every year's column.
  for (const c of [0, 1, 2]) {
    const sumOf = (list: ProgramRow[]) => list.reduce((a, r) => a + amountOf(r, c, r.name), 0);
    const gf = amountOf(generalFundTotal, c, "Grand Total - General Fund");
    const gfSum = sumOf(rows.slice(0, generalFundRows));
    if (Math.abs(gfSum - gf) > 0.5)
      throw new Error(
        `Comparison of Programs column ${c}: General Fund departments add up to ${gfSum}, the grand total is ${gf}`,
      );
    const all = sumOf(rows);
    const totalValue = amountOf(total, c, "Total State Budget");
    if (Math.abs(all - totalValue) > 0.5)
      throw new Error(
        `Comparison of Programs column ${c}: programs add up to ${all}, the total is ${totalValue}`,
      );
  }
  return { rows, generalFundTotal, total };
}

// ---- Departmental Comparison of Appropriations from State Revenues ----

export interface AppropriationRow {
  name: string;
  /** The twelve figures, as printed. */
  figures: string[];
  page: number;
}

export interface AppropriationsTable {
  /** The departments (not the lottery-funded and other programs printed under two of them). */
  rows: AppropriationRow[];
  total: AppropriationRow;
}

const APPROP_HEADER = /^\s*Program\s+Recurring\s+Recurring\s+Recurring\s+Chg\./;

/**
 * "Departmental Comparison of Appropriations from State Revenues, Recurring and Non-Recurring".
 * Each department prints twelve figures. A label that does not fit prints its first words on the
 * line above the figures and the rest on the line below, indented further. K-12 and higher
 * education print two programs each under the department, indented further; they are part of the
 * department and are not kept.
 */
export function readAppropriations(pages: { page: number; text: string }[]): AppropriationsTable {
  interface Item {
    kind: "label" | "row";
    text: string;
    indent: number;
    figures: string[];
    page: number;
  }
  const items: Item[] = [];
  for (const { page, text } of pages) {
    const lines = text.split("\n");
    const start = lines.findIndex((l) => APPROP_HEADER.test(l));
    if (start < 0) throw new Error(`Departmental Comparison: no column header on page ${page}`);
    for (let i = start + 1; i < lines.length; i++) {
      const t = itemAt(lines, i);
      if (t.trim() === "" || /^\s*[A-Z]-\d{1,3}\s*$/.test(t)) continue;
      const row = splitRow(t, i + 1, 12);
      const indent = t.length - t.trimStart().length;
      if (!row) items.push({ kind: "label", text: t.trim(), indent, figures: [], page });
      else {
        if (row.figures.length !== 12)
          throw new Error(
            `Departmental Comparison p${page} line ${i + 1}: ${row.figures.length} figures, expected 12`,
          );
        items.push({ kind: "row", text: row.label, indent, figures: row.figures, page });
      }
    }
  }
  // Attach wrapped labels: a label line before a row with no label of its own opens that row's
  // label; a label line after it, indented further than where the label opened, continues it.
  interface Built {
    name: string;
    indent: number;
    figures: string[];
    page: number;
  }
  const built: Built[] = [];
  for (let i = 0; i < items.length; i++) {
    const it = itemAt(items, i);
    if (it.kind !== "row") continue;
    let name = it.text;
    let indent = it.indent;
    if (name === "") {
      const before = items[i - 1];
      if (!before || before.kind !== "label")
        throw new Error(`Departmental Comparison p${it.page}: figures with no label`);
      name = before.text;
      indent = before.indent;
      const after = items[i + 1];
      if (after && after.kind === "label" && after.indent > indent) name = `${name} ${after.text}`;
    }
    built.push({ name, indent, figures: it.figures, page: it.page });
  }
  const totalAt = built.findIndex((b) => /^Total( General Fund)?$/.test(b.name));
  if (totalAt < 0) throw new Error("Departmental Comparison: no Total row");
  const total = itemAt(built, totalAt);
  const body = built.slice(0, totalAt);
  const parentIndent = Math.min(...body.map((b) => b.indent));
  const rows = body.filter((b) => b.indent === parentIndent);
  const children = body.filter((b) => b.indent !== parentIndent);
  if (children.some((c) => c.indent < parentIndent))
    throw new Error("Departmental Comparison: a row is indented less than the departments");
  for (const c of [0, 1, 10]) {
    const sum = rows.reduce((a, r) => a + amountOf(r, c, r.name), 0);
    const t = amountOf(total, c, "Total");
    if (Math.abs(sum - t) > 0.5)
      throw new Error(
        `Departmental Comparison column ${c}: departments add up to ${sum}, Total is ${t}`,
      );
  }
  return {
    rows: rows.map((r) => ({ name: r.name, figures: r.figures, page: r.page })),
    total: { name: total.name, figures: total.figures, page: total.page },
  };
}

// ---- Total State Budget, Comparison of Programs and Revenue Sources ----

export interface BlockRow {
  name: string;
  figures: string[];
  line: number;
}

export interface StateBudgetTable {
  /** "I. PROGRAMS": the programs and their total ("ALL PROGRAMS"). */
  programs: BlockRow[];
  programsTotal: BlockRow;
  /** "II. REVENUE SOURCES": the four sources (each printed with a "$" in capitals). */
  sources: BlockRow[];
  total: BlockRow;
}

/**
 * "Total State Budget, Comparison of Programs and Revenue Sources". Part I prints "ALL PROGRAMS"
 * first, then the programs; part II prints each revenue source in capitals with a "$", then the
 * programs it funds; the page ends with "TOTAL STATE BUDGET". Footnote numbers stand alone on the
 * line above the row they mark.
 */
export function readStateBudget(text: string): StateBudgetTable {
  const lines = text.split("\n");
  const partI = lines.findIndex((l) => /^\s*I\. PROGRAMS\s*$/.test(l));
  const partII = lines.findIndex((l) => /^\s*II\. REVENUE SOURCES\s*$/.test(l));
  if (partI < 0 || partII < partI) throw new Error("Total State Budget: parts I and II not found");
  const rowsOf = (from: number, to: number) => {
    const out: (BlockRow & { dollar: boolean; caps: boolean })[] = [];
    for (let i = from; i < to; i++) {
      const t = itemAt(lines, i);
      if (t.trim() === "" || /^\s*\d\s*$/.test(t)) continue;
      const row = splitRow(t, i + 1, 5);
      if (!row) throw new Error(`Total State Budget line ${i + 1}: no figures ("${t.trim()}")`);
      if (row.figures.length !== 5)
        throw new Error(
          `Total State Budget line ${i + 1}: ${row.figures.length} figures, expected 5`,
        );
      out.push({
        name: row.label,
        figures: row.figures,
        line: i + 1,
        dollar: row.dollar,
        caps: !/[a-z]/.test(row.label),
      });
    }
    return out;
  };
  const progRows = rowsOf(partI + 1, partII);
  const head = progRows[0];
  if (!head || head.name !== "ALL PROGRAMS") throw new Error("Total State Budget: no ALL PROGRAMS");
  const totalAt = lines.findIndex((l, i) => i > partII && /^\s*TOTAL STATE BUDGET\b/.test(l));
  if (totalAt < 0) throw new Error("Total State Budget: no TOTAL STATE BUDGET");
  const srcRows = rowsOf(partII + 1, totalAt + 1);
  const total = srcRows.at(-1);
  if (!total || total.name !== "TOTAL STATE BUDGET")
    throw new Error("Total State Budget: no total");
  const sources = srcRows.slice(0, -1).filter((r) => r.caps && r.dollar);
  const strip = ({ name, figures, line }: BlockRow) => ({ name, figures, line });
  return {
    programs: progRows.slice(1).map(strip),
    programsTotal: strip(head),
    sources: sources.map(strip),
    total: strip(total),
  };
}

// ---- Comparison of Authorized Positions ----

export interface PositionsTable {
  /** State agencies' General Fund, Transportation, and Higher Education's total positions. */
  rows: BlockRow[];
  /** "III. TOTAL STATE AGENCIES AND HIGHER EDUCATION": Total Positions. */
  total: BlockRow;
}

/** "Comparison of Authorized Positions, State Agencies and Higher Education". */
export function readPositions(text: string): PositionsTable {
  const lines = text.split("\n");
  const at = (re: RegExp, from = 0) => {
    const i = lines.findIndex((l, j) => j >= from && re.test(l));
    if (i < 0) throw new Error(`Authorized Positions: ${re} not found`);
    return i;
  };
  const rowAt = (i: number, re: RegExp): BlockRow => {
    const row = splitRow(itemAt(lines, i), i + 1, 4);
    // "General Fund 1" prints a footnote number between the label and the figures.
    const label = row?.label.replace(/\s+\d$/, "") ?? "";
    if (!row || !re.test(label)) throw new Error(`Authorized Positions line ${i + 1}: not ${re}`);
    if (row.figures.length !== 4)
      throw new Error(`Authorized Positions line ${i + 1}: ${row.figures.length} figures`);
    return { name: label, figures: row.figures, line: i + 1 };
  };
  const agencies = at(/^\s*I\. STATE AGENCIES\s*$/);
  const higher = at(/^\s*II\. HIGHER EDUCATION\s*$/, agencies);
  const all = at(/^\s*III\. TOTAL STATE AGENCIES AND HIGHER EDUCATION\s*$/, higher);
  const gf = rowAt(at(/^\s*General Fund\b/, agencies), /^General Fund$/);
  const dot = rowAt(
    at(/^\s*Department of Transportation\b/, agencies),
    /^Department of Transportation$/,
  );
  const agencyTotal = rowAt(at(/^\s*Total State Agencies\b/, agencies), /^Total State Agencies$/);
  const he = rowAt(at(/^\s*Total Positions\b/, higher), /^Total Positions$/);
  const total = rowAt(at(/^\s*Total Positions\b/, all), /^Total Positions$/);
  for (const c of [0, 1, 2]) {
    const a = amountOf(gf, c, "General Fund") + amountOf(dot, c, "Transportation");
    if (a !== amountOf(agencyTotal, c, "Total State Agencies"))
      throw new Error(`Authorized Positions column ${c}: agencies do not add up`);
  }
  if (!(gf.line < dot.line && dot.line < higher + 1 && he.line < all + 1))
    throw new Error("Authorized Positions: rows out of order");
  return {
    rows: [
      { ...gf, name: "General Fund" },
      { ...dot, name: "Department of Transportation" },
      { ...he, name: "Total Positions" },
    ],
    total,
  };
}

// ---- General Fund and Education Fund, Comparison of Appropriation Requirements ----

export interface RequirementsRow {
  label: string;
  /** TOTAL, RECURRING, NON-RECURRING, as printed. */
  figures: string[];
  line: number;
}

/**
 * "General Fund and Education Fund, Comparison of Appropriation Requirements and State Revenues,
 * Fiscal Year <yyyy-yyyy>": the rows of part I (appropriation requirements), each with its total,
 * recurring and non-recurring figures. Checks the page is for the fiscal year asked for and that
 * every row's recurring and non-recurring figures add up to its total.
 */
export function readRequirements(text: string, fiscalYear: number): RequirementsRow[] {
  const lines = text.split("\n");
  const label = `${fiscalYear - 1}-${fiscalYear}`;
  const titleAt = lines.findIndex((l) =>
    l.includes("Comparison of Appropriation Requirements and State Revenues"),
  );
  if (
    titleAt < 0 ||
    !lines.slice(titleAt, titleAt + 4).some((l) => l.includes(`Fiscal Year ${label}`))
  )
    throw new Error(`Appropriation Requirements: not the statement for fiscal year ${label}`);
  const header = lines.findIndex((l) => /^\s*TOTAL\s+RECURRING\s+NON-RECURRING\s*$/.test(l));
  const end = lines.findIndex((l) => /^\s*II\. GENERAL FUND REVENUES/.test(l));
  if (header < 0 || end < header) throw new Error("Appropriation Requirements: no part I");
  const rows: RequirementsRow[] = [];
  for (let i = header + 1; i < end; i++) {
    const row = splitRow(itemAt(lines, i), i + 1, 3);
    if (!row || row.label === "") continue;
    if (row.figures.length !== 3)
      throw new Error(`Appropriation Requirements line ${i + 1}: ${row.figures.length} figures`);
    const [t, r, n] = firstItems(
      row.figures.map((f) => value(f) ?? 0),
      3,
    );
    if (Math.abs(r + n - t) > 0.5)
      throw new Error(`Appropriation Requirements line ${i + 1}: ${r} + ${n} is not ${t}`);
    rows.push({ label: row.label, figures: row.figures, line: i + 1 });
  }
  return rows;
}
