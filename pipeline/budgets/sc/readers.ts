// Readers for South Carolina's budget documents, from pdftotext -layout page text:
//
// - the RECAPITULATION at the end of Part IA, in two editions: the Governor's bill (Executive
//   Budget Office, "SEC. NO." rows with six numbered columns, two per version: prior-year
//   appropriations, the Governor, Ways and Means) and the act as ratified (Statutes at Large print:
//   "H630 DEPARTMENT OF EDUCATION  <total funds>  <general funds>");
// - the STATEMENT OF REVENUES (General Fund revenue by source), in the same two editions.
//
// Every row the readers do not recognise stops the place; every table is checked against its own
// printed total by the shared checks.

/** A printed whole-dollar figure: "7,899,647,846", "(824,641,979)". */
const FIGURE_TOKEN = /\(?\d{1,3}(?:,\d{3})*\)?/g;

export function amountOf(figure: string): number {
  const negative = figure.startsWith("(") && figure.endsWith(")");
  const digits = figure.replace(/[(),$\s]/g, "");
  if (!/^\d+$/.test(digits)) throw new Error(`not a figure: "${figure}"`);
  return negative ? -Number(digits) : Number(digits);
}

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

/** One row of a recapitulation or statement, as printed. */
export interface PrintedRow {
  /** The agency code (act) or section number (Governor's bill), when the row prints one. */
  code: string | null;
  /** The label as printed, wrapped lines joined with one space. */
  label: string;
  /** Figures by column (0-based). A column the row leaves blank is absent. */
  figures: Map<number, number>;
  /** The 1-based PDF page the row's figures are printed on. */
  page: number;
}

export interface Recap {
  agencies: PrintedRow[];
  /** "GRAND TOTAL" (total funds). */
  grandTotal: PrintedRow;
  /** "STATE OF SOUTH CAROLINA" (general funds). */
  generalTotal: PrintedRow;
  /** "SOURCE OF FUNDS": APPROP GENERAL FUNDS, FEDERAL FUNDS, OTHER FUNDS. */
  sources: PrintedRow[];
  /** The source of funds block's own GRAND TOTAL. */
  sourcesTotal: PrintedRow;
}

/** A figure with where its text ends on the line (for column placement). */
interface Placed {
  value: number;
  end: number;
}

function figuresOf(text: string): { label: string; placed: Placed[] } {
  const placed: Placed[] = [];
  let firstStart = text.length;
  for (const m of text.matchAll(FIGURE_TOKEN)) {
    const start = m.index;
    const end = start + m[0].length;
    // A figure stands alone between spaces (or the line's ends).
    const before = start === 0 ? " " : text[start - 1];
    const after = end >= text.length ? " " : text[end];
    if (before !== " " || after !== " ") continue;
    placed.push({ value: amountOf(m[0]), end });
    firstStart = Math.min(firstStart, start);
  }
  return { label: collapse(text.slice(0, firstStart)), placed };
}

// ---------------------------------------------------------------------------------------------
// The Governor's bill: RECAPITULATION, SEC. NO. rows, columns (1) to (6)

const GOV_PAGE_NOISE = /^\s*(p\.|pg\.|PAGE)\s*\d+\s*$|^\s*Powered by TCPDF|^\s*RECAPITULATION\s*$/;
const GOV_HEADER_LINES =
  /^\s*(\d{4}-\d{4}\s+\d{4}-\d{4}\s+\d{4}-\d{4}|APPROPRIATIONS\s+GOVERNOR|TOTAL\s+GENERAL|FUNDS\s+FUNDS)/;

/**
 * The column anchors of a page of the Governor's recapitulation: where each numbered column
 * marker "(1)" ... "(6)" ends on the "SEC. NO." line. Figures are set flush right under them.
 */
function govAnchors(lines: string[], page: number): { at: number; anchors: number[] } {
  const at = lines.findIndex((l) => /^\s*SEC\. NO\./.test(l));
  const line = lines[at];
  if (at < 0 || line === undefined)
    throw new Error(`Governor's recapitulation p${page}: no "SEC. NO." header line`);
  const anchors = [...line.matchAll(/\((\d)\)/g)].map((m) => m.index + m[0].length);
  if (anchors.length !== 6)
    throw new Error(`Governor's recapitulation p${page}: ${anchors.length} column markers, not 6`);
  return { at, anchors };
}

function placeFigures(placed: Placed[], anchors: number[], where: string): Map<number, number> {
  const out = new Map<number, number>();
  for (const p of placed) {
    let best = -1;
    let bestDistance = Infinity;
    for (const [i, a] of anchors.entries()) {
      const d = Math.abs(p.end - a);
      if (d < bestDistance) {
        best = i;
        bestDistance = d;
      }
    }
    if (bestDistance > 8)
      throw new Error(`${where}: a figure ends ${bestDistance} from any column`);
    if (out.has(best)) throw new Error(`${where}: two figures in column ${best + 1}`);
    out.set(best, p.value);
  }
  return out;
}

/** The Governor's bill's recapitulation, pages `first` to `last`. */
export function readGovRecap(pageText: (p: number) => string, first: number, last: number): Recap {
  const agencies: PrintedRow[] = [];
  const special = new Map<string, PrintedRow>();
  const sources: PrintedRow[] = [];
  let inSources = false;
  for (let page = first; page <= last; page++) {
    const lines = pageText(page).split("\n");
    if (!lines.some((l) => /RECAPITULATION/.test(l)))
      throw new Error(`Governor's recapitulation p${page}: no RECAPITULATION heading`);
    const { at, anchors } = govAnchors(lines, page);
    // A wrapped name never runs over a page break.
    let previous: PrintedRow | null = null;
    for (const raw of lines.slice(at + 1)) {
      if (raw.trim() === "" || GOV_PAGE_NOISE.test(raw) || GOV_HEADER_LINES.test(raw)) continue;
      const where = `Governor's recapitulation p${page}: "${collapse(raw)}"`;
      const section = /^\s*(\d{1,3}[A-Z]?)\s+(?=[A-Z])/.exec(raw);
      const body = section ? " ".repeat(section[0].length) + raw.slice(section[0].length) : raw;
      const { label, placed } = figuresOf(body);
      if (placed.length === 0) {
        if (label === "SOURCE OF FUNDS") {
          inSources = true;
          previous = null;
          continue;
        }
        // A wrapped agency name continues the row above it.
        if (previous && !section && /^[A-Z&'.,\- ]+$/.test(label)) {
          previous.label = `${previous.label} ${label}`;
          continue;
        }
        throw new Error(`${where}: not a row`);
      }
      const row: PrintedRow = {
        code: section?.[1] ?? null,
        label,
        figures: placeFigures(placed, anchors, where),
        page,
      };
      if (section) {
        if (inSources) throw new Error(`${where}: an agency row among the sources of funds`);
        agencies.push(row);
        previous = row;
        continue;
      }
      previous = null;
      if (inSources) {
        if (label === "GRAND TOTAL") special.set("sourcesTotal", row);
        else if (/^(APPROP GENERAL|FEDERAL|OTHER) FUNDS$/.test(label)) sources.push(row);
        else throw new Error(`${where}: not a source of funds`);
      } else if (label === "GRAND TOTAL") special.set("grandTotal", row);
      else if (label === "STATE OF SOUTH CAROLINA") special.set("generalTotal", row);
      else throw new Error(`${where}: not a row`);
    }
  }
  return finish(special, agencies, sources, "Governor's recapitulation");
}

function finish(
  special: Map<string, PrintedRow>,
  agencies: PrintedRow[],
  sources: PrintedRow[],
  what: string,
): Recap {
  const need = (k: string) => {
    const r = special.get(k);
    if (!r) throw new Error(`${what}: no ${k} row`);
    return r;
  };
  if (sources.length !== 3) throw new Error(`${what}: ${sources.length} sources of funds, not 3`);
  return {
    agencies,
    grandTotal: need("grandTotal"),
    generalTotal: need("generalTotal"),
    sources,
    sourcesTotal: need("sourcesTotal"),
  };
}

// ---------------------------------------------------------------------------------------------
// The act (Statutes at Large print): RECAPITULATION, "<code> <agency>  <total>  <general>"

const ACT_PAGE_NOISE =
  /^\s*No\. \d+\)|STATUTES AT LARGE|General and Permanent Laws|^\s*RECAPITULATION\s*$|^\s*(AGENCY\s+)?TOTAL FUNDS\s+GENERAL FUNDS\s*$/;

/**
 * The act's recapitulation, pages `first` to `last`. Its columns are TOTAL FUNDS and GENERAL
 * FUNDS; a row prints one figure when the agency has no general funds (a row cannot have general
 * funds and no total). Reading stops at the STATEMENT OF REVENUES.
 */
export function readActRecap(pageText: (p: number) => string, first: number, last: number): Recap {
  const agencies: PrintedRow[] = [];
  const special = new Map<string, PrintedRow>();
  const sources: PrintedRow[] = [];
  let inSources = false;
  let done = false;
  for (let page = first; page <= last && !done; page++) {
    const lines = pageText(page).split("\n");
    // The first page may end the last section of Part IA before the RECAPITULATION heading.
    const from = page === first ? lines.findIndex((l) => /^\s*RECAPITULATION\s*$/.test(l)) : 0;
    if (from < 0) throw new Error(`act recapitulation p${page}: no RECAPITULATION heading`);
    for (const raw of lines.slice(from)) {
      if (/STATEMENT OF REVENUES/.test(raw)) {
        done = true;
        break;
      }
      if (raw.trim() === "" || ACT_PAGE_NOISE.test(raw)) continue;
      const where = `act recapitulation p${page}: "${collapse(raw)}"`;
      const text = collapse(raw);
      if (text === "SOURCE OF FUNDS") {
        inSources = true;
        continue;
      }
      const m = /^(?:([A-Z]\d{3}) )?(.*?) (\d{1,3}(?:,\d{3})*)(?: (\d{1,3}(?:,\d{3})*))?$/.exec(
        text,
      );
      if (!m) throw new Error(`${where}: not a row`);
      const [, code, label = "", a = "", b] = m;
      const figures = new Map<number, number>([[0, amountOf(a)]]);
      if (b !== undefined) figures.set(1, amountOf(b));
      const row: PrintedRow = { code: code ?? null, label, figures, page };
      if (code) {
        if (inSources) throw new Error(`${where}: an agency row among the sources of funds`);
        agencies.push(row);
      } else if (inSources) {
        if (label === "GRAND TOTAL") special.set("sourcesTotal", row);
        else if (/^(APPROP GENERAL|FEDERAL|OTHER) FUNDS$/.test(label)) sources.push(row);
        else throw new Error(`${where}: not a source of funds`);
      } else if (label === "GRAND TOTAL") special.set("grandTotal", row);
      else if (label === "STATE OF SOUTH CAROLINA") {
        // The general funds total prints alone on its line, under the GENERAL FUNDS column.
        special.set("generalTotal", { ...row, figures: new Map([[1, amountOf(a)]]) });
      } else throw new Error(`${where}: not a row`);
    }
  }
  if (!done) throw new Error("act recapitulation: no STATEMENT OF REVENUES after it");
  return finish(special, agencies, sources, "act recapitulation");
}

// ---------------------------------------------------------------------------------------------
// STATEMENT OF REVENUES: General Fund revenue by source

export interface RevenueStatement {
  rows: PrintedRow[];
  /** The act's "Total General Fund Revenues"; the Governor's statement's "Subtotal". */
  total: PrintedRow;
  /** "Net General Fund Revenues" (act) or "Total General Fund Revenues" (Governor's statement). */
  net: PrintedRow;
}

/**
 * The act's statement: rows from "General Fund" to "Total General Fund Revenues", one figure each
 * (a dash where the act estimates none), over `first` and the next page; then the net row.
 */
export function readActRevenue(pageText: (p: number) => string, first: number): RevenueStatement {
  const rows: PrintedRow[] = [];
  let total: PrintedRow | null = null;
  let net: PrintedRow | null = null;
  let started = false;
  for (const page of [first, first + 1]) {
    for (const raw of pageText(page).split("\n")) {
      const text = collapse(raw);
      if (!started) {
        if (text === "General Fund") started = true;
        continue;
      }
      if (text === "" || ACT_PAGE_NOISE.test(raw) || text === "STATEMENT OF REVENUES") continue;
      const where = `act statement of revenues p${page}: "${text}"`;
      if (total) {
        const n = /^Net General Fund Revenues (\d{1,3}(?:,\d{3})*)$/.exec(text);
        if (n?.[1]) {
          net = {
            code: null,
            label: "Net General Fund Revenues",
            figures: new Map([[0, amountOf(n[1])]]),
            page,
          };
          break;
        }
        continue;
      }
      const m = /^(.*?) (\d{1,3}(?:,\d{3})*|-)$/.exec(text);
      if (!m) throw new Error(`${where}: not a row`);
      const [, label = "", figure = ""] = m;
      const figures = new Map<number, number>();
      if (figure !== "-") figures.set(0, amountOf(figure));
      const row: PrintedRow = { code: null, label, figures, page };
      if (label === "Total General Fund Revenues") total = row;
      else rows.push(row);
    }
    if (net) break;
  }
  if (!started) throw new Error(`act statement of revenues p${first}: no "General Fund" heading`);
  if (!total || !net) throw new Error("act statement of revenues: no total or net row");
  return { rows, total, net };
}

/**
 * The Governor's statement (two pages): rows from "General Fund Revenues:" to "Subtotal", figures
 * in three columns (prior year, the Board of Economic Advisors' estimate, the Governor's estimate),
 * placed by where each figure ends against the "Governor's" header; then "Total General Fund
 * Revenues".
 */
export function readGovRevenue(pageText: (p: number) => string): RevenueStatement {
  const rows: PrintedRow[] = [];
  let total: PrintedRow | null = null;
  let net: PrintedRow | null = null;
  for (const page of [1, 2]) {
    const lines = pageText(page).split("\n");
    const head = lines.find((l) => /Governor's\s*$/.test(l) || /Governor's/.test(l));
    const govEnd = head ? head.lastIndexOf("Governor's") + "Governor's".length : -1;
    if (govEnd < 0)
      throw new Error(`Governor's statement of revenues p${page}: no "Governor's" header`);
    let started = page === 2;
    for (const raw of lines) {
      const text = collapse(raw);
      if (!started) {
        if (text === "General Fund Revenues:") started = true;
        continue;
      }
      const label = collapse(raw.replace(/\.{2,}.*$/, ""));
      const where = `Governor's statement of revenues p${page}: "${text}"`;
      if (!/\.{2,}/.test(raw)) continue;
      const rest = raw
        .slice(raw.search(/\.{2,}/))
        .replace(/\./g, " ")
        .replace(/\$/g, " ");
      const cells: Placed[] = [];
      for (const m of rest.matchAll(/\(?\d{1,3}(?:,\d{3})*\)?|(?<= )-(?= |$)/g)) {
        const end = raw.search(/\.{2,}/) + m.index + m[0].length;
        cells.push({ value: m[0] === "-" ? NaN : amountOf(m[0]), end });
      }
      if (cells.length !== 3) throw new Error(`${where}: ${cells.length} figures, not 3`);
      const last = cells[2];
      if (!last || Math.abs(last.end - govEnd) > 8)
        throw new Error(`${where}: the last figure is not under "Governor's"`);
      const figures = new Map<number, number>();
      cells.forEach((c, i) => {
        if (!Number.isNaN(c.value)) figures.set(i, c.value);
      });
      const row: PrintedRow = { code: null, label, figures, page };
      if (/^Subtotal$/.test(label)) total = row;
      else if (/^Total General Fund Revenues$/.test(label)) {
        net = row;
        break;
      } else if (!total) rows.push(row);
    }
    if (net) break;
  }
  if (!total || !net) throw new Error("Governor's statement of revenues: no Subtotal or total row");
  return { rows, total, net };
}
