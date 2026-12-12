// Reader for Florida's General Appropriations Act and the Governor's recommended act, which the
// Executive Office of the Governor prints in the same bill form. Both end with the act's own grand
// total ("TOTAL THIS GENERAL APPROPRIATION ACT") and, in most years, three summary schedules
// marked "(FOR INFORMATION ONLY)":
//
// - SUMMARY FOR ALL SECTIONS: General Revenue, trust funds and all funds by appropriation category
//   (state operations, aid to local governments, Medicaid, fixed capital outlay...), whole dollars.
// - SUMMARY BY SECTION BY DEPARTMENT: each department's General Revenue, Lottery, PECO, Tobacco,
//   other trust funds, all funds and positions, in millions of dollars to one decimal. Its last part,
//   "OPERATING AND FIXED CAPITAL OUTLAY", is the one read here. The Department of Education is
//   printed twice there (Section 1, the Lottery trust fund, and Section 2, all other funds); the
//   "EDUCATION RECAP" under Section 2 splits the two together into five parts (early learning,
//   public schools, colleges, universities, other), and those five are the table's education lines.
//
// The stage of every figure comes from the edition printed at the top of each page, never from a
// column header: "FISCAL YEAR 2026-2027 GOVERNOR'S RECOMMENDED GENERAL APPROPRIATIONS ACT" is the
// Governor's proposal, and "ENROLLED ... LEGISLATURE" is the act as both chambers passed it. Each
// figure's column is recorded as "<edition>: <column header> / <column>", which the approved
// stage aliases (lib/stage-aliases.ts) read.
import type { BudgetCite, BudgetLine, BudgetStage, BudgetValue } from "../../../schema/budgets.ts";
import { figureValue } from "../lib/layout.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import { aliasStage } from "../lib/stage-aliases.ts";

/** Page text by 1-based PDF page index (pdftotext -layout). */
export type PageText = (page: number) => string;

const FIGURE = /^\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?$/;
const RULE = /^\s*_{10,}\s*$/;
const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

/** The edition printed above the first rule of a page: "ENROLLED HB 5001E, ENGROSSED 1 2026 LEGISLATURE". */
export function editionOf(text: string): string {
  const lines = text.split("\n");
  const rule = lines.findIndex((l) => RULE.test(l));
  if (rule < 0) throw new Error("no rule under the page header");
  const edition = collapse(lines.slice(0, rule).join(" "));
  if (edition === "") throw new Error("the page header is empty");
  return edition;
}

/** The stage an edition names: the Governor's recommended act, or the enrolled act. */
export function editionStage(edition: string): BudgetStage {
  if (
    /^FISCAL YEAR (19|20)\d{2}-((19|20)\d{2}|\d{2}) GOVERNOR[’']S RECOMMENDED GENERAL APPROPRIATIONS ACT$/.test(
      edition,
    )
  )
    return "proposed";
  if (/^ENROLLED\b.*\bLEGISLATURE\b/.test(edition)) return "adopted";
  throw new Error(`"${edition}" is neither the Governor's recommended act nor an enrolled act`);
}

/** "printed page 546", from the folio printed alone on the page's last line. */
export function folioLabel(text: string, page: number): string {
  const last = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "")
    .at(-1);
  return last && /^\d{1,4}$/.test(last) ? `printed page ${last}` : `PDF page ${page}`;
}

/** A column label the stage aliases read, checked against the edition's stage. */
export function columnLabel(edition: string, column: string): string {
  const label = `${edition}: ${column}`;
  const stage = editionStage(edition);
  if (aliasStage(label) !== stage)
    throw new Error(`"${label}" is not read as the ${stage} stage by the approved aliases`);
  return label;
}

interface Token {
  text: string;
  end: number;
}

function tokens(line: string): Token[] {
  return [...line.matchAll(/\S+/g)].map((m) => ({
    text: m[0],
    end: (m.index ?? 0) + m[0].length,
  }));
}

/**
 * A row's label (dot leaders dropped) and its trailing figures with their end columns. At most
 * `max` figures are taken, so a label ending in a number ("TOTAL SECTION 1") keeps it.
 */
function splitRow(line: string, max = Infinity): { label: string; figures: Token[] } {
  const words = tokens(line);
  const figures: Token[] = [];
  while (figures.length < max && words.length > 0 && FIGURE.test((words.at(-1) as Token).text))
    figures.unshift(words.pop() as Token);
  const label = collapse(words.map((w) => w.text).join(" ")).replace(/(\s*\.)+$/, "");
  return { label, figures };
}

/** The end column of each run of dashes under a column header. */
function columnEnds(dashes: string): number[] {
  return [...dashes.matchAll(/-{6,}/g)].map((m) => (m.index ?? 0) + m[0].length);
}

/** Which column each figure sits under: the nearest column end, at most 4 characters away. */
function placeFigures(figures: Token[], ends: number[], where: string): Map<number, string> {
  const placed = new Map<number, string>();
  for (const f of figures) {
    let best = -1;
    let gap = Infinity;
    ends.forEach((end, i) => {
      const d = Math.abs(end - f.end);
      if (d < gap) {
        gap = d;
        best = i;
      }
    });
    if (best < 0 || gap > 4) throw new Error(`${where}: "${f.text}" is under no column`);
    if (placed.has(best)) throw new Error(`${where}: two figures under one column`);
    placed.set(best, f.text);
  }
  return placed;
}

const value = (figure: string, where: string): number => {
  const v = figureValue(figure);
  if (v === null) throw new Error(`${where}: dash`);
  return v;
};

/** The column header line under "(FOR INFORMATION ONLY)": "GOV REC FY 2026-27", "CR/HB 5001E 2026". */
function scheduleColumn(lines: string[], where: string): { header: string; at: number } {
  const info = lines.findIndex((l) => l.trim() === "(FOR INFORMATION ONLY)");
  if (info < 0) throw new Error(`${where}: no "(FOR INFORMATION ONLY)" line`);
  for (let i = info + 1; i < lines.length; i++) {
    const t = collapse(lines[i] as string);
    if (t !== "") return { header: t, at: i };
  }
  throw new Error(`${where}: no column header`);
}

// ---- the act's own total ----

export const ACT_TOTAL = "TOTAL THIS GENERAL APPROPRIATION ACT";
const ACT_ROWS = [
  "FROM GENERAL REVENUE FUND",
  "FROM TRUST FUNDS",
  "TOTAL POSITIONS",
  "TOTAL ALL FUNDS",
] as const;
export type ActRow = (typeof ACT_ROWS)[number];

export interface ActTotals {
  edition: string;
  page: number;
  pageLabel: string;
  figures: Record<ActRow, BudgetValue>;
}

/** The act's grand total block on `page`: General Revenue, trust funds, positions and all funds. */
export function readActTotals(pageText: PageText, page: number, doc: string): ActTotals {
  const text = pageText(page);
  const edition = editionOf(text);
  const where = `${doc} p${page}`;
  const lines = text.split("\n");
  const start = lines.findIndex((l) => l.trim() === ACT_TOTAL);
  if (start < 0) throw new Error(`${where}: no "${ACT_TOTAL}" heading`);
  const pageLabel = folioLabel(text, page);
  const column = columnLabel(edition, ACT_TOTAL);
  const figures = {} as Record<ActRow, BudgetValue>;
  for (const line of lines.slice(start + 1, start + 16)) {
    const { label, figures: f } = splitRow(line);
    const row = ACT_ROWS.find((r) => r === label);
    if (!row) continue;
    if (f.length !== 1) throw new Error(`${where}: "${row}" has ${f.length} figures`);
    const receipt: BudgetCite = { doc, page, pageLabel, table: ACT_TOTAL, row, column };
    figures[row] = { amount: value((f[0] as Token).text, where), receipt };
  }
  for (const row of ACT_ROWS)
    if (!figures[row]) throw new Error(`${where}: no "${row}" under "${ACT_TOTAL}"`);
  const gr = figures["FROM GENERAL REVENUE FUND"].amount;
  const trust = figures["FROM TRUST FUNDS"].amount;
  if (gr + trust !== figures["TOTAL ALL FUNDS"].amount)
    throw new Error(`${where}: General Revenue plus trust funds is not the act's total`);
  return { edition, page, pageLabel, figures };
}

// ---- SUMMARY FOR ALL SECTIONS: appropriation categories ----

export const ALL_SECTIONS_TITLE = "SUMMARY FOR ALL SECTIONS (FOR INFORMATION ONLY)";
const ALL_SECTIONS_COLUMNS = ["GEN REVENUE", "TRUST FUNDS", "ALL FUNDS"] as const;
export type AllSectionsColumn = (typeof ALL_SECTIONS_COLUMNS)[number];

export interface PrintedRow<C extends string> {
  label: string;
  page: number;
  pageLabel: string;
  values: Partial<Record<C, number>>;
}

export interface AllSections {
  edition: string;
  header: string;
  /** One row per appropriation category: its "TOTAL <category>" row. */
  categories: PrintedRow<AllSectionsColumn>[];
  total: PrintedRow<AllSectionsColumn>;
  column(c: AllSectionsColumn): string;
}

/** The category totals of SUMMARY FOR ALL SECTIONS, which runs over `pages`, and its grand total. */
export function readAllSections(pageText: PageText, pages: number[], doc: string): AllSections {
  let edition = "";
  let header = "";
  const categories: PrintedRow<AllSectionsColumn>[] = [];
  for (const page of pages) {
    const text = pageText(page);
    const where = `${doc} p${page}`;
    const lines = text.split("\n");
    if (!lines.some((l) => l.trim() === "SUMMARY FOR ALL SECTIONS"))
      throw new Error(`${where}: not a page of SUMMARY FOR ALL SECTIONS`);
    const e = editionOf(text);
    const col = scheduleColumn(lines, where);
    if (edition && (e !== edition || col.header !== header))
      throw new Error(`${where}: another edition or column than the first page`);
    edition = e;
    header = col.header;
    const names = lines.findIndex((l) => /GEN REVENUE\s+TRUST FUNDS\s+ALL FUNDS/.test(l));
    if (names < 0) throw new Error(`${where}: no GEN REVENUE / TRUST FUNDS / ALL FUNDS header`);
    const ends = columnEnds(lines[names + 1] ?? "");
    if (ends.length !== 3) throw new Error(`${where}: expected three columns under the header`);
    const pageLabel = folioLabel(text, page);
    for (const [i, line] of lines.entries()) {
      if (i <= names + 1) continue;
      const { label, figures } = splitRow(line);
      if (!label.startsWith("TOTAL ") || figures.length === 0) continue;
      const placed = placeFigures(figures, ends, `${where} "${label}"`);
      const values: Partial<Record<AllSectionsColumn, number>> = {};
      for (const [c, f] of placed)
        values[ALL_SECTIONS_COLUMNS[c] as AllSectionsColumn] = value(f, where);
      const row = { label, page, pageLabel, values };
      if (label === "TOTAL ALL SECTIONS")
        return {
          edition,
          header,
          categories,
          total: row,
          column: (c) => columnLabel(edition, `${header} / ${c}`),
        };
      if (values["ALL FUNDS"] === undefined)
        throw new Error(`${where}: "${label}" prints no all-funds figure`);
      categories.push(row);
    }
  }
  throw new Error(`${doc}: no "TOTAL ALL SECTIONS" row`);
}

// ---- SUMMARY BY SECTION BY DEPARTMENT: operating and fixed capital outlay ----

export const DEPARTMENT_TITLE =
  "SUMMARY BY SECTION BY DEPARTMENT (FOR INFORMATION ONLY): OPERATING AND FIXED CAPITAL OUTLAY ($ IN MILLIONS)";
export const DEPARTMENT_COLUMNS = [
  "GENERAL REVENUE",
  "LOTTERY",
  "PECO",
  "TOBACCO",
  "OTHER TRUST",
  "ALL FUNDS",
  "POSITIONS",
] as const;
export type DepartmentColumn = (typeof DEPARTMENT_COLUMNS)[number];

export interface DepartmentSummary {
  edition: string;
  header: string;
  /** Departments of sections 3 to 7, and the five parts of the education recap. */
  lines: (PrintedRow<DepartmentColumn> & { section: number })[];
  total: PrintedRow<DepartmentColumn>;
  column(c: DepartmentColumn): string;
}

const OFCO = "OPERATING AND FIXED CAPITAL OUTLAY";

/** Lines add to their total within the printed rounding (half a unit per figure). */
function addsUp(
  rows: PrintedRow<DepartmentColumn>[],
  total: PrintedRow<DepartmentColumn>,
  what: string,
): void {
  for (const c of DEPARTMENT_COLUMNS) {
    const unit = c === "POSITIONS" ? 0.01 : 0.1;
    const sum = rows.reduce((acc, r) => acc + (r.values[c] ?? 0), 0);
    const slack = (unit * (rows.length + 1)) / 2 + 1e-9;
    if (Math.abs(sum - (total.values[c] ?? 0)) > slack)
      throw new Error(`${what}: ${c} lines add to ${sum.toFixed(2)}, printed ${total.values[c]}`);
  }
}

/**
 * The "OPERATING AND FIXED CAPITAL OUTLAY" part of SUMMARY BY SECTION BY DEPARTMENT, which starts
 * on the first of `pages` and ends on the last with "TOTAL OPERATING AND FCO". Each section's
 * departments are checked against its total, the education recap against sections 1 and 2, and
 * the section totals against the grand total, before the lines are returned.
 */
export function readDepartments(
  pageText: PageText,
  pages: number[],
  doc: string,
): DepartmentSummary {
  let edition = "";
  let header = "";
  const lines: DepartmentSummary["lines"] = [];
  const sections = new Map<number, PrintedRow<DepartmentColumn>[]>();
  const sectionTotals = new Map<number, PrintedRow<DepartmentColumn>>();
  const recap: PrintedRow<DepartmentColumn>[] = [];
  let recapTotal: PrintedRow<DepartmentColumn> | null = null;
  let section = 0;
  let inRecap = false;
  for (const page of pages) {
    const text = pageText(page);
    const where = `${doc} p${page}`;
    const rows = text.split("\n");
    if (!rows.some((l) => l.trim() === "SUMMARY BY SECTION BY DEPARTMENT"))
      throw new Error(`${where}: not a page of SUMMARY BY SECTION BY DEPARTMENT`);
    const e = editionOf(text);
    const col = scheduleColumn(rows, where);
    if ((rows[col.at + 1] ?? "").trim() !== "($ IN MILLIONS)")
      throw new Error(`${where}: the table is not in millions`);
    if (edition && (e !== edition || col.header !== header))
      throw new Error(`${where}: another edition or column than the first page`);
    edition = e;
    header = col.header;
    const names = rows.findIndex((l) =>
      /REVENUE\s+LOTTERY\s+PECO\s+TOBACCO\s+TRUST\s+FUNDS\s+POSITIONS/.test(l),
    );
    if (names < 1 || !/GENERAL\s+OTHER\s+ALL/.test(rows[names - 1] ?? ""))
      throw new Error(`${where}: the column names are not the expected seven`);
    const ends = columnEnds(rows[names + 1] ?? "");
    if (ends.length !== 7) throw new Error(`${where}: expected seven columns`);
    const start = rows.findIndex((l) => l.trim() === OFCO);
    if (start < 0) throw new Error(`${where}: no "${OFCO}" part`);
    const pageLabel = folioLabel(text, page);
    for (const line of rows.slice(start + 1)) {
      const trimmed = line.trim();
      const heading = /^SECTION (\d) - /.exec(trimmed);
      if (heading) {
        section = Number(heading[1]);
        continue;
      }
      if (trimmed === "EDUCATION RECAP") {
        if (section !== 2) throw new Error(`${where}: education recap outside section 2`);
        inRecap = true;
        continue;
      }
      const { label, figures } = splitRow(line, 7);
      if (figures.length === 0 || label === "") continue;
      if (figures.length !== 7)
        throw new Error(`${where}: "${label}" has ${figures.length} figures, expected 7`);
      const placed = placeFigures(figures, ends, `${where} "${label}"`);
      const values: Partial<Record<DepartmentColumn, number>> = {};
      for (const [c, f] of placed)
        values[DEPARTMENT_COLUMNS[c] as DepartmentColumn] = value(f, where);
      const row = { label, page, pageLabel, values };
      if (label === "TOTAL OPERATING AND FCO") {
        for (const [s, rowsOf] of sections) {
          const t = sectionTotals.get(s);
          if (!t) throw new Error(`${doc}: section ${s} has no total`);
          addsUp(rowsOf, t, `${doc} section ${s}`);
        }
        const one = sectionTotals.get(1);
        const two = sectionTotals.get(2);
        if (!one || !two || !recapTotal)
          throw new Error(`${doc}: no education recap, or no sections 1 and 2`);
        addsUp(recap, recapTotal, `${doc} education recap`);
        addsUp([one, two], recapTotal, `${doc} education recap against sections 1 and 2`);
        addsUp([...sectionTotals.values()], row, `${doc} sections against the total`);
        return {
          edition,
          header,
          lines,
          total: row,
          column: (c) => columnLabel(edition, `${header} / ${c}`),
        };
      }
      const sectionTotal = /^TOTAL SECTION (\d)$/.exec(label);
      if (sectionTotal) {
        if (Number(sectionTotal[1]) !== section)
          throw new Error(`${where}: "${label}" under section ${section}`);
        sectionTotals.set(section, row);
        continue;
      }
      if (label === "TOTAL EDUCATION RECAP") {
        recapTotal = row;
        inRecap = false;
        continue;
      }
      if (label.startsWith("TOTAL")) throw new Error(`${where}: unexpected total "${label}"`);
      if (section === 0) throw new Error(`${where}: "${label}" before any section`);
      if (inRecap) {
        recap.push(row);
        lines.push({ ...row, section });
        continue;
      }
      sections.set(section, [...(sections.get(section) ?? []), row]);
      // Sections 1 and 2 hold only the Department of Education, whose lines are the recap's.
      if (section > 2) lines.push({ ...row, section });
      else if (!/^EDUCATION, DEPT OF$/.test(label))
        throw new Error(
          `${where}: "${label}" in section ${section}, which should hold only Education`,
        );
    }
  }
  throw new Error(`${doc}: no "TOTAL OPERATING AND FCO" row`);
}

// ---- lines ----

/** A table line from a printed row, with its receipt. */
export function printedLine(
  row: PrintedRow<string>,
  amount: number,
  cite: { doc: string; table: string; column: string },
  aliases: Readonly<Record<string, string>>,
): BudgetLine {
  const { name, key } = normalizeLabel(row.label, aliases);
  return {
    key,
    name,
    original: row.label,
    amount,
    receipt: {
      doc: cite.doc,
      page: row.page,
      pageLabel: row.pageLabel,
      table: cite.table,
      row: row.label,
      column: cite.column,
    },
  };
}
