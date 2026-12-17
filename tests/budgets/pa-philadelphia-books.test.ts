// Philadelphia's Budget in Brief readers (pipeline/budgets/pa-philadelphia/books.ts) and its stage
// alias (pipeline/budgets/pa-philadelphia/aliases.ts): the Summary of Operating Budget's numbered
// lines, supporting-schedule codes and "n/a" percents; the Obligation History's department totals,
// footnote markers and page numbers; and refusals.
import { describe, expect, it } from "vitest";
import {
  historyTable,
  readHistory,
  readSummaryPage,
  summaryTables,
} from "../../pipeline/budgets/pa-philadelphia/books.ts";
import { ALIASES } from "../../pipeline/budgets/pa-philadelphia/aliases.ts";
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

const SUMMARY = `
                    CITY OF PHILADELPHIA                       SUMMARY OF OPERATING BUDGET
                                                                FISCAL YEARS 2025, 2026, AND 2027
           FISCAL 2027 OPERATING BUDGET                                       (Amounts in Thousands)
FUND                                                                            NO.          TABLE

       General                                                                  010           IA
                                              SUPP.    FY 2025           FISCAL 2026                       FY 2027
LINE                                          SCHED.              ORIGINAL       CURRENT                         OVER / (UNDER) FY 2026
NO.                ITEM                        NO.     ACTUAL     BUDGET         ESTIMATE          BUDGET        AMOUNT        %
 (1)                (2)                        (3)      (4)        (5)              (6)              (7)           (8)        (9)

       OPERATIONS OF FISCAL YEAR
       REVENUES
 1     Taxes                                   IA-1    4,412,575  4,555,182        4,584,645        4,787,354     202,709      4.4%
 2     Locally Generated Non-Tax               IA-2      466,483    410,440          473,325          394,853     (78,472)   -16.6%
 3     Revenue from Other Governments          IA-3    1,150,477  1,225,774        1,200,958        1,277,809      76,851      6.4%
 4     Revenue from Other Funds of the City    IA-4      487,953    172,105           79,786           66,201     (13,585)   -17.0%
 5       Total - Revenue                               6,517,488  6,363,501        6,338,714        6,526,217     187,503      3.0%
 6     Other Sources                                                                                                         n/a
 7     Total Revenue and Other Sources                 6,517,488  6,363,501        6,338,714        6,526,217     187,503      3.0%

    OBLIGATIONS / APPROPRIATIONS
  8 Personal Services                                  2,223,350  2,346,195        2,412,989        2,462,264      49,275      2.0%
  9 Personal Services - Pensions                         783,897    734,423          734,423          727,474      (6,949)    -0.9%
 10 Personal Services - Pensions (Sales Tax)              95,634    102,010          101,585          110,255       8,670      8.5%
 11 Personal Services - Other Employee Benefits          746,155    909,155          886,858          983,439      96,581     10.9%
 12   Subtotal - Employee Compensation                 3,849,036  4,091,783        4,135,855        4,283,432     147,577      3.6%
 13 Purchase of Services                               1,451,834  1,608,223        1,578,071        1,647,923      69,852      4.4%
 14 Materials, Supplies and Equipment                    165,463    177,403          170,901          175,238       4,337      2.5%
 15 Contributions, Indemnities and Taxes                 474,999    476,983          476,983          432,794     (44,189)    -9.3%
 16 Debt Service                                         195,090    231,495          222,495          241,195      18,700      8.4%
 17 Payments to Other Funds                              181,457    155,095          210,095          147,920     (62,175)   -29.6%
 18 Advances & Misc. Pmts. Incl. Labor Reserve                 -    101,577           15,508           39,309      23,801    153.5%
 19 Advances & Misc. Pmts. - Federal Reserve                   -          -           91,000                -     (91,000)  -100.0%
 20 Total Obligations / Appropriation                  6,317,879  6,842,559        6,900,908        6,967,811      66,903      1.0%

 21 Operating Surplus (Deficit) for Fiscal Year          199,609   (479,058)        (562,194)        (441,594)    120,600     21.5%

                                                                  14
`;

const HISTORY_HEADER =
  /Actual\s+Increase\/\s+Adopted\s+Increase\/\s+Estimated\s+Increase\/\s+Proposed\s*$/;

const HISTORY = `
                                              General Fund
                                            Obligation History
                                         Fiscal Years 2025 - 2027

                                  Fiscal Year                Fiscal Year                 Fiscal Year          Fiscal Year
                                     2025                       2026                        2026                 2027
                                    Actual       Increase/     Adopted     Increase/     Estimated  Increase/   Proposed
         Department / Agency     Obligations    (Decrease)   Obligations  (Decrease)    Obligations (Decrease)   Budget

                Art Museum
     Contrib., Indemnities & Taxes   2,642,000    (300,000)    2,342,000           0     2,342,000  (200,000)  2,142,000
                Total                2,642,000    (300,000)    2,342,000           0     2,342,000  (200,000)  2,142,000

       City Representative (2)
         Personal Services                   0    1,794,682    1,794,682      68,544     1,863,226   205,266   2,068,492
         Purchase of Services                0    1,252,500    1,252,500           0     1,252,500   (50,000)  1,202,500
                Total                        0    3,047,182    3,047,182      68,544     3,115,726   155,266   3,270,992

       Office of Public Safety-
       Office of Prison Oversight (10)
         Personal Services                   0            0            0           0             0   500,000     500,000
                Total                        0            0            0           0             0   500,000     500,000

          Total, General Fund        2,642,000    2,747,182    5,389,182      68,544     5,457,726   455,266   5,913,000

(2) The budget for City Representative transferred
      from the Mayor's Office in FY26.

                                                   78
`;

describe("readSummaryPage", () => {
  it("reads numbered lines, dropping the supporting schedule code", () => {
    const page = readSummaryPage(SUMMARY, "general_fund", 2027);
    expect(page.years).toEqual([2025, 2026, 2027]);
    expect(page.rows.get(1)?.label).toBe("Taxes");
    expect(page.rows.get(1)?.figures).toEqual([4412575, 4555182, 4584645, 4787354, 202709]);
    expect(page.rows.get(19)?.figures).toEqual([null, null, 91000, null, -91000]);
    expect(page.rows.has(6)).toBe(false);
  });

  it("refuses the wrong fund, the wrong years and a missing line", () => {
    expect(() => readSummaryPage(SUMMARY, "all_funds", 2027)).toThrow(/not the all_funds/);
    expect(() => readSummaryPage(SUMMARY, "general_fund", 2026)).toThrow(/FISCAL YEARS/);
    expect(() =>
      readSummaryPage(SUMMARY.replace(/^ 16 Debt Service.*$/m, ""), "general_fund", 2027),
    ).toThrow(/line 16 not found/);
  });
});

describe("summaryTables", () => {
  const ctx = context({ 17: SUMMARY });
  const spec = {
    ctx,
    doc: "book",
    page: 17,
    scope: "general_fund",
    budgetYear: 2027,
    title: "Summary of Operating Budget, General Fund (Table IA)",
    basisKey: "general-fund",
  } as const;

  it("reads the budget year in dollars, skipping the subtotal and dashes", () => {
    const { revenue, spending } = summaryTables({ ...spec, column: 3, columnLabel: "FY 2027" });
    expect(revenue.title).toBe(
      "Budgeted revenue estimate (Summary of Operating Budget, General Fund (Table IA): Revenues)",
    );
    expect(revenue.total.amount).toBe(6526217000);
    expect(revenue.lines.map((l) => l.amount)).toEqual([
      4787354000, 394853000, 1277809000, 66201000,
    ]);
    expect(spending.total.amount).toBe(6967811000);
    expect(spending.lines).toHaveLength(10);
    expect(spending.lines.some((l) => l.original.includes("Subtotal"))).toBe(false);
    expect(spending.lines.reduce((s, l) => s + l.amount, 0)).toBe(6967811000);
    expect(spending.precision).toBe(1000);
    expect(spending.total.receipt.pageLabel).toBe("printed page 14");
  });

  it("reads the original budget column", () => {
    const { spending } = summaryTables({ ...spec, column: 1, columnLabel: "Original" });
    expect(spending.total.amount).toBe(6842559000);
    expect(
      spending.lines.find((l) => l.original === "Advances & Misc. Pmts. Incl. Labor Reserve")
        ?.amount,
    ).toBe(101577000);
  });
});

describe("readHistory and historyTable", () => {
  const ctx = context({ 81: HISTORY });
  const base = { ctx, doc: "book", pages: [81], columns: 7, header: HISTORY_HEADER };

  it("reads each department's total, joining wrapped names and dropping footnote markers", () => {
    const { departments, total } = readHistory(base);
    expect(departments.map((d) => d.name)).toEqual([
      "Art Museum",
      "City Representative",
      "Office of Public Safety- Office of Prison Oversight",
    ]);
    expect(total.figures[6]).toBe("5,913,000");
  });

  it("leaves out departments with no budget in the column", () => {
    const adopted = historyTable({ ...base, column: 2, columnLabel: "Adopted", basisKey: "gf" });
    expect(adopted.lines.map((l) => l.original)).toEqual(["Art Museum", "City Representative"]);
    expect(adopted.total.amount).toBe(5389182);
    expect(adopted.lines[0]?.receipt.pageLabel).toBe("printed page 78");
  });

  it("refuses classes that do not add to the department total", () => {
    const bad = HISTORY.replace(
      "1,252,500           0     1,252,500",
      "1,252,501           0     1,252,500",
    );
    expect(() => readHistory({ ...base, ctx: context({ 81: bad }) })).toThrow(/classes add to/);
  });

  it("refuses a page whose column header differs", () => {
    expect(() => readHistory({ ...base, header: /Actual\s+Adopted\s+Proposed$/ })).toThrow(
      /header not as expected/,
    );
  });
});

describe("Philadelphia stage alias", () => {
  it("is declared once, for the adopted stage", () => {
    expect(ALIASES).toHaveLength(1);
    expect(ALIASES[0]?.stage).toBe("adopted");
  });

  it("reads the original budget of the heading's middle year as adopted", () => {
    expect(
      aliasStage(
        "Summary of Operating Budget, Fiscal Years 2025, 2026, and 2027: Fiscal 2026 Original Budget",
      ),
    ).toBe("adopted");
    expect(
      aliasStage(
        "Summary of Operating Budget, Fiscal Years 2020, 2021 and 2022: Fiscal 2021 Original Budget",
      ),
    ).toBe("adopted");
  });

  it("does not match other columns, other years or a bare header", () => {
    for (const column of [
      "Summary of Operating Budget, Fiscal Years 2025, 2026, and 2027: Fiscal 2027 Original Budget",
      "Summary of Operating Budget, Fiscal Years 2025, 2026, and 2027: Fiscal 2026 Current Estimate",
      "Summary of Operating Budget, Fiscal Years 2025, 2026, and 2027: FY 2027 Budget",
      "Fiscal 2027 Operating Budget As Proposed to the Council - March 2026, Summary of Operating Budget: FY 2027 Budget",
      "Fiscal 2026 Original Budget",
      "FY 2026 Original Budget",
    ])
      expect(aliasStage(column)).toBeNull();
  });
});
