// Mississippi's readers (pipeline/budgets/ms/readers.ts): the Budget Bulletin's Schedule IV, the
// Joint Legislative Budget Committee's LBOIS report, the Governor's Executive Budget
// Recommendation and the one-column statements. The page text is copied from the FY 2027 and
// FY 2028 documents as pdftotext -layout prints it, trimmed to a few rows; where a trimmed table
// needs a total, the fixture's total row is the trimmed rows' own (said where it is). The last
// tests read the committed data: the FY 2022 and FY 2023 vetoes subtracted, and none elsewhere.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateBudgetCycle, type BudgetCycleFile } from "../../schema/budgets.ts";
import {
  amountOf,
  folioOf,
  readEbr,
  readLbr,
  millionsOf,
  readRevenueEstimate,
  readScheduleIV,
  SCHEDULE_IV_COLUMNS,
  statementFigure,
} from "../../pipeline/budgets/ms/readers.ts";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";
import { ROOT } from "./raw-cache.ts";
import { readValidated } from "../../shared/read-json.ts";
import { itemAt } from "../../shared/must.ts";

// The FY 2024 memorandum's table, as printed (trimmed to three sources of each group; the
// subtotals and total below are the trimmed rows' own, said where they are).
const REVENUE_PAGE = [
  "                                                       State General Fund Revenue Estimate",
  "                                                           FY 2023 Sine Die and FY 2024",
  "                                                 Adopted by the Joint Legislative Budget Committee - November 9, 2022",
  "                                                                        (Dollar Figures in Millions)",
  "                                                                     FY 2022                       FY 2023                       FY 2024",
  "Department of Revenue                                         FY22        % over/under     FY23         % over/under     FY24         % over/under",
  "Collections                                                   Actuals     FY 22 Sine Die   Sine Die      FY 22 Actual    Nov. Estimate FY23 Sine Die",
  "Sales Tax                                                 $      2,553.7          13.8% $     2,554.8            0.0% $     2,722.8            6.6%",
  "Individual Income Tax                                            2,499.6          32.7%       2,250.0          -10.0%       2,431.4            8.1%",
  "Medical Cannabis Excise Tax and Dispensary License",
  "Fees                                                                 0.0           0.0%          15.7          100.0%          20.0           27.4%",
  // The trimmed DOR rows' own subtotal.
  "Total Dept. of Revenue                                           5,053.3          24.6%       4,820.5           -5.5%       5,174.2            7.7%",
  "Other Than Department of Revenue",
  "Interest on Investments                                         $   15.9          26.9% $      17.5           10.3% $      30.0           71.4%",
  "Settlements/Other Collections                                        0.0           0.0%           0.0         -100.0%           -            0.0%",
  "Total Other Than DOR                                                15.9          24.9%          17.5           -2.7%          30.0            6.5%",
  // The trimmed rows' own total.
  "Total General Fund                                        $      5,069.2          24.6% $     4,838.0           -5.4% $     5,204.2            7.7%",
].join("\n");

describe("Mississippi JLBC revenue estimate", () => {
  it("reads the budget year's column by source, joining wrapped labels and leaving out subtotals", () => {
    const r = readRevenueEstimate(2024, REVENUE_PAGE);
    expect(r.header).toBe("FY24 Nov. Estimate");
    expect(r.rows).toEqual([
      { label: "Sales Tax", figure: "2,722.8" },
      { label: "Individual Income Tax", figure: "2,431.4" },
      { label: "Medical Cannabis Excise Tax and Dispensary License Fees", figure: "20.0" },
      { label: "Interest on Investments", figure: "30.0" },
      { label: "Settlements/Other Collections", figure: "-" },
    ]);
    expect(millionsOf(r.total.figure)).toBe(5_204_200_000);
    expect(millionsOf("2,722.8")).toBe(2_722_800_000);
  });

  it("refuses sources that do not add up to their subtotal", () => {
    const bad = REVENUE_PAGE.replace("2,431.4            8.1%", "2,439.4            8.1%");
    expect(() => readRevenueEstimate(2024, bad)).toThrow(/subtotal/);
  });
});

describe("Mississippi stage aliases (approved 2026-12-12)", () => {
  it("reads the two budgeted revenue estimate columns as proposed", () => {
    for (const column of [
      "Joint Legislative Budget Committee, Fiscal Year 2024 Budget Recommendation: State General Fund Revenue Estimate: FY24 Nov. Estimate",
      "Joint Legislative Budget Committee, Fiscal Year 2022 Budget Recommendation: State General Fund Revenue Estimate: FY22 Nov. Est.",
      "FY 2026 Executive Budget Recommendation: FY 2026 Projected Funds Available",
    ])
      expect(aliasStage(column)).toBe("proposed");
  });

  it('reads the FY 2028 book\'s shorter header, "FY 2028 Projected", as proposed (widened 2026-12-12)', () => {
    expect(aliasStage("FY 2028 Executive Budget Recommendation: FY 2028 Projected")).toBe(
      "proposed",
    );
  });

  it("matches no spending column and no Schedule IV (enacted) column", () => {
    const spending = [
      "Fiscal Year 2027 Legislative Budget Committee Recommendations: 2027 LBR",
      "FY 2026 Executive Budget Recommendation: FY 2026 EBR Total State Support",
      "FY 2028 Executive Budget Recommendation: FY 2028 EBR Total State Support Funds",
    ];
    const enacted = [2022, 2027].flatMap((fy) =>
      SCHEDULE_IV_COLUMNS.map(
        (c) => `Schedule IV, Fiscal Year ${fy} Total State Appropriations: ${c}`,
      ),
    );
    const others = [
      "Joint Legislative Budget Committee, Fiscal Year 2024 Budget Recommendation: State General Fund Revenue Estimate: FY23 Sine Die",
      "Joint Legislative Budget Committee, Fiscal Year 2024 Budget Recommendation: State General Fund Revenue Estimate: FY22 Actuals",
      "FY 2028 Executive Budget Recommendation: FY 2027 Projected",
      "FY 2028 Executive Budget Recommendation: FY 2028 Projected Funds",
      "FY 2028 Executive Budget Recommendation: FY 2027 Sine Die Appropriation",
      "FY 2026 Executive Budget Recommendation: FY 2025 Projected Funds Available",
      "FY 2026 Projected Funds Available",
      "FY24 Nov. Estimate",
    ];
    for (const column of [...spending, ...enacted, ...others])
      expect(aliasStage(column)).toBeNull();
  });
});

const SCHEDULE_HEAD = [
  "                                                                   Schedule IV",
  "                                                   Fiscal Year 2027 Total State Appropriations",
  "                                                                                             Special Funds",
  "FY 2027                                                                      State Support                                             Total",
  "Bill No. Agency Name                                        General Funds    Special Funds   Federal Funds       Other Funds    Appropriations",
  "",
  "      PART I - GENERAL FUND AGENCIES",
];

const SCHEDULE_ROWS = [
  "      JUDICIARY AND JUSTICE",
  "H1924 Attorney General, Office of the                           33,974,056      32,674,617         4,874,359        5,149,208       76,672,240",
  "H1926 Capital Post-Conviction Counsel, Office of                 2,100,968               0                 0          215,258        2,316,226",
  "      Supreme Court",
  "H1931    Supreme Court Services, Office of                       6,684,374               0                 0       1,427,641        8,112,015",
  "H1931    Administrative Office of Courts                        17,790,761      10,750,000           451,567      13,008,727       42,001,055",
  "      TOTAL JUDICIARY AND JUSTICE                               60,550,159      43,424,617         5,325,926       19,800,834      129,101,536",
];

// The total row below is the trimmed rows' own total (the schedule's prints the whole state's).
const SCHEDULE_TOTAL =
  "       TOTAL STATE APPROPRIATIONS                            60,550,159      43,424,617         5,325,926       19,800,834      129,101,536";

describe("Mississippi Schedule IV", () => {
  const page = [
    ...SCHEDULE_HEAD,
    ...SCHEDULE_ROWS,
    "",
    SCHEDULE_TOTAL,
    "",
    "                    26",
  ].join("\n");

  it("reads appropriation rows by bill, with their section and the heading they sit under", () => {
    const s = readScheduleIV(2027, [{ page: 27, text: page }]);
    expect(s.rows.map((r) => [r.bill, r.label, r.parent, r.section])).toEqual([
      ["H1924", "Attorney General, Office of the", null, "JUDICIARY AND JUSTICE"],
      ["H1926", "Capital Post-Conviction Counsel, Office of", null, "JUDICIARY AND JUSTICE"],
      ["H1931", "Supreme Court Services, Office of", "Supreme Court", "JUDICIARY AND JUSTICE"],
      ["H1931", "Administrative Office of Courts", "Supreme Court", "JUDICIARY AND JUSTICE"],
    ]);
    expect(s.total.figures[4]).toBe("129,101,536");
    expect(folioOf(page)).toBe("26");
  });

  it("refuses rows that do not add up to the printed total", () => {
    const short = page.replace(
      itemAt(SCHEDULE_ROWS, 2),
      itemAt(SCHEDULE_ROWS, 2).replace("2,316,226", "2,316,227").replace("215,258", "215,259"),
    );
    expect(() => readScheduleIV(2027, [{ page: 27, text: short }])).toThrow(/add up/);
  });

  it("refuses a page of another year or schedule", () => {
    expect(() => readScheduleIV(2026, [{ page: 27, text: page }])).toThrow(/not Schedule IV/);
  });

  it("reads U+2010 minus signs as hyphens", () => {
    expect(amountOf("‐1,014,810")).toBe(-1014810);
    expect(amountOf("(1,250,000)")).toBe(-1250000);
    expect(amountOf("$ 7,243,800,000")).toBe(7243800000);
  });
});

const LBR_PAGE = [
  "                                                                          Fiscal Year 2027",
  "                                                           Legislative Budget Committee Recommendations",
  "                                                  Summary Report of General Fund Agencies By Function of Government",
  "                                                                                                                                                  FY27 LBR vs FY26",
  "Part I - General Fund Agencies                                           2025 Actual     2026 Estimated   2027 Requested     2027 LBR             Amount         %",
  "LEGISLATIVE",
  "  Legislative Operations                                          GF      34,425,884        40,093,116        40,994,993   40,011,684             -81,432        -0.2",
  "                                                                SSSF       1,274,392         6,000,856                 0            0          -6,000,856      -100.0",
  "                                                       State Support      35,700,276        46,093,972        40,994,993   40,011,684          -6,082,288       -13.2",
  "                                                                 OSF          30,101            50,000            50,000       50,000                   0         0.0",
  "                                                                TOT       35,730,377        46,143,972        41,044,993   40,061,684          -6,082,288       -13.2",
  "    Total LEGISLATIVE                                             GF      34,425,884        40,093,116        40,994,993   40,011,684             -81,432        -0.2",
  "                                                                SSSF       1,274,392         6,000,856                 0            0          -6,000,856      -100.0",
  "                                                       State Support      35,700,276        46,093,972        40,994,993   40,011,684          -6,082,288       -13.2",
  "                                                                 OSF          30,101            50,000            50,000       50,000                   0         0.0",
  "                                                                TOT       35,730,377        46,143,972        41,044,993   40,061,684          -6,082,288       -13.2",
  // Grand Totals of the trimmed report (one agency).
  "Grand Totals",
  "                                                                  GF      34,425,884        40,093,116        40,994,993   40,011,684             -81,432        -0.2",
  "                                                                 SSS       1,274,392         6,000,856                 0            0          -6,000,856      -100.0",
  "                                                       State Support      35,700,276        46,093,972        40,994,993   40,011,684          -6,082,288       -13.2",
  "                                                                 OSF          30,101            50,000            50,000       50,000                   0         0.0",
  "                                                                TOT       35,730,377        46,143,972        41,044,993   40,061,684          -6,082,288       -13.2",
  "12/10/2025                                                                       Page 41                                                      LBOIS_HearingsByBranchLine.rdl",
].join("\n");

describe("Mississippi Legislative Budget Committee report", () => {
  it("reads each agency's fund rows in the LBR column and skips the report's subtotals", () => {
    const r = readLbr(2027, [{ page: 43, text: LBR_PAGE }]);
    expect(r.column).toBe("2027 LBR");
    expect(r.agencies).toHaveLength(1);
    const a = r.agencies[0];
    expect(a?.name).toBe("Legislative Operations");
    expect(a?.section).toBe("LEGISLATIVE");
    expect(a?.figures).toEqual({
      GF: "40,011,684",
      SSSF: "0",
      "State Support": "40,011,684",
      OSF: "50,000",
      TOT: "40,061,684",
    });
    expect(r.grand.sssLabel).toBe("SSS");
  });

  it("refuses an agency whose funds do not add to its total", () => {
    const bad = LBR_PAGE.replace("41,044,993   40,061,684", "41,044,993   40,061,685");
    expect(() => readLbr(2027, [{ page: 43, text: bad }])).toThrow(/do not add/);
  });

  it("refuses a page without the budget year's LBR column", () => {
    expect(() => readLbr(2028, [{ page: 43, text: LBR_PAGE }])).toThrow(/2028 LBR/);
  });
});

const EBR_PAGE = [
  "FY 2028 Executive Budget Recommendation",
  "State Support Funds Only",
  "November 15, 2025",
  "",
  "                                                                                             FY 2028          FY 2028            FY 2028",
  "                                                                                                EBR            EBR                EBR",
  "                                                                            FY 2027            Total         Total State        Total State",
  "                                                                           Total State         State          Support            Support",
  "                                                                            Support           Support        +(-) FY 2027       +(-) FY 2027",
  "",
  "Agencies / Budgets                                                          Funds              Funds            $ Chg              % Chg",
  "",
  "Legislative",
  "Legislative-Consolidated                                                      40,981,684       40,011,684        (970,000)             -2.4%",
  "Total Legislative                                                             40,981,684       40,011,684        (970,000)             -2.4%",
  "Judiciary & Justice",
  "Attorney General, Office of the                                               66,648,673       34,374,056     (32,274,617)           -48.4%",
  "Attorney General, Office of the - Judgements & Settlements                               0              0                   0          0.0%",
  "IHL - Subtotal                                                               100              100                   0          0.0%",
  // A subtotal row added to show subtotals are skipped, and the trimmed rows' own total.
  "Total State Support Agencies                                                 107,630,357       74,385,740     (33,244,617)          -30.9%",
].join("\n");

describe("Mississippi Executive Budget Recommendation", () => {
  it("reads agencies in the EBR column, skipping subtotals, down to Total State Support Agencies", () => {
    const r = readEbr([{ page: 12, text: EBR_PAGE }]);
    expect(r.rows.map((x) => [x.name, x.figures[1]])).toEqual([
      ["Legislative-Consolidated", "40,011,684"],
      ["Attorney General, Office of the", "34,374,056"],
      ["Attorney General, Office of the - Judgements & Settlements", "0"],
    ]);
    expect(r.total.figures[1]).toBe("74,385,740");
  });
});

describe("Mississippi statements", () => {
  const STATEMENT = [
    "Projected Revenue FY 2027",
    "      Department of Revenue Collections                                                         $    7,243,800,000",
    "      Other than Department of Revenue Collections                                                     288,600,000",
    "      TOTAL PROJECTED GENERAL FUND REVENUE FY 2027                                                                         7,532,400,000",
    "TOTAL APPROPRIATIONS, REAPPROPRIATIONS & TRANSFERS FY 2027                                                                (7,372,845,882)",
  ].join("\n");

  it("reads a one-column statement's row label and figure", () => {
    expect(statementFigure(STATEMENT, /^\s*Department of Revenue Collections\s/)).toEqual({
      label: "Department of Revenue Collections",
      figure: "7,243,800,000",
    });
    expect(
      amountOf(statementFigure(STATEMENT, /^TOTAL APPROPRIATIONS, REAPPROPRIATIONS/).figure),
    ).toBe(-7372845882);
    expect(() => statementFigure(STATEMENT, /Revenue Collections/)).toThrow(/2 lines/);
  });
});

describe("Mississippi committed data: vetoes", () => {
  const cycle = (fy: number): BudgetCycleFile | null => {
    const path = join(ROOT, "data", "budgets", "28", `fy${fy}.json`);
    return existsSync(path) ? readValidated(path, validateBudgetCycle) : null;
  };
  const adopted = (fy: number) => cycle(fy)?.snapshots.find((s) => s.stage === "adopted");

  it("subtracts the vetoes Schedule IV still counts in FY 2022 and FY 2023, as derived figures", () => {
    for (const [fy, total, vetoed] of [
      [2022, 23_300_255_589, 600_000],
      [2023, 26_300_184_675, 50_000_000],
    ] as const) {
      const s = adopted(fy);
      if (!s) continue;
      const all = s.totals.find((t) => t.scope === "all_funds");
      expect(all?.value.amount).toBe(total);
      expect(all?.value.receipt.derived?.method).toMatch(/^adopted .*vetoed/);
      const lines = s.tables.flatMap((t) => t.lines).filter((l) => l.receipt.derived);
      // The agency's line and the State Support Special Funds line.
      expect(lines).toHaveLength(2);
      for (const l of lines) {
        const printed = l.receipt.derived?.inputs[0];
        expect(printed?.table).toMatch(/^Schedule IV/);
        expect(l.receipt.derived?.inputs.length).toBeGreaterThan(1);
      }
      expect(vetoed).toBeGreaterThan(0);
    }
  });

  it("derives nothing in the other years", () => {
    for (const fy of [2024, 2025, 2026, 2027]) {
      const c = cycle(fy);
      if (!c) continue;
      for (const s of c.snapshots) {
        expect(s.totals.every((t) => !t.value.receipt.derived)).toBe(true);
        expect(s.tables.every((t) => t.lines.every((l) => !l.receipt.derived))).toBe(true);
      }
    }
  });
});
