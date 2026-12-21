// Kansas (20): the Division of the Budget's schedule reader, on page text laid out as the
// Governor's Budget Report and the Comparison Report print it, and the committed approved budget's
// handling of the FY 2027 veto override.
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateBudgetCycle } from "../../schema/budgets.ts";
import {
  figureOf,
  readSchedule,
  scheduleTable,
  splitRow,
  type ScheduleSpec,
} from "../../pipeline/budgets/ks/readers.ts";
import { readValidated } from "../../shared/read-json.ts";

const COMPARISON = [
  "                         Schedule 2.1--Expenditures from All Funding Sources by Agency",
  "                                                    FY 2027                                                                  FY 2027",
  "                                                  Governor's         Governor's        Legislative     Governor's           Approved",
  "                                             Recommendation         Amendments           Changes           Vetoes             Budget",
  "General Government",
  "Department of Administration                     175,559,095                 --        11,110,772                --       186,669,867",
  "Board of Nursing                                   4,347,433                 --           515,535         (500,000)         4,362,968",
  "  Total--General Government                  $ 180,000,000    $            --   $    11,000,000    $     (500,000)   $ 191,032,835",
  "Transportation",
  "Kansas Department of Transportation              1,675,559,888                 --         6,645,137         (5,000,000)       1,677,205,025",
  "Lansing Correctional Facility Pay Differential             --                 --                  --               --                   --",
  "  Total Expenditures                             $ 1,855,466,416    $            --   $    17,000,000    $ (5,500,000)    $ 1,868,237,860",
  "",
  "                                                                          115",
].join("\n");

const SPEC: ScheduleSpec = {
  title: "Schedule 2.1--Expenditures from All Funding Sources by Agency",
  yearHeader: /^\s*FY 2027\s+FY 2027\s*$/,
  start: /^\s*Recommendation\s+Amendments\s+Changes\s+Vetoes\s+Budget\s*$/,
  columns: 5,
  column: 4,
  end: /^Total Expenditures$/,
  subtotal: /^(Total--|Subtotal--)/,
  headings: /^(General Government|Transportation)$/,
};

const OLD_POSITIONS = [
  "                                    Schedule 9.1--Authorized Positions by Agency",
  "                                                    FY 2020        FY 2021    FY 2021        FY 2022    FY 2022",
  "                                                     Actual     Base Budget   Gov. Rec.   Base Budget   Gov. Rec.",
  "General Government",
  "Department of Administration",
  "  FTE Positions                                      342.00         464.00      464.00        463.00      463.00",
  "  Non-FTE Unclassified Permanent Positions            75.00              --          --            --          --",
  "    Total--Department of Administration              417.00         464.00      464.00        463.00      463.00",
  "Office of Administrative Hearings                     10.00          13.00       13.00         12.00       12.00",
  "Board of Barbering",
  "  FTE Positions                                         1.50           1.30       1.30           1.30       1.30",
  "  Non-FTE Unclassified Permanent Positions              0.70           0.88       0.88           0.88       0.88",
  "    Total--Board of Barbering                           2.20           2.18       2.18           2.18       2.18",
  "   Total--FTE Positions                          38,959.53      39,319.74   39,283.62     39,287.99      476.30",
  "   Total--Positions                              40,728.63      40,868.48   40,836.36     40,805.18      477.18",
].join("\n");

const POSITIONS_SPEC: ScheduleSpec = {
  title: "Schedule 9.1--Authorized Positions by Agency",
  yearHeader: /FY 2021\s+FY 2022\s+FY 2022\s*$/,
  start: /^\s*Actual\s+Base Budget\s+Gov\. Rec\.\s+Base Budget\s+Gov\. Rec\.\s*$/,
  columns: 5,
  column: 4,
  end: /^Total--Positions$/,
  subtotal: /^(Total--|Subtotal--)/,
  headings: /^(General Government)$/,
};

describe("Kansas schedule rows", () => {
  it("splits a label from its figures, taking -- as a cell without an amount", () => {
    expect(
      splitRow("Board of Nursing     4,347,433   --   515,535   (500,000)   4,362,968"),
    ).toEqual({
      label: "Board of Nursing",
      figures: ["4,347,433", "--", "515,535", "(500,000)", "4,362,968"],
    });
    expect(splitRow("  Individual   $ 4,675,736   3.8 %   $ 4,945,000   5.8 %")).toEqual({
      label: "Individual",
      figures: ["4,675,736", "3.8", "4,945,000", "5.8"],
    });
    expect(splitRow("State 911 Board   42,539,646").label).toBe("State 911 Board");
    expect(figureOf("--")).toBeNull();
    expect(figureOf("(500,000)")).toBe(-500000);
    expect(figureOf("$10,022,038")).toBe(10022038);
  });

  it("reads agencies, passes over headings and subtotals, and drops rows without an amount", () => {
    const table = scheduleTable(
      () => COMPARISON,
      [{ page: 115, pageLabel: "printed page 115" }],
      SPEC,
      {
        id: "t",
        measure: "spending",
        scope: "all_funds",
        dimension: "department",
        basisKey: "b",
        precision: 1,
        doc: "d",
        title: SPEC.title,
      },
      "FY 2027 Approved Budget",
    );
    expect(table.lines.map((l) => [l.original, l.amount])).toEqual([
      ["Department of Administration", 186669867],
      ["Board of Nursing", 4362968],
      ["Kansas Department of Transportation", 1677205025],
    ]);
    expect(table.total.amount).toBe(1868237860);
    expect(table.total.receipt.row).toBe("Total Expenditures");
    expect(table.lines[0]?.receipt.column).toBe("FY 2027 Approved Budget");
  });

  it("refuses the current year's page", () => {
    const fy2026 = COMPARISON.replace(/FY 2027/g, "FY 2026");
    expect(() =>
      readSchedule(() => fy2026, [{ page: 114, pageLabel: "printed page 114" }], SPEC),
    ).toThrow(/does not show/);
  });

  it("refuses a wrapped label or a row with the wrong number of figures", () => {
    const wrapped = COMPARISON.replace("Board of Nursing ", "Board of\nNursing          ");
    expect(() => readSchedule(() => wrapped, [{ page: 115, pageLabel: "p" }], SPEC)).toThrow(
      /has no total row/,
    );
    const short = COMPARISON.replace("         (500,000)", "");
    expect(() => readSchedule(() => short, [{ page: 115, pageLabel: "p" }], SPEC)).toThrow(
      /has 4 figures, expected 5/,
    );
  });

  it("reads an agency printed with FTE and non-FTE rows as its total, labeled with its name", () => {
    const read = readSchedule(
      () => OLD_POSITIONS,
      [{ page: 311, pageLabel: "printed page 311" }],
      POSITIONS_SPEC,
    );
    expect(read.lines.map((l) => [l.label, l.value])).toEqual([
      ["Department of Administration", 463],
      ["Office of Administrative Hearings", 12],
      ["Board of Barbering", 2.18],
    ]);
    expect(read.total.value).toBe(477.18);
  });
});

describe("Kansas committed data", () => {
  const file = (cycle: string) =>
    readValidated(
      join(__dirname, "..", "..", "data", "budgets", "20", `${cycle}.json`),
      validateBudgetCycle,
    );

  it("keeps the overridden FY 2027 veto of the Legislature's operating budget", () => {
    const adopted = file("fy2027").snapshots.find((s) => s.id === "fy2027-adopted");
    const line = adopted?.tables
      .find((t) => t.id === "sgf-by-agency")
      ?.lines.find((l) => l.key === "legislature");
    // Vetoed: $24,688,536, overridden on April 10, 2026; with the veto taken out the
    // Legislature's State General Fund budget would be about $13.7 million.
    expect(line?.amount).toBe(38395836);
  });

  it("records each year's proposal from the Governor's Budget Report and adoption from the Comparison Report", () => {
    for (let fy = 2022; fy <= 2027; fy++) {
      const f = file(`fy${fy}`);
      const docOf = (id: string) =>
        f.snapshots.find((s) => s.id === id)?.totals[0]?.value.receipt.doc;
      expect(docOf(`fy${fy}-proposed`)).toBe(`gbr-fy${fy}`);
      expect(docOf(`fy${fy}-adopted`)).toBe(`comparison-fy${fy}`);
      for (const s of f.snapshots) {
        const revenue = s.tables.find((t) => t.measure === "revenue");
        expect(revenue?.title.startsWith("Budgeted revenue estimate (")).toBe(true);
      }
    }
  });
});
