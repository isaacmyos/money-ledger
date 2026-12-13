// South Dakota's readers (pipeline/budgets/sd/): the general bill in both of the Legislative
// Research Council's layouts, the Governor's Budget Summary Book's tables, the journals' votes and
// approval messages, the download's gzip decoding, and South Dakota's stage aliases. Fixtures are
// laid out as pdftotext -layout prints the documents.
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";
import { ALIASES } from "../../pipeline/budgets/sd/aliases.ts";
import { pdfFromBody } from "../../pipeline/budgets/sd/prefetch.ts";
import {
  readApproval,
  readGeneralBill,
  readGeneralFundBase,
  readIntroducedBy,
  readReceiptsHeader,
  readRecommendedTotals,
  readVote,
  stripLineNumber,
} from "../../pipeline/budgets/sd/readers.ts";

const HEADER_2025 = [
  "                                                 GENERAL              FEDERAL         OTHER         TOTAL",
  "                                                   FUNDS                FUNDS         FUNDS         FUNDS",
];

/** A 2025-layout department totals block. */
function block2025(
  n: number,
  name: string,
  ps: string[],
  oe: string[],
  total: string[],
  fte: string,
) {
  const row = (label: string, figs: string[]) =>
    `            ${label.padEnd(30)}${figs.map((f) => f.padStart(15)).join("")}`;
  return [
    `   (${n}) DEPARTMENT TOTAL, ${name}`,
    row("Personal Services", ps),
    row("Operating Expenses", oe),
    "",
    row("Total", total),
    `            FTE${fte.padStart(86)}`,
  ];
}

const BILL_2025_PAGE1 = [
  ...HEADER_2025,
  "SECTION 2. OFFICE OF THE GOVERNOR",
  "   (1) Office of the Governor",
  "            Personal Services                  $2,422,327                  $0            $0     $2,422,327",
  ...block2025(
    2,
    "OFFICE OF THE GOVERNOR",
    ["$100", "$20", "$30", "$150"],
    ["$900", "$80", "$70", "$1,050"],
    ["$1,000", "$100", "$100", "$1,200"],
    "10.5",
  ),
].join("\n");

const BILL_2025_PAGE2 = [
  "25.932.11                                                2                                          220",
  ...HEADER_2025,
  "SECTION 3. BUREAU OF FINANCE AND MANAGEMENT (BFM)",
  ...block2025(
    5,
    "BUREAU OF FINANCE AND MANAGEMENT (BFM)",
    ["$50", "$0", "$10", "$60"],
    ["$450", "$0", "$90", "$540"],
    ["$500", "$0", "$100", "$600"],
    "2.0",
  ),
  "SECTION 4. STATE",
  "         Personal Services                    $150   $20   $40 $210",
  "            Operating Expenses               $1,350   $80   $160 $1,590",
  "",
  "            Total                            $1,500   $100   $200 $1,800",
  "            FTE                                                                                 12.5",
].join("\n");

/** The 2026 layout, with an introduced bill's line numbers. */
const BILL_2026 = [
  "34   (010) OFFICE OF THE GOVERNOR TOTALS",
  " 1                                       General          Federal          Other          Total    FTE",
  " 2      Base                         $1,000          $20,000          $300        $21,300    10.0",
  " 3      Adjustments                  -          ($19,900)          -        ($19,900)       -",
  " 4      Appropriation                $1,000          $100          $300        $1,400    10.0",
  " 5      Personal Services            $600          $50          $100        $750",
  " 6      Operating Expenses           $400          $50          $200        $650",
  " 7      Total                        $1,000          $100          $300        $1,400    10.0",
  " 8   Section 32.",
  " 9   STATE",
  "10      Base                         $1,000          $20,000          $300        $21,300    10.0",
  "11      Adjustments                  -          ($19,900)          -        ($19,900)       -",
  "12      Appropriation                $1,000          $100          $300        $1,400    10.0",
  "13      Personal Services            $600          $50          $100        $750",
  "14      Operating Expenses           $400          $50          $200        $650",
  "15      Single Line Item Appropriation      $0          $0          $0        $0",
  "16      Total                        $1,000          $100          $300        $1,400    10.0",
].join("\n");

describe("readGeneralBill", () => {
  it("reads the 2025 layout's department totals and STATE block, with pages", () => {
    const bill = readGeneralBill([BILL_2025_PAGE1, BILL_2025_PAGE2], false, "fixture");
    expect(bill.layout).toBe("2025");
    expect(bill.departments.map((d) => d.department)).toEqual([
      "OFFICE OF THE GOVERNOR",
      "BUREAU OF FINANCE AND MANAGEMENT (BFM)",
    ]);
    const [gov, bfm] = bill.departments;
    expect(gov?.total).toMatchObject({
      value: 1200,
      printed: "$1,200",
      page: 1,
      column: "TOTAL FUNDS",
    });
    expect(gov?.general.row).toBe("DEPARTMENT TOTAL, OFFICE OF THE GOVERNOR: Total");
    expect(gov?.fte.value).toBe(10.5);
    expect(bfm?.total.page).toBe(2);
    expect(bill.state.total.value).toBe(1800);
    expect(bill.state.fte.value).toBe(12.5);
    expect(bill.state.objects.map((f) => f.value)).toEqual([210, 1590]);
  });

  it("refuses departments that do not add up to the STATE block", () => {
    const wrong = BILL_2025_PAGE2.replace(
      "$1,500   $100   $200 $1,800",
      "$1,501   $100   $200 $1,801",
    );
    expect(() => readGeneralBill([BILL_2025_PAGE1, wrong], false, "fixture")).toThrow(
      /object rows|departments/,
    );
  });

  it("reads the 2026 layout's Appropriation rows, stripping line numbers", () => {
    const bill = readGeneralBill([BILL_2026], true, "fixture");
    expect(bill.layout).toBe("2026");
    expect(bill.departments).toHaveLength(1);
    const gov = bill.departments[0];
    expect(gov?.label).toBe("(010) OFFICE OF THE GOVERNOR TOTALS");
    expect(gov?.department).toBe("OFFICE OF THE GOVERNOR");
    expect(gov?.total).toMatchObject({
      value: 1400,
      column: "Total",
      row: "(010) OFFICE OF THE GOVERNOR TOTALS: Appropriation",
    });
    expect(gov?.fte).toMatchObject({ value: 10, column: "FTE" });
    expect(bill.state.label).toBe("STATE");
    expect(bill.state.objects).toHaveLength(3);
  });

  it("does not take a line number for a figure", () => {
    expect(stripLineNumber("12      Appropriation   $2,513,715,225")).toBe(
      "      Appropriation   $2,513,715,225",
    );
    expect(stripLineNumber("            Total   $1,000")).toBe("            Total   $1,000");
  });
});

const SUMMARY_TOTALS = `                                    TOTAL STATE GOVERNMENT BUDGET
                                               (Including Informational Budgets)
                                                GENERAL APPROPRIATIONS BILL
                                                                                                                GOVERNOR'S RECOMMENDED
                              ACTUAL                 ACTUAL              BUDGETED           REQUESTED          RECOMMENDED   INC/(DEC)
                              FY 2024                FY 2025               FY 2026            FY 2027               FY 2027                 FY 2027
FUNDING SOURCE:
 General Funds          $     2,124,528,678 $        2,313,393,241 $     2,462,985,115 $     2,689,771,522 $    2,513,715,225       $        50,730,110
 Federal Funds                2,764,693,079          2,892,938,083       3,124,833,995       3,433,084,746      3,141,832,228 (              16,998,233 )
 Other Funds                  1,529,074,275          1,581,313,578       1,735,823,858       1,807,419,918      1,786,506,083                50,682,225
      Total             $     6,418,296,032 $        6,787,644,901 $     7,323,642,968 $     7,930,276,186 $    7,442,053,536      $        118,410,568
EXPENDITURE DETAIL:
 Personal Services      $     1,288,205,734 $        1,356,486,894 $     1,493,909,048 $     1,511,274,666 $    1,507,544,618      $         13,635,570
 Operating Expenses           5,130,090,299          5,431,158,007       5,829,733,920       6,419,001,520      5,934,508,918               104,774,998
      Total             $     6,418,296,032 $        6,787,644,901 $     7,323,642,968 $     7,930,276,186 $    7,442,053,536      $        118,410,568
Staffing Level FTE:                 12,989.5              13,139.6            14,095.3            14,259.8             14,230.3                   135.0
    SPECIAL APPROPRIATIONS AND GENERAL FUND CONTINUING APPROPRIATIONS
                 General Funds                   $       83,460,150               $         7,723,478           ( $       75,736,672 )`;

describe("readRecommendedTotals", () => {
  it("reads the fifth column, RECOMMENDED, and stops at the FTE row", () => {
    const r = readRecommendedTotals(SUMMARY_TOTALS, 2027);
    expect(r.column).toBe("RECOMMENDED FY 2027");
    expect(r.total.value).toBe(7_442_053_536);
    expect(r.general.value).toBe(2_513_715_225);
    expect(r.federal.value).toBe(3_141_832_228);
    expect(r.fte.value).toBe(14_230.3);
    expect(r.personalServices.row).toBe("Personal Services");
  });

  it("refuses a page whose fifth column is another year", () => {
    expect(() => readRecommendedTotals(SUMMARY_TOTALS, 2026)).toThrow(/RECOMMENDED FY 2026/);
  });
});

const BASE = `                                          GOVERNOR RECOMMENDED FY2028
                                            GENERAL FUND BASE BUDGET
                                                             FTE         GENERAL FUND         TOTAL
                                                         EXPANSION/       EXPANSION/      GENERAL FUND
GENERAL BILL                                             (REDUCTION)     (REDUCTION)     RECOMMENDED
Agriculture and Natural Resources                                0.0                 0          16,513,499
Education (Excluding State Aid and Technical Colleges)          (1.0)           27,684          20,978,632
  State Aid to Education                                                    30,311,798         764,515,112
Tourism                                                          0.0                 0                   0

TOTAL FY2028 GENERAL BILL RECOMMENDED                           21.5       106,328,899         802,007,243


BREAKDOWN
Executive Branch                                                 23.5       55,678,819       1,385,972,123`;

describe("readGeneralFundBase", () => {
  it("reads each row's last figure up to the total row, not the breakdown", () => {
    const b = readGeneralFundBase(BASE, 2028);
    expect(b.column).toBe("TOTAL GENERAL FUND RECOMMENDED");
    expect(b.totalLabel).toBe("TOTAL FY2028 GENERAL BILL RECOMMENDED");
    expect(b.lines.map((l) => [l.row, l.value])).toEqual([
      ["Agriculture and Natural Resources", 16_513_499],
      ["Education (Excluding State Aid and Technical Colleges)", 20_978_632],
      ["State Aid to Education", 764_515_112],
      ["Tourism", 0],
    ]);
    expect(b.total.value).toBe(802_007_243);
  });
});

describe("readReceiptsHeader", () => {
  const page = (word: string) => `                                           GENERAL FUND RECEIPTS
                                                    ACTUAL            ACTUAL            REVISED           ${word}
                                                    FY2019            FY2020            FY2021             FY2022
ONGOING RECEIPTS`;
  it("names the budget year's column as printed", () => {
    expect(readReceiptsHeader(page("ADOPTED"), 2022)).toBe("ADOPTED FY2022");
    expect(readReceiptsHeader(page("PROJECTED"), 2022)).toBe("PROJECTED FY2022");
    expect(() => readReceiptsHeader(page("PROJECTED"), 2023)).toThrow();
  });
});

describe("journals", () => {
  const approvals = `
 3   Mr. Speaker and Members of the House of Representatives:
19       I have the honor to inform you that on March 18, 2024, I approved House Bills 1057, 1061,
20   1092, 1093, 1098, 1125, 1131, 1195, 1224, 1225, 1245, and 1259, and the same have been
21   deposited in the office of the Secretary of State.
26       I have the honor to inform you that on March 19, 2026, I approved House Bills 1051 and 1326,
27   and the same have been deposited in the office of the Secretary of State.`;

  it("finds the Governor's message that lists the bill, even across lines", () => {
    expect(readApproval(approvals, "House", 1259)).toEqual({
      date: "2024-03-18",
      quote: "on March 18, 2024, I approved House Bill",
    });
    expect(readApproval(approvals, "House", 1326)?.date).toBe("2026-03-19");
    expect(readApproval(approvals, "House", 20)).toBeNull();
    expect(readApproval(approvals, "House", 27)).toBeNull();
    expect(readApproval(approvals, "Senate", 1326)).toBeNull();
  });

  it("reads the roll call on the bill", () => {
    const page = `33        Was read the second time.
 1        The question being "Shall HB 1326 pass?"
 2        And the roll being called:
 3        Yeas 50, Nays 17, Excused 3, Absent 0`;
    expect(readVote(page, "HB 1326")).toEqual({
      quote: 'The question being "Shall HB 1326 pass?"',
      yeas: 50,
      nays: 17,
    });
    expect(readVote(page, "HB 1139")).toBeNull();
  });

  it("reads who introduced the Governor's bill", () => {
    expect(
      readIntroducedBy(
        "     Introduced by: The House Committee on Appropriations at the request of the Governor\n\n 1   An Act",
      ),
    ).toBe("The House Committee on Appropriations at the request of the Governor");
  });
});

describe("pdfFromBody", () => {
  const pdf = Buffer.from("%PDF-1.7\n%fixture\n");
  it("keeps a PDF as sent and decodes the gzip transfer encoding", () => {
    expect(pdfFromBody(pdf, "u").equals(pdf)).toBe(true);
    expect(pdfFromBody(gzipSync(pdf), "u").equals(pdf)).toBe(true);
  });
  it("refuses anything that is not a PDF", () => {
    expect(() => pdfFromBody(Buffer.from("<html>"), "u")).toThrow(/did not return a PDF/);
  });
});

describe("South Dakota stage aliases", () => {
  it("are anchored and loaded", () => {
    for (const a of ALIASES) {
      expect(a.pattern.source.startsWith("^")).toBe(true);
      expect(a.pattern.source.endsWith("$")).toBe(true);
    }
  });
  it("read the Summary Book's projected receipts as proposed and the Budget in Brief's as adopted", () => {
    expect(
      aliasStage(
        "Fiscal Year 2027 Governor's Budget Summary Book, General Fund Receipts: PROJECTED FY2027",
      ),
    ).toBe("proposed");
    expect(
      aliasStage("Fiscal Year 2027 Budget in Brief, General Fund Receipts: PROJECTED FY2027"),
    ).toBe("adopted");
  });
  it("match nothing else", () => {
    for (const header of [
      "PROJECTED FY2027",
      "Fiscal Year 2027 Governor's Budget Summary Book, General Fund Receipts: REVISED FY2026",
      "Fiscal Year 2027 Budget in Brief, General Fund Receipts: ACTUAL FY2025",
      "Fiscal Year 2026 Budget in Brief, General Fund Receipts: ADOPTED FY2026",
      "Fiscal Year 2027 Budget in Brief, General Fund Condition Statement: PROJECTED FY2027",
    ])
      expect(aliasStage(header)).toBeNull();
  });
});
