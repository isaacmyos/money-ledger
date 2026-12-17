// New Orleans's readers (pipeline/budgets/la-new-orleans/books.ts) and book list. The page text below
// copies lines of the City's 2024 Adopted and 2021 Proposed books as pdftotext -layout prints
// them, shortened.
import { describe, expect, it } from "vitest";
import type { TableMeta } from "../../pipeline/budgets/lib/build.ts";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import {
  folioOf,
  readRows,
  readTable,
  type ReadSpec,
} from "../../pipeline/budgets/la-new-orleans/books.ts";
import { BOOKS, DOCUMENTS } from "../../pipeline/budgets/la-new-orleans/documents.ts";

const ctxOf = (pages: Record<number, string>): PlaceContext => ({
  doc: () => {
    throw new Error("not used");
  },
  pageText: (_doc, page) => {
    const text = pages[page];
    if (text === undefined) throw new Error(`no page ${page}`);
    return text;
  },
  json: () => null,
  htmlText: () => "",
});

const meta: Omit<TableMeta, "page" | "pageLabel"> = {
  id: "t",
  measure: "spending",
  scope: "all_funds",
  dimension: "department",
  basisKey: "b",
  precision: 1,
  doc: "d",
  title: "Total Expenditures by Department",
};

const DEPARTMENTS: ReadSpec = {
  header: /Actual Adopted Proposed Adopted\b.*\b\S+ \S+ 2024 2024\b/,
  start: /^\s*\d{4}\s+\d{4}\s+\d{4}\s+\d{4}\s*$/,
  end: /^Total Expenditures$/,
  columns: 4,
};

const PAGE_1 = `Total Expenditures by Department
                                    Actual            Adopted       Proposed       Adopted
Department
                                     2022               2023           2024          2024
Council                           13,877,761         35,500,486     35,341,013    39,969,531
Department of Code
                                       -                     -           -        15,406,838
Enforcement
Historic District Landmarks
                                   944,451                847,833    1,274,104     1,474,104
Commission

                                               Page 115`;

const PAGE_2 = `                                Actual            Adopted        Proposed         Adopted
Department
                                 2022               2023           2024             2024
Civil Court                        -               14,400         14,400           14,400
New Orleans Aviation Board    (251,629)                 -           -             -

Total Expenditures             860,000            35,515,000    36,629,517      56,864,873




                                           Page 116`;

describe("readRows", () => {
  it("joins a label centred on its row and continues onto the next page", () => {
    const rows = readRows(ctxOf({ 1: PAGE_1, 2: PAGE_2 }), "d", [1, 2], DEPARTMENTS);
    expect(rows.map((r) => r.label)).toEqual([
      "Council",
      "Department of Code Enforcement",
      "Historic District Landmarks Commission",
      "Civil Court",
      "New Orleans Aviation Board",
      "Total Expenditures",
    ]);
    expect(rows[1]?.figures).toEqual(["-", "-", "-", "15,406,838"]);
    expect(rows.map((r) => r.page)).toEqual([1, 1, 1, 2, 2, 2]);
  });

  it("joins a label set at the top of its row", () => {
    const text = `Total Agency Expenditures by Fund
Agency                                     Fund 2020        Adopted               2021
                                            Adopted          Total              Proposed
Chief Administrative
Office                     49,606,464        13,243,873      62,850,337
Total Expenditures           49,606,464       13,243,873      62,850,337`;
    const rows = readRows(ctxOf({ 1: text }), "d", [1], {
      header: /Agency/,
      start: /^\s*Adopted\s+Total\s+Proposed\s*$/,
      end: /^Total Expenditures$/,
      columns: 3,
    });
    expect(rows[0]?.label).toBe("Chief Administrative Office");
  });

  it("refuses a row with the wrong number of figures", () => {
    const text = PAGE_1.replace("13,877,761         ", "");
    expect(() => readRows(ctxOf({ 1: text, 2: PAGE_2 }), "d", [1, 2], DEPARTMENTS)).toThrow(
      /has 3 figures, expected 4/,
    );
  });

  it("refuses a page whose header names other years", () => {
    const text = PAGE_1.replace("2024          2024", "2023          2023");
    expect(() => readRows(ctxOf({ 1: text, 2: PAGE_2 }), "d", [1, 2], DEPARTMENTS)).toThrow(
      /header does not match|not found/,
    );
  });

  it("refuses a table whose total row is missing", () => {
    const text = PAGE_2.replace("Total Expenditures", "Total Spending");
    expect(() => readRows(ctxOf({ 1: PAGE_1, 2: text }), "d", [1, 2], DEPARTMENTS)).toThrow(
      /total row/,
    );
  });
});

describe("readTable", () => {
  it("reads the budget column, leaves out dashes and cites each line's page", () => {
    const table = readTable(ctxOf({ 1: PAGE_1, 2: PAGE_2 }), meta, {
      ...DEPARTMENTS,
      pages: [1, 2],
      column: 3,
      columnLabel: "Adopted 2024",
    });
    expect(table.lines.map((l) => [l.original, l.amount, l.receipt.page])).toEqual([
      ["Council", 39969531, 1],
      ["Department of Code Enforcement", 15406838, 1],
      ["Historic District Landmarks Commission", 1474104, 1],
      ["Civil Court", 14400, 2],
    ]);
    expect(table.total.amount).toBe(56864873);
    expect(table.total.receipt).toMatchObject({
      page: 2,
      pageLabel: "printed page 116",
      row: "Total Expenditures",
      column: "Adopted 2024",
    });
  });

  it("keeps only the selected subtotal rows of a revenue statement", () => {
    const text = `Statement of Revenues
                                     Actual            Adopted      Proposed       Adopted
Source
                                      2022              2023          2024          2024
Property Taxes
Interest and Penalties              6,332,495          3,185,056     3,200,982     3,200,982
Total Taxes                        479,961,186        493,563,004   520,185,023   520,185,023
Other Financing Sources
Fund Balance                            -             165,251,141    4,492,135    42,883,368
Total Other Financing                97,971           165,311,141    4,552,135    42,943,368
Total General Fund                 753,357,829        887,673,921   776,031,978   563,128,391`;
    const table = readTable(ctxOf({ 1: text }), meta, {
      ...DEPARTMENTS,
      end: /^Total General Fund$/,
      pages: [1],
      column: 3,
      columnLabel: "Adopted 2024",
      lines: /^Total (?!General Fund$)/,
    });
    expect(table.lines.map((l) => l.original)).toEqual(["Total Taxes", "Total Other Financing"]);
    expect(table.total.amount).toBe(563128391);
  });
});

describe("folioOf", () => {
  it("reads the page's printed number", () => {
    expect(folioOf(PAGE_1)).toBe("115");
    expect(folioOf("no folio")).toBeNull();
  });
});

describe("documents", () => {
  it("names the stage in every book's title and keeps ids unique", () => {
    for (const b of BOOKS)
      expect(b.title).toMatch(b.stage === "adopted" ? /\bAdopted\b/ : /\bProposed\b/);
    const ids = DOCUMENTS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const d of DOCUMENTS)
      expect(d.url).toMatch(/^https:\/\/nola\.gov\/nola\/media\/Mayor-s-Office\/Budget\//);
  });
});
