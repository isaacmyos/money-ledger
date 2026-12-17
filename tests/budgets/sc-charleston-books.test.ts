// Charleston, South Carolina's reader (pipeline/budgets/sc-charleston/books.ts): comparative
// summaries grouped under fund headings with a wrapped label, the one-column summary page of the
// General Fund and Enterprise Funds budget, the header years, refusals, and the draft alias
// (pipeline/budgets/sc-charleston/aliases.ts).
import { describe, expect, it } from "vitest";
import {
  bookRows,
  headerYears,
  requireSum,
  rowOn,
  rowsTable,
} from "../../pipeline/budgets/sc-charleston/books.ts";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";

const HEADER = /ACTUAL\s+(20\d\d\s+)?BUDGET\s+(20\d\d\s+)?ESTIMATE\s+(20\d\d\s+)?BUDGET\s*$/i;
const SECTIONS = /^(GENERAL FUND|ENTERPRISE FUNDS?|SPECIAL REVENUE FUNDS?)$/i;

const SUMMARY_2026 = `Comparative Expenditure Summary                                   2026
                     COMPARATIVE EXPENDITURE SUMMARY 2024-2026
       EXPENDITURES BY CATEGORY             2024 ACTUAL        2025 BUDGET     2025 ESTIMATE   2026 BUDGET
General Fund
Personnel                                    124,577,822       134,576,201     134,435,947     148,202,067
Capital                                       11,779,496         2,659,707       2,530,880       1,365,717
Transfers Out                                  3,865,337         2,120,329       1,919,378               —
General Fund Total                           139,222,655       139,356,237     138,886,205     149,567,784
Enterprise Funds
Angel Oak Fund                                   460,712           621,683         568,110         655,655
Enterprise Funds Total                           460,712           621,683         568,110         655,655
Special Revenue Funds
Municipal Accom Fee - Capital                  1,469,244         9,861,414       9,480,498       8,330,963
 Improvements
Special Revenue Funds Total                    1,469,244         9,861,414       9,480,498       8,330,963
                    Total                    141,152,611       149,839,334     148,934,813     158,554,402
City of Charleston | South Carolina
                                                                                             140`;

const SUMMARY_2023 = `COMPARATIVE REVENUE SUMMARY                                               2023
                               COMPARATIVE REVENUE SUMMARY 2021 - 2023
                                                 2021          2022           2022         2023
   REVENUE SOURCE                               ACTUAL        BUDGET        ESTIMATE      BUDGET
   GENERAL FUND
   PROPERTY TAXES                                91,641,421   101,177,000   102,430,264   107,045,000
   BOND PROCEEDS                                        -             -             -             -
   GENERAL FUND TOTAL                            91,641,421   101,177,000   102,430,264   107,045,000
   TOTAL                                         91,641,421   101,177,000   102,430,264   107,045,000`;

const DRAFT_2027 = `                                                                City of Charleston
        FY 2027 Proposed                 Annual General Fund and Enterprise Fund Budgets

                                                                   General Fund
                                    Revenue

                                      Property Taxes                                            137,705,000
                                      Reserves                                                    6,683,808
                                                            Total Revenue & Financial Sources   144,388,808
                                    Expenditure

                                      General Government                                         63,360,934
                                      Other Financing Sources (Uses)                              1,917,147
                                      Enterprise                                                          -
                                               Total Expenditure & Financial Sources             65,278,081
                                        General Fund Revenue Over/(Under) Expenses

                                                                  Enterprise Funds
                                    Revenue

                                      Angel Oak Fund                                               701,263
                                                                                Total Revenue       701,263
                                    Expenditure

                                      Angel Oak Fund                                               701,263
                                                                        Total Expenditure           701,263`;

describe("comparative summaries", () => {
  it("reads rows under fund headings and joins a wrapped label to the row above", () => {
    const rows = bookRows(SUMMARY_2026, {
      start: HEADER,
      end: /^(CITYWIDE )?TOTAL$/i,
      columns: 4,
      sections: SECTIONS,
    });
    expect(rows.map((r) => r.label)).toEqual([
      "Personnel",
      "Capital",
      "Transfers Out",
      "General Fund Total",
      "Angel Oak Fund",
      "Enterprise Funds Total",
      "Municipal Accom Fee - Capital Improvements",
      "Special Revenue Funds Total",
      "Total",
    ]);
    expect(rows[6]?.section).toBe("Special Revenue Funds");
    expect(rows[2]?.figures[3]).toBe("—");
    expect(headerYears(SUMMARY_2026, HEADER)).toEqual([2024, 2025, 2025, 2026]);
  });

  it("finds the year line above a two-line header, reads dashes and checks subtotals", () => {
    expect(headerYears(SUMMARY_2023, HEADER)).toEqual([2021, 2022, 2022, 2023]);
    const rows = bookRows(SUMMARY_2023, {
      start: HEADER,
      end: /^(CITYWIDE )?TOTAL$/i,
      columns: 4,
      sections: SECTIONS,
    });
    const total = rows.find((r) => r.label === "GENERAL FUND TOTAL");
    if (!total) throw new Error("no total");
    expect(() => requireSum("gf", rows.slice(0, 2), total, 3)).not.toThrow();
    expect(() => requireSum("gf", [], total, 3)).toThrow(/rows add up to 0/);
    const table = rowsTable(
      {
        id: "gf",
        measure: "revenue",
        scope: "general_fund",
        dimension: "source",
        basisKey: "general-fund",
        precision: 1,
        doc: "book",
        page: 108,
        pageLabel: "printed page 108",
        title: "Budgeted revenue estimate (Comparative Revenue Summary: General Fund)",
      },
      rows.slice(0, 2),
      total,
      3,
      "2023 BUDGET",
    );
    // The dash row (bond proceeds) is left out.
    expect(table.lines.map((l) => [l.name, l.amount])).toEqual([["Property Taxes", 107045000]]);
    expect(table.total.amount).toBe(107045000);
    expect(table.total.receipt.column).toBe("2023 BUDGET");
  });

  it("refuses a row with the wrong number of figures and a stray line before the first row", () => {
    const short = SUMMARY_2023.replace("101,177,000   102,430,264", "101,177,000");
    expect(() =>
      bookRows(short, { start: HEADER, end: /^TOTAL$/, columns: 4, sections: SECTIONS }),
    ).toThrow(/has 3 figures, expected 4/);
    expect(() => bookRows(SUMMARY_2023, { start: HEADER, end: /^TOTAL$/, columns: 4 })).toThrow(
      /neither a heading nor a row's label/,
    );
    expect(() =>
      bookRows(SUMMARY_2023, {
        start: HEADER,
        end: /^NO SUCH ROW$/,
        columns: 4,
        sections: SECTIONS,
      }),
    ).toThrow(/closing row/);
  });

  it("finds one labeled row on a page", () => {
    expect(rowOn(SUMMARY_2023, /^GENERAL FUND TOTAL$/, 4).figures[3]).toBe("107,045,000");
    expect(() => rowOn(SUMMARY_2023, /TOTAL$/, 4)).toThrow(/2 rows/);
  });
});

describe("the General Fund and Enterprise Funds summary page", () => {
  it("reads each block between its heading and its total", () => {
    const gf = bookRows(DRAFT_2027, {
      after: /^\s*General Fund\s*$/,
      start: /^\s*Expenditures?\s*$/,
      end: /^Total (Expenditure & Financial Sources|Expenses)$/,
      columns: 1,
    });
    expect(gf.map((r) => [r.label, r.figures[0]])).toEqual([
      ["General Government", "63,360,934"],
      ["Other Financing Sources (Uses)", "1,917,147"],
      ["Enterprise", "-"],
      ["Total Expenditure & Financial Sources", "65,278,081"],
    ]);
    const ent = bookRows(DRAFT_2027, {
      after: /^\s*Enterprise Funds\s*$/,
      start: /^\s*Revenues?\s*$/,
      end: /^Total Revenues?$/,
      columns: 1,
    });
    expect(ent.map((r) => r.label)).toEqual(["Angel Oak Fund", "Total Revenue"]);
  });
});

describe("Charleston's draft alias", () => {
  it("names the 2020 to 2023 drafts' summary column proposed", () => {
    for (const year of [2020, 2022, 2023])
      expect(
        aliasStage(
          `City of Charleston ${year} Draft Budget: Annual General Fund and Enterprise Funds Budgets Summary for Fiscal Year Ending 12/31/${year}`,
        ),
      ).toBe("proposed");
  });

  it("does not match another year, the approved edition or the book's columns", () => {
    for (const column of [
      "City of Charleston 2023 Draft Budget: Annual General Fund and Enterprise Funds Budgets Summary for Fiscal Year Ending 12/31/2024",
      "City of Charleston 2024 Approved Budget: Annual General Fund and Enterprise Funds Budgets Summary for Fiscal Year Ending 12/31/2024",
      "2023 BUDGET",
      "FY 2027 Proposed",
    ])
      expect(aliasStage(column)).toBeNull();
  });
});
