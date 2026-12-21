// Memphis's table reader (pipeline/budgets/tn-memphis/books.ts) and its documents
// (pipeline/budgets/tn-memphis/documents.ts). Page text copied from the books and shortened (totals
// recomputed for the rows kept): the FY27 Adopted Budget Book's Revenues by Fund (a label wrapped
// over two lines and one ending in " -", dashes, the running foot), a table continued on the next
// page, the Authorized Complement Summary's section headings and subtotals, and an Exhibit D page
// of a Mayor's proposed operating budget.
import { describe, expect, it } from "vitest";
import { cell } from "../../pipeline/budgets/lib/book-table.ts";
import { readTable } from "../../pipeline/budgets/tn-memphis/books.ts";
import { BOOKS, DOCUMENTS, bookFor } from "../../pipeline/budgets/tn-memphis/documents.ts";
import { itemAt } from "../../shared/must.ts";

const HEADER =
  "Category                              FY 2025 Actual    FY 2026 Adopted     FY 2026 Estimated         FY 2027 Adopted";
const START = /^Category\s+FY 2025 Actual\s+FY 2026 Adopted\s+FY 2026 Estimated\s+FY 2027 Adopted$/;

const PAGE_1 = [
  "Budget Summary All Funds",
  HEADER,
  "General Fund                          $898,729,104         $887,797,396        $925,689,169      $905,929,526",
  "New Memphis Arena Special",
  "Revenue Fund",
  "                                        $4,475,000         $4,475,000            $4,475,000               $5,150,000",
  "M.E.M.P.H.I.S. Fund                              -                  -            $2,500,000                        -",
  "     FY27 Adopted Budget Book w/ CIP | Memphis                                                     Page 109",
].join("\n");

const PAGE_2 = [
  "Budget Summary All Funds",
  HEADER,
  "Sewer Treatment & Collection -",
  "Operating Fund",
  "                                      $163,368,247       $163,526,767          $148,951,091             $171,340,568",
  "Total Revenues                      $1,066,572,351     $1,055,799,163        $1,081,615,260           $1,082,420,094",
  "                                       Revenues by Source",
].join("\n");

const pages: Record<number, string> = { 109: PAGE_1, 110: PAGE_2 };
const text = (p: number) => {
  const t = pages[p];
  if (t === undefined) throw new Error(`no page ${p}`);
  return t;
};

describe("readTable", () => {
  it("joins wrapped labels, keeps a trailing ' -' as label text and runs on to the next page", () => {
    const r = readTable(
      text,
      [
        { page: 109, start: START },
        { page: 110, start: START },
      ],
      /^Total Revenues$/,
      4,
    );
    expect(r.rows.map((x) => x.label)).toEqual([
      "General Fund",
      "New Memphis Arena Special Revenue Fund",
      "M.E.M.P.H.I.S. Fund",
      "Sewer Treatment & Collection - Operating Fund",
    ]);
    expect(r.rows.map((x) => x.page)).toEqual([109, 109, 109, 110]);
    expect(cell(itemAt(r.rows, 2), 3)).toBeNull();
    expect(cell(r.total, 3)).toBe(1082420094);
    const sum = r.rows.reduce((a, x) => a + (cell(x, 3) ?? 0), 0);
    expect(sum).toBe(cell(r.total, 3));
  });

  it("refuses a row with the wrong number of figures", () => {
    const bad = PAGE_1.replace("$905,929,526", "");
    expect(() =>
      readTable(() => bad, [{ page: 109, start: START }], /^Total Revenues$/, 4),
    ).toThrow(/has 3 figures, expected 4/);
  });

  it("refuses a table whose total row is missing", () => {
    expect(() => readTable(text, [{ page: 109, start: START }], /^Total Revenues$/, 4)).toThrow(
      /total row/,
    );
  });

  it("passes over section headings and subtotals by label", () => {
    const complement = [
      "        Authorized Complement Summary",
      "                                                   FY25    FY26    FY27",
      "                    Category                      Adopted Adopted Adopted",
      "                    General Fund",
      "                    City Attorney                    59      59      61",
      "                    Police Services                3,098   3,098   3,098",
      "                    General Fund Total             3,157   3,157   3,159",
      "                    Other Funds",
      "                    Special Revenue Funds",
      "                    Metro Alarm Fund                6        6       7",
      "                    Special Revenue Funds Total    6        6       7",
      "                    Other Funds Total              6        6       7",
      "                    All Funds Total                3,163   3,163   3,166",
    ].join("\n");
    const r = readTable(
      () => complement,
      [{ page: 105, start: /^Category\s+Adopted\s+Adopted\s+Adopted$/ }],
      /^All Funds Total$/,
      3,
      /^(General Fund|Other Funds|Special Revenue Funds)( Total)?$/,
    );
    expect(r.rows.map((x) => x.label)).toEqual([
      "City Attorney",
      "Police Services",
      "Metro Alarm Fund",
    ]);
    expect(cell(r.total, 1)).toBe(3163);
  });

  it("reads an Exhibit D page of a proposed operating budget", () => {
    const exhibit = [
      "  Exhibit D                                  Expenditure By Division",
      "                                               FY25            FY26                       FY26             FY27",
      "                                              Actual Adopted Budget                    Forecast Proposed Budget",
      "Division - City Attorney               $21,653,949              $31,636,450          $32,873,795    $32,813,115",
      "Division - Housing & Community",
      "Development                             $5,462,851               $6,293,120           $6,435,581     $5,670,407",
      "Unallocated                             $4,740,094               $4,662,536                   $0             $0",
      "Total Expenditures                     $31,856,894             $42,592,106          $39,309,376    $38,483,522",
      "4/20/26 10:30 AM",
    ].join("\n");
    const r = readTable(
      () => exhibit,
      [{ page: 19, start: /^Actual\s+Adopted Budget\s+Forecast\s+Proposed Budget$/ }],
      /^Total Expenditures$/,
      4,
    );
    expect(r.rows[1]?.label).toBe("Division - Housing & Community Development");
    expect(cell(itemAt(r.rows, 2), 3)).toBe(0);
    expect(cell(r.total, 3)).toBe(38483522);
  });
});

describe("documents", () => {
  it("names each book's stage in its title and file", () => {
    for (const b of BOOKS) {
      expect(b.title).toContain(b.stage === "proposed" ? "Proposed" : "Adopted");
      expect(b.id).toBe(`fy${b.fiscalYear}-${b.stage}`);
      expect(b.url.startsWith("https://memphistn.gov/wp-content/uploads/")).toBe(true);
    }
    expect(new Set(DOCUMENTS.map((d) => d.id)).size).toBe(DOCUMENTS.length);
    expect(bookFor(2027, "adopted").edition).toBe("FY27 Adopted Budget Book");
    expect(() => bookFor(2022, "adopted")).toThrow();
  });
});
