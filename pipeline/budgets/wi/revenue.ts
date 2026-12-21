import { itemAt, matchGroup } from "../../../shared/must.ts";
// Reader for the Budget in Brief's table "General Purpose Revenue Estimates Under Governor's
// Recommendations" (Wisconsin Department of Administration): general purpose revenue (GPR) taxes
// by tax, in millions to one decimal, for the last actual year, the current year and the two budget
// years, as the Governor's budget would leave them. Its layout:
//
//                                    Actual         Estimate       Estimate       Estimate
//   Current Law Estimates               FY20           FY21           FY22           FY23
//   Individual Income                   $8,742.3        $8,640.0       $9,319.3       $9,652.6
//   Excise
//     Cigarette                              $523.5       $507.0         $494.0         $483.0
//     Marijuana                                                                          $52.9
//   ...
//   Total GPR Taxes                    $17,532.2       $18,101.5      $18,909.0      $19,752.9
//
// A row may leave a year blank (a tax the Governor proposes to create), so each figure is placed in
// the column it is printed in (the nearest right edge of the total row's figures), not by counting. A line with a label
// and no figures heads the indented rows below it ("Excise"); it is kept as their group.
export interface RevenueRow {
  /** The label as printed. */
  label: string;
  /** The heading the row is indented under ("Excise"), if any. */
  group: string | null;
  /** The figure printed under each column, or null where the column is blank. */
  figures: (string | null)[];
}

export interface RevenueTable {
  /** The table's title as printed, its lines joined: "TABLE 12: GENERAL PURPOSE ...". */
  title: string;
  /** The table's number ("12"). */
  number: string;
  /** Each column's header, its two lines joined: "Estimate FY26". */
  columns: string[];
  rows: RevenueRow[];
  total: RevenueRow;
}

const TITLE = /^\s*TABLE \d{1,2}:? GENERAL PURPOSE REVENUE ESTIMATES UNDER\b/;
const UPPER = /^\s*Actual(\s+Estimate)+\s*$/;
const YEARS = /^\s*Current Law Estimates((\s+FY\d\d)+)\s*$/;
const FIGURE = /\$?\(?-?\d[\d,]*\.\d\)?/g;
const TOTAL = /^Total GPR Taxes$/;

const plain = (s: string) => s.replace(/[’‘]/g, "'");

export function readRevenueTable(pageText: string): RevenueTable {
  const lines = plain(pageText).split("\n");
  const titleAt = lines.findIndex((l) => TITLE.test(l));
  if (titleAt < 0) throw new Error("no GENERAL PURPOSE REVENUE ESTIMATES UNDER ... table");
  const titleLines = [itemAt(lines, titleAt).trim()];
  const next = (lines[titleAt + 1] ?? "").trim();
  if (/^(GOVERNOR'S )?RECOMMENDATIONS?$/.test(next)) titleLines.push(next);
  const title = titleLines.join(" ");
  if (!/GOVERNOR'S RECOMMENDATIONS?$/.test(title))
    throw new Error(`table title "${title}" does not end in GOVERNOR'S RECOMMENDATIONS`);

  const upperAt = lines.findIndex((l, i) => i > titleAt && UPPER.test(l));
  const yearsAt = lines.findIndex((l, i) => i > upperAt && l.trim() !== "");
  const yearsLine = lines[yearsAt] ?? "";
  const years = YEARS.exec(yearsLine);
  if (upperAt < 0 || !years?.[1])
    throw new Error("no Actual/Estimate column headers over FY years");
  const upper = itemAt(lines, upperAt).trim().split(/\s+/);
  const heads = [...yearsLine.matchAll(/FY\d\d/g)];
  if (heads.length !== upper.length)
    throw new Error(`${upper.length} header words over ${heads.length} years`);
  const columns = heads.map((m, i) => `${upper[i]} ${m[0]}`);
  // The figures' right edges, from the total row, which prints every column.
  const totalLine = lines.find((l, i) => i > yearsAt && /^\s*Total GPR Taxes\s/.test(l)) ?? "";
  const edges = [...totalLine.matchAll(FIGURE)].map((m) => m.index + m[0].length);
  if (edges.length !== columns.length)
    throw new Error(`the total row prints ${edges.length} figures for ${columns.length} columns`);

  const rows: RevenueRow[] = [];
  let group: { label: string; indent: number } | null = null;
  for (const line of lines.slice(yearsAt + 1)) {
    if (line.trim() === "") continue;
    const indent = line.length - line.trimStart().length;
    const matches = [...line.matchAll(FIGURE)];
    const first = matches[0];
    const label = (first ? line.slice(0, first.index) : line).trim();
    if (label === "") throw new Error(`"${line.trim()}" has figures but no label`);
    if (group && indent <= group.indent) group = null;
    if (!first) {
      if (group)
        throw new Error(`"${line.trim()}" has no figures inside the group "${group.label}"`);
      group = { label, indent };
      continue;
    }
    const figures: (string | null)[] = columns.map(() => null);
    for (const m of matches) {
      const right = m.index + m[0].length;
      const distances = edges.map((e) => Math.abs(e - right));
      const col = distances.indexOf(Math.min(...distances));
      if (figures[col] !== null)
        throw new Error(`"${line.trim()}": two figures under ${columns[col]}`);
      figures[col] = m[0];
    }
    const row = { label, group: group?.label ?? null, figures };
    if (TOTAL.test(label)) {
      if (figures.some((f) => f === null)) throw new Error("the total row leaves a column blank");
      return { title, number: matchGroup(/TABLE (\d+)/, title, 1), columns, rows, total: row };
    }
    rows.push(row);
  }
  throw new Error('no "Total GPR Taxes" row');
}

/** A figure in millions as whole dollars; a blank is 0. */
export function millions(figure: string | null): number {
  if (figure === null) return 0;
  const negative = /^\$?\(|-/.test(figure);
  const value = Number(figure.replace(/[$(),-]/g, ""));
  if (Number.isNaN(value)) throw new Error(`not a figure: ${figure}`);
  return Math.round((negative ? -value : value) * 1_000_000);
}
