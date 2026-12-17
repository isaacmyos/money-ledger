// Albuquerque's readers (pipeline/budgets/nm-albuquerque/books.ts). The page text below copies lines
// of the City's Proposed and Approved Budget books as pdftotext -layout prints them, shortened.
import { describe, expect, it } from "vitest";
import {
  firstColumnHeader,
  folioOf,
  groupName,
  placeCells,
  revenueTable,
  rowOf,
  rowTable,
  splitLine,
  type RowTableSpec,
} from "../../pipeline/budgets/nm-albuquerque/books.ts";
import type { TableMeta } from "../../pipeline/budgets/lib/build.ts";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";

const ctxOf = (text: string): PlaceContext => ({
  doc: () => {
    throw new Error("not used");
  },
  pageText: () => text,
  json: () => null,
  htmlText: () => "",
});

const meta = (rest: Partial<TableMeta> = {}): TableMeta => ({
  id: "t",
  measure: "spending",
  scope: "all_funds",
  dimension: "department",
  basisKey: "b",
  precision: 1000,
  doc: "d",
  page: 1,
  pageLabel: "printed page 1",
  title: "T",
  ...rest,
});

// FY 2027 Proposed Budget, Combined Appropriations (PDF page 50): Aviation prints no General Fund
// cell, and the page number prints between the rows.
const DEPARTMENTS = [
  "                                     COMBINED APPROPRIATIONS BY FUND GROUP AND DEPARTMENT - PROPOSED BUDGET FY/27",
  "                                                                                ($000's)",
  "                                                                   INTERFUND          COMBINED          GENERAL     DEBT SERVICE      ENTERPRISE",
  "                                                TOTAL             ELIMINATION          TOTAL             FUND           FUNDS            FUNDS",
  "     AV-Aviation Department                              77,901             (7,383)           85,284                                 0           85,284",
  "     AW-Animal Welfare Department                        15,969                   0           15,969           15,969              0                0",
  "44",
  "     CI-City Support Department                         137,855             (19,684)         157,539           31,901        125,638                0",
  "     Totals                                             231,725             (27,067)         258,792           47,870        125,638           85,284",
  "     Enterprise Interfund Debt Service                        0                   0                0                0              0                0",
  "     Grand Total                                        231,725             (27,067)         258,792           47,870        125,638           85,284",
].join("\n");

const DEPT_SPEC: RowTableSpec = {
  start: /\bELIMINATION\b/,
  end: /^Grand Total$/,
  columns: 6,
  subtotal: /^Totals$/,
};

describe("Albuquerque Combined Appropriations", () => {
  it("reads the first column's header as printed", () => {
    expect(firstColumnHeader(DEPARTMENTS)).toBe("TOTAL");
    const fy23 = DEPARTMENTS.replace(
      "                                                TOTAL             ELIMINATION",
      "                                         TOTAL PROPOSED       ELIMINATION",
    );
    expect(firstColumnHeader(fy23)).toBe("TOTAL PROPOSED");
  });

  it("reads departments, all funds, skipping Totals, zero rows and the page number", () => {
    const t = rowTable(ctxOf(DEPARTMENTS), {
      ...meta(),
      spec: DEPT_SPEC,
      column: 0,
      columnLabel: "TOTAL",
      scale: 1000,
    });
    expect(t.lines.map((l) => [l.original, l.amount])).toEqual([
      ["AV-Aviation Department", 77_901_000],
      ["AW-Animal Welfare Department", 15_969_000],
      ["CI-City Support Department", 137_855_000],
    ]);
    expect(t.total.amount).toBe(231_725_000);
    expect(t.total.receipt.row).toBe("Grand Total");
  });

  it("places a row's figures by position when a cell is blank", () => {
    const t = rowTable(ctxOf(DEPARTMENTS), {
      ...meta({ scope: "general_fund" }),
      spec: DEPT_SPEC,
      column: 3,
      columnLabel: "GENERAL FUND",
      scale: 1000,
    });
    // Aviation's General Fund cell is blank, so it is not a line; its debt service 0 is not read
    // as the General Fund.
    expect(t.lines.map((l) => l.original)).toEqual([
      "AW-Animal Welfare Department",
      "CI-City Support Department",
    ]);
    expect(t.total.amount).toBe(47_870_000);
  });

  it("refuses a figure it cannot place in a column", () => {
    const row = splitLine("  X     12          34", 1);
    expect(() => placeCells(row, [8, 40, 60])).toThrow(/cannot place/);
  });

  it("finds the folio printed alone on a line", () => {
    expect(folioOf(DEPARTMENTS)).toBe("44");
    expect(folioOf("no page number")).toBeNull();
  });
});

// FY 2027 Approved Budget, Combined Revenues (PDF page 313), shortened to four columns: headings
// with zeros, a subtotal whose label wraps around its figures, and the page number.
const REVENUE = [
  "                       COMBINED REVENUES BY FUND GROUP AND SOURCE - APPROVED BUDGET FY/27",
  "                                                        ($000's)",
  "                                                INTERFUND     COMBINED      GENERAL",
  "                                      TOTAL       ELIMINATION     TOTAL         FUND",
  "      TAXES                                                 0",
  "        Property Tax                   200,946              0       200,946       115,555",
  "        Gross Receipts                 301,807              0       301,807       301,807",
  "        TOTAL TAXES                    502,753              0       502,753       417,362",
  "      LICENSES & PERMITS                21,631              0         21,631       17,593",
  "      INTERGOVERNMENTAL REVENUES                            0",
  "        Federal Grants                  26,694              0         26,694            0",
  "        TOTAL INTERGOVERNMENTAL",
  "                                        26,694              0         26,694            0",
  "      REVENUES",
  "      STATE SHARED REVENUE                                  0",
  "        State Shared Gross Receipts    314,683              0        314,683      311,283",
  "        TOTAL STATE SHARED REVENUE     314,683              0        314,683      311,283",
  "307",
  "      INTERFUND/INTERNAL SERVICE",
  "      REVENUES",
  "        Transfers                       28,886        (75,392)       104,278        8,658",
  "        PILOT                              103         (2,430)         2,533        2,533",
  "                                        28,989        (77,822)       106,811       11,191",
  "        TOTAL INTERFUND/INTERNAL",
  "      TOTAL CURRENT RESOURCES           894,750        (77,822)       972,574      757,429",
  "        APPROPRIATED FUND BALANCE      187,083              0        187,083       62,068",
].join("\n");

describe("Albuquerque Combined Revenues", () => {
  const read = (column: number) =>
    revenueTable(ctxOf(REVENUE), {
      ...meta({ measure: "revenue", dimension: "source" }),
      aliases: { Pilot: "PILOT (payments in lieu of taxes)" },
      start: /\bELIMINATION\b/,
      column,
      columnLabel: "TOTAL",
      scale: 1000,
      columns: 4,
    });

  it("names each source with its group and leaves out subtotals", () => {
    const t = read(0);
    expect(t.lines.map((l) => [l.name, l.original, l.amount])).toEqual([
      ["Taxes: Property Tax", "Property Tax", 200_946_000],
      ["Taxes: Gross Receipts", "Gross Receipts", 301_807_000],
      ["Licenses and Permits", "LICENSES & PERMITS", 21_631_000],
      ["Intergovernmental: Federal Grants", "Federal Grants", 26_694_000],
      ["State Shared: State Shared Gross Receipts", "State Shared Gross Receipts", 314_683_000],
      ["Interfund/Internal Service: Transfers", "Transfers", 28_886_000],
      ["Interfund/Internal Service: PILOT (payments in lieu of taxes)", "PILOT", 103_000],
    ]);
    expect(t.total.amount).toBe(894_750_000);
    expect(t.lines.reduce((s, l) => s + l.amount, 0)).toBe(t.total.amount);
  });

  it("reads the General Fund column, leaving out zeros", () => {
    const t = read(3);
    expect(t.lines.map((l) => l.name)).not.toContain("Intergovernmental: Federal Grants");
    expect(t.total.amount).toBe(757_429_000);
  });

  it("names revenue groups without the word revenue", () => {
    expect(groupName("INTERGOVERNMENTAL REVENUES")).toBe("Intergovernmental");
    expect(groupName("INTERFUND/INTERNAL SERVICE REVENUES")).toBe("Interfund/Internal Service");
    expect(groupName("TAXES")).toBe("Taxes");
  });
});

// FY 2027 Approved Budget, Full-Time Personnel Complement (PDF page 349), shortened.
const POSITIONS = [
  "                  FULL-TIME PERSONNEL COMPLEMENT BY DEPARTMENT",
  "                                                               ORIGINAL          REVISED         ESTIMATED        APPROVED",
  "                                                ACTUAL         BUDGET            BUDGET           ACTUAL           BUDGET",
  "                                                 FY/25          FY/26             FY/26            FY/26            FY/27",
  " TOTAL EMPLOYMENT:                                 7,083            7,074           7,078            7,082           6,950",
  " COMPONENTS:",
  "   General Fund                                     5,173             5,160           5,163            5,163           5,070",
  " Enterprise Funds",
  "  Aviation Fund - 611                                 300               306             306              306           1,813",
  " Total Enterprise Funds                             1,435             1,439           1,439            1,439           1,813",
  " Other Funds",
  "   Senior Services Provider -250                       66                 66              66               65              67",
  " Total Other Funds                                    273               273             273              274              67",
  " TOTAL EMPLOYMENT                                   7,083             7,074           7,078            7,082           6,950",
].join("\n");

const POS_SPEC: RowTableSpec = {
  start: /^\s*COMPONENTS:/,
  end: /^TOTAL EMPLOYMENT$/,
  columns: 5,
  subtotal: /^Total /,
};

describe("Albuquerque positions by fund", () => {
  it("keeps a fund number that ends a label in the label", () => {
    expect(splitLine("  Aviation Fund - 611      300    306", 1, 2).label).toBe(
      "Aviation Fund - 611",
    );
    expect(splitLine("  Senior Services Provider -250   66   67", 1, 2).label).toBe(
      "Senior Services Provider -250",
    );
  });

  it("reads the budget-year column to TOTAL EMPLOYMENT, skipping fund-type subtotals", () => {
    const t = rowTable(ctxOf(POSITIONS), {
      ...meta({ measure: "positions", dimension: "fund", precision: 0.01 }),
      spec: POS_SPEC,
      column: 4,
      columnLabel: "APPROVED BUDGET FY/27",
      scale: 1,
    });
    expect(t.lines.map((l) => [l.original, l.amount])).toEqual([
      ["General Fund", 5070],
      ["Aviation Fund - 611", 1813],
      ["Senior Services Provider -250", 67],
    ]);
    expect(t.total.amount).toBe(6950);
  });

  it("finds the General Fund row", () => {
    expect(rowOf(POSITIONS, POS_SPEC, /^General Fund$/).row.cells[4]).toBe("5,070");
  });
});
