// Arkansas's readers (pipeline/budgets/ar/readers.ts) and its stage alias. The page text is copied
// from the BLR 2023 Regular Session summary and DFA's 2027 - 2029 balanced budget packet as
// pdftotext -layout prints them, trimmed to a few rows; the trimmed tables' totals are their own
// rows' sums (said where they are).
import { describe, expect, it } from "vitest";
import {
  dollars,
  millions,
  readColumnTable,
  readForecast,
} from "../../pipeline/budgets/ar/readers.ts";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";

// FY2024 Revenue Stabilization Act (BLR, 2023 Regular Session): FY23, A, B, Total, % change. Child
// Care Grant prints no FY23 figure and Hope-Texarkana no B figure, so the Total is found by position.
const RSA_PAGE = [
  "                                                FY23                         FY2024 Revenue Stabilization Act                 %",
  "      General Revenue                                                          A                    B             Total",
  "                                                                                                                              Change",
  "   General Education Fund:",
  "Child Care Grant                                                      7,056,193                     0         7,056,193",
  "Northwest TI                                        3,066,434            3,304,826                    -          3,304,826     7.77%",
  "U of A - CC at Hope-Texarkana                       4,839,322            4,742,486                              4,742,486    -2.00%",
  "Total General Education Funds                   $10,000,000      $    15,103,505   $            0         $    15,103,505   51.04%",
  "   GENERAL REVENUE DISTRIBUTED TO",
  "                                              $10,000,000       $15,103,505         $0                 $15,103,505      51.04%",
  "      AGENCIES AND INSTITUTIONS",
  "                                                                               7",
].join("\n");

const RSA_SPEC = {
  start: /^\s*Change\s*$/,
  ref: /^Total /,
  refCount: 5,
  refIndex: 3,
  end: /^GENERAL REVENUE DISTRIBUTED TO/,
  skip: /^(TOTAL|Sub-?Total|Subtotal)\b/i,
};

// General Revenue Forecast FY 2027 - 2029 (DFA, November 6, 2026), trimmed to three sources; the
// total row is the three sources' own sum.
const FORECAST_PAGE = [
  "  Millions of Dollars                FY 26     11/06/26 FY 27    Yr/Yr   11/06/26 FY 28   Yr/Yr   11/06/26 FY 29   Yr/Yr",
  "                                    Actual     Estimate Increase  % CH   Estimate Increase % CH   Estimate Increase % CH",
  "",
  "Individual Income                  3,859.1    3,818.3    -40.8   -1.1    3,936.4   118.1   3.1    4,086.2   149.8   3.8",
  "Corporate Income                     523.6      577.6     54.0   10.3      575.0    -2.6  -0.5      572.3    -2.7  -0.5",
  "Sales and Use Tax                  3,666.7    3,823.2    156.5    4.3    3,896.0    72.8   1.9    3,999.7   103.7   2.7",
  " Gross General Revenues            8,049.4    8,219.1    169.7    2.1    8,407.4   188.3   2.3    8,658.2   250.8   3.0",
  "PLUS: Historic Rehab Credit            0.0        9.8      9.8    N/A        9.8     0.0   N/A        9.8     0.0   N/A",
].join("\n");

describe("Arkansas readers", () => {
  it("reads the wanted column by position, past blank cells", () => {
    const { rows, total } = readColumnTable([{ page: 12, text: RSA_PAGE }], RSA_SPEC);
    expect(rows.map((r) => [r.label, r.figure, r.section])).toEqual([
      ["Child Care Grant", "7,056,193", "General Education Fund:"],
      ["Northwest TI", "3,304,826", "General Education Fund:"],
      ["U of A - CC at Hope-Texarkana", "4,742,486", "General Education Fund:"],
    ]);
    expect(total.label).toBe("GENERAL REVENUE DISTRIBUTED TO AGENCIES AND INSTITUTIONS");
    expect(total.figure).toBe("15,103,505");
    const sum = rows.reduce((a, r) => a + (dollars(r.figure ?? "-") ?? 0), 0);
    expect(sum).toBe(dollars(total.figure ?? "-"));
  });

  it("refuses a page with no header or reference row, and a table with no total", () => {
    expect(() => readColumnTable([{ page: 1, text: "nothing here" }], RSA_SPEC)).toThrow(/header/);
    const noRef = RSA_PAGE.replace("Total General Education Funds", "General Education Funds");
    expect(() => readColumnTable([{ page: 1, text: noRef }], RSA_SPEC)).toThrow(/reference row/);
    const noEnd = RSA_PAGE.replace("GENERAL REVENUE DISTRIBUTED TO", "GENERAL REVENUE");
    expect(() => readColumnTable([{ page: 1, text: noEnd }], RSA_SPEC)).toThrow(/grand total/);
  });

  it("reads the forecast's budget-year column, in millions", () => {
    const { rows, total } = readForecast(FORECAST_PAGE, {
      first: /^Individual Income\b/,
      total: /^Gross General Revenues$/,
      columns: 10,
      index: 4,
    });
    expect(rows.map((r) => r.figure)).toEqual(["3,936.4", "575.0", "3,896.0"]);
    expect(millions(total.figure)).toBe(8_407_400_000);
    expect(rows.reduce((a, r) => a + millions(r.figure), 0)).toBe(millions(total.figure));
  });

  it("parses figures", () => {
    expect(dollars("(77,189)")).toBe(-77_189);
    expect(dollars("$-")).toBeNull();
    expect(millions("-40.8")).toBe(-40_800_000);
    expect(() => millions("3,936.45")).toThrow();
  });
});

describe("Arkansas stage alias", () => {
  const edition = "2027 - 2029 Balanced Budget (the Governor's executive recommendation)";
  it("reads the packet's forecast columns as proposed", () => {
    expect(
      aliasStage(`${edition}: General Revenue Forecast FY 2027 - 2029: 11/06/26 FY 28 Estimate`),
    ).toBe("proposed");
    expect(
      aliasStage(
        "2023 Balanced Budget (the Governor's executive recommendation): Official General Revenue Forecast FY 2022 - 2023: 12/16/21 FY 23 Estimate",
      ),
    ).toBe("proposed");
  });
  it("matches no spending column and no forecast outside the packet", () => {
    expect(aliasStage(`${edition}: Fiscal Year 2028: Total`)).toBeNull();
    expect(
      aliasStage("General Revenue Forecast FY 2027 - 2029: 11/06/26 FY 28 Estimate"),
    ).toBeNull();
    expect(
      aliasStage(
        "Act 144 of 2026 (Revenue Stabilization Act, as enacted): 2026-2027 Fiscal Year: TOTAL ALLOCATION",
      ),
    ).toBeNull();
  });
});
