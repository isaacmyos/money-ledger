// New Mexico's readers on page text as pdftotext -layout prints it (pipeline/budgets/nm/readers.ts)
// and its stage alias (pipeline/budgets/nm/aliases.ts). Fixture text is copied from the documents
// the place file reads: the FY 2027 Executive Budget Recommendation (Table 1, PDF pages 30, 32 and
// 34; FY 2026's Table 2 for a label ending in a number), LFC's April 2026 Post-Session Review
// (Appendix C, PDF pages 61 to 64) and the General Appropriation Act of 2026 (PDF pages 80 and 184).
// No raw files needed.
import { describe, expect, it } from "vitest";
import { ALIASES } from "../../pipeline/budgets/nm/aliases.ts";
import {
  actPageNumber,
  actTotalRows,
  billActions,
  execFolio,
  execRows,
  figureNumber,
  lfcGaaRows,
  millions,
  splitRow,
  thousands,
} from "../../pipeline/budgets/nm/readers.ts";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";

const EXEC_PAGE = [
  "Table 1: FY27 Executive Recurring Budget Recommendation - General Fund",
  "                                                          Executive Recommendation Summary",
  "                                                                 (Dollars in Thousands)",
  "                                                                                                General Fund",
  "                                                                           FY25         FY26",
  "                                                                       Operating    Operating           FY27         Dollar       Percent",
  "                                                                         Budget       Budget         Recomm         Change        Change",
  "       P552 Interstate Stream Compact Compliance and Water                5,002.9       6,234.4          6,689.6        455.2            7.3",
  "            Development",
  "       P553 Litigation and Adjudication                                   3,977.6       4,458.8          4,722.8        264.0            5.9",
  "  79500 Homeland Security and Emergency Management                       4,009.9      4,481.3         5,355.1         873.8          19.5",
  "         Department",
  "Total Public Safety                                                    550,230.2    583,622.7       615,039.8      31,417.1           5.4",
  "  26100 Eleventh Judicial District Attorney, Division 1                       5,722.3      6,686.5         7,484.9         798.4          11.9",
  "  46000 New Mexico State Fair                                               0.0           0.0           285.0      285.0           -",
  "Total Agency Budgets                                               10,186,646.9   10,826,282.6     11,252,983.6    426,701.0           3.9",
  "     99502 Compensation                                                     0.0            0.0         62,658.5     62,658.5           0.0",
  "Total Compensation                                                          0.0            0.0         76,158.5     76,158.5           0.0",
  "Grand Total                                                        10,186,646.9   10,826,282.6     11,329,142.1    502,859.5           4.6",
  "",
  "",
  "34                                                                                                    FY 27 Executive Budget Recommendation",
].join("\n");

const LFC_PAGES = [
  [
    "     12 LEGISLATIVE:                                     $        48,294.9   $          48,864.7   $         49,026.2   $         49,026.2   $    49,026.2   $           -       $       49,026.2            1.5% 12",
    "     13                                                                                                                                                                                                             13",
    "     14 GENERAL APPROPRIATIONS ACT:                                                                                                                                                                                 14",
    "     21    11900 Legislative Building Services           $         6,161.0   $           6,161.0   $          6,559.4   $          6,559.4   $     6,559.4   $               -   $        6,559.4            6.5% 21",
  ].join("\n"),
  [
    "      83",
    "            37900 Public Employee Labor Relations Board              $           324.8   $             324.8   $            324.8   $            324.8   $       324.8   $               -   $          324.8            0.0% 83",
    "      72    35000 General Services Department                        $        22,838.9   $          23,737.7   $         23,547.5   $         23,547.5   $    23,938.8                       $       23,938.8            4.8% 72",
    "      90    69000 Children, Youth and Families Department            $       269,015.5   $         299,227.0   $        282,036.0   $        282,036.0   $   283,958.7   $       (7,662.0)  $     276,296.7            2.7% 90",
    "     193 COMPENSATION/OTHER*                                                                      $           76,158.5   $          26,005.1   $          26,005.1      $     26,006.0    $           -     $       26,006.0                   -",
    "     195 TOTAL GENERAL APPROPRIATION ACT                                      $    10,777,452.9   $       11,280,277.4   $      11,044,892.2   $      11,071,837.4      $ 11,116,813.7    $       (7,662.0) $ 11,109,151.7              3.1% 195",
    "     197 TOTAL FEED BILL AND GENERAL APPROPRIATION ACT                        $    10,825,747.8   $       11,329,142.1   $      11,093,918.4   $      11,120,863.6      $ 11,165,839.9    $       (7,662.0) $ 11,158,177.9              3.1% 197",
  ].join("\n"),
];

const ACT_PAGE_184 = [
  "12   TOTAL PUBLIC SCHOOL SUPPORT           4,751,847.4        1,500.0                    579,500.0     5,332,847.4",
  "13   GRAND TOTAL FISCAL YEAR 2027",
  "14   APPROPRIATIONS                        11,054,102.0   6,786,017.6   2,194,265.2 13,451,841.7      33,486,226.5",
  "15         Section 5. SPECIAL APPROPRIATIONS. -- The following amounts are appropriated from the general fund",
  "",
  "                                                                                  HAFC/H 2 AND 3, a - Page 184",
].join("\n");

const ACT_PAGE_80 = [
  " 9   TOTAL LEGISLATIVE                       6,559.4                                                  6,559.4",
  "24   TOTAL AGRICULTURE, ENERGY AND",
  "25   NATURAL RESOURCES                        146,824.8   145,824.9    27,909.4      171,382.5     491,941.6",
].join("\n");

describe("New Mexico readers", () => {
  it("reads figures in thousands and millions to whole dollars", () => {
    expect(figureNumber("(3,785.6)")).toBe(-3785.6);
    expect(figureNumber("-")).toBeNull();
    expect(thousands("12,490.3")).toBe(12_490_300);
    expect(millions("13,963.1")).toBe(13_963_100_000);
    expect(() => figureNumber("4.6%")).toThrow();
  });

  it("keeps a number that ends a label in the label", () => {
    expect(
      splitRow(
        "26100 Eleventh Judicial District Attorney, Division 1  5,722.3 6,686.5 7,484.9 798.4 11.9",
        5,
      ),
    ).toEqual({
      label: "26100 Eleventh Judicial District Attorney, Division 1",
      figures: ["5,722.3", "6,686.5", "7,484.9", "798.4", "11.9"],
    });
    expect(
      splitRow("Subtotal Recurring Revenue $ 13,050.2 $ 13,263.9 $ 13,614.4", 3)?.figures,
    ).toEqual(["13,050.2", "13,263.9", "13,614.4"]);
    expect(splitRow("GRAND TOTAL FISCAL YEAR 2027", 2)).toBeNull();
  });

  it("reads the Executive Recommendation Summary's rows, kinds and wrapped labels", () => {
    const rows = execRows(EXEC_PAGE);
    expect(rows.map((r) => r.kind)).toEqual([
      "program",
      "program",
      "agency",
      "group",
      "agency",
      "agency",
      "agencies-total",
      "agency",
      "compensation-total",
      "grand-total",
    ]);
    expect(rows[0]?.label).toBe("P552 Interstate Stream Compact Compliance and Water Development");
    expect(rows[2]?.label).toBe("79500 Homeland Security and Emergency Management Department");
    expect(rows[2]?.figures[2]).toBe("5,355.1");
    expect(rows[4]?.label).toBe("26100 Eleventh Judicial District Attorney, Division 1");
    expect(rows[5]?.figures).toEqual(["0.0", "0.0", "285.0", "285.0", "-"]);
    expect(rows.at(-1)?.figures[2]).toBe("11,329,142.1");
    expect(execFolio(EXEC_PAGE)).toBe(34);
  });

  it("refuses a row it does not recognise and an agency line without five figures", () => {
    expect(() => execRows("Something Else    1.0  2.0  3.0  4.0  5.0")).toThrow(/unrecognised/);
    expect(() => execRows("  11100 Legislative Council Service    6,280.4   6,200.9")).toThrow(
      /five figures/,
    );
  });

  it("reads LFC's General Appropriation Act rows after the heading, final total last", () => {
    const rows = lfcGaaRows(LFC_PAGES);
    expect(rows.map((r) => r.label)).toEqual([
      "11900 Legislative Building Services",
      "37900 Public Employee Labor Relations Board",
      "35000 General Services Department",
      "69000 Children, Youth and Families Department",
      "COMPENSATION/OTHER*",
      "TOTAL GENERAL APPROPRIATION ACT",
    ]);
    expect(rows[2]?.dollars.at(-1)).toBe("23,938.8");
    expect(rows[3]?.dollars.at(-2)).toBe("(7,662.0)");
    expect(rows[3]?.dollars.at(-1)).toBe("276,296.7");
    expect(rows.at(-1)?.dollars.at(-1)).toBe("11,109,151.7");
    expect(() => lfcGaaRows([LFC_PAGES[1] ?? ""])).toThrow(/heading/);
  });

  it("reads the act's Section 4 total rows, wrapped labels joined", () => {
    expect(actTotalRows(ACT_PAGE_80)).toEqual([
      { label: "TOTAL LEGISLATIVE", figures: ["6,559.4", "6,559.4"] },
      {
        label: "TOTAL AGRICULTURE, ENERGY AND NATURAL RESOURCES",
        figures: ["146,824.8", "145,824.9", "27,909.4", "171,382.5", "491,941.6"],
      },
    ]);
    const rows = actTotalRows(ACT_PAGE_184);
    expect(rows.map((r) => r.label)).toEqual([
      "TOTAL PUBLIC SCHOOL SUPPORT",
      "GRAND TOTAL FISCAL YEAR 2027 APPROPRIATIONS",
    ]);
    expect(rows[1]?.figures).toEqual([
      "11,054,102.0",
      "6,786,017.6",
      "2,194,265.2",
      "13,451,841.7",
      "33,486,226.5",
    ]);
    expect(actPageNumber(ACT_PAGE_184)).toBe(184);
  });

  it("reads the bill status page's dated actions and the signature", () => {
    const text =
      "Legislative Day: 5 Calendar Day: 02/04/2026 Passed in the House of Representatives - Y:55 N:15 Legislative Day: 7 Calendar Day: 02/05/2026 Sent to SFC - Referrals: SFC Legislative Day: 12 Calendar Day: 02/18/2026 House has concurred with Senate Amendments Signed by Governor - Chapter 67 - Mar. 11 Governor's Message 3/11/26";
    expect(billActions(text, 2026)).toEqual([
      {
        date: "2026-02-04",
        text: "Passed in the House of Representatives - Y:55 N:15",
        quote: "Calendar Day: 02/04/2026 Passed in the House of Representatives - Y:55 N:15",
      },
      {
        date: "2026-02-05",
        text: "Sent to SFC - Referrals: SFC",
        quote: "Calendar Day: 02/05/2026 Sent to SFC - Referrals: SFC",
      },
      {
        date: "2026-02-18",
        text: "House has concurred with Senate Amendments",
        quote: "Calendar Day: 02/18/2026 House has concurred with Senate Amendments",
      },
      {
        date: "2026-03-11",
        text: "Signed by Governor - Chapter 67",
        quote: "Signed by Governor - Chapter 67 - Mar. 11",
      },
    ]);
  });
});

describe("New Mexico stage alias", () => {
  const header =
    "LFC Post-Session Review (2026), Appendix A: General Fund Financial Summary, 2026 Session - Post-Veto: Estimate FY2027";

  it("reads LFC's post-veto revenue estimate column as adopted", () => {
    expect(ALIASES).toHaveLength(1);
    expect(aliasStage(header)).toBe("adopted");
  });

  it("does not match other headers", () => {
    for (const other of [
      "Estimate FY2027",
      "LFC Post-Session Review (2026), Appendix A: General Fund Financial Summary, 2025 Session - Post-Veto: Estimate FY2027",
      "LFC Post-Session Review (2026), Appendix A: General Fund Financial Summary, 2026 Session - Pre-Veto: Estimate FY2027",
      "FY 27 Executive Budget Recommendation, Appendix A: General Fund Financial Summary: Est. FY27",
      `${header} (revised)`,
    ])
      expect(aliasStage(other)).toBeNull();
  });
});
