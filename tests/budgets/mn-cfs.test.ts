// Minnesota's Consolidated Fund Statement reader (pipeline/budgets/mn/cfs.ts), on page text laid
// out the way pdftotext -layout prints MMB's statements: twelve figures per row, a column header
// repeated on every page, groups of agencies closed by bill-area subtotals.
import { describe, expect, it } from "vitest";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import { cfsTable, groupCfsRows, readCfsRows } from "../../pipeline/budgets/mn/cfs.ts";

const HEADER = [
  "Consolidated Fund Statement",
  "Revenues by Category and Expenditures by Bill Area and Agency",
  "                       Actual   Actual   Biennium   Actual   Governor's   Biennium   Governor's   Governor's   Biennium   Governor's   Governor's   Biennium",
  "($ in thousands)         2022     2023    2022-23     2024     Rec 2025    2024-25     Rec 2026     Rec 2027    2026-27     Rec 2028     Rec 2029    2028-29",
];

/** A row: label, then six zero columns, then the two biennium years, then four zero columns. */
const row = (label: string, y1: string, y2: string) =>
  `${label.padEnd(40)} 0 0 0 0 0 0 ${y1} ${y2} 0 0 0 0`;

const FOOTER = (n: number) =>
  `January 17, 2025        Minnesota Management and Budget        Page ${n} of 105`;

const PAGES: Record<number, string> = {
  11: [
    ...HEADER,
    row("Total Resources Available", "9,999", "9,999"),
    "ACTUAL & ESTIMATED USES",
    row("Education", "100", "110"),
    row("State Academies", "20", "22"),
    row("E-12 Education", "120", "132"),
    row("Transportation", "50", "55"),
    FOOTER(7),
  ].join("\n"),
  12: [
    ...HEADER,
    row("Public Safety - Transportation", "30", "(5)"),
    row("Transportation", "80", "50"),
    row("Cannabis Expungement Board", "1", "1"),
    row("Cannabis Expungement Board", "2", "-"),
    row("Public Safety and Judiciary", "3", "1"),
    row("Total Expenditures", "203", "183"),
    FOOTER(8),
  ].join("\n"),
};

const ctx = {
  pageText: (_doc: string, page: number) => PAGES[page] ?? "",
} as unknown as PlaceContext;

const AREAS = ["E-12 Education", "Transportation", "Public Safety and Judiciary"];
const read = () =>
  readCfsRows(ctx, {
    doc: "cfs",
    pages: [11, 12],
    startAfter: /^\s*ACTUAL & ESTIMATED USES\s*$/,
    end: /^Total Expenditures$/,
  });

describe("Minnesota Consolidated Fund Statement reader", () => {
  it("reads rows across pages, skipping headers and footers, with printed page labels", () => {
    const rows = read();
    expect(rows.map((r) => r.label)).toEqual([
      "Education",
      "State Academies",
      "E-12 Education",
      "Transportation",
      "Public Safety - Transportation",
      "Transportation",
      "Cannabis Expungement Board",
      "Cannabis Expungement Board",
      "Public Safety and Judiciary",
      "Total Expenditures",
    ]);
    expect(rows[4]?.pageLabel).toBe("printed page 8");
    expect(rows[0]?.figures).toHaveLength(12);
  });

  it("tells an agency named like its bill area from the area's subtotal", () => {
    const { groups, total } = groupCfsRows(read(), AREAS);
    expect(groups.map((g) => g.subtotal.label)).toEqual(AREAS);
    expect(groups[1]?.details.map((r) => r.label)).toEqual([
      "Transportation",
      "Public Safety - Transportation",
    ]);
    expect(total.label).toBe("Total Expenditures");
  });

  it("refuses a subtotal that does not equal its group", () => {
    const rows = read();
    const bad = rows.map((r) =>
      r.label === "E-12 Education"
        ? { ...r, figures: r.figures.map((f, i) => (i === 6 ? "130" : f)) }
        : r,
    );
    expect(() => groupCfsRows(bad, AREAS)).toThrow(/does not equal/);
  });

  it("builds a table in dollars, leaving out dashes and naming repeated rows apart", () => {
    const { groups, total } = groupCfsRows(read(), AREAS);
    const meta = {
      id: "t",
      measure: "spending",
      scope: "all_funds",
      dimension: "department",
      basisKey: "cfs",
      doc: "cfs",
      title: "Expenditures by agency",
    } as const;
    const y1 = cfsTable(
      { ...meta, column: 6, columnLabel: "Governor's Rec 2026" },
      groups.flatMap((g) => g.details),
      total,
    );
    expect(y1.total.amount).toBe(203_000);
    expect(y1.lines.reduce((a, l) => a + l.amount, 0)).toBe(203_000);
    expect(y1.lines.map((l) => l.key)).toContain("cannabis-expungement-board-second-row");
    const y2 = cfsTable(
      { ...meta, column: 7, columnLabel: "Governor's Rec 2027" },
      groups.flatMap((g) => g.details),
      total,
    );
    expect(y2.lines.find((l) => l.original === "Public Safety - Transportation")?.amount).toBe(
      -5000,
    );
    expect(y2.lines.filter((l) => l.original === "Cannabis Expungement Board")).toHaveLength(1);
    expect(y2.total.receipt).toMatchObject({
      page: 12,
      row: "Total Expenditures",
      column: "Governor's Rec 2027",
    });
  });

  it("stops on a row with the wrong number of figures", () => {
    const broken = {
      ...ctx,
      pageText: () => [...HEADER, "ACTUAL & ESTIMATED USES", "Education 1 2 3"].join("\n"),
    } as PlaceContext;
    expect(() =>
      readCfsRows(broken, {
        doc: "cfs",
        pages: [11],
        startAfter: /ACTUAL & ESTIMATED USES/,
        end: /^Total/,
      }),
    ).toThrow(/has 3 figures, expected 12/);
  });
});
