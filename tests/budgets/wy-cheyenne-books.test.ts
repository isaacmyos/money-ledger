// The City of Cheyenne's page layouts (pipeline/budgets/wy-cheyenne/5613900.ts) and its documents
// (pipeline/budgets/wy-cheyenne/documents.ts). Page text copied from the books and shortened (totals
// recomputed for the rows kept).
import { describe, expect, it } from "vitest";
import {
  BY_FUND,
  CHEYENNE,
  GF_EXPENDITURE,
  GF_REVENUE,
  LATER_YEARS_NOTE,
} from "../../pipeline/budgets/wy-cheyenne/5613900.ts";
import { BOOKS, DOCUMENTS } from "../../pipeline/budgets/wy-cheyenne/documents.ts";
import { cellValue, parseLayoutTable, totalRowOf } from "../../pipeline/budgets/lib/layout.ts";
import { firstOf, itemAt } from "../../shared/must.ts";

// FY 2025-26 book, printed page 48 ("BUDGET BY FUND"), shortened.
const BY_FUND_PAGE = [
  " BUDGET",
  " BY FUND",
  "                                                                       2025              2026            $ Change",
  "                                     2023             2024            Adopted          Proposed         from 2025",
  "                                    Actuals          Actuals          Budget            Budget            to 2026",
  " GENERAL FUND                   $   67,272,739   $   80,502,583   $   71,647,647   $   74,517,876   $    2,870,229",
  " SPECIAL REVENUE FUNDS",
  " Weed & Pest                    $      779,090   $      526,296   $      737,334   $      801,700   $       64,366",
  " Federal Grants                              -          790,634        1,090,364        1,125,070           34,706",
  " Total Special Revenue Funds    $      779,090   $    1,316,930   $    1,827,698   $    1,926,770   $       99,072",
  " PERMENANT",
  " Cemetery                       $        1,876   $       26,605   $       45,000   $       16,400   $      (28,600)",
  " Total                          $        1,876   $       26,605   $       45,000   $       16,400   $      (28,600)",
  " TOTAL EXPENDITURES             $  68,054,581    $  81,846,118    $  73,520,345    $  76,461,046    $    2,940,701",
  "48",
].join("\n");

// FY 2024-25 book, printed page 62 ("GENERAL FUND DEPARTMENT BUDGET"), shortened.
const GF_PAGE = [
  "GENERAL FUND DEPARTMENT BUDGET",
  "                                                                            2024            2025           $ Change",
  "                                           2022        2023               Adopted        Proposed        from 2024 to",
  " REVENUE:                                Actuals     Actuals               Budget          Budget            2025",
  " Taxes and Special Assessments        $ 14,363,740 $ 15,943,874         $ 16,107,500    $ 17,104,900     $    997,399",
  " Fines and Forfeitures                     751,224      751,909              756,600          658,350          (98,250)",
  " TOTAL REVENUE                        $15,114,964 $ 16,695,783          $ 16,864,100    $ 17,763,250     $    899,150",
  " EXPENDITURES:",
  " City Council                         $    260,304    $      307,522    $     396,045   $     486,942    $     90,897",
  " Police                                 14,775,968      15,266,659        17,345,385       18,871,140       1,525,755",
  " TOTAL EXPENDITURES                   $15,036,272     $15,574,181       $ 17,741,430    $ 19,358,082     $ 1,616,652",
  " EXCESS REVENUES",
  " OVER (UNDER) EXPENDITURES            $ 8,734,559     $ 8,703,378       $         (0) $            (0) $            (0)",
].join("\n");

describe("Cheyenne by-fund summary layout", () => {
  const rows = parseLayoutTable(BY_FUND_PAGE, BY_FUND);
  it("keeps every fund, skips fund-type headings and subtotals, ends at the grand total", () => {
    expect(rows.map((r) => r.label)).toEqual([
      "GENERAL FUND",
      "Weed & Pest",
      "Federal Grants",
      "Cemetery",
      "TOTAL EXPENDITURES",
    ]);
  });
  it("reads the prior year's adopted column (index 2), and the lines add to the total", () => {
    const lines = rows.slice(0, -1).map((r) => cellValue(r, 2) ?? 0);
    expect(lines.reduce((a, b) => a + b, 0)).toBe(cellValue(totalRowOf(rows), 2));
    expect(cellValue(firstOf(rows), 2)).toBe(71_647_647);
  });
  it("reads a dash as no figure", () => {
    expect(cellValue(itemAt(rows, 2), 0)).toBeNull();
  });
});

describe("Cheyenne General Fund summary layouts", () => {
  it("reads revenue and expenditures as separate tables", () => {
    const revenue = parseLayoutTable(GF_PAGE, GF_REVENUE);
    expect(revenue.map((r) => r.label)).toEqual([
      "Taxes and Special Assessments",
      "Fines and Forfeitures",
      "TOTAL REVENUE",
    ]);
    const spending = parseLayoutTable(GF_PAGE, GF_EXPENDITURE);
    expect(spending.map((r) => r.label)).toEqual(["City Council", "Police", "TOTAL EXPENDITURES"]);
    expect(cellValue(totalRowOf(spending), 2)).toBe(17_741_430);
  });
});

describe("Cheyenne documents", () => {
  it("cites only the FY 2023 to 2026 books; FY 2021, 2022 and 2027 are not recorded yet", () => {
    expect(DOCUMENTS.map((d) => d.id).sort()).toEqual([
      "fy2023-book",
      "fy2024-book",
      "fy2025-book",
      "fy2026-book",
    ]);
    expect(CHEYENNE.documents).toBe(DOCUMENTS);
    expect(BOOKS.map((b) => b.fiscalYear)).toEqual([2027, 2026, 2025, 2024, 2023, 2022, 2021]);
    expect(LATER_YEARS_NOTE.join(" ")).toContain("FY 2026-27 is not recorded");
  });
  it("records which books head the budget year's column Proposed though posted as adopted", () => {
    const proposed = BOOKS.filter((b) => b.budgetYearHeader === "Proposed").map(
      (b) => b.fiscalYear,
    );
    expect(proposed).toEqual([2027, 2026, 2025, 2024]);
    for (const b of BOOKS) expect(b.linkText).toMatch(/^FY\d{4}-Adopted[- ]Budget\.pdf$/);
  });
  it("compares every year with the Census only where an adopted snapshot is recorded", () => {
    expect(CHEYENNE.census.comparisons.map((c) => c.snapshot)).toEqual([
      "fy2024-adopted",
      "fy2023-adopted",
    ]);
  });
});
