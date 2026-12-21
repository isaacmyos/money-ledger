// Readers for the Illinois Governor's Office of Management and Budget (GOMB) budget documents.
//
// Table I-A ("Operating Appropriations by Agency") is printed the same way in the Governor's
// proposed Operating Budget book (PDF) and in GOMB's enacted Table I-A workbook (Excel): each agency
// on one row with its total, followed by three rows splitting it by fund group ("General Funds",
// "Other State Funds", "Federal Funds"); group subtotals ("Judicial Agencies Total"); a line
// subtracting the revolving funds' appropriations (listed separately to avoid double counting); and
// a GRAND TOTAL with its own three fund-group rows. The readers below turn either form into the
// same entities and check, before anything is recorded, that every agency's fund rows add up to
// its total and every group's agencies to the group's subtotal.
//
// The enacted workbook is read with sheet_cells.py (openpyxl for .xlsx, xlrd for .xls), isolated
// with python3 -I; its values are what the workbook stores, in thousands of dollars with three
// decimals, so each converts exactly to whole dollars.
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { BudgetLine, BudgetReceipt, BudgetTable } from "../../../schema/budgets.ts";
import { figureValue } from "../lib/layout.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import { z } from "zod";
import { parseJson } from "../../../shared/read-json.ts";
import { itemAt, must } from "../../../shared/must.ts";

const HERE = dirname(fileURLToPath(import.meta.url));

export const FUND_GROUPS = ["General Funds", "Other State Funds", "Federal Funds"] as const;
export type FundGroup = (typeof FUND_GROUPS)[number];

export interface Cell {
  /** The figure as stored, in thousands of dollars. */
  value: number;
  /** PDF page index, or null for a workbook. */
  page: number | null;
  /** "printed page 113", or 'sheet "TableTrack", row 455'. */
  pageLabel: string;
  /** A workbook only: the sheet's name and the cell, A1 style ("G455"). */
  sheet?: string;
  range?: string;
}

/** A 0-based column index in A1 letters: 0 -> "A", 26 -> "AA". */
export function columnLetters(index: number): string {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export interface Entity {
  kind: "agency" | "subtotal" | "grand";
  /** The row label as printed, footnote markers removed. */
  label: string;
  /** The entity's total, per column. */
  total: Cell[];
  /** The three fund-group rows, per column. */
  funds: Record<FundGroup, Cell[]>;
}

const FUND_LABEL = new Map<string, FundGroup>(FUND_GROUPS.map((f) => [f, f]));

// ---- the PDF (Governor's proposed Operating Budget book) ----

/** "12,345", "-5,774,104", "0". */
const PDF_FIGURE = /^-?\d[\d,]*$/;

/**
 * A superscript footnote letter after a label, run into it or set apart: "Revolving FundsF" and
 * "Courts Commission B" -> "Revolving Funds", "Courts Commission". Table I-A's footnotes are
 * lettered A to H; no agency name ends in a lone capital letter.
 */
export function dropFootnoteLetter(label: string): string {
  return label.replace(/(?<=[a-z)'])[A-H]$/, "").replace(/ [A-H]$/, "");
}

export function splitPdfLine(text: string): { label: string; figures: string[] } {
  const words = text.trim().split(/\s+/);
  const figures: string[] = [];
  while (words.length > 0 && PDF_FIGURE.test(words.at(-1) ?? ""))
    figures.unshift(must(words.pop(), "words.pop(…)"));
  return { label: words.join(" "), figures };
}

const isHeading = (label: string) => /[A-Z]/.test(label) && !/[a-z]/.test(label);

/**
 * The entities of Table I-A from its pages' pdftotext -layout text. `pages` holds each page's index,
 * printed page label and text. Every page repeats the column header, whose last line ends
 * "Appropriation"; rows run from there to the page footer.
 */
export function readTableIAPages(
  pages: { page: number; pageLabel: string; text: string }[],
  columns: number,
): Entity[] {
  const entities: Entity[] = [];
  let current: Entity | null = null;
  let continuable = false;
  for (const p of pages) {
    const lines = p.text.split("\n");
    const start = lines.findIndex((l) => /Appropriation\s+Expenditure\s+Appropriation\s*$/.test(l));
    if (start < 0) throw new Error(`Table I-A header not found on page ${p.page}`);
    for (const text of lines.slice(start + 1)) {
      const trimmed = text.trim();
      if (trimmed === "") continue;
      if (/^FOOTNOTES$/.test(trimmed) || /^Illinois State Budget Fiscal Year \d{4}/.test(trimmed))
        break;
      const { label, figures } = splitPdfLine(trimmed);
      if (figures.length === 0) {
        if (/^[A-H]$/.test(label)) continue; // a footnote letter printed on its own line
        if (isHeading(label)) {
          continuable = false;
          continue; // a group heading: "LEGISLATIVE AGENCIES"
        }
        // The rest of a long agency name, printed under its row ("... and Office of Homeland" /
        // "Security"), before the agency's fund rows.
        if (!current || !continuable || current.kind !== "agency")
          throw new Error(`page ${p.page}: text "${trimmed}" belongs to no row`);
        current.label = `${current.label} ${label}`;
        continue;
      }
      if (figures.length !== columns)
        throw new Error(
          `page ${p.page}: "${trimmed}" has ${figures.length} figures, expected ${columns}`,
        );
      const cells = figures.map((f) => ({
        value: figureValue(f) ?? 0,
        page: p.page,
        pageLabel: p.pageLabel,
      }));
      const fund = FUND_LABEL.get(label);
      if (fund) {
        if (!current) throw new Error(`page ${p.page}: a fund row before any agency`);
        if (current.funds[fund].length > 0)
          throw new Error(`page ${p.page}: ${current.label} has two "${fund}" rows`);
        current.funds[fund] = cells;
        continuable = false;
        continue;
      }
      const clean = dropFootnoteLetter(label);
      const kind: Entity["kind"] =
        clean === "GRAND TOTAL"
          ? "grand"
          : /\bTotal$|^Total Before\b/.test(clean)
            ? "subtotal"
            : "agency";
      current = {
        kind,
        label: clean,
        total: cells,
        funds: { "General Funds": [], "Other State Funds": [], "Federal Funds": [] },
      };
      entities.push(current);
      continuable = true;
    }
  }
  checkEntities(entities, 1);
  return entities;
}

// ---- the workbook (GOMB's enacted Table I-A) ----

export type SheetRows = (string | number)[][];

/** The first sheet of a workbook, read by sheet_cells.py. */
export function readSheet(path: string): { sheet: string; rows: SheetRows } {
  const out = execFileSync("python3", ["-I", join(HERE, "sheet_cells.py"), path], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  return parseJson(
    out,
    z.object({ sheet: z.string(), rows: z.array(z.array(z.union([z.string(), z.number()]))) }),
    `cells of ${path}`,
  );
}

/**
 * The entities of an enacted Table I-A workbook, for the columns named in `headers` (exactly as in
 * the header row). Agency rows carry an agency code and "X" (the revolving funds row the code
 * "REV"); the label is in the third column.
 */
export function readTableIASheet(
  sheet: { sheet: string; rows: SheetRows },
  headers: string[],
): { entities: Entity[]; columns: string[] } {
  const rows = sheet.rows;
  const headerAt = rows.findIndex((r) =>
    r.some((c) => typeof c === "string" && c.startsWith("Agency")),
  );
  if (headerAt < 0) throw new Error("Table I-A workbook: no header row");
  const header = itemAt(rows, headerAt).map((c) => (typeof c === "string" ? c.trim() : c));
  const indexes = headers.map((h) => {
    const i = header.indexOf(h.trim());
    if (i < 0) throw new Error(`Table I-A workbook: no column "${h}"`);
    return i;
  });
  const entities: Entity[] = [];
  let current: Entity | null = null;
  for (const [n, row] of rows.entries()) {
    if (n <= headerAt) continue;
    // A trailing "*" marks the workbook's footnote (appropriations not effective until later).
    const label = typeof row[2] === "string" ? row[2].trim().replace(/\*$/, "") : "";
    if (label === "") continue;
    const pageLabel = `sheet "${sheet.sheet}", row ${n + 1}`;
    const blank = indexes.every((i) => row[i] === "" || row[i] === undefined);
    const cells = () =>
      indexes.map((i) => {
        const v = row[i];
        if (typeof v !== "number") throw new Error(`${pageLabel} ("${label}"): not a number: ${v}`);
        return {
          value: v,
          page: null,
          pageLabel,
          sheet: sheet.sheet,
          range: `${columnLetters(i)}${n + 1}`,
        };
      });
    const fund = FUND_LABEL.get(label);
    if (fund) {
      if (!current) throw new Error(`${pageLabel}: a fund row before any agency`);
      if (current.funds[fund].length > 0)
        throw new Error(`${pageLabel}: ${current.label} has two "${fund}" rows`);
      current.funds[fund] = cells();
      // Rows after the GRAND TOTAL list agencies with no appropriation in either year; not read.
      if (
        current.kind === "grand" &&
        FUND_GROUPS.every((f) => must(current, "current").funds[f].length > 0)
      )
        break;
      continue;
    }
    const agency = row[1] === "X" || row[1] === "x" || row[0] === "REV";
    const kind: Entity["kind"] | null =
      label === "GRAND TOTAL"
        ? "grand"
        : agency
          ? "agency"
          : /^Total\b/.test(label)
            ? "subtotal"
            : null;
    if (kind === null) {
      if (!blank) throw new Error(`${pageLabel}: unexpected row "${label}" with figures`);
      current = null; // a group heading
      continue;
    }
    current = {
      kind,
      label,
      total: cells(),
      funds: { "General Funds": [], "Other State Funds": [], "Federal Funds": [] },
    };
    entities.push(current);
  }
  checkEntities(entities, 0.001);
  return { entities, columns: headers };
}

// ---- checks every reader runs ----

/**
 * Each entity has its three fund rows and they add to its total; the agencies under each subtotal
 * add to it (subtotals that sum earlier subtotals, "Total Before ...", are checked against those);
 * and there is one GRAND TOTAL, last. `unit` is the printed rounding (1 thousand in the PDF).
 */
export function checkEntities(entities: Entity[], unit: number): void {
  const grand = entities.filter((e) => e.kind === "grand");
  if (grand.length !== 1 || entities.at(-1)?.kind !== "grand")
    throw new Error(`Table I-A: expected one GRAND TOTAL, last (found ${grand.length})`);
  const off = (a: number, b: number, n: number) => Math.abs(a - b) > (unit * n) / 2 + 1e-6;
  for (const e of entities) {
    for (const f of FUND_GROUPS)
      if (e.funds[f].length !== e.total.length)
        throw new Error(`Table I-A: ${e.label} has no "${f}" row`);
    e.total.forEach((t, c) => {
      const sum = FUND_GROUPS.reduce((acc, f) => acc + itemAt(e.funds[f], c).value, 0);
      if (off(sum, t.value, 4))
        throw new Error(
          `Table I-A: ${e.label}, column ${c}: fund rows add to ${sum}, total ${t.value}`,
        );
    });
  }
  let group: Entity[] = [];
  const subtotals: Entity[] = [];
  for (const e of entities) {
    if (e.kind === "agency") {
      group.push(e);
      continue;
    }
    if (e.kind === "subtotal" && /^Total Before\b/.test(e.label)) {
      e.total.forEach((t, c) => {
        const sum = subtotals.reduce((acc, s) => acc + itemAt(s.total, c).value, 0);
        if (off(sum, t.value, subtotals.length + 1))
          throw new Error(`Table I-A: the group totals add to ${sum}, "${e.label}" is ${t.value}`);
      });
      continue;
    }
    if (e.kind === "subtotal") {
      e.total.forEach((t, c) => {
        const sum = group.reduce((acc, a) => acc + itemAt(a.total, c).value, 0);
        if (off(sum, t.value, group.length + 1))
          throw new Error(
            `Table I-A: the agencies above "${e.label}" add to ${sum}, not ${t.value}`,
          );
      });
      subtotals.push(e);
      group = [];
    }
  }
}

// ---- tables ----

export interface TableIAMeta {
  doc: string;
  /** The table's title as printed. */
  title: string;
  /** Column index among those read. */
  column: number;
  /** The column header as printed. */
  columnLabel: string;
  /** 1000 for the PDF (whole thousands); 1 for the workbook (thousands to three decimals). */
  precision: number;
  basisKey: string;
  aliases: Readonly<Record<string, string>>;
}

const dollars = (thousands: number) => Math.round(thousands * 1000);

function receipt(m: TableIAMeta, cell: Cell, row: string): BudgetReceipt {
  return {
    doc: m.doc,
    page: cell.page,
    pageLabel: cell.pageLabel,
    ...(cell.sheet !== undefined ? { sheet: cell.sheet } : {}),
    ...(cell.range !== undefined ? { range: cell.range } : {}),
    table: m.title,
    row,
    column: m.columnLabel,
  };
}

function line(m: TableIAMeta, original: string, cell: Cell, row: string): BudgetLine {
  const { name, key } = normalizeLabel(original, m.aliases);
  return { key, name, original, amount: dollars(cell.value), receipt: receipt(m, cell, row) };
}

function grandOf(entities: Entity[]): Entity {
  return must(
    entities.find((e) => e.kind === "grand"),
    "entities.find(…)",
  );
}

/** All funds by agency: each agency's total (the revolving funds line is negative), and the GRAND TOTAL. */
export function allFundsByAgency(entities: Entity[], m: TableIAMeta, id: string): BudgetTable {
  const grand = grandOf(entities);
  const lines = entities
    .filter((e) => e.kind === "agency" && dollars(itemAt(e.total, m.column).value) !== 0)
    .map((e) => line(m, e.label, itemAt(e.total, m.column), e.label));
  return {
    id,
    measure: "spending",
    scope: "all_funds",
    dimension: "department",
    basisKey: m.basisKey,
    precision: m.precision,
    title: m.title,
    total: {
      amount: dollars(itemAt(grand.total, m.column).value),
      receipt: receipt(m, itemAt(grand.total, m.column), grand.label),
    },
    lines,
  };
}

/** General funds by agency: each agency's "General Funds" row, and the GRAND TOTAL's. */
export function generalFundsByAgency(
  entities: Entity[],
  m: TableIAMeta,
  id: string,
  basisKey: string,
): BudgetTable {
  const grand = grandOf(entities);
  const gf = (e: Entity) => itemAt(e.funds["General Funds"], m.column);
  const lines = entities
    .filter((e) => e.kind === "agency" && dollars(gf(e).value) !== 0)
    .map((e) => line(m, e.label, gf(e), `${e.label} / General Funds`));
  return {
    id,
    measure: "spending",
    scope: "general_fund",
    dimension: "department",
    basisKey,
    precision: m.precision,
    title: m.title,
    total: {
      amount: dollars(gf(grand).value),
      receipt: receipt(m, gf(grand), `${grand.label} / General Funds`),
    },
    lines,
  };
}

/** All funds by fund group: the GRAND TOTAL's three fund-group rows. */
export function allFundsByFundGroup(entities: Entity[], m: TableIAMeta, id: string): BudgetTable {
  const grand = grandOf(entities);
  const lines = FUND_GROUPS.filter(
    (f) => dollars(itemAt(grand.funds[f], m.column).value) !== 0,
  ).map((f) => line(m, f, itemAt(grand.funds[f], m.column), `${grand.label} / ${f}`));
  return {
    id,
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: m.basisKey,
    precision: m.precision,
    title: m.title,
    total: {
      amount: dollars(itemAt(grand.total, m.column).value),
      receipt: receipt(m, itemAt(grand.total, m.column), grand.label),
    },
    lines,
  };
}
