// Reader for the statewide operating budget tables of Hawaii's Budget in Brief (Department of
// Budget and Finance): "Statewide Totals By Department - All Funds" and "... - General Funds". Each
// department is a block of three lines: permanent positions ("perm"), temporary positions ("temp"),
// then the dollar line with the department's name, a "$" and eight figures (two budget-base years,
// the two years of the Governor's request, each with its percent of the total). The block of the
// total row is labeled "TOTAL REQUIREMENTS".
//
// In the FB 2021-23 book the indented attached agencies (Charter Schools, Public Libraries) print
// their name one line low, beside the next block's "perm"; a dollar line with no name takes the
// name printed at the start of the next "perm" line, and only then.
import { figureValue } from "../lib/layout.ts";

export interface BibBlock {
  label: string;
  /** The four position figures of the "perm" and "temp" lines, as printed ("-" for none). */
  perm: string[];
  temp: string[];
  /** The eight figures of the dollar line, as printed. */
  dollars: string[];
  /** 1-based line of the dollar line within the page text. */
  line: number;
}

const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?%?|[-–—])$/;
const FOLIO = /^-?\s*\d{1,3}\s*-?$/;

function figuresOf(text: string, want: number, where: string): string[] {
  const words = text
    .trim()
    .split(/\s+/)
    .filter((w) => w !== "");
  if (words.length !== want || !words.every((w) => FIGURE.test(w)))
    throw new Error(`${where}: expected ${want} figures, read "${text.trim()}"`);
  return words;
}

/**
 * The blocks of one page, the total block last when the table ends on the page. `start` matches
 * the lower header line; `continues` reads to the page's end with no total.
 */
export function readBibBlocks(
  pageText: string,
  spec: { start: RegExp; continues?: boolean },
): BibBlock[] {
  const lines = pageText.split("\n");
  const startAt = lines.findIndex((l) => spec.start.test(l));
  if (startAt < 0) throw new Error(`table header ${spec.start} not found on the page`);
  const blocks: BibBlock[] = [];
  let perm: string[] | null = null;
  let temp: string[] | null = null;
  let unnamed: BibBlock | null = null;
  for (let i = startAt + 1; i < lines.length; i++) {
    const text = lines[i] ?? "";
    const trimmed = text.trim();
    if (trimmed === "" || FOLIO.test(trimmed)) continue;
    const permLine = /^(.*?)\bperm\b(.*)$/.exec(text);
    if (permLine) {
      const lead = (permLine[1] ?? "").trim();
      if (unnamed) {
        if (lead === "") throw new Error(`line ${i + 1}: a dollar line above has no name`);
        unnamed.label = lead;
        unnamed = null;
      } else if (lead !== "")
        throw new Error(`line ${i + 1}: unexpected name "${lead}" before perm`);
      if (perm) throw new Error(`line ${i + 1}: two perm lines in one block`);
      perm = figuresOf(permLine[2] ?? "", 4, `line ${i + 1}`);
      continue;
    }
    const tempLine = /^\s*temp\b(.*)$/.exec(text);
    if (tempLine) {
      if (!perm || temp) throw new Error(`line ${i + 1}: temp line out of order`);
      temp = figuresOf(tempLine[1] ?? "", 4, `line ${i + 1}`);
      continue;
    }
    const dollarLine = /^(.*?)\$(.*)$/.exec(text);
    if (dollarLine) {
      if (!perm || !temp) throw new Error(`line ${i + 1}: dollar line without perm and temp above`);
      if (unnamed) throw new Error(`line ${i + 1}: a dollar line above has no name`);
      const block: BibBlock = {
        label: (dollarLine[1] ?? "").trim(),
        perm,
        temp,
        dollars: figuresOf(dollarLine[2] ?? "", 8, `line ${i + 1}`),
        line: i + 1,
      };
      blocks.push(block);
      perm = null;
      temp = null;
      if (block.label === "") unnamed = block;
      else if (/^TOTAL REQUIREMENTS$/.test(block.label)) return blocks;
      continue;
    }
    // Footnotes and anything else end a page that continues; inside a table they are an error.
    if (spec.continues && trimmed.startsWith("*")) break;
    throw new Error(`line ${i + 1}: unrecognised line "${trimmed}"`);
  }
  if (unnamed) throw new Error("a dollar line at the end of the page has no name");
  if (perm || temp) throw new Error("perm or temp line with no dollar line at the end of the page");
  if (!spec.continues) throw new Error("TOTAL REQUIREMENTS not found after the table header");
  return blocks;
}

/** A printed figure as a number, null for a dash. */
export const bibValue = (figure: string): number | null => figureValue(figure);
