// California Department of Finance summary schedule readers (pipeline/budgets/ca/schedules.ts), on
// page text laid out the way pdftotext -layout prints DOF's schedules.
import { describe, expect, it } from "vitest";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import {
  editionStage,
  readSchedule1,
  readSchedule4,
  readSchedule8,
  readSchedule9,
  scheduleFigure,
  scheduleTitle,
  splitScheduleLine,
} from "../../pipeline/budgets/ca/schedules.ts";

const ctxOf = (pages: Record<number, string>) =>
  ({ pageText: (_doc: string, page: number) => pages[page] ?? "" }) as unknown as PlaceContext;

/** Fifteen figures: three years of General Fund, special, bond, budget total and federal. */
const fifteen = (gf: number, sf: number, prefix = "") =>
  [0, 1, 2]
    .flatMap(() => [
      `${prefix}${gf.toLocaleString("en-US")}`,
      `${prefix}${sf.toLocaleString("en-US")}`,
      "--",
      `${prefix}${(gf + sf).toLocaleString("en-US")}`,
      "--",
    ])
    .join("   ");

const SCH9_HEADER = [
  "                         SCHEDULE 9 AT 2026 BUDGET ACT",
  "                      COMPARATIVE STATEMENT OF EXPENDITURES",
  "                             (Dollars in Thousands)",
  "",
  "            Actual 2024-25          Estimated 2025-26          Estimated 2026-27",
  "      General   Special   Selected   Budget   Federal   General   Special   Selected   Budget   Federal",
  "       Fund      Funds    Bond Funds  Total    Funds     Fund      Funds    Bond Funds  Total    Funds",
];

const SCH9_PAGES = {
  1: [
    ...SCH9_HEADER,
    "LEGISLATIVE, JUDICIAL, AND EXECUTIVE",
    "  0110-Senate",
    `    State Operations                       ${fifteen(100, 0)}`,
    ` Totals,0110-Senate                       ${fifteen(100, 0, "$")}`,
    "  5195-State-Local Realignment, 1991",
    `    Local Assistance                       ${fifteen(0, 50)}`,
    ` Totals,5195-State-Local Realignment, 1991    ${fifteen(0, 50, "$")}`,
    "TOTALS, LEGISLATIVE, JUDICIAL, AND",
    `                                           ${fifteen(100, 50, "$")}`,
    "EXECUTIVE",
    `    State Operations                       ${fifteen(100, 0)}`,
    "                                 Page 1 of 2",
  ].join("\n"),
  2: [
    ...SCH9_HEADER,
    " 9802-June to July Payroll Deferral",
    ` Totals,9802-June to July Payroll Deferral   ${[0, 1, 2].flatMap(() => ["- $40", "- $10", "--", "- $50", "--"]).join("   ")}`,
    ` Totals,9900-Statewide Pro Rata        ${fifteen(60, 20)}`,
    `TOTALS, GENERAL GOVERNMENT             ${fifteen(20, 10)}`,
    `GRAND TOTAL                            ${fifteen(120, 60)}`,
    `    State Operations                   ${fifteen(100, 10)}`,
    `    Local Assistance                   ${fifteen(20, 50)}`,
    "Note: Numbers may not add due to rounding",
    "June 2026",
    "                                 Page 2 of 2",
  ].join("\n"),
};

describe("California summary schedule lines", () => {
  it("joins dollar signs and negative totals to their figures, and keeps a label's dash", () => {
    expect(
      splitScheduleLine(" Totals,9802-Deferral   - $1,290,755   $ --   $ -7,075,319  -55"),
    ).toEqual({
      label: "Totals,9802-Deferral",
      figures: ["-1,290,755", "--", "-7,075,319", "-55"],
    });
    expect(
      splitScheduleLine("4110200-Alcoholic Beverage Excise Tax -        $177,475     --"),
    ).toEqual({
      label: "4110200-Alcoholic Beverage Excise Tax -",
      figures: ["177,475", "--"],
    });
    expect(scheduleFigure("--")).toBe(0);
    expect(scheduleFigure("14,592.8")).toBe(14592.8);
  });
});

describe("Schedule 9 reader", () => {
  const read = () => readSchedule9(ctxOf(SCH9_PAGES), "sch9", [1, 2]);

  it("reads department, agency and grand totals and the grand total's split by category", () => {
    const s = read();
    expect(s.departments.map((d) => d.label)).toEqual([
      "Totals,0110-Senate",
      "Totals,5195-State-Local Realignment, 1991",
      "Totals,9802-June to July Payroll Deferral",
      "Totals,9900-Statewide Pro Rata",
    ]);
    expect(s.agencies.map((a) => a.label)).toEqual([
      "TOTALS, LEGISLATIVE, JUDICIAL, AND EXECUTIVE",
      "TOTALS, GENERAL GOVERNMENT",
    ]);
    expect(s.grandTotal.figures[13]).toBe("180");
    expect(s.departments[2]?.figures[13]).toBe("-50");
    expect(s.categories.map((c) => c.label)).toEqual(["State Operations", "Local Assistance"]);
    expect(s.departments[0]?.pageLabel).toBe("schedule page 1 of 2");
  });

  it("refuses an agency total its departments do not add up to", () => {
    const pages = {
      ...SCH9_PAGES,
      2: SCH9_PAGES[2].replace(
        `TOTALS, GENERAL GOVERNMENT             ${fifteen(20, 10)}`,
        `TOTALS, GENERAL GOVERNMENT             ${fifteen(25, 10)}`,
      ),
    };
    expect(() => readSchedule9(ctxOf(pages), "sch9", [1, 2])).toThrow(
      /TOTALS, GENERAL GOVERNMENT: column 1/,
    );
  });

  it("refuses a row with the wrong number of figures", () => {
    const pages = {
      ...SCH9_PAGES,
      2: SCH9_PAGES[2].replace(
        " Totals,9900-Statewide Pro Rata",
        " Totals,9900-Statewide Pro Rata  7,000",
      ),
    };
    expect(() => readSchedule9(ctxOf(pages), "sch9", [1, 2])).toThrow(
      /has 16 figures, expected 15/,
    );
  });
});

/** Nine figures: three years of General Fund, special funds and total. */
const nine = (gf: number, sf: number) =>
  [0, 1, 2].flatMap(() => [`$ ${gf}`, sf === 0 ? "$ --" : `$ ${sf}`, `$ ${gf + sf}`]).join("    ");

const SCH8 = [
  "                     SCHEDULE 8 AT 2026 BUDGET ACT",
  "                    COMPARATIVE STATEMENT OF REVENUES",
  "            Actuals 2024-25        Estimated 2025-26        Estimated 2026-27",
  "             General  Special           General  Special          General  Special",
  "   Sources    Fund     Funds   Total     Fund     Funds   Total    Fund     Funds   Total",
  "",
  " MAJOR TAXES AND LICENSES",
  `4110200-Alcoholic Beverage Excise Tax -        ${nine(10, 0)}`,
  "Beer and Wine",
  `4116200-Personal Income Tax             ${nine(90, 5)}`,
  ` TOTALS, MAJOR TAXES AND                ${nine(100, 5)}`,
  "LICENSES",
  " MINOR REVENUES",
  " REVENUE FROM LOCAL AGENCIES",
  `4134000-Local Agencies - Interest        ${nine(3, 1)}`,
  ` Totals, REVENUE FROM LOCAL             ${nine(3, 1)}`,
  "AGENCIES",
  "SERVICES TO THE PUBLIC",
  `4140000-Document Sales                  ${nine(2, 2)}`,
  ` Totals, SERVICES TO THE PUBLIC         ${nine(2, 2)}`,
  ...[
    "REGULATORY TAXES AND LICENSES",
    "USE OF PROPERTY AND MONEY",
    "INVESTMENT INCOME",
    "MISCELLANEOUS",
  ].flatMap((g) => ["", ` Totals, ${g}    ${nine(0, 0)}`]),
  ` TOTALS, MINOR REVENUES                 ${nine(5, 3)}`,
  "",
  "TRANSFERS AND LOANS",
  "Revenue Transfers",
  `                                        ${nine(4, -4)}`,
  `Loans                                   ${nine(-1, 1)}`,
  `TOTALS, TRANSFERS AND LOANS             ${nine(3, -3)}`,
  "TOTALS, REVENUES, TRANSFERS AND",
  `LOANS                                   ${nine(108, 5)}`,
  "                                Page 1 of 1                   June 2026",
].join("\n");

describe("Schedule 8 reader", () => {
  it("reads sources and categories with wrapped labels, labels above their figures and transfers", () => {
    const s = readSchedule8(ctxOf({ 1: SCH8 }), "sch8", [1]);
    expect(s.sources.map((r) => r.label)).toEqual([
      "4110200-Alcoholic Beverage Excise Tax - Beer and Wine",
      "4116200-Personal Income Tax",
      "4134000-Local Agencies - Interest",
      "4140000-Document Sales",
      "Revenue Transfers",
      "Loans",
    ]);
    expect(s.categories.map((r) => r.label).slice(0, 3)).toEqual([
      "TOTALS, MAJOR TAXES AND LICENSES",
      "Totals, REVENUE FROM LOCAL AGENCIES",
      "Totals, SERVICES TO THE PUBLIC",
    ]);
    expect(s.grandTotal.label).toBe("TOTALS, REVENUES, TRANSFERS AND LOANS");
    expect(s.grandTotal.figures[8]).toBe("113");
  });
});

describe("Schedule 4 and Schedule 1 readers", () => {
  it("reads agencies without subtotals and stops at the grand total", () => {
    const page = [
      "                SCHEDULE 4 AT 2026 BUDGET ACT",
      "            Positions                    Dollars",
      "     Actual   Estimated   Proposed    Actual   Estimated   Proposed",
      "    2024-25*   2025-26*   2026-27*   2024-25*   2025-26*   2026-27*",
      "Executive",
      "Executive                 10.5    11.0    12.1    $100    $110    $120",
      "Transportation             5.0     5.0     5.0      50      50      50",
      "SUBTOTAL, EXECUTIVE       15.5    16.0    17.1    $150    $160    $170",
      "Legislative 1/             1.0     1.0     1.0      10      10      10",
      "GRAND TOTAL               16.5    17.0    18.1    $160    $170    $180",
      "1/ The number of positions includes 120 legislators 2026",
    ].join("\n");
    const s = readSchedule4(ctxOf({ 1: page }), "sch4", 1);
    expect(s.agencies.map((a) => a.label)).toEqual([
      "Executive",
      "Transportation",
      "Legislative 1/",
    ]);
    expect(s.grandTotal.figures[2]).toBe("18.1");
  });

  it("takes the stage from the edition in the title, and refuses any other title", () => {
    expect(editionStage("SCHEDULE 9 AT 2026-27 GOVERNOR'S BUDGET")).toBe("proposed");
    expect(editionStage("SCHEDULE 9 AT 2026 BUDGET ACT")).toBe("adopted");
    expect(editionStage("SCHEDULE 4 AT 2021 BUDGET ACT")).not.toBe("proposed");
    expect(() => editionStage("SCHEDULE 9 AT 2026-27 MAY REVISION")).toThrow(/not a Governor/);
    expect(() => editionStage("Estimated 2026-27")).toThrow(/not a Governor/);
  });

  it("reads one year's revenues and expenditures from Schedule 1, and the schedule's title", () => {
    const page = [
      "                     SCHEDULE 1 AT 2026 BUDGET ACT          1/",
      "                          2025-26",
      "  Revenues and transfers        8      245,816,761      77,757,904",
      "  Expenditures                  9      245,302,935      91,129,884    $10,520,393    $346,953,212",
      "                          2026-27",
      "  Prior year resources available   10   $57,221,020     $46,339,600",
      "  Revenues and transfers        8      226,754,132     101,669,804",
      "  Expenditures                  9      251,477,209      95,129,056     $5,103,532    $351,709,797",
    ].join("\n");
    const ctx = ctxOf({ 1: page });
    const s = readSchedule1(ctx, "sch1", "2026-27");
    expect(s.revenues.figures).toEqual(["8", "226,754,132", "101,669,804"]);
    expect(s.expenditures.figures.at(-1)).toBe("351,709,797");
    expect(scheduleTitle(ctx, "sch1")).toBe("SCHEDULE 1 AT 2026 BUDGET ACT");
  });
});
