import { capture, firstItems, itemAt } from "../../../shared/must.ts";
// The Governor's General Fund revenue schedule in Connecticut's budget book (OPM, Section A,
// "GENERAL FUND REVENUES (In Millions)"): the revenue the Governor's proposal is built on, by
// source, for both years of the biennium. It is the budgeted revenue estimate of the proposal.
//
// The schedule is printed across two facing pages. The first page prints each row's label and the
// first budget year's columns: actual and estimated revenue of the two years before, "Projected
// Revenue Current Rates", "Proposed Revenue Changes" and "Net Projected Revenue" (the 2025 book also
// prints the second year's "Projected Revenue Current Rates" there). The second page prints the
// second year's remaining columns, row for row, with no labels, beside an "Explanation of Changes".
// Net projected revenue is the Governor's proposal: current-rate revenue plus the proposed changes.
//
// The reader pairs the second page's rows with the first page's labels by order, and refuses the
// schedule unless both pages print the same number of rows and every row's net figure equals its
// current-rate figure plus its proposed change (within the rounding of the printed tenths).

/** A row of the schedule: its label and its figures in millions, a printed "-" as 0. */
export interface RevenueRow {
  label: string;
  figures: number[];
}

export interface GovernorRevenue {
  /** The fiscal years (the year each ends) of the two budget years. */
  years: [number, number];
  /** One entry per printed row, first page's order, net projected revenue of each year. */
  rows: { label: string; net: [number, number] }[];
}

const FIGURE = /\(?[\d,]*\d\.\d\)?|(?<=^|\s|\$)-(?=\s|$)/g;

function value(token: string): number {
  if (token === "-") return 0;
  const n = Number(token.replace(/[(),]/g, ""));
  if (!Number.isFinite(n)) throw new Error(`"${token}" is not a figure`);
  return token.startsWith("(") ? -n : n;
}

/** A first-page row: label, two or more spaces, then figures ("$", "*" markers ignored). */
function labelledRow(line: string): RevenueRow | null {
  const m = /^\s*(\S.*?)\s{2,}(?=[$(\d-])(.*)$/.exec(line);
  if (!m) return null;
  const figures = [...capture(m, 2).matchAll(FIGURE)].map((x) => value(x[0]));
  return figures.length > 0 ? { label: capture(m, 1).trim(), figures } : null;
}

/** A second-page row: figures at the start of the line, before the explanation text. */
function unlabelledRow(line: string): number[] | null {
  const m = /^\s*((?:\$?\s*(?:\(?[\d,]*\d\.\d\)?|-)(?:\s+|$))+)/.exec(line);
  if (!m) return null;
  return [...capture(m, 1).matchAll(FIGURE)].map((x) => value(x[0]));
}

const close = (a: number, b: number) => Math.abs(a - b) <= 0.1 + 1e-9;

/**
 * The schedule from its two pages' -layout text. `years` are the two budget years (the year each
 * ends); the first page's header must name the first year's net column, the second page's the
 * second year's.
 */
export function readGovernorRevenue(
  first: string,
  second: string,
  years: [number, number],
): GovernorRevenue {
  if (!first.includes("GENERAL FUND REVENUES") || !/\(In Millions\)/i.test(first))
    throw new Error(
      "Governor's revenue: the first page is not GENERAL FUND REVENUES (In Millions)",
    );
  const head = /^\s*Taxes((?:\s+FY \d{4})+)\s*$/m.exec(first);
  if (!head) throw new Error("Governor's revenue: no column header line (Taxes FY ...)");
  const fys = [...capture(head, 1).matchAll(/FY (\d{4})/g)].map((x) => Number(x[1]));
  // Actual, estimated, current rates, proposed changes, net projected (and, in the 2025 book, the
  // second year's current rates).
  if (fys.length < 5 || fys[2] !== years[0] || fys[3] !== years[0] || fys[4] !== years[0])
    throw new Error(`Governor's revenue: first page's columns are FY ${fys.join(", FY ")}`);
  const carried = fys.length === 6 && fys[5] === years[1];
  if (fys.length !== 5 && !carried)
    throw new Error(`Governor's revenue: first page's columns are FY ${fys.join(", FY ")}`);

  const start = first.indexOf(head[0]) + head[0].length;
  const rowsA: RevenueRow[] = [];
  for (const line of first.slice(start).split("\n")) {
    const row = labelledRow(line);
    if (!row) continue;
    if (row.figures.length !== fys.length)
      throw new Error(`Governor's revenue: "${row.label}" prints ${row.figures.length} figures`);
    rowsA.push(row);
    if (/^Available Net General Fund Revenue$/.test(row.label)) break;
  }
  if (rowsA.at(-1)?.label !== "Available Net General Fund Revenue")
    throw new Error("Governor's revenue: no Available Net General Fund Revenue row");

  // The second page's last header line: "FY 2027  FY 2027  FY 2027", the explanation's first
  // heading may follow on the same line.
  const headB = /^\s*((?:FY \d{4}\s+)+FY (\d{4}))(?:\s{2,}\S.*)?$/m.exec(second);
  if (
    !headB ||
    Number(headB[2]) !== years[1] ||
    !second.includes("Net") ||
    !second.includes("Projected")
  )
    throw new Error(
      "Governor's revenue: the second page does not head the second year's net column",
    );
  const wantB = carried ? 2 : 3;
  const rowsB: number[][] = [];
  for (const line of second.slice(second.indexOf(headB[0]) + headB[0].length).split("\n")) {
    const figures = unlabelledRow(line);
    if (!figures) continue;
    if (figures.length !== wantB)
      throw new Error(`Governor's revenue: a second-page row prints ${figures.length} figures`);
    rowsB.push(figures);
  }
  if (rowsB.length !== rowsA.length)
    throw new Error(
      `Governor's revenue: the first page prints ${rowsA.length} rows, the second ${rowsB.length}`,
    );

  const rows = rowsA.map((a, i) => {
    const b = itemAt(rowsB, i);
    const [cur1, chg1, net1] = firstItems(a.figures.slice(2, 5), 3);
    if (!close(cur1 + chg1, net1))
      throw new Error(
        `Governor's revenue: "${a.label}" FY ${years[0]} net is not current plus change`,
      );
    const [cur2, chg2, net2] = carried
      ? [itemAt(a.figures, 5), itemAt(b, 0), itemAt(b, 1)]
      : firstItems(b, 3);
    if (!close(cur2 + chg2, net2))
      throw new Error(
        `Governor's revenue: "${a.label}" FY ${years[1]} net is not current plus change`,
      );
    return { label: a.label, net: firstItems([net1, net2], 2) };
  });
  return { years, rows };
}

/** Subtotal rows: sums of the rows above them, not sources. */
export const REVENUE_SUBTOTAL = /^Total\b/;
/** The schedule's total revenue row, and the rows printed after it (the revenue cap). */
export const REVENUE_TOTAL = "Total - General Fund Revenues";
