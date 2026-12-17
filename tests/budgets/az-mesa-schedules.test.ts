// Mesa's readers (pipeline/budgets/az-mesa/schedules.ts) and its stage alias
// (pipeline/budgets/az-mesa/aliases.ts). The page text below copies the layout of the City's
// Auditor General schedules as pdftotext -layout prints them.
import { describe, expect, it } from "vitest";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import { ALIASES } from "../../pipeline/budgets/az-mesa/aliases.ts";
import {
  colZeroRows,
  colZeroTable,
  columnHeaders,
  requireColumn,
  requireEdition,
  splitRow,
} from "../../pipeline/budgets/az-mesa/schedules.ts";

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

const HEADER = [
  "                                                       City of Mesa, Arizona",
  "                                          Summary of Expenditures by Department and Fund",
  "                                                  Fiscal Year 2026/27 - Tentative",
  "                                                                  FY 2025/26        FY 2025/26        FY 2025/26        FY 2026/27",
  "                                                                   Adopted           Budget           Projected         Proposed",
  "Department/Fund                                                    Budget          Adjustments       Expenditures        Budget",
];

const SCHEDULE_F_1 = [
  ...HEADER,
  "Arts and Culture",
  "   General Fund",
  "       General Fund                                                    $202,183          $85,000           $287,183          $200,294",
  "   Total General Fund                                                  $202,183          $85,000           $287,183          $200,294",
  "   Restricted Funds",
  "       Arts & Culture Fund                                          $23,121,123         $147,540        $22,338,687       $24,313,026",
  "   Total Restricted Funds                                           $23,121,123         $147,540        $22,338,687       $24,313,026",
  "Arts and Culture                                                    $23,323,306         $232,540       $22,625,870       $24,513,320",
  "Centralized Appropriations",
  "   General Fund",
  "       General Fund                                                ($15,031,903)       $1,905,016      ($11,524,507)     ($10,060,406)",
  "                                                                  Schedule F                                            32 of 44",
].join("\n");

const SCHEDULE_F_2 = [
  ...HEADER,
  "Centralized Appropriations                                         ($15,031,903)       $1,905,016      ($11,524,507)     ($10,060,406)",
  "Contingencies                                                      $70,000,000        $1,429,160                -       $76,222,000",
  "Total Expenditures                                                 $78,291,403        $3,566,716       $11,101,363      $90,674,914",
  "Changes in accounting presentation affect comparisons between years.",
  "                                                                  Schedule F                                            33 of 44",
].join("\n");

const SCHEDULE_G = [
  "                                               Full-Time Employees and Personnel Compensation",
  "                                                               Fiscal Year 2021/22 - Adopted",
  "Fund                                             (FTE)        Hourly Costs ",
  "General Fund",
  "     General Fund                                 2,650.0      $199,000,000      $77,000,000     $50,000,000     $20,000,000   ($1,000,000)    $345,000,000",
  "Total General Fund                                2,659.3      $200,346,748      $77,584,000     $50,100,000     $20,100,000   ($1,000,000)    $347,130,748",
  "Total Bond Funds                                     33.9        $2,700,424         $300,000        $400,000        $100,000             -      $3,500,424",
  "               Total All Funds                     2,693.2      $203,047,172      $77,884,000     $50,500,000     $20,200,000   ($1,000,000)    $350,631,172",
  "                                                                                     Schedule G",
].join("\n");

describe("splitRow", () => {
  it("takes the figures from the right end, dollar signs, dashes and parentheses included", () => {
    expect(splitRow("   Total General Fund      $202,183   ($85,000)   -   $200,294")).toEqual({
      label: "Total General Fund",
      figures: ["202,183", "(85,000)", "-", "200,294"],
    });
    expect(
      splitRow("2026/27   Budget Expenditures   E   $765,238,119   -   $2,870,000,000"),
    ).toEqual({
      label: "2026/27 Budget Expenditures E",
      figures: ["765,238,119", "-", "2,870,000,000"],
    });
  });
});

describe("edition and column headers", () => {
  const page = SCHEDULE_F_1;
  it("requires the edition line", () => {
    expect(requireEdition(page, 2027, "Tentative")).toBe("Fiscal Year 2026/27 - Tentative");
    expect(() => requireEdition(page, 2027, "Final")).toThrow(/does not print/);
    expect(() => requireEdition(page, 2026, "Tentative")).toThrow(/does not print/);
  });
  it("reads each column's header from the three header lines", () => {
    expect(columnHeaders(page)).toEqual([
      "FY 2025/26 Adopted Budget",
      "FY 2025/26 Budget Adjustments",
      "FY 2025/26 Projected Expenditures",
      "FY 2026/27 Proposed Budget",
    ]);
    requireColumn(page, 3, "FY 2026/27 Proposed Budget");
    // An "adopted" edition whose budget-year column still says Proposed is refused.
    expect(() => requireColumn(page, 3, "FY 2026/27 Adopted Budget")).toThrow(/expected/);
  });
});

describe("flush-left rows", () => {
  const ctx = ctxOf({ 32: SCHEDULE_F_1, 33: SCHEDULE_F_2, 37: SCHEDULE_G });
  const pages = [
    { page: 32, pageLabel: "Schedule F, page 32 of 44" },
    { page: 33, pageLabel: "Schedule F, page 33 of 44" },
  ];
  it("reads the department totals of Schedule F across pages", () => {
    const table = colZeroTable(ctx, {
      id: "all-by-department",
      measure: "spending",
      scope: "all_funds",
      dimension: "department",
      basisKey: "budgeted-expenditures",
      precision: 1,
      doc: "t",
      page: 32,
      pageLabel: "",
      title: "Schedule F",
      pages,
      columns: 4,
      column: 3,
      columnLabel: "City of Mesa, Fiscal Year 2026/27 - Tentative: FY 2026/27 Proposed Budget",
      include: () => true,
      end: /^Total Expenditures$/,
    });
    expect(table.lines.map((l) => [l.name, l.amount, l.receipt.page])).toEqual([
      ["Arts and Culture", 24513320, 32],
      ["Centralized Appropriations", -10060406, 33],
      ["Contingencies", 76222000, 33],
    ]);
    expect(table.total.amount).toBe(90674914);
    expect(table.total.receipt.pageLabel).toBe("Schedule F, page 33 of 44");
  });
  it("reads Schedule G's fund-type FTE, with an indented Total All Funds", () => {
    const table = colZeroTable(ctx, {
      id: "positions",
      measure: "positions",
      scope: "all_funds",
      dimension: "fund",
      basisKey: "fte",
      precision: 0.1,
      doc: "a",
      page: 37,
      pageLabel: "",
      title: "Schedule G",
      pages: [{ page: 37, pageLabel: "Schedule G" }],
      columns: 7,
      column: 0,
      columnLabel: "City of Mesa, Fiscal Year 2021/22 - Adopted: Full-Time Equivalent (FTE)",
      include: (l) => l.startsWith("Total "),
      end: /^Total All Funds$/,
    });
    expect(table.lines.map((l) => [l.original, l.name, l.amount])).toEqual([
      ["Total General Fund", "General Fund", 2659.3],
      ["Total Bond Funds", "Bond Funds", 33.9],
    ]);
    expect(table.total.amount).toBe(2693.2);
  });
  it("refuses a flush-left row with the wrong number of figures", () => {
    const bad = ctxOf({ 1: [...HEADER, "Police     $1   $2   $3"].join("\n") });
    expect(() => colZeroRows(bad, "x", [{ page: 1, pageLabel: "" }], 4)).toThrow(/3 figures/);
  });
});

describe("Mesa's tentative-budget alias", () => {
  it("is declared without an approval date", () => {
    expect(ALIASES).toHaveLength(1);
    expect(ALIASES[0]?.approved).toBeUndefined();
  });
  it("reads the tentative schedules' budget-year columns as proposed", () => {
    for (const column of [
      "City of Mesa, Fiscal Year 2026/27 - Tentative: FY 2026/27 Proposed Budget",
      "City of Mesa, Fiscal Year 2022/23 - Tentative: Total All Funds",
      "City of Mesa, Fiscal Year 2024/25 - Tentative: Full-Time Equivalent (FTE)",
    ])
      expect(aliasStage(column)).toBe("proposed");
  });
  it("matches no other column", () => {
    for (const column of [
      // The tentative set's other columns.
      "City of Mesa, Fiscal Year 2026/27 - Tentative: FY 2025/26 Adopted Budget",
      "City of Mesa, Fiscal Year 2026/27 - Tentative: FY 2025/26 Projected Expenditures",
      // FY 2021/22's tentative set heads its budget year "Adopted": not read, and not matched.
      "City of Mesa, Fiscal Year 2021/22 - Tentative: FY 2021/22 Adopted Budget",
      // The final and adopted editions.
      "City of Mesa, Fiscal Year 2026/27 - Final: FY 2026/27 Proposed Budget",
      "City of Mesa, Fiscal Year 2024/25 - Final: FY 2024/25 Adopted Budget",
      "City of Mesa, Fiscal Year 2023/24 - Adopted: Total All Funds",
      // Another government's forms, and a bare header.
      "City of Tempe, Fiscal Year 2026/27 - Tentative: FY 2026/27 Proposed Budget",
      "FY 2026/27 Proposed Budget",
    ])
      expect(ALIASES[0]?.pattern.test(column)).toBe(false);
  });
});
