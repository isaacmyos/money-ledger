// San Francisco's Budget and Appropriation Ordinance reader (pipeline/budgets/ca-san-francisco/aao.ts)
// and its stage alias (pipeline/budgets/ca-san-francisco/aliases.ts): figures placed in columns by
// where they end on the line, blank cells, section headings, and the proposed edition's name.
import { describe, expect, it } from "vitest";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";
import {
  cellAmount,
  gridFigure,
  gridTable,
  parseGrid,
  type GridSpec,
} from "../../pipeline/budgets/ca-san-francisco/aao.ts";
import { itemAt, recordEntry } from "../../shared/must.ts";
import { fakeContext } from "../support/budget-context.ts";

// The layout of the 2020 ordinance's department schedule, blank cells included: each figure ends
// at its column's right edge, as pdftotext -layout prints them.
const EDGES = [60, 80, 100, 120, 140, 160];
function row(label: string, cells: (string | null)[]): string {
  let line = `          ${label}`;
  for (const [i, cell] of cells.entries())
    if (cell !== null) line = line.padEnd(itemAt(EDGES, i) - cell.length) + cell;
  return line;
}

const DEPT_PAGE = [
  "     Sources of Funds by Service Area and Department          Budget Year 2020-2021 and 2021-2022",
  "                                         Fiscal Year 2020-2021                    Fiscal Year 2021-2022",
  "                 Department     Departmental   Allocated General   Total   Departmental   Allocated General   Total",
  "                                Revenues and     Fund Support   Departmental   Revenues and   Fund Support   Departmental",
  "                                 Recoveries                     Sources    Recoveries                     Sources",
  "     01: Public Protection",
  row("ADP ADULT PROBATION", [
    "16,951,530",
    "24,866,579",
    "41,818,109",
    "16,238,639",
    "26,433,817",
    "42,672,456",
  ]),
  row("CRT SUPERIOR COURT", [
    "2,802,544",
    "33,463,253",
    "36,265,797",
    "0",
    "33,463,253",
    "33,463,253",
  ]),
  row("TOTAL Public Protection", [
    "19,754,074",
    "58,329,832",
    "78,083,906",
    "16,238,639",
    "59,897,070",
    "76,135,709",
  ]),
  "     02: Public Works, Transportation & Commerce",
  row("AIR AIRPORT COMMISSION", [
    "1,465,583,462",
    null,
    "1,465,583,462",
    "1,434,969,818",
    null,
    "1,434,969,818",
  ]),
  row("MYR MAYOR", ["1,000,000", "0", "1,000,000", "1,000,000", "0", "1,000,000"]),
  "     03: General Administration & Finance",
  row("MYR MAYOR", ["500,000", "0", "500,000", "500,000", "0", "500,000"]),
  "12",
  row("Less Interdepartmental Recoveries", [
    "(100,000)",
    "0",
    "(100,000)",
    "(100,000)",
    "0",
    "(100,000)",
  ]),
  row("Net Total Sources of Funds", [
    "1,486,737,536",
    "58,329,832",
    "1,545,067,368",
    "1,452,608,457",
    "59,897,070",
    "1,512,505,527",
  ]),
  "",
].join("\n");

const DEPT: GridSpec = {
  start: /^\s*Recoveries\s+(Support\s+)?Sources\s+Recoveries/,
  end: /^Net Total Sources of Funds$/,
  columns: 6,
  skip: /^\s*(\d\d: |TOTAL )|^\s*\d{1,3}\s*$/,
  section: /^\s*\d\d: (.+?)\s*$/,
};

const ctx = (pages: Record<number, string>) =>
  fakeContext({
    pageText: (_doc: string, page: number) => recordEntry(pages, page),
  });

describe("San Francisco ordinance reader", () => {
  it("places each figure in its column by where it ends, leaving blank cells empty", () => {
    const rows = parseGrid(DEPT_PAGE, DEPT);
    const airport = rows.find((r) => r.label === "AIR AIRPORT COMMISSION");
    expect(airport?.cells).toEqual([
      "1,465,583,462",
      null,
      "1,465,583,462",
      "1,434,969,818",
      null,
      "1,434,969,818",
    ]);
    expect(airport && cellAmount(airport, 4)).toBeNull();
    expect(rows.at(-1)?.label).toBe("Net Total Sources of Funds");
    // Headings, subtotals and the page number are passed over.
    expect(rows.map((r) => r.label)).not.toContain("TOTAL Public Protection");
    expect(rows.find((r) => r.label === "CRT SUPERIOR COURT")?.section).toBe("Public Protection");
  });

  it("refuses a figure that lines up with no column", () => {
    const shifted = DEPT_PAGE.replace(
      row("CRT SUPERIOR COURT", [
        "2,802,544",
        "33,463,253",
        "36,265,797",
        "0",
        "33,463,253",
        "33,463,253",
      ]),
      row("CRT SUPERIOR COURT", ["2,802,544", null, null, null, null, null]) +
        "               33,463,253",
    );
    expect(() => parseGrid(shifted, DEPT)).toThrow(/does not line up with a column/);
  });

  it("refuses a table without its total row", () => {
    const cut = DEPT_PAGE.split("\n").slice(0, -2).join("\n");
    expect(() => parseGrid(cut, DEPT)).toThrow(/total row/);
  });

  it("reads a column into a table, telling apart a name printed in two sections", () => {
    const table = gridTable(ctx({ 14: DEPT_PAGE }), {
      id: "spending-all-funds-by-department",
      measure: "spending",
      scope: "all_funds",
      dimension: "department",
      basisKey: "net",
      precision: 1,
      doc: "aao",
      page: 14,
      pageLabel: "printed page 12",
      title: "Sources of Funds by Service Area and Department",
      grid: DEPT,
      column: 5,
      columnLabel: "Fiscal Year 2021-2022 Total Departmental Sources",
      header: [/Fiscal Year 2020-2021[\s\S]*Fiscal Year 2021-2022/],
      rename: (label) => (label.startsWith("Less ") ? label : label.slice(4)),
    });
    expect(table.total.amount).toBe(1_512_505_527);
    expect(table.lines.reduce((a, l) => a + l.amount, 0)).toBe(1_512_505_527);
    // CRT prints 0 in the year's departmental revenue but not in its total: kept. Zero rows go.
    expect(table.lines.map((l) => l.key)).toEqual([
      "adult-probation",
      "superior-court",
      "airport-commission",
      "mayor-public-works-transportation-and-commerce",
      "mayor-general-administration-and-finance",
      "less-interdepartmental-recoveries",
    ]);
    expect(table.lines[0]?.original).toBe("ADP ADULT PROBATION");
  });

  it("refuses a page that does not show the year above the table", () => {
    expect(() =>
      gridTable(ctx({ 14: DEPT_PAGE }), {
        id: "t",
        measure: "spending",
        scope: "all_funds",
        dimension: "department",
        basisKey: "net",
        precision: 1,
        doc: "aao",
        page: 14,
        pageLabel: "printed page 12",
        title: "T",
        grid: DEPT,
        column: 2,
        columnLabel: "Fiscal Year 2022-2023 Total Departmental Sources",
        header: [/Fiscal Year 2022-2023/],
      }),
    ).toThrow(/does not show/);
  });

  it("reads one figure of a full row, and refuses a row with a blank cell", () => {
    const page = `Consolidated Schedule of Sources and Uses
                 FY 2026-27                                        FY 2027-28
                 General Fund   Self Supporting    Total     General Fund   Self Supporting    Total
Transfers Into the General Fund  297,199,449  (297,199,449)               266,569,368   (266,569,368)
Uses of Funds Total   7,598,833,795  9,252,992,318  16,851,826,113  7,890,021,478  9,328,822,630  17,218,844,108
`;
    const at = {
      doc: "aao",
      page: 13,
      pageLabel: "printed page 11",
      table: "Consolidated Schedule of Sources and Uses",
      columns: 6,
      header: [/FY 2026-27[\s\S]*FY 2027-28/],
    };
    const total = gridFigure(ctx({ 13: page }), {
      ...at,
      row: /^Uses of Funds Total$/,
      index: 5,
      columnLabel: "FY 2027-28 Total",
    });
    expect(total.amount).toBe(17_218_844_108);
    expect(total.receipt.row).toBe("Uses of Funds Total");
    expect(() =>
      gridFigure(ctx({ 13: page }), {
        ...at,
        row: /^Transfers Into the General Fund$/,
        index: 1,
        columnLabel: "FY 2026-27 Self Supporting",
      }),
    ).toThrow(/prints 4 figures, expected 6/);
  });
});

describe("San Francisco stage alias", () => {
  it("reads the Mayor's proposed ordinance, as titled and as a snapshot column, as proposed", () => {
    for (const header of [
      "Mayor's Proposed Interim Budget and Appropriation Ordinance as of June 1, 2026, Fiscal Years Ending June 30, 2027 and June 30, 2028",
      "Mayor's Proposed Interim Budget and Appropriation Ordinance as of May 30, 2025: FY 2025-26",
      "Mayor's Proposed Budget and Appropriation Ordinance as of July 31, 2020: 2020-2021",
    ])
      expect(aliasStage(header)).toBe("proposed");
  });

  it("does not match the final ordinance, a committee edition, or a header with more after it", () => {
    for (const header of [
      "Budget and Appropriation Ordinance, Fiscal Years Ending June 30, 2027 and June 30, 2028 (File No. 260596, Ordinance No. 140-26)",
      "Budget and Appropriations Committee Budget and Appropriation Ordinance as of July 10, 2026",
      "Mayor's Proposed Interim Budget and Appropriation Ordinance as of June 1, 2026: FY 2026-27 Adopted",
      "Mayor's Proposed Interim Budget and Appropriation Ordinance",
    ])
      expect(aliasStage(header)).toBeNull();
  });
});
