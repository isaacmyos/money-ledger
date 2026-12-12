// Iowa's readers (pipeline/budgets/ia/readers.ts): the Legislative Services Agency's tracking
// pages (column headers printed as a name over a fiscal year, the Summary Data rows, the
// department totals on the subcommittee pages checked against each subcommittee's total) and a
// row of the Projected Condition of the General Fund; the Revenue Estimating Conference tables and
// their approved stage aliases.
import { describe, expect, it } from "vitest";
import {
  columnHeaders,
  columnIndex,
  conditionFigure,
  conditionHeaders,
  folio,
  readDepartments,
  readRecConference,
  readRecProjection,
  readSummary,
  splitRow,
} from "../../pipeline/budgets/ia/readers.ts";
import { ALIASES } from "../../pipeline/budgets/ia/aliases.ts";

// The General Fund Summary Data page as the 2026 Fiscal Report prints it (shortened).
const SUMMARY = [
  "                                     Summary Data",
  "                                     General Fund",
  "",
  "                    Actual          Estimated     Final Action       Item Veto     Net Final Action     Net Final Act. FY27",
  "                   FY 2025           FY 2026         FY 2027          FY 2027           FY 2027         vs Est. Net FY 2026",
  "                     (1)               (2)             (3)              (4)               (5)                 (6)",
  "",
  "Education      $ 1,019,500,333   $ 1,031,576,216  $ 1,039,548,676  $ -1,126,000  $ 1,038,422,676   $ 6,846,460",
  "Justice System     915,452,813       924,933,800      938,006,002             0      938,006,002     13,072,202",
  "Grand Total    $ 1,934,953,146   $ 1,956,510,016  $ 1,977,554,678  $ -1,126,000  $ 1,976,428,678   $ 19,918,662",
  "",
  "NOTE: The Governor item vetoed two General Fund appropriations.",
  "     LSA: Fiscal Analysis                     48                       November 2026",
].join("\n");

const detail = (subcommittee: string, rows: string[]) =>
  [
    `                        ${subcommittee}`,
    "                         General Fund",
    "              Actual    Estimated   Final Action   Item Veto   Net Final Action   Net Final Act. FY27   Bill",
    "             FY 2025      FY 2026        FY 2027     FY 2027            FY 2027   vs Est. Net FY 2026   Number",
    "               (1)          (2)            (3)         (4)                (5)            (6)            (7)",
    ...rows,
  ].join("\n");

const EDUCATION = detail("Education", [
  "Regents, Board of",
  "  Regents, Board of",
  "    University of Iowa   $ 500,000,000  $ 510,000,000  $ 511,000,000  $ 0  $ 511,000,000  $ 1,000,000  HF2783",
  "Total Regents, Board of  $ 500,000,000  $ 510,000,000  $ 511,000,000  $ 0  $ 511,000,000  $ 1,000,000",
  "Education, Department of",
  "  Education, Department of",
  "    Email Security        0   0   500,000   -500,000   0   0   HF2783",
  "    Other               519,500,333  521,576,216  528,048,676  -626,000  527,422,676  5,846,460  HF2783",
  "Total Education, Department of  $ 519,500,333  $ 521,576,216  $ 528,548,676  $ -1,126,000  $ 527,422,676  $ 5,846,460",
  "Total Education  $ 1,019,500,333  $ 1,031,576,216  $ 1,039,548,676  $ -1,126,000  $ 1,038,422,676  $ 6,846,460",
]);

describe("Iowa tracking readers", () => {
  it("joins each column's name to its fiscal year", () => {
    expect(columnHeaders(SUMMARY, 6)).toEqual([
      "Actual FY 2025",
      "Estimated FY 2026",
      "Final Action FY 2027",
      "Item Veto FY 2027",
      "Net Final Action FY 2027",
      "Net Final Act. FY27 vs Est. Net FY 2026",
    ]);
    expect(columnIndex(SUMMARY, 6, "Net Final Action FY 2027")).toBe(4);
    expect(() => columnIndex(SUMMARY, 6, "Gov Rec FY 2027")).toThrow(/found 0 times/);
    expect(() => columnHeaders(SUMMARY, 8)).toThrow(/expected 8/);
  });

  it("reads the Summary Data rows and refuses another page", () => {
    const rows = readSummary(SUMMARY, "General Fund", 6);
    expect(rows.map((r) => r.label)).toEqual(["Education", "Justice System", "Grand Total"]);
    expect(rows[0]?.figures[3]).toBe("-1,126,000");
    expect(() => readSummary(SUMMARY, "Other Funds", 6)).toThrow(
      /not a "Summary Data \/ Other Funds"/,
    );
  });

  it("splits a row's label from its figures, dropping lone dollar signs", () => {
    expect(splitRow("Total Auditor of State   $ 1,002,686   $ 0")).toEqual({
      label: "Total Auditor of State",
      figures: ["1,002,686", "0"],
    });
  });

  it("reads department totals and checks them against the subcommittee's total", () => {
    const { departments, subcommittees } = readDepartments(
      [{ page: 11, text: EDUCATION }],
      "General Fund",
      6,
      1,
    );
    expect(departments.map((d) => [d.department, d.subcommittee, d.figures[4]])).toEqual([
      ["Regents, Board of", "Education", "511,000,000"],
      ["Education, Department of", "Education", "527,422,676"],
    ]);
    expect(subcommittees.get("Education")?.[4]).toBe("1,038,422,676");
    const broken = EDUCATION.replace(
      "$ 527,422,676  $ 5,846,460\nTotal Education",
      "$ 527,000,000  $ 5,846,460\nTotal Education",
    );
    expect(() => readDepartments([{ page: 11, text: broken }], "General Fund", 6, 1)).toThrow(
      /departments add up to/,
    );
    expect(() => readDepartments([{ page: 11, text: EDUCATION }], "Other Funds", 6, 1)).toThrow(
      /not Other Funds/,
    );
  });

  it("reads the printed folio", () => {
    expect(folio(SUMMARY, 3)).toBe("printed page 48");
    expect(folio("Some text\n\n                 247\n", 252)).toBe("printed page 247");
  });

  it("reads a Projected Condition of the General Fund row in whole dollars", () => {
    const page = [
      "                                      Actual       Estim ated          Gov Rec",
      "                                      FY 2025       FY 2026            FY 2027",
      "  Net Receipts (Dec 11, 2025, REC Est.)  $ 8,942.2  $ 8,157.5  $ 8,498.5",
      "  REC March Estimate Revision                 0.0      - 46.4     - 26.9",
    ].join("\n");
    expect(conditionHeaders(page, /^\s*FY 20\d\d\s+FY 20\d\d/, 3)).toEqual([
      "Actual FY 2025",
      "Estim ated FY 2026",
      "Gov Rec FY 2027",
    ]);
    expect(conditionFigure(page, /^Net Receipts\b/, 3, 2).amount).toBe(8_498_500_000);
    expect(conditionFigure(page, /^REC March/, 3, 1).amount).toBe(-46_400_000);
  });
});

// The Revenue Estimating Conference tables: LSA's projection in the Governor's-budget analysis and
// the conference table in the end-of-session Fiscal Report (shortened), and the approved aliases
// that read their budget-year columns' stage from the document edition.
const PROJECTION = [
  "Figure 8 — Revenue Estimating Conference Projections",
  "                                  In Millions",
  "                      Actual      Actual      Actual    Estimated    Estimated",
  "                     FY 2021     FY 2022     FY 2023      FY 2024      FY 2025",
  "Income Tax          $5,434.5    $5,780.1    $5,599.3     $5,226.7     $4,960.2",
  "Total Taxes        $10,279.6   $10,956.2   $11,084.3    $11,035.5     $4,960.2",
  "Refund (Accrual Basis) -1,114.5 -1,028.8 -1,230.3   -1,304.4    -1,075.1",
  "Transfers (Accrual Basis)  $125.4  $130.0  $124.0    $147.5      $132.4",
  "Net Receipts Plus Transfers $8,800.6 $9,803.4 $9,845.3 $9,746.5 $4,017.5",
  "Year-Over-Year Incr./Decr.  $870.0  $1,002.8  $41.9  $-98.8  $-109.4",
].join("\n");

const CONFERENCE = [
  "                         REVENUE ESTIMATING CONFERENCE",
  "                                  March 12, 2026",
  "                              % Change    REC    % Change    REC    % Change    REC    % Change    REC    % Change",
  "Dollars in millions           FY 25 vs.  FY 26  FY 26 Est.  FY 27  FY 27 Est.  FY 26  FY 26 Est.  FY 27  FY 27 Est.",
  "                 FY 24  FY 25  FY 24  Estimate  vs. FY 25  Estimate  vs. FY 26  Estimate  vs. FY 25  Estimate  vs. FY 26",
  "Tax Receipts  Actual  Actual  Actual  11-Dec-25  Actual  11-Dec-25  Estimate  12-Mar-26  Actual  12-Mar-26  Estimate",
  "  Personal Income Tax  $4,993.2  $4,947.5  -0.9%  $4,380.0  -11.5%  $4,605.2  5.1%  $4,307.5  -12.9%  $4,531.5  5.2%",
  "Total Tax Receipts  $11,283.2  $10,711.0  -5.1%  $9,888.2  -7.7%  $10,209.6  3.3%  $9,736.5  -9.1%  $4,531.5  4.1%",
  "Accruals (Net)  $92.7  $-196.1  $15.4  $9.2  $10.0  $13.4",
  "School Infras. Refunds (Accrual)  -$687.8  -$694.1  0.9%  $-706.6  1.8%  $-720.7  2.0%  $-722.0  4.0%  $-737.7  2.2%",
  "Net Receipts Plus Transfers  $9,755.8  $8,942.2  -8.3%  $8,157.5  -8.8%  $8,498.5  4.2%  $8,111.1  -9.3%  $3,807.2  4.4%",
].join("\n");

describe("Iowa Revenue Estimating Conference tables", () => {
  it("reads the Governor's-budget projection in the budget year's column, subtotals left out", () => {
    const t = readRecProjection(PROJECTION, 2025);
    expect(t.title).toBe("Figure 8 — Revenue Estimating Conference Projections");
    expect(t.header).toBe("Estimated FY 2025");
    expect(t.rows).toEqual([
      { label: "Income Tax", amount: 4_960_200_000 },
      { label: "Refund (Accrual Basis)", amount: -1_075_100_000 },
      { label: "Transfers (Accrual Basis)", amount: 132_400_000 },
    ]);
    expect(t.total.amount).toBe(4_017_500_000);
    expect(() => readRecProjection(PROJECTION, 2024)).toThrow(/not the last column/);
  });

  it("reads the Fiscal Report's March estimate, rows with and without percents", () => {
    const t = readRecConference(CONFERENCE, 2027);
    expect(t.header).toBe("REC FY 27 Estimate 12-Mar-26");
    expect(t.rows).toEqual([
      { label: "Personal Income Tax", amount: 4_531_500_000 },
      { label: "Accruals (Net)", amount: 13_400_000 },
      { label: "School Infras. Refunds (Accrual)", amount: -737_700_000 },
    ]);
    expect(t.total.amount).toBe(3_807_200_000);
    expect(() => readRecConference(CONFERENCE, 2026)).toThrow(
      /end with the FY 26 estimate columns/,
    );
  });

  it("names the stage of the REC columns by edition, and of no spending or FTE column", () => {
    const proposed =
      "Analysis of the Governor's Budget and Recommendations — FY 2025: Figure 8 — Revenue Estimating Conference Projections: Estimated FY 2025";
    const proposed2022 =
      "Analysis of the Governor's Budget and Recommendations — FY 2022 and FY 2023: Revenue Estimating Conference Projections: Estimated FY 2022";
    const adopted =
      "2026 Fiscal Information (Fiscal Report 2026): REVENUE ESTIMATING CONFERENCE: REC FY 27 Estimate 12-Mar-26";
    expect(ALIASES.filter((a) => a.pattern.test(proposed)).map((a) => a.stage)).toEqual([
      "proposed",
    ]);
    expect(ALIASES.filter((a) => a.pattern.test(proposed2022)).map((a) => a.stage)).toEqual([
      "proposed",
    ]);
    expect(ALIASES.filter((a) => a.pattern.test(adopted)).map((a) => a.stage)).toEqual(["adopted"]);
    for (const other of [
      // Spending and FTE columns of both editions.
      "Analysis of the Governor's Budget and Recommendations — FY 2027: Gov Rec FY 2027",
      "Gov Rec FY 2027",
      "2026 Appropriations Tracking (Fiscal Report 2026): Net Final Action FY 2027",
      "Final Action FY 2027",
      "Estimated FY 2026",
      "Enacted FY 2027",
      "FY 2027 Total Governor's Recommended",
      // The REC table's December column in the Fiscal Report, and bare REC headers.
      "2026 Fiscal Information (Fiscal Report 2026): REVENUE ESTIMATING CONFERENCE: REC FY 27 Estimate 11-Dec-25",
      "REC FY 27 Estimate 12-Mar-26",
      "Revenue Estimating Conference Projections: Estimated FY 2025",
    ])
      expect(ALIASES.some((a) => a.pattern.test(other))).toBe(false);
  });
});
