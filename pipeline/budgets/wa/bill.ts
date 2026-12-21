// Reader for Washington's omnibus operating appropriations bills, as the Legislature publishes them
// on lawfilesext.leg.wa.gov: the Governor's budget bill as introduced (by request of the Office of
// Financial Management) and the enacted session law. Both print every appropriation section the
// same way:
//
//     NEW SECTION. Sec. 101. FOR THE HOUSE OF REPRESENTATIVES
//     General Fund—State Appropriation (FY 2026). . . . . . . . $65,168,000
//     General Fund—State Appropriation (FY 2027). . . . . . . . $67,652,000
//             TOTAL APPROPRIATION. . . . . . . . . . . . . . . $132,820,000
//
// Only the General Fund—State appropriation is made for each fiscal year; every other account
// (General Fund—Federal, Education Legacy Trust, ...) is appropriated for the biennium as a whole,
// and each TOTAL APPROPRIATION is a biennial figure. Some sections hold several appropriation
// blocks, one per program ("(1) COMMUNITY SERVICES", "(2) INSTITUTIONAL SERVICES"), each with its
// own total. A section the Governor vetoed in full is marked "*Sec. 738 was vetoed."; a section
// vetoed in part ("was partially vetoed") keeps its appropriations (the vetoes strike provisos).
//
// The reader checks itself against the bill: every block's account lines add to its printed TOTAL
// APPROPRIATION (except where the bill's own figures do not add, which the place file lists), and
// every General Fund—State line for the biennium's two years anywhere in the bill belongs to a
// section it read. Pages are PDF indexes (1-based); each page's footer prints the bill's own folio
// ("p. 83").
import { collapse } from "../lib/normalize.ts";
import { capture, itemAt } from "../../../shared/must.ts";

/** One printed line of the bill, its line number removed and its spacing collapsed. */
export interface BillLine {
  page: number;
  text: string;
}

/** One appropriation line: the account as printed and its amount in whole dollars. */
export interface BillEntry {
  label: string;
  amount: number;
  page: number;
}

/** An appropriation block: its account lines and, when printed, its TOTAL APPROPRIATION. */
export interface BillBlock {
  /** The program heading the block follows, as printed ("(2) INSTITUTIONAL SERVICES"), if any. */
  program: string | null;
  entries: BillEntry[];
  total: BillEntry | null;
}

export interface BillSection {
  number: number;
  /** The section's heading as printed, spacing collapsed: "FOR THE HOUSE OF REPRESENTATIVES". */
  heading: string;
  page: number;
  /** "full" when the Governor vetoed the whole section, "partial" when only some of it. */
  veto: "full" | "partial" | null;
  blocks: BillBlock[];
}

export interface BillReading {
  sections: BillSection[];
  /** Each page's printed folio ("83" for "p. 83"), or null where the page prints none. */
  folios: (string | null)[];
}

/** The bill's numbered lines (the margin numbers removed), page by page. */
export function billLines(pages: string[]): BillLine[] {
  const out: BillLine[] = [];
  pages.forEach((text, i) => {
    for (const raw of text.split("\n")) {
      const m = /^\s{0,3}\d{1,2}\s(.*)$/.exec(raw);
      if (!m) continue;
      const line = collapse(capture(m, 1));
      if (line) out.push({ page: i + 1, text: line });
    }
  });
  return out;
}

/** The folio a page prints in its footer: "p. 83 HB 1109" gives "83". */
export function pageFolio(text: string): string | null {
  const footers = text
    .split("\n")
    .map((l) => /^\s*p\. (\d+)\s{2,}\S/.exec(l))
    .filter((m) => m !== null);
  return footers.length === 1 ? (footers[0]?.[1] ?? null) : null;
}

const SECTION = /^(\*?NEW SECTION\. )?Sec\. (\d+)\. (.*)$/;
/**
 * An appropriation line ends in dot leaders (or, now and then, the word "Appropriation" alone) and a
 * dollar amount, negative in parentheses.
 */
const AMOUNT = /(?:\.|Appropriation)\s*(\(?)\$([\d,]+)(\)?)$/;
const LEADERS = /(\s*\.)*\s*\(?\$[\d,]+\)?$/;
/** A line of prose or a proviso: it ends any account label being read. */
const PROSE = /^(The |\(\w{1,4}\) )/;
/** A line that ends a sentence introducing appropriations: "... retirement system:". */
const INTRO = ":";
/** A program heading inside a section, "(2) INSTITUTIONAL SERVICES": it starts a new block. */
const SUBHEAD = /^\((\d{1,2}|[a-z])\) ([^a-z]+)$/;

function amountOf(m: RegExpExecArray): number {
  const value = Number(capture(m, 2).replace(/,/g, ""));
  if (m[1] === "(" && m[3] === ")") return -value;
  if (m[1] || m[3]) throw new Error(`unbalanced parentheses around $${m[2]}`);
  return value;
}

/** Every section's vetoed status, from the "*Sec. N was (partially) vetoed." notes. */
export function vetoes(pages: string[]): Map<number, "full" | "partial"> {
  const out = new Map<number, "full" | "partial">();
  for (const page of pages)
    for (const m of page.matchAll(/\*Sec\.? (\d+) was (partially )?vetoed\./g))
      out.set(Number(m[1]), m[2] ? "partial" : "full");
  return out;
}

/** Read every appropriation section of the bill (a section whose heading is in capitals). */
export function readBill(pages: string[]): BillReading {
  const lines = billLines(pages);
  const veto = vetoes(pages);
  const starts: { index: number; number: number; rest: string }[] = [];
  lines.forEach((l, index) => {
    const m = SECTION.exec(l.text);
    if (m) starts.push({ index, number: Number(m[2]), rest: capture(m, 3) });
  });
  const sections: BillSection[] = [];
  starts.forEach((s, k) => {
    // An appropriation section opens with a heading in capitals ("FOR THE SENATE", "COMPENSATION
    // AND BENEFITS"); sections that amend a law or add text open with a sentence.
    if (/[a-z]/.test(s.rest)) return;
    const end = starts[k + 1]?.index ?? lines.length;
    const body = lines.slice(s.index, end).map((l, i) => (i === 0 ? { ...l, text: s.rest } : l));
    // The heading is the run of lines in capitals before the first appropriation.
    const head: string[] = [];
    let i = 0;
    const inHeading = (t: string) => !/[a-z]/.test(t) && !AMOUNT.test(t) && !SUBHEAD.test(t);
    while (i < body.length && inHeading(body[i]?.text ?? "")) head.push(body[i++]?.text as string);
    const heading = collapse(head.join(" ")).replace(/\s*—\s*/g, "—");
    const blocks: BillBlock[] = [];
    let entries: BillEntry[] = [];
    let label: string[] = [];
    let program: string | null = null;
    /** Whether the last line read was a program heading in capitals, which may wrap. */
    let afterSubhead = false;
    for (; i < body.length; i++) {
      const line = itemAt(body, i);
      const m = AMOUNT.exec(line.text);
      const continues = afterSubhead && !m && !/[a-z]/.test(line.text) && !SUBHEAD.test(line.text);
      afterSubhead = false;
      if (continues) {
        // A program heading wrapped onto the next line ("(2) PUBLIC EMPLOYEES' BENEFITS BOARD AND
        // EMPLOYEE BENEFITS" / "PROGRAMS").
        program = collapse(`${program as string} ${line.text}`);
        afterSubhead = true;
        continue;
      }
      if (!m) {
        const intro = line.text.endsWith(INTRO) ? [...label, line.text] : null;
        if (SUBHEAD.test(line.text) || (intro && /^\(\w{1,4}\) /.test(itemAt(intro, 0)))) {
          // A program heading, or a subsection that introduces its own appropriations ("(2) There
          // is appropriated for ... retirement system:"), starts a new block.
          if (entries.length > 0) blocks.push({ program, entries, total: null });
          entries = [];
          program = intro ? collapse(intro.join(" ")) : line.text;
          afterSubhead = !intro;
          label = [];
        } else if (intro) label = [];
        else label = PROSE.test(line.text) ? [line.text] : [...label, line.text];
        continue;
      }
      const text = collapse([...label, line.text.replace(LEADERS, "")].join(" "));
      label = [];
      const entry = { label: text, amount: amountOf(m), page: line.page };
      if (/^TOTAL APPROPRIATION$/.test(text)) {
        blocks.push({ program, entries, total: entry });
        entries = [];
      } else entries.push(entry);
    }
    if (entries.length > 0) blocks.push({ program, entries, total: null });
    sections.push({
      number: s.number,
      heading,
      page: body[0]?.page as number,
      veto: veto.get(s.number) ?? null,
      blocks,
    });
  });
  return { sections, folios: pages.map(pageFolio) };
}

export const GF_STATE = /^General Fund—State Appropriation \(FY (\d{4})\)$/;

/** The General Fund—State appropriation lines of a section, by fiscal year. */
export function generalFundState(section: BillSection): Map<number, BillEntry[]> {
  const out = new Map<number, BillEntry[]>();
  for (const b of section.blocks)
    for (const e of b.entries) {
      const m = GF_STATE.exec(e.label);
      if (!m) continue;
      const fy = Number(m[1]);
      out.set(fy, [...(out.get(fy) ?? []), e]);
    }
  return out;
}

/** A block whose printed lines do not add to its printed total: section, block and both sums. */
export interface BlockMismatch {
  section: number;
  block: number;
  lines: number;
  total: number;
}

/** Every block (of the sections given) whose account lines do not add to its TOTAL APPROPRIATION. */
export function blockMismatches(sections: BillSection[]): BlockMismatch[] {
  const out: BlockMismatch[] = [];
  for (const s of sections)
    s.blocks.forEach((b, block) => {
      if (!b.total) return;
      const lines = b.entries.reduce((sum, e) => sum + e.amount, 0);
      if (lines !== b.total.amount)
        out.push({ section: s.number, block, lines, total: b.total.amount });
    });
  return out;
}

/** How many General Fund—State lines for fiscal year `fy` the bill prints anywhere. */
export function countGeneralFundStateLines(pages: string[], fy: number): number {
  return billLines(pages).filter((l) =>
    new RegExp(`^General Fund—State Appropriation \\(FY ${fy}\\)\\s*\\.`).test(l.text),
  ).length;
}
