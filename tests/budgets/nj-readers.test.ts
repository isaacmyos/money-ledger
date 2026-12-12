// New Jersey's readers (pipeline/budgets/nj/readers.ts): the Detailed Budget's "left | label |
// right" summary rows (a wrapped label, a department total whose figures print on the next line,
// "--" minus signs and dash cells), the Budget Message's Resources list (a row printed without a dot
// leader, chart text after the figure), the State Funded Workforce appendix, the Appropriations
// Handbook's Major Taxes, and the names and folios.
import { describe, expect, it } from "vitest";
import {
  figure,
  folio,
  handbookFigure,
  leaderRows,
  majorTaxRows,
  njName,
  ombDepartmentTotal,
  ombRows,
  printedName,
  scoresheetPage,
  splitLine,
  workforceRows,
} from "../../pipeline/budgets/nj/readers.ts";

describe("figures", () => {
  it("reads commas, '--' and parenthesized minus signs, and dash cells", () => {
    expect(figure("12,445,034")).toBe(12445034);
    expect(figure("--23,549")).toBe(-23549);
    expect(figure("(1,198,500)")).toBe(-1198500);
    expect(figure("$56,807,671")).toBe(56807671);
    expect(figure("------")).toBeNull();
    expect(figure("---")).toBeNull();
    expect(() => figure("Fees,")).toThrow();
  });

  it("splits a line into left figures, label and right figures", () => {
    const s = splitLine(
      "   34,841,985        3,579,105       - 35,917       38,385,173   33,889,077        Total General Fund                     36,203,404 35,889,054       35,515,387",
    );
    expect(s.label).toBe("Total General Fund");
    expect(s.right).toEqual(["36,203,404", "35,889,054", "35,515,387"]);
    expect(s.left).toHaveLength(6);
    const leader = splitLine(
      "Sales . . . . . . . . . . . . . . . . . . . . . . . . .   14,649,558",
    );
    expect(leader).toEqual({ left: [], label: "Sales", right: ["14,649,558"] });
  });
});

describe("Detailed Budget summary tables", () => {
  const TABLE_II = [
    "                                                                                                                                             Year Ending",
    "    Orig. &                 Transfers &                                                                                    2026",
    "     mental       (R)Recpts.   gencies    Available              Expended                                                  Approp.       Requested       mended",
    "                                                                                General Fund",
    "   11,530,824        1,313,932        --23,549      12,821,207   11,610,049       Direct State Services                   12,284,101 12,445,034       12,445,034",
    "   15,631,431          979,462        --12,989      16,597,904   15,052,111       Grants--in--Aid                         15,999,561 16,966,516       16,592,849",
    "",
    "   34,841,985        3,579,105       - 35,917       38,385,173   33,889,077        Total General Fund                     36,203,404 35,889,054       35,515,387",
    "       38,902              ------        --480          38,422       38,288        Gubernatorial Elections Fund               25,480        ------           ------",
    "   57,840,162        3,772,551       - 95,319       61,517,394   56,548,570    GRAND TOTAL STATE",
    "                                                                                   APPROPRIATIONS                         59,748,787 61,167,335       60,728,568",
    "",
    "                                                                                 B--3",
  ].join("\n");

  it("reads the right-hand figures and joins a wrapped label", () => {
    const rows = ombRows(TABLE_II, {
      start: /^\s*General Fund\s*$/,
      end: /^GRAND TOTAL STATE APPROPRIATIONS$/,
      columns: 3,
    });
    expect(rows.map((r) => r.label)).toEqual([
      "Direct State Services",
      "Grants--in--Aid",
      "Total General Fund",
      "Gubernatorial Elections Fund",
      "GRAND TOTAL STATE APPROPRIATIONS",
    ]);
    expect(rows[3]?.right).toEqual(["25,480", "------", "------"]);
    expect(rows[4]?.right[2]).toBe("60,728,568");
    expect(folio(TABLE_II)).toBe("B-3");
  });

  it("refuses a row with the wrong number of right-hand figures", () => {
    const text = ["General Fund", "  1   2   3   4   5   Direct State Services  10  20"].join("\n");
    expect(() => ombRows(text, { start: /^General Fund$/, end: /^Total$/, columns: 3 })).toThrow(
      /expected 3/,
    );
  });

  it("reads a department total whose figures print on the line after its label", () => {
    const text = [
      "      516           ---           ---           516         514        Total Casino Revenue Fund                          516         516            516",
      "",
      "1,404,408       64,075       - 89,369      1,379,114   1,306,418   Total Appropriation, Department of Health",
      "                                                                                                                    1,534,640 1,422,430        1,422,430",
      "",
      "                                           SUMMARY OF APPROPRIATIONS BY PROGRAM",
      "   99,999    1    1    1    1   Total Appropriation, Department of Health      1   2   3",
    ].join("\n");
    const row = ombDepartmentTotal(text);
    expect(row.label).toBe("Total Appropriation, Department of Health");
    expect(row.right).toEqual(["1,534,640", "1,422,430", "1,422,430"]);
  });

  it("reads a department total whose name wraps", () => {
    const text = [
      "  75,263       926          ---     76,189     75,215   Total Appropriation,",
      "                                                         Department of Banking and Insurance           67,251    79,417     79,417",
    ].join("\n");
    const row = ombDepartmentTotal(text);
    expect(row.label).toBe("Total Appropriation, Department of Banking and Insurance");
    expect(row.right[2]).toBe("79,417");
  });
});

describe("Budget Message resources list", () => {
  const RESOURCES = [
    "            Casino Revenue 1%",
    "                                        Resources",
    "                                         (in millions)",
    " Income Tax . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . $   18,155",
    " Casino Revenue . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . .            425          Treasury $684",
    " Other Major Taxes:",
    "  Business Alternative Income Tax . . . . . . . . . . . . . .                         2,700",
    "  Petroleum Products Gross Receipts (net of reserve)                                    861",
    "                                                                        Law $950",
    " Other Revenues . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . .       4,073        C",
    " Subtotal Revenues . . . . . . . . . . . . . . . . . . . . . . . . . . . . .          26,214",
    " Reserved CBT Fund Balance Adjustment . . . . . . . . . . . .                          (307)",
  ].join("\n");

  it("reads each row's first figure, including a row printed without a leader", () => {
    const rows = leaderRows(RESOURCES, /^Subtotal Revenues$/);
    expect(rows.map((r) => [r.label, r.value])).toEqual([
      ["Income Tax", 18155],
      ["Casino Revenue", 425],
      ["Business Alternative Income Tax", 2700],
      ["Petroleum Products Gross Receipts (net of reserve)", 861],
      ["Other Revenues", 4073],
      ["Subtotal Revenues", 26214],
    ]);
  });
});

describe("State Funded Workforce", () => {
  it("reads three figures per row and keeps a division's dash", () => {
    const text = [
      "                                                     STATE FUNDED WORKFORCE",
      "                                                                                             FY 2025     FY 2026     Funded",
      "                                                                                              Actual     1/09/26     Positions",
      "AGRICULTURE.........................................................................              113         121          132",
      "BANKING AND INSURANCE.................................................                             ---         ---          ---",
      "CORRECTIONS (Balance)........................................................                   5,649       5,687        5,908",
      " - Parole Board...........................................................................        649         667          672",
      " - SCI                                                                                             44          37           47",
      "GRAND TOTAL........................................................................            41,876      42,772       44,925",
    ].join("\n");
    const rows = workforceRows(text);
    expect(rows.map((r) => r.label)).toEqual([
      "AGRICULTURE",
      "BANKING AND INSURANCE",
      "CORRECTIONS (Balance)",
      "- Parole Board",
      "- SCI",
      "GRAND TOTAL",
    ]);
    expect(rows[3]?.right).toEqual(["649", "667", "672"]);
    expect(rows[1]?.right[2]).toBe("---");
  });
});

describe("Appropriations Handbook revenues", () => {
  const MAJOR = [
    "Undesignated Fund Balance, July 1, 2026 . . . . . . . . . . . .                            7,666,482",
    "                                                                                  Major Taxes",
    "Sales . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . .   14,649,558",
    "Energy Tax Receipts -- Sales Tax . . . . . . . . . . . . . . . . . .                        805,636",
    "  Less: Sales Tax Dedication . . . . . . . . . . . . . . . . . . .                  (1,198,500)",
    "  Less: Petroleum Products Gross Receipts - Capital Reserves . . . .                 (777,369)",
    "",
    "          Total Major Taxes . . . . . . . . . . . . . . . . . . . . .             13,479,325",
    "                                                                                                            A--5",
  ].join("\n");

  it("reads the Major Taxes block to its total, negative rows included", () => {
    const rows = majorTaxRows(MAJOR);
    expect(rows.map((r) => [r.label, r.value])).toEqual([
      ["Sales", 14649558],
      ["Energy Tax Receipts -- Sales Tax", 805636],
      ["Less: Sales Tax Dedication", -1198500],
      ["Less: Petroleum Products Gross Receipts - Capital Reserves", -777369],
      ["Total Major Taxes", 13479325],
    ]);
    expect(rows.slice(0, -1).reduce((s, r) => s + r.value, 0)).toBe(13479325);
    expect(folio(MAJOR)).toBe("A-5");
  });

  it("finds one labeled figure, and refuses an ambiguous label", () => {
    const text = [
      "            Total Interfund Transfers . . . . . . . .        663,804",
      "            Total Revenues, General Fund . . . . . . . .             33,899,246",
    ].join("\n");
    expect(handbookFigure(text, /^Total Revenues, General Fund$/).value).toBe(33899246);
    expect(() => handbookFigure(`${text}\n${text}`, /^Total Interfund Transfers$/)).toThrow(
      /2 rows/,
    );
  });
});

describe("names and pages", () => {
  it("turns pdftotext's doubled hyphens back into the book's hyphens", () => {
    expect(printedName("Grants--in--Aid")).toBe("Grants-in-Aid");
    expect(printedName("Grants --in --Aid")).toBe("Grants-in-Aid");
    expect(printedName("Grants-- in-- Aid")).toBe("Grants-in-Aid");
    expect(printedName("Energy Tax Receipts -- Sales Tax")).toBe("Energy Tax Receipts - Sales Tax");
    expect(njName("Department of Military and Veterans’ Affairs").key).toBe(
      "department-of-military-and-veterans-affairs",
    );
  });

  it("reads the scoresheet's section and page", () => {
    expect(
      scoresheetPage("Comparison of Appropriations by Department   Section E, Page 1 of 1"),
    ).toBe("Section E, Page 1 of 1");
    expect(scoresheetPage("Comparison of Budget Amounts      Page D1")).toBe("Page D1");
  });
});
