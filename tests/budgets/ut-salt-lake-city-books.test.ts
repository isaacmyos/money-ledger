// Salt Lake City's book readers (pipeline/budgets/ut-salt-lake-city/books.ts) and its edition rule and
// folio reader (pipeline/budgets/ut-salt-lake-city/4967000.ts). Page text copied from the books and
// shortened (totals recomputed for the rows kept): the Capital and Operating Budget table, the
// Budget-in-Brief's General Fund Expenditures and the Staffing Document Summary.
import { describe, expect, it } from "vitest";
import { editionStage, folio } from "../../pipeline/budgets/ut-salt-lake-city/4967000.ts";
import {
  readBriefTable,
  readCapitalOperating,
  readStaffingSummary,
} from "../../pipeline/budgets/ut-salt-lake-city/books.ts";
import { BOOKS, bookFor } from "../../pipeline/budgets/ut-salt-lake-city/documents.ts";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import { fakeContext } from "../support/budget-context.ts";

const HEADER = [
  "Salt Lake City Capital and Operating Budget",
  "                                 CAPITAL AND OPERATING BUDGET",
  "                                       ANNUAL FISCAL PERIOD 2026-27",
  "",
  "                                                                      ADOPTED            ADOPTED",
  "                                                     ACTUALS           BUDGET            BUDGET",
  "                                                    FY 2024-25        FY 2025-26        FY 2026-27",
];

// FY 2026-27 adopted, shortened: two funds' sources (one wrapped total, one total set off its
// columns), then two departments' uses (one wrapped total, one total with the increase).
const SOURCES = [
  ...HEADER,
  "                                              Revenue and Other Sources",
  " GENERAL FUND AND FUNDING OUR FUTURE",
  " (FC 100 & 780):",
  "     Property Taxes                                          120,422,934      125,195,772        143,233,694",
  "     CRA Related Property Tax (See Pass-Through fund          19,130,278                —                  —",
  "     below)",
  "     Sale and Use Taxes                                      177,979,491      184,026,000        188,765,400",
  "     TOTAL TAXES                                             317,532,703      309,221,772        331,999,094",
  "     Interfund Transfers In                                   31,969,538       24,780,190         35,142,555",
  "     TOTAL OTHER REVENUES                                     31,969,538       24,780,190         35,142,555",
  "     SUBTOTAL GENERAL FUND REVENUES                          349,502,241      334,001,962        367,141,649",
  "     Fund Balance/Cash Reserves Used                          29,714,302       26,864,250          17,805,477",
  "     TOTAL GENERAL FUND SOURCES                              379,216,543      360,866,212        384,947,126",
  "",
  " STORM WATER UTILITY (FC 420)",
  "     Charges for Services                               17,831,675        17,983,765         21,578,903",
  "     Debt Proceeds                                               —         6,034,000                  —",
  "     TOTAL STORM WATER UTILITY FUND                     17,831,675        24,017,765         21,578,903",
  "     REVENUES",
  "     Fund Balance/Cash Reserves Used                             —         1,137,833             529,406",
  "     TOTAL STORM WATER UTILITY FUND                     17,831,675        25,155,598         22,108,309",
  "     SOURCES",
  " GUCOA (FC 990)",
  "     Assessments                                 1,488,412                —                    987,852",
  "     TOTAL GUCOA FUND REVENUES                               1,488,412                     —              987,852",
  "     Fund Balance/Cash Reserves Used                                —              1,323,751                     —",
  "     TOTAL GUCOA FUND SOURCES                                1,488,412             1,323,751              987,852",
  "",
  "48     Capital and Operating Budget                                                   FISCAL YEAR 2026-27",
].join("\n");

const USES = [
  ...HEADER,
  "     TOTAL REVENUE BUDGET                             368,822,329      358,019,727        389,708,404",
  "                                          Expenses and Other Uses",
  " DEPT OF COMMUNITY AND NEIGHBORHOODS",
  "     General Fund                                        34,908,540        41,419,853          41,358,415",
  "     DEPT OF COMMUNITY AND                               34,908,540        41,419,853          41,358,415",
  "     NEIGHBORHOODS TOTAL EXPENDITURES",
  " PUBLIC UTILITIES DEPARTMENT",
  "     Storm Water Utility Enterprise Fund                 18,020,374        26,465,802         24,060,240",
  "      Increase Fund Balance/Cash Reserves                 2,643,832                 —                  —",
  "     Water Utility Enterprise Fund                      168,515,928       216,611,816        270,257,316",
  "      Increase Fund Balance/Cash Reserves               115,547,691                 —           1,354,715",
  "     PUBLIC UTILITIES DEPARTMENT TOTAL                  304,727,825       243,077,618        295,672,271",
  "     EXPENDITURES",
  "     TOTAL EXPENSE BUDGET                               221,444,842       284,497,471        335,675,971",
  "     TOTAL INC TO FUND BALANCE                          118,191,523                 —          1,354,715",
  "     GRAND TOTAL OF USES                                339,636,365       284,497,471        337,030,686",
  "TOTAL EXPENSES BY FUND TYPE:",
  " Governmental Fund Type:",
  " TOTAL GENERAL FUND:                                    34,908,540        41,419,853         41,358,415",
  "     COMMUNITY AND NEIGHBORHOODS                         34,908,540        41,419,853         41,358,415",
  " TOTAL SPECIAL REVENUE FUNDS                                     —                 —                  —",
].join("\n");

describe("readCapitalOperating", () => {
  const co = readCapitalOperating([
    { page: 48, text: SOURCES },
    { page: 58, text: USES },
  ]);
  it("reads the budget year's column header", () => {
    expect(co.column).toBe("ADOPTED BUDGET FY 2026-27");
  });
  it("reads the General Fund's revenue rows without the subtotals, wrapped labels joined", () => {
    expect(co.generalRevenue.map((r) => [r.label, r.amount])).toEqual([
      ["Property Taxes", 143_233_694],
      ["CRA Related Property Tax (See Pass-Through fund below)", 0],
      ["Sale and Use Taxes", 188_765_400],
      ["Interfund Transfers In", 35_142_555],
    ]);
    expect(co.generalRevenueTotal).toMatchObject({ amount: 367_141_649, page: 48 });
  });
  it("takes each fund's revenue total from the row above its fund balance row", () => {
    expect(co.fundRevenues.map((r) => [r.fund, r.amount])).toEqual([
      ["GENERAL FUND", 367_141_649],
      ["STORM WATER UTILITY FUND", 21_578_903],
      ["GUCOA FUND", 987_852],
    ]);
    expect(co.revenueTotal.amount).toBe(389_708_404);
  });
  it("reads each department's funds, leaving out increases to fund balance and totals", () => {
    expect(co.expenses.map((e) => [e.department, e.fund, e.amount])).toEqual([
      ["DEPT OF COMMUNITY AND NEIGHBORHOODS", "General Fund", 41_358_415],
      ["PUBLIC UTILITIES DEPARTMENT", "Storm Water Utility Enterprise Fund", 24_060_240],
      ["PUBLIC UTILITIES DEPARTMENT", "Water Utility Enterprise Fund", 270_257_316],
    ]);
    expect(co.expenseTotal.amount).toBe(335_675_971);
    expect(co.increaseTotal.amount).toBe(1_354_715);
  });
  it("reads the General Fund under the totals by fund type", () => {
    expect(co.generalByFundType?.total.amount).toBe(41_358_415);
    expect(co.generalByFundType?.rows.map((r) => r.label)).toEqual(["COMMUNITY AND NEIGHBORHOODS"]);
  });
  it("places a figure in its column when a column is blank", () => {
    const blank = SOURCES.replace(
      "     Debt Proceeds                                               —         6,034,000                  —",
      "     Debt Proceeds                                       23,400,000                 —",
    );
    const read = readCapitalOperating([
      { page: 48, text: blank },
      { page: 58, text: USES },
    ]);
    expect(read.fundRevenues[1]?.amount).toBe(21_578_903);
  });
  it("stops at a department total that does not equal its rows, unless declared", () => {
    const wrong = USES.replace(
      "     PUBLIC UTILITIES DEPARTMENT TOTAL                  304,727,825       243,077,618        295,672,271",
      "     PUBLIC UTILITIES DEPARTMENT TOTAL                  304,727,825       243,077,618        286,213,523",
    );
    const pages = [
      { page: 48, text: SOURCES },
      { page: 58, text: wrong },
    ];
    expect(() => readCapitalOperating(pages)).toThrow(/PUBLIC UTILITIES DEPARTMENT TOTAL/);
    expect(() =>
      readCapitalOperating(pages, [
        { department: "PUBLIC UTILITIES DEPARTMENT", difference: -9_458_748 },
      ]),
    ).not.toThrow();
    expect(() =>
      readCapitalOperating(pages, [{ department: "PUBLIC UTILITIES DEPARTMENT", difference: -1 }]),
    ).toThrow(/not misprinted/);
  });
  it("refuses a page that is not the table", () => {
    expect(() => readCapitalOperating([{ page: 1, text: "Budget Summary\nFY 2026-27" }])).toThrow();
  });
});

// FY 2026-27 adopted, page 30 (shortened): wrapped labels, a label that begins with a number.
const BRIEF = [
  "                                            GENERAL FUND EXPENDITURES",
  "",
  "                                                                                 Increase/",
  "     General Fund             FY 25 Actual       FY 26 Adopted   FY 27 Adopted   Decrease      Percentage",
  "     Departments              Exp                Budget          Budget          from FY 26    Change",
  "                                                                                 Adopted",
  "",
  "     Economic                 4,312,810          2,896,278       2,564,887       (331,391)     (11.4)%",
  "     Development",
  "",
  "",
  "     Human Resources          4,860,981          5,410,276       5,410,437       161           —%",
  "",
  "",
  "     911",
  "     Communications           10,679,338         11,692,519      10,874,432      (818,087)     (7.0)%",
  "     Bureau",
  "",
  "                      Total   19,852,129         19,999,073      18,849,756      (1,149,317)   (5.7)%",
].join("\n");

describe("readBriefTable", () => {
  it("joins each row's label lines around its line of figures", () => {
    const t = readBriefTable(
      { page: 30, text: BRIEF },
      { title: /General Fund Expenditures/i, start: /Budget|Exp/, end: /^Total$/, columns: 5 },
    );
    expect(t.rows.map((r) => [r.label, r.figures[2]])).toEqual([
      ["Economic Development", "2,564,887"],
      ["Human Resources", "5,410,437"],
      ["911 Communications Bureau", "10,874,432"],
    ]);
    expect(t.total.figures[2]).toBe("18,849,756");
  });
  it("reads rows printed one to a line, with a spaced percent sign (FY 2022)", () => {
    const text = [
      "                                           General Fund Expenditures",
      "                                        FY 20 Adopted    FY 21 Adopted     FY 22 Adopted         Increase/        Percentage",
      "General Fund Departments                    Budget           Budget            Budget            Decrease           Change",
      "Economic Development                         2,185,424         2,388,562        2,714,915             326,353          13.66 %",
      "Human Resources                              2,800,540         2,629,008        3,267,669             638,661          24.29 %",
      "Total                                        4,985,964         5,017,570        5,982,584             964,014          19.23 %",
    ].join("\n");
    const t = readBriefTable(
      { page: 28, text },
      { title: /General Fund Expenditures/i, start: /Budget|Exp/, end: /^Total$/, columns: 5 },
    );
    expect(t.rows.map((r) => r.label)).toEqual(["Economic Development", "Human Resources"]);
    expect(t.total.figures).toEqual(["4,985,964", "5,017,570", "5,982,584", "964,014", "19.23%"]);
  });
});

describe("readStaffingSummary", () => {
  const page = [
    "Salt Lake City Staffing Document",
    "                                   STAFFING DOCUMENT SUMMARY",
    "                                                       Budget     Budget     Budget          FY26-27",
    "   DEPARTMENT                                          FY2025     FY2026     FY2027         Variance",
    "   GENERAL FUND",
    "   Attorney's Office                                     66.50      68.50      74.50              6.00",
    "   Police                                               767.00     779.00     797.00             18.00",
    "                                                                                     1",
    "   Non Departmental                                        0.00       0.00       0.00             0.00",
    "   GENERAL FUND TOTAL                                    833.50     847.50     871.50             24.00",
    "   ENTERPRISE FUNDS",
    "   Special Revenue: 1/4 Sales Tax from County                                                     0.00",
    "   TOTAL POSITIONS                                     3,676.60   3,726.60   3,786.10            58.50",
  ].join("\n");
  it("reads the General Fund rows, skipping a footnote marker, and TOTAL POSITIONS", () => {
    const s = readStaffingSummary({ page: 447, text: page });
    expect(s.general.map((r) => r.label)).toEqual([
      "Attorney's Office",
      "Police",
      "Non Departmental",
    ]);
    expect(s.generalTotal.figures[2]).toBe("871.50");
    expect(s.total.figures[2]).toBe("3,786.10");
  });
});

describe("editionStage and folio", () => {
  const ctx = (pages: string[]): PlaceContext =>
    fakeContext({
      pageText: (_id: string, page: number) => pages[page - 1] ?? "",
    });
  it("reads the stage from the cover, or the table of contents' heading where the cover is an image", () => {
    expect(
      editionStage(
        ctx(["Mayor’s Recommended Budget FISCAL YEAR 2026-27"]),
        bookFor(2027, "proposed"),
      ),
    ).toBe("proposed");
    expect(
      editionStage(
        ctx(["Capital and Operating Budget FISCAL YEAR 2022–23"]),
        bookFor(2023, "adopted"),
      ),
    ).toBe("adopted");
    expect(
      editionStage(
        ctx(["", "", "", " CAPITAL AND OPERATING BUDGET Fiscal Year 2021-22 TABLE OF CONTENTS"]),
        bookFor(2022, "adopted"),
      ),
    ).toBe("adopted");
  });
  it("refuses a cover of the other edition or another year", () => {
    expect(() =>
      editionStage(
        ctx(["Capital and Operating Budget FISCAL YEAR 2026-27"]),
        bookFor(2027, "proposed"),
      ),
    ).toThrow();
    expect(() =>
      editionStage(
        ctx(["Capital and Operating Budget FISCAL YEAR 2025-26"]),
        bookFor(2027, "adopted"),
      ),
    ).toThrow();
  });
  it("reads the printed page number from the footer", () => {
    expect(
      folio("...\n56      Capital and Operating Budget        FISCAL YEAR 2026-27\n", 58),
    ).toBe("printed page 56");
    expect(folio("...\n                                     B-14\n", 50)).toBe("printed page B-14");
    expect(folio("no footer", 7)).toBe("PDF page 7");
  });
  it("lists the unreadable FY 2023 proposal with a reason, and every other book with its tables", () => {
    for (const b of BOOKS) {
      if (b.capitalOperating === null) expect(b.notes.length).toBeGreaterThan(0);
      else expect(b.generalBrief !== null || b.notes.length > 0).toBe(true);
    }
  });
});
