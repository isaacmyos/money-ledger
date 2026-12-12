// Kentucky's readers (pipeline/budgets/ky/readers.ts): the column headers of OSBD's summaries (stage
// words over "FY 20xx", including a header that names no stage), a section's rows with the
// publishing software's stray marks, figures that wrap onto later lines, wrapped labels and folios,
// blank cells placed by where each figure ends, the General Fund Summary's rows, and quotes from the
// General Assembly's bill record.
import { describe, expect, it } from "vitest";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";
import {
  columnIndex,
  gfSummaryRows,
  placeFigures,
  readColumns,
  readRevenueEstimate,
  readSection,
  recordQuote,
  splitLine,
  wordsOf,
} from "../../pipeline/budgets/ky/readers.ts";

// The Commonwealth of Kentucky summary as the 2026-2028 Budget in Brief prints it (page 21): every
// figure but the last of a row is followed by a dash glyph, and long rows wrap.
const HEADER_2026 = [
  "                                           Commonwealth of Kentucky",
  "                                       Actual           Actual          Revised          Enacted          Enacted",
  "                                      FY 2024          FY 2025          FY 2026          FY 2027          FY 2028",
];
const UNIT_2026 = [
  "EXPENDITURES BY UNIT",
  "Executive Branch        49,234,280,232 —",
  "                                       53,247,235,231 —",
  "                                                      63,111,854,300 —",
  "                                                                     59,757,460,000 —",
  "                                                                                    60,867,223,800",
  "Legislative Branch          84,517,486 — 82,130,774 — 91,940,400 — 90,201,400 — 92,899,700",
  "Judicial Branch            499,567,889 — 551,248,900 — 549,539,800 — 548,821,400 — 557,953,900",
  "TOTAL EXPENDITURES      49,818,365,607 53,880,614,905 63,753,334,500 60,396,482,800 61,518,077,400",
  "",
  "                                           16",
];

// The Executive Branch summary of the 2022-2024 Executive Budget (Volume I, Part A, pages 9 and 10):
// stray "S" marks, "PEXPENDITURES", form-field names, a section that runs onto the next page under
// a repeated header, and a row that leaves the earlier columns blank.
const EXEC_2022_P9 = [
  "                                             Executive Branch",
  "                                      Actual                 Actual          Revised        Recommended Recommended",
  "                                     FY 2020                FY 2021          FY 2022           FY 2023     FY 2024",
  "EXPENDITURES BY FUND SOURCE                S              S              S              S",
  "General Fund                11,168,035,110 10,932,849,234 12,445,389,600 14,969,510,600 14,235,156,700",
  "Tobacco Fund                   107,562,362    118,313,542    190,754,700    108,400,000    102,200,000",
  "                                                        1",
];
const EXEC_2022_P10 = [
  "EXPENDITURES BY FUND SOURCE               S              S              S              S",
  "Road Fund                    1,514,729,181 1,386,559,248 1,764,973,800 1,726,835,400 1,677,535,300",
  "TOTAL EXPENDITURES          12,790,326,653 12,437,722,024 14,401,118,100 16,804,746,000 16,014,892,000",
  "PEXPENDITURES BY UNIT                        S                              FY4_Detail_ExpByU FY5_Detail_ExpByU",
  "General Government               1,783,082,158 2,128,902,487 2,407,476,400 2,734,814,100 2,026,130,000",
  "Education and Workforce         3,805,915,757 3,844,550,771 1,929,594,200      861,376,300    818,991,800",
  "Development",
  "Statewide                                                    33,845,000 1,312,254,200     530,764,500",
  "TOTAL EXPENDITURES              5,591,343,915 5,973,453,258 4,371,070,600 4,908,444,600 3,375,886,300",
  "                                                 2",
];

describe("Kentucky summary columns", () => {
  it("joins each stage word to the year under it", () => {
    const columns = readColumns(HEADER_2026.join("\n"));
    expect(columns.labels).toEqual([
      "Actual FY 2024",
      "Actual FY 2025",
      "Revised FY 2026",
      "Enacted FY 2027",
      "Enacted FY 2028",
    ]);
    expect(columnIndex(columns, 2027, "Enacted")).toBe(3);
    expect(() => columnIndex(columns, 2027, "Recommended")).toThrow(/no single/);
  });

  it("leaves a year without a stage word bare (the 2024-2026 Executive Budget's General Fund Summary)", () => {
    const text = [
      "                                2024-2026 EXECUTIVE BUDGET",
      "                                  GENERAL FUND SUMMARY",
      "",
      "                                                   Revised",
      "                                                   FY 2024           FY 2025           FY 2026",
    ].join("\n");
    const columns = readColumns(text);
    expect(columns.labels).toEqual(["Revised FY 2024", "FY 2025", "FY 2026"]);
    expect(columnIndex(columns, 2025, "Recommended")).toBe(1);
  });

  it("tells the Governor's column from the agencies' request for the same year", () => {
    const text = [
      "                                     Revised            Requested            Requested       Recommended Recommended",
      "                                     FY 2018             FY 2019              FY 2020           FY 2019     FY 2020",
    ].join("\n");
    const columns = readColumns(text);
    expect(columnIndex(columns, 2019, "Recommended")).toBe(3);
    expect(columns.labels[1]).toBe("Requested FY 2019");
  });
});

describe("Kentucky summary rows", () => {
  it("drops the publishing marks and keeps the figures", () => {
    expect(wordsOf("Road Fund 1,514,729,181 S 1,386,559,248 S").map((w) => w.text)).toEqual([
      "Road",
      "Fund",
      "1,514,729,181",
      "1,386,559,248",
    ]);
    expect(wordsOf("Debt Service 973,114,324 —957,168,068").map((w) => w.text)).toEqual([
      "Debt",
      "Service",
      "973,114,324",
      "957,168,068",
    ]);
    // A year in a label is not a figure.
    const row = splitLine("    Budget Reduction - FY 2026                         (77,722,900)");
    expect(row.label).toBe("Budget Reduction - FY 2026");
    expect(row.figures.map((f) => f.text)).toEqual(["(77,722,900)"]);
  });

  it("joins figures that wrap onto later lines", () => {
    const columns = readColumns(HEADER_2026.join("\n"));
    const rows = readSection(
      [{ page: 21, text: UNIT_2026.join("\n") }],
      /^P?EXPENDITURES BY UNIT\b/,
      /^TOTAL EXPENDITURES$/,
    );
    expect(rows.map((r) => r.label)).toEqual([
      "Executive Branch",
      "Legislative Branch",
      "Judicial Branch",
      "TOTAL EXPENDITURES",
    ]);
    const values = placeFigures(rows, columns);
    expect(values[0]).toEqual([49234280232, 53247235231, 63111854300, 59757460000, 60867223800]);
    const sum = values.slice(0, 3).reduce((acc, v) => acc + (v[3] ?? 0), 0);
    expect(sum).toBe(values[3]?.[3]);
  });

  it("reads a section over two pages, wrapped labels, folios and blank cells", () => {
    const columns = readColumns(EXEC_2022_P9.join("\n"));
    const pages = [
      { page: 9, text: EXEC_2022_P9.join("\n") },
      { page: 10, text: EXEC_2022_P10.join("\n") },
    ];
    const fund = readSection(pages, /^P?EXPENDITURES BY FUND\b/, /^TOTAL EXPENDITURES$/);
    expect(fund.map((r) => [r.label, r.page])).toEqual([
      ["General Fund", 9],
      ["Tobacco Fund", 9],
      ["Road Fund", 10],
      ["TOTAL EXPENDITURES", 10],
    ]);
    const unit = readSection(pages, /^P?EXPENDITURES BY UNIT\b/, /^TOTAL EXPENDITURES$/);
    expect(unit.map((r) => r.label)).toEqual([
      "General Government",
      "Education and Workforce Development",
      "Statewide",
      "TOTAL EXPENDITURES",
    ]);
    const values = placeFigures(unit, columns);
    expect(values[2]).toEqual([null, null, 33845000, 1312254200, 530764500]);
  });

  it("refuses a figure that sits under no column", () => {
    const columns = readColumns(EXEC_2022_P9.join("\n"));
    const rows = readSection(
      [
        {
          page: 10,
          text: [
            "PEXPENDITURES BY UNIT",
            "General Government               1,783,082,158 2,128,902,487 2,407,476,400 2,734,814,100 2,026,130,000",
            "Statewide                                                33,845,000",
            "TOTAL EXPENDITURES              1,783,082,158 2,128,902,487 2,441,321,400 2,734,814,100 2,026,130,000",
          ].join("\n"),
        },
      ],
      /^P?EXPENDITURES BY UNIT\b/,
      /^TOTAL EXPENDITURES$/,
    );
    expect(() => placeFigures(rows, columns)).toThrow(/under no single column/);
  });
});

describe("Kentucky General Fund Summary", () => {
  it("reads the rows with their section", () => {
    const text = [
      "                                  2026-28 BUDGET OF THE COMMONWEALTH",
      "                                           GENERAL FUND SUMMARY",
      "",
      "                                                          Revised           Enacted           Enacted",
      "                                                          FY 2026           FY 2027           FY 2028",
      "RESOURCES",
      "    Official Revenue Estimate                           15,498,900,000    15,882,000,000    16,232,200,000",
      "    Tax Changes                                                      0        14,100,000        14,800,000",
      "APPROPRIATIONS",
      "  Total Executive Branch                                16,120,734,900    16,024,669,500    16,555,888,200",
      " Total Judicial Branch                                    466,739,100       480,743,300       497,676,900",
      " Total Legislative Branch                                  91,940,400        90,126,400        92,724,700",
      "TOTAL APPROPRIATIONS                                    16,679,414,400    16,595,539,200    17,146,289,800",
    ].join("\n");
    const columns = readColumns(text);
    const rows = gfSummaryRows(text, columns);
    expect(rows.map((r) => [r.section, r.label, r.values[1]])).toEqual([
      ["RESOURCES", "Official Revenue Estimate", 15882000000],
      ["RESOURCES", "Tax Changes", 14100000],
      ["APPROPRIATIONS", "Total Executive Branch", 16024669500],
      ["APPROPRIATIONS", "Total Judicial Branch", 480743300],
      ["APPROPRIATIONS", "Total Legislative Branch", 90126400],
      ["APPROPRIATIONS", "TOTAL APPROPRIATIONS", 16595539200],
    ]);
  });
});

describe("Kentucky bill record quotes", () => {
  const history =
    "01/27/26 introduced in House to Committee on Committees (H) 02/26/26 reported favorably, to Rules with Committee Substitute (1) taken from Rules placed in the Orders of the Day 3rd reading passed 81-18 with Committee Substitute (1) 02/27/26 received in Senate";

  it("quotes from the action's date to the action", () => {
    expect(recordQuote(history, "2026-02-26", "passed 81-18")).toBe(
      "02/26/26 reported favorably, to Rules with Committee Substitute (1) taken from Rules placed in the Orders of the Day 3rd reading passed 81-18",
    );
  });

  it("refuses an action the date's entries do not hold", () => {
    expect(() => recordQuote(history, "2026-02-27", "passed 81-18")).toThrow(/do not include/);
    expect(() => recordQuote(history, "2026-03-01", "passed")).toThrow(/no action dated/);
  });
});

describe("Kentucky revenue estimate by source", () => {
  it("reads the Budget in Brief's table to its first total, in millions where printed", () => {
    const text = [
      "                                    General Fund",
      "                     Official Revenue Estimate FY2026 - FY2028",
      "                                 (Millions of Dollars)",
      "",
      "                       FY25             FY26                FY27                 FY28",
      "                         Actual     Estimate   %Chg      Estimate   %Chg      Estimate   %Chg",
      "",
      "Individual Income     $5,319.2     5,382.8       1.2    5,521.6       2.6    5,659.9       2.5",
      "Corp. Inc. & LLET      1,834.5     1,347.1     -26.6    1,448.1       7.5    1,458.3       0.7",
      "Total General Fund   $7,153.7     6,729.9      -5.9    6,969.7       3.6    7,118.2       2.1",
      "                                              Road Fund",
      "Motor Fuels                  806,200,000    -3.6       768,750,000     -4.6      808,650,000     5.2",
    ].join("\n");
    const t = readRevenueEstimate(text);
    expect(t.title).toBe(
      "General Fund Official Revenue Estimate FY2026 - FY2028 (Millions of Dollars)",
    );
    expect(t.scale).toBe(1_000_000);
    expect(t.columns).toEqual([
      "FY25 Actual",
      "FY26 Estimate",
      "%Chg",
      "FY27 Estimate",
      "%Chg",
      "FY28 Estimate",
      "%Chg",
    ]);
    expect(t.rows.map((r) => [r.label, r.values[3]])).toEqual([
      ["Individual Income", 5521.6],
      ["Corp. Inc. & LLET", 1448.1],
      ["Total General Fund", 6969.7],
    ]);
  });
});

describe("Kentucky stage aliases (ky/aliases.ts)", () => {
  it("reads the edition's stage from the revenue estimate's column", () => {
    expect(
      aliasStage(
        "2026-2028 Executive Budget Recommendation: General Fund Official Revenue Estimate FY2026 - FY2028 (Millions of Dollars): FY27 Estimate",
      ),
    ).toBe("proposed");
    expect(
      aliasStage(
        "2026-2028 Budget of the Commonwealth: General Fund Official Revenue Estimate FY2026 - FY2028: FY27 Estimate",
      ),
    ).toBe("adopted");
  });

  it("does not match spending tables, other columns or other editions", () => {
    for (const column of [
      "Enacted FY 2027",
      "Recommended FY 2027",
      "FY27 Estimate",
      "2026-2028 Budget of the Commonwealth: Executive Branch: Expenditures by Unit: Enacted FY 2027",
      "2026-2028 Executive Budget Recommendation: Executive Branch: Expenditures by Fund Source: Recommended FY 2027",
      "2026-2028 Budget of the Commonwealth: General Fund Summary: Enacted FY 2027",
      "2026-2028 Budget of the Commonwealth: General Fund Official Revenue Estimate FY2026 - FY2028: FY25 Actual",
      "2026-2028 Budget of the Commonwealth: Road Fund Official Revenue Estimate FY2026 - FY2028: FY27 Estimate",
      "2026-2028 Executive Budget Recommendation: General Fund Detailed Consensus Estimates: Estimate 2027",
      "2022-2024 Budget of the Commonwealth: General Fund Official Enacted Forecast FY22-FY24: FY23 Estimate",
    ])
      expect(aliasStage(column)).toBeNull();
    // The Governor's table (in millions) is never read as the enacted one, nor the reverse.
    expect(
      aliasStage(
        "2026-2028 Budget of the Commonwealth: General Fund Official Revenue Estimate FY2026 - FY2028 (Millions of Dollars): FY27 Estimate",
      ),
    ).toBeNull();
    expect(
      aliasStage(
        "2026-2028 Executive Budget Recommendation: General Fund Official Revenue Estimate FY2026 - FY2028: FY27 Estimate",
      ),
    ).toBeNull();
  });
});
