// Read the State Auditor's FTE reports (the PDFs fetch.ts caches) into each year's full-time
// equivalents by agency and higher education institution, and those into the shared row shapes
// (lib/types.ts).
//
// The two appendix tables ("Changes in Annual FTE Levels by GAA Article and Agency" and "... by
// University System and Higher Education Institution"; in fiscal 2015 to 2021 by "General
// Appropriations Act Article") are read from poppler's word boxes (`pdftotext -bbox-layout`), which
// keep each table cell as a block: a name cell on the left, then the annual average and the change
// columns. Each row's annual average is the leftmost number on its line; a name cell goes with the
// number beside it, and a cell that holds two names (two rows set as one block) is split line by
// line. The tables are checked as they are read: every "Subtotals for ..." line must equal the rows
// above it since the last subtotal, and each table's "Totals" its rows, to the tenth; any miss stops
// the run. Footnote letters (a lone lowercase letter) are dropped from names.
//
// Figures are kept in tenths, as published. The shared aggregation counts whole rows, so each year
// is rounded to whole full-time equivalents by largest remainders: the year's total, rounded, is
// shared among the agencies, so the year equals the State Auditor's total rounded and no agency
// moves by a whole one or more. Each becomes one row with no pay, rate, hire date or schedule,
// under a key made from the year and a running number, which stays in memory.
import { execFileSync } from "node:child_process";
import type { PositionRow } from "../lib/types.ts";
import { NAME_FIXES } from "./config.ts";
import { capture, entryOf, firstOf, must } from "../../../shared/must.ts";

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
interface Line extends Box {
  text: string;
}
interface Block extends Box {
  lines: Line[];
  text: string;
}

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
};
const decode = (s: string) =>
  s.replace(/&(amp|lt|gt|quot|#39|apos);/g, (m) => must(ENTITIES[m], `ENTITIES[${m}]`));
const box = (m: RegExpExecArray): Box => ({
  x0: Number(m[1]),
  y0: Number(m[2]),
  x1: Number(m[3]),
  y1: Number(m[4]),
});

/** Every page's text blocks, with their lines and positions (points from the top left). */
export function pdfBlocks(path: string): Block[][] {
  const xml = execFileSync("pdftotext", ["-bbox-layout", path, "-"], {
    encoding: "utf8",
    maxBuffer: 512 * 1024 * 1024,
  });
  const pages: Block[][] = [];
  const BOX = String.raw`xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)"`;
  for (const p of xml.matchAll(/<page[^>]*>([\s\S]*?)<\/page>/g)) {
    const blocks: Block[] = [];
    const blockRe = new RegExp(String.raw`<block ${BOX}>([\s\S]*?)</block>`, "g");
    for (let b = blockRe.exec(capture(p, 1)); b !== null; b = blockRe.exec(capture(p, 1))) {
      const lines: Line[] = [];
      const lineRe = new RegExp(String.raw`<line ${BOX}>([\s\S]*?)</line>`, "g");
      for (let l = lineRe.exec(capture(b, 5)); l !== null; l = lineRe.exec(capture(b, 5))) {
        const words = [...capture(l, 5).matchAll(/>([^<]*)<\/word>/g)].map((w) =>
          decode(capture(w, 1)),
        );
        lines.push({ ...box(l), text: words.join(" ") });
      }
      blocks.push({ ...box(b), lines, text: lines.map((l) => l.text).join(" ") });
    }
    pages.push(blocks);
  }
  return pages;
}

/** The first pages' plain text (the report's overview), columns kept in place. */
export function overviewText(path: string, pages = 3): string {
  return execFileSync("pdftotext", ["-layout", "-l", String(pages), path, "-"], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

export type Section = "agencies" | "higher";
export interface TableRow {
  section: Section;
  kind: "row" | "subtotal" | "total";
  /** As printed, footnote letters dropped. */
  name: string;
  /** The annual average in tenths of a full-time equivalent. */
  tenths: number;
  page: number;
}

const VALUE = /^\(?-?[\d,]+\.\d\)?$|^-$|^—$/;
const PERCENT = /^\(?-?[\d,]+\.\d%\)?$|^N\/A$/;
const isNumber = (t: string) =>
  VALUE.test(t.replace(/ /g, "")) || PERCENT.test(t.replace(/ /g, ""));
const SKIP =
  /^(\|?\s*Appendix|APPENDICES|Figure \d+|Table \d+|Agency$|Higher Education Institution$|Institution$|P a g e|Page|Full-time Equivalent State Employees|A Summary Report on Full|Source|[a-z]$)/;
const AGENCY_TITLE =
  /Changes in Annual FTE Levels by (General Appropriations Act|GAA) Article and Agency/;
const HIGHER_TITLE = "Changes in Annual FTE Levels by University System";
const APPENDIX = /^\|?\s*Appendix \d+$/;
const TOTAL = /^(Statewide )?Totals?\b|^Statewide/;
const SUBTOTAL = /^Subtotals? /;

const overlaps = (a: Box, b: Box) => a.y0 < b.y1 - 1 && a.y1 > b.y0 + 1;
const gap = (a: Box, b: Box) => Math.min(Math.abs(a.y0 - b.y1), Math.abs(b.y0 - a.y1));

/** "(1,234.5)" and "1,234.5" in tenths; "-" is 0. */
export function tenthsOf(s: string): number {
  const t = s.replace(/[, ]/g, "");
  if (t === "-" || t === "—") return 0;
  const neg = t.startsWith("(");
  const v = Math.round(Number(t.replace(/[()]/g, "")) * 10);
  if (!Number.isFinite(v)) throw new Error(`not a figure: "${s}"`);
  return neg ? -v : v;
}

/** A name as printed, without footnote letters, with one kind of apostrophe and dash. */
export function cleanName(raw: string): string {
  const name = raw
    .replace(/[’‘]/g, "'")
    .replace(/[–—]/g, "-")
    .split(/\s+/)
    .filter((w) => w !== "" && !/^[a-z]$/.test(w))
    .join(" ");
  return NAME_FIXES[name] ?? name;
}

/** The two appendix tables of one report, checked against their own subtotals and totals. */
export function readTables(pages: readonly Block[][]): TableRow[] {
  let section: Section | "done" | null = null;
  // With each figure's height on its page, for the order the subtotal check reads them in.
  const out: (TableRow & { y: number })[] = [];
  pages.forEach((blocks, i) => {
    const page = i + 1;
    // A section starts on its appendix's first page (not on the table of contents, which lists
    // the same titles).
    const opens =
      !blocks.some((b) => b.text === "Contents") &&
      blocks.some((b) => APPENDIX.test(b.text) && b.x0 < 200);
    if (opens)
      for (const b of [...blocks].sort((a, c) => a.y0 - c.y0)) {
        if (APPENDIX.test(b.text) && b.x0 < 200 && section === "higher") section = "done";
        if (AGENCY_TITLE.test(b.text)) section = "agencies";
        if (b.text.includes(HIGHER_TITLE) && section === "agencies") section = "higher";
      }
    if (section !== "agencies" && section !== "higher") return;
    // Each line's first number is the annual average.
    const numbers = blocks
      .filter((b) => isNumber(b.text) && b.x0 > 150)
      .sort((a, c) => a.x0 - c.x0);
    const firsts: Block[] = [];
    for (const n of numbers) if (!firsts.some((v) => overlaps(n, v))) firsts.push(n);
    const values = firsts.filter((v) => VALUE.test(v.text.replace(/ /g, "")));
    if (values.length === 0) return;
    const column = Math.min(...values.map((v) => v.x0));
    const names = blocks.filter(
      (b) => b.x0 < 200 && b.x1 < column - 2 && !isNumber(b.text) && !SKIP.test(b.text),
    );
    const rows = new Map<Block, Line[]>(values.map((v) => [v, []]));
    const loose: Block[] = [];
    for (const nb of names) {
      const beside = values.filter((v) => overlaps(v, nb)).sort((a, c) => a.y0 - c.y0);
      if (beside.length === 0) {
        loose.push(nb);
        continue;
      }
      // A block beside several numbers is several rows set together: split it line by line.
      for (const line of nb.lines) {
        const on = beside.find((v) => overlaps(v, line));
        const to = on ?? firstOf([...beside].sort((a, c) => gap(a, line) - gap(c, line)));
        entryOf(rows, to).push(line);
      }
    }
    // A name cell set apart from its number (a three-line subtotal) goes with the nearest number.
    for (const nb of loose) {
      const to = firstOf([...values].sort((a, c) => gap(a, nb) - gap(c, nb)));
      if (gap(to, nb) < 14) entryOf(rows, to).push(...nb.lines);
    }
    for (const [v, lines] of rows) {
      if (lines.length === 0) throw new Error(`page ${page}: the figure ${v.text} has no name`);
      const name = cleanName(
        [...lines]
          .sort((a, c) => a.y0 - c.y0)
          .map((l) => l.text)
          .join(" "),
      );
      out.push({
        section,
        kind: TOTAL.test(name) ? "total" : SUBTOTAL.test(name) ? "subtotal" : "row",
        name,
        tenths: tenthsOf(v.text),
        page,
        y: v.y0,
      });
    }
  });
  const ordered = out
    .sort(
      (a, b) =>
        (a.section === b.section ? 0 : a.section === "agencies" ? -1 : 1) ||
        a.page - b.page ||
        a.y - b.y,
    )
    .map(({ y: _y, ...r }) => r);
  checkTables(ordered);
  return ordered;
}

/** Every subtotal equals its rows, and each table's total all of them, to the tenth. */
function checkTables(rows: readonly TableRow[]): void {
  for (const section of ["agencies", "higher"] as const) {
    const rs = rows.filter((r) => r.section === section);
    const totals = rs.filter((r) => r.kind === "total");
    if (totals.length !== 1) throw new Error(`${section}: ${totals.length} total lines`);
    if (rs.filter((r) => r.kind === "subtotal").length < 7)
      throw new Error(`${section}: fewer than seven subtotals`);
    let run = 0;
    let all = 0;
    for (const r of rs) {
      if (r.kind === "row") {
        run += r.tenths;
        all += r.tenths;
      } else if (r.kind === "subtotal") {
        if (run !== r.tenths)
          throw new Error(`${section}: "${r.name}" is ${r.tenths}, rows ${run}`);
        run = 0;
      }
    }
    if (all !== firstOf(totals).tenths)
      throw new Error(`${section}: the total is ${firstOf(totals).tenths}, the rows add to ${all}`);
    const names = rs.filter((r) => r.kind === "row").map((r) => r.name);
    const twice = names.filter((n, i) => names.indexOf(n) !== i);
    if (twice.length > 0) throw new Error(`${section}: listed twice: ${twice.join(", ")}`);
  }
}

/** One report's agency and institution rows (not subtotals or totals). */
export const agencyRows = (rows: readonly TableRow[]) => rows.filter((r) => r.kind === "row");
/** A table's printed total, in tenths. */
export const tableTotal = (rows: readonly TableRow[], section: Section) =>
  must(
    rows.find((r) => r.section === section && r.kind === "total"),
    "rows.find(…)",
  ).tenths;

/**
 * Whole numbers for parts with exact figures in tenths, by largest remainders: each part gets the
 * whole part of its figure, and the units left to reach `target` go to the parts with the largest
 * fractions (ties by key). Every part ends within one of its own figure.
 */
export function apportion(
  parts: readonly { key: string; tenths: number }[],
  target: number,
): Map<string, number> {
  const out = new Map<string, number>();
  let given = 0;
  for (const p of parts) {
    if (p.tenths < 0) throw new Error(`apportion: ${p.key} is negative`);
    const w = Math.floor(p.tenths / 10);
    out.set(p.key, w);
    given += w;
  }
  if (out.size !== parts.length) throw new Error("apportion: a key is repeated");
  const byFraction = parts
    .filter((p) => p.tenths % 10 > 0)
    .sort((a, b) => (b.tenths % 10) - (a.tenths % 10) || (a.key < b.key ? -1 : 1));
  const left = target - given;
  if (left < 0 || left > byFraction.length)
    throw new Error(`cannot round ${parts.length} parts to ${target}`);
  for (const p of byFraction.slice(0, left)) out.set(p.key, entryOf(out, p.key) + 1);
  return out;
}

/**
 * One year's agencies and institutions as rows: one row per whole full-time equivalent under the
 * agency's name (the reports give no agency code, so agencies are keyed by name). There is no
 * division or job level; each row's job is a placeholder the assembler drops (`fields.jobs`).
 */
export function txPositions(rows: readonly TableRow[], year: number): PositionRow[] {
  const parts = agencyRows(rows).map((r) => ({ key: r.name, tenths: r.tenths }));
  const total = parts.reduce((s, p) => s + p.tenths, 0);
  const whole = apportion(parts, Math.round(total / 10));
  const out: PositionRow[] = [];
  let k = 0;
  for (const [name, n] of [...whole].sort((a, b) => (a[0] < b[0] ? -1 : 1)))
    for (let i = 0; i < n; i++)
      out.push({
        person: `${year}:${k++}`,
        active: true,
        agency: { code: null, name },
        division: null,
        job: "full-time equivalent",
        // No full- or part-time field: declared `none` in run.ts, so the pages leave it out.
        schedule: "other",
        temporary: false,
        annualRate: null,
        fte: null,
        hired: null,
      });
  return out;
}
