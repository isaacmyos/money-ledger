// Tennessee's readers (pipeline/budgets/tn/books.ts), on page text laid out as pdftotext -layout
// prints the Budget Document: department rows with their funding-source rows under them, a name
// wrapped over two lines, lottery-funded programs inside a department, the General Fund's grand
// total and the programs after it; the Departmental Comparison's labels wrapped above and below
// their figures and its sub-programs; the Total State Budget's two parts; the requirements
// statement; the authorized positions; and the folio.
import { describe, expect, it } from "vitest";
import {
  folioOf,
  readAppropriations,
  readPositions,
  readPrograms,
  readRequirements,
  readStateBudget,
  splitRow,
  value,
} from "../../pipeline/budgets/tn/books.ts";
import { itemAt } from "../../shared/must.ts";

const row = (label: string, figures: string[], width = 12) =>
  label.padEnd(48) + figures.map((f) => f.padStart(width + 6)).join("");

describe("splitRow and value", () => {
  it("takes the figures from the right, passing over dollar signs", () => {
    const r = splitRow("301       Legislature        $  72,374,000   $ 78,910,300", 3, 2);
    expect(r).toMatchObject({ label: "301 Legislature", figures: ["72,374,000", "78,910,300"] });
    expect(r?.dollar).toBe(true);
  });
  it("keeps a footnote number in the label when the columns are counted", () => {
    const r = splitRow("   Lottery-Funded Programs 1   $ 12,382,900  $ 19,346,200", 1, 2);
    expect(r?.label).toBe("Lottery-Funded Programs 1");
    expect(r?.dollar).toBe(true);
  });
  it("reads percentages in parentheses and gives null for a line of words", () => {
    expect(value("(1.3%)")).toBe(-1.3);
    expect(value("(115,700)")).toBe(-115700);
    expect(value("NA")).toBeNull();
    expect(splitRow("   Mental Health and Substance Abuse", 1, 5)).toBeNull();
  });
});

describe("Comparison of Programs", () => {
  const header = [
    "                                         Comparison of Programs",
    " Allot.                                     Actual       Estimated     Recommended   Act. vs. Est.   Est. vs. Rec.",
    " Code       Department                    2024-2025      2025-2026      2026-2027    Difference      Difference",
    "",
  ];
  const p1 = [
    ...header,
    row("301       Legislature", ["$ 100", "$ 110", "$ 120", "$ 10", "$ 10"]),
    row("           Appropriation", ["90", "100", "110", "10", "10"]),
    row("           Current Services and Other Revenue", ["10", "10", "10", "0", "0"]),
    "",
    row("331       Education (K-12)", ["$ 1,000", "$ 1,100", "$ 1,200", "$ 100", "$ 100"]),
    row("           Appropriation", ["900", "1,000", "1,100", "100", "100"]),
    "                                                1",
    row("            Lottery-Funded Programs 1", ["$ 50", "$ 60", "$ 70", "$ 10", "$ 10"]),
    row("              Appropriation", ["50", "60", "70", "10", "10"]),
    "339       Mental Health and Substance Abuse",
    row("          Services", ["$ 200", "$ 210", "$ 220", "$ 10", "$ 10"]),
    row("           Appropriation", ["150", "160", "170", "10", "10"]),
    "                                                       A-17",
  ];
  const p2 = [
    ...header,
    row("              Grand Total - General Fund", [
      "$ 1,300",
      "$ 1,420",
      "$ 1,540",
      "$ 120",
      "$ 120",
    ]),
    row("               Appropriation", ["1,140", "1,260", "1,380", "120", "120"]),
    "",
    row("400           Transportation", ["$ 500", "$ 510", "$ 520", "$ 10", "$ 10"]),
    "                                                       2",
    row("               Appropriation", ["300", "310", "320", "10", "10"]),
    row("              Debt Service Requirements", ["$ 30", "$ 31", "$ 32", "$ 1", "$ 1"]),
    row("               Appropriation", ["30", "31", "32", "1", "1"]),
    row("                 Total State Budget - All Programs", [
      "$ 1,830",
      "$ 1,961",
      "$ 2,092",
      "$ 131",
      "$ 131",
    ]),
    "                                                       A-18",
  ];
  const pages = [
    { page: 43, text: p1.join("\n") },
    { page: 44, text: p2.join("\n") },
  ];

  it("reads departments, a wrapped name, and the programs after the General Fund", () => {
    const t = readPrograms(pages);
    expect(t.rows.map((r) => [r.code, r.name, r.figures[2], r.page])).toEqual([
      ["301", "Legislature", "120", 43],
      ["331", "Education (K-12)", "1,200", 43],
      ["339", "Mental Health and Substance Abuse Services", "220", 43],
      ["400", "Transportation", "520", 44],
      [null, "Debt Service Requirements", "32", 44],
    ]);
    expect(t.generalFundTotal.figures[2]).toBe("1,540");
    expect(t.total.figures[2]).toBe("2,092");
  });

  it("refuses departments that do not add up to the General Fund's grand total", () => {
    const broken = [
      { page: 43, text: p1.join("\n").replace("$ 1,200", "$ 1,201") },
      itemAt(pages, 1),
    ];
    expect(() => readPrograms(broken)).toThrow(/General Fund departments add up/);
  });

  it("reads the folio", () => {
    expect(folioOf(p1.join("\n"), 43)).toBe("printed page A-17");
    expect(folioOf("no folio here", 9)).toBe("PDF page 9");
  });
});

describe("Departmental Comparison of Appropriations from State Revenues", () => {
  const f = (n: number) => [
    String(n),
    "0",
    String(n),
    "0.0%",
    "0",
    "0",
    "0",
    String(n),
    "0.0%",
    "0",
    String(n),
    "(0.1%)",
  ];
  const text = [
    "                     2025-2026 Appropriation      2026-2027 Base Recommended   2026-2027 Total Recommended",
    "                                 Non-                 Pct.    Non-",
    "       Program               Recurring  Recurring  Recurring  Chg.  Recurring",
    "",
    row(
      "       Legislature",
      ["$ 10", "$ 0", "$ 10", "0.0%", "$ 0", "$ 0", "$ 0", "$ 10", "0.0%", "$ 0", "$ 10", "(0.1%)"],
      4,
    ),
    "       Labor and Workforce",
    row("", f(20), 4),
    "         Development",
    "       Mental Health and Substance",
    row("", f(30), 4),
    "         Abuse Services",
    "A-24",
    row("       Higher Education", f(40), 4),
    row("         Lottery-Funded Programs", f(15), 4),
    "         Other Higher Education",
    row("", f(25), 4),
    "           Programs",
    row(
      "       Total",
      [
        "$ 100",
        "$ 0",
        "$ 100",
        "0.0%",
        "$ 0",
        "$ 0",
        "$ 0",
        "$ 100",
        "0.0%",
        "$ 0",
        "$ 100",
        "0.0%",
      ],
      4,
    ),
  ].join("\n");

  it("joins labels wrapped above and below their figures and keeps only the departments", () => {
    const t = readAppropriations([{ page: 50, text }]);
    expect(t.rows.map((r) => [r.name, r.figures[10]])).toEqual([
      ["Legislature", "10"],
      ["Labor and Workforce Development", "20"],
      ["Mental Health and Substance Abuse Services", "30"],
      ["Higher Education", "40"],
    ]);
    expect(t.total.figures[10]).toBe("100");
    expect(folioOf(text, 50)).toBe("printed page A-24");
  });
});

describe("Total State Budget, Comparison of Programs and Revenue Sources", () => {
  const text = [
    "                    Actual   Estimated   Recommended   Act. vs. Est.   Est. vs. Rec.",
    "I. PROGRAMS",
    "",
    row("    ALL PROGRAMS", ["$ 300", "$ 330", "$ 360", "$ 30", "$ 30"]),
    "                    1",
    row("     General Fund", ["200", "220", "240", "20", "20"]),
    row("     Debt Service Requirements", ["100", "110", "120", "10", "10"]),
    "",
    "II. REVENUE SOURCES",
    "",
    row("    APPROPRIATION", ["$ 250", "$ 270", "$ 290", "$ 20", "$ 20"]),
    "                    1",
    row("     General Fund", ["150", "160", "170", "10", "10"]),
    row("     Debt Service Requirements", ["100", "110", "120", "10", "10"]),
    row("    FEDERAL", ["$ 50", "$ 60", "$ 70", "$ 10", "$ 10"]),
    row("     General Fund", ["50", "60", "70", "10", "10"]),
    row("    TOTAL STATE BUDGET", ["$ 300", "$ 330", "$ 360", "$ 30", "$ 30"]),
  ].join("\n");

  it("reads the programs and the revenue sources, not the programs under each source", () => {
    const t = readStateBudget(text);
    expect(t.programs.map((r) => r.name)).toEqual(["General Fund", "Debt Service Requirements"]);
    expect(t.programsTotal.figures[2]).toBe("360");
    expect(t.sources.map((r) => [r.name, r.figures[2]])).toEqual([
      ["APPROPRIATION", "290"],
      ["FEDERAL", "70"],
    ]);
    expect(t.total.figures[2]).toBe("360");
  });
});

describe("Comparison of Appropriation Requirements", () => {
  const text = [
    "                     General Fund and Education Fund",
    "         Comparison of Appropriation Requirements and State Revenues",
    "                          Fiscal Year 2025-2026",
    "",
    "                                                      TOTAL          RECURRING      NON-RECURRING",
    "I. APPROPRIATION REQUIREMENTS",
    "  General Fund Programs:",
    row("  2025 Appropriation Act - Work Program", ["$ 1,000", "$ 800", "$ 200"]),
    row("  2025 Appropriation Act - Dedicated Funds", ["(10)", "(10)", "0"]),
    row("  2026 Supplemental Appropriations - General Fund", ["50", "0", "50"]),
    row("Total General Fund Requirements", ["$ 1,040", "$ 790", "$ 250"]),
    "II. GENERAL FUND REVENUES AND RESERVES",
    row("    State Tax Revenue", ["$ 9,999", "$ 9,999", "$ 0"]),
  ].join("\n");

  it("reads part I's rows for the fiscal year asked for", () => {
    const rows = readRequirements(text, 2026);
    expect(rows.map((r) => [r.label, r.figures[0]])).toEqual([
      ["2025 Appropriation Act - Work Program", "1,000"],
      ["2025 Appropriation Act - Dedicated Funds", "(10)"],
      ["2026 Supplemental Appropriations - General Fund", "50"],
      ["Total General Fund Requirements", "1,040"],
    ]);
  });

  it("refuses another year's statement and a row whose parts do not add up", () => {
    expect(() => readRequirements(text, 2027)).toThrow(/not the statement/);
    expect(() => readRequirements(text.replace("$ 1,040", "$ 1,041"), 2026)).toThrow(/is not 1041/);
  });
});

describe("Comparison of Authorized Positions", () => {
  const text = [
    "                                  Actual    Estimated   Recommended    Change From",
    "    I. STATE AGENCIES",
    row("      General Fund 1", ["43,609", "44,067", "44,164", "97"]),
    row("       Full-time", ["42,522", "42,987", "43,084", "97"]),
    row("      Department of Transportation", ["4,022", "3,716", "3,705", "(11)"]),
    row("      Total State Agencies 1", ["47,631", "47,783", "47,869", "86"]),
    "    II. HIGHER EDUCATION",
    row("      Total Positions", ["28,573", "29,399", "29,399", "0"]),
    "    III. TOTAL STATE AGENCIES AND HIGHER EDUCATION",
    row("      Total Positions", ["76,204", "77,182", "77,268", "86"]),
  ].join("\n");

  it("reads the General Fund agencies, Transportation, higher education and the total", () => {
    const t = readPositions(text);
    expect(t.rows.map((r) => [r.name, r.figures[2]])).toEqual([
      ["General Fund", "44,164"],
      ["Department of Transportation", "3,705"],
      ["Total Positions", "29,399"],
    ]);
    expect(t.total.figures[2]).toBe("77,268");
  });
});
