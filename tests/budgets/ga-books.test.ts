// Georgia's readers (pipeline/budgets/ga/books.ts): the Governor's Budget Report's statewide table
// (figures placed by column, a blank budget-year cell, a wrapped department name, branch headings,
// the folio), and both layouts of the General Appropriations Act as OPB posts it (section totals
// and state general funds, a section whose block runs onto the next page, a wrapped section name,
// Part I's fund sources and the CC column of the tracking layout).
import { describe, expect, it } from "vitest";
import {
  actFolio,
  money,
  partIRow,
  readActPartI,
  readActSections,
  readReportTable,
  splitLine,
} from "../../pipeline/budgets/ga/books.ts";

const pages = (texts: Record<number, string[]>) => (page: number) => {
  const t = texts[page];
  if (!t) throw new Error(`no page ${page}`);
  return t.join("\n");
};

/** A report row: label, then up to four figures right-aligned to the header's columns. */
const reportRow = (label: string, figures: (string | null)[]) =>
  label.padEnd(50) + figures.map((f) => (f ?? "").padStart(17)).join("");

const HEADER = [
  "                                     Expenditures and Appropriations: Total Funds",
  "",
  "                                                                                     Amended",
  `${"".padEnd(50)}${["FY 2024", "FY 2025", "FY 2026", "FY 2027"].map((h) => h.padStart(17)).join("")}`,
  `${"              Departments/Agencies".padEnd(50)}${["Expenditures", "Expenditures", "Budget", "Budget"].map((h) => h.padStart(17)).join("")}`,
];

describe("Governor's Budget Report table", () => {
  const text = pages({
    35: [
      ...HEADER,
      "Legislative Branch",
      reportRow("Georgia Senate", ["$14,210,979", "$15,074,925", "$18,090,468", "$18,265,468"]),
      "",
      "Executive Branch",
      reportRow("Department of Behavioral Health and Developmental", [
        "1,894,648,160",
        "1,987,649,969",
        "2,415,773,437",
        "2,366,573,113",
      ]),
      "Disabilities",
      reportRow("Department of Community Affairs", [
        "797,324,429",
        "1,214,058,994",
        "397,507,928",
        "307,441,384",
      ]),
      "",
      "Governor's Budget Report Amended FY 2026 and FY 2027",
      "                                                                       27",
    ],
    36: [
      ...HEADER,
      reportRow("Georgia State Financing and Investment Commission", [
        "1,527,012,775",
        "1,317,069,548",
        "1,318,325,837",
        null,
      ]),
      "",
      reportRow("TOTAL FUNDS APPROPRIATIONS", [
        "$76,186,752,688",
        "$82,714,312,614",
        "$79,854,159,042",
        "$76,481,637,557",
      ]),
      "",
      "28                                     Governor's Budget Report Amended FY 2026 and FY 2027",
    ],
  });
  const spec = {
    pages: [35, 36],
    header: /^\s*Departments\/Agencies\s+Expenditures\s+Expenditures\s+Budget\s+Budget\s*$/,
    columns: 4,
    column: 3,
    total: /^TOTAL FUNDS APPROPRIATIONS$/,
  };

  it("reads the budget year's column, joins wrapped names and leaves blank cells blank", () => {
    const t = readReportTable(text, spec);
    expect(t.rows.map((r) => [r.label, r.figure, r.page])).toEqual([
      ["Georgia Senate", "$18,265,468", 35],
      ["Department of Behavioral Health and Developmental Disabilities", "2,366,573,113", 35],
      ["Department of Community Affairs", "307,441,384", 35],
      ["Georgia State Financing and Investment Commission", null, 36],
    ]);
    expect(t.total).toMatchObject({ label: "TOTAL FUNDS APPROPRIATIONS", page: 36 });
    expect(money(t.total.figure)).toBe(76481637557);
  });

  it("reads another column of the same rows", () => {
    const t = readReportTable(text, { ...spec, column: 2 });
    expect(t.rows.at(-1)?.figure).toBe("1,318,325,837");
  });

  it("refuses a figure it cannot place in a column", () => {
    const bad = pages({
      35: [
        ...HEADER,
        `${"Georgia Senate".padEnd(65)}$18,265,468`,
        reportRow("TOTAL FUNDS APPROPRIATIONS", ["1", "2", "3", "4"]),
      ],
    });
    expect(() => readReportTable(bad, { ...spec, pages: [35] })).toThrow(/cannot place/);
  });

  it("refuses a table without its total row", () => {
    const none = pages({ 35: [...HEADER, reportRow("Georgia Senate", ["1", "2", "3", "4"])] });
    expect(() => readReportTable(none, { ...spec, pages: [35] })).toThrow(/total row/);
  });
});

const lc = (n: number, label: string, figure: string) =>
  `${String(n).padEnd(7)}${label.padEnd(80)}${figure.padStart(18)}`;

describe("General Appropriations Act, lc layout", () => {
  const text = pages({
    16: [
      "                                                        PART I",
      "        The sums of money hereinafter provided are appropriated for the State Fiscal Year beginning July 1,",
      "       2026, and ending June 30, 2027, as prescribed hereinafter for such fiscal year:",
      "",
      lc(1, "Total Funds", "$100"),
      lc(2, "Federal Funds and Grants", "$40"),
      lc(3, " Medical Assistance Program (CFDA 93.778)", "$40"),
      lc(4, "State Funds", "$60"),
      lc(5, " State General Funds", "$50"),
      lc(6, " Lottery Funds", "$10"),
      "House Budget and Research Office                      Page 1                                          April 02, 2026",
    ],
    18: [
      "HB 974                                                                       FY2027",
      "       Section 1: Georgia Senate",
      lc(52, "Total Funds", "$30"),
      lc(53, "State Funds", "$30"),
      lc(54, " State General Funds", "$30"),
      "",
      "       1.1. Lieutenant Governor's Office",
      lc(55, "Total Funds", "$5"),
      lc(56, " State General Funds", "$5"),
      "",
      "       Section 2: Behavioral Health and Developmental Disabilities,",
      "       Department of",
      "House Budget and Research Office                      Page 3                                          April 02, 2026",
    ],
    19: [
      "HB 974                                                                       FY2027",
      lc(60, "Total Funds", "$70"),
      lc(61, "Federal Funds and Grants", "$40"),
      lc(62, "State Funds", "$30"),
      lc(63, " Tobacco Settlement Funds", "$10"),
      lc(64, " State General Funds", "$20"),
      "       2.1. Adult Addictive Diseases Services",
      lc(65, "Total Funds", "$70"),
      "House Budget and Research Office                      Page 4                                          April 02, 2026",
    ],
  });

  it("reads each section's total and state general funds, following a block onto the next page", () => {
    const sections = readActSections(text, "lc", [18]);
    expect(sections).toEqual([
      {
        number: 1,
        name: "Georgia Senate",
        page: 18,
        totalFunds: { row: "Total Funds", figure: "$30", page: 18 },
        stateGeneralFunds: { row: "State General Funds", figure: "$30", page: 18 },
      },
      {
        number: 2,
        name: "Behavioral Health and Developmental Disabilities, Department of",
        page: 18,
        totalFunds: { row: "Total Funds", figure: "$70", page: 19 },
        stateGeneralFunds: { row: "State General Funds", figure: "$20", page: 19 },
      },
    ]);
  });

  it("reads Part I's fund sources", () => {
    const part = readActPartI(text, "lc", [16]);
    expect(partIRow(part, "Total Funds").figure).toBe("$100");
    expect(partIRow(part, "State General Funds")).toEqual({
      row: "State General Funds",
      figure: "$50",
      page: 16,
    });
    expect(() => partIRow(part, "Other Funds")).toThrow(/no row/);
  });

  it("refuses a listed page without a section heading", () => {
    expect(() => readActSections(text, "lc", [16])).toThrow(/no section heading/);
  });

  it("finds the printed folio", () => {
    expect(actFolio(text(18))).toBe("3");
    expect(
      actFolio("4/4/2025      Page 14 of 242      Drafted by Senate Budget and Evaluation Office"),
    ).toBe("14");
  });
});

const tracking = (label: string, figures: string[]) =>
  label.padEnd(60) + figures.map((f) => f.padStart(16)).join("");

describe("General Appropriations Act, tracking layout", () => {
  const text = pages({
    35: [
      "                                                                 Governor        House        Senate          CC",
      "HB 19 (FY 2024G)                                          Revenue Change Revenue Change Revenue Change Revenue Change",
      "Revenue Sources Available for Appropriation",
      tracking("TOTAL STATE FUNDS", ["$32", "$2", "$32", "$2", "$32", "$2", "$33", "$3"]),
      tracking("State General Funds", ["$27", "$1", "$27", "$1", "$27", "$1", "$28", "$2"]),
      tracking("TOTAL PUBLIC FUNDS", ["$55", "$3", "$55", "$3", "$55", "$3", "$56", "$4"]),
      "                                   3/29/2023                Page 1 of 264         Drafted by Senate Budget and Evaluation Office",
    ],
    38: [
      "Section 1: Georgia Senate",
      "                                        Section Total - Continuation",
      tracking("TOTAL STATE FUNDS", ["$14", "$14", "$14", "$14"]),
      tracking(" State General Funds", ["$14", "$14", "$14", "$14"]),
      tracking("TOTAL PUBLIC FUNDS", ["$15", "$15", "$15", "$15"]),
      "",
      "                                        Section Total - Final",
      tracking("TOTAL STATE FUNDS", ["$14", "$14", "$15", "$16"]),
      tracking(" State General Funds", ["$14", "$14", "$15", "$16"]),
    ],
    39: [
      tracking("TOTAL PUBLIC FUNDS", ["$14", "$14", "$16", "$17"]),
      "",
      "Section 52: Salary Adjustments",
      "The appropriations in this Act are adjusted as follows.",
    ],
  });

  it("reads the CC column of each section's final total, across a page break", () => {
    expect(readActSections(text, "tracking", [38])).toEqual([
      {
        number: 1,
        name: "Georgia Senate",
        page: 38,
        totalFunds: { row: "TOTAL PUBLIC FUNDS", figure: "$17", page: 39 },
        stateGeneralFunds: { row: "State General Funds", figure: "$16", page: 38 },
      },
    ]);
  });

  it("passes over a section of general provisions", () => {
    expect(readActSections(text, "tracking", [39])).toEqual([]);
  });

  it("reads Part I's CC Revenue", () => {
    const part = readActPartI(text, "tracking", [35]);
    expect(part.rows.map((r) => [r.row, r.figure])).toEqual([
      ["TOTAL STATE FUNDS", "$33"],
      ["State General Funds", "$28"],
      ["TOTAL PUBLIC FUNDS", "$56"],
    ]);
  });
});

describe("figures", () => {
  it("splits the figures from the label", () => {
    expect(
      splitLine("Georgia Senate      $ 14,210,979    (1,234)").figures.map((f) => f.text),
    ).toEqual(["14,210,979", "(1,234)"]);
    expect(splitLine("Fiscal Year 2026").figures).toEqual([]);
    expect(money("($1,234)")).toBe(-1234);
    expect(() => money("12.5")).toThrow(/not a figure/);
  });
});
