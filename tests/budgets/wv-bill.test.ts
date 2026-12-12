// West Virginia's readers (pipeline/budgets/wv/bill.ts): the Budget Bill's Section 1 accounts (a
// heading that wraps, a heading after a margin line number, a single-item account with no Total
// line, an account printed with no items, a Fund line pdftotext runs into the first item), the
// general revenue claims of Section 8 split over a page break with a folio between, the Title II
// section totals (an amount printed on the line after its "$", a name that wraps), and the State
// Budget Office's General Revenue Fund statement (a wrapped label, deductions in parentheses).
// Fixture lines are copied from the bills and Executive Budgets the place file reads.
import { describe, expect, it } from "vitest";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";
import {
  readClaims,
  readGeneralRevenue,
  readSectionTotals,
  revenueBySourceColumn,
  statementLine,
  stripLineNumber,
} from "../../pipeline/budgets/wv/bill.ts";

const SEC1_START = [
  " 1             Section 1. Appropriations from general revenue. – From the State Fund, General",
  " 2 Revenue, there are hereby appropriated conditionally upon the fulfillment of the provisions set",
  "                                                                   LEGISLATIVE",
  "                                                                    1 - Senate",
  "                                                       Fund 0165 FY 2027 Org 2100",
  " 1 Compensation of Members (R) .................................................                       00300      $    1,010,000",
  " 2 Compensation and Per Diem of Officers",
  " 3       and Employees (R)...............................................................              00500           4,111,332",
  " 4 Current Expenses and Contingent Fund (R) .............................                              02100            821,392",
  " 5       Total .....................................................................................              $    5,942,724",
  "10             The appropriations for the Senate for the fiscal year 2026 are to remain in full force and",
  "                                           19 - Consolidated Public Retirement Board",
  "                                                            (W.V. Code Chapter 5)",
  "                                                       Fund 0195 FY 2027 Org 0205",
  " 1             The Division of Highways, Division of Motor Vehicles, Public Service Commission, and",
  "15                                124 - Division of Multimodal Transportation Facilities –",
  "                                                         Aeronautics Commission",
  "16                                                         (W.V. Code Chapter 17)",
  "17                                                    Fund 0580 FY 2026 Org 0810",
  "18   Personal Services and Employee Benefits (R) ........................                            00100   $    723,563",
  "                                                                         8",
].join("\n");

const SEC1_END = [
  "                                                          96 - Health Facilities –",
  "                                                Health Facilities Capital Projects Fund",
  "                                                           (W.V. Code Chapter 16)",
  "1   Fund 0402 FY 2025 Org 0512Capital Outlay and Maintenance                                           75500   $    550,000",
  "2             The Secretary shall have the ability to transfer between appropriations for Capital Outlay",
  " 4   Total TITLE II, Section 1 – General Revenue",
  " 5       (Including claims against the state) ......................................                              $ 7,241,287",
  " 1             Sec. 2. Appropriations from state road fund. — From the state road fund there are",
].join("\n");

const SEC8_A = [
  "1             Sec. 8. Awards for claims against the state. — There are hereby appropriated for fiscal",
  "",
  "2   year 2023, from the fund as designated, in the amounts as specified, general revenue funds in",
  "",
  "                                                                         183",
].join("\n");
const SEC8_B = [
  " 3   the amount of $25,000, special revenue funds in the amount of $600,000, and state road funds",
  "",
  " 4   in the amount of $535,000 for payment of claims against the state.",
  "",
  " 1            Sec. 9. Appropriations from general revenue fund surplus accrued. — The following",
].join("\n");

describe("stripLineNumber", () => {
  it("removes the margin line number and keeps centered headings' indentation", () => {
    expect(stripLineNumber(" 5       Total ....")).toBe("       Total ....");
    expect(stripLineNumber("15                                124 - Division").trimStart()).toBe(
      "124 - Division",
    );
    expect(stripLineNumber("                     1 - Senate")).toBe(
      "                     1 - Senate",
    );
  });
});

describe("readClaims", () => {
  it("reads the general revenue claims over a page break and a folio", () => {
    expect(readClaims(["", SEC8_A, SEC8_B])).toEqual({
      label: "Sec. 8. Awards for claims against the state (general revenue funds)",
      amount: 25_000,
      page: 3,
    });
  });
  it("returns 0 where the section awards no general revenue claims", () => {
    const none =
      "1   Sec. 8. Awards for claims against the state. — state road funds in the amount of $1,000.\n Sec. 9. x";
    expect(readClaims([none]).amount).toBe(0);
  });
});

describe("readGeneralRevenue", () => {
  const pages = ["TABLE OF CONTENTS", SEC1_START, SEC1_END, SEC8_A, SEC8_B];
  const gr = readGeneralRevenue(pages);
  it("reads each account's Total, or its single item where it prints no Total", () => {
    expect(
      gr.accounts.map((a) => [a.number, a.name, a.fund, a.amount, a.page, a.fromTotal]),
    ).toEqual([
      ["1", "Senate", "0165", 5_942_724, 2, true],
      [
        "124",
        "Division of Multimodal Transportation Facilities – Aeronautics Commission",
        "0580",
        723_563,
        2,
        false,
      ],
      [
        "96",
        "Health Facilities – Health Facilities Capital Projects Fund",
        "0402",
        550_000,
        3,
        false,
      ],
    ]);
  });
  it("leaves out an account printed with no items", () => {
    expect(gr.accounts.some((a) => a.name.includes("Retirement"))).toBe(false);
  });
  it("adds the accounts and the claims to the section's printed total", () => {
    expect(gr.claims.amount).toBe(25_000);
    expect(gr.total).toEqual({
      label: "Total TITLE II, Section 1 – General Revenue (Including claims against the state)",
      amount: 7_241_287,
      page: 3,
    });
  });
  it("refuses accounts that do not add up to the total", () => {
    const wrong = SEC1_END.replace("7,241,287", "7,241,288");
    expect(() => readGeneralRevenue(["", SEC1_START, wrong, SEC8_A, SEC8_B])).toThrow(/add up to/);
  });
});

describe("readSectionTotals", () => {
  const page = [
    "29   Total TITLE II, Section 2 – State Road Fund",
    "30     (Including claims against the state) ......................................   $ 2,140,737,875",
    "2   Total TITLE II, Section 6 – Federal Funds ...............................                                    $",
    "3       8,224,744,008 ....................................................................          Sec. 7. Appropriations from",
    "4    Total TITLE II, Section 9 –",
    "5       General Revenue Surplus Accrued ....................................                    $   270,000,000",
    " 5   Total TITLE II, Section 12 – Appropriations for Special Revenue",
    "",
    " 6             Appropriations .............................................................           $   7,041,000",
  ].join("\n");
  it("reads each section's amount, wherever its line prints it", () => {
    expect(readSectionTotals([page]).map((s) => [s.section, s.label, s.amount])).toEqual([
      [2, "Total TITLE II, Section 2 – State Road Fund", 2_140_737_875],
      [6, "Total TITLE II, Section 6 – Federal Funds", 8_224_744_008],
      [9, "Total TITLE II, Section 9 – General Revenue Surplus Accrued", 270_000_000],
      [
        12,
        "Total TITLE II, Section 12 – Appropriations for Special Revenue Appropriations",
        7_041_000,
      ],
    ]);
  });
});

describe("statementLine", () => {
  const page = [
    "     Plus:   FY 2026 Revenue Estimate                                                                               $           5,323,157,000",
    "     Less:   FY 2026 Appropriations (FY 2026 Budget Bill) (HB 2026) (2025 Regular Session)                                      (5,317,557,000)",
    "     Plus:   FY 2026 Appropriations - Governor Vetoes                                                                                  8,256,822",
    "     Less:   FY 2025 Appropriations (FY 2025 Budget Bill) (SB 200) (2024 Regular",
    "             Session)                                                                                                      (4,996,222,036)",
  ].join("\n");
  it("reads a line's figure, a deduction in parentheses as a positive amount", () => {
    expect(statementLine(page, /FY 2026 Revenue Estimate/)).toEqual({
      label: "FY 2026 Revenue Estimate",
      amount: 5_323_157_000,
      deduction: false,
    });
    expect(statementLine(page, /FY 2026 Appropriations \(FY 2026 Budget Bill\)/)).toEqual({
      label: "FY 2026 Appropriations (FY 2026 Budget Bill) (HB 2026) (2025 Regular Session)",
      amount: 5_317_557_000,
      deduction: true,
    });
  });
  it("joins a wrapped label and takes the figure from the next line", () => {
    expect(statementLine(page, /FY 2025 Appropriations/)).toEqual({
      label: "FY 2025 Appropriations (FY 2025 Budget Bill) (SB 200) (2024 Regular Session)",
      amount: 4_996_222_036,
      deduction: true,
    });
  });
  it("requires exactly one matching line", () => {
    expect(() => statementLine(page, /Appropriations/)).toThrow(/expected 1/);
  });
});

describe("revenue by source (the approved alias)", () => {
  const VOL1 = "Governor's Recommended FY 2027 Budget: Executive Budget, Volume I Budget Report";
  const TABLE = "General Revenue Fund Statement of Revenues by Source";
  it("reads the budget year's Estimate column of the Governor's Executive Budget as proposed", () => {
    expect(aliasStage(`${VOL1}: ${TABLE}: FY 2027 Estimate`)).toBe("proposed");
  });
  it("matches no other year's column, no spending column and no enrolled-bill column", () => {
    for (const column of [
      `${VOL1}: ${TABLE}: FY 2026 Estimate`, // the current year's estimate in the same table
      `${VOL1}: ${TABLE}: FY 2028 Estimate`,
      `${VOL1}: ${TABLE}: FY 2025 Actual Collections`,
      "Governor's Proposed Budget Bill FY 2027: General Revenue Fund",
      "Governor's Proposed Budget Bill FY 2027: Total TITLE II",
      "Enrolled Committee Substitute for Senate Bill 250 (2026 Regular Session), Title II – Appropriations: General Revenue Fund",
      `Enrolled Committee Substitute for Senate Bill 250 (2026 Regular Session), Title II – Appropriations: ${TABLE}: FY 2027 Estimate`,
      "FY 2026 Appropriations (FY 2026 Budget Bill) (HB 2026) (2025 Regular Session)",
      "FY 2027 Estimate",
    ])
      expect(aliasStage(column), column).toBeNull();
  });
  const page = [
    "                                                    FY 2018       FY 2019       FY 2020",
    "                                     FY 2018 Through FY 2026",
    "                                                       Actual        Actual        Actual     FY 2021      FY 2022     FY 2023      FY 2024       FY 2025       FY 2026",
    "Source of Revenue                                 Collections   Collections   Collections     Estimate     Estimate    Estimate     Estimate      Estimate      Estimate",
  ].join("\n");
  it("finds the budget year in the fifth column, ignoring the subtitle's years", () => {
    expect(revenueBySourceColumn(page, 2022)).toBe(4);
    expect(() => revenueBySourceColumn(page, 2023)).toThrow(/not FY 2019 to FY 2027/);
  });
});
