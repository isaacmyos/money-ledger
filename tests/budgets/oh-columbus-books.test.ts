// The City of Columbus's readers (pipeline/budgets/oh-columbus/books.ts) and its stage alias
// (pipeline/budgets/oh-columbus/aliases.ts). Page text copied from the books and shortened (totals
// recomputed for the rows kept).
import { describe, expect, it } from "vitest";
import { ALIASES } from "../../pipeline/budgets/oh-columbus/aliases.ts";
import {
  folioOf,
  groupedTable,
  lastColumnEdge,
  listTable,
  splitLine,
  tableRows,
} from "../../pipeline/budgets/oh-columbus/books.ts";
import { ADOPTED, BOOKS, bookFor } from "../../pipeline/budgets/oh-columbus/documents.ts";
import type { TableMeta } from "../../pipeline/budgets/lib/build.ts";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";

const ctxOf = (pages: Record<number, string>): PlaceContext => ({
  doc: () => {
    throw new Error("not used");
  },
  pageText: (_doc, page) => {
    const text = pages[page];
    if (text === undefined) throw new Error(`no page ${page}`);
    return text;
  },
  json: () => null,
  htmlText: () => "",
});

const meta = (over: Partial<TableMeta>): TableMeta => ({
  id: "t",
  measure: "spending",
  scope: "general_fund",
  dimension: "department",
  basisKey: "b",
  precision: 1,
  doc: "d",
  page: 1,
  pageLabel: "printed page 25",
  title: "GENERAL FUND EXPENDITURE AND BUDGET SUMMARY",
  ...over,
});

// 2027 proposal, General Fund Expenditure and Budget Summary (PDF page 25), shortened.
const GF = [
  "                                    GENERAL FUND EXPENDITURE AND BUDGET SUMMARY",
  "                                                2024                2025                2026                 2026               2027",
  "                                               Actual              Actual              Budget              Projected           Proposed",
  "",
  "City Council                               $       7,042,055   $       7,754,293   $       7,860,937   $       8,034,789   $       7,780,735",
  "",
  "City Auditor",
  "City Auditor                                       6,018,202           6,269,838           6,620,742           6,448,506           6,759,291",
  "Income Tax                                        12,286,182          12,660,168          13,774,474          13,475,125          13,532,298",
  "                                   Total          18,304,384          18,930,006          20,395,216          19,923,631          20,291,589",
  "",
  "Building and Zoning Services",
  "Building & Zoning                                  1,546,931           2,104,012           1,836,965           1,329,966                   -",
  "Code Enforcement                                   7,500,189           7,220,417           2,668,571           2,593,208                   -",
  "                                   Total           9,047,120           9,324,430           4,505,536           3,923,174                   -",
  "",
  "Human Resounrces",
  "Administration                                     3,319,974           3,803,603           2,574,037           2,143,661           2,353,176",
  "Occupational Safety & Health                               -                   -           1,712,000           1,611,992           2,012,000",
  "                                   Total           3,319,974           3,803,603           4,286,037           3,755,653           4,365,176",
  "   Total General Operating Fund            $ 1,197,868,773     $ 1,231,177,165     $ 1,261,910,366     $ 1,263,010,106     $    32,437,500",
  "",
  "                                                                                                                                               25",
].join("\n");

const gfSpec = {
  meta: meta({ aliases: { "Human Resounrces": "Human Resources" } }),
  pageLabels: { 1: "printed page 25" },
  pages: [1],
  start: /^\s*Actual\s+Actual\s+Budget(ed)?\s+Projected\s+Proposed\s*$/,
  end: /^Total General Operating Fund$/,
  column: { kind: "index" as const, columns: 5, index: 4 },
  columnLabel: "2027 Proposed",
  totalRow: /^Total$/,
};

describe("Columbus readers", () => {
  it("splits a row into its label and figures", () => {
    expect(splitLine("City Council   $   7,042,055   $   7,754,293").figures).toEqual([
      "7,042,055",
      "7,754,293",
    ]);
    expect(splitLine("Income taxes          $950,533,000.00").figures).toEqual(["950,533,000.00"]);
    expect(splitLine("Housing Stability     -     779,587").label).toBe("Housing Stability");
  });

  it("reads departments: one-row departments and grouped departments' total rows", () => {
    const t = groupedTable(ctxOf({ 1: GF }), gfSpec);
    expect(t.lines.map((l) => [l.name, l.amount])).toEqual([
      ["City Council", 7780735],
      ["City Auditor", 20291589],
      ["Human Resources", 4365176],
    ]);
    expect(t.lines[1]?.receipt.row).toBe("City Auditor: Total");
    expect(t.lines[2]?.original).toBe("Human Resounrces");
    expect(t.total.amount).toBe(32437500);
    expect(t.total.receipt.column).toBe("2027 Proposed");
  });

  it("stops on a group whose division rows do not add up to its total row", () => {
    const bad = GF.replace("13,532,298\n", "13,532,299\n");
    expect(() => groupedTable(ctxOf({ 1: bad }), gfSpec)).toThrow(/add up to/);
  });

  it("accepts a declared misprint only as found, and notes it", () => {
    const bad = GF.replace("13,532,298\n", "13,532,299\n");
    const notes: string[] = [];
    const misprints = {
      "City Auditor": {
        divisionSum: 20291590,
        totalRow: 20291589,
        use: "total" as const,
        stage: "proposed",
      },
    };
    const t = groupedTable(ctxOf({ 1: bad }), { ...gfSpec, misprints, notes });
    expect(t.lines[1]?.amount).toBe(20291589);
    expect(notes).toHaveLength(1);
    const derived = groupedTable(ctxOf({ 1: bad }), {
      ...gfSpec,
      misprints: { "City Auditor": { ...misprints["City Auditor"], use: "divisions" as const } },
      notes: [],
    });
    expect(derived.lines[1]?.amount).toBe(20291590);
    expect(derived.lines[1]?.receipt.derived?.method).toMatch(/^proposed figure/);
    expect(derived.lines[1]?.receipt.derived?.inputs).toHaveLength(2);
  });

  // 2025 Adopted Budget summary, all funds by object of expense (page 3), shortened: the proposed
  // and amended columns side by side, stray dashes at the right edge, and a sparse row.
  const pad = (label: string, figures: string[]) =>
    label.padEnd(40) + figures.map((f) => f.padStart(14)).join("");
  const sixteen = (total: string, amended: string) => [
    ...Array.from({ length: 14 }, () => "-"),
    total,
    amended,
  ];
  const AF = [
    "            PERSONNEL     PERSONNEL     MATERIALS     MATERIALS          ...        TOTAL       AMENDED TOTAL",
    pad("GENERAL FUND", sixteen("1,228,075,000", "1,226,353,408")),
    "",
    "SPECIAL REVENUE FUNDS",
    " Municipal Court Computer Fund",
    pad("  Judges", sixteen("395,848", "395,848")),
    pad("  Clerk", sixteen("1,162,161", "1,162,161")),
    pad("    Total Court Computer", sixteen("1,558,009", "1,558,009")),
    " ".repeat(40 + 14 * 15) + "-".padStart(14),
    pad(" Development Services Fund", []) + " ".repeat(14 * 15) + "-".padStart(14),
    pad("  Code Enforcement", sixteen("1,869,151", "2,669,151")),
    "Cannabis Host Community Special Revenue Fund".padEnd(40 + 14 * 15) + "-".padStart(14),
    "   Department of Development - Administration".padEnd(40 + 14 * 7) +
      "8,000,000".padStart(14) +
      " ".repeat(14 * 7) +
      "8,000,000".padStart(14),
    pad("Grand Total All Funds", sixteen("1,229,633,009", "1,238,580,568")),
  ].join("\n");

  it("reads an adopted summary's last column, skipping stray dashes and sparse columns", () => {
    const ctx = ctxOf({ 3: AF });
    const start = /^\s*PERSONNEL\s+PERSONNEL\s+MATERIALS\s+MATERIALS\b/;
    const end = /^Grand Total All Funds$/;
    const edge = lastColumnEdge(tableRows(ctx, "d", [3], start, end), 16);
    const t = groupedTable(ctx, {
      meta: meta({ scope: "all_funds", dimension: "fund", page: 3 }),
      pageLabels: { 3: "page 3" },
      pages: [3],
      start,
      end,
      column: { kind: "last", rightEdge: edge },
      columnLabel: "City of Columbus 2025 Adopted Budget: AMENDED TOTAL",
      totalRow: /^Total\b/,
      categoryHeading: /^[A-Z ]+ FUNDS$/,
    });
    expect(t.lines.map((l) => [l.original, l.amount])).toEqual([
      ["GENERAL FUND", 1226353408],
      ["Municipal Court Computer Fund", 1558009],
      ["Development Services Fund", 2669151],
      ["Cannabis Host Community Special Revenue Fund", 8000000],
    ]);
    expect(t.total.amount).toBe(1238580568);
  });

  it("reads the City Auditor's statement with no column header", () => {
    const page = [
      "         ESTIMATED GENERAL OPERATING FUND REVENUE:",
      "           Income taxes                                    981,425,000",
      "           Property taxes                                   93,065,000",
      "         TOTAL ESTIMATED RESOURCES FROM REVENUE         $1,074,490,000",
      "         TOTAL TRANSFERS IN                                          -",
    ].join("\n");
    const t = listTable(ctxOf({ 28: page }), {
      meta: meta({ measure: "revenue", dimension: "source", page: 28 }),
      pageLabel: "printed page 28",
      start: /^\s*ESTIMATED GENERAL OPERATING FUND REVENUE:\s*$/,
      end: /^TOTAL ESTIMATED RESOURCES FROM REVENUE$/,
    });
    expect(t.lines.map((l) => l.amount)).toEqual([981425000, 93065000]);
    expect(t.total.amount).toBe(1074490000);
    expect(t.lines[0]?.receipt.column).toBeNull();
    const headed = listTable(ctxOf({ 28: page }), {
      meta: meta({ measure: "revenue", dimension: "source", page: 28 }),
      pageLabel: "printed page 28",
      start: /^\s*ESTIMATED GENERAL OPERATING FUND REVENUE:\s*$/,
      end: /^TOTAL ESTIMATED RESOURCES FROM REVENUE$/,
      column: "Original Estimate",
    });
    expect(headed.total.receipt.column).toBe("Original Estimate");
  });

  it("finds a page's printed folio", () => {
    expect(folioOf("table\n\n   25\n\n")).toBe("25");
    expect(folioOf("table\nTotal  1,234\n")).toBeNull();
  });
});

describe("Columbus documents", () => {
  it("lists one proposal per year and the two adopted summaries", () => {
    expect(BOOKS.map((b) => b.fiscalYear)).toEqual([2027, 2026, 2025, 2023, 2022, 2021]);
    expect(ADOPTED.map((b) => b.fiscalYear)).toEqual([2025, 2024]);
    expect(bookFor(2027, "all-funds").id).toBe("fy2027-proposed");
    expect(() => bookFor(2024, "general-fund")).toThrow();
    for (const d of [...BOOKS, ...ADOPTED])
      expect(d.url.startsWith("https://www.columbus.gov/files/sharedassets/city/")).toBe(true);
  });
});

describe("Columbus stage aliases", () => {
  const alias = ALIASES[0];
  const matches = (h: string) => alias?.pattern.test(h) ?? false;

  it("reads the Adopted Budget summary's amended columns as adopted", () => {
    expect(alias?.stage).toBe("adopted");
    expect(matches("City of Columbus 2025 Adopted Budget: AMENDED TOTAL")).toBe(true);
    expect(matches("City of Columbus 2024 Adopted Budget: Amended Totals")).toBe(true);
    expect(matches("City of Columbus 2025 Adopted Budget: 2025 Amended")).toBe(true);
  });

  it("matches no proposed column, no other year's amended column and no bare header", () => {
    for (const h of [
      "City of Columbus 2025 Adopted Budget: TOTAL",
      "City of Columbus 2025 Adopted Budget: Totals",
      "City of Columbus 2025 Adopted Budget: 2025 Proposed",
      "City of Columbus 2025 Adopted Budget: 2024 Amended",
      "City of Columbus 2025 Adopted Budget: 2024 Budget",
      "AMENDED TOTAL",
      "2025 Amended",
      "2027 Proposed",
      "2026 Budget",
      "2026 Projected",
    ])
      expect(matches(h)).toBe(false);
  });

  const revenue = ALIASES[1];
  const revenueMatches = (h: string) => revenue?.pattern.test(h) ?? false;

  it("reads the proposal's budget-year revenue estimates as proposed", () => {
    expect(revenue?.stage).toBe("proposed");
    expect(
      revenueMatches(
        "City of Columbus Proposed 2027 Budget: REVENUE SUMMARY ALL FUNDS: 2027 Projected",
      ),
    ).toBe(true);
    expect(
      revenueMatches(
        "City of Columbus Proposed 2023 Budget: Statement of Estimated Available Resources: Original Estimate",
      ),
    ).toBe(true);
  });

  it("matches no spending column and no prior year's revenue column", () => {
    for (const h of [
      "City of Columbus Proposed 2027 Budget: REVENUE SUMMARY ALL FUNDS: 2026 Projected",
      "City of Columbus Proposed 2027 Budget: EXPENDITURE AND BUDGET SUMMARY ALL FUNDS: 2027 Projected",
      "City of Columbus Proposed 2027 Budget: EXPENDITURE AND BUDGET SUMMARY ALL FUNDS: 2026 Projected",
      "City of Columbus Proposed 2027 Budget: GENERAL FUND EXPENDITURE AND BUDGET SUMMARY: 2026 Projected",
      "City of Columbus Proposed 2027 Budget: GENERAL FUND EXPENDITURE AND BUDGET SUMMARY: 2026 Budget",
      "City of Columbus Proposed 2027 Budget: 2027 Proposed",
      "City of Columbus 2025 Adopted Budget: AMENDED TOTAL",
      "REVENUE SUMMARY ALL FUNDS: 2027 Projected",
      "2027 Projected",
      "Original Estimate",
    ])
      expect(revenueMatches(h)).toBe(false);
    expect(
      matches("City of Columbus Proposed 2027 Budget: REVENUE SUMMARY ALL FUNDS: 2027 Projected"),
    ).toBe(false);
  });

  it("is approved, both of them", () => {
    expect(ALIASES.map((a) => a.approved)).toEqual(["2026-12-14", "2026-12-14"]);
  });
});
