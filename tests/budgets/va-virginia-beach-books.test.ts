// Virginia Beach's book readers (pipeline/budgets/va-virginia-beach/books.ts) and its documents
// (pipeline/budgets/va-virginia-beach/documents.ts). Page text copied from the Operating Budget books
// and shortened (totals recomputed for the rows kept): the Expenditures and Revenues summary in its
// FY 2021-22 layout ("$" apart from the figures, centred dashes, blank cells) and its FY 2026-27
// "Fund Summary" layout (a fund continued on the next page under its repeated heading), and the
// Summary of Positions by Department.
import { describe, expect, it } from "vitest";
import {
  amountOf,
  readFundSummary,
  readPage,
  readPositions,
} from "../../pipeline/budgets/va-virginia-beach/books.ts";
import { BOOKS, bookFor } from "../../pipeline/budgets/va-virginia-beach/documents.ts";

const OLD_HEAD = [
  "                                                     City of Virginia Beach, Virginia",
  "                                                      Expenditures and Revenues",
  "",
  "                                                                               FY20             FY21              FY22",
  "                                                                              Actual           Adopted           Adopted",
];

// FY 2021-22 adopted, shortened: a General Fund with a centred dash and a "$ -" budget-year cell,
// a fund whose row leaves the budget-year cell blank, and the all-funds block.
const OLD = [
  ...OLD_HEAD,
  "FD100 General Fund",
  "Appropriation Units:",
  "Agriculture                                                              $       888,160   $       951,469   $       947,321",
  "Debt Service                                                             $    52,682,986   $    58,848,123   $    59,311,299",
  "Fines Reserve                                                            $         2,444   $         2,920   $           -",
  "General Fund Appropriation Totals                                        $    53,573,590   $    59,802,512   $    60,258,620",
  "",
  "Revenue Sources:",
  "Revenue From Local Sources",
  "Real Estate Taxes                                                        $    50,099,308   $    55,989,105   $    57,234,603",
  "Specific Fund Reserves                                                   -                 $     3,813,407   $     3,024,017",
  "General Fund Revenue Totals                                              $    50,099,308   $    59,802,512   $    60,258,620",
  "",
  "FD213 Cafeterias SRF",
  "Appropriation Units:",
  "Technology                                                               $       431,420   $      207,429",
  "Food Service                                                             $    35,000,000   $    36,000,000   $    36,237,372",
  "Cafeterias SRF Appropriation Totals                                      $    35,431,420   $    36,207,429   $    36,237,372",
  "Revenue Sources:",
  "Charges for Services                                                     $    36,000,000   $    36,207,429   $    36,237,372",
  "Cafeterias SRF Totals                                                    $    36,000,000   $    36,207,429   $    36,237,372",
  "",
  "      Fiscal Year 2021-22                                                15                                                          Summaries",
].join("\n");

const OLD_ALL = [
  ...OLD_HEAD,
  " All Funds",
  " Appropriation Units:",
  " Total Budget Appropriations                                               $ 88,000,000 $ 96,009,941             $ 96,495,992",
  " Less Internal Service Funds                                               $  1,000,000 $  1,000,000             $  1,000,000",
  " Less Interfund Transfers                                                  $  2,000,000 $  2,000,000             $  2,000,000",
  " Net Budget Appropriations                                                 $ 85,000,000 $ 93,009,941             $ 93,495,992",
  "",
  " Revenue Sources:",
  " Total Budgeted Revenue                                                    $ 86,099,308 $ 96,009,941             $ 96,495,992",
  " Less Internal Service Funds                                               $  1,000,000 $  1,000,000             $  1,000,000",
  " Less Interfund Transfers                                                  $  2,000,000 $  2,000,000             $  2,000,000",
  " NET BUDGET REVENUES                                                       $ 83,099,308 $ 93,009,941             $ 93,495,992",
  "",
  " FY 2019-20 Actuals summarize final operating budget revenues and expenditures from the City and Schools accounting system. For a full",
  "      Fiscal Year 2021-22                                                16                                                          Summaries",
].join("\n");

const NEW_HEAD = [
  "                                             City of Virginia Beach, Virginia",
  "                                                     Fund Summary",
  "                                              Expenditures and Revenues",
  "",
  "                                                                                       FY 2025 - 2026    FY 2026 - 2027",
  "                                                                     FY 2024 - 2025       Adjusted            Total",
  "                                                                         Actuals           Budget           Adopted",
];

// FY 2026-27 adopted, shortened: the General Fund runs onto a second page under its repeated
// heading; then the grand total block.
const NEW_1 = [
  ...NEW_HEAD,
  "100 GENERAL FUND",
  "Appropriation Units:",
  "   Agriculture                                                             1,048,017         1,111,207         1,121,829",
  "   Computer Replacement Program                                              897,575                 0                 0",
  "     FISCAL YEAR 2026-27                                        13                          ADOPTED OPERATING BUDGET",
].join("\n");

const NEW_2 = [
  ...NEW_HEAD,
  "100 GENERAL FUND",
  "Appropriation Units:",
  "   Voter Registration & Elections                                          4,190,279         3,077,554         3,346,817",
  "                                          Fund 100 Appropriation Totals     5,238,296         4,188,761         4,468,646",
  "Revenue Sources:",
  "   Real Estate Tax                                                       697,888,327       734,375,613         4,468,646",
  "                                               Fund 100 Revenue Totals    697,888,327       734,375,613         4,468,646",
  "",
  "Grand Total Of All Funds",
  "Total Appropriations for all Funds                                       3,432,167,294        3,881,220,461         4,468,646",
  "Less Internal Service Funds                                                271,092,857          325,364,537           100,000",
  "Less Interfund Transfers                                                  645,372,953          763,105,815           200,000",
  "Net Appropriations Totals                                                2,515,701,484        2,792,750,109         4,168,646",
  "",
  "Revenue Sources Totals                                                   3,584,790,875        3,881,220,461         4,468,646",
  "Less Internal Service Funds                                                268,719,568          325,364,537           100,000",
  "Less Interfund Transfers                                                  645,372,953          763,105,815           200,000",
  "Net Revenue Totals                                                       2,670,698,354        2,792,750,109         4,168,646",
  "     FISCAL YEAR 2026-27                                        14                          ADOPTED OPERATING BUDGET",
].join("\n");

const POSITIONS = [
  "SUMMARY OF POSITIONS BY DEPARTMENT",
  "                                                                                                                 Change in     Change in",
  "                                                                                                                 FTEs From    FTEs From",
  "                                               Adopted      Adopted       Adopted      Amended      Adopted     Amended FY    Adopted FY",
  "                                                Budget       Budget        Budget       Budget       Budget      2025-26 to   2023-24 to",
  "Department                                    FY 2023-24   FY 2024-25    FY 2025-26   FY 2025-26   FY 2026-27   FY 2026-27    FY 2026-27",
  "",
  "Agriculture                                         9.00         9.00          9.00         9.00         9.00          0.00          0.00",
  "Resort Management Office                           10.00         0.00          0.00         0.00         0.00          0.00        -10.00",
  "Public Works                                      988.88     1,012.88      1,038.88     1,038.88     1,048.88         10.00         60.00",
  "Total                                             997.88     1,021.88      1,047.88     1,047.88     1,057.88         10.00         60.00",
  "      FISCAL YEAR 2026-27                                          364                             ADOPTED OPERATING BUDGET",
].join("\n");

describe("Virginia Beach figures", () => {
  it("reads figures, dashes and parentheses", () => {
    expect(amountOf("1,121,829")).toBe(1121829);
    expect(amountOf("(1,376,520)")).toBe(-1376520);
    expect(amountOf("-10.00")).toBe(-10);
    expect(amountOf("‐")).toBeNull();
    expect(amountOf("-")).toBeNull();
  });

  it("places figures in columns by where they end, leaving blank cells blank", () => {
    const lines = readPage(OLD, 3, "test");
    const tech = lines.find((l) => l.row?.label === "Technology");
    expect(tech?.row?.cells).toEqual(["431,420", "207,429", null]);
    const reserves = lines.find((l) => l.row?.label === "Specific Fund Reserves");
    expect(reserves?.row?.cells).toEqual(["-", "3,813,407", "3,024,017"]);
    const fines = lines.find((l) => l.row?.label === "Fines Reserve");
    expect(fines?.row?.cells).toEqual(["2,444", "2,920", "-"]);
  });
});

describe("Virginia Beach Expenditures and Revenues summary", () => {
  it("reads the FY 2021-22 layout: funds, the budget-year column and the all-funds block", () => {
    const s = readFundSummary(
      [
        { page: 16, text: OLD },
        { page: 34, text: OLD_ALL },
      ],
      "fy2022",
    );
    expect(s.funds.map((f) => `${f.code} ${f.heading}`)).toEqual([
      "100 General Fund",
      "213 Cafeterias SRF",
    ]);
    const gf = s.funds[0];
    expect(gf?.appropriations.map((f) => [f.label, f.amount])).toEqual([
      ["Agriculture", 947321],
      ["Debt Service", 59311299],
    ]);
    expect(gf?.appropriationTotal?.amount).toBe(60258620);
    expect(gf?.revenues.map((f) => f.amount)).toEqual([57234603, 3024017]);
    // A blank budget-year cell is no figure.
    expect(s.funds[1]?.appropriations.map((f) => f.label)).toEqual(["Food Service"]);
    expect(s.totalAppropriations).toEqual({
      label: "Total Budget Appropriations",
      amount: 96495992,
      page: 34,
    });
    expect(s.netAppropriations.amount).toBe(93495992);
    expect(s.netRevenue.label).toBe("NET BUDGET REVENUES");
    expect(s.lessTransfers.map((f) => f.amount)).toEqual([2000000, 2000000]);
    expect(s.textLines).toEqual([]);
  });

  it("reads the Fund Summary layout, a fund continued under its repeated heading", () => {
    const s = readFundSummary(
      [
        { page: 14, text: NEW_1 },
        { page: 15, text: NEW_2 },
      ],
      "fy2027",
    );
    expect(s.funds).toHaveLength(1);
    const gf = s.funds[0];
    // A zero row is kept by the reader (the place file leaves zero lines out of its tables).
    expect(gf?.appropriations.map((f) => [f.label, f.amount, f.page])).toEqual([
      ["Agriculture", 1121829, 14],
      ["Computer Replacement Program", 0, 14],
      ["Voter Registration & Elections", 3346817, 15],
    ]);
    expect(gf?.appropriationTotal).toEqual({
      label: "Fund 100 Appropriation Totals",
      amount: 4468646,
      page: 15,
    });
    expect(gf?.revenueTotal?.label).toBe("Fund 100 Revenue Totals");
    expect(s.totalAppropriations.label).toBe("Total Appropriations for all Funds");
    expect(s.netAppropriations.amount).toBe(4168646);
    expect(s.totalRevenue.label).toBe("Revenue Sources Totals");
  });

  it("stops on a figure set in no column", () => {
    const bad = OLD.replace(
      "Agriculture                                                              $       888,160",
      "Agriculture                                    $       888,160                          ",
    );
    expect(() => readFundSummary([{ page: 16, text: bad }], "bad")).toThrow(/in no column/);
  });
});

describe("Virginia Beach positions", () => {
  it("reads the budget-year column to the Total row, leaving zero rows out", () => {
    const t = readPositions(365, POSITIONS, 4, "positions");
    expect(t.rows.map((r) => [r.label, r.amount])).toEqual([
      ["Agriculture", 9],
      ["Public Works", 1048.88],
    ]);
    expect(t.total).toEqual({ label: "Total", amount: 1057.88, page: 365 });
  });
});

describe("Virginia Beach documents", () => {
  it("lists the six adopted books and the FY 2026-27 proposal, each titled with its edition", () => {
    expect(BOOKS.filter((b) => b.stage === "adopted").map((b) => b.fiscalYear)).toEqual([
      2027, 2026, 2025, 2024, 2023, 2022,
    ]);
    expect(bookFor(2027, "proposed").title).toMatch(/Proposed Operating Budget/);
    for (const b of BOOKS) {
      expect(b.title).toMatch(b.stage === "proposed" ? /Proposed/ : /Adopted/);
      expect(b.url).toMatch(
        /^https:\/\/s3\.us-east-1\.amazonaws\.com\/virginia-beach-departments-docs\/budget\/Budget\//,
      );
    }
    expect(() => bookFor(2026, "proposed")).toThrow();
  });
});
