// Jacksonville's budget book reader (pipeline/budgets/fl-jacksonville/books.ts): cells cut at runs of
// two or more spaces, so labels ending in numbers stay labels; short rows placed by where their
// figures end; and the layout quirks of the books, copied from their pages.
import { describe, expect, it } from "vitest";
import {
  cellAmount,
  readRows,
  type RowSpec,
} from "../../pipeline/budgets/fl-jacksonville/books.ts";

const SUMMARY: RowSpec = {
  start: /Adopted\s+Proposed\s+Approved/,
  end: /^Total For All Funds$/,
  columns: 4,
  skip: /^\s*(Total|TOTAL)\s(?!.*For All)/,
};

const PAGE = [
  "                                            City of Jacksonville, Florida",
  "                                               Summary of Budgets",
  "",
  "                                                          FY 2025 - 2026           FY 2026 - 2027",
  "                                                                Adopted         Proposed        Approved         Change",
  "",
  "General Fund",
  "00111   General Fund Operating                            2,003,918,147     2,026,502,015   2,026,799,396     22,881,249",
  "00112   Mosquito Control State 1                                 47,503            65,003          65,003         17,500",
  "        Total General Fund                                2,003,965,650     2,026,567,018   2,026,864,399     22,898,749",
  "Special Revenue Funds",
  "15213   Court Costs $65 Fee FS: 939 185                        1,000             2,000           2,000          1,000",
  "11559   Local Hospital Tax Fund                                               10,000,000               0               0",
  "             Total For All Funds                          2,003,966,650     2,038,569,018   2,028,866,399     24,899,749",
].join("\n");

describe("readRows", () => {
  it("keeps numbers at the end of a label in the label", () => {
    const rows = readRows(PAGE, 14, SUMMARY);
    expect(rows.map((r) => r.label)).toEqual([
      "00111 General Fund Operating",
      "00112 Mosquito Control State 1",
      "15213 Court Costs $65 Fee FS: 939 185",
      "11559 Local Hospital Tax Fund",
      "Total For All Funds",
    ]);
    expect(rows[1]?.cells).toEqual(["47,503", "65,003", "65,003", "17,500"]);
  });

  it("places a short row's figures by where they end on the line", () => {
    const rows = readRows(PAGE, 14, SUMMARY);
    expect(rows[3]?.cells).toEqual([null, "10,000,000", "0", "0"]);
  });

  it("skips headings and subtotals, and ends at the total row", () => {
    const rows = readRows(PAGE, 14, SUMMARY);
    expect(rows.some((r) => r.label.includes("Total General Fund"))).toBe(false);
    expect(rows.at(-1)?.cells[2]).toBe("2,028,866,399");
  });

  it("splits a total row's figures from a label set one space away", () => {
    const text = [
      "                    FY 2024 - 2025   FY 2025 - 2026        FY 2026 - 2027",
      "                        ACTUALS          ADOPTED       PROPOSED        APPROVED",
      "  Reserves                                   0       24,751,533      (6,482,838)",
      "TOTAL GENERAL FUND OPERATING EXPENDITURES 1,871,151,158           2,003,918,147    2,026,502,015",
    ].join("\n");
    const rows = readRows(text, 24, {
      start: /ADOPTED\s+PROPOSED\s+APPROVED/,
      end: /^TOTAL GENERAL FUND OPERATING EXPENDITURES$/,
      columns: 3,
    });
    expect(rows.at(-1)).toMatchObject({
      label: "TOTAL GENERAL FUND OPERATING EXPENDITURES",
      cells: ["1,871,151,158", "2,003,918,147", "2,026,502,015"],
    });
    expect(cellAmount(rows[0]?.cells[2] ?? null)).toBe(-6482838);
  });

  it("joins a row whose page number is printed on its line to the figures below", () => {
    const text = [
      "                                                       Adopted        Proposed        Approved        Change",
      "53106   IT System Development Fund                           6,791,200     15,840,086                      9,048,886",
      "54101   Public Building Allocations                          15",
      "                                                            56,394,789     58,119,698                      1,724,909",
      "             Total For All Funds                            63,185,989     73,959,784                     10,773,795",
    ].join("\n");
    const rows = readRows(text, 15, { ...SUMMARY, columns: 3 });
    expect(rows[1]).toMatchObject({
      label: "54101 Public Building Allocations",
      cells: ["56,394,789", "58,119,698", "1,724,909"],
    });
  });

  it("drops footnote marks after a figure", () => {
    const text = [
      "                                                    Adopted         Proposed    Approved      Change",
      "    00111   General Fund Operating                    6,533           6,768      6,750 (a)     217",
      "                      Total Employee Cap All Subfunds 6,533           6,768      6,750         217",
    ].join("\n");
    const rows = readRows(text, 178, {
      start: /Proposed\s+Approved\s+Change/,
      end: /^Total Employee Cap All Subfunds$/,
      columns: 4,
    });
    expect(rows[0]?.cells).toEqual(["6,533", "6,768", "6,750", "217"]);
  });

  it("refuses a figure that fits no column, and a missing total row", () => {
    const stray = PAGE.replace(
      "11559   Local Hospital Tax Fund                                               10,000,000",
      "11559   Local Hospital Tax Fund                                     10,000,000          ",
    );
    expect(() => readRows(stray, 14, SUMMARY)).toThrow(/fits no column/);
    expect(() => readRows(PAGE, 14, { ...SUMMARY, end: /^Grand Total$/ })).toThrow(
      /total row .* not found/,
    );
  });
});
