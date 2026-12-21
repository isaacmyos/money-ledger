import { capture, itemAt } from "../../../shared/must.ts";
// Reader for Wisconsin's enacted biennial budget act as the Legislative Reference Bureau publishes
// it (2023 Wisconsin Act 19, 2021 Wisconsin Act 58). Two parts of the act are read, from
// pdftotext -layout text:
//
// - s. 20.005 (1), "SUMMARY OF APPROPRIATIONS — ALL FUNDS": each fiscal year's appropriations by
//   funding source (General Purpose Revenue, Federal Revenue, Program Revenue, Segregated Revenue)
//   and the GRAND TOTAL. Parenthesised rows under a source are its parts and are passed over.
// - s. 20.005 (3), the schedule of appropriations: every appropriation of every agency, with
//   "20.xxx DEPARTMENT TOTALS" after each agency (its GENERAL PURPOSE REVENUE and its
//   TOTAL−ALL SOURCES rows are read) and "STATE TOTALS" at the end. A department's totals block
//   can run onto the next page, after the page's running head.
//
// Partial vetoes. Wisconsin's Governor may strike an appropriation in the schedule or write in a
// smaller amount. The act as published prints the bill as the Legislature passed it, with the
// vetoed text in red and the amount the Governor wrote in boxed, white on black; the summary in
// s. 20.005 (1), the program, department and state totals are printed as passed, before the
// vetoes. Each veto is declared in the place file (where it is printed, which agency, which
// funding source, which years); readVeto reads the struck and written-in amounts from the page
// and returns what the veto removed in each year. ./veto_scan.py finds every red or white amount
// in the schedule from the PDF's colours, so tests/budgets/wi-act.test.ts can confirm that the
// declared vetoes are all of them.
//
// Amounts are whole dollars. "−0−" (U+2212 on both sides) is zero.

export type PageText = (page: number) => string;

/** A funding source as the schedule's SOURCE column prints it. */
export type ScheduleSource = "GPR" | "PR" | "PR−S" | "PR−F" | "SEG" | "SEG−S" | "SEG−L" | "SEG−F";

/** The row of the s. 20.005 (1) summary that a schedule source is counted in. */
export function summarySource(source: ScheduleSource): string {
  if (source === "GPR") return "General Purpose Revenue";
  if (source === "PR−F" || source === "SEG−F") return "Federal Revenue";
  if (source.startsWith("PR")) return "Program Revenue";
  return "Segregated Revenue";
}

const AMOUNT = /^(\d{1,3}(,\d{3})*|[−-]0[−-])$/;

/** "12,349,500" or "−0−" as a number. */
export function amountOf(figure: string): number {
  if (/^[−-]0[−-]$/.test(figure)) return 0;
  if (!/^\d{1,3}(,\d{3})*$/.test(figure)) throw new Error(`not an amount: ${figure}`);
  return Number(figure.replace(/,/g, ""));
}

/** The amounts printed on a line, left to right ("$" signs and words dropped). */
export function amountsOn(line: string): string[] {
  return line
    .trim()
    .split(/\s+/)
    .filter((w) => AMOUNT.test(w));
}

/** The act's page number from the running head ("2023 Wisconsin Act 19 − 22 − ..."). */
export function folio(text: string): string | null {
  const head = text.split("\n").find((l) => l.trim() !== "") ?? "";
  const m = /[−-]\s*(\d+)\s*[−-]/.exec(head);
  return m?.[1] ?? null;
}

export function pageLabel(text: string, page: number): string {
  const f = folio(text);
  return f ? `printed page ${f}` : `PDF page ${page}`;
}

/** One printed row: label, its amounts for the two fiscal years, and where it is. */
export interface ActRow {
  page: number;
  label: string;
  figures: [string, string];
}

function rowOf(page: number, line: string, label: string): ActRow {
  const figures = amountsOn(line.slice(line.indexOf(label) + label.length));
  if (figures.length !== 2)
    throw new Error(`p${page}: "${line.trim()}" has ${figures.length} amounts, expected 2`);
  return { page, label, figures: [itemAt(figures, 0), itemAt(figures, 1)] };
}

// ---- s. 20.005 (1): summary of appropriations, all funds ----

export interface FundSummary {
  /** The funding sources, in printed order. */
  sources: ActRow[];
  total: ActRow;
}

const SUMMARY_TITLE = /^\s*SUMMARY OF APPROPRIATIONS — ALL FUNDS\s*$/;
const SUMMARY_SOURCES = [
  "General Purpose Revenue",
  "Federal Revenue",
  "Program Revenue",
  "Segregated Revenue",
];

export function readFundSummary(pageText: PageText, pages: number[]): FundSummary {
  for (const page of pages) {
    const lines = pageText(page).split("\n");
    const start = lines.findIndex((l) => SUMMARY_TITLE.test(l));
    if (start < 0) continue;
    const sources: ActRow[] = [];
    for (const line of lines.slice(start + 1)) {
      const label = SUMMARY_SOURCES.find((s) => new RegExp(`^\\s*${s}\\s+\\$`).test(line));
      if (label) sources.push(rowOf(page, line, label));
      if (/^\s*GRAND TOTAL\s/.test(line)) {
        const labels = sources.map((s) => s.label);
        if (labels.join("|") !== SUMMARY_SOURCES.join("|"))
          throw new Error(`p${page}: the summary's sources are ${labels.join(", ")}`);
        return { sources, total: rowOf(page, line, "GRAND TOTAL") };
      }
    }
    throw new Error(`p${page}: no GRAND TOTAL after the summary of appropriations`);
  }
  throw new Error("no SUMMARY OF APPROPRIATIONS — ALL FUNDS on the pages given");
}

// ---- s. 20.005 (3): the schedule ----

export interface Department {
  /** "20.115" */
  number: string;
  /** The agency as the schedule's heading prints it: "Agriculture, Trade and Consumer Protection, Department of". */
  name: string;
  /** Page of the heading. */
  page: number;
  /** The department's GENERAL PURPOSE REVENUE row; null when the block prints none. */
  gpr: ActRow | null;
  total: ActRow;
}

export interface Schedule {
  departments: Department[];
  /** STATE TOTALS: the TOTAL−ALL SOURCES figures (printed on the STATE TOTALS line) and GPR. */
  stateTotal: ActRow;
  stateGpr: ActRow;
  /** First and last page of the schedule. */
  pages: [number, number];
}

const FIGURE_LINE = /^\s*Figure: 20\.005 \(3\)\s*$/;
const HEADING = /^\s*(20\.\d{3})\s+([A-Z][A-Za-z,'’. −-]+?)\s*$/;
const DEPT_TOTALS = /^\s*(20\.\d{3}) DEPARTMENT TOTALS\s*$/;

/** The schedule, read from `first` (the page printing "Figure: 20.005 (3)") to STATE TOTALS. */
export function readSchedule(pageText: PageText, first: number, last: number): Schedule {
  const departments: Department[] = [];
  const headings = new Map<string, { name: string; page: number }>();
  let open: { number: string; gpr: ActRow | null } | null = null;
  let started = false;
  for (let page = first; page <= last; page++) {
    for (const line of pageText(page).split("\n")) {
      if (!started) {
        started = FIGURE_LINE.test(line);
        continue;
      }
      const totals = DEPT_TOTALS.exec(line);
      if (totals) {
        if (open) throw new Error(`p${page}: ${open.number} totals block has no TOTAL−ALL SOURCES`);
        open = { number: capture(totals, 1), gpr: null };
        continue;
      }
      if (/^\s*STATE TOTALS\s/.test(line)) {
        if (open) throw new Error(`p${page}: ${open.number} totals block has no TOTAL−ALL SOURCES`);
        const stateTotal = rowOf(page, line, "STATE TOTALS");
        const lines = pageText(page).split("\n");
        const at = lines.indexOf(line);
        const gprLine = lines.slice(at + 1).find((l) => /^\s*GENERAL PURPOSE REVENUE\s/.test(l));
        if (!gprLine) throw new Error(`p${page}: no GENERAL PURPOSE REVENUE under STATE TOTALS`);
        const stateGpr = rowOf(page, gprLine, "GENERAL PURPOSE REVENUE");
        return { departments, stateTotal, stateGpr, pages: [first, page] };
      }
      const heading = HEADING.exec(line);
      if (heading && !open && !headings.has(capture(heading, 1)))
        headings.set(capture(heading, 1), { name: capture(heading, 2).trim(), page });
      if (!open) continue;
      if (/^\s*GENERAL PURPOSE REVENUE\s/.test(line) && open.gpr === null)
        open.gpr = rowOf(page, line, "GENERAL PURPOSE REVENUE");
      if (/^\s*TOTAL−ALL SOURCES\s/.test(line)) {
        const h = headings.get(open.number);
        if (!h) throw new Error(`p${page}: no heading for ${open.number}`);
        departments.push({
          number: open.number,
          name: h.name,
          page: h.page,
          gpr: open.gpr,
          total: rowOf(page, line, "TOTAL−ALL SOURCES"),
        });
        open = null;
      }
    }
  }
  throw new Error(`no STATE TOTALS between pages ${first} and ${last}`);
}

// ---- partial vetoes ----

/** A partial veto of a schedule line, as the place file declares it. */
export interface ScheduleVeto {
  /** PDF page where the struck amounts are printed. */
  page: number;
  /** The agency's statute number: "20.865". */
  agency: string;
  /** The appropriation as printed: "(4) (a) General purpose revenue funds general program supplementation". */
  appropriation: string;
  source: ScheduleSource;
  /** The one line printing the struck (red) amounts, and which fiscal years (0, 1) they are. */
  struck: { line: RegExp; years: (0 | 1)[] };
  /**
   * The one line printing the amounts the Governor wrote in (boxed), and which of its amounts
   * replaces each struck amount, in the same order. Absent when the line is struck to nothing.
   */
  written?: { line: RegExp; positions: number[] };
}

export interface VetoReading {
  veto: ScheduleVeto;
  /** What the veto removes from each fiscal year. */
  cut: [number, number];
  struck: { year: 0 | 1; figure: string }[];
  written: { year: 0 | 1; figure: string }[];
}

function onlyLine(text: string, re: RegExp, page: number): string {
  const found = text.split("\n").filter((l) => re.test(l));
  if (found.length !== 1)
    throw new Error(`p${page}: ${found.length} lines match ${re}, expected 1`);
  return itemAt(found, 0);
}

export function readVeto(pageText: PageText, veto: ScheduleVeto): VetoReading {
  const text = pageText(veto.page);
  const struckFigures = amountsOn(onlyLine(text, veto.struck.line, veto.page));
  if (struckFigures.length !== veto.struck.years.length)
    throw new Error(
      `p${veto.page} ${veto.appropriation}: ${struckFigures.length} struck amounts, expected ${veto.struck.years.length}`,
    );
  const struck = veto.struck.years.map((year, i) => ({ year, figure: itemAt(struckFigures, i) }));
  let written: { year: 0 | 1; figure: string }[] = [];
  if (veto.written) {
    const w = veto.written;
    const figures = amountsOn(onlyLine(text, w.line, veto.page));
    if (w.positions.length !== struck.length)
      throw new Error(
        `p${veto.page} ${veto.appropriation}: one written-in amount per struck amount`,
      );
    written = w.positions.map((p, i) => {
      const figure = figures[p];
      if (figure === undefined)
        throw new Error(`p${veto.page} ${veto.appropriation}: no written-in amount ${p}`);
      return { year: (struck[i] as { year: 0 | 1 }).year, figure };
    });
  }
  const cut: [number, number] = [0, 0];
  for (const s of struck) {
    const w = written.find((x) => x.year === s.year);
    const after = w ? amountOf(w.figure) : 0;
    const before = amountOf(s.figure);
    if (after > before)
      throw new Error(
        `p${veto.page} ${veto.appropriation}: the written-in ${w?.figure} is more than the struck ${s.figure}; a partial veto can only reduce`,
      );
    cut[s.year] += before - after;
  }
  return { veto, cut, struck, written };
}
