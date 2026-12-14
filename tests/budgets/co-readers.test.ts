// Colorado's readers (pipeline/budgets/co/readers.ts): OSPB's percent changes in parentheses and
// "n/a", wrapped department names, footnote markers glued to labels, OSPB's and JBC staff's names
// for the same department, the spreadsheet column reader; and the Census difference that quotes a
// figure from the FY 2023-24 Appropriations Report.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  cellNumber,
  departmentName,
  figureNumber,
  readRevenueChart,
  readRows,
  sheetColumn,
  type Sheet,
} from "../../pipeline/budgets/co/readers.ts";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";
import { COLORADO } from "../../pipeline/budgets/co/08.ts";

const row = (label: string, figures: string[]) =>
  label.padEnd(48) + figures.map((f) => f.padStart(18)).join("");

describe("readRows", () => {
  const page = [
    "                         Total Funds by Department and Placeholder",
    "                                     FY 2022-23          FY 2023-24",
    "                                      Current          Nov 1 Governor's        $          %",
    "                                    Appropriation          Request          Change     Change",
    row("Department of Agriculture", ["$71,492,339", "$73,958,438", "$2,466,099", "3.4%"]),
    "",
    row("Department of Human Services", [
      "$2,551,498,562",
      "$2,320,457,018",
      "($231,041,544)",
      "(9.1%)",
    ]),
    "Governor - Lt. Governor - State Planning and",
    row("Budgeting", ["$632,269,992", "$544,730,475", "-$87,539,517", "-13.85%"]),
    row("Department of Transportation", ["$0", "$0", "$0", "n/a"]),
    row("Subtotal Department Operating Requests", [
      "$39,295,830,948",
      "$40,533,651,458",
      "$1,237,820,510",
      "3.5%",
    ]),
    row(" Transfers for Capital Construction", [
      "$482,200,000",
      "$300,194,743",
      "($182,005,257)",
      "(37.7%)",
    ]),
  ].join("\n");
  const spec = {
    start: /^\s*Appropriation\s+Request\s+Change\s+Change\s*$/,
    end: /^Subtotal Department Operating Requests$/,
    columns: 4,
  };

  it("reads percent changes in parentheses and n/a as figures, and stops at the total row", () => {
    const rows = readRows(page, spec);
    expect(rows.map((r) => r.label)).toEqual([
      "Department of Agriculture",
      "Department of Human Services",
      "Governor - Lt. Governor - State Planning and Budgeting",
      "Department of Transportation",
      "Subtotal Department Operating Requests",
    ]);
    expect(rows[1]?.figures).toEqual([
      "$2,551,498,562",
      "$2,320,457,018",
      "($231,041,544)",
      "(9.1%)",
    ]);
    expect(rows[3]?.figures.at(-1)).toBe("n/a");
  });

  it("refuses a row with the wrong number of figures", () => {
    expect(() => readRows(page, { ...spec, columns: 5 })).toThrow(/has 4 figures, expected 5/);
  });

  it("returns the rows of a page the table continues from, and needs its header", () => {
    const first = page.split("\n").slice(0, 7).join("\n");
    expect(readRows(first, { ...spec, continues: true })).toHaveLength(2);
    expect(() => readRows(first, spec)).toThrow(/total row/);
    expect(() => readRows("no table here", spec)).toThrow(/header/);
  });

  it("reads a JBC staff table with footnote markers and a footnoted total", () => {
    const jbc = [
      "            DEPARTMENT                     FUNDS                 FUND1,2                FUNDS                  FUNDS              FUNDS          FTE",
      row("Education1", [
        "5,794,114,351",
        "3,929,010,921",
        "1,047,522,606",
        "39,999,728",
        "777,581,096",
        "609.0",
      ]),
      row("Health Care Policy and Financing1,2", [
        "12,033,835,747",
        "3,184,706,003",
        "1,767,368,404",
        "45,956,525",
        "7,035,804,815",
        "556.7",
      ]),
      row("OPERATING TOTAL3", [
        "$31,983,805,064",
        "$10,861,089,752",
        "$9,649,003,034",
        "$1,527,430,586",
        "$9,946,281,692",
        "61,741.9",
      ]),
    ].join("\n");
    const rows = readRows(jbc, {
      start: /^\s*DEPARTMENT\s+FUNDS/,
      end: /^OPERATING TOTAL\d?$/,
      columns: 6,
    });
    expect(rows.map((r) => departmentName(r.label))).toEqual([
      "Education",
      "Health Care Policy and Financing",
      "OPERATING TOTAL",
    ]);
  });
});

describe("figureNumber and cellNumber", () => {
  it("reads dollars, negatives in parentheses or with a minus, tenths and percents", () => {
    expect(figureNumber("$1,083,044,727")).toBe(1083044727);
    expect(figureNumber("($231,041,544)")).toBe(-231041544);
    expect(figureNumber("-$87,539,517")).toBe(-87539517);
    expect(figureNumber("61,741.9")).toBe(61741.9);
    expect(figureNumber("(9.1%)")).toBe(-9.1);
    expect(figureNumber("n/a")).toBeNull();
    expect(figureNumber("-")).toBeNull();
    expect(() => figureNumber("O$")).toThrow();
  });

  it("reads stored spreadsheet values, numbers or text", () => {
    expect(cellNumber(1151752648.06)).toBe(1151752648.06);
    expect(cellNumber("$49,694,444,712")).toBe(49694444712);
    expect(cellNumber("68,464.3")).toBe(68464.3);
    expect(cellNumber(undefined)).toBeNull();
  });
});

describe("departmentName", () => {
  it("gives OSPB's departments the Appropriations Report's short names", () => {
    expect(departmentName("Department of Agriculture")).toBe("Agriculture");
    expect(departmentName("Department of the Treasury")).toBe("Treasury");
    expect(departmentName("Department of Treasury")).toBe("Treasury");
    expect(departmentName("Judicial Department")).toBe("Judicial");
    expect(departmentName("Legislative Department")).toBe("Legislative Department");
    expect(departmentName("Governor - Lt. Governor - State Planning and Budgeting")).toBe(
      "Governor",
    );
    expect(departmentName("Governor - Lt. Governor - CEO - OEDIT - OSPB")).toBe("Governor");
    expect(departmentName("Health Care Policy & Financing")).toBe(
      "Health Care Policy and Financing",
    );
    expect(departmentName("Public Health and Environment1,2")).toBe(
      "Public Health and Environment",
    );
  });
});

describe("sheetColumn", () => {
  const sheet: Sheet = {
    name: "FY 2027-28 Total Funds",
    cells: new Map<string, string | number>([
      ["B2", "Total Funds"],
      ["B3", "Department"],
      ["E3", "FY 2026-27 Current Appropriation"],
      ["F3", "FY 2027-28 November 1 Governor's Request"],
      ["B4", "Department of Agriculture"],
      ["F4", 80422682],
      ["B5", "Judicial Department"],
      ["F5", 1216760004.06],
      ["B6", "Subtotal Department Operating Requests"],
      ["F6", "$1,297,182,686"],
      ["C7", "Transfers to Other Funds"],
      ["F7", 507187005],
    ]),
  };

  it("reads the column's header, its rows and the total row", () => {
    const t = sheetColumn(sheet, {
      labelCol: "B",
      valueCol: "F",
      headerRow: 3,
      end: /^Subtotal Department Operating Requests$/,
    });
    expect(t.header).toBe("FY 2027-28 November 1 Governor's Request");
    expect(t.rows.map((r) => [r.row, r.label])).toEqual([
      [4, "Department of Agriculture"],
      [5, "Judicial Department"],
    ]);
    expect(t.total).toEqual({
      row: 6,
      label: "Subtotal Department Operating Requests",
      value: "$1,297,182,686",
    });
  });

  it("refuses a sheet with no total row or no header", () => {
    expect(() =>
      sheetColumn(sheet, { labelCol: "B", valueCol: "F", headerRow: 3, end: /^Total$/ }),
    ).toThrow(/no total row/);
    expect(() =>
      sheetColumn(sheet, { labelCol: "B", valueCol: "G", headerRow: 3, end: /^Total$/ }),
    ).toThrow(/no column header/);
  });
});

describe("Colorado's Census differences", () => {
  const path = "data/budgets/08/fy2024.json";
  it.skipIf(!existsSync(path))(
    "quote the reappropriated funds the FY 2023-24 report prints",
    () => {
      const cycle = JSON.parse(readFileSync(path, "utf8")) as {
        snapshots: {
          id: string;
          tables: { id: string; lines: { name: string; amount: number }[] }[];
        }[];
      };
      const byFund = cycle.snapshots
        .find((s) => s.id === "fy2024-adopted")
        ?.tables.find((t) => t.id === "operating-by-fund-source");
      const rf = byFund?.lines.find((l) => l.name === "Reappropriated Funds")?.amount;
      expect(rf).toBeDefined();
      const text = COLORADO.census.comparisons[0]?.differences.join(" ") ?? "";
      expect(text).toContain(`$${(rf as number).toLocaleString("en-US")}`);
    },
  );
});

// The Appropriations Report's chart of General Fund revenue sources (FY 2026-27's layout), and the
// alias that reads it as the adopted budget's revenue estimate (pipeline/budgets/co/aliases.ts).
const CHART = [
  " Source of General Fund Revenue",
  " Projected General Fund Revenue FY 2026-27 [1] (in Millions)",
  " Total of $18,434.1 million",
  "",
  "                                                                       $10,372.3",
  "           Individual Income Tax",
  "                                                                         56.3%",
  "                                             $757.9",
  "       Insurance Premium Taxes",
  "                                              4.1%",
  "   Taxes on Cigarettes, Tobacco,",
  "                                           $533.3",
  "     Retail Marijuana, Liquor,",
  "                                            2.9%",
  "      Firearms, Ammunition",
  "                                         $53.2",
  "                         All Other",
  "                                         0.3%",
  "",
  " [1] The Office of State Planning and Budgeting March 2026 Economic and Revenue Forecast was used",
].join("\n");

const LABELS = [
  { lines: ["Individual Income Tax"] },
  { lines: ["Insurance Premium Taxes"] },
  { lines: ["All Other"] },
  { lines: ["Taxes on Cigarettes, Tobacco,", "Retail Marijuana, Liquor,", "Firearms, Ammunition"] },
];

describe("readRevenueChart", () => {
  it("pairs each declared label with the amount printed nearest it, in the chart's order", () => {
    const chart = readRevenueChart(CHART, LABELS);
    expect(chart.total).toBe("18,434.1");
    expect(chart.bars).toEqual([
      { label: "Individual Income Tax", amount: "10,372.3" },
      { label: "Insurance Premium Taxes", amount: "757.9" },
      {
        label: "Taxes on Cigarettes, Tobacco, Retail Marijuana, Liquor, Firearms, Ammunition",
        amount: "533.3",
      },
      { label: "All Other", amount: "53.2" },
    ]);
  });

  it("refuses a label it was not told of, and a chart with an amount too many", () => {
    expect(() => readRevenueChart(CHART.replace("All Other", "Other Taxes"), LABELS)).toThrow(
      /not the declared/,
    );
    expect(() => readRevenueChart(CHART.replace("0.3%", "$0.3"), LABELS)).toThrow(
      /5 amounts for 4 labels/,
    );
  });

  it("reads the chart's column as the adopted budget's, and only for its own year", () => {
    expect(
      aliasStage(
        "Appropriations Report FY 2026-27, Sources of General Fund Revenue: Projected General Fund Revenue FY 2026-27 (in Millions)",
      ),
    ).toBe("adopted");
    expect(
      aliasStage(
        "Appropriations Report FY 2026-27, Sources of General Fund Revenue: Projected General Fund Revenue FY 2027-28 (in Millions)",
      ),
    ).toBeNull();
    expect(aliasStage("Projected General Fund Revenue FY 2026-27 (in Millions)")).toBeNull();
  });
});
