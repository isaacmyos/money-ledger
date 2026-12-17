// Readers for North Carolina's budget documents, from pdftotext -layout page text:
// - the Current Operations Appropriations Act, Section 2.1 (General Fund requirements, receipts and
//   net appropriation by agency, one column per fiscal year) - actGeneralFund;
// - the Governor's recommended budget summary: Table 3/5 (recommended net appropriation by budget
//   code), Table 2/4 (the General Fund total by function) and Table 1 (the consensus revenue
//   forecast) - recAgencyRows, recFunctionTotal, recRevenueForecast;
// - the Joint Conference Committee Report: the summary of General Fund revenue adjustments (revenue
//   by source after the act's changes), the General Fund availability statement's revenue by source
//   (2021), and the summary of General Fund FTE by agency - jccrRevenue, jccrAvailabilityRevenue,
//   jccrFte.
// Each reader returns the rows as printed with the page they are on, and throws when a row does
// not have the figures its table prints or when a printed total does not match its parts.
import { figureValue } from "../lib/layout.ts";

/** A page's text, with its 1-based PDF page index. */
export interface PageText {
  page: number;
  text: string;
}

/** A printed row: its label, its figures as printed (dashes normalized), and its page. */
export interface Row {
  label: string;
  figures: string[];
  page: number;
}

// OSBM's books print U+2010 (hyphen) for dashes and minus signs in some years.
const DASHES = /[‐‑‒–—−]/g;

/** A line with every dash character as "-". */
export function plain(line: string): string {
  return line.replace(DASHES, "-");
}

const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?%?|-)$/;

/** Split a line into its label and the figures printed at its right end ("$" dropped). */
export function splitRow(line: string): { label: string; figures: string[] } {
  const words = plain(line).trim().split(/\s+/);
  const figures: string[] = [];
  while (words.length > 0) {
    const word = (words.at(-1) ?? "").replace(/\$/g, "");
    if (word === "") {
      words.pop();
      continue;
    }
    if (!FIGURE.test(word)) break;
    figures.unshift(word);
    words.pop();
  }
  return { label: words.join(" "), figures };
}

/** A printed figure's value; null for a dash. */
export function value(figure: string | undefined): number | null {
  if (figure === undefined) throw new Error("missing figure");
  return figureValue(figure.replace(/%$/, ""));
}

const money = (figure: string | undefined): number => value(figure) ?? 0;

// ---- the act, Section 2.1 ----

export interface ActAgency {
  /** The agency's name as printed on the line above its Requirements line. */
  label: string;
  requirements: Row;
  receipts: Row;
  net: Row;
}

export interface ActGeneralFund {
  /** The column headers as printed: ["FY 2023-2024", "FY 2024-2025"]. */
  years: string[];
  agencies: ActAgency[];
  totals: { requirements: Row; receipts: Row; net: Row };
}

/** Page header and footer lines of a session law: "Page 2  Session Law 2023-134  House Bill 259". */
const ACT_FURNITURE =
  /^(Page \d+\s+Session Law \d{4}-\d+\s+(House|Senate) Bill \d+|(House|Senate) Bill \d+\s+Session Law \d{4}-\d+\s+Page \d+|\*[HS]\d+-v-\d+\*)$/;

/**
 * Section 2.1 of a Current Operations Appropriations Act: for each agency, its Requirements, Less:
 * Receipts and Net Appropriation lines, one figure per fiscal year, and the act's totals. Group
 * headings ("EDUCATION", "THE UNIVERSITY OF NORTH CAROLINA") are lines without figures; an
 * agency's name is the last such line before its Requirements line. Throws unless every agency's
 * requirements less receipts equal its net appropriation, and the agencies add up to the totals.
 */
export function actGeneralFund(pages: PageText[]): ActGeneralFund {
  let years: string[] | null = null;
  const agencies: ActAgency[] = [];
  let name: string | null = null;
  let current: Partial<ActAgency> & { label?: string } = {};
  const totals: Partial<ActGeneralFund["totals"]> = {};
  for (const { page, text } of pages) {
    for (const raw of text.split("\n")) {
      const line = plain(raw).trim();
      if (line === "") continue;
      if (!years) {
        const m =
          /^Current Operations - General Fund\s+(FY \d{4}-\d{4})(?:\s+(FY \d{4}-\d{4}))?$/.exec(
            line,
          );
        if (m) years = [m[1], m[2]].filter((y): y is string => y !== undefined);
        continue;
      }
      if (ACT_FURNITURE.test(line)) continue;
      const { label, figures } = splitRow(line);
      if (figures.length === 0) {
        name = line;
        continue;
      }
      if (figures.length !== years.length)
        throw new Error(
          `p${page}: "${line}" has ${figures.length} figures, expected ${years.length}`,
        );
      const row: Row = { label, figures, page };
      if (label === "Total Requirements") totals.requirements = row;
      else if (label === "Less: Total Receipts") totals.receipts = row;
      else if (label === "Total Net Appropriation") {
        totals.net = row;
        return finishAct(years, agencies, totals);
      } else if (label === "Requirements") {
        if (!name) throw new Error(`p${page}: a Requirements line with no agency name above it`);
        current = { label: name, requirements: row };
        name = null;
      } else if (label === "Less: Receipts") {
        if (!current.requirements) throw new Error(`p${page}: receipts before requirements`);
        current.receipts = row;
      } else if (label === "Net Appropriation") {
        if (!current.receipts || !current.requirements || !current.label)
          throw new Error(`p${page}: a net appropriation before its requirements and receipts`);
        agencies.push({
          label: current.label,
          requirements: current.requirements,
          receipts: current.receipts,
          net: row,
        });
        current = {};
      } else throw new Error(`p${page}: unexpected line in Section 2.1: "${line}"`);
    }
  }
  throw new Error(years ? "Section 2.1: no Total Net Appropriation line" : "Section 2.1 not found");
}

function finishAct(
  years: string[],
  agencies: ActAgency[],
  totals: Partial<ActGeneralFund["totals"]>,
): ActGeneralFund {
  const { requirements, receipts, net } = totals;
  if (!requirements || !receipts || !net) throw new Error("Section 2.1: a total line is missing");
  for (const [i] of years.entries()) {
    for (const a of agencies) {
      const r = money(a.requirements.figures[i]);
      const c = money(a.receipts.figures[i]);
      const n = money(a.net.figures[i]);
      if (r - c !== n) throw new Error(`${a.label}: requirements less receipts is not ${n}`);
    }
    for (const [key, row] of Object.entries({ requirements, receipts, net })) {
      const sum = agencies.reduce(
        (acc, a) => acc + money((a as unknown as Record<string, Row>)[key]?.figures[i]),
        0,
      );
      if (sum !== money(row.figures[i]))
        throw new Error(
          `Section 2.1 ${years[i]}: agencies' ${key} add to ${sum}, the act prints ${row.figures[i]}`,
        );
    }
  }
  return { years, agencies, totals: { requirements, receipts, net } };
}

// ---- the Governor's recommended budget ----

export interface RecRow extends Row {
  /** The budget code as printed: "13510", "160XX". */
  code: string;
}

/**
 * The rows of Table 3 or Table 5 ("Governor's Recommended General Fund Budget ... Adjustments"):
 * every line that starts with a budget code. The figures are the base budget, three decreases,
 * three increases, the net change, the recommended net appropriation and (where printed) the net
 * position change. Throws unless each row's base budget plus its net change equals its recommended
 * net appropriation. Subtotal rows ("Total Education") print no budget code and are not returned.
 */
export function recAgencyRows(pages: PageText[]): RecRow[] {
  const rows: RecRow[] = [];
  for (const { page, text } of pages)
    for (const raw of text.split("\n")) {
      const m = /^\s*(\d{2}[0-9xX]{3})\s+(\S.*)$/.exec(plain(raw));
      if (!m?.[1] || !m[2]) continue;
      const { label, figures } = splitRow(m[2]);
      if (figures.length !== 9 && figures.length !== 10)
        throw new Error(
          `p${page}: budget code ${m[1]} has ${figures.length} figures, expected 9 or 10`,
        );
      const base = money(figures[0]);
      const change = money(figures[7]);
      const recommended = money(figures[8]);
      if (base + change !== recommended)
        throw new Error(
          `p${page}: ${m[1]} ${label}: base ${base} plus change ${change} is not ${recommended}`,
        );
      rows.push({ code: m[1], label, figures, page });
    }
  return rows;
}

/** Index of the recommended net appropriation among a Table 3/5 row's figures. */
export const REC_NET_APPROPRIATION = 8;

/**
 * Table 2 or Table 4 ("Recommended General Fund Budget by Function"): each function's line, with
 * its amount and its percentage of the General Fund budget, from the column header ("% of") to
 * "Total General Fund Budget". Throws unless the functions add to the total.
 */
export function recFunctionTable(page: PageText): { lines: Row[]; total: Row } {
  const text = page.text.split("\n");
  const header = text.findIndex((l) => l.includes("% of"));
  if (header < 0) throw new Error(`p${page.page}: no "% of" column header`);
  const lines: Row[] = [];
  for (const raw of text.slice(header + 1)) {
    const { label, figures } = splitRow(raw);
    // The header's lower line ("Recommended  GF Budget") and blank lines print no figures.
    if (figures.length === 0) continue;
    if (figures.length !== 2 || !figures[1]?.endsWith("%"))
      throw new Error(`p${page.page}: "${raw.trim()}" is not a function line`);
    const row: Row = { label, figures: [figures[0] as string], page: page.page };
    if (label !== "Total General Fund Budget") {
      lines.push(row);
      continue;
    }
    const sum = lines.reduce((acc, l) => acc + money(l.figures[0]), 0);
    if (sum !== money(row.figures[0]))
      throw new Error(`p${page.page}: functions add to ${sum}, the total is ${row.figures[0]}`);
    return { lines, total: row };
  }
  throw new Error(`p${page.page}: no Total General Fund Budget line`);
}

/** The "Total General Fund Budget" line of Table 2 or Table 4: its first figure (the second is a percentage). */
export function recFunctionTotal(page: PageText): Row {
  const lines = page.text
    .split("\n")
    .map((l) => splitRow(l))
    .filter((r) => r.label === "Total General Fund Budget");
  const row = lines[0];
  if (lines.length !== 1 || !row)
    throw new Error(`p${page.page}: ${lines.length} Total General Fund Budget lines`);
  if (row.figures.length !== 2 || !row.figures[1]?.endsWith("%"))
    throw new Error(
      `p${page.page}: the Total General Fund Budget line prints ${row.figures.join(" ")}`,
    );
  return { label: row.label, figures: [row.figures[0] as string], page: page.page };
}

/**
 * Table 1's revenue forecast: the lines under the "Consensus Revenue Forecast" (or "Revenue
 * Forecast") heading, from "Tax Revenue" to the "Subtotal" line that closes them, two columns (one
 * per year). Throws unless the lines add to the subtotal in both columns.
 */
export function recRevenueForecast(page: PageText): { lines: Row[]; subtotal: Row } {
  const rows = page.text
    .split("\n")
    .map((l) => splitRow(l))
    .filter((r) => r.label !== "" || r.figures.length > 0);
  const heading = rows.findIndex(
    (r) => /^(Consensus )?Revenue Forecast$/.test(r.label) && r.figures.length === 0,
  );
  if (heading < 0) throw new Error(`p${page.page}: no Revenue Forecast heading`);
  const lines: Row[] = [];
  for (const r of rows.slice(heading + 1)) {
    if (r.figures.length !== 2)
      throw new Error(`p${page.page}: "${r.label}" has ${r.figures.length} figures, expected 2`);
    const row: Row = { ...r, page: page.page };
    if (r.label !== "Subtotal") {
      lines.push(row);
      continue;
    }
    if (lines[0]?.label !== "Tax Revenue")
      throw new Error(`p${page.page}: the forecast does not start with Tax Revenue`);
    for (const i of [0, 1]) {
      const sum = lines.reduce((acc, l) => acc + money(l.figures[i]), 0);
      if (sum !== money(r.figures[i]))
        throw new Error(`p${page.page}: forecast lines do not add to the subtotal`);
    }
    return { lines, subtotal: row };
  }
  throw new Error(`p${page.page}: no Subtotal after the revenue forecast`);
}

/** A single labeled line with the given number of figures ("Base Revenue Forecast"). */
export function labeledLine(page: PageText, label: string, columns: number): Row {
  const lines = page.text
    .split("\n")
    .map((l) => splitRow(l))
    .filter((r) => r.label === label);
  const row = lines[0];
  if (lines.length !== 1 || !row)
    throw new Error(`p${page.page}: ${lines.length} lines labeled "${label}"`);
  if (row.figures.length !== columns)
    throw new Error(
      `p${page.page}: "${label}" has ${row.figures.length} figures, expected ${columns}`,
    );
  return { ...row, page: page.page };
}

// ---- the Joint Conference Committee Report ----

export interface SourceTable {
  lines: Row[];
  total: Row;
}

/**
 * "Summary of General Fund Revenue Adjustments": each revenue source with four figures (the
 * consensus forecast, forecast revisions, legislative adjustments and revised projected revenue).
 * The two subtotal lines are checked and left out; "Total - General Fund Revenues" is the total.
 * Throws unless each line's first three figures add to its fourth and the lines add to the total.
 */
export function jccrRevenue(page: PageText): SourceTable {
  const lines: Row[] = [];
  const subtotals: Row[] = [];
  for (const raw of page.text.split("\n")) {
    const { label, figures } = splitRow(raw);
    if (figures.length === 0) continue;
    if (figures.length !== 4)
      throw new Error(`p${page.page}: "${raw.trim()}" has ${figures.length} figures`);
    const row: Row = { label, figures, page: page.page };
    const [a, b, c, d] = figures.map(money) as [number, number, number, number];
    if (a + b + c !== d) throw new Error(`p${page.page}: "${label}" does not add across`);
    if (label.startsWith("Subtotal")) subtotals.push(row);
    else if (label === "Total - General Fund Revenues") {
      const sum = lines.reduce((acc, l) => acc + money(l.figures[3]), 0);
      if (sum !== d)
        throw new Error(`p${page.page}: revenue sources add to ${sum}, the total is ${d}`);
      if (subtotals.length !== 2) throw new Error(`p${page.page}: expected two subtotals`);
      return { lines, total: row };
    } else lines.push(row);
  }
  throw new Error(`p${page.page}: no Total - General Fund Revenues line`);
}

/** Index of "Revised Projected Revenue" among a revenue-adjustment row's figures. */
export const JCCR_REVISED_REVENUE = 3;

/**
 * The revenue lines of the 2021 report's Net General Fund Availability statement, numbered as
 * printed ("9 Personal Income  15,388,100,000  15,998,900,000"): the tax sources (from "Tax
 * Revenue" to "Subtotal, Tax Revenue"), the non-tax sources (to "Subtotal, Non-Tax Revenue") and
 * "Total, Net Revenue". Each line is returned with its section. Throws unless each section adds
 * to its subtotal and the subtotals to the total.
 */
export function jccrAvailabilityRevenue(page: PageText): {
  lines: (Row & { section: "tax" | "non-tax" })[];
  total: Row;
} {
  const out: (Row & { section: "tax" | "non-tax" })[] = [];
  let section: "tax" | "non-tax" | null = null;
  const subtotal: Record<string, number> = {};
  for (const raw of page.text.split("\n")) {
    const m = /^\s*\d{1,2}\s+(.*)$/.exec(plain(raw));
    if (!m?.[1]) continue;
    const { label, figures } = splitRow(m[1]);
    if (figures.length === 0) {
      if (label === "Tax Revenue") section = "tax";
      else if (label === "Non-Tax Revenue") section = "non-tax";
      continue;
    }
    if (!section) continue;
    if (figures.length !== 2)
      throw new Error(`p${page.page}: "${label}" has ${figures.length} figures`);
    const row: Row = { label, figures, page: page.page };
    if (label === "Subtotal, Tax Revenue" || label === "Subtotal, Non-Tax Revenue") {
      for (const i of [0, 1]) {
        const sum = out
          .filter((l) => l.section === section)
          .reduce((acc, l) => acc + money(l.figures[i]), 0);
        if (sum !== money(figures[i]))
          throw new Error(`p${page.page}: ${label} is not the sum of its lines`);
      }
      subtotal[section] = 1;
      continue;
    }
    if (label === "Total, Net Revenue") {
      if (!subtotal.tax || !subtotal["non-tax"])
        throw new Error(`p${page.page}: a subtotal is missing`);
      for (const i of [0, 1]) {
        const sum = out.reduce((acc, l) => acc + money(l.figures[i]), 0);
        if (sum !== money(figures[i]))
          throw new Error(`p${page.page}: revenue lines do not add to ${label}`);
      }
      return { lines: out, total: row };
    }
    out.push({ ...row, section });
  }
  throw new Error(`p${page.page}: no Total, Net Revenue line`);
}

/**
 * "Summary of General Fund Total Requirements FTE": each agency with four figures (base or enacted
 * total, legislative changes in net appropriation and in receipts, revised total). Group headings
 * have no figures; subtotal rows ("Total Education", "Subtotal Statewide Reserves") are checked
 * against their group and left out; "Total General Fund Budget" is the total. Throws unless each
 * row adds across (within the printed thousandths) and the rows add to the total.
 */
export function jccrFte(pages: PageText[]): SourceTable {
  const lines: Row[] = [];
  let group: Row[] = [];
  const cents = (f: string | undefined) => Math.round(money(f) * 1000);
  for (const { page, text } of pages)
    for (const raw of text.split("\n")) {
      const { label, figures } = splitRow(raw);
      if (figures.length === 0 || label === "") continue;
      if (/^A ?\d+$/.test(raw.trim())) continue;
      if (figures.length !== 4)
        throw new Error(`p${page}: "${raw.trim()}" has ${figures.length} figures`);
      const row: Row = { label, figures, page };
      const [a, b, c, d] = figures.map(cents) as [number, number, number, number];
      if (a + b + c !== d) throw new Error(`p${page}: "${label}" does not add across`);
      if (label === "Total General Fund Budget") {
        const sum = lines.reduce((acc, l) => acc + cents(l.figures[3]), 0);
        if (sum !== d)
          throw new Error(`p${page}: FTE lines add to ${sum / 1000}, the total is ${d / 1000}`);
        return { lines, total: row };
      }
      if (/^(Sub)?[Tt]otal /.test(label)) {
        const sum = group.reduce((acc, l) => acc + cents(l.figures[3]), 0);
        if (!label.startsWith("Total Reserves") && sum !== d)
          throw new Error(`p${page}: "${label}" is not the sum of its group`);
        if (!label.startsWith("Subtotal")) group = [];
        continue;
      }
      lines.push(row);
      group.push(row);
    }
  throw new Error("FTE summary: no Total General Fund Budget line");
}

/** Index of "Revised Total Requirements" among an FTE row's figures. */
export const JCCR_REVISED_FTE = 3;
