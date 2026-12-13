// North Dakota's readers (pipeline/budgets/nd/readers.ts) on page text as pdftotext -layout prints
// it: OMB's executive recommendation by agency and its revenue forecast, the Legislative
// Council's legislative appropriations by budget and Total Appropriations Summary, and the Final
// Budget Status Report's revenues. Also the revenue alias in nd/aliases.ts. No raw files needed.
import { describe, expect, it } from "vitest";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";
import { ALIASES } from "../../pipeline/budgets/nd/aliases.ts";
import {
  printedFolio,
  readAppropriationsSummary,
  readExecutiveRecommendation,
  readLegislativeAppropriations,
  readRevenueByMajorSource,
  readStatusEstimatedRevenue,
  readStatusRevenues,
} from "../../pipeline/budgets/nd/readers.ts";

const EXEC_2027_PAGE = [
  "Comparison of 2025-27 Legislative Base and 2027-29 Base Budget Request and Executive Recommendation",
  "                                                Legislative Base                      Base Budget Request                Executive Recommendation",
  "           Category/Agency              General Fund       Total Funds           General Fund       Total Funds        General Fund         Total Funds",
  "Agriculture and Economic Development",
  "601 Commerce                                  35,336,909            88,448,026        32,156,111         85,365,163         25,091,626          165,601,381",
  "627 Upper Great Plains Transportation          5,507,259            25,595,490         5,585,493         25,851,140          5,970,334           26,687,367",
  "Institute",
  "628 Branch Research Centers                   21,970,567            43,820,750        22,569,425         44,591,816         23,501,051           45,803,733",
  "670 Racing Commission                            488,818              666,042            496,276            673,892                   -                    -",
  "Natural Resources/Transportation",
  "Total All Categories                     $6,111,870,565    $18,097,079,253        $6,034,209,312    $18,446,266,665     $6,390,964,655      $20,377,439,811",
].join("\n");

const EXEC_2025_PAGE = [
  "413 Dept. of Financial Institutions                     0         10,349,756               0      (10,349,756)                  0                0 /1",
  "414 Securities Department                               0          3,169,193               0          244,068                   0        3,413,261",
  "TOTAL ALL BUDGETS                                                         $5,755,098,616       $16,520,149,516    $845,017,956    $3,378,531,643    $6,600,116,572    $19,898,681,159",
].join("\n");

const LC_2019_PAGE_1 = [
  "                                                                     Legislative Appropriation          Legislative Appropriation           Increase (Decrease) From",
  "       Budget                                                                 2017-19                            2019-21                        2017-19 to 2019-21",
  "        No.                            Budget                     General Fund        Total Funds    General Fund        Total Funds     General Fund        Total Funds",
  "         401       Insurance Commissioner                                              $25,793,430                         $28,734,703                         $2,941,273",
  "                Public Safety",
  "         504       Highway Patrol                                   $42,527,428        $60,866,706     $44,295,405        $61,494,103       $1,767,977           $627,397",
  "         530       Department of Corrections and Rehabilitation     214,336,704        253,600,864     229,678,076        271,633,965       15,341,372         18,033,101",
  "         540       Adjutant General                                  16,436,554        124,611,332      18,622,814         73,437,471        2,186,260        (51,173,861)",
  "                    Department of Emergency Services                  9,449,868         99,743,570       8,948,383         74,618,768         (501,485)       (25,124,802)",
  "                Total Public Safety                                $282,750,554       $538,822,472    $301,544,678       $481,184,307      $18,794,124       ($57,638,165)",
].join("\n");

const LC_2019_PAGE_2 = [
  "                                                                           Legislative Appropriation              Legislative Appropriation          Increase (Decrease) From",
  "       Budget                                                                       2017-19                                2019-21                       2017-19 to 2019-21",
  "        No.                            Budget                           General Fund        Total Funds        General Fund        Total Funds    General Fund        Total Funds",
  "                Transportation",
  "         801       Department of Transportation                                     $0      $1,270,504,868         $2,500,000    $1,464,745,404      $2,500,000       $194,240,536",
  "                Total Transportation                                                $0      $1,270,504,868         $2,500,000    $1,464,745,404      $2,500,000       $194,240,536",
  "                TOTAL APPROPRIATIONS                                    $4,310,262,641     $13,553,086,452     $4,843,563,166   $14,690,597,737    $533,300,525     $1,137,511,285",
].join("\n");

const SUMMARY_2019 = [
  "                   TOTAL APPROPRIATIONS SUMMARY                                                    5.   Legislative action estimated to have a major impact on transfers and",
  "                            2017-19                                      2019-21                        other sources of revenue to the general fund includes:",
  "                          Legislative              Increase            Legislative",
  "                                                                                                        a. House Bill No. 1014 transfers $140 million from Bank of North",
  "                         Appropriations           (Decrease)          Appropriations",
  "                                                                                                             Dakota profits to the general fund.",
  " General fund              $4,425,822,822           $417,740,344        $4,843,563,166",
  " Estimated income           9,253,832,882            593,201,689         9,847,034,571                  b. Senate Bill No. 2015 transfers $764.4 million from the strategic",
  " Total all funds          $13,679,655,704         $1,010,942,033        $14,690,597,737                      investment and improvements fund (SIIF) to the general fund and",
].join("\n");

const REVENUE_2019 = [
  "                                  Comparison of General Fund Revenue by Major Source",
  "                                        For Bienniums 2011-13 through 2019-21",
  "                                                                                                  Revised         Executive",
  "                                               Actual           Actual           Actual           Forecast        Forecast",
  "Revenue Source                                2011-13          2013-15           2015-17          2017-19          2019-21",
  "  Sales and Use Taxes                       $2,196,977,793   $2,478,246,782    $1,717,867,835   $1,766,360,206   $1,928,091,000",
  "  Financial Institutions Tax                    11,236,510       (4,985,620)        1,309,357",
  "    Total Tax Revenue                       $4,530,367,522   $4,917,898,794    $3,437,604,097   $3,681,849,300   $4,467,057,286",
  "  Bank of North Dakota Profits                                                  $100,000,000     $140,000,000     $140,000,000",
  "  Tobacco Settlement Funds",
  "  Budget Stabilization Fund                                                       572,485,454",
  "Total Revenues                              $5,155,854,560   $5,801,797,507    $4,949,205,413   $4,621,871,872   $4,935,448,310",
].join("\n");

const STATUS_REVENUES_2025 = [
  "2025-27 Biennium                                    State of North Dakota                             69th Legislative Assembly",
  "                                                 Final Budget Status Report",
  "                                                  General Fund Revenues",
  "                                                     As of July 15, 2025",
  "",
  "    Revenue Type                               2025 Base Budget                                     2025 Current",
  "                                               Revenue Forecast               Increase (Decrease)   Budget Status",
  "",
  "    Beginning balance                               $1,112,603,484                    $41,369,976    $1,153,973,460",
  "    Sales and use tax                               $2,626,800,000                  ($82,800,000)    $2,544,000,000",
  "    Motor vehicle excise tax                          $177,100,000                   ($2,116,499)     $174,983,501",
  "    Coal conversion tax                                $21,350,000                  ($21,350,000)               $0",
  "    Transfer - Bank of North Dakota                   $140,000,000                             $0     $140,000,000",
  "    Transfer - Legacy earnings fund                   $311,699,104                 ($311,699,104)               $0",
  "    Total                                           $6,805,297,683                 ($322,162,841)    $6,483,134,842",
].join("\n");

const STATUS_SUMMARY_2025 = [
  "                                 Add estimated revenue                                                   $5,329,161,382",
  "                                                              Base Budget                   Legislative Changes           Current Budget Status",
  "Add estimated revenue                                            $5,692,694,199                   ($363,532,817)                   $5,329,161,382",
  "                                                              Base Budget                   Legislative Changes           Current Budget Status",
].join("\n");

describe("North Dakota executive recommendation", () => {
  it("reads the last two of six figures, joins a wrapped name and reads a dash as none", () => {
    const t = readExecutiveRecommendation([EXEC_2027_PAGE], /^\s*Total All Categories/, 1);
    expect(t.rows.map((r) => [r.number, r.label, r.general, r.total])).toEqual([
      ["601", "Commerce", 25_091_626, 165_601_381],
      ["627", "Upper Great Plains Transportation Institute", 5_970_334, 26_687_367],
      ["628", "Branch Research Centers", 23_501_051, 45_803_733],
      ["670", "Racing Commission", 0, 0],
    ]);
    expect(t.total).toEqual({
      label: "Total All Categories",
      general: 6_390_964_655,
      total: 20_377_439_811,
      pageIndex: 1,
    });
  });

  it("drops a footnote marker after the last figure", () => {
    const t = readExecutiveRecommendation([EXEC_2025_PAGE], /^\s*TOTAL ALL BUDGETS/, 1);
    expect(t.rows.map((r) => [r.number, r.general, r.total])).toEqual([
      ["413", 0, 0],
      ["414", 0, 3_413_261],
    ]);
    expect([t.total.general, t.total.total]).toEqual([6_600_116_572, 19_898_681_159]);
  });

  it("stops on a row that does not hold six figures", () => {
    const bad = EXEC_2025_PAGE.replace("3,169,193", "");
    expect(() => readExecutiveRecommendation([bad], /^\s*TOTAL ALL BUDGETS/, 1)).toThrow(
      /holds 5 figures/,
    );
  });
});

describe("North Dakota legislative appropriations", () => {
  it("places each figure under its column, keeps a budget printed under another, and stops at the total", () => {
    const t = readLegislativeAppropriations([LC_2019_PAGE_1, LC_2019_PAGE_2], 1);
    expect(t.rows.map((r) => [r.number, r.label, r.general, r.total, r.pageIndex])).toEqual([
      ["401", "Insurance Commissioner", 0, 28_734_703, 1],
      ["504", "Highway Patrol", 44_295_405, 61_494_103, 1],
      ["530", "Department of Corrections and Rehabilitation", 229_678_076, 271_633_965, 1],
      ["540", "Adjutant General", 18_622_814, 73_437_471, 1],
      ["540", "Department of Emergency Services", 8_948_383, 74_618_768, 1],
      ["801", "Department of Transportation", 2_500_000, 1_464_745_404, 2],
    ]);
    expect(t.total).toEqual({
      label: "TOTAL APPROPRIATIONS",
      general: 4_843_563_166,
      total: 14_690_597_737,
      pageIndex: 2,
    });
  });

  it("reads the Total Appropriations Summary beside another column of text", () => {
    expect(readAppropriationsSummary(SUMMARY_2019, "2019-21")).toEqual({
      generalFund: 4_843_563_166,
      estimatedIncome: 9_847_034_571,
      totalAllFunds: 14_690_597_737,
      column: "2019-21 Legislative Appropriations",
    });
    expect(() => readAppropriationsSummary(SUMMARY_2019, "2021-23")).toThrow(/no 2021-23/);
  });
});

describe("North Dakota revenue", () => {
  it("reads the executive forecast column, leaving out rows blank in it and subtotals", () => {
    const r = readRevenueByMajorSource(REVENUE_2019, "2019-21");
    expect(r.rows).toEqual([
      { label: "Sales and Use Taxes", amount: 1_928_091_000 },
      { label: "Bank of North Dakota Profits", amount: 140_000_000 },
    ]);
    expect(r.total).toEqual({ label: "Total Revenues", amount: 4_935_448_310 });
    expect(() => readRevenueByMajorSource(REVENUE_2019, "2017-19")).toThrow(/not the last column/);
  });

  it("reads the current budget status and keeps the beginning balance apart", () => {
    const r = readStatusRevenues(STATUS_REVENUES_2025);
    expect(r.beginningBalance).toEqual({ label: "Beginning balance", amount: 1_153_973_460 });
    expect(r.rows).toEqual([
      { label: "Sales and use tax", amount: 2_544_000_000 },
      { label: "Motor vehicle excise tax", amount: 174_983_501 },
      { label: "Transfer - Bank of North Dakota", amount: 140_000_000 },
    ]);
    expect(r.total.amount).toBe(6_483_134_842);
    expect(readStatusEstimatedRevenue(STATUS_SUMMARY_2025)).toEqual({
      label: "Add estimated revenue",
      amount: 5_329_161_382,
    });
  });

  it("finds a page's printed folio", () => {
    expect(printedFolio("text\n\nNorth Dakota Legislative Council      C-4      July 2025\n")).toBe(
      "C-4",
    );
    expect(printedFolio("text\n                         15\n")).toBe("15");
    expect(printedFolio("text\n")).toBeNull();
  });
});

describe("North Dakota stage alias", () => {
  it("reads OMB's executive forecast as proposed, and no other column", () => {
    expect(ALIASES).toHaveLength(1);
    expect(
      aliasStage("Comparison of General Fund Revenue by Major Source: Executive Forecast 2027-29"),
    ).toBe("proposed");
    expect(
      aliasStage("Comparison of General Fund Revenues by Major Source: Executive Forecast 2025-27"),
    ).toBe("proposed");
    for (const other of [
      "Comparison of General Fund Revenue by Major Source: Revised Forecast 2025-27",
      "Comparison of General Fund Revenue by Major Source: Actual 2023-25",
      "Executive Forecast 2027-29",
      "2025 Current Budget Status",
      "Legislative Appropriation 2025-27",
    ])
      expect(aliasStage(other)).toBeNull();
  });
});
