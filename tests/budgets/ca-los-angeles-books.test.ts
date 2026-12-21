// The Los Angeles book reader (pipeline/budgets/ca-los-angeles/books.ts): dot leaders, "--" dashes,
// figures left and right of the label, a footnote star, a label wrapped around its figures, section
// headings and the page number at the foot of a page.
import { describe, expect, it } from "vitest";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import { pageLabelOf, readRows, rowFigure } from "../../pipeline/budgets/ca-los-angeles/books.ts";
import { itemAt } from "../../shared/must.ts";

function context(pages: Record<number, string>): PlaceContext {
  return {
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
  };
}

const EXHIBIT_A = [
  "                                                       Salaries            Expenses       Equipment       Special         Total",
  "",
  "Police                                               1,963,140,104         120,343,533     28,215,336               -   2,111,698,973",
  "Capital and Technology Improvement",
  "                                                                 -                   -               -    827,215,303      827,215,303",
  "Expenditure Program",
  "Total-Non Departmental                                           -         43,109,595                -   8,425,257,928    8,468,367,523",
  "Total                                               4,947,720,166         666,563,148     28,805,446     9,205,153,680   14,848,242,440",
  "",
  "                                                                     28",
].join("\n");

const EXHIBIT_B = [
  "                                                       Total         Total",
  "General Receipts:",
  " Property Tax ..........................................       $   2,954,152,000    19.9%",
  "         Total General Receipts..........................           $   8,590,080,270    57.8%",
  "Special Receipts:",
  "  Traffic Safety Fund...................................                 1,300,000     0.0%",
  " Total Receipts.........................................   $ 14,848,242,440    100.00%",
  "                                                              29",
].join("\n");

const FUNDING_SOURCE = [
  "      2024-25             2025-26                2025-26                    2026-27",
  "GENERAL FUND",
  "$    4,193,038,366    $   3,917,747,047    $    4,368,224,000    Budgetary Departments.......... $   4,195,178,518",
  "     1,418,988,160        1,413,851,517         1,383,220,000    2026 Tax and Revenue Anticipation Notes.....    1,521,797,629",
  "                --          28,168,954            29,147,000    Petroluem Products..............     28,168,954",
  "           400,000                    --                    --   Affordable Housing Trust Fund...             --",
  "$    8,242,137,120    $   8,178,255,972    $    8,196,219,000       Total General Fund.............. $   8,590,080,270",
  "                                                                    345",
].join("\n");

const EXHIBIT_C = [
  "I. Independent Departments",
  "    Airports                                                     $      10,637.4          4,326",
  "                                                         Total   $      29,020.0         20,325",
  "II. General City Budget",
  "    Animal Services                                              $          56.9            318",
  "    Support department costs allocated to line departments                 --         2,042 *",
  "    Other (Various Special Purpose Funds; Independent Department costs",
  "       which are reimbursed)                                             2,232.4                 --",
  "                                                         Total   $      14,848.2         33,710",
].join("\n");

describe("Los Angeles book reader", () => {
  it("reads Exhibit A: wrapped labels, subtotals and the total row", () => {
    const ctx = context({ 41: EXHIBIT_A });
    const rows = readRows(ctx, "book", {
      pages: [
        {
          page: 41,
          start: /Salaries\s+Expenses\s+Equipment\s+Special\s+Total\s*$/,
          end: /^Total$/,
        },
      ],
      trail: 5,
    });
    expect(rows.map((r) => r.label)).toEqual([
      "Police",
      "Capital and Technology Improvement Expenditure Program",
      "Total-Non Departmental",
      "Total",
    ]);
    expect(rowFigure(itemAt(rows, 1), "trail", 4)).toBe(827215303);
    expect(rowFigure(itemAt(rows, 1), "trail", 0)).toBeNull();
    expect(rowFigure(itemAt(rows, 3), "trail", 4)).toBe(14848242440);
    expect(pageLabelOf(ctx, "book", 41)).toBe("printed page 28");
  });

  it("reads Exhibit B with its section headings and dot leaders", () => {
    const rows = readRows(context({ 43: EXHIBIT_B }), "book", {
      pages: [{ page: 43, start: /^\s*Total\s+Total\s*$/, end: /^Total Receipts$/ }],
      trail: 2,
      section: /^(General Receipts|Special Receipts|Available Balances):$/,
    });
    expect(rows.map((r) => [r.label, r.section, r.trail[0]])).toEqual([
      ["Property Tax", "General Receipts:", "2,954,152,000"],
      ["Total General Receipts", "General Receipts:", "8,590,080,270"],
      ["Traffic Safety Fund", "Special Receipts:", "1,300,000"],
      ["Total Receipts", "Special Receipts:", "14,848,242,440"],
    ]);
  });

  it("reads the funding-source page: three figures left of the label, one right", () => {
    const rows = readRows(context({ 372: FUNDING_SOURCE }), "book", {
      pages: [
        {
          page: 372,
          start: /^\s*\d{4}-\d{2}\s+\d{4}-\d{2}\s+\d{4}-\d{2}\s+\d{4}-\d{2}\s*$/,
          end: /^Total General Fund$/,
        },
      ],
      lead: 3,
      trail: 1,
      section: /^GENERAL FUND$/,
    });
    expect(rows.map((r) => r.label)).toEqual([
      "Budgetary Departments",
      "2026 Tax and Revenue Anticipation Notes",
      "Petroluem Products",
      "Affordable Housing Trust Fund",
      "Total General Fund",
    ]);
    expect(rows.every((r) => r.lead.length === 3 && r.section === "GENERAL FUND")).toBe(true);
    expect(rowFigure(itemAt(rows, 1), "trail", 0)).toBe(1521797629);
    expect(rowFigure(itemAt(rows, 3), "trail", 0)).toBeNull();
  });

  it("reads Exhibit C's second part, dropping the footnote star", () => {
    const rows = readRows(context({ 46: EXHIBIT_C }), "book", {
      pages: [{ page: 46, start: /^\s*II\.\s+General City Budget\s*$/, end: /^Total$/ }],
      trail: 2,
    });
    expect(rows.map((r) => [r.label, rowFigure(r, "trail", 1)])).toEqual([
      ["Animal Services", 318],
      ["Support department costs allocated to line departments", 2042],
      [
        "Other (Various Special Purpose Funds; Independent Department costs which are reimbursed)",
        null,
      ],
      ["Total", 33710],
    ]);
  });

  it("stops on a row with the wrong number of figures", () => {
    const ctx = context({
      1: "Total  Total\nProperty Tax ...... 2,954,152,000 19.9% 7\nTotal Receipts 1 2",
    });
    expect(() =>
      readRows(ctx, "book", {
        pages: [{ page: 1, start: /^Total\s+Total$/, end: /^Total Receipts$/ }],
        trail: 2,
      }),
    ).toThrow(/prints more than 2 figures/);
  });
});
