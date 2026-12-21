// Readers for New Jersey's budget documents, as pdftotext -layout prints them.
//
// The Governor's Detailed Budget (OMB) prints its summary tables with the prior year's five columns
// to the left of the row label and the current year's adjusted appropriation, the budget year's
// request and the budget year's recommendation to the right ("left | label | right"). A label that
// wraps carries the left figures on its first line and the right figures on its last. Minus signs
// come out as "--" ("--23,549" or "- 35,917"), and a run of dashes ("---", "------") is a blank cell.
// Only the right-hand figures are read. The Budget Message's "Resources" list and the State Funded
// Workforce appendix print a label, a dot leader and figures. The Appropriations Handbook's
// "Revenues Anticipated" pages print a label, a dot leader and one figure. The Office of
// Legislative Services' scoresheets are plain label-then-figures tables (lib/layout.ts reads them).
import { normalizeLabel } from "../lib/normalize.ts";
import { capture, itemAt } from "../../../shared/must.ts";

/** A printed figure: digits with commas, optionally negative ("--23,549", "(1,198,500)", "-5"). */
const NUMBER = /^\(?(?:-{1,2})?\$?\d[\d,]*\)?$/;
/** A blank cell: a run of dashes. */
const DASHES = /^-+$/;

export const isFigure = (token: string): boolean => NUMBER.test(token) || DASHES.test(token);

/** A figure's value in the printed unit; null for a blank cell. */
export function figure(token: string): number | null {
  if (DASHES.test(token)) return null;
  if (!NUMBER.test(token)) throw new Error(`not a figure: ${token}`);
  const negative = token.startsWith("(") || token.startsWith("-");
  const value = Number(token.replace(/[^\d]/g, ""));
  return negative ? -value : value;
}

/** Dot leaders (". . . ." or "......") become a wide gap. */
export const stripLeaders = (line: string): string => line.replace(/(?:\s?\.){3,}/g, "   ");

/** A line split into the figures left of its label, the label, and the figures right of it. */
export interface SplitLine {
  left: string[];
  label: string;
  right: string[];
}

export function splitLine(line: string): SplitLine {
  const tokens = stripLeaders(line)
    .trim()
    .split(/\s+/)
    .filter((t) => t !== "" && t !== "$");
  const words = tokens.map((t) => !isFigure(t));
  const first = words.indexOf(true);
  if (first < 0) return { left: [], label: "", right: tokens };
  const last = words.lastIndexOf(true);
  return {
    left: tokens.slice(0, first),
    label: tokens.slice(first, last + 1).join(" "),
    right: tokens.slice(last + 1),
  };
}

/** One row of an OMB summary table: the label as printed and its right-hand figures. */
export interface OmbRow {
  label: string;
  right: string[];
}

/**
 * The rows of an OMB summary table from the line after `start` to the row whose label matches
 * `end`. A row is complete when its line carries `columns` right-hand figures; a line with figures
 * on the left and a label but none on the right begins a wrapped label, finished by the next line
 * with right-hand figures. Lines with no figures at all (headings) are passed over unless they
 * continue a wrapped label.
 */
export function ombRows(
  text: string,
  spec: { start: RegExp; end: RegExp; columns: number; skip?: RegExp },
): OmbRow[] {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => spec.start.test(l));
  if (at < 0) throw new Error(`table start ${spec.start} not found`);
  const rows: OmbRow[] = [];
  let pending: string | null = null;
  for (const line of lines.slice(at + 1)) {
    if (line.trim() === "" || spec.skip?.test(line)) continue;
    const { left, label, right } = splitLine(line);
    if (right.length === 0) {
      if (pending !== null) pending = `${pending} ${label}`.trim();
      else if (left.length > 0 && label !== "") pending = label;
      continue;
    }
    if (right.length !== spec.columns)
      throw new Error(`"${line.trim()}" has ${right.length} figures, expected ${spec.columns}`);
    const full = [pending, label].filter((s) => s !== null && s !== "").join(" ");
    pending = null;
    if (full === "") throw new Error(`"${line.trim()}" has figures but no label`);
    rows.push({ label: full, right });
    if (spec.end.test(full)) return rows;
  }
  throw new Error(`table end ${spec.end} not found`);
}

/**
 * A department's "Total Appropriation, <department>" row from the Summary of Appropriations by
 * Fund at the head of its section of the Detailed Budget: the first such row on the page.
 */
export function ombDepartmentTotal(text: string): OmbRow {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => /Total Appropriation\s*,/.test(l));
  if (at < 0) throw new Error("no Total Appropriation row on the page");
  const rows = ombRows(["<start>", ...lines.slice(at)].join("\n"), {
    start: /^<start>$/,
    end: /^Total Appropriation\s*,/,
    columns: 3,
  });
  const row = itemAt(rows, -1);
  if (rows.length !== 1) throw new Error(`"${row.label}": rows before the department total`);
  return row;
}

/** The department named by a "Total Appropriation, ..." label. */
export const departmentOf = (label: string): string =>
  label.replace(/^Total Appropriation\s*,\s*/, "").trim();

/**
 * The name a reader sees for a printed label: pdftotext prints the book's hyphens as "--", so
 * "Grants--In--Aid" and "Grants --in --Aid" both become "Grants-In-Aid", and a spaced "--" between
 * words ("Energy Tax Receipts -- Sales Tax") becomes " - ".
 */
export function printedName(label: string): string {
  return label
    .replace(/(\S)?(\s*)--(\s*)(\S)?/g, (_m, a = "", sa: string, sb: string, b = "") =>
      sa && sb ? `${a} - ${b}` : `${a}-${b}`,
    )
    .replace(/\s+/g, " ")
    .trim();
}

/** Normalized name and key for a printed label, after the place's aliases. */
export function njName(
  label: string,
  aliases: Readonly<Record<string, string>> = {},
): { name: string; key: string } {
  return normalizeLabel(printedName(label), aliases);
}

/** A label and one figure from a dot-leader list: "Income Tax . . . . $ 22,909   <chart text>". */
export interface LeaderRow {
  label: string;
  value: number | null;
  printed: string;
}

/**
 * The rows of the Budget Message's "Resources (in millions)" list, from its first dot-leader row
 * through `end`. Each row's figure is the first figure after its dot leader; any chart text later
 * on the line is ignored. Lines without a leader (subheadings such as "Other Major Taxes:") are
 * passed over.
 */
export function leaderRows(text: string, end: RegExp): LeaderRow[] {
  const rows: LeaderRow[] = [];
  for (const line of text.split("\n")) {
    // A row with a dot leader; once the list has begun, also a row printed without one
    // ("Petroleum Products Gross Receipts (net of reserve)      861"), whose label starts at the
    // list's left margin (chart labels start far to the right).
    const m =
      /^(.*?\S)\s*(?:\s?\.){3,}\s*(?:\$\s*)?(\S+)/.exec(line) ??
      (rows.length > 0
        ? /^\s{0,6}(\S.*?\S)\s{2,}(?:\$\s*)?(\(?[\d,]+\)?)(?:\s|$)/.exec(line)
        : null);
    if (!m) continue;
    const label = capture(m, 1).trim();
    const token = capture(m, 2);
    if (!isFigure(token)) throw new Error(`"${line.trim()}": no figure after the leader`);
    rows.push({ label, value: figure(token), printed: token });
    if (end.test(label)) return rows;
  }
  throw new Error(`list end ${end} not found`);
}

/**
 * The State Funded Workforce appendix: label (dots stripped), then three figures (the prior
 * year's actual, the current count and the budget year's funded positions). Rows from the line
 * after the header ("... Positions") through "GRAND TOTAL".
 */
export function workforceRows(text: string): OmbRow[] {
  // A division printed under its department ("- Parole Board") keeps its dash, which splitLine
  // reads as a blank figure to the left of the label.
  const dashed = text.replace(/^(\s*)- (?=\S)/gm, "$1–");
  return ombRows(dashed, {
    start: /Actual\s+\d.*Positions\s*$/,
    end: /^GRAND TOTAL$/,
    columns: 3,
  }).map((r) => ({ ...r, label: r.label.replace(/^–/, "- ") }));
}

/**
 * One "label ..... figure" row of the Appropriations Handbook's Revenues Anticipated, by its label
 * (matched after dot leaders are removed and spaces collapsed).
 */
export function handbookFigure(text: string, label: RegExp): { label: string; value: number } {
  const found: { label: string; value: number }[] = [];
  for (const line of text.split("\n")) {
    const { left, label: l, right } = splitLine(line);
    if (left.length > 0 || right.length !== 1 || !label.test(l)) continue;
    const value = figure(itemAt(right, 0));
    if (value === null) throw new Error(`${l} prints a dash`);
    found.push({ label: l, value });
  }
  if (found.length !== 1) throw new Error(`${found.length} rows match ${label}, expected 1`);
  return itemAt(found, 0);
}

/**
 * The rows of the Handbook's "Major Taxes" block: from the "Major Taxes" heading to "Total Major
 * Taxes", each a label and one figure; a label printed over two lines is joined.
 */
export function majorTaxRows(text: string): { label: string; value: number }[] {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => /^\s*Major Taxes\s*$/.test(l));
  if (at < 0) throw new Error("no Major Taxes heading");
  const rows: { label: string; value: number }[] = [];
  let pending = "";
  for (const line of lines.slice(at + 1)) {
    if (line.trim() === "") continue;
    const { left, label, right } = splitLine(line);
    if (left.length > 0) throw new Error(`"${line.trim()}": figures before the label`);
    if (right.length === 0) {
      pending = `${pending} ${label}`.trim();
      continue;
    }
    if (right.length !== 1) throw new Error(`"${line.trim()}" has ${right.length} figures`);
    const full = `${pending} ${label}`.trim();
    pending = "";
    const value = figure(itemAt(right, 0));
    if (value === null) continue;
    rows.push({ label: full, value });
    if (/^Total Major Taxes$/.test(full)) return rows;
  }
  throw new Error("no Total Major Taxes row");
}

/** The printed page number at the foot of an OMB or Handbook page ("B--3" is "B-3"). */
export function folio(text: string): string | null {
  const lines = text.split("\n").filter((l) => l.trim() !== "");
  for (const line of lines.slice(-3).reverse()) {
    const m = /^\s*([A-I])\s?--\s?(\d+)\s*$/.exec(line);
    if (m) return `${m[1]}-${m[2]}`;
  }
  return null;
}

/** The section and page an OLS scoresheet page prints in its heading. */
export function scoresheetPage(text: string): string | null {
  const m = /(Section [A-F], Page \d+ of \d+)|\b(Page [A-F]\d+)\b/.exec(text);
  return m ? (m[1] ?? m[2] ?? null) : null;
}
