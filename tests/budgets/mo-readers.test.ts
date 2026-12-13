// Missouri's reader (pipeline/budgets/mo/blocks.ts): the Office of Administration's department
// blocks, on fixtures laid out as pdftotext -layout prints them; and Missouri's stage aliases.
import { describe, expect, it } from "vitest";
import { ALIASES } from "../../pipeline/budgets/mo/aliases.ts";
import { figure, readBlocks } from "../../pipeline/budgets/mo/blocks.ts";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";

const row = (label: string, ...cells: string[]) =>
  `        ${label.padEnd(30)}${cells.map((c) => c.padStart(20)).join("")}`;

const HEADER = [
  "                                   Fiscal Year 2027 Budget Summary",
  "",
  `${"".padEnd(70)}FY 2027`,
  `House${"".padEnd(37)}FY 2025             FY 2026           Governor's`,
  ` Bill                 Department              Expenditures       Appropriations     Recommendation`,
  "",
];

const SPEC = {
  start: /^\s*Bill\b/,
  mustShow: [/Fiscal Year 2027 Budget Summary/, /FY 2027/, /Recommendation/],
  columns: 3,
  end: /^Grand Total$/,
};

const PAGE = [
  ...HEADER,
  "  2     Elementary and Secondary Education",
  row("General Revenue", "4,129,267,879", "4,719,558,700", "4,849,076,843"),
  row("Federal Funds", "1,867,143,261", "1,723,740,548", "1,498,102,242"),
  row("Other Funds", "2,214,690,798", "2,187,566,215", "2,210,368,475"),
  row("   Total", "8,211,101,938", "8,630,865,463", "8,557,547,560"),
  "",
  "        Higher Ed and Workforce Development",
  "  3",
  row("General Revenue", "1,229,363,445", "1,254,254,085", "1,226,398,380"),
  row("Federal Funds", "48,557,716", "59,062,542", "60,062,542"),
  row("Other Funds1", "101,441,686", "106,590,631", "111,181,220"),
  row("   Total", "1,379,362,847", "1,419,907,258", "1,397,642,142"),
  "",
  " 14     Operating Supplemental",
  row("General Revenue", "", "572,632,906", ""),
  row("Federal Funds", "", "2,044,814,100", ""),
  row("Other Funds", "", "664,010,316", ""),
  row("   Total", "", "3,281,457,322", ""),
  "",
  "        Grand Total",
  row("General Revenue", "$ 5,358,631,324", "$ 6,546,445,691", "$ 6,075,475,223"),
  row("Federal Funds", "1,915,700,977", "3,827,617,190", "1,558,164,784"),
  row("Other Funds", "2,316,132,484", "2,958,167,162", "2,321,549,695"),
  row("   Total", "9,590,464,785", "13,332,230,043", "9,955,189,702"),
  "",
  "*     Reappropriations are recognized in the budget in the first year they are appropriated.",
  "",
  "                                                    20",
].join("\n");

describe("Missouri department blocks", () => {
  const blocks = readBlocks(PAGE, 10, SPEC);

  it("reads each block's heading, bill and four rows", () => {
    expect(blocks.map((b) => [b.bill, b.heading])).toEqual([
      ["2", "Elementary and Secondary Education"],
      ["3", "Higher Ed and Workforce Development"],
      ["14", "Operating Supplemental"],
      [null, "Grand Total"],
    ]);
    expect(blocks[0]?.rows.Total.cells).toEqual([
      "8,211,101,938",
      "8,630,865,463",
      "8,557,547,560",
    ]);
    expect(blocks[1]?.rows["Other Funds"].printed).toBe("Other Funds1");
    expect(blocks[3]?.rows["General Revenue"].cells[2]).toBe("6,075,475,223");
  });

  it("places figures in their columns by where they end, leaving blanks blank", () => {
    expect(blocks[2]?.rows.Total.cells).toEqual([null, "3,281,457,322", null]);
  });

  it("stops at the end block and passes over the footnote and folio", () => {
    expect(blocks).toHaveLength(4);
  });

  it("reads a heading with its bill number one space away", () => {
    const page = PAGE.replace(
      "  2     Elementary and Secondary Education",
      " 12 Elected Officials",
    );
    expect(readBlocks(page, 10, SPEC)[0]?.bill).toBe("12");
    expect(readBlocks(page, 10, SPEC)[0]?.heading).toBe("Elected Officials");
  });

  it("refuses a page without the expected title or column header", () => {
    expect(() => readBlocks(PAGE, 10, { ...SPEC, mustShow: [/Fiscal Year 2026/] })).toThrow(
      /not printed above the table/,
    );
    expect(() => readBlocks(PAGE.replace(" Bill ", " Bil  "), 10, SPEC)).toThrow(/not found/);
  });

  it("refuses rows out of order, stray figures and figures under no column", () => {
    const swapped = PAGE.replace(
      row("Federal Funds", "48,557,716", "59,062,542", "60,062,542"),
      "",
    ).replace(
      row("Other Funds1", "101,441,686", "106,590,631", "111,181,220"),
      `${row("Other Funds1", "101,441,686", "106,590,631", "111,181,220")}\n${row("Federal Funds", "48,557,716", "59,062,542", "60,062,542")}`,
    );
    expect(() => readBlocks(swapped, 10, SPEC)).toThrow(/expected the Federal Funds row/);
    const stray = PAGE.replace("        Grand Total", "        Grand Total   12,345");
    expect(() => readBlocks(stray, 10, SPEC)).toThrow(/unexpected line/);
    const shifted = PAGE.replace(
      row("Federal Funds", "1,915,700,977", "3,827,617,190", "1,558,164,784"),
      `${row("Federal Funds", "1,915,700,977", "3,827,617,190")}                    1,558,164,784`,
    );
    expect(() => readBlocks(shifted, 10, SPEC)).toThrow(/under no column/);
  });

  it("refuses a table cut off at the end of the page", () => {
    const cut = PAGE.split("\n").slice(0, 10).join("\n");
    expect(() => readBlocks(cut, 10, SPEC)).toThrow(/cut off/);
  });

  it("reads printed figures", () => {
    expect(figure("8,557,547,560")).toBe(8557547560);
    expect(figure("(232,063,610)")).toBe(-232063610);
    expect(figure("1,817.66")).toBe(1817.66);
  });
});

describe("Missouri stage aliases", () => {
  it("declares two anchored aliases", () => {
    expect(ALIASES).toHaveLength(2);
    for (const a of ALIASES) expect(a.pattern.source).toMatch(/^\^.*\$$/);
  });

  it("reads OA's After Veto column as adopted", () => {
    expect(aliasStage("FY 2027 After Veto Recommendation Budget")).toBe("adopted");
    expect(aliasStage("FY 2022 After Veto Recommendation Budget")).toBe("adopted");
  });

  it("reads the Budget Summary's revenue estimate as proposed", () => {
    expect(aliasStage("General Revenue Collections and Estimates: Revenue Estimate FY 2027")).toBe(
      "proposed",
    );
  });

  it("does not match the tables' other columns or other publishers' headers", () => {
    for (const header of [
      "FY 2027 General Assembly Passed Budget",
      "FY 2026 Final Budget",
      "FY 2027 Final Over/(Under) FY 2026 Final $ Change",
      "FY 2027 Governor's Recommendation",
      "After Veto Recommendation Budget",
      "Revenue Estimate FY 2027",
      "General Revenue Collections and Estimates: Actual Collections FY 2025",
      "General Revenue Collections and Estimates: Revenue Estimate FY 2026 (revised)",
    ])
      expect(aliasStage(header)).toBeNull();
  });
});
