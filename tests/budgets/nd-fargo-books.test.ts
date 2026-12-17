// Fargo's table reader (pipeline/budgets/nd-fargo/books.ts) and its documents
// (pipeline/budgets/nd-fargo/documents.ts). Page text copied from the 2022 Approved Budget's Summary
// of All Budgeted Funds (shortened; totals recomputed for the rows kept), with the U+2010 hyphens
// the book prints for dashes, and from the 2027 workshop binder's preliminary General Fund page
// (subtotals, a capital line printing two dashes, an unlabeled total row).
import { describe, expect, it } from "vitest";
import {
  bookTable,
  checkFundHeader,
  figureValue,
  firstFigure,
  fundTable,
  pageLabelOf,
  readRows,
  splitRow,
} from "../../pipeline/budgets/nd-fargo/books.ts";
import { APPROVED_BOOKS, DOCUMENTS, bookFor } from "../../pipeline/budgets/nd-fargo/documents.ts";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";

const H = "‐";

const SUMMARY = [
  "City of Fargo, North Dakota",
  "Summary of All Budgeted Funds                 Governmental Funds              Proprietary Funds        Fiduciary Funds",
  "FY 2022                 General          Special        Debt        Water        Non Major       Pension       Consolidated",
  "                         Fund            Revenue       Service      Utility       Utilities       Funds           Totals",
  "Revenues & Transfers In",
  `          Property Taxes        $  32,249,600 $   760,000 $  1,255,000 $   ${H}   $     ${H}   $    ${H}   $  34,264,600`,
  `          Pension Contributions          ${H}          ${H}           ${H}        ${H}         ${H}     6,312,000     6,312,000`,
  "Total Revenues & Transfers In    32,249,600     760,000    1,255,000     -      -     6,312,000    40,576,600",
  "Financial Uses:",
  `          General Government    21,406,853   2,000,000          ${H}        ${H}         ${H}          ${H}    23,406,853`,
  `          Debt Service ${H} Interest & Fees      ${H}    ${H}   24,206,463   2,822,750   3,009,316     ${H}    30,038,529`,
  `          Unallocated            (1,997,445)        ${H}         ${H}        ${H}         ${H}          ${H}    (1,997,445)`,
  "Total Financial Uses            19,409,408   2,000,000   24,206,463   2,822,750   3,009,316     -     51,447,937",
  "Surplus (Deficit)                       -    (1,240,000)",
  "",
  "                                                                       9",
].join("\n");

const BINDER = [
  "Preliminary City of Fargo General Fund 101",
  "updated 7-14-2026",
  "                                                 2027          2026          change",
  "101 Revenue:",
  "  Property Tax                                    48,357,505    46,005,858      2,351,647",
  "  Tranfers In - All Other                         19,865,504    16,851,987      3,013,517",
  "     TOTALS                                       68,223,009    62,857,845      5,365,164",
  "                                                       4.79%",
  "101 Expense:",
  " Personnel",
  "   Salary - 3% COLA #                             79,256,959    75,860,341      3,396,618",
  "      PERSONNEL EXPENSE                           79,256,959    75,860,341      3,396,618",
  " Operating",
  "   Energy                                          2,322,018     2,228,618        93,400",
  "       OPERATING EXPENSE                           2,322,018     2,228,618        93,400",
  "    CAPITAL EXPENSE                                      -                            -",
  "                                                  81,578,977    78,088,959    3,490,018",
  "                                                       3.49%",
  "                                            10",
].join("\n");

const ACFR = [
  "Statement of Revenues, Expenditures, and Changes in Fund Balance - Budget and Actual",
  "                                     Original Budget    Final Budget     Actual Amounts   Variance",
  "   Total revenues                     84,244,036       86,007,269      86,418,774       411,505",
  "   Transfers out                      (3,451,534)      (3,075,534)     (3,368,490)     (292,956)",
].join("\n");

function ctxOf(pages: Record<number, string>): PlaceContext {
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

const FUNDS = [
  { top: "General", bottom: "Fund" },
  { top: "Special", bottom: "Revenue" },
  { top: "Debt", bottom: "Service" },
  { top: "Water", bottom: "Utility" },
  { top: "Non Major", bottom: "Utilities" },
  { top: "Pension", bottom: "Funds" },
];

const USES = { start: /^\s*Financial Uses:\s*$/, end: /^Total Financial Uses$/, columns: 7 };

describe("Fargo summary pages", () => {
  it("reads U+2010 hyphens as dashes and keeps a hyphen inside a label", () => {
    const row = splitRow(`Debt Service ${H} Interest & Fees  ${H}  24,206,463  (1,997,445)`);
    expect(row.label).toBe(`Debt Service ${H} Interest & Fees`);
    expect(row.figures).toEqual(["-", "24,206,463", "(1,997,445)"]);
    expect(figureValue("-")).toBeNull();
    expect(figureValue("(1,997,445)")).toBe(-1997445);
    expect(figureValue("4.79%")).toBe(4.79);
  });

  it("reads a column of the summary with its total, leaving dashes out", () => {
    const t = bookTable(ctxOf({ 13: SUMMARY }), "fy2022-approved", {
      id: "spending-general-fund-by-function",
      title: "Summary of All Budgeted Funds: Financial Uses",
      measure: "spending",
      scope: "general_fund",
      dimension: "category",
      basisKey: "general-fund",
      page: 13,
      read: USES,
      column: 0,
      columnLabel: "2022 Approved Budget, Summary of All Budgeted Funds: General Fund",
    });
    expect(t.lines.map((l) => [l.original, l.amount])).toEqual([
      ["General Government", 21406853],
      ["Unallocated", -1997445],
    ]);
    expect(t.total.amount).toBe(19409408);
    expect(t.total.receipt.row).toBe("Total Financial Uses");
    expect(t.lines[0]?.receipt.pageLabel).toBe("printed page 9");
  });

  it("reads spending by fund group from the total row, and requires the header's fund order", () => {
    const t = fundTable(ctxOf({ 13: SUMMARY }), "fy2022-approved", {
      id: "spending-all-funds-by-fund",
      title: "Summary of All Budgeted Funds: Total Financial Uses by fund group",
      measure: "spending",
      scope: "all_funds",
      basisKey: "all-budgeted-funds",
      page: 13,
      read: USES,
      funds: FUNDS,
      columnOf: (f) => `2022 Approved Budget, Summary of All Budgeted Funds: ${f}`,
    });
    expect(t.lines.map((l) => [l.name, l.amount])).toEqual([
      ["General Fund", 19409408],
      ["Special Revenue", 2000000],
      ["Debt Service", 24206463],
      ["Water Utility", 2822750],
      ["Non Major Utilities", 3009316],
    ]);
    expect(t.lines[2]?.receipt.row).toBe("Total Financial Uses");
    expect(t.lines[2]?.receipt.column).toBe(
      "2022 Approved Budget, Summary of All Budgeted Funds: Debt Service",
    );
    expect(t.total.amount).toBe(51447937);
    const swapped = [FUNDS[0], FUNDS[2], FUNDS[1], ...FUNDS.slice(3)].filter(
      (f) => f !== undefined,
    );
    expect(() => checkFundHeader(SUMMARY, swapped)).toThrow(/expected/);
  });

  it("stops on a row with the wrong number of figures", () => {
    const broken = SUMMARY.replace("21,406,853   2,000,000", "21,406,853");
    expect(() => readRows(broken, USES)).toThrow(/has 6 figures, expected 7/);
  });
});

describe("Fargo 2027 preliminary General Fund", () => {
  it("skips the heading, subtotals and the dashed capital line, and names the unlabeled total", () => {
    const expense = readRows(BINDER, {
      start: /^\s*101 Expense:\s*$/,
      end: /^Total \(printed without a label\)$/,
      columns: 3,
      skip: /^(Personnel|Operating|PERSONNEL EXPENSE|OPERATING EXPENSE|CAPITAL EXPENSE)$/,
      unlabeledTotal: "Total (printed without a label)",
    });
    expect(expense.rows.map((r) => r.label)).toEqual(["Salary - 3% COLA #", "Energy"]);
    expect(expense.total.figures[0]).toBe("81,578,977");
    const revenue = readRows(BINDER, {
      start: /^\s*2027\s+2026\s+change\s*$/,
      end: /^TOTALS$/,
      columns: 3,
      skip: /^101 Revenue:$/,
    });
    expect(revenue.rows.map((r) => r.label)).toEqual(["Property Tax", "Tranfers In - All Other"]);
    expect(pageLabelOf(BINDER, 10)).toBe("printed page 10");
  });
});

describe("Fargo ACFR check and documents", () => {
  it("reads the Original Budget column", () => {
    expect(firstFigure(ACFR, /^Total revenues$/)).toBe(84244036);
    expect(firstFigure(ACFR, /^Transfers out$/)).toBe(-3451534);
    expect(() => firstFigure(ACFR, /^Transfers in$/)).toThrow(/0 lines/);
  });

  it("lists each document once, on the City's hosts, with an approved book per year", () => {
    const ids = DOCUMENTS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const d of DOCUMENTS) expect(d.url).toMatch(/^https:\/\/(download\.)?fargond\.gov\//);
    expect(APPROVED_BOOKS.map((b) => b.fiscalYear)).toEqual([2022, 2021, 2020, 2019]);
    for (const b of APPROVED_BOOKS) {
      expect(b.stage).toBe("adopted");
      expect(b.title).toContain(`${b.fiscalYear} Approved Budget`);
    }
    expect(bookFor(2021).id).toBe("fy2021-approved");
    expect(() => bookFor(2018)).toThrow();
  });
});
