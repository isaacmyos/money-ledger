// Idaho's readers (pipeline/budgets/id/readers.ts): rows and figures, a figure cut off at the PDF's
// column edge, the Executive Budget's "Agency Summary by Fund" blocks (page furniture, agency
// numbers, a block running onto the next page, FY 2023's wrapped figures), the Legislative Fiscal
// Report's revenue table (group subtotals, rows printing only some columns), and folios. The page
// text below is copied from the books as pdftotext -layout prints it.
import { describe, expect, it } from "vitest";
import { govRecColumn, lfrRevenueColumn } from "../../pipeline/budgets/id/16.ts";
import {
  agencyName,
  amountOf,
  ebFolio,
  lfrFolio,
  readAgencySummaryByFund,
  readRevenueTable,
  splitRow,
} from "../../pipeline/budgets/id/readers.ts";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";

function ctxOf(pages: Record<string, string[]>): PlaceContext {
  return {
    doc: () => {
      throw new Error("not used");
    },
    pageText: (doc, page) => {
      const text = pages[`${doc}#${page}`];
      if (text === undefined) throw new Error(`no page ${doc}#${page}`);
      return text.join("\n");
    },
    json: () => null,
    htmlText: () => "",
  };
}

describe("rows and figures", () => {
  it("splits a label from its figures, dropping a lone dollar sign", () => {
    expect(
      splitRow("Total                       $          3,499,100                 $3,399,100"),
    ).toEqual({
      label: "Total",
      figures: ["3,499,100", "$3,399,100"],
    });
    expect(splitRow("  Federal                           -          2,430,700").figures).toEqual([
      "-",
      "2,430,700",
    ]);
  });

  it("reads figures and refuses one cut off at the column edge", () => {
    expect(amountOf("$14,437,733,800")).toBe(14437733800);
    expect(amountOf("(1,169,400)")).toBe(-1169400);
    expect(amountOf("4,864.94")).toBe(4864.94);
    expect(amountOf("-")).toBeNull();
    expect(() => amountOf("10,468,298,")).toThrow(/cut off/);
    expect(() => amountOf("1,091,283,20")).toThrow(/cut off/);
  });

  it("drops the agency number some editions print", () => {
    expect(agencyName("100 - Senate")).toBe("Senate");
    expect(agencyName("Department of Health and Welfare")).toBe("Department of Health and Welfare");
  });
});

// FY 2027 Executive Budget, Section C, pages 1 and 11 (shortened).
const C1 = [
  "Statewide Summary Reports",
  "",
  "                                           Agency Summary by Fund",
  "   Agency Name              FY 2025         FY 2025           FY 2026         FY 2026        FY 2027           FY 2027",
  "",
  "    Fund Type                Approp         Actual             Approp         Estimate       Request           Gov Rec",
  "",
  "   100 - Senate",
  "   General                     3,149,100      3,149,100          3,149,100       3,149,100      3,149,100         3,149,100",
  "                    Total     $3,149,100     $3,149,100         $3,149,100      $3,149,100     $3,149,100        $3,149,100",
  "",
  "   102 - Legislative Services Office",
  "   General                     8,871,700      8,545,100          9,262,800       8,984,900      9,295,700         9,128,800",
  "   Dedicated                   2,656,700      1,758,700          2,624,000       2,624,000      2,698,200         2,655,800",
  "",
  "Statewide Reports                                         Section C - 1                                FY 2027 Executive Budget",
];
const C2 = [
  "Statewide Summary Reports",
  "                                           Agency Summary by Fund",
  "   Agency Name              FY 2025         FY 2025           FY 2026         FY 2026        FY 2027           FY 2027",
  "    Fund Type                Approp         Actual             Approp         Estimate       Request           Gov Rec",
  "   Federal                     2,915,300        484,600                   -      2,430,700                -               -",
  "                    Total    $14,443,700    $10,788,400        $11,886,800     $14,039,600    $11,993,900       $11,784,600",
  "",
  "   Statewide Totals",
  "   General                    5,319,417,400     5,332,909,200      5,623,940,500     5,718,093,900     5,854,081,000      5,631,918,100",
  "                    Total   $15,561,857,600   $13,041,486,000    $14,101,577,200   $15,632,609,700   $14,373,539,800    $14,437,733,800",
  "",
  "Statewide Reports                                               Section C - 11                                    FY 2027 Executive Budget",
];

describe("Agency Summary by Fund", () => {
  it("reads each agency's block, across a page break, and the statewide totals", () => {
    const blocks = readAgencySummaryByFund(ctxOf({ "c#1": C1, "c#2": C2 }), "c", 1, 2);
    expect(blocks.map((b) => b.name)).toEqual([
      "100 - Senate",
      "102 - Legislative Services Office",
      "Statewide Totals",
    ]);
    const lso = blocks[1];
    expect(lso?.funds.map((f) => f.label)).toEqual(["General", "Dedicated", "Federal"]);
    expect(lso?.funds.map((f) => f.page)).toEqual([1, 1, 2]);
    expect(lso?.total?.figures[5]).toBe("$11,784,600");
    expect(blocks[2]?.total?.figures[5]).toBe("$14,437,733,800");
  });

  it("passes over a figure wrapped out of an earlier column and reads the row's last column", () => {
    // FY 2023, page 2: the Executive Office of the Governor's Federal line.
    const page = [
      "                          FY 2021         FY 2021        FY 2022       FY 2022        FY 2023       FY 2023",
      "                          Approp           Actual        Approp        Estimate       Request       Gov Rec",
      "Executive Office of the Governor",
      "  General                  2,154,700           2,051,900        2,305,500     2,305,500      2,330,500    2,413,500",
      "  Dedicated                2,000,000          (2,000,000)       2,000,000     2,000,000      2,000,000    2,000,000",
      "                                             1,091,283,20",
      "  Federal               175,746,400                                     0   970,785,800              0             0",
      "                                                        0",
      "              Total     179,901,100          1,091,335,10       4,305,500   975,091,300      4,330,500    4,413,500",
    ];
    const [block] = readAgencySummaryByFund(ctxOf({ "c#1": page }), "c", 1, 1);
    expect(block?.funds[2]?.figures).toEqual(["?", "175,746,400", "0", "970,785,800", "0", "0"]);
    expect(block?.total?.figures[5]).toBe("4,413,500");
  });

  it("refuses a figure wrapped in the last column", () => {
    const page = [
      "                          FY 2021         FY 2021        FY 2022       FY 2022        FY 2023       FY 2023",
      "Department of Health and Welfare",
      "  Dedicated               456,755,000   389,326,800     496,725,300     519,218,900     524,293,951    529,638,242",
      "                                                                                        1,016,975,78   1,014,309,61",
      "  General                 820,953,300   680,115,100     947,381,400     871,167,300",
    ];
    expect(() => readAgencySummaryByFund(ctxOf({ "c#1": page }), "c", 1, 1)).toThrow(
      /wraps in the last column/,
    );
  });
});

// The 2023 Legislative Fiscal Report, page 24 (shortened).
const REVENUE_2023 = [
  "                                                                                    Revenue Estimates",
  "                                            FY2022                      FY 2023                             FY 2024",
  "      REVENUE SOURCE                       Collection        Forecast        Law Changes         Forecast        Law Changes",
  "",
  "      Individual Income Tax              $2,602,646,946    $2,180,807,300    $2,181,170,300    $2,162,795,000    $2,159,058,000",
  "      Sales Tax                           2,195,372,931     2,319,187,400     2,317,587,400     2,077,892,900     1,987,692,900",
  "        H1-2022 Extraordinary Session                                                             330,000,000       330,000,000",
  "      Total Sales Tax                     2,195,372,931     2,319,187,400     2,317,587,400     2,407,892,900     2,317,692,900",
  "      Product Taxes",
  "       Cigarette Tax                              1,288,100                                      0",
  "       Tobacco Tax                           11,931,810       12,772,200          12,772,200      13,986,900          13,986,900",
  "      Total Product Taxes                    84,243,480       71,697,100          71,697,100      75,398,100          75,398,100",
  "                                         ———————           ———————           ———————           ———————           ———————",
  "                   TOTAL REVENUES*        $6,197,598,500   $5,867,925,400     $5,866,723,400   $5,547,111,500     $5,783,209,500",
];

describe("LFR revenue table", () => {
  it("reads sources, leaves out subtotals, and places rows that print only some columns", () => {
    const { rows, total } = readRevenueTable(ctxOf({ "lfr#24": REVENUE_2023 }), "lfr", 24);
    expect(rows.map((r) => r.label)).toEqual([
      "Individual Income Tax",
      "Sales Tax",
      "H1-2022 Extraordinary Session",
      "Tobacco Tax",
    ]);
    expect(rows[2]?.figures).toEqual(["-", "-", "-", "330,000,000", "330,000,000"]);
    expect(total.label).toBe("TOTAL REVENUES*");
    expect(total.figures[4]).toBe("$5,783,209,500");
  });
});

describe("folios and column labels", () => {
  it("reads the printed page numbers", () => {
    const lfr = ctxOf({
      "lfr#45": [
        "x",
        "2026 Idaho Legislative Fiscal Report                       37                                                Statewide Report",
        "",
      ],
    });
    expect(lfrFolio(lfr, "lfr", 45)).toBe("printed page 37 (Statewide Reports)");
    expect(ebFolio(ctxOf({ "c#1": C1 }), "c", 1)).toBe("printed page C-1");
    const fy2025 = ctxOf({
      "a#5": [
        "Budget Summary                                                                                5                                                        FY 2025 Executive Budget",
      ],
    });
    expect(ebFolio(fy2025, "a", 5)).toBe("printed page 5");
  });

  it("reads the approved aliases' columns as their stage, and no other column", () => {
    expect(aliasStage(govRecColumn(2027))).toBe("proposed");
    expect(aliasStage(lfrRevenueColumn(2027))).toBe("adopted");
    for (const other of ["Approp", "Actual", "Estimate", "Request"]) {
      expect(aliasStage(`Agency Summary by Fund: FY 2027 ${other}`)).toBeNull();
      expect(
        aliasStage(`General Fund Revenue Collections and Estimates: FY 2027 ${other}`),
      ).toBeNull();
    }
    expect(
      aliasStage("General Fund Revenue Collections and Estimates: FY 2027 January Forecast"),
    ).toBeNull();
    expect(aliasStage("FY 2027 Gov Rec")).toBeNull();
    expect(aliasStage("FY 2027 With Law Changes")).toBeNull();
  });

  it("records the alias columns with their table titles", () => {
    expect(govRecColumn(2027)).toBe("Agency Summary by Fund: FY 2027 Gov Rec");
    expect(lfrRevenueColumn(2027)).toBe(
      "General Fund Revenue Collections and Estimates: FY 2027 With Law Changes",
    );
  });
});
