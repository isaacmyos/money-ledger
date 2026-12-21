// Charleston, West Virginia's reader (pipeline/budgets/wv-charleston/books.ts): the budget year's
// figure placed by where it ends under its column header (blank cells elsewhere), codes taken off
// labels, lone account codes passed over, the footer, the "Original" column, and the stage aliases
// (pipeline/budgets/wv-charleston/aliases.ts), which take the stage from the book's cover.
import { describe, expect, it } from "vitest";
import {
  amount,
  originalOf,
  readPage,
  readPages,
  revenueSummary,
} from "../../pipeline/budgets/wv-charleston/books.ts";
import { inWords } from "../../pipeline/budgets/wv-charleston/documents.ts";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";
import { lastOf, must } from "../../shared/must.ts";
import { fakeContext } from "../support/budget-context.ts";

// Shaped like the FY 2027 book's General Fund Revenue Summary (printed pages 3 and 4).
const REVENUE_1 = `                                                City of Charleston
                                                Municipal Budget
                                                      FY 2027
                                          General Fund Revenue Summary
                                                                                             YTD Jan
Rev.                                   Actual      Original     FY 2026 YTD     Current      Actual        Estimated
Code     Description                  FY 2025       FY 2026    Amendments       FY 2026      FY 2026        FY 2027
         Fund Balance                                4,000,000                   4,000,000                    3,000,000
 4301*   Property Taxes               18,702,594   18,200,000                   18,200,000   12,018,673     18,700,000
 4305*   Business & Occupation Tax    52,934,198   54,105,000       (380,346)   53,724,654   21,672,977     53,660,000
436500   Federal Grants                  554,895           -                           -         55,488             -
437600   Gaming Revenue                  211,937       205,000                     205,000      118,361         210,000
         Taxes, Fees & Permits        56,403,624   72,510,000       (380,346)   72,129,654   33,830,011     72,570,000




FY 2027 - City of Charleston                                                                                        3
Municipal Budget`;

const REVENUE_2 = `                                                City of Charleston
                                          General Fund Revenue Summary
                                                                                               YTD Jan
   Rev.                                Actual       Original      FY 2026 YTD     Current      Actual       Estimated
  Code Description                    FY 2025       FY 2026      Amendments       FY 2026      FY 2026       FY 2027
Transfers from Other Funds
 436900 Transfers from Other Funds                                     106,155             -            -             -
436904/5 Municipal Court Fund                          287,184         225,000       225,000      100,076       250,000
Total Transfers from Other Funds         393,339       225,000               -       225,000      100,076       250,000
Reimbursements and Other
   381      Other Reimbursements                       652,964         400,000       400,000       96,759       400,000
Total Reimbursements & Other             652,964       400,000               -       400,000       96,759       400,000

          Total Revenue               57,449,927    73,135,000       (380,346)    72,754,654   34,026,846    73,220,000

          Total Available             57,449,927    77,135,000       (380,346)    76,754,654   34,026,846    76,220,000

  FY 2027 - City of Charleston                                                                                      4
  Municipal Budget`;

const ctxOf = (pages: Record<number, string>): PlaceContext =>
  fakeContext({
    pageText: (_doc: string, page: number) => {
      const text = pages[page];
      if (text === undefined) throw new Error(`no page ${page}`);
      return text;
    },
  });

describe("summary pages", () => {
  it("reads the budget year's figure where it ends under the header, and leaves blanks out", () => {
    const t = readPage(REVENUE_1);
    expect(t.column).toBe("Estimated FY 2027");
    expect(t.fiscalYear).toBe(2027);
    expect(t.columns).toBe(6);
    const byLabel = Object.fromEntries(t.rows.map((r) => [r.label, r]));
    expect(byLabel["Property Taxes"]?.code).toBe("4301*");
    expect(amount(must(byLabel["Property Taxes"], "byLabel['Property Taxes']"))).toBe(18_700_000);
    expect(
      amount(must(byLabel["Business & Occupation Tax"], "byLabel['Business & Occupation Tax']")),
    ).toBe(53_660_000);
    expect(byLabel["Federal Grants"]?.figure).toBe("-");
    // The footer's page number is not a row.
    expect(t.rows.some((r) => r.label.includes("City of Charleston"))).toBe(false);
  });

  it("finds no budget-year figure in a row whose last figure is in another column", () => {
    const text = REVENUE_1.replace(
      "437600   Gaming Revenue                  211,937       205,000                     205,000      118,361         210,000",
      "437600   Gaming Revenue                  211,937       205,000                     205,000      118,361",
    );
    const row = readPage(text).rows.find((r) => r.label === "Gaming Revenue");
    expect(row?.figure).toBeNull();
    expect(row && amount(row)).toBe(0);
  });

  it("passes over an account code printed with no description, and refuses one with a figure", () => {
    const blank = REVENUE_1.replace(" 4301*   Property Taxes", "  673\n 4301*   Property Taxes");
    expect(readPage(blank).rows.map((r) => r.label)).toContain("Property Taxes");
    const bad = REVENUE_1.replace(
      "436500   Federal Grants                  554,895           -                           -         55,488             -",
      "436500                                  554,895           -                           -         55,488       1,000",
    );
    expect(() => readPage(bad)).toThrow(/no description/);
  });

  it("refuses a page without the two-line column header", () => {
    expect(() => readPage("General Fund Revenue Summary\n 4301* Property Taxes 1,000")).toThrow(
      /no column header/,
    );
  });

  it("reads a summary over two pages, checks every subtotal, and keeps fund balance apart", () => {
    const ctx = ctxOf({ 4: REVENUE_1, 5: REVENUE_2 });
    // The folio check wants "printed page N" at the foot: page 4 prints 3, page 5 prints 4.
    const r = revenueSummary(ctx, "fy2027-proposed", [4, 5], 2027);
    expect(r.column).toBe("Estimated FY 2027");
    expect(amount(r.total)).toBe(73_220_000);
    expect(r.fundBalance && amount(r.fundBalance)).toBe(3_000_000);
    expect(r.subtotals.map((s) => s.label)).toEqual([
      "Taxes, Fees & Permits",
      "Total Transfers from Other Funds",
      "Total Reimbursements & Other",
    ]);
    expect(r.lines.map((l) => l.pageLabel)).toContain("printed page 4");
    expect(r.lines.find((l) => l.label === "Municipal Court Fund")?.code).toBe("436904/5");
  });

  it("refuses a group that does not add up to its subtotal", () => {
    const ctx = ctxOf({
      4: REVENUE_1.replace("72,570,000\n", "72,570,001\n"),
      5: REVENUE_2,
    });
    expect(() => revenueSummary(ctx, "fy2027-proposed", [4, 5], 2027)).toThrow(
      /Taxes, Fees & Permits: the rows add up to 72570000, the book prints 72570001/,
    );
  });

  it("refuses a book whose header names another fiscal year", () => {
    const ctx = ctxOf({ 4: REVENUE_1, 5: REVENUE_2 });
    expect(() => readPages(ctx, "fy2026-adopted", [4, 5], 2026, /^Total Revenue$/)).toThrow(
      /column is FY 2027/,
    );
  });

  it("reads the original budget of the year before from a row that prints every column", () => {
    const ctx = ctxOf({ 4: REVENUE_1, 5: REVENUE_2 });
    const t = readPages(ctx, "fy2027-proposed", [4, 5], 2027, /^Total Revenue$/);
    const total = lastOf(t.rows);
    expect(originalOf(t, total)).toBe(73_135_000);
    const partial = must(
      t.rows.find((r) => r.label === "Property Taxes"),
      "t.rows.find(…)",
    );
    expect(() => originalOf(t, partial)).toThrow(/prints 5 of 6 columns/);
  });

  it("writes dates in words", () => {
    expect(inWords("2025-03-17")).toBe("March 17, 2025");
    expect(() => inWords("2025-13-01")).toThrow();
  });
});

describe("stage aliases: the cover's edition decides, not the column header", () => {
  it("reads the approved books' columns as adopted, whatever the header says", () => {
    for (const label of [
      "Municipal Budget FY 2026, Approved March 17, 2025: General Fund Expenditure Summary: Proposed FY 2026",
      "Municipal Budget FY 2025, Approved March 18, 2024: General Fund Expenditure Summary: Requested FY 2025",
      "Municipal Budget FY 2023, Approved by City Council March 21, 2022: General Fund Expenditure Summary: Approved FY 2023",
      "Municipal Budget FY 2022, Approved by Council March 15, 2021: General Fund Revenue Summary: Estimated FY 2022",
      "Municipal Budget FY 2026, Approved March 17, 2025: General Fund Expenditure Summary by Department: Proposed FY 2026",
    ])
      expect(aliasStage(label)).toBe("adopted");
  });

  it("reads the presented book's revenue column as proposed", () => {
    expect(
      aliasStage(
        "Municipal Budget FY 2027, Presented March 2, 2026: General Fund Revenue Summary: Estimated FY 2027",
      ),
    ).toBe("proposed");
  });

  it("matches no other year's column, no other column and no bare header", () => {
    for (const label of [
      // Another year's column of the same book.
      "Municipal Budget FY 2026, Approved March 17, 2025: General Fund Expenditure Summary: Proposed FY 2027",
      "Municipal Budget FY 2027, Presented March 2, 2026: General Fund Revenue Summary: Estimated FY 2026",
      // Actuals, amendments, the current budget.
      "Municipal Budget FY 2026, Approved March 17, 2025: General Fund Expenditure Summary: Actual FY 2024",
      "Municipal Budget FY 2026, Approved March 17, 2025: General Fund Revenue Summary: Current FY 2025",
      // The presented book's spending needs no alias; its revenue alias does not read spending.
      "Municipal Budget FY 2027, Presented March 2, 2026: General Fund Expenditure Summary: Proposed FY 2027",
      // Other funds' summaries.
      "Municipal Budget FY 2026, Approved March 17, 2025: Parking System Revenue Summary: Estimated FY 2026",
      // Bare headers, as any other place prints them.
      "Proposed FY 2026",
      "Estimated FY 2027",
    ])
      expect(aliasStage(label)).toBeNull();
  });
});
