// Nebraska's readers (pipeline/budgets/ne/readers.ts): the Legislative Fiscal Office's General
// Fund table by agency and type and its all-funds table of agency blocks (rows that leave a column
// blank, figures printed without a space between them, a name printed above its number, a block
// that runs off the page), a revenue row, the Governor's tables (a row with a blank column), a row
// of the General Fund Financial Status, the printed folio, and the stage a document's edition names.
import { describe, expect, it } from "vitest";
import {
  editionStage,
  folio,
  pickColumns,
  readBlockTable,
  readGovernorTable,
  readRevenueRow,
  readStatusRow,
  readTypedTable,
  tokens,
} from "../../pipeline/budgets/ne/readers.ts";

const FULL_7 = { count: 7, wanted: [1, 2], under: [1, 2] };

// The General Fund table as LFO's 2023 report prints it (Table 25).
const GF_PAGE = [
  "                                    FY2022-23            Per 2023 Session",
  "                                     w/o Deficits     Enacted         Enacted         FY24 vs Prior Yr             FY25 vs Prior Yr",
  "      August 2, 2023        Type     FY2022-23       FY2023-24       FY2024-25      $ Change Change            $ Change       % Change",
  "",
  " 03   Legislative Council   Oper      24,042,798      26,499,433      27,803,022     2,456,635      10.2%       1,303,589             4.9%",
  " 03   Legislative Council   Total     24,042,798      26,499,433      27,803,022     2,456,635      10.2%       1,303,589             4.9%",
  " 23   Labor                 Aid                       10,000,000               0    10,000,000          na    (10,000,000)         -100%",
  " 23   Labor                 Oper         680,670         714,525         739,805        33,855       5.0%           25,280          3.5%",
  " 23   Labor                 Total        680,670      10,714,525         739,805    10,033,855    1474.1%      (9,974,720)        -93.1%",
  " Construction-Total              Total     23,921,610      21,303,928      21,303,928    (2,617,682)    -10.9%                0      0.0%",
  "",
  " OPERATIONS                              1,873,192,160   2,058,012,564   2,148,987,132   184,820,404      9.9%      90,974,568       4.4%",
  " TOTAL GENERAL FUNDS                     5,125,672,253   5,349,434,418   5,370,345,878   223,762,165      4.4%      20,911,460       0.4%",
  "",
  "Page | 71",
].join("\n");

// The all-funds table as LFO's 2023 report prints it (Table 34), and 2021's run-together figures.
const AF_PAGE = [
  "                             (w/o deficits)   Biennial        Budget          FY24 vs Prior Year       FY25 vs Prior Year",
  "                     Fund     FY2022-23       FY2023-24      FY2024-25      $ Change        Change    $ Change     Change",
  "",
  "      Lt.",
  "  8   Governor       Gen          156,422         158,750        160,838         2,328        1.5%        2,088       1.3%",
  "                     Cash               0               0              0             0           na           0          na",
  "                              ___________     ___________    ___________    __________    ________     ________     ______",
  "                     Total        156,422         158,750        160,838         2,328        1.5%        2,088       1.3%",
  "",
  "",
  " 95   Dry Pea      Gen                0                0                0               0            na             0          na",
  "      and Lentil   Cash         140,000          142,450          144,211           2,450         1.8%          1,761       1.2%",
  "      Comm.        Fed                0                0                0               0            na             0          na",
  "                            ___________      ___________      ___________      __________     ________       ________     ______",
  "                   Total        140,000          142,450          144,211           2,450         1.8%          1,761       1.2%",
  "",
  "      STATE        Gen      5,125,672,253    5,349,434,418    5,370,345,878     223,762,165       4.4%       20,911,460     0.4%",
  "      TOTALS       Rev        973,836,789      995,503,003      946,345,942  21,666,214 2.2%(49,157,061) -4.9%",
  "                            ___________      ___________      ___________       __________    ________        ________    ______",
  "                   Total   14,938,007,521   15,338,996,609   15,227,211,319     400,989,088       2.7%    (111,785,290)    -0.7%",
  "",
  "Page | 107",
].join("\n");

describe("Nebraska LFO readers", () => {
  it("splits figures printed without a space between them", () => {
    expect(tokens("21,666,214 2.2%(49,157,061) -4.9%").map((t) => t.text)).toEqual([
      "21,666,214",
      "2.2%",
      "(49,157,061)",
      "-4.9%",
    ]);
    expect(tokens("0.7%160,833,151 (3,112,000)-100.0%").map((t) => t.text)).toEqual([
      "0.7%",
      "160,833,151",
      "(3,112,000)",
      "-100.0%",
    ]);
  });

  it("reads a full row by position and a row with a blank column by where its figures end", () => {
    const rows = readTypedTable([{ page: 73, text: GF_PAGE }], FULL_7);
    const labor = rows.filter((r) => r.number === "23");
    expect(labor.map((r) => [r.type, r.values])).toEqual([
      ["Aid", ["10,000,000", "0"]],
      ["Oper", ["714,525", "739,805"]],
      ["Total", ["10,714,525", "739,805"]],
    ]);
    expect(rows.find((r) => r.label === "Construction-Total")?.values).toEqual([
      "21,303,928",
      "21,303,928",
    ]);
    expect(rows.filter((r) => r.type === "Summary").map((r) => [r.label, r.values[0]])).toEqual([
      ["OPERATIONS", "2,058,012,564"],
      ["TOTAL GENERAL FUNDS", "5,349,434,418"],
    ]);
    expect(rows[0]?.label).toBe("03 Legislative Council");
  });

  it("reads agency blocks, a name printed above its number, and the State Totals", () => {
    const blocks = readBlockTable([{ page: 111, text: AF_PAGE }], FULL_7);
    expect(blocks.map((b) => [b.number, b.label, b.rows.Total?.values])).toEqual([
      ["8", "Lt. 8 Governor", ["158,750", "160,838"]],
      ["95", "95 Dry Pea and Lentil Comm.", ["142,450", "144,211"]],
      [null, "STATE TOTALS", ["15,338,996,609", "15,227,211,319"]],
    ]);
    expect(blocks[2]?.rows.Rev?.values).toEqual(["995,503,003", "946,345,942"]);
  });

  it("refuses a block that runs past the end of the page", () => {
    const cut = AF_PAGE.split("\n").slice(0, 7).join("\n");
    expect(() => readBlockTable([{ page: 1, text: cut }], FULL_7)).toThrow(/past the end/);
  });

  it("leaves a column blank when no figure ends under it, and needs a header to place a short row", () => {
    const line = `${"".padEnd(40)}999${"".padEnd(30)}888`;
    const figures = tokens(line);
    // 999 ends at 43 and 888 at 76: under columns ending at 41 and 74, not at 58.
    expect(pickColumns(figures, { ...FULL_7, under: [0, 1], ends: [41, 58, 74] }, "t")).toEqual([
      "999",
      null,
    ]);
    expect(pickColumns(figures, { ...FULL_7, under: [0, 2], ends: [41, 58, 74] }, "t")).toEqual([
      "999",
      "888",
    ]);
    expect(() => pickColumns(figures, { ...FULL_7, ends: null }, "t")).toThrow(/no column header/);
  });

  it("reads one fiscal year's row of the revenue table", () => {
    const text = [
      "Fiscal Year               Use Tax      Income Tax   Income Tax Taxes s and     Receipts    Growth",
      "FY 2021-22 NEFAB        1,992,687,000 2,314,067,089 350,228,696 222,627,134 4,879,609,919   -4.8%",
      "FY 2022-23 NEFAB        2,119,794,320 2,477,629,119 310,601,346 219,332,872 5,127,357,657   4.0%",
    ].join("\n");
    expect(readRevenueRow(text, "FY 2022-23 NEFAB", 5)).toEqual([
      "2,119,794,320",
      "2,477,629,119",
      "310,601,346",
      "219,332,872",
      "5,127,357,657",
    ]);
    expect(() => readRevenueRow(text, "FY 2023-24 NEFAB", 5)).toThrow(/0 lines/);
  });

  it("reads the printed folio, or falls back to the PDF page", () => {
    expect(folio(GF_PAGE, 75)).toBe("printed page 71");
    expect(folio("text\n\n   87\n", 88)).toBe("printed page 87");
    expect(folio("State of Nebraska Biennial Budget (2021 Session)          Page 33\n", 37)).toBe(
      "printed page 33",
    );
    expect(folio("no folio here", 9)).toBe("PDF page 9");
  });
});

describe("Nebraska Governor's tables", () => {
  const row = (n: string, name: string, figures: string[]) =>
    `       ${n}   ${name.padEnd(26)}${figures.map((f) => f.padStart(14)).join("")}`;
  const full = (n: string, name: string) =>
    row(n, name, ["1,000", "2,000", "3,000", "4,000", "5,000", "6,000", "7,000"]);
  const page = [
    "                                  FY 2022-23    FY 2023-24    FY 2024-25    FY 2025-26    FY 2025-26    FY 2026-27    FY 2026-27",
    full("003", "Legislative Council"),
    full("005", "Supreme Court"),
    full("007", "Governor"),
    `       027   ${"Transportation".padEnd(26)}${"57,184".padStart(14)}${"".padStart(14)}${["0", "0", "0", "0", "0"].map((f) => f.padStart(14)).join("")}`,
    `     State Total                   ${["9", "9", "9", "9", "9", "9", "9"].map((f) => f.padStart(14)).join("")}`,
  ].join("\n");

  it("reads seven columns, placing a row's figures under their columns when one is blank", () => {
    const { rows, total } = readGovernorTable([{ page: 84, text: page }], /^State Total$/);
    expect(rows.map((r) => r.number)).toEqual(["003", "005", "007", "027"]);
    expect(rows[0]?.label).toBe("003 Legislative Council");
    expect(rows[3]?.figures).toEqual(["57,184", null, "0", "0", "0", "0", "0"]);
    expect(total.figures).toHaveLength(7);
  });

  it("refuses a table without its total row", () => {
    expect(() => readGovernorTable([{ page: 1, text: full("003", "X") }], /^State Total$/)).toThrow(
      /no total row/,
    );
  });

  it("reads a row of the General Fund Financial Status", () => {
    const text =
      " 8     Net Receipts - (Oct NEFAB; LFO Capped Ave. Outyears)            6,335,000,000    6,950,000,000     6,965,000,000     7,258,740,000     7,673,308,000";
    expect(readStatusRow(text, /^\s*8\s+Net Receipts/)).toEqual({
      label: "Net Receipts - (Oct NEFAB; LFO Capped Ave. Outyears)",
      figures: [
        "6,335,000,000",
        "6,950,000,000",
        "6,965,000,000",
        "7,258,740,000",
        "7,673,308,000",
      ],
    });
  });
});

describe("Nebraska edition stage", () => {
  it("reads the stage from the document's edition and refuses neither or both", () => {
    expect(
      editionStage("FY2025-26 AND FY2026-27 Biennial Budget As Enacted in the 109th Legislature"),
    ).toBe("adopted");
    expect(editionStage("State of Nebraska Executive Budget 2025-2027 Biennium")).toBe("proposed");
    expect(
      editionStage("All Funds FY2019-20 Governor's Governor's Agency Request Recommendation"),
    ).toBe("proposed");
    expect(() => editionStage("General Fund Financial Status")).toThrow();
    expect(() =>
      editionStage("Executive Budget ... As Enacted in the 108th Legislature-First Session"),
    ).toThrow();
  });
});
