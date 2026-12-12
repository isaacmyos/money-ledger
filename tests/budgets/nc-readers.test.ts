// North Carolina's readers (pipeline/budgets/nc/readers.ts), the stage its documents' editions
// decide (editionStage in pipeline/budgets/nc/37.ts) and its two stage aliases
// (pipeline/budgets/nc/aliases.ts): each reads the rows a table prints, checks them against the
// table's own totals, and refuses what it cannot place.
import { describe, expect, it } from "vitest";
import type { BudgetCycleFile, BudgetSnapshot } from "../../schema/budgets.ts";
import { checkCycle, failures } from "../../pipeline/budgets/lib/checks.ts";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";
import { editionStage } from "../../pipeline/budgets/nc/37.ts";
import {
  actGeneralFund,
  jccrAvailabilityRevenue,
  jccrFte,
  jccrRevenue,
  plain,
  recAgencyRows,
  recFunctionTable,
  recRevenueForecast,
  splitRow,
} from "../../pipeline/budgets/nc/readers.ts";

const page = (lines: string[], n = 1) => ({ page: n, text: lines.join("\n") });
const right = (label: string, figures: string[], width = 52) =>
  `${label.padEnd(width)}${figures.map((f) => f.padStart(17)).join("")}`;

describe("splitRow", () => {
  it("reads figures from the right end, with dollar signs, dashes and parentheses", () => {
    expect(splitRow("Education    $ 19,350,313,543     58.73%")).toEqual({
      label: "Education",
      figures: ["19,350,313,543", "58.73%"],
    });
    expect(splitRow("  Adjustments to Tax Revenue   (193,077,000)   ‐")).toEqual({
      label: "Adjustments to Tax Revenue",
      figures: ["(193,077,000)", "-"],
    });
    expect(plain("OSBM‐Special Projects")).toBe("OSBM-Special Projects");
  });
});

describe("actGeneralFund (Section 2.1 of the act)", () => {
  const ACT_PAGE_1 = [
    "SECTION 2.1.(a) Appropriations from the General Fund ...",
    "Current Operations - General Fund                            FY 2023-2024        FY 2024-2025",
    "",
    "EDUCATION",
    "North Carolina Community College System",
    right("   Requirements", ["1,877,925,960", "1,902,511,556"]),
    right("   Less: Receipts", ["403,685,353", "388,408,799"]),
    right("   Net Appropriation", ["1,474,240,607", "1,514,102,757"]),
    "",
    "THE UNIVERSITY OF NORTH CAROLINA",
    "UNC at Asheville",
    right("  Requirements", ["72,301,113", "73,465,728"]),
    "",
    "                                    *H259-v-7*",
  ];
  const ACT_PAGE_2 = [
    right("  Less: Receipts", ["21,876,242", "23,040,857"]),
    right("  Net Appropriation", ["50,424,871", "50,424,871"]),
    "",
    right("   Total Requirements", ["1,950,227,073", "1,975,977,284"]),
    right("   Less: Total Receipts", ["425,561,595", "411,449,656"]),
    right("   Total Net Appropriation", ["1,524,665,478", "1,564,527,628"]),
    "",
    "Page 2                                 Session Law 2023-134                 House Bill 259",
  ];

  it("reads each agency's three lines, names it from the line above, and cites each line's page", () => {
    const act = actGeneralFund([page(ACT_PAGE_1, 1), page(ACT_PAGE_2, 2)]);
    expect(act.years).toEqual(["FY 2023-2024", "FY 2024-2025"]);
    expect(act.agencies.map((a) => a.label)).toEqual([
      "North Carolina Community College System",
      "UNC at Asheville",
    ]);
    const unc = act.agencies[1];
    expect(unc?.requirements.page).toBe(1);
    expect(unc?.net.page).toBe(2);
    expect(act.totals.net.figures).toEqual(["1,524,665,478", "1,564,527,628"]);
  });

  it("refuses an agency whose requirements less receipts is not its net appropriation", () => {
    const bad = ACT_PAGE_2.map((l) => l.replace("50,424,871", "50,424,872"));
    expect(() => actGeneralFund([page(ACT_PAGE_1, 1), page(bad, 2)])).toThrow(
      /requirements less receipts/,
    );
  });

  it("refuses totals the agencies do not add up to", () => {
    const bad = ACT_PAGE_2.map((l) => l.replace("1,524,665,478", "1,524,665,479"));
    expect(() => actGeneralFund([page(ACT_PAGE_1, 1), page(bad, 2)])).toThrow(/add to/);
  });
});

describe("the Governor's tables", () => {
  const row = (code: string, label: string, figures: string[]) =>
    `     ${code}    ${label.padEnd(45)}${figures.map((f) => f.padStart(16)).join("")}`;

  it("reads Table 3 rows by budget code, checking base plus change against the recommendation", () => {
    const rows = recAgencyRows([
      page([
        "     Code     Function     Base Budget ...  Net Change   Net Appropriation Change",
        "              Education",
        row("13510", "Department of Public Instruction", [
          "11,153,715,156",
          "‐",
          "‐",
          "‐",
          "1,976,762,932",
          "282,892,000",
          "50.00",
          "2,259,654,932",
          "13,413,370,088",
          "50.00",
        ]),
        row("160XX", "University System", [
          "4,670,764,159",
          "(427,390,000)",
          "(351,430,000)",
          "-",
          "281,326,296",
          "67,555,023",
          "-",
          "(429,938,681)",
          "4,240,825,478",
        ]),
        "              Total Education                                  16,302,125,051  ...",
      ]),
    ]);
    expect(rows.map((r) => [r.code, r.label, r.figures[8]])).toEqual([
      ["13510", "Department of Public Instruction", "13,413,370,088"],
      ["160XX", "University System", "4,240,825,478"],
    ]);
    expect(() =>
      recAgencyRows([
        page([
          row("13510", "Department of Public Instruction", [
            "1,000",
            "-",
            "-",
            "-",
            "10",
            "0",
            "-",
            "10",
            "1,011",
            "-",
          ]),
        ]),
      ]),
    ).toThrow(/base 1000 plus change 10/);
  });

  it("reads Table 2's functions and checks them against the General Fund total", () => {
    const lines = [
      "                                                  2023-24              % of",
      "                                               Recommended        GF Budget",
      "Education                                 $      19,350,313,543     58.73%",
      "Reserves and Other Adjustments            $                  ‐       0.00%",
      "Health and Human Services                 $       7,988,087,221     24.24%",
      "Total General Fund Budget                 $      27,338,400,764    100.00%",
    ];
    const t = recFunctionTable(page(lines));
    expect(t.lines.map((l) => [l.label, l.figures[0]])).toEqual([
      ["Education", "19,350,313,543"],
      ["Reserves and Other Adjustments", "-"],
      ["Health and Human Services", "7,988,087,221"],
    ]);
    expect(t.total.figures).toEqual(["27,338,400,764"]);
    expect(() =>
      recFunctionTable(page(lines.map((l) => l.replace("27,338,400,764", "27,338,400,765")))),
    ).toThrow(/functions add to/);
  });

  it("reads Table 1's revenue forecast lines to their subtotal", () => {
    const t = recRevenueForecast(
      page([
        "Consensus Revenue Forecast",
        right(" Tax Revenue", ["33,000,190,000", "33,157,900,000"], 80),
        right(" Non-Tax Revenue", ["1,586,994,259", "1,557,600,000"], 80),
        right(" ARPA SFRF Interest", ["122,000,000", "4,000,000"], 80),
        right(
          "                                   Subtotal",
          ["34,709,184,259", "34,719,500,000"],
          80,
        ),
        "Adjustments to Revenue",
      ]),
    );
    expect(t.lines.map((l) => l.label)).toEqual([
      "Tax Revenue",
      "Non-Tax Revenue",
      "ARPA SFRF Interest",
    ]);
    expect(t.subtotal.figures).toEqual(["34,709,184,259", "34,719,500,000"]);
  });
});

describe("the conference report's tables", () => {
  it("reads revenue by source, leaving out the subtotals and the page footer", () => {
    const four = (label: string, f: string[]) => right(label, f, 60);
    const t = jccrRevenue(
      page([
        "     Revenue Source       Initial Consensus Forecast   Forecast Revisions   Legislative Adjustments   Revised Projected Revenue",
        "General Fund Tax Revenues",
        four("  General Fund Tax - Individual Income", [
          "16,610,100,000",
          "135,300,000",
          "(161,700,000)",
          "16,583,700,000",
        ]),
        four("  General Fund Tax - Gaming Tax", ["-", "-", "-", "-"]),
        four("Subtotal -Tax Revenues", [
          "$16,610,100,000",
          "$135,300,000",
          "($161,700,000)",
          "$16,583,700,000",
        ]),
        four("  General Fund NonTax - Investment Income", [
          "856,300,000",
          "(30,300,000)",
          "-",
          "826,000,000",
        ]),
        four("Subtotal - Non Tax Revenues", ["$856,300,000", "($30,300,000)", "-", "$826,000,000"]),
        four("Total - General Fund Revenues", [
          "$17,466,400,000",
          "$105,000,000",
          "($161,700,000)",
          "$17,409,700,000",
        ]),
        "Finance                                                     A 18",
      ]),
    );
    expect(t.lines.map((l) => [l.label, l.figures[3]])).toEqual([
      ["General Fund Tax - Individual Income", "16,583,700,000"],
      ["General Fund Tax - Gaming Tax", "-"],
      ["General Fund NonTax - Investment Income", "826,000,000"],
    ]);
    expect(t.total.figures[3]).toBe("$17,409,700,000".replace("$", ""));
  });

  it("reads the 2021 availability statement's revenue lines by section", () => {
    const t = jccrAvailabilityRevenue(
      page([
        "                          Net General Fund Availability",
        "                                                               FY 2021-22       FY 2022-23",
        " 6 Total, Prior Year-End Fund Balance                         6,330,906,829     2,687,245,252",
        " 8 Tax Revenue",
        " 9 Personal Income                                           15,388,100,000 15,998,900,000",
        "13 Insurance                                                    808,900,000    961,800,000",
        "17 Subtotal, Tax Revenue                                     16,197,000,000 16,960,700,000",
        "19 Non-Tax Revenue",
        "24 Insurance                                                    100,500,000      103,400,000",
        "26 Subtotal, Non-Tax Revenue                                    100,500,000      103,400,000",
        "28 Total, Net Revenue                                        16,297,500,000 17,064,100,000",
      ]),
    );
    expect(t.lines.map((l) => `${l.section}:${l.label}`)).toEqual([
      "tax:Personal Income",
      "tax:Insurance",
      "non-tax:Insurance",
    ]);
    expect(t.total.figures).toEqual(["16,297,500,000", "17,064,100,000"]);
  });

  it("reads FTE by agency, checking each group's subtotal and the total", () => {
    const fte = (label: string, f: string[]) => right(label, f, 50);
    const lines = [
      "                                Summary of General Fund Total Requirements FTE",
      "Education:",
      fte("North Carolina Community College System", ["214.010", "2.000", "-", "216.010"]),
      fte("Department of Public Instruction", ["1,201.977", "2.000", "-", "1,203.977"]),
      fte("   Total Education", ["1,415.987", "4.000", "-", "1,419.987"]),
      "Reserves and Lottery:",
      fte("General Fund Reserve", ["-", "-", "-", "-"]),
      fte("   Subtotal Statewide Reserves", ["-", "-", "-", "-"]),
      fte("   Total Reserves and Lottery", ["-", "-", "-", "-"]),
      fte("   Total General Fund Budget", ["1,415.987", "4.000", "-", "1,419.987"]),
      "                                                                                     A 14",
    ];
    const t = jccrFte([page(lines)]);
    expect(t.lines.map((l) => l.label)).toEqual([
      "North Carolina Community College System",
      "Department of Public Instruction",
      "General Fund Reserve",
    ]);
    expect(t.total.figures[3]).toBe("1,419.987");
    expect(() => jccrFte([page(lines.map((l) => l.replace("1,203.977", "1,203.978")))])).toThrow();
  });
});

describe("North Carolina's editions and stage aliases", () => {
  it("decides the stage from the document's first page", () => {
    expect(editionStage("Governor's Budget Recommendations for FY 2023‐25")).toBe("proposed");
    expect(editionStage("Governor Stein's Recommended Budget FY 2025-27")).toBe("proposed");
    expect(editionStage("GOVERNOR COOPER’S RECOMMENDED BUDGET 2021-23")).toBe("proposed");
    expect(
      editionStage(
        "GENERAL ASSEMBLY OF NORTH CAROLINA SESSION 2023 SESSION LAW 2023-134 HOUSE BILL 259",
      ),
    ).toBe("adopted");
    expect(
      editionStage(
        "Joint Conference Committee Report on the\nCurrent Operations Appropriations Act of 2023",
      ),
    ).toBe("adopted");
    expect(() => editionStage("Base Budget Detail")).toThrow(/cannot tell/);
  });

  const cycleWith = (
    stage: BudgetSnapshot["stage"],
    column: string,
  ): Omit<BudgetCycleFile, "checks"> => {
    const receipt = { doc: "d", page: 1, pageLabel: "page 1", table: "T", row: "Total", column };
    return {
      schemaVersion: 1,
      placeId: "37",
      placeName: "North Carolina",
      cycle: "fy2024-2025",
      cycleLabel: "Fiscal years 2024 and 2025",
      fiscalYearStartMonth: 7,
      cadence: "biennial",
      documents: [
        {
          id: "d",
          title: "Summary tables",
          publisher: "p",
          url: "https://example.gov/d.pdf",
          format: "pdf",
          sha256: "0".repeat(64),
          bytes: 1,
          retrieved: "2026-12-12",
          pages: 1,
          sourceId: "budgets-37-d",
        },
      ],
      events: [],
      snapshots: [
        {
          id: `fy2024-${stage}`,
          fiscalYear: 2024,
          stage,
          stageLabel: stage,
          role: "biennium_year",
          columnLabel: column,
          totals: [
            {
              measure: "spending",
              scope: "general_fund",
              basisKey: "b",
              basis: "b",
              value: { amount: 1, receipt },
            },
          ],
          tables: [],
          notes: [],
        },
      ],
      notes: [],
    };
  };
  const problems = (stage: BudgetSnapshot["stage"], column: string) =>
    failures(checkCycle(cycleWith(stage, column)));

  it("reads the Governor's recommended net appropriation as proposed, and only as proposed", () => {
    const header =
      "Governor's Recommended Budget FY 2023-25, Table 3: Recommended Net Appropriation";
    expect(aliasStage(header)).toBe("proposed");
    expect(
      aliasStage(
        "Governor's Recommended Budget FY 2021-23, Table 5: 2022-23 Recommended Net Appropriation",
      ),
    ).toBe("proposed");
    expect(problems("proposed", header)).toEqual([]);
    expect(problems("adopted", header).join("\n")).toMatch(
      /not a adopted column|does not name the adopted stage/,
    );
    // Without its edition the header names both stages and is no alias.
    expect(aliasStage("Recommended Net Appropriation")).toBeNull();
    expect(aliasStage("Governor's Recommended Budget FY 2023-25, Table 3: Base Budget")).toBeNull();
  });

  it("reads the conference report's revised columns as adopted, and only as adopted", () => {
    const revenue =
      "Joint Conference Committee Report on the Current Operations Appropriations Act of 2023, Summary of General Fund Revenue Adjustments: Revised Projected Revenue, Fiscal Year 2023-24";
    const fte =
      "Joint Conference Committee Report on the Current Operations Appropriations Act of 2026, Summary of General Fund Total Requirements FTE: Revised Total Requirements, Fiscal Year 2026-27";
    expect(aliasStage(revenue)).toBe("adopted");
    expect(aliasStage(fte)).toBe("adopted");
    expect(problems("adopted", revenue)).toEqual([]);
    expect(problems("proposed", fte).length).toBeGreaterThan(0);
    // The report's other columns stay with the general words: forecasts are not a budget.
    const initial =
      "Joint Conference Committee Report on the Current Operations Appropriations Act of 2023, Summary of General Fund Revenue Adjustments: Initial Consensus Forecast, Fiscal Year 2023-24";
    expect(aliasStage(initial)).toBeNull();
    expect(problems("adopted", initial).length).toBeGreaterThan(0);
  });
});
