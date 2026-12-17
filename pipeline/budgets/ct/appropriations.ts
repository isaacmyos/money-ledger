// Connecticut's budget bills, read from their printed text: the Governor's proposed appropriations
// (Section C of the Governor's budget book) and the enacted budget act share one layout. Each fund
// has a section ("Sec. 1. ... The following sums are appropriated from the GENERAL FUND for the
// annual periods indicated ...") listing every agency in capitals, its accounts, and an AGENCY TOTAL,
// with two columns, one per fiscal year of the biennium ("2025-2026", "2026-2027"). A fund section
// ends with "TOTAL - <FUND>", any lapses after "LESS:", and "NET - <FUND>". The act also carries the
// revenue estimates that support each fund's appropriations ("... are supported by the GENERAL FUND
// revenue estimates as follows:"), with group headings, subtotals and a final total.
//
// The reader keeps the page of every figure, so each one has a receipt, and refuses anything it
// cannot place: an agency with several accounts and no AGENCY TOTAL, a figure that does not sit
// under one of the two year columns, a fund section with no total.

/** A printed figure: "1,234", "$1,234", "(1,234)", "-1,234", or a dash for none. */
const FIGURE = /^\$?(\(?-?\$?\d[\d,]*\)?|[-–—])$/;

/** Function-of-government headings that group agencies inside a fund section. */
export const FUNCTION_HEADINGS: ReadonlySet<string> = new Set([
  "LEGISLATIVE",
  "GENERAL GOVERNMENT",
  "REGULATION AND PROTECTION",
  "CONSERVATION AND DEVELOPMENT",
  "HEALTH",
  "HEALTH AND HOSPITALS",
  "HUMAN SERVICES",
  "TRANSPORTATION",
  "EDUCATION",
  "EDUCATION, MUSEUMS, LIBRARIES",
  "CORRECTIONS",
  "JUDICIAL",
  "NON-FUNCTIONAL",
]);

/** One printed line of the bill, with the PDF page it is on. */
export interface BillLine {
  text: string;
  page: number;
  /** A blank line or a page break comes between this line and the one before. */
  gap: boolean;
}

/** A row with figures: its label as printed, the two year columns, and where it is. */
export interface BillFigureRow {
  label: string;
  /** One value per year column; null where the column is blank or prints a dash. */
  values: [number | null, number | null];
  page: number;
}

export interface AgencyAppropriation {
  /** The agency's name as printed (wrapped lines joined with one space). */
  agency: string;
  /** "AGENCY TOTAL", or the agency's one account when it has no total row. */
  row: BillFigureRow;
}

export interface FundSection {
  /** The section number as printed. */
  section: number;
  /** The fund as the section's lead-in names it: "GENERAL FUND". */
  fund: string;
  agencies: AgencyAppropriation[];
  /** Rows printed under no agency heading before the total; not part of any agency. */
  unattached: BillFigureRow[];
  /** "TOTAL - <FUND>"; null when the section has one agency with one account and prints no total. */
  total: BillFigureRow | null;
  lapses: BillFigureRow[];
  /** "NET - <FUND>"; null when the section has no lapses. */
  net: BillFigureRow | null;
}

export interface RevenueLine {
  /** The row label as printed. */
  label: string;
  /** The group heading the row is under ("TAXES"), if any. */
  group: string | null;
  /** The sub-heading the row is indented under ("Personal Income"), if any. */
  subheading: string | null;
  row: BillFigureRow;
}

export interface RevenueSection {
  section: number;
  /** The fund whose revenue estimates these are: "GENERAL FUND". */
  fund: string;
  lines: RevenueLine[];
  /** The last TOTAL row of the section ("TOTAL GENERAL FUND REVENUE"). */
  total: BillFigureRow;
}

export interface BillPages {
  /** pdftotext -layout text of one page. */
  pageText(page: number): string;
  first: number;
  last: number;
  /** Running heads and footers to drop ("Public Act No. 25-168   20 of 745"). */
  noise: RegExp[];
}

/** The figure's value; null for a dash. */
function value(figure: string): number | null {
  const text = figure.replace(/\$/g, "");
  if (/^[-–—]$/.test(text)) return null;
  const negative = text.startsWith("(") || text.startsWith("-");
  const digits = text.replace(/[(),-]/g, "");
  if (!/^\d+$/.test(digits)) throw new Error(`not a figure: ${figure}`);
  return negative ? -Number(digits) : Number(digits);
}

interface Token {
  text: string;
  /** Offset just past the token's last character. */
  end: number;
}

function tokens(line: string): Token[] {
  return [...line.matchAll(/\S+/g)].map((m) => ({
    text: m[0],
    end: (m.index ?? 0) + m[0].length,
  }));
}

/** Whether a token is a figure that is clearly a column value (has a comma or is a dash). */
function isColumnFigure(text: string): boolean {
  return FIGURE.test(text) && (text.includes(",") || /^\$?[-–—]$/.test(text));
}

/**
 * The two year columns' right edges on each page of a section, from the lines that print two clear
 * figures. A page with none borrows the median of the whole section.
 */
function columnEdges(lines: BillLine[]): (page: number) => [number, number] {
  const byPage = new Map<number, number[][]>();
  for (const l of lines) {
    const t = tokens(l.text);
    const a = t.at(-2);
    const b = t.at(-1);
    if (!a || !b || !isColumnFigure(a.text) || !isColumnFigure(b.text)) continue;
    const list = byPage.get(l.page) ?? [];
    list.push([a.end, b.end]);
    byPage.set(l.page, list);
  }
  const median = (xs: number[]) => {
    const s = [...xs].sort((x, y) => x - y);
    return s[Math.floor(s.length / 2)] as number;
  };
  const all = [...byPage.values()].flat();
  if (all.length === 0) throw new Error("no line prints two year columns");
  const fallback: [number, number] = [
    median(all.map((x) => x[0] as number)),
    median(all.map((x) => x[1] as number)),
  ];
  const edges = new Map<number, [number, number]>();
  for (const [page, list] of byPage)
    edges.set(page, [
      median(list.map((x) => x[0] as number)),
      median(list.map((x) => x[1] as number)),
    ]);
  return (page) => edges.get(page) ?? fallback;
}

const TOLERANCE = 4;

/**
 * Split a line into its label and its year-column figures, placing each figure by where it ends.
 * Returns null for a line with no figure under either column.
 */
function figureRow(line: BillLine, edges: [number, number]): BillFigureRow | null {
  const t = tokens(line.text);
  const values: [number | null, number | null] = [null, null];
  let found = 0;
  let column = 2;
  while (t.length > 0) {
    const last = t.at(-1) as Token;
    if (last.text === "$") {
      t.pop();
      continue;
    }
    if (!FIGURE.test(last.text)) break;
    const at = edges.findIndex((e) => Math.abs(e - last.end) <= TOLERANCE);
    if (at < 0 || at >= column) break;
    values[at] = value(last.text);
    column = at;
    found += 1;
    t.pop();
  }
  if (found === 0) return null;
  const label = t.map((x) => x.text).join(" ");
  return { label, values, page: line.page };
}

const CAPS_HEADING = /^[A-Z][A-Z0-9 ,.'’&()/-]*$/;

/** The lines of the page range, running heads and footers removed, blank lines dropped. */
export function billLines(pages: BillPages): BillLine[] {
  const out: BillLine[] = [];
  for (let page = pages.first; page <= pages.last; page++) {
    let gap = true;
    for (const raw of pages.pageText(page).split("\n")) {
      const text = raw.replace(/\s+$/, "");
      const trimmed = text.trim();
      if (trimmed === "" || pages.noise.some((n) => n.test(trimmed))) {
        gap = true;
        continue;
      }
      out.push({ text, page, gap });
      gap = false;
    }
  }
  return out;
}

const SECTION_START = /^(?:Sec\.|Section)\s+(\d+)\.\s+\(Effective[^)]*\)\s+(.*)$/;

/** The lines of one section, from `start` to the next section's first line. */
function sectionLines(lines: BillLine[], start: number): BillLine[] {
  const end = lines.findIndex((l, j) => j >= start && SECTION_START.test(l.text.trim()));
  return lines.slice(start, end < 0 ? lines.length : end);
}

/** A section's lead-in, joined from its first line to the line that ends it. */
function leadIn(lines: BillLine[], start: number): { text: string; next: number } | null {
  let text = "";
  let i = start;
  for (; i < lines.length; i++) {
    text += ` ${(lines[i] as BillLine).text.trim()}`;
    if (/(described|as follows)[.:]\s*$/.test(text)) return { text: text.trim(), next: i + 1 };
    if (i - start > 6) break;
  }
  return null;
}

/**
 * The fund sections of a budget bill: every consecutive section, from the first one in the page
 * range, whose lead-in says "The following sums are appropriated from the <FUND> for the annual
 * periods indicated". Reading stops at the first section that is anything else.
 */
export function readFundSections(pages: BillPages): FundSection[] {
  const lines = billLines(pages);
  const sections: FundSection[] = [];
  let i = lines.findIndex((l) => SECTION_START.test(l.text.trim()));
  if (i < 0) throw new Error("no section in the page range");
  while (i < lines.length) {
    const head = SECTION_START.exec((lines[i] as BillLine).text.trim());
    if (!head) {
      i++;
      continue;
    }
    const lead = leadIn(lines, i);
    if (!lead) break;
    const { text, next } = lead;
    const fund = /appropriated from (?:the )?(.+?) for (?:the )?annual periods/i.exec(text);
    if (!fund) break;
    const section: FundSection = {
      section: Number(head[1]),
      fund: (fund[1] as string).replace(/\s+/g, " ").replace(/’/g, "'"),
      agencies: [],
      unattached: [],
      total: null,
      lapses: [],
      net: null,
    };
    let heading: string[] = [];
    let headingOpen = false;
    let afterAccount = false;
    let accounts: BillFigureRow[] = [];
    let mode: "agencies" | "after-total" | "lapses" | "done" = "agencies";
    // A total row whose label may wrap onto the next line ("TOTAL - SPECIAL TRANSPORTATION" / "FUND").
    let wrapping: BillFigureRow | null = null;
    const close = () => {
      if (heading.length === 0) {
        // A row printed outside any agency, such as "Adjust Requested Funding - Judicial" just above
        // the Banking Fund total in the Governor's FY 2022-23 bill. It is kept apart: the printed
        // total does not include it.
        section.unattached.push(...accounts);
        accounts = [];
        return;
      }
      if (accounts.length === 1)
        section.agencies.push({ agency: heading.join(" "), row: accounts[0] as BillFigureRow });
      else if (accounts.length > 1)
        throw new Error(
          `section ${section.section}: ${heading.join(" ")} has ${accounts.length} accounts and no AGENCY TOTAL`,
        );
      heading = [];
      accounts = [];
    };
    const edgesOf = columnEdges(sectionLines(lines, next));
    i = next;
    for (; i < lines.length; i++) {
      const line = lines[i] as BillLine;
      const trimmed = line.text.trim();
      if (SECTION_START.test(trimmed)) break;
      if (
        wrapping &&
        !line.gap &&
        CAPS_HEADING.test(trimmed) &&
        !figureRow(line, edgesOf(line.page))
      ) {
        wrapping.label = `${wrapping.label} ${trimmed}`;
        continue;
      }
      wrapping = null;
      if (mode === "done") continue;
      if (/^(19|20)\d{2}-(19|20)\d{2}\s+(19|20)\d{2}-(19|20)\d{2}$/.test(trimmed)) continue;
      if (/^LESS:?$/.test(trimmed)) {
        mode = "lapses";
        continue;
      }
      const row = figureRow(line, edgesOf(line.page));
      if (row) {
        if (row.label.startsWith("NET -")) {
          section.net = row;
          wrapping = row;
          mode = "done";
        } else if (row.label.startsWith("TOTAL -")) {
          close();
          section.total = row;
          wrapping = row;
          mode = "after-total";
        } else if (mode === "lapses") section.lapses.push(row);
        else if (mode === "after-total")
          throw new Error(`section ${section.section}: figures after the total: ${row.label}`);
        else if (row.label === "AGENCY TOTAL") {
          if (heading.length === 0)
            throw new Error(`section ${section.section}: AGENCY TOTAL with no agency`);
          section.agencies.push({ agency: heading.join(" "), row });
          heading = [];
          accounts = [];
        } else {
          if (row.label === "")
            throw new Error(`section ${section.section} p${line.page}: figures with no label`);
          accounts.push(row);
        }
        headingOpen = false;
        afterAccount = mode === "agencies" && row.label !== "AGENCY TOTAL";
        continue;
      }
      if (mode !== "agencies") continue;
      if (CAPS_HEADING.test(trimmed) && /[A-Z]{2}/.test(trimmed)) {
        if (FUNCTION_HEADINGS.has(trimmed)) {
          close();
          headingOpen = false;
          afterAccount = false;
          continue;
        }
        if (headingOpen) heading.push(trimmed);
        else if (afterAccount && !line.gap) {
          // The wrapped end of an account label printed in capitals ("UAL").
          continue;
        } else {
          close();
          heading = [trimmed];
          headingOpen = true;
        }
        continue;
      }
      // A wrapped account label: the figures were on the line above.
      headingOpen = false;
      afterAccount = afterAccount && !line.gap;
    }
    if (mode === "agencies") close();
    if (!section.total) {
      if (section.agencies.length !== 1 || section.lapses.length > 0)
        throw new Error(`section ${section.section} (${section.fund}) has no total row`);
    }
    if (section.lapses.length > 0 && !section.net)
      throw new Error(`section ${section.section} (${section.fund}) has lapses and no NET row`);
    sections.push(section);
  }
  if (sections.length === 0) throw new Error("no fund section in the page range");
  return sections;
}

const REVENUE_START = /supported by the (.+?) revenue estimates/i;

function indent(text: string): number {
  return text.length - text.trimStart().length;
}

/**
 * The revenue-estimate sections of an enacted budget act: each section whose lead-in says "The
 * appropriations in section N of this act are supported by the <FUND> revenue estimates as
 * follows:". Subtotal rows (TOTAL TAXES, NET GENERAL FUND REVENUE, NET TOTAL OTHER REVENUE...) are
 * passed over; the section's last TOTAL row is its total.
 */
export function readRevenueSections(pages: BillPages): RevenueSection[] {
  const lines = billLines(pages);
  const sections: RevenueSection[] = [];
  let i = 0;
  while (i < lines.length) {
    const head = SECTION_START.exec((lines[i] as BillLine).text.trim());
    if (!head) {
      i++;
      continue;
    }
    const lead = leadIn(lines, i);
    const fund = lead ? REVENUE_START.exec(lead.text) : null;
    if (!lead || !fund) {
      i++;
      continue;
    }
    const next = lead.next;
    const edgesOf = columnEdges(sectionLines(lines, next));
    const items: RevenueLine[] = [];
    const totals: BillFigureRow[] = [];
    let group: string | null = null;
    let sub: { text: string; indent: number } | null = null;
    let lastItem: { line: BillLine; item: RevenueLine } | null = null;
    let wrapping: BillFigureRow | null = null;
    i = next;
    for (; i < lines.length; i++) {
      const line = lines[i] as BillLine;
      const trimmed = line.text.trim();
      if (SECTION_START.test(trimmed)) break;
      if (
        wrapping &&
        !line.gap &&
        CAPS_HEADING.test(trimmed) &&
        !figureRow(line, edgesOf(line.page))
      ) {
        // The wrapped end of a total row's label: "TOTAL SPECIAL" / "TRANSPORTATION FUND" / "REVENUE".
        wrapping.label = `${wrapping.label} ${trimmed}`;
        continue;
      }
      wrapping = null;
      if (/^(19|20)\d{2}-(19|20)\d{2}\s+(19|20)\d{2}-(19|20)\d{2}$/.test(trimmed)) continue;
      const row = figureRow(line, edgesOf(line.page));
      if (row) {
        if (row.label === "")
          throw new Error(`revenue section ${head[1]} p${line.page}: figures with no label`);
        if (/^(TOTAL|NET)\b/.test(row.label)) {
          totals.push(row);
          wrapping = row;
          lastItem = null;
          sub = null;
          continue;
        }
        if (sub && indent(line.text) <= sub.indent) sub = null;
        const item: RevenueLine = { label: row.label, group, subheading: sub?.text ?? null, row };
        items.push(item);
        lastItem = { line, item };
        continue;
      }
      if (CAPS_HEADING.test(trimmed) && /[A-Z]{2}/.test(trimmed) && !lastItem) {
        group = trimmed;
        sub = null;
        continue;
      }
      if (lastItem && indent(line.text) > indent(lastItem.line.text)) {
        // The wrapped end of the row above: "Transfer to Budget Reserve Fund -" / "Volatility Cap".
        lastItem.item.label = `${lastItem.item.label} ${trimmed}`;
        continue;
      }
      if (CAPS_HEADING.test(trimmed) && /[A-Z]{2}/.test(trimmed)) {
        group = trimmed;
        sub = null;
        lastItem = null;
        continue;
      }
      sub = { text: trimmed, indent: indent(line.text) };
      lastItem = null;
    }
    const total = totals.at(-1);
    if (!total) throw new Error(`revenue section ${head[1]} (${fund[1]}) has no total row`);
    sections.push({
      section: Number(head[1]),
      fund: (fund[1] as string).replace(/\s+/g, " ").replace(/’/g, "'"),
      lines: items,
      total,
    });
  }
  if (sections.length === 0) throw new Error("no revenue section in the page range");
  return sections;
}
