// Little Rock's book reader (pipeline/budgets/ar-little-rock/books.ts): "N/A" percent cells, numbered
// slide rows, labels wrapped after a hyphen, labels ending in a number, tables continued on a page
// with a different header, subtotals read by row, and refusals.
import { describe, expect, it } from "vitest";
import {
  bookRow,
  bookTable,
  preparePageText,
  restoreLabel,
  type BookTableSpec,
} from "../../pipeline/budgets/ar-little-rock/books.ts";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";

function context(pages: Record<number, string>): PlaceContext {
  return {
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
  };
}

const base = {
  doc: "book",
  page: 1,
  pageLabel: "printed page 1",
  measure: "spending",
  scope: "general_fund",
  dimension: "department",
  basisKey: "general-fund",
  precision: 1,
  title: "Summary",
} as const;

describe("preparePageText", () => {
  it("reads a lone N/A at the end of a line as a dash", () => {
    expect(preparePageText("911 Emergency Communications   -   4,758,621   4,758,621   N/A")).toBe(
      "911 Emergency Communications   -   4,758,621   4,758,621   -",
    );
  });

  it("keeps N/A that is not the last word", () => {
    expect(preparePageText("Note N/A here")).toBe("Note N/A here");
  });

  it("drops slide row numbers only when asked", () => {
    const line = " 21 911 OPERATIONS   5,097,692   5,233,507";
    expect(preparePageText(line, true)).toBe(" 911 OPERATIONS   5,097,692   5,233,507");
    expect(preparePageText(line)).toBe(line);
  });

  it("joins a label wrapped after its hyphen to the next label line", () => {
    const text = "ALL OTHER -\nINTERGOVERNMENTAL\n   $12,282,469   $12,699,818";
    expect(preparePageText(text).split("\n")).toEqual([
      "ALL OTHER - INTERGOVERNMENTAL",
      "",
      "   $12,282,469   $12,699,818",
    ]);
  });

  it("does not join a row of dashes or a line followed by figures", () => {
    expect(preparePageText("Carryover   -\n   1,000")).toBe("Carryover   -\n   1,000");
  });

  it("keeps the number of a label that ends in one out of the figures, and restores it", () => {
    const prepared = preparePageText("Salary Reimbursement 911   1,750,000   1,752,800");
    expect(prepared).not.toContain(" 911 ");
    expect(restoreLabel(prepared)).toBe("Salary Reimbursement 911   1,750,000   1,752,800");
  });
});

describe("bookTable", () => {
  const page = [
    "GENERAL FUND                ACTUAL      ADOPTED      DIFF       CHANGE",
    "Police                  76,477,395   85,054,047   7,986,871    10.36%",
    "911 Emergency Communications ***   -   4,948,663   910,567   N/A",
    "Vacancy Savings                  -   (7,000,000)   (7,000,000)   N/A",
    "Sub-total General Operating   76,477,395   83,002,710   1,897,438   2.0%",
    "TRANSFERS OUT/OTHER EXPENSES",
    "Contingency/Reserve      1,000,000    1,200,000     200,000    20.00%",
    "TOTAL GENERAL FUND      77,477,395   84,202,710   2,097,438    2.5%",
    "OTHER FUNDS",
    "Waste Disposal          22,409,664   25,485,100   3,075,436   13.72%",
    "Sub-total Other Operating Funds   22,409,664   25,485,100   3,075,436   13.72%",
    "TOTAL ALL FUNDS         99,887,059  109,687,810   9,800,751    9.81%",
  ].join("\n");
  const spec: BookTableSpec = {
    ...base,
    id: "gf",
    pages: [{ page: 1, pageLabel: "printed page 1", start: /^GENERAL FUND\s+ACTUAL/ }],
    end: /^TOTAL GENERAL FUND$/,
    columns: 4,
    column: 1,
    columnLabel: "2023 ADOPTED",
    skip: /^\s*(Sub-total|TRANSFERS OUT\/OTHER EXPENSES)/,
  };

  it("reads the lines and the total, with negative lines and N/A cells", () => {
    const t = bookTable(context({ 1: page }), spec);
    expect(t.lines.map((l) => [l.original, l.amount])).toEqual([
      ["Police", 85054047],
      ["911 Emergency Communications ***", 4948663],
      ["Vacancy Savings", -7000000],
      ["Contingency/Reserve", 1200000],
    ]);
    expect(t.total.amount).toBe(84202710);
    expect(t.total.receipt).toMatchObject({ row: "TOTAL GENERAL FUND", column: "2023 ADOPTED" });
  });

  it("reads a subtotal row with bookRow", () => {
    const all: BookTableSpec = { ...spec, id: "all", end: /^TOTAL ALL FUNDS$/ };
    const v = bookRow(
      context({ 1: page }),
      all,
      /^Sub-total Other Operating Funds$/,
      /^\s*(TRANSFERS OUT\/OTHER EXPENSES|OTHER FUNDS\s*$)/,
    );
    expect(v.amount).toBe(25485100);
    expect(v.receipt.row).toBe("Sub-total Other Operating Funds");
  });

  it("refuses a row with the wrong number of figures", () => {
    const bad = page.replace("Police                  76,477,395", "Police");
    expect(() => bookTable(context({ 1: bad }), spec)).toThrow(/has 3 figures, expected 4/);
  });

  it("reads a table continued on a page with its own header, each line citing its page", () => {
    const first = [
      "Expenditures",
      "PERSONNEL SERVICES      $188,549,416   $195,244,422   $199,265,842",
      "SUPPLIES AND MATERIALS    $8,102,558     $7,087,056     $7,032,686",
      "     2026 Operating Budget | City of Little Rock          Page 66",
    ].join("\n");
    const second = [
      "                                    FY 2025",
      "Category       FY 2024 Actual                FY 2026 Adopt",
      "                                   Amended",
      "TRANSFERS        $22,950,470    $13,122,379    $12,908,220",
      "Total Expenditures  $219,602,444  $215,454,857  $219,206,748",
    ].join("\n");
    const t = bookTable(context({ 67: first, 68: second }), {
      ...base,
      id: "cat",
      pages: [
        { page: 67, pageLabel: "printed page 66", start: /^\s*Expenditures\s*$/ },
        {
          page: 68,
          pageLabel: "printed page 67",
          start: /^Category\s+FY 2024 Actual\s+FY 2026 Adopt\s*$/,
        },
      ],
      end: /^Total Expenditures$/,
      columns: 3,
      column: 2,
      columnLabel: "FY 2026 Adopt",
      skip: /Operating Budget \| City of Little Rock|^\s+Amended\s*$/,
    });
    expect(t.lines.map((l) => [l.original, l.amount, l.receipt.page])).toEqual([
      ["PERSONNEL SERVICES", 199265842, 67],
      ["SUPPLIES AND MATERIALS", 7032686, 67],
      ["TRANSFERS", 12908220, 68],
    ]);
    expect(t.total.amount).toBe(219206748);
    expect(t.total.receipt.page).toBe(68);
  });

  it("reads numbered slide rows with wrapped labels", () => {
    const slide = [
      "   Expenditures      Actual   Adopted   YTD   Budget   to 2026 Proposed   Change",
      "   EXECUTIVE ADMINISTRATION - GENERAL",
      " 1 AND EMPLOYEE BENEFITS   52,786,492   31,518,106   34,817,595   32,979,207   1,461,101   4.64%",
      " 2 FIRE                    57,750,574   64,568,686   52,946,864   68,671,344   4,102,658   6.35%",
      " 3 Total Expenditures     110,537,066   96,086,792   87,764,459  101,650,551   5,563,759   5.79%",
      " (1) The increase is due to increased jail costs.",
    ].join("\n");
    const t = bookTable(context({ 53: slide }), {
      ...base,
      id: "deck",
      pages: [{ page: 53, pageLabel: "slide 53", start: /^\s*Expenditures\s+Actual/ }],
      end: /^Total Expenditures$/,
      columns: 6,
      column: 3,
      columnLabel: "2026 Proposed Budget",
      rowNumbers: true,
    });
    expect(t.lines.map((l) => [l.original, l.amount])).toEqual([
      ["EXECUTIVE ADMINISTRATION - GENERAL AND EMPLOYEE BENEFITS", 32979207],
      ["FIRE", 68671344],
    ]);
    expect(t.total.amount).toBe(101650551);
  });
});

describe("draft decks", () => {
  it("joins a label wrapped below its row to that row", () => {
    const text = [
      "  1 Executive Administration - General   $42,053,625   $32,669,467",
      "    and Employee Benefits",
      "  2 Board of Directors                       332,297       348,179",
      " Executive Administration – General and Employee Benefits includes the Outside Agency contributions",
    ].join("\n");
    expect(preparePageText(text, true, true).split("\n")).toEqual([
      "  Executive Administration - General and Employee Benefits   $42,053,625   $32,669,467",
      "",
      "  Board of Directors                       332,297       348,179",
      " Executive Administration – General and Employee Benefits includes the Outside Agency contributions",
    ]);
  });
});

describe("Little Rock's Draft alias (approved 2026-12-12)", () => {
  it("names the proposed stage for the draft decks' budget-year columns", () => {
    for (const column of [
      "2023 Draft Operating Budget Workshop: 2023 DRAFT BUDGET",
      "2023 Draft Operating Budget Workshop: 2023 Budget",
      "2024 Draft Operating Budget: 2024 DRAFT BUDGET",
      "2024 Draft Operating Budget: 2024 DRAFT",
      "2024 Draft Operating Budget: 2024 Budget",
    ])
      expect(aliasStage(column)).toBe("proposed");
  });

  it("matches no adopted-book column, no other year and no bare header", () => {
    for (const column of [
      "2022 ADOPTED",
      "2023 ADOPTED",
      "2023 Adopted Budget",
      "2024 ADOPTED",
      "FY2024 Adopted",
      "2024 Adopted Budget",
      "FY 2026 Adopted",
      "FY 2026 Adopt",
      "2025 Adopted",
      "2026 Proposed Budget",
      "2024 Budget",
      "2024 DRAFT BUDGET",
      "2024 Draft Operating Budget: 2023 Budget",
      "2024 Draft Operating Budget: 2023 Amended",
      "2024 Draft Operating Budget: Expenditures",
      "2023 Draft Operating Budget Workshop: 2022 ORIG BUDGET",
    ])
      expect(aliasStage(column)).toBeNull();
  });
});
