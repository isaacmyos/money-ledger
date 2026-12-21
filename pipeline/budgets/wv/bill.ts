// Readers for West Virginia's Budget Bill (the Governor's proposed bill and the Legislature's
// enrolled bill have the same layout) and for the State Budget Office's statement "General Revenue
// Fund: Revenues, Expenditures, and Changes in Cash Balance" in Volume I of the Executive Budget.
// They work on pdftotext -layout text, one string per PDF page (index 0 is page 1).
//
// The bill's Title II appropriates each fund in its own section. Section 1 (general revenue) lists
// one account per spending unit: a centered heading "<number> - <name>" (the name may wrap onto
// the next centered line), "(W.V. Code ...)", "Fund <nnnn> FY <yyyy> Org <nnnn>", the items with
// their appropriation codes and amounts, and "Total ....... $ <amount>". An account with a single
// item prints no Total line; its item is its amount. The section closes with "Total TITLE II,
// Section 1 – General Revenue (Including claims against the state) ... $ <amount>", which also
// counts the general revenue claims awarded in Section 8 (printed there in words and figures).
// Every page line starts with its line number in the margin, which is removed first.
import { execFileSync } from "node:child_process";
import { capture, itemAt } from "../../../shared/must.ts";

/** Whole pages of a PDF in one pdftotext run, split at form feeds (index 0 is page 1). */
export function wholeDocumentPages(absPath: string): string[] {
  const text = execFileSync("pdftotext", ["-layout", absPath, "-"], {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
  return text.split("\f");
}

/** A line without the bill's margin line number ("12   Current Expenses ..." -> "   Current ..."). */
export function stripLineNumber(line: string): string {
  return line.replace(/^\s{0,6}\d{1,2}(?=\s|$)/, "");
}

const amountOf = (s: string) => Number(s.replace(/[$,\s]/g, ""));

export interface BillAccount {
  /** The account's number in the bill ("154"); numbers change from year to year. */
  number: string;
  /** The name as printed, wrapped lines joined: "Adjutant General – Military Fund". */
  name: string;
  /** Fund number ("0605"). */
  fund: string;
  amount: number;
  /** PDF page (1-based) where the amount is printed. */
  page: number;
  /** Whether the amount is the account's Total line (true) or its single item (false). */
  fromTotal: boolean;
}

export interface BillFigure {
  label: string;
  amount: number;
  page: number;
}

export interface GeneralRevenueSection {
  accounts: BillAccount[];
  /** The general revenue claims Section 8 awards (counted in Section 1's total). */
  claims: BillFigure;
  total: BillFigure;
}

const HEADING = /^\s{10,}(\d{1,3}) - (\S.*?)\s*$/;
const FUND = /^\s*Fund (\d{4}|x{4}) FY (\d{4}) Org (\d{4}|x{4})(.*)$/;
const TOTAL = /^\s*Total\s*\.{2,}[.\s]*\$?\s*([\d,]+)\s*$/;
const ITEM = /\.{2,}[.\s]*(?:(?:\d{5}|x{5})\s+)?\$?\s*(\d{1,3}(?:,\d{3})*)\s*$/;
const LEADERS = /\.{4,}/;

interface Line {
  page: number;
  text: string;
}

function linesOf(pages: string[], fromPage = 0): Line[] {
  const out: Line[] = [];
  for (let i = fromPage; i < pages.length; i++)
    for (const raw of (pages[i] ?? "").split("\n"))
      out.push({ page: i + 1, text: stripLineNumber(raw) });
  return out;
}

/**
 * The first "$ <amount>" printed at or after line `from`, within `span` non-empty lines; the "$"
 * and its amount may be on different lines ("... $" over "8,224,744,008 ....").
 */
function amountAfter(lines: Line[], from: number, span = 8): { amount: number; page: number } {
  let joined = "";
  const starts: { at: number; page: number }[] = [];
  let seen = 0;
  for (let i = from; i < lines.length && seen < span; i++) {
    const line = itemAt(lines, i);
    if (line.text.trim() === "") continue;
    seen++;
    starts.push({ at: joined.length, page: line.page });
    joined += `${line.text.trim()} `;
  }
  const m = /\$\s*(\d{1,3}(?:,\d{3})+)(?![\d,])/.exec(joined);
  if (!m) throw new Error(`no amount after line "${lines[from]?.text.trim()}"`);
  const digitsAt = m.index + m[0].length - 1;
  const page = [...starts].reverse().find((s) => s.at <= digitsAt)?.page as number;
  return { amount: amountOf(capture(m, 1)), page };
}

/**
 * Section 1's accounts, the general revenue claims of Section 8 and Section 1's printed total.
 * Throws unless the accounts and the claims add up to the total exactly.
 */
export function readGeneralRevenue(pages: string[]): GeneralRevenueSection {
  const startPage = pages.findIndex((p) =>
    p.includes("Section 1. Appropriations from general revenue"),
  );
  if (startPage < 0) throw new Error("Section 1 (general revenue) not found");
  const lines = linesOf(pages, startPage);
  const accounts: BillAccount[] = [];
  let current:
    (BillAccount & { header: boolean; items: { amount: number; page: number }[] }) | null = null;
  let total: BillFigure | null = null;

  const close = () => {
    if (!current) return;
    if (current.header)
      throw new Error(`account ${current.number} (${current.name}): no Fund line`);
    if (current.amount < 0 && current.items.length === 0) {
      // An account printed with no items (the Consolidated Public Retirement Board): nothing appropriated.
      current = null;
      return;
    }
    if (current.amount < 0) {
      const only = current.items[0];
      if (current.items.length !== 1 || !only)
        throw new Error(
          `account ${current.number} (${current.name}): no Total line and ${current.items.length} items`,
        );
      current.amount = only.amount;
      current.page = only.page;
    }
    const { header: _h, items: _i, ...account } = current;
    accounts.push(account);
    current = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const { page, text } = itemAt(lines, i);
    if (/Total TITLE II, Section 1\b/.test(text)) {
      close();
      const found = amountAfter(lines, i);
      total = {
        label: "Total TITLE II, Section 1 – General Revenue (Including claims against the state)",
        ...found,
      };
      break;
    }
    const heading = HEADING.exec(text);
    if (heading && !LEADERS.test(text)) {
      close();
      current = {
        number: capture(heading, 1),
        name: capture(heading, 2).trim(),
        fund: "",
        amount: -1,
        page,
        fromTotal: false,
        header: true,
        items: [],
      };
      continue;
    }
    if (!current) continue;
    if (current.header) {
      const fund = FUND.exec(text);
      if (fund) {
        current.header = false;
        current.fund = capture(fund, 1);
        // pdftotext sometimes runs the Fund line into the first item ("... Org 0512Capital Outlay").
        const rest =
          ITEM.exec(fund[4] ?? "") ??
          /\s(?:\d{5}|x{5})\s+\$?\s*(\d{1,3}(?:,\d{3})*)\s*$/.exec(fund[4] ?? "");
        if (rest) current.items.push({ amount: amountOf(capture(rest, 1)), page });
      } else if (/^\s{10,}\S/.test(text) && !/^\s*\(/.test(text) && !LEADERS.test(text))
        current.name = `${current.name} ${text.trim()}`.replace(/\s+/g, " ");
      continue;
    }
    const tot = TOTAL.exec(text);
    if (tot) {
      if (current.fromTotal)
        throw new Error(`account ${current.number} (${current.name}): two Total lines`);
      current.amount = amountOf(capture(tot, 1));
      current.page = page;
      current.fromTotal = true;
      continue;
    }
    if (current.fromTotal) continue;
    const item = ITEM.exec(text);
    if (item) current.items.push({ amount: amountOf(capture(item, 1)), page });
  }
  if (!total) throw new Error("Total TITLE II, Section 1 not found");
  const claims = readClaims(pages);
  const sum = accounts.reduce((a, x) => a + x.amount, 0) + claims.amount;
  if (sum !== total.amount)
    throw new Error(
      `Section 1: ${accounts.length} accounts and claims of ${claims.amount} add up to ${sum}, the section total is ${total.amount}`,
    );
  return { accounts, claims, total };
}

/**
 * Section 8's general revenue claims: "general revenue funds in the amount of $<amount>". The
 * sentence may run onto the next page. A bill that awards no general revenue claims returns 0.
 */
export function readClaims(pages: string[]): BillFigure {
  const label = "Sec. 8. Awards for claims against the state (general revenue funds)";
  const startPage = pages.findIndex((p) =>
    p.includes("Sec. 8. Awards for claims against the state"),
  );
  if (startPage < 0) throw new Error("Section 8 (claims) not found");
  const flat = (text: string) =>
    text
      .split("\n")
      .map((l) => stripLineNumber(l).trim())
      // Page folios ("183") and running heads ("Enr CS for SB 250") between the sentence's lines.
      .filter((l) => !/^\d+$/.test(l) && !/^(Enr|Engr|Com\. Sub|Introduced)\b/.test(l))
      .join(" ")
      .replace(/\s+/g, " ");
  const first = itemAt(pages, startPage);
  const head = flat(first.slice(first.indexOf("Sec. 8. Awards for claims")));
  const joined = `${head} ${flat(pages[startPage + 1] ?? "")}`.replace(/\s+/g, " ");
  const sentence = joined.slice(0, joined.search(/Sec\. 9\.|$/));
  const m = /general revenue funds in the amount of \$(\d{1,3}(?:,\d{3})*)/.exec(sentence);
  if (!m) return { label, amount: 0, page: startPage + 1 };
  const onFirst = m.index + m[0].length <= head.trim().length;
  return { label, amount: amountOf(capture(m, 1)), page: startPage + (onFirst ? 1 : 2) };
}

export interface SectionTotal extends BillFigure {
  section: number;
}

/**
 * Every "Total TITLE II, Section <n> – <name>" of the bill with its amount (which may be printed
 * on a later line, or on the next page). The label is printed up to its leader dots or "(Including".
 */
export function readSectionTotals(pages: string[]): SectionTotal[] {
  const lines = linesOf(pages);
  const out: SectionTotal[] = [];
  for (let i = 0; i < lines.length; i++) {
    const text = itemAt(lines, i).text;
    const m = /Total TITLE II, Section (\d+)\s*[–-]\s*(.*)$/.exec(text);
    if (!m) continue;
    // The name may wrap ("Section 12 – Special Revenue" / "Appropriations ......").
    let name = capture(m, 2)
      .replace(/\.{2,}.*$/, "")
      .replace(/\$.*$/, "")
      .trim();
    const next = lines.slice(i + 1, i + 4).find((l) => l.text.trim() !== "")?.text ?? "";
    if (
      !/\.{2,}|\$/.test(text) &&
      !/^\s*\(Including/.test(next) &&
      /^\s*[A-Z][a-z]+.*\.{2,}/.test(next)
    )
      name = `${name} ${next.replace(/\.{2,}.*$/, "").trim()}`.trim();
    const found = amountAfter(lines, i, 10);
    out.push({
      section: Number(m[1]),
      label: `Total TITLE II, Section ${m[1]} – ${name}`.replace(/\s+/g, " ").trim(),
      ...found,
    });
  }
  const numbers = out.map((s) => s.section);
  if (new Set(numbers).size !== numbers.length)
    throw new Error(`a section total is printed twice: ${numbers.join(", ")}`);
  return out;
}

/**
 * One line of the State Budget Office's General Revenue Fund statement of changes in cash balance:
 * the line whose text matches `row` (exactly one), its figure at the line's end or on the next
 * line when the label wraps. Figures printed in parentheses (deductions) are returned as positive
 * amounts; `deduction` says which it was. `label` is the line as printed, with the statement's
 * "Less:"/"Plus:" and the figure removed and a wrapped label joined.
 */
export function statementLine(
  pageText: string,
  row: RegExp,
): { label: string; amount: number; deduction: boolean } {
  const lines = pageText.split("\n");
  const hits = lines.map((l, i) => (row.test(l) ? i : -1)).filter((i) => i >= 0);
  if (hits.length !== 1) throw new Error(`${hits.length} lines match ${row}, expected 1`);
  const at = itemAt(hits, 0);
  const FIG = /\s\(?\$?\s*\(?(\d{1,3}(?:,\d{3})+)(?:\.00)?\)?\s*$/;
  let text = itemAt(lines, at).trim();
  let m = FIG.exec(` ${text}`);
  if (!m) {
    const next = (lines.slice(at + 1).find((l) => l.trim() !== "") ?? "").trim();
    text = `${text} ${next}`;
    m = FIG.exec(` ${text}`);
  }
  if (!m) throw new Error(`no figure on the line matching ${row}`);
  const figure = m[0].trim();
  const label = text
    .slice(0, text.length - figure.length)
    .replace(/^(Less|Plus):\s*/, "")
    .replace(/\s+\$?\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
  return { label, amount: amountOf(capture(m, 1)), deduction: figure.includes("(") };
}

/**
 * Where Volume I's "General Revenue Fund Statement of Revenues by Source" prints the budget year:
 * its nine columns run three years of actual collections, then estimates from the current year
 * on, so fiscal year `fy` (the edition's budget year) is the fifth column (index 4), headed
 * "FY <fy>" over "Estimate". Throws unless the page prints exactly that.
 */
export function revenueBySourceColumn(pageText: string, fy: number): number {
  const lines = pageText.split("\n");
  const at = lines.findIndex((l) => /^\s*Sources? of Revenue\s+Collections/.test(l));
  if (at < 0) throw new Error("the revenue-by-source header is not on the page");
  const words = itemAt(lines, at).trim().split(/\s+/).slice(-9);
  const years = lines
    .slice(Math.max(0, at - 4), at)
    .filter((l) => !l.includes("Through")) // the table's subtitle "FY 2018 Through FY 2026"
    .flatMap((l) => [...l.matchAll(/FY (\d{4})/g)].map((m) => Number(m[1])));
  const want = ["Collections", "Collections", "Collections", ...Array<string>(6).fill("Estimate")];
  if (JSON.stringify(words) !== JSON.stringify(want) || years.length !== 9 || years[4] !== fy)
    throw new Error(
      `the revenue-by-source columns are not FY ${fy - 4} to FY ${fy + 4} as expected`,
    );
  return 4;
}
