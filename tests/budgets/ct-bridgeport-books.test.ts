// Bridgeport's budget book reader (pipeline/budgets/ct-bridgeport/books.ts): rows read from the right
// with exactly `columns` figures; "$" signs and the FY 2027 books' backspace characters dropped; a
// label's last word printed under its row ("PERMITS") joined to that row; percent rows skipped; the
// two-digit codes dropped from names, and a second row printed with the same name named by its
// category code. Page text copied from the books (FY 2026 Proposed and Adopted, FY 2027 Adopted).
import { describe, expect, it } from "vitest";
import {
  bookTable,
  confirmHeader,
  pageLabelOf,
  readRows,
  totalFigure,
  type BookTableSpec,
  type RowSpec,
} from "../../pipeline/budgets/ct-bridgeport/books.ts";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";

const ctxOf = (page: string): PlaceContext => ({
  doc: () => {
    throw new Error("not used");
  },
  pageText: () => page,
  json: () => null,
  htmlText: () => "",
});

// FY 2027 Adopted, page 31 (shortened): backspaces stand between the columns in pdftotext's text.
const BS = "\b";
const AGENCY = [
  "BY AGENCY CATEGORY",
  "                                                                                FY27         FY27 ADPT",
  "                                                   FY26        FY27 MAYOR      COUNCIL         VS FY26",
  "                       FY24          FY25       ADOPTED         PROPOSED      ADOPTED            ADPT",
  "FUNC DESCRIPTION      ACTUALS       ACTUALS       BUDGET          BUDGET       BUDGET           BUDGET",
  `01 GENERAL GOVERNMENT  ${BS} ${BS}  51,553,858 ${BS} ${BS} 52,755,644 ${BS} 56,251,041 ${BS} 59,677,133 ${BS} 60,107,585 ${BS} (3,856,544)`,
  "08 EDUCATION         239,735,982   242,735,982   245,860,982     250,860,982   255,860,982     (10,000,000)",
  "09 FOOD SERVICE       20,619,405    20,283,562    26,872,082               -             -      26,872,082",
  "Total Expenditures   312,000,000   315,000,000   320,000,000     310,538,115   315,968,567      (4,000,000)",
  "",
  "CIT Y OF BRIDGEPORT, CONNECTICUT | Adopted GENERAL FUND BUDGET 2026-2027                         31",
  "",
  "                                                              Back to Table of Contents ",
].join("\n");

const AGENCY_ROWS: RowSpec = {
  start: /^\s*FUNC DESCRIPTION\s+ACTUALS/,
  end: /^Total Expenditures$/,
  columns: 6,
};

// FY 2026 Adopted, page 36 (shortened): a label's last word printed on the line under its row.
const REVENUE = [
  "                                                               FY26        FY26 FY26 ADPT",
  "                                                   FY25     MAYOR      COUNCIL    VS FY25",
  "CHAR                                       FY23        FY24 MODIFIED PROPOSED   ADOPTED        MOD",
  "CODE DESCRIPTION                       ACTUALS     ACTUALS      BUDGET      BUDGET      BUDGET    BUDGET",
  " 17 NON-BUSINESS LICENSES AND         6,175,330   5,482,922   5,551,251   5,516,050   6,122,590   571,339",
  "     PERMITS",
  " 18 PYMNT IN LIEU OF TAX             24,085,891 26,231,429 26,884,404 21,807,003 21,857,003 -5,027,401",
  " 21 RENTS AND LEASES                  3,033,411   3,226,281   3,303,775   3,246,355   3,421,355    117,581",
  " 95 RENTS AND LEASES                     33,566      63,273      75,000      75,000      75,000          0",
  " 97 SHARED REVENUES                           0     200,000           0           0           0          0",
  "     TOTAL REVENUE                   39,327,764  35,203,905  35,814,430  30,644,408  31,475,948 -4,338,481",
].join("\n");

const REVENUE_ROWS: RowSpec = {
  start: /^\s*CODE DESCRIPTION\s+ACTUALS/,
  end: /^TOTAL REVENUE$/,
  columns: 6,
  wrapAfter: /^PERMITS$/,
};

// FY 2026 Proposed, page 16 (shortened): percent rows between the divisions.
const FTE = [
  "                               FY19-20 FY20-21 FY21-22 FY22-23 FY23-24 FY24-25  FY25-26    FY25",
  "DEPARTMENTS                      Total   Total   Total   Total   Total   Total    Total   Total",
  "GENERAL GOVERNMENT               157.5   156.5   160.5   166.0   167.0   165.0    163.5    -1.5",
  "% OF TOTAL EMPLOYEES              11%     11%     12%     12%     12%     12%      12%",
  "PUBLIC SAFETY                    862.0   859.0   866.0   866.0   769.0   772.0    770.0    -2.0",
  "% OF TOTAL EMPLOYEES              63%     62%     63%     63%     56%     56%      56%",
  "TOTAL: ALL CITY EMPLOYEES      1,019.5 1,015.5 1,026.5 1,032.0   936.0   937.0    933.5    -3.5",
].join("\n");

function meta(overrides: Partial<BookTableSpec>): BookTableSpec {
  return {
    id: "t",
    measure: "spending",
    scope: "general_fund",
    dimension: "department",
    basisKey: "general-fund",
    precision: 1,
    doc: "fy2027-adopted",
    page: 31,
    pageLabel: "printed page 31",
    title: "By Agency Category (General Fund)",
    rows: AGENCY_ROWS,
    column: 4,
    columnLabel: "FY27 COUNCIL ADOPTED BUDGET",
    headerLines: 3,
    codes: true,
    ...overrides,
  };
}

describe("readRows", () => {
  it("reads figures past backspace characters and keeps a dash as a figure", () => {
    const rows = readRows(AGENCY, AGENCY_ROWS);
    expect(rows.map((r) => r.label)).toEqual([
      "01 GENERAL GOVERNMENT",
      "08 EDUCATION",
      "09 FOOD SERVICE",
      "Total Expenditures",
    ]);
    expect(rows[0]?.figures).toEqual([
      "51,553,858",
      "52,755,644",
      "56,251,041",
      "59,677,133",
      "60,107,585",
      "(3,856,544)",
    ]);
    expect(rows[2]?.figures[4]).toBe("-");
  });

  it("drops dollar signs standing apart from or joined to their figures", () => {
    const page = [
      "Function   Function Description   Actuals   Actuals   Budget   Requested   Proposed Budget   Mod. Budget",
      "   01      GENERAL GOVERNMENT     $ 48,383,096 $ 51,553,858 $ 55,639,069 $ 57,706,094 $ 56,366,239 $ (727,170)",
      "           TOTALS                 $48,383,096 $51,553,858 $55,639,069 $57,706,094 $56,366,239 -$727,170",
    ].join("\n");
    const rows = readRows(page, { start: /^Function/, end: /^TOTALS$/, columns: 6 });
    expect(rows[0]?.figures[4]).toBe("56,366,239");
    expect(rows[1]?.figures[5]).toBe("-727,170");
  });

  it("joins a label's last word printed under its row to that row, not to the next", () => {
    const rows = readRows(REVENUE, REVENUE_ROWS);
    expect(rows[0]?.label).toBe("17 NON-BUSINESS LICENSES AND PERMITS");
    expect(rows[1]?.label).toBe("18 PYMNT IN LIEU OF TAX");
  });

  it("skips percent rows and refuses a row with the wrong number of figures", () => {
    const spec: RowSpec = {
      start: /^DEPARTMENTS\s+Total/,
      end: /^TOTAL: ALL CITY EMPLOYEES$/,
      columns: 8,
      skip: /^% OF TOTAL EMPLOYEES/,
    };
    expect(readRows(FTE, spec).map((r) => r.label)).toEqual([
      "GENERAL GOVERNMENT",
      "PUBLIC SAFETY",
      "TOTAL: ALL CITY EMPLOYEES",
    ]);
    const { skip: _skip, ...unskipped } = spec;
    expect(() => readRows(FTE, unskipped)).toThrow(/has 7 figures, expected 8/);
  });

  it("stops when the header or the total row is missing", () => {
    expect(() => readRows(AGENCY, { ...AGENCY_ROWS, start: /^NOPE/ })).toThrow(/not found/);
    // Past a missing total row the reader meets the page's foot, which is not a row either.
    expect(() => readRows(AGENCY, { ...AGENCY_ROWS, end: /^Grand Total$/ })).toThrow(
      /has 1 figures, expected 6/,
    );
    expect(() =>
      readRows(AGENCY.split("\n").slice(0, 9).join("\n"), { ...AGENCY_ROWS, end: /^Grand Total$/ }),
    ).toThrow(/total row .* not found/);
  });
});

describe("bookTable", () => {
  it("reads the budget year's column, drops codes from names and leaves out dashes", () => {
    const table = bookTable(ctxOf(AGENCY), meta({ names: { Oped: "OPED" } }));
    expect(table.total.amount).toBe(315_968_567);
    expect(table.lines.map((l) => [l.name, l.original, l.amount])).toEqual([
      ["General Government", "01 GENERAL GOVERNMENT", 60_107_585],
      ["Education", "08 EDUCATION", 255_860_982],
    ]);
    expect(table.lines[0]?.receipt).toMatchObject({
      page: 31,
      row: "01 GENERAL GOVERNMENT",
      column: "FY27 COUNCIL ADOPTED BUDGET",
    });
  });

  it("names a second row printed with the same name by its category code, and refuses one it cannot name", () => {
    const spec = meta({
      rows: REVENUE_ROWS,
      measure: "revenue",
      dimension: "source",
      columnLabel: "FY26 COUNCIL ADOPTED BUDGET",
      headerLines: 3,
    });
    expect(() => bookTable(ctxOf(REVENUE), spec)).toThrow(/two rows are named "Rents and Leases"/);
    const table = bookTable(ctxOf(REVENUE), {
      ...spec,
      repeats: { "Rents and Leases": "Rents and Leases (category 95)" },
    });
    expect(table.lines.map((l) => l.name)).toEqual([
      "Non-Business Licenses and Permits",
      "Pymnt in Lieu of Tax",
      "Rents and Leases",
      "Rents and Leases (category 95)",
    ]);
    // A name by the printed code wins over the tidied label.
    const coded = bookTable(ctxOf(REVENUE), {
      ...spec,
      names: { "Rents and Leases": "Rents/Leases" },
      codeNames: { "18": "Payment in Lieu of Taxes", "95": "Rents/Leases (category 95)" },
    });
    expect(coded.lines.map((l) => l.name)).toEqual([
      "Non-Business Licenses and Permits",
      "Payment in Lieu of Taxes",
      "Rents/Leases",
      "Rents/Leases (category 95)",
    ]);
    // 97 SHARED REVENUES prints 0 in the adopted column: no line.
    expect(table.lines.some((l) => l.original.includes("SHARED"))).toBe(false);
  });

  it("refuses a column whose header does not print the label's words", () => {
    expect(() =>
      bookTable(ctxOf(AGENCY), meta({ columnLabel: "FY27 COUNCIL APPROVED BUDGET" })),
    ).toThrow(/header lacks "approved"/);
  });
});

describe("totalFigure, confirmHeader and pageLabelOf", () => {
  it("reads only the total row's figure in the column", () => {
    const value = totalFigure(
      ctxOf(FTE),
      meta({
        measure: "positions",
        precision: 0.01,
        rows: {
          start: /^DEPARTMENTS\s+Total/,
          end: /^TOTAL: ALL CITY EMPLOYEES$/,
          columns: 8,
          skip: /^% OF TOTAL/,
        },
        column: 6,
        columnLabel: "FY25-26 Total",
        headerLines: 1,
      }),
    );
    expect(value.amount).toBe(933.5);
    expect(value.receipt.row).toBe("TOTAL: ALL CITY EMPLOYEES");
  });

  it("matches a curly apostrophe in the header", () => {
    const page = "FY 2026 Mayor’s\nFunction Function Description Actuals Proposed Budget";
    expect(() =>
      confirmHeader(ctxOf(page), "d", 1, /^Function/, "FY 2026 Mayor's Proposed Budget", 1),
    ).not.toThrow();
  });

  it("finds the folio at the page's foot", () => {
    expect(pageLabelOf(ctxOf(AGENCY), "d", 31)).toBe("printed page 31");
    expect(
      pageLabelOf(ctxOf("text\nCITY OF BRIDGEPORT, CONNECTICUT\n13    Return to TOC\n"), "d", 13),
    ).toBe("printed page 13");
    expect(pageLabelOf(ctxOf("no folio here"), "d", 7)).toBe("PDF page 7");
  });
});
