// Readers for New Mexico's budget documents, on page text as pdftotext -layout prints it (and, for
// the Legislature's bill status pages, the visible HTML text). Each reader is strict: a row it does
// not recognise, or a table whose parts it cannot find, stops the place rather than guessing.
//
// - execRows: Tables 1 and 2 of the Governor's Executive Budget Recommendation (DFA), "Executive
//   Recommendation Summary (Dollars in Thousands)": agency rows (five-digit business unit codes),
//   their program rows (P###, four-digit higher education units, PSS#), group totals ("Total
//   Judicial"), "Total Agency Budgets", "Total Compensation" and "Grand Total", five figures each.
// - lfcGaaRows: the Legislative Finance Committee's Post-Session Review, "HB 2 - FY<yy> General Fund
//   Appropriations Summary by Agency" (in thousands), whose last dollar column ("Final Total") is
//   the act after the Governor's line-item vetoes.
// - actTotalRows: the "TOTAL <SECTION>" rows of the General Appropriation Act's Section 4 and its
//   "GRAND TOTAL FISCAL YEAR <yyyy> APPROPRIATIONS" row.
// - billActions: the dated actions on nmlegis.gov's bill status page.

/** A printed figure: "12,490.3", "(3,785.6)", "-155.0", "0.0", or a dash for none. */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?|[-–—])$/;

const isFigure = (word: string) => FIGURE.test(word);

/** A figure's value; null for a dash. Parentheses and a leading minus are negative. */
export function figureNumber(figure: string): number | null {
  const text = figure.replace(/\$/g, "").trim();
  if (/^[-–—]$/.test(text)) return null;
  if (!FIGURE.test(text)) throw new Error(`not a figure: ${figure}`);
  const negative = text.startsWith("(") || text.startsWith("-");
  const value = Number(text.replace(/[(),-]/g, ""));
  return negative ? -value : value;
}

/** Thousands printed to one decimal ("12,490.3") as whole dollars. */
export const thousands = (figure: string): number | null => {
  const v = figureNumber(figure);
  return v === null ? null : Math.round(v * 1000);
};

/** Millions printed to one decimal ("13,963.1") as whole dollars. */
export const millions = (figure: string): number | null => {
  const v = figureNumber(figure);
  return v === null ? null : Math.round(v * 1_000_000);
};

/**
 * The label and the last `count` figures of a line, or null when the line ends in fewer. Numbers
 * before those (a label ending "Division 1") stay in the label.
 */
export function splitRow(text: string, count: number): { label: string; figures: string[] } | null {
  const words = text
    .trim()
    .split(/\s+/)
    .filter((w) => w !== "" && w !== "$")
    .map((w) => w.replace(/^\$/, ""));
  let n = 0;
  while (n < words.length && n < count && isFigure(words[words.length - 1 - n] ?? "")) n++;
  if (n < count) return null;
  return { label: words.slice(0, words.length - count).join(" "), figures: words.slice(-count) };
}

export type ExecRowKind =
  "agency" | "program" | "group" | "agencies-total" | "compensation-total" | "grand-total";

export interface ExecRow {
  kind: ExecRowKind;
  label: string;
  figures: string[];
}

/** Program rows printed under an agency: P###, four-digit higher education units, PSS#, S-codes. */
const PROGRAM = /^(P\d{3}|PSS\d|\d{4}|S-CO)\s/;

function execKind(label: string): ExecRowKind {
  if (/^\d{5}\s/.test(label)) return "agency";
  if (label === "Grand Total") return "grand-total";
  if (label === "Total Agency Budgets") return "agencies-total";
  if (label === "Total Compensation") return "compensation-total";
  if (/^Total\s\S/.test(label)) return "group";
  if (PROGRAM.test(label)) return "program";
  throw new Error(`unrecognised row "${label}" in the Executive Recommendation Summary`);
}

/**
 * The rows of one page of Table 1 or Table 2. A line with no figures right under a row continues
 * that row's label ("79500 Homeland Security and Emergency Management" / "Department"); a page
 * header, footer or blank line ends a row.
 */
export function execRows(pageText: string): ExecRow[] {
  const rows: ExecRow[] = [];
  let previous: ExecRow | null = null;
  for (const line of pageText.split("\n")) {
    const text = line.trim();
    const row = splitRow(text, 5);
    if (row && row.label !== "" && !/^FY ?\d\d\b/.test(row.label)) {
      previous = { kind: execKind(row.label), label: row.label, figures: row.figures };
      rows.push(previous);
      continue;
    }
    if (/^\d{5}\s/.test(text)) throw new Error(`agency line without five figures: "${text}"`);
    const words = text.split(/\s+/);
    const hasFigure = words.some((w) => isFigure(w.replace(/^\$/, "")));
    if (
      previous &&
      text !== "" &&
      !hasFigure &&
      !/Executive (Recurring )?Budget Recommendation|^Table \d/.test(text)
    )
      previous.label = `${previous.label} ${text}`;
    else previous = null;
  }
  // Labels keep their kind from the first line; a continued label is re-checked.
  for (const r of rows)
    if (r.kind !== execKind(r.label)) throw new Error(`row "${r.label}" changed kind`);
  return rows;
}

export interface LfcRow {
  label: string;
  /** Every dollar figure on the row, left to right ("-" for a dash). */
  dollars: string[];
}

/**
 * The rows of the Post-Session Review's "General Fund Appropriations Summary by Agency" between
 * the "GENERAL APPROPRIATIONS ACT:" heading and the "TOTAL GENERAL APPROPRIATION ACT" row (the
 * feed bill's rows above the heading are left out), from the pages given in order. Rows carry a
 * line number on the left, except where the layout split it off.
 */
export function lfcGaaRows(pageTexts: string[]): LfcRow[] {
  const rows: LfcRow[] = [];
  let open = false;
  for (const text of pageTexts)
    for (const line of text.split("\n")) {
      if (/^\s*\d{1,3}\s+GENERAL APPROPRIATIONS ACT:\s/.test(line)) {
        if (open) throw new Error("two GENERAL APPROPRIATIONS ACT: headings");
        open = true;
        continue;
      }
      if (!open) continue;
      const m = /^\s*(?:\d{1,3}\s+)?(\S.*?)\s+(\$.*)$/.exec(line);
      if (!m) continue;
      const label = (m[1] ?? "").trim();
      const dollars = [...(m[2] ?? "").matchAll(/\$\s*(\(?[\d,]+\.\d\)?|-)(?=\s|$)/g)].map(
        (x) => x[1] ?? "",
      );
      if (dollars.length === 0) continue;
      rows.push({ label, dollars });
      if (/^TOTAL GENERAL APPROPRIATION ACT$/.test(label)) return rows;
    }
  throw new Error(
    open ? "no TOTAL GENERAL APPROPRIATION ACT row" : "no GENERAL APPROPRIATIONS ACT: heading",
  );
}

export interface ActTotalRow {
  /** The row label, wrapped lines joined, line numbers dropped. */
  label: string;
  figures: string[];
}

/**
 * The "TOTAL ..." and "GRAND TOTAL ..." rows of a page of the General Appropriation Act. The act
 * numbers every line; a label too long for one line continues on the next, which carries the
 * figures.
 */
export function actTotalRows(pageText: string): ActTotalRow[] {
  const lines = pageText.split("\n").map((l) => l.replace(/^\s*\d{1,2}\s{2,}/, "").trim());
  const out: ActTotalRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i] ?? "";
    if (!/^(GRAND )?TOTAL\s/.test(text)) continue;
    let label = text;
    // Every total row prints at least two figures (a fund and the total), so "GRAND TOTAL FISCAL
    // YEAR 2027" alone is a label that continues on the next line.
    let row = splitRow(text, 2);
    let j = i;
    while ((!row || row.label === "") && j + 1 < lines.length && j < i + 2) {
      j++;
      label = `${label} ${lines[j] ?? ""}`;
      row = splitRow(lines[j] ?? "", 2);
    }
    if (!row) throw new Error(`no figures for "${text}"`);
    const words = label.split(/\s+/);
    let n = 0;
    while (n < words.length && isFigure(words[words.length - 1 - n] ?? "")) n++;
    out.push({ label: words.slice(0, words.length - n).join(" "), figures: words.slice(-n) });
    i = j;
  }
  return out;
}

/** The bill page number the act prints on a page ("HAFC/H 2 AND 3, a - Page 183"). */
export function actPageNumber(pageText: string): number | null {
  const m = /- Page (\d+)\s*$/m.exec(pageText);
  return m ? Number(m[1]) : null;
}

/** The folio an Executive Budget Recommendation page prints in its footer, if any. */
export function execFolio(pageText: string): number | null {
  const lines = pageText
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
  for (const l of lines.slice(-3)) {
    const m =
      /^(\d{1,3})\s+FY ?\d\d Executive Budget Recommendation$/.exec(l) ??
      /^FY ?\d\d Executive Budget Recommendation\s+(\d{1,3})$/.exec(l);
    if (m) return Number(m[1]);
  }
  return null;
}

export interface BillAction {
  date: string;
  text: string;
  /** The words quoted from the page: "Calendar Day: 02/04/2026 Passed in the House ...". */
  quote: string;
}

const MONTHS: Record<string, string> = {
  Jan: "01",
  Feb: "02",
  Mar: "03",
  Apr: "04",
  May: "05",
  Jun: "06",
  Jul: "07",
};

/**
 * The bill status page's dated actions ("Legislative Day: 5 Calendar Day: 02/04/2026 Passed in the
 * House of Representatives - Y:55 N:15"), and the Governor's signature, which the page prints
 * without a calendar day ("Signed by Governor - Chapter 67 - Mar. 11").
 */
export function billActions(pageText: string, sessionYear: number): BillAction[] {
  const out: BillAction[] = [];
  const re =
    /Calendar Day: (\d{2})\/(\d{2})\/(\d{4}) (.*?)(?= Legislative Day: | Signed by Governor| Governor's Message|$)/g;
  for (const m of pageText.matchAll(re)) {
    const [, mm, dd, yyyy, action] = m;
    const text = (action ?? "").trim();
    out.push({
      date: `${yyyy}-${mm}-${dd}`,
      text,
      quote: `Calendar Day: ${mm}/${dd}/${yyyy} ${text}`,
    });
  }
  const signed =
    /Signed by Governor - Chapter (\d+) - (Jan|Feb|Mar|Apr|May|Jun|Jul)\. (\d{1,2})\b/.exec(
      pageText,
    );
  if (signed) {
    const [quote, chapter, mon, day] = signed;
    out.push({
      date: `${sessionYear}-${MONTHS[mon ?? ""]}-${(day ?? "").padStart(2, "0")}`,
      text: `Signed by Governor - Chapter ${chapter}`,
      quote,
    });
  }
  return out;
}
