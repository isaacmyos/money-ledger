// Maine's readers (pipeline/budgets/me/readers.ts) on fixtures laid out as pdftotext -layout prints
// the Governor's Part A, OFPR's compilations and General Fund Status, and the Legislature's bill
// cover and bill page; and Maine's stage alias.
import { describe, expect, it } from "vitest";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";
import { ALIASES } from "../../pipeline/budgets/me/aliases.ts";
import {
  figureValue,
  readBillCover,
  readBillDisposition,
  readGfStatus,
  readPartA,
  readToc,
} from "../../pipeline/budgets/me/readers.ts";

describe("figureValue", () => {
  it("reads dollars, parentheses, minus signs and positions", () => {
    expect(figureValue("$5,538,177,275")).toBe(5538177275);
    expect(figureValue("($827,814)")).toBe(-827814);
    expect(figureValue("(2,866,841)")).toBe(-2866841);
    expect(figureValue("-$107,701,702")).toBe(-107701702);
    expect(figureValue("1433.000")).toBe(1433);
    expect(figureValue("0")).toBe(0);
    expect(figureValue("1,")).toBeNull();
    expect(figureValue("Biennium")).toBeNull();
  });
});

const PART_A_PAGE = [
  "Arts Commission, Maine",
  "",
  "                                                                     Actual     Current    Budgeted    Budgeted",
  "                                                                     2023-24    2024-25     2025-26     2026-27",
  "Department Summary - All Funds",
  "         Positions - LEGISLATIVE COUNT                                10.000     10.000      10.000      10.000",
  "         Personal Services                                       1,054,567     1,107,190   1,314,722   1,389,548",
  "         Capital Expenditures                                    4,034,808     2,300,000",
  "                                                   Total         2,592,027     2,644,650   2,512,561   2,590,555",
  "Department Summary - GENERAL FUND",
  "         Positions - LEGISLATIVE COUNT                                 6.000      6.000       6.000       6.000",
  "                                                   Total             989,120   1,028,666   1,215,619   1,265,002",
  "Department Summary - FEDERAL EXPENDITURES FUND",
  "         All Other                                               1,116,051     1,116,051    759,500     759,500",
  "                                                           A - 106",
].join("\n");

describe("readPartA", () => {
  it("reads each department's All Funds and General Fund blocks by column", () => {
    const [d, ...rest] = readPartA(["Program pages", PART_A_PAGE], "fixture");
    expect(rest).toHaveLength(0);
    expect(d?.name).toBe("Arts Commission, Maine");
    expect(d?.page).toBe(2);
    expect(d?.columns).toEqual([
      "Actual 2023-24",
      "Current 2024-25",
      "Budgeted 2025-26",
      "Budgeted 2026-27",
    ]);
    expect(d?.allFunds.total.map((c) => c?.value)).toEqual([2592027, 2644650, 2512561, 2590555]);
    expect(d?.allFunds.positions?.[2]?.value).toBe(10);
    expect(d?.generalFund?.total[3]?.printed).toBe("1,265,002");
    expect(d?.generalFund?.positions?.[3]?.value).toBe(6);
  });

  it("places a row with blank columns under the right headers", () => {
    const page = PART_A_PAGE.replace(
      "                                                   Total         2,592,027     2,644,650   2,512,561   2,590,555",
      "                                                   Total         2,592,027     2,644,650",
    );
    const [d] = readPartA([page], "fixture");
    expect(d?.allFunds.total.map((c) => c?.value ?? null)).toEqual([2592027, 2644650, null, null]);
  });

  it("refuses a page whose first block is not All Funds", () => {
    const lines = PART_A_PAGE.split("\n");
    // The General Fund block (lines 9 to 11) moved above the All Funds block (lines 4 to 8).
    const page = [...lines.slice(0, 4), ...lines.slice(9, 12), ...lines.slice(4, 9)].join("\n");
    expect(() => readPartA([page], "fixture")).toThrow(/first block is not/);
  });
});

const TOC_ALL_FUNDS = [
  "                           Total Appropriations and Allocations",
  "                                        Table of Contents",
  "Page                    Department/Agency                         2025-26                 2026-27",
  "1      DEPARTMENT OF ADMINISTRATIVE AND FINANCIAL SERVICES",
  "         (Includes Departments and Agencies - Statewide)",
  "           GENERAL FUND                                    268,486,256                     279,048,261",
  "           HIGHWAY FUND                                     (2,866,841)                     (2,964,502)",
  "           DEPARTMENT TOTAL                                265,619,415                     276,083,759",
  "110    MAINE ARTS COMMISSION",
  "           GENERAL FUND                                      1,215,619                       1,265,002",
  "           DEPARTMENT TOTAL                                  1,215,619                       1,265,002",
  "                 Appropriations and Allocations by Department - 2026-2027 Biennium",
  "                                   Table of Contents - Page 2 of 9",
].join("\n");
const TOC_GRAND = [
  "Page                   Department/Agency                         2025-26             2026-27",
  "707    GRAND TOTALS - ALL DEPARTMENTS",
  "        OPERATING FUNDS",
  "         GENERAL FUND                                             269,701,875          280,313,263",
  "         HIGHWAY FUND                                              (2,866,841)          (2,964,502)",
  "            SUBTOTAL - OPERATING FUNDS                            266,835,034          277,348,761",
  "       GRAND TOTALS - ALL DEPARTMENTS                             266,835,034          277,348,761",
  "                                  Table of Contents - Page 9 of 9",
].join("\n");

describe("readToc", () => {
  it("reads departments, their rows and the grand total", () => {
    const toc = readToc(["Cover", TOC_ALL_FUNDS, TOC_GRAND, "Detail pages"], "fixture");
    expect(toc.columns).toEqual(["2025-26", "2026-27"]);
    expect(toc.blocks.map((b) => b.name)).toEqual([
      "DEPARTMENT OF ADMINISTRATIVE AND FINANCIAL SERVICES",
      "MAINE ARTS COMMISSION",
      "GRAND TOTALS - ALL DEPARTMENTS",
    ]);
    expect(toc.blocks[0]?.rows.map((r) => r.label)).toEqual([
      "GENERAL FUND",
      "HIGHWAY FUND",
      "DEPARTMENT TOTAL",
    ]);
    expect(toc.blocks[0]?.rows[1]?.cells[1].value).toBe(-2964502);
    expect(toc.blocks[2]?.rows.map((r) => r.label)).toEqual([
      "GENERAL FUND",
      "HIGHWAY FUND",
      "SUBTOTAL - OPERATING FUNDS",
    ]);
    expect(toc.grandTotal.cells[0].value).toBe(266835034);
    expect(toc.grandTotal.page).toBe(3);
  });

  it("refuses contents with no grand total", () => {
    expect(() => readToc(["Cover", TOC_ALL_FUNDS], "fixture")).toThrow(/no grand total/);
  });
});

const STATUS = [
  "     Updated 02/03/2025",
  "",
  "                                 GENERAL FUND STATUS - FUND BALANCE SUMMARY",
  "                                             With Governor's Proposed 2026-2027 Biennial Budget (LD 210) 1",
  "                                                                                         FY 25                     FY 26                     FY 27",
  "AVAILABLE FUNDS",
  "Undedicated Revenue:",
  " December 2024 Revenue Forecast                                        $5,581,157,269             $5,538,177,275           $5,686,239,390",
  " EFY 2025 Supplemental Budget (LD 209)                                    ($2,724,413)                 ($827,814)               ($392,171)",
  "                                               2",
  " 132nd 1st Special Session Other Bills Enacted 2                                     0               $61,810,109              $94,876,409",
  " Subtotal - Undedicated Revenue                                        $5,578,432,856             $5,599,159,570           $5,780,723,628",
  "TOTAL APPROPRIATIONS                                                   $5,487,627,312             $5,759,955,105           $5,866,728,483",
].join("\n");

describe("readGfStatus", () => {
  it("reads the edition, the revenue rows, their subtotal and total appropriations", () => {
    const s = readGfStatus(STATUS, "fixture");
    expect(s.edition).toBe("With Governor's Proposed 2026-2027 Biennial Budget (LD 210)");
    expect(s.columns).toEqual(["FY 25", "FY 26", "FY 27"]);
    expect(s.revenue.map((r) => r.label)).toEqual([
      "December 2024 Revenue Forecast",
      "EFY 2025 Supplemental Budget (LD 209)",
      "132nd 1st Special Session Other Bills Enacted",
    ]);
    expect(s.revenue[1]?.cells[1]?.value).toBe(-827814);
    expect(s.revenue[2]?.cells[0]?.value).toBe(0);
    expect(s.revenueSubtotal.cells[1]?.value).toBe(5599159570);
    expect(s.totalAppropriations.cells[2]?.value).toBe(5866728483);
  });

  it("refuses a page without the subtotal", () => {
    expect(() =>
      readGfStatus(STATUS.replace(" Subtotal - Undedicated Revenue", " Something"), "fixture"),
    ).toThrow();
  });
});

describe("bills", () => {
  const COVER = [
    "       132nd MAINE LEGISLATURE",
    "Legislative Document                                                                          No. 210",
    "H.P. 132                                                    House of Representatives, January 21, 2025",
    "Presented by Representative GATTINE of Westbrook. (GOVERNOR'S BILL)",
  ].join("\n");

  it("reads the Governor's bill's number and the day it was presented in the House", () => {
    expect(readBillCover(COVER, "fixture")).toEqual({
      ld: "210",
      paper: "H.P. 132",
      date: "2025-01-21",
      quote: "H.P. 132 House of Representatives, January 21, 2025",
    });
    expect(() => readBillCover(COVER.replace("(GOVERNOR'S BILL)", ""), "fixture")).toThrow();
  });

  it("reads a signed budget law's disposition and refuses a veto", () => {
    const page =
      "Fiscal Note Final Disposition Emergency Enacted, Jun 17, 2019 Governor's Action: Emergency Signed, Jun 17, 2019 Chaptered Law ACTPUB , Chapter 343 Printed Chapter PDF";
    expect(readBillDisposition(page, "fixture")).toMatchObject({
      enacted: "2019-06-17",
      signed: "2019-06-17",
      chapter: "343",
    });
    expect(() =>
      readBillDisposition(page.replace("Emergency Signed", "Veto Sustained"), "fixture"),
    ).toThrow(/Signed/);
  });
});

describe("Maine stage alias", () => {
  it("is anchored and declared for OFPR's General Fund Status", () => {
    expect(ALIASES).toHaveLength(1);
    for (const a of ALIASES) {
      expect(a.pattern.source.startsWith("^")).toBe(true);
      expect(a.pattern.source.endsWith("$")).toBe(true);
    }
  });

  it("reads the status as of the budget session as adopted", () => {
    for (const edition of [
      "Through the 132nd Legislature, 1st Special Session",
      "Through 131st First Special Session",
      "Through 130th Legislature, 1st Special Session",
      "Through the end of the 129th Legislature, 1st Regular Session",
    ])
      expect(aliasStage(`General Fund Status - Fund Balance Summary, ${edition}: FY 26`)).toBe(
        "adopted",
      );
  });

  it("does not match the status with a proposal, or other columns", () => {
    for (const header of [
      "General Fund Status - Fund Balance Summary: With Governor's Proposed 2026-2027 Biennial Budget (LD 210): FY 26",
      "General Fund Status - Fund Balance Summary, Through the 132nd Legislature, 2nd Regular Session: FY 26",
      "General Fund Status - Fund Balance Summary, Through the 132nd Legislature, 1st Special Session",
      "FY 26",
    ])
      expect(aliasStage(header)).toBeNull();
  });
});
