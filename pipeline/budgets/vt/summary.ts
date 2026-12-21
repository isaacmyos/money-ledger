// Readers for two other Department of Finance and Management documents:
//
// - The General Fund Summary page of the Governor's budget summary ("General Fund Summary FY 2024 -
//   FY 2027 ($ millions)"): its Sources rows in the budget year's column, the Governor's
//   recommended budget. The first row ("General Revenue", "Current Law Revenue" in the FY 2022
//   book) is the consensus revenue forecast of the Emergency Board the recommendation rests on.
// - The heading of the Governor's Budget Adjustment worksheet, which names the act its "As Passed"
//   row restates ("2025 Act. 27").
//
// Figures are placed by where they end on the line (pdftotext -layout keeps columns right-aligned).
import { figureValue } from "../lib/layout.ts";
import { capture, itemAt } from "../../../shared/must.ts";

export interface SummaryFigure {
  label: string;
  value: number;
  printed: string;
}

const NUMBER = /\(?-?\d{1,3}(?:,\d{3})*(?:\.\d+)?\)?|-(?=\s|$)/g;

function figuresWithEnds(line: string): { text: string; end: number }[] {
  const out: { text: string; end: number }[] = [];
  for (const m of line.matchAll(NUMBER)) {
    const before = line[m.index - 1];
    if (before !== undefined && before !== " ") continue;
    out.push({ text: m[0], end: m.index + m[0].length });
  }
  return out;
}

export interface GeneralFundSources {
  /** The budget year's column header, as printed over two or three lines. */
  column: string;
  /** The consensus revenue forecast row. */
  revenue: SummaryFigure;
  /** Every Sources row with a figure in the column, subtotals left out. */
  sources: SummaryFigure[];
  total: SummaryFigure;
}

/** The General Fund Summary's Sources, budget-year column ($ millions, as printed). */
export function readGeneralFundSources(pageText: string, fy: number): GeneralFundSources {
  const lines = pageText.split("\n");
  if (!lines.slice(0, 4).join(" ").includes("General Fund Summary"))
    throw new Error("not the General Fund Summary page");
  const start = lines.findIndex((l) => /^\s*Sources\s*$/.test(l));
  const end = lines.findIndex((l) => /^\s*Total Sources\b/.test(l));
  if (start < 0 || end < start) throw new Error("General Fund Summary: no Sources block");
  // The column headings: the last fiscal year printed above the table must be the budget year.
  const head = lines.slice(0, start).join(" ");
  const years = [...head.matchAll(/FY ?(\d{4})/g)].map((m) => Number(m[1]));
  if (years.at(-1) !== fy)
    throw new Error(`General Fund Summary: the last column is FY ${years.at(-1)}, not FY ${fy}`);
  if (!/Governor's\s/.test(head) || !head.includes("Recommended"))
    throw new Error("General Fund Summary: no Governor's Recommended column");
  const totalLine = itemAt(lines, end);
  const totalFigures = figuresWithEnds(totalLine);
  const last = totalFigures.at(-1);
  if (!last) throw new Error("General Fund Summary: Total Sources prints no figure");
  const edge = last.end;
  const figureAt = (line: string): string | null => {
    const f = figuresWithEnds(line).at(-1);
    return f && Math.abs(f.end - edge) <= 3 ? f.text : null;
  };
  const labelOf = (line: string) => line.replace(NUMBER, " ").replace(/\s+/g, " ").trim();
  const sources: SummaryFigure[] = [];
  for (const line of lines.slice(start + 1, end)) {
    if (!line.trim()) continue;
    const label = labelOf(line);
    if (/^Subtotal\b/i.test(label)) continue;
    const printed = figureAt(line);
    if (printed === null || printed === "-") continue;
    const value = figureValue(printed);
    if (value === null || value === 0) continue;
    sources.push({ label, value, printed });
  }
  const revenue = sources[0];
  if (!revenue || !/^(General Revenue|Current Law Revenue)$/.test(revenue.label))
    throw new Error(
      `General Fund Summary: the first source is "${revenue?.label}", not the revenue forecast`,
    );
  // The heading of the last column, word by word from the lines above the table.
  const column = lastColumnHeading(lines.slice(0, start));
  if (!/^Governor's Recommended.*\bFY ?\d{4}\*?$/.test(column))
    throw new Error(`General Fund Summary: the last column's heading is "${column}"`);
  return {
    column,
    revenue,
    sources,
    total: { label: "Total Sources", value: figureValue(last.text) ?? 0, printed: last.text },
  };
}

/** The budget year's heading: the rightmost words of each heading line above the table. */
function lastColumnHeading(lines: string[]): string {
  const words: string[] = [];
  for (const line of lines) {
    if (/General Fund Summary|Fiscal Years|\$ ?(in )?millions/i.test(line)) continue;
    const cells = [...line.matchAll(/\S+(?: \S+)*/g)].map((c) => c[0]);
    const last = cells.at(-1);
    if (last) words.push(last);
  }
  return words.join(" ");
}

/**
 * The act a Budget Adjustment worksheet restates: the heading over its section numbers, "2025 Act.
 * 27 Sec. #", above the "As Passed" row; and the worksheet's title line.
 */
export function readWorksheetAct(pageText: string): {
  act: string;
  year: number;
  number: number;
  title: string;
} {
  const lines = pageText.split("\n");
  const title = (
    lines.find((l) => l.includes("GOVERNOR'S RECOMMENDED BUDGET ADJUSTMENT")) ?? ""
  ).trim();
  if (!title) throw new Error("Budget Adjustment worksheet: no title line");
  const m = /^\s*((19|20)\d\d) Act\. (\d{1,3})\b/m.exec(pageText);
  if (!m) throw new Error("Budget Adjustment worksheet: the heading names no act");
  if (!lines.some((l) => /^\s*As Passed\s+[\d(]/.test(l)))
    throw new Error("Budget Adjustment worksheet: no As Passed row");
  return { act: `${m[1]} Act. ${m[3]}`, year: Number(m[1]), number: Number(m[3]), title };
}

/** "(b) Governor's budget recommendations presented to the General Assembly on January 20, 2026." */
export function readPresentedDate(pageText: string): { quote: string; iso: string } | null {
  const text = pageText.replace(/\s+/g, " ");
  const m =
    /Governor's budget recommendations presented to the General Assembly on (January|February) (\d{1,2}), (20\d\d)/.exec(
      text,
    );
  if (!m) return null;
  const month = m[1] === "January" ? "01" : "02";
  return { quote: m[0], iso: `${m[3]}-${month}-${capture(m, 2).padStart(2, "0")}` };
}
