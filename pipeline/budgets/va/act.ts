// Readers for Virginia's budget bill and Appropriation Act, from pdftotext -layout page text. The
// Governor's budget bill as introduced (House Document No. 1) and the enacted act as the Legislative
// Information System (LIS) prints them share one layout:
// - § 3 at the front states the general fund resources and the nongeneral fund revenues the
//   appropriations are based on, first year and second year (resources);
// - Part 1 (Operating Expenses) closes each department and secretarial area with a
//   "TOTAL FOR <AREA>" line (first year and second year appropriations), followed by its positions
//   ("General Fund Positions", "Nongeneral Fund Positions", "Position Level") and its fund sources
//   ("Fund Sources: General", "Special", ...), and ends with "TOTAL FOR PART 1: OPERATING EXPENSES"
//   and the same position and fund-source lines for the whole of Part 1 (totalBlocks).
// The introduced bill numbers its lines in the left margin; those numbers are removed first.
// Every reader returns the figures as printed with the page they are on, and throws when a block's
// fund sources or positions do not add up to its printed total.
import { execFileSync } from "node:child_process";

/** A page's text, with its 1-based PDF page index. */
export interface PageText {
  page: number;
  text: string;
}

/** A printed line, cleaned, with the page it is on. */
export interface Line {
  page: number;
  text: string;
}

/** Two printed figures (first year, second year) and where they are. */
export interface Pair {
  page: number;
  /** The row label as printed ("Fund Sources: General", "Position Level"). */
  label: string;
  values: [number, number];
}

/** One "TOTAL FOR ..." block of Part 1. */
export interface TotalBlock {
  /** The total's label as printed, wrapped lines joined: "TOTAL FOR OFFICE OF EDUCATION". */
  label: string;
  /** The page of the line that prints the two figures. */
  page: number;
  values: [number, number];
  /**
   * The figures as printed, when the act wraps a figure's last digits onto the next line
   * ("$102,511,360,89" over "5"); null when each figure is printed whole on its line.
   */
  wrapped: [string, string] | null;
  /** "General Fund Positions", "Nongeneral Fund Positions", "Position Level", where printed. */
  positions: Pair[];
  /** The fund-source lines, first one labeled "Fund Sources: <fund>". */
  funds: Pair[];
}

/** Whole pages of a PDF in one pdftotext run, split at form feeds (index 0 is page 1). */
export function wholeDocumentPages(absPath: string): string[] {
  const text = execFileSync("pdftotext", ["-layout", absPath, "-"], {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
  return text.split("\f");
}

/**
 * The lines of a page, trimmed. In the introduced bill every line starts with its line number in
 * the margin ("27               TOTAL FOR PART 1"), which is removed.
 */
export function cleanLines(text: string, lineNumbers: boolean): string[] {
  return text.split("\n").map((raw) => {
    const line = raw.replace(/\s+$/, "");
    if (!lineNumbers) return line.trim();
    return line.replace(/^\s{0,8}\d{1,2}(?=\s|$)/, "").trim();
  });
}

const MONEY = /^\(?-?\$\d{1,3}(,\d{3})*\)?$/;
/** A money figure as printed, possibly cut short where the act wraps its last digits. */
const MONEY_LOOSE = /^\(?-?\$[\d,]+\)?$/;
const FTE = /^\d{1,3}(,\d{3})*\.\d{2}$/;

/** "$1,234" -> 1234; "($500,000)" -> -500000. */
export function money(text: string): number {
  if (!MONEY.test(text)) throw new Error(`not a whole-dollar figure: "${text}"`);
  const negative = text.startsWith("(") || text.includes("-");
  const n = Number(text.replace(/[^\d]/g, ""));
  return negative ? -n : n;
}

/** A line's label and the two figures printed at its right end, or null. */
function twoFigures(
  line: string,
  loose = false,
): { label: string; figures: [string, string] } | null {
  const words = line.split(/\s+/);
  if (words.length < 2) return null;
  const pattern = loose ? MONEY_LOOSE : MONEY;
  const b = words.at(-1) ?? "";
  const a = words.at(-2) ?? "";
  if (!pattern.test(a) || !pattern.test(b)) return null;
  return { label: words.slice(0, -2).join(" "), figures: [a, b] };
}

/** Running page headers and footers: the column heads, the item number, the folio, rules. */
function isPageFurniture(line: string): boolean {
  return (
    line === "" ||
    /Item Details\(\$\)|Appropriations\(\$\)/.test(line) ||
    /^(ITEM [\d.]+\s+)?First Year\s+Second Year/.test(line) ||
    /^FY\d{4}\s+FY\d{4}/.test(line) ||
    /^ITEM [\d.]+$/.test(line) ||
    /^\d{1,4}$/.test(line) ||
    /^_+$/.test(line) ||
    /^\.$/.test(line)
  );
}

const POSITION_LABELS = ["General Fund Positions", "Nongeneral Fund Positions", "Position Level"];

/**
 * Every "TOTAL FOR ..." block of Part 1, in order, through "TOTAL FOR PART 1: OPERATING EXPENSES"
 * (the last one). `pages` must hold every page with such a line and the page after each (where a
 * block's fund sources may continue), in order.
 */
export function totalBlocks(pages: PageText[], lineNumbers: boolean): TotalBlock[] {
  const lines: Line[] = pages.flatMap((p) =>
    cleanLines(p.text, lineNumbers).map((text) => ({ page: p.page, text })),
  );
  const blocks: TotalBlock[] = [];
  let i = 0;
  while (i < lines.length) {
    const start = lines[i] as Line;
    if (!/^TOTAL FOR /.test(start.text)) {
      i++;
      continue;
    }
    // The label, over up to four lines, ends on the line that prints the two figures.
    const labelParts: string[] = [];
    let found: { label: string; figures: [string, string] } | null = null;
    let at = i;
    for (; at < lines.length && at < i + 5; at++) {
      const text = (lines[at] as Line).text;
      found = twoFigures(text, true);
      if (found) {
        if (found.label) labelParts.push(found.label);
        break;
      }
      if (text === "" || (at > i && !/^[A-Z][A-Z0-9 ,:&'.-]*$/.test(text)))
        throw new Error(`p${start.page}: "${start.text}" has no figures`);
      labelParts.push(text);
    }
    if (!found) throw new Error(`p${start.page}: "${start.text}" has no figures`);
    const figureLine = lines[at] as Line;
    const label = labelParts.join(" ");
    // Figures too long for the column wrap their last digits onto the next line.
    let wrapped: [string, string] | null = null;
    let figures = found.figures;
    at++;
    if (!figures.every((f) => MONEY.test(f))) {
      const next = (lines[at] as Line | undefined)?.text ?? "";
      const tails = next.split(/\s+/);
      const joined = figures.map((f) => (MONEY.test(f) ? f : f + (tails.shift() ?? "")));
      if (!/^\d+(\s+\d+)?$/.test(next) || tails.length > 0 || !joined.every((f) => MONEY.test(f)))
        throw new Error(`p${figureLine.page}: "${label}" prints ${figures.join(" ")}`);
      wrapped = figures;
      figures = joined as [string, string];
      at++;
    }
    const block: TotalBlock = {
      label,
      page: figureLine.page,
      values: [money(figures[0]), money(figures[1])],
      wrapped,
      positions: [],
      funds: [],
    };
    // Positions and fund sources follow, possibly across a page break.
    for (; at < lines.length; at++) {
      const line = lines[at] as Line;
      const text = line.text;
      // A block continues at most onto the next page; the pages given need not be consecutive.
      if (line.page > figureLine.page + 1) break;
      if (isPageFurniture(text)) continue;
      const pos =
        /^(General Fund Positions|Nongeneral Fund Positions|Position Level)\s+(\S+)\s+(\S+)$/.exec(
          text,
        );
      if (pos && block.funds.length === 0) {
        const [a, b] = [pos[2] as string, pos[3] as string];
        if (!FTE.test(a) || !FTE.test(b))
          throw new Error(`p${line.page}: "${label}" positions "${text}"`);
        block.positions.push({
          page: line.page,
          label: pos[1] as string,
          values: [Number(a.replace(/,/g, "")), Number(b.replace(/,/g, ""))],
        });
        continue;
      }
      const row = twoFigures(text);
      if (row && /^Fund Sources:\s+\S/.test(row.label) && block.funds.length === 0) {
        block.funds.push({
          page: line.page,
          label: row.label.replace(/\s+/g, " "),
          values: [money(row.figures[0]), money(row.figures[1])],
        });
        continue;
      }
      if (
        row &&
        block.funds.length > 0 &&
        /^[A-Z][A-Za-z ]+$/.test(row.label) &&
        !/^(TOTAL|Total|Grand Total)\b/.test(row.label)
      ) {
        block.funds.push({
          page: line.page,
          label: row.label,
          values: [money(row.figures[0]), money(row.figures[1])],
        });
        continue;
      }
      break;
    }
    checkBlock(block);
    blocks.push(block);
    i = at;
    if (/^TOTAL FOR PART 1\b/.test(label)) return blocks;
  }
  throw new Error("no TOTAL FOR PART 1 line");
}

/** A block's fund sources add up to its total, and its positions to its position level. */
function checkBlock(b: TotalBlock): void {
  for (const k of [0, 1] as const) {
    if (b.funds.length > 0) {
      const sum = b.funds.reduce((acc, f) => acc + f.values[k], 0);
      if (sum !== b.values[k])
        throw new Error(
          `p${b.page}: the fund sources of "${b.label}" add up to ${sum}, the total is ${b.values[k]}`,
        );
    } else if (b.values[k] !== 0) {
      throw new Error(`p${b.page}: "${b.label}" prints no fund sources`);
    }
    const pos = (name: string) => b.positions.find((p) => p.label === name)?.values[k];
    const level = pos("Position Level");
    const parts = [pos("General Fund Positions"), pos("Nongeneral Fund Positions")];
    if (b.positions.length > 0 && level === undefined)
      throw new Error(`p${b.page}: "${b.label}" prints positions but no position level`);
    if (level !== undefined) {
      const sum = parts.reduce<number>((acc, x) => acc + (x ?? 0), 0);
      if (Math.abs(sum - level) > 0.005)
        throw new Error(
          `p${b.page}: the positions of "${b.label}" add up to ${sum}, the position level is ${level}`,
        );
    }
  }
  for (const p of b.positions)
    if (!POSITION_LABELS.includes(p.label)) throw new Error(`unexpected position line ${p.label}`);
}

/**
 * The department and secretarial-area blocks of Part 1 (every block except the Executive
 * Department subtotal and the Part 1 total), and the Part 1 total. Checks that the executive
 * areas add up to the Executive Department total and that all areas add up to Part 1.
 */
export function partOneAreas(blocks: TotalBlock[]): { areas: TotalBlock[]; part: TotalBlock } {
  const part = blocks.at(-1);
  if (!part || !/^TOTAL FOR PART 1: OPERATING EXPENSES$/.test(part.label))
    throw new Error(`the last block is "${part?.label}", not the Part 1 total`);
  const executive = blocks.findIndex((b) => b.label === "TOTAL FOR EXECUTIVE DEPARTMENT");
  const judicial = blocks.findIndex((b) => b.label === "TOTAL FOR JUDICIAL DEPARTMENT");
  if (executive < 0 || judicial < 0 || judicial > executive)
    throw new Error("no Judicial Department and Executive Department totals in order");
  const areas = blocks.filter((_, k) => k !== executive && k !== blocks.length - 1);
  for (const k of [0, 1] as const) {
    const exec = blocks.slice(judicial + 1, executive).reduce((acc, b) => acc + b.values[k], 0);
    if (exec !== (blocks[executive] as TotalBlock).values[k])
      throw new Error(`the executive areas add up to ${exec}, not the Executive Department total`);
    const all = areas.reduce((acc, b) => acc + b.values[k], 0);
    if (all !== part.values[k])
      throw new Error(`the areas add up to ${all}, the Part 1 total is ${part.values[k]}`);
  }
  return { areas, part };
}

/** One of § 3's two tables: its rows and its printed total, first and second year. */
export interface ResourceTable {
  /** The sentence that introduces the table, as printed. */
  heading: string;
  rows: Pair[];
  total: Pair;
  /**
   * Whether the rows add up to the printed total, first year and second year, within the rounding
   * of whole dollars (half a dollar per figure). A year that does not add up is not recorded.
   */
  adds: [boolean, boolean];
}

export interface Resources {
  general: ResourceTable;
  nongeneral: ResourceTable;
  /** "TOTAL PROJECTED REVENUES". */
  total: Pair;
  /**
   * Rows whose printed biennium figure (the "Total" column, which is not recorded) is not the sum
   * of the two years, as printed: the act's own arithmetic, kept for the cycle's notes.
   */
  biennialMismatches: string[];
}

/** A § 3 row: label, then first year, second year and biennium total. */
function threeFigures(line: string): { label: string; figures: [string, string, string] } | null {
  const words = line.split(/\s+/);
  if (words.length < 3) return null;
  const figures = words.slice(-3);
  if (!figures.every((f) => MONEY.test(f))) return null;
  return { label: words.slice(0, -3).join(" "), figures: figures as [string, string, string] };
}

/**
 * § 3 of the act: the general fund resources and the nongeneral fund revenues the appropriations
 * are based on. Each table runs from its "First Year Second Year Total" header to its "Total ...
 * Available for Appropriation" row; labels printed over several lines are joined. `adds` says
 * whether a table's rows add up to its total in each year (the act misprints some totals). The
 * biennium column is not recorded (a two-year figure is not a fiscal-year figure); where it is not
 * the sum of the two years, the row is listed in `biennialMismatches`.
 */
export function resources(pages: PageText[], lineNumbers: boolean): Resources {
  const lines: Line[] = pages.flatMap((p) =>
    cleanLines(p.text, lineNumbers).map((text) => ({ page: p.page, text })),
  );
  const start = lines.findIndex((l) => /^§ 3\. The appropriations made in this act/.test(l.text));
  if (start < 0) throw new Error("no § 3");
  const tables: ResourceTable[] = [];
  let heading = (lines[start] as Line).text;
  let rows: Pair[] = [];
  let pending: string[] = [];
  let inTable = false;
  let total: Pair | null = null;
  const biennialMismatches: string[] = [];
  for (let at = start + 1; at < lines.length && tables.length <= 2; at++) {
    const { page, text } = lines[at] as Line;
    if (text === "" || /^\d{1,4}$/.test(text) || /^_+$/.test(text)) continue;
    if (/^The appropriations made in this act from nongeneral fund/.test(text)) {
      heading = text;
      continue;
    }
    if (/^First Year\s+Second Year\s+Total$/.test(text)) {
      inTable = true;
      rows = [];
      pending = [];
      continue;
    }
    if (/^§ 4\./.test(text)) break;
    if (!inTable && tables.length < 2) continue;
    const row = threeFigures(text);
    if (!row) {
      if (/^\$|\d{3}$/.test(text))
        throw new Error(`p${page}: § 3 row "${text}" is not three figures`);
      pending.push(text);
      continue;
    }
    const label = [...pending, row.label].join(" ").replace(/\s+/g, " ");
    pending = [];
    const [a, b, both] = row.figures.map(money) as [number, number, number];
    if (a + b !== both)
      biennialMismatches.push(
        `"${label}" (PDF page ${page}): ${row.figures[0]} plus ${row.figures[1]} is not the printed ${row.figures[2]}`,
      );
    const pair: Pair = { page, label, values: [a, b] };
    if (/^TOTAL PROJECTED REVENUES$/i.test(label)) {
      total = pair;
      break;
    }
    if (/^Total .*Available for Appropriation$/.test(label)) {
      const adds = ([0, 1] as const).map(
        (k) =>
          Math.abs(rows.reduce((acc, r) => acc + r.values[k], 0) - pair.values[k]) <=
          (rows.length + 1) / 2,
      ) as [boolean, boolean];
      tables.push({ heading, rows, total: pair, adds });
      inTable = false;
      continue;
    }
    rows.push(pair);
  }
  const [general, nongeneral] = tables;
  if (!general || !nongeneral || !total)
    throw new Error("§ 3 does not print both tables and the total");
  if (!/general fund/.test(general.heading) || !/nongeneral fund/.test(nongeneral.heading))
    throw new Error("§ 3 tables are not the general fund and nongeneral fund tables");
  return { general, nongeneral, total, biennialMismatches };
}

/**
 * The edition of a budget bill or act, from its first page: the Governor's budget bill ("THE BUDGET
 * BILL", "COMMUNICATION FROM THE GOVERNOR", "A tentative bill") is the proposal; an act of
 * assembly ("CHAPTER <n>", "Approved <date>") is adopted.
 */
export function editionStage(firstPage: string): "proposed" | "adopted" {
  const text = firstPage.replace(/\s+/g, " ");
  const proposed =
    /THE BUDGET BILL/.test(text) &&
    /COMMUNICATION FROM THE GOVERNOR/.test(text) &&
    /A tentative bill for all appropriations/.test(text);
  const adopted =
    /\bCHAPTER \d+\b/.test(text) &&
    /\bApproved\b/.test(text) &&
    /\bAn Act for all appropriations/.test(text);
  if (proposed === adopted)
    throw new Error("cannot tell the edition of the budget bill from its first page");
  return proposed ? "proposed" : "adopted";
}
