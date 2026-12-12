// Phoenix's readers (pipeline/budgets/phoenix/books.ts) and its stage alias
// (pipeline/budgets/phoenix/aliases.ts). The page text below copies the layout of the City's
// schedules and of the Trial Budget's revenue table, as pdftotext -layout prints them.
import { describe, expect, it } from "vitest";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import { ALIASES } from "../../pipeline/budgets/phoenix/aliases.ts";
import {
  folioLabel,
  millions,
  rowFigures,
  scheduleTable,
  tidyPercents,
  trialRevenueRows,
  trialRevenueTable,
} from "../../pipeline/budgets/phoenix/books.ts";

const ctxOf = (pages: Record<number, string>): PlaceContext => ({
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
});

const SCHEDULE_2 = [
  "                                                 SCHEDULE 2",
  "                                     PROPOSED REVENUES BY MAJOR SOURCE",
  "",
  "                                            2024-25     2025-26         Decrease from      2026-27      Decrease from",
  "Revenue Source                              Actuals     Estimate       2024-25 Actuals     Budget      2025-26 Estimate",
  "",
  "GENERAL FUND",
  "Local Taxes and Related Fees",
  "Local Sales Tax 1/                           705,357      797,562                 13.1%     811,787                1.8%",
  "Privilege License Fees                         3,462           2,503              -27.7%      2,503                0.0%",
  "   Subtotal                                  708,819      800,065                 12.5%     814,290                1.8%",
  "Hazardous Materials Inspection Fee             1,431           2,080              45.3%       2,798               34.5%",
  "Transit 2000                                       9           -                -100.0%           -                  NA",
  "Library Fees                                     426            40              +100.0%         410            +100%",
  "",
  "TOTAL GENERAL FUNDS                           710,676      802,185                  4.2%     817,498               3.5%",
  "",
  "                                                        189",
].join("\n");

const SCHEDULE_1 = [
  "                                               Fund Balance     Revenue 1/      Proceeds         Transfers-In Transfers-Out         Total         Operating        Capital      Debt Service        Total         Balance",
  "General Funds",
  "General Fund                                         259,248         458,839             5,500       1,546,158       (168,533)      2,101,211       2,041,223          59,989                  -    2,101,211                 -",
  "Total General Funds                                  259,248         458,839             5,500       1,546,158       (168,533)      2,101,211       2,041,223          59,989                  -    2,101,211                 -",
  "Special Revenue Funds",
  "Regional Transit                                      (3,185)        82,429               -             -                 -      79,243         61,925         17,839                -        79,764             (521) 2/",
  "Transportation 2050                                  490,448          55,009             1,530        434,840         (23,622)        958,205         323,698         217,924                -        541,622         416,583",
  "Total Special Revenue Funds                          487,263         137,438             1,530        434,840         (23,622)      1,037,448         385,623         235,763                -        621,386         416,062",
  "Total Operating Funds                                746,511         596,277             7,030      1,980,998       (192,155)      3,138,659       2,426,846         295,752                -    2,722,597         416,062",
  "",
  "                                                        188",
].join("\n");

const TRIAL = [
  "The table below summarizes the estimated GF revenues and the primary reason for the variance:",
  "GF Revenue Category       2025-26     2026-27     Amount     Percent  Primary Reason for Difference",
  "(millions)                Estimate    Estimate    Change     Change",
  "Local Taxes                  $820.0     $834.4      $14.4       1.8% Assume moderate growth",
  "                                                                     Based on collections received",
  "State Shared Income",
  "                              326.1       352.0       25.9      7.9%",
  "Tax                                                                  two years prior",
  "User Fees & Non-                                                     Projected decline in interest",
  "                              208.0      (20.9)     (228.9)  -110.0%",
  "Taxes                                                                earnings.",
  "Total                      $1,354.1    $1,165.5   $(188.6)    -13.9%",
  "                                                                                                          31",
].join("\n");

describe("tidyPercents", () => {
  it("drops the plus of a percent, reads NA as a dash and keeps a label's trailing number", () => {
    const text = tidyPercents(
      "Library Fees   426   40   +100.0%   410   +100%\nCity Improvement   23   -   -100.0%   -   NA",
    );
    expect(text).toContain("40   100.0%   410   100%");
    expect(text).toMatch(/-100\.0% {3}- {3}-$/m);
    expect(tidyPercents("Transportation 2050   490,448")).not.toMatch(/Transportation 2050/);
  });
  it("drops a footnote marker after a row's last figure, not one inside the label", () => {
    expect(tidyPercents("Regional Transit   (3,185)   (521) 2/")).toBe(
      "Regional Transit   (3,185)   (521)",
    );
    expect(tidyPercents("Local Sales Tax 1/   705,357")).toBe("Local Sales Tax 1/   705,357");
  });
});

describe("scheduleTable", () => {
  const ctx = ctxOf({ 198: SCHEDULE_2, 197: SCHEDULE_1 });
  const meta = {
    id: "t",
    scope: "general_fund" as const,
    basisKey: "b",
    precision: 1000,
    scale: 1000,
    doc: "d",
    pageLabel: "printed page 189",
    title: "Schedule 2",
  };
  it("reads the budget column, skipping headings, subtotals and NA rows, footnotes out of names", () => {
    const table = scheduleTable(ctx, {
      ...meta,
      page: 198,
      measure: "revenue",
      dimension: "source",
      layout: {
        start: /^\s*Revenue Source\b/,
        end: /^TOTAL GENERAL FUNDS$/,
        columns: 5,
        skip: /^[^0-9]*$|^\s*(Page\s+)?\d{1,3}\s*$|^\s*Subtotal\b/,
      },
      column: 3,
      columnLabel: "2026-27 Budget",
    });
    expect(table.lines.map((l) => [l.original, l.name, l.amount])).toEqual([
      ["Local Sales Tax 1/", "Local Sales Tax", 811_787_000],
      ["Privilege License Fees", "Privilege License Fees", 2_503_000],
      ["Hazardous Materials Inspection Fee", "Hazardous Materials Inspection Fee", 2_798_000],
      ["Library Fees", "Library Fees", 410_000],
    ]);
    expect(table.total.amount).toBe(817_498_000);
    expect(table.lines.reduce((a, l) => a + l.amount, 0)).toBe(table.total.amount);
  });
  it("keeps a label that ends in a number whole, and its receipt's row as printed", () => {
    const table = scheduleTable(ctx, {
      ...meta,
      page: 197,
      measure: "spending",
      scope: "all_funds",
      dimension: "fund",
      layout: {
        start: /\bRevenue\b.*\bProceeds\b/,
        end: /^Total Operating Funds$/,
        columns: 11,
        skip: /^[^0-9]*$|^\s*\d{1,3}\s*$|^\s*Total (General|Special Revenue|Enterprise) Funds\b/,
      },
      column: 9,
      columnLabel: "2026-27 Budget: Expenditures, Total",
    });
    expect(table.lines.map((l) => [l.original, l.key, l.receipt.row, l.amount])).toEqual([
      ["General Fund", "general-fund", "General Fund", 2_101_211_000],
      ["Regional Transit", "regional-transit", "Regional Transit", 79_764_000],
      ["Transportation 2050", "transportation-2050", "Transportation 2050", 541_622_000],
    ]);
    expect(table.total.amount).toBe(2_722_597_000);
  });
  it("reads one row's figures for the agreement checks", () => {
    const row = rowFigures(
      ctx,
      "d",
      197,
      { start: /\bRevenue\b.*\bProceeds\b/, end: /^Total Operating Funds$/, columns: 11 },
      /^Transportation 2050$/,
    );
    expect(row[9]).toBe(541_622);
    expect(row[8]).toBeNull();
  });
});

describe("the Trial Budget's revenue table", () => {
  const years = { prior: "2025-26", budget: "2026-27" };
  it("joins labels set around their figures and drops the reasons", () => {
    const rows = trialRevenueRows(TRIAL, years);
    expect(rows.map((r) => r.label)).toEqual([
      "Local Taxes",
      "State Shared Income Tax",
      "User Fees & Non-Taxes",
      "Total",
    ]);
    expect(rows[2]?.figures).toEqual(["208.0", "(20.9)", "(228.9)", "-110.0%"]);
  });
  it("reads the budget year's column in dollars, with the printed total", () => {
    const table = trialRevenueTable(ctxOf({ 20: TRIAL }), {
      id: "t",
      measure: "revenue",
      scope: "general_fund",
      dimension: "source",
      basisKey: "b",
      precision: 100_000,
      doc: "d",
      page: 20,
      pageLabel: "printed page 31",
      title: "Budgeted revenue estimate (GF Revenue Category)",
      years,
      columnLabel: "City Manager's Trial Budget, GF Revenue Category (millions): 2026-27 Estimate",
    });
    expect(table.lines.map((l) => l.amount)).toEqual([834_400_000, 352_000_000, -20_900_000]);
    expect(table.total.amount).toBe(1_165_500_000);
    expect(table.lines.every((l) => l.receipt.column?.endsWith("2026-27 Estimate"))).toBe(true);
  });
  it("refuses a table whose header does not name the budget year after the prior year", () => {
    expect(() => trialRevenueRows(TRIAL, { prior: "2026-27", budget: "2025-26" })).toThrow(
      /does not print 2026-27 before 2025-26/,
    );
    expect(() => trialRevenueRows(TRIAL, { prior: "2026-27", budget: "2027-28" })).toThrow(
      /no "GF Revenue" header/,
    );
  });
  it("converts millions to whole dollars", () => {
    expect(millions("$1,991.4")).toBe(1_991_400_000);
    expect(millions("$(59.7)")).toBe(-59_700_000);
  });
});

describe("folioLabel", () => {
  it("names a page by its printed number, or by its PDF page when it prints none", () => {
    const ctx = ctxOf({ 1: "text\n\n   188\n", 2: "text\n Page 56\n", 3: "Total  $1.0" });
    expect(folioLabel(ctx, "d", 1)).toBe("printed page 188");
    expect(folioLabel(ctx, "d", 2)).toBe("printed page 56");
    expect(folioLabel(ctx, "d", 3)).toBe("PDF page 3 (no printed page number)");
  });
});

describe("Phoenix's stage alias (awaiting the budgets lead's approval)", () => {
  it("is declared without an approval date until the lead approves it", () => {
    expect(ALIASES).toHaveLength(1);
    expect(ALIASES[0]?.approved).toBeUndefined();
  });
  it("names the Trial Budget's revenue column as proposed", () => {
    expect(
      aliasStage(
        "City Manager's Trial Budget, GF Revenue Category (millions): 2026-27 Estimate",
      ),
    ).toBe("proposed");
  });
  it("matches no bare estimate column, and no other document's", () => {
    for (const header of [
      "2026-27 Estimate",
      "2025-26 Estimate",
      "City Manager's Trial Budget, GF Revenue Category (millions): 2026-27 Actual",
      "City Manager's Proposed Budget, GF Revenue Category (millions): 2026-27 Estimate",
      "Summary Budget 2026-27, as adopted: 2026-27 Estimate",
    ])
      expect(aliasStage(header)).toBeNull();
  });
});
