// Nevada's readers (pipeline/budgets/nv/readers.ts): the Fiscal Analysis Division's Summary of
// Appropriations and Authorizations (blocks with blank columns, placed by where each figure ends,
// and its header checked word by word), the position count rows, a row of a General Fund balance
// statement, the Executive Budget's department names wrapped below their figures, the NELIS veto
// list, and the stage a document's edition names.
import { describe, expect, it } from "vitest";
import { parseLayoutTable } from "../../pipeline/budgets/lib/layout.ts";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";
import {
  checkSummaryHeader,
  editionStage,
  joinWrappedLabels,
  lcbBill,
  makesAppropriation,
  overviewFolio,
  readPositionRows,
  readSummaryBlocks,
  readVetoList,
  reportFolio,
  statementRow,
} from "../../pipeline/budgets/nv/readers.ts";

// The Summary as the 2025 report prints it (page 89, two blocks), and its STATEWIDE block (page 91).
const HEADER = [
  "BASN510                            Nevada Legislative Counsel Bureau                                 11/14/25 8:54 AM",
  "                               Summary of Appropriations and Authorizations",
  "                                           2025-27 Legislature",
  "",
  "                                        2024-2025           2025-2026     2026-2027    2025-2026              2026-2027",
  "                                       Work Program      LEGISLATIVELY LEGISLATIVELY  GOVERNOR               GOVERNOR",
  "                                                           APPROVED      APPROVED    RECOMMENDS             RECOMMENDS",
];
const PAGE_89 = [
  ...HEADER,
  "ELECTED OFFICIALS",
  "      GENERAL FUND                         559,029,252       265,694,821     278,611,898     259,388,153       270,173,020",
  "      HIGHWAY FUND                          36,893,325         2,173,448       3,370,513           5,000             5,000",
  "      INTERIM FINANCE                       12,444,580                                        66,595,848         5,281,041",
  "      REVERSIONS",
  "TOTAL FOR ELECTED OFFICIALS                608,367,157       267,868,269     281,982,411     325,989,001       275,459,061",
  " Less: INTER-AGENCY TRANSFER                12,444,580         2,173,448       3,370,513           5,000             5,000",
  "NET ELECTED OFFICIALS                      595,922,577       265,694,821     278,611,898     325,984,001       275,454,061",
  "",
  "",
  "STATEWIDE",
  "      GENERAL FUND                       6,165,395,687     6,092,788,846    6,238,684,825    6,367,070,109     6,401,438,311",
  "      REVERSIONS                            -2,702,047",
  "TOTAL FOR STATEWIDE                     6,162,693,640     6,092,788,846    6,238,684,825    6,367,070,109     6,401,438,311",
  " Less: INTER-AGENCY TRANSFER                        0                 0                0                0                 0",
  "NET STATEWIDE                           6,162,693,640     6,092,788,846    6,238,684,825    6,367,070,109     6,401,438,311",
  "",
  "                                                          89",
].join("\n");

const COLUMNS_2025 = [
  "2024-2025 Work Program",
  "2025-2026 LEGISLATIVELY APPROVED",
  "2026-2027 LEGISLATIVELY APPROVED",
  "2025-2026 GOVERNOR RECOMMENDS",
  "2026-2027 GOVERNOR RECOMMENDS",
];

describe("Nevada readers", () => {
  it("reads the Summary's blocks, placing figures in blank columns by where they end", () => {
    const [elected, statewide] = readSummaryBlocks([{ page: 103, text: PAGE_89 }]);
    expect(elected?.name).toBe("ELECTED OFFICIALS");
    expect(elected?.sources.map((r) => r.label)).toEqual([
      "GENERAL FUND",
      "HIGHWAY FUND",
      "INTERIM FINANCE",
      "REVERSIONS",
    ]);
    // INTERIM FINANCE leaves both LEGISLATIVELY APPROVED columns blank.
    expect(elected?.sources[2]?.cells).toEqual([
      "12,444,580",
      null,
      null,
      "66,595,848",
      "5,281,041",
    ]);
    expect(elected?.sources[3]?.cells).toEqual([null, null, null, null, null]);
    expect(elected?.total.label).toBe("TOTAL FOR ELECTED OFFICIALS");
    expect(elected?.net.cells[1]).toBe("265,694,821");
    expect(statewide?.name).toBe("STATEWIDE");
    expect(statewide?.sources[1]?.cells).toEqual(["-2,702,047", null, null, null, null]);
    expect(statewide?.total.page).toBe(103);
  });

  it("refuses a figure under no column, and a block that does not end on its page", () => {
    const stray = PAGE_89.replace(
      "      REVERSIONS                            -2,702,047",
      "      REVERSIONS                                   -2,702,047",
    );
    expect(() => readSummaryBlocks([{ page: 1, text: stray }])).toThrow(/under no column/);
    const cut = PAGE_89.split("\n").slice(0, -6).join("\n");
    expect(() => readSummaryBlocks([{ page: 1, text: cut }])).toThrow(/does not end/);
  });

  it("checks the Summary's column headers word by word, in order", () => {
    expect(() => checkSummaryHeader(PAGE_89, COLUMNS_2025)).not.toThrow();
    // The 2017-2023 reports put each year's GOVERNOR RECOMMENDS column before its approved one.
    const swapped = [
      COLUMNS_2025[0] ?? "",
      "2025-2026 GOVERNOR RECOMMENDS",
      "2025-2026 LEGISLATIVELY APPROVED",
      "2026-2027 GOVERNOR RECOMMENDS",
      "2026-2027 LEGISLATIVELY APPROVED",
    ];
    expect(() => checkSummaryHeader(PAGE_89, swapped)).toThrow(/header line/);
  });

  it("reads a statement row's figures, a $ printed apart dropped", () => {
    const text = [
      "Total Unrestricted General Fund Revenue                                 $ 6,133,728,734     $ 6,031,613,464      $ (102,115,270)",
      "Total Restricted General Fund Revenue                                   $    11,500,000     $      11,500,000    $            -",
    ].join("\n");
    expect(statementRow(text, /^Total Unrestricted General Fund Revenue\b/)).toEqual({
      label: "Total Unrestricted General Fund Revenue",
      figures: ["6,133,728,734", "6,031,613,464", "(102,115,270)"],
    });
    expect(() => statementRow(text, /^Total\b/)).toThrow(/2 lines match/);
  });

  it("joins a department name wrapped below its figures to its row", () => {
    const start = /^\s*Department\s+Appropriations\s+Authorizations\s+Total/;
    const end = /^Total All Functions$/;
    const text = [
      "                       Department                  Appropriations     Authorizations           Total",
      "STATE DEPARTMENT OF CONSERVATION AND NATURAL          $43,733,487        $136,688,946      $180,422,433",
      "RESOURCES",
      "STATE DEPARTMENT OF WILDLIFE                           $1,116,532         $57,625,774       $58,742,306",
      "Total All Functions                                   $44,850,019        $194,314,720      $239,164,739",
      "$ Change",
    ].join("\n");
    const rows = parseLayoutTable(joinWrappedLabels(text, start, end), { start, end, columns: 3 });
    expect(rows.map((r) => r.label)).toEqual([
      "STATE DEPARTMENT OF CONSERVATION AND NATURAL RESOURCES",
      "STATE DEPARTMENT OF WILDLIFE",
      "Total All Functions",
    ]);
    expect(rows[0]?.figures).toEqual(["43,733,487", "136,688,946", "180,422,433"]);
  });

  it("reads position count rows, dropping N/A, footnote letters and a rotated page number", () => {
    const text = [
      "     Government Function",
      "      Constitutional Agencies b.                        1,234.20              (22.00)            (2.00)          9.00          1,219.20               (3.00)             -                -             1,216.20",
      "                                    b.",
      "       Finance and Administration                         933.02               (8.00)           14.75           38.51            978.28                 -                -               2.00             980.28",
      "     Nevada System of Higher Education",
      "68",
      "                   d. & e.",
      "      Professional                                      5,379.11                 N/A              N/A               N/A        5,593.43                N/A               N/A              N/A           5,593.43",
      "     Total                                            27,024.75                                                               27,360.41                                                                27,395.92",
    ].join("\n");
    const rows = readPositionRows(text, /^\s*Government Function\s*$/, /^Total\b/);
    expect(rows.map((r) => r.label)).toEqual([
      "Constitutional Agencies",
      "Finance and Administration",
      "Professional",
      "Total",
    ]);
    expect(rows[0]?.figures).toHaveLength(9);
    expect(rows[0]?.figures[4]).toBe("1,219.20");
    expect(rows[2]?.figures).toEqual(["5,379.11", "5,593.43", "5,593.43"]);
  });

  it("reads the NELIS veto list, not taking a veto message link for a bill", () => {
    const text =
      "Vetoed Bills 3 Results AB319 Makes an appropriation to the State Department of Agriculture for universal free breakfast and lunch for Nevada pupils. (BDR S-1010) Vetoed 6/16/2023 Veto Message for AB319 AB520 Makes various changes regarding state financial administration and makes appropriations for the support of the civil government of the State. (BDR S-1210) Vetoed 6/1/2023 Veto Message for AB520 IP1 Revises provisions relating to voter registration. Vetoed 5/31/2017";
    const list = readVetoList(text);
    expect(list.count).toBe(3);
    expect(list.bills.map((b) => [b.bill, b.vetoed])).toEqual([
      ["AB319", "6/16/2023"],
      ["AB520", "6/1/2023"],
      ["IP1", "5/31/2017"],
    ]);
    expect(list.bills.filter(makesAppropriation).map((b) => b.bill)).toEqual(["AB319", "AB520"]);
    expect(lcbBill("AB520")).toBe("A.B. 520");
    expect(lcbBill("SB511")).toBe("S.B. 511");
    expect(readVetoList("Vetoed Bills 0 Results").bills).toEqual([]);
  });

  it("names the stage from the edition, and the page from its folio", () => {
    expect(editionStage("NEVADA LEGISLATIVE APPROPRIATIONS REPORT SEVENTY-NINTH LEGISLATURE")).toBe(
      "adopted",
    );
    expect(editionStage("REVISED MARCH 10, 2026\nNevada Legislative\nAppropriations Report")).toBe(
      "adopted",
    );
    expect(editionStage("EXECUTIVE BUDGET 2017-2019      BUDGET OVERVIEW - 18")).toBe("proposed");
    expect(() =>
      editionStage("Statement of Projected Unappropriated General Fund Balance"),
    ).toThrow();
    expect(overviewFolio("EXECUTIVE BUDGET 2025-2027   BUDGET OVERVIEW- 17   X", 81)).toBe(
      "printed page Budget Overview-17",
    );
    expect(reportFolio("text\n                89\n\n", 103)).toBe("printed page 89");
    expect(reportFolio("no folio here", 7)).toBe("PDF page 7");
  });

  it("reads the Executive Budget's General Fund columns as proposed, and nothing of the approved budget", () => {
    const fn =
      "2025 - 2027 EXECUTIVE BUDGET APPROPRIATIONS AND AUTHORIZATIONS BY FUNCTION: FY 2026 General Fund Appropriations";
    expect(aliasStage(fn)).toBe("proposed");
    expect(
      aliasStage(
        "2017 - 2019 EXECUTIVE BUDGET APPROPRIATIONS AND AUTHORIZATIONS BY DEPARTMENT: FY 2019 General Fund Appropriations",
      ),
    ).toBe("proposed");
    // The Fiscal Analysis Division's tables of the approved budget, as the place file records them.
    for (const adopted of [
      "2025-2026 LEGISLATIVELY APPROVED",
      "LEGISLATURE APPROVED APPROPRIATIONS 2025-27 BIENNIUM: TOTAL",
      "FY 2026",
      "FY 2026 Total",
      "Fiscal Year 2026 Legislature Approved",
      "LEGISLATURE APPROVED APPROPRIATIONS 2025-27 BIENNIUM: FY 2026 General Fund Appropriations",
    ])
      expect(aliasStage(adopted)).toBeNull();
    // Other columns of the Governor's tables, and a header with anything before or after it.
    expect(aliasStage("FY 2026 General Fund Appropriations")).toBeNull();
    expect(aliasStage(`${fn} (revised)`)).toBeNull();
    expect(
      aliasStage(
        "2025 - 2027 EXECUTIVE BUDGET APPROPRIATIONS AND AUTHORIZATIONS BY FUNCTION: FY 2026 Non-General Fund Authorizations",
      ),
    ).toBeNull();
  });
});
