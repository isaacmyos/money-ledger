// Portland, Maine's summary reader (pipeline/budgets/me-portland/reader.ts) and its documents
// (pipeline/budgets/me-portland/documents.ts). Page text shortened from the FY 2026 Appropriation
// Resolve's Comparative Budget Plan (totals recomputed for the rows kept), with a second page that
// repeats the header, a department printed with its divisions, a "#DIV/0!" cell, a short total row
// and a staffing page.
import { describe, expect, it } from "vitest";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import { DOCUMENTS, RECOMMENDED, RESOLVES } from "../../pipeline/budgets/me-portland/documents.ts";
import {
  accountRows,
  cell,
  figureValue,
  findRow,
  planRows,
  rowsTable,
  section,
  splitRow,
  staffingRows,
} from "../../pipeline/budgets/me-portland/reader.ts";
import { lastOf } from "../../shared/must.ts";

const HEADER = [
  "                                              CITY OF PORTLAND, MAINE",
  "                                          COMPARATIVE BUDGET PLAN FY 2026",
  "                                                     July 1, 2024 - June 30, 2025",
  "                                                     July 1, 2025 - June 30, 2026",
  "                                                                        FY25              FY26            $ chg        % chg",
  "Tax Information                                          Tax Rate             $7.13             $5.71        ($1.42)     -20%",
  "                                                        Valuation   $15,145,000,000   $20,297,000,000",
];

const PAGE1 = [
  ...HEADER,
  "City General Fund Revenues",
  "                  31 Property Taxes                                    $107,915,686      $115,926,519    $8,010,833      7.4%",
  "                     Fund Balance Use / (Restoration)                     4,200,000         8,800,000     4,600,000    109.5%",
  "                     Total General Fund Revenues                       $112,115,686      $124,726,519   $12,610,833      11.2%",
  "                                                                                                  -",
  "City General Fund Expenditures",
  "100-11               City Council                                          $495,202         $687,937      $192,735      38.9%",
  "100-15               Finance Administration                               1,506,175         1,557,717       51,542       3.4%",
  "                     Treasury                                               880,051           889,624        9,573       1.1%",
  "                     Total Finance                                        2,386,226         2,447,341       61,115       2.6%",
].join("\n");

const PAGE2 = [
  ...HEADER,
  "100-47               Debt Service                                     109,234,258       121,591,241   12,356,983      11.3%",
  "                     Total General Fund Expenditures                  112,115,686       124,726,519   12,610,833",
  "100-63               County Tax                                                  -                 -            -",
  "Total General Fund and Assessments                                    $112,115,686      $124,726,519   12,610,833     11.2%",
  "Enterprise Fund Revenues",
  "                  31 Property Taxes, Current Year                              -                 -            -",
  "                  34 Charges for Services                               40,189,434        41,044,111      854,677       2.1%",
  "                     Total Enterprise Fund Revenues                     40,189,434        41,044,111      854,677       2.1%",
  "Enterprise Fund Expenditures",
  "530                  Fish Pier                                            $417,706        $1,765,280   $1,347,574    322.6%",
  "583                  Jetport Admin                                      39,771,728        39,278,831     (492,897)     -1.2%",
  "                     Jetport Anticipated Surplus                                -                 -            -   #DIV/0!",
  "                     Total Jetport                                      39,771,728        39,278,831     (492,897)     -1.2%",
  "                     Total Enterprise Fund Expenditures                $40,189,434       $41,044,111      $854,677      2.1%",
  "Total City Expenditures                                            $152,305,120      $165,770,630   $13,465,510      8.8%",
  "School Department Expenditures",
  "                  Public Schools                                   $154,045,767        162,800,974     8,755,207      5.7%",
  "Total City and Schools Expenditures                                $306,350,887        328,571,604    22,220,717      7.3%",
  "Tax Computation",
  "Total Expenditures      275,967,733     9,082,446      285,050,179     81,876,119       366,926,298     162,800,974     447,851,153",
].join("\n");

const STAFFING = [
  "FTE Reconciliation",
  "FY 2026",
  "                                             FY21       FY22       FY23       FY24       FY25       FY26      Chg",
  "General Fund:",
  "City Council                                     -          -          -          -          -          -        -",
  "Police                                       224.0      189.0      187.0      187.0      190.0      190.0      -",
  "                      HHS - Administration       4.0        4.0        5.0        5.0        6.0        8.0     2.0",
  "                            Barron Center      237.6      245.0      244.8      202.2      204.2      215.8    11.6",
  "Health & Human Services                        241.6      249.0      249.8      207.2      210.2      223.8    13.6",
  "                   General Fund Total:         465.6      438.0      436.8      394.2      400.2      413.8    13.6",
  "Enterprise Funds:",
  "Jetport Fund                                    57.0       57.0       58.0       58.0       60.0       64.0     4.0",
  "                Enterprise Fund Total:          57.0       57.0       58.0       58.0       60.0       64.0     4.0",
  "                 Total City Employees:       522.60     495.00     494.80     452.20     460.20     477.80    17.6",
].join("\n");

function ctxOf(pages: Record<number, string>): PlaceContext {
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

const SPEC = {
  doc: "fy2026-resolve",
  pages: [1, 2],
  columns: 4,
  shortRows: /^Total General Fund Expenditures$/,
};

describe("Portland, Maine reader", () => {
  it("splits figures from labels, dashes and the #DIV/0! cell included", () => {
    expect(splitRow("Total Finance   2,386,226   2,447,341   61,115   2.6%")).toEqual({
      label: "Total Finance",
      figures: ["2,386,226", "2,447,341", "61,115", "2.6%"],
    });
    expect(splitRow("Anticipated Surplus  -  3,170,067  3,170,067  #DIV/0!").figures).toEqual([
      "-",
      "3,170,067",
      "3,170,067",
      "-",
    ]);
    expect(figureValue("(492,897)")).toBe(-492897);
    expect(figureValue("-")).toBeNull();
  });

  it("reads the summary across pages, past repeated headers, to the last total", () => {
    const rows = planRows(ctxOf({ 1: PAGE1, 2: PAGE2 }), SPEC, true);
    expect(rows.at(-1)?.label).toBe("Total City and Schools Expenditures");
    expect(rows.some((r) => /Tax Rate|Valuation|Tax Computation/.test(r.label))).toBe(false);
    const gf = section(
      rows,
      /^(City )?General Fund Expenditures$/i,
      /^Total General Fund (and|&) Assessments$/i,
    );
    const departments = accountRows(gf.slice(0, -1), 1, /^Total General Fund Expenditures$/i);
    expect(departments.map((r) => r.label)).toEqual([
      "City Council",
      "Total Finance",
      "Debt Service",
    ]);
    expect(departments.reduce((a, r) => a + cell(r, 1), 0)).toBe(cell(lastOf(gf), 1));
    expect(cell(findRow(rows, /^Total City Expenditures$/i), 1)).toBe(165770630);
  });

  it("stops on a row with the wrong number of figures, unless the edition declares it", () => {
    expect(() =>
      planRows(ctxOf({ 1: PAGE1, 2: PAGE2 }), { ...SPEC, shortRows: undefined }, true),
    ).toThrow(/Total General Fund Expenditures.*has 3 figures, expected 4/);
  });

  it("requires a department's divisions to add up to its own row", () => {
    const bad = PAGE1.replace("880,051           889,624", "880,051           889,625");
    const rows = planRows(ctxOf({ 1: bad, 2: PAGE2 }), SPEC, true);
    const gf = section(
      rows,
      /^(City )?General Fund Expenditures$/i,
      /^Total General Fund (and|&) Assessments$/i,
    );
    expect(() => accountRows(gf.slice(0, -1), 1, /^Total General Fund Expenditures$/i)).toThrow(
      /divisions above "Total Finance"/,
    );
  });

  it("names a department by its own row, without the word Total", () => {
    const rows = planRows(ctxOf({ 1: PAGE1, 2: PAGE2 }), SPEC, true);
    const gf = section(
      rows,
      /^(City )?General Fund Expenditures$/i,
      /^Total General Fund (and|&) Assessments$/i,
    );
    const table = rowsTable(
      {
        id: "t",
        title: "Comparative Budget Plan FY 2026: City General Fund Expenditures",
        measure: "spending",
        scope: "general_fund",
        dimension: "department",
        basisKey: "k",
        precision: 1,
        doc: "fy2026-resolve",
        pageLabel: (p) => `PDF page ${p}`,
        column: 1,
        columnLabel: "Fiscal Year 2026 Appropriation Resolve: FY26",
      },
      accountRows(gf.slice(0, -1), 1, /^Total General Fund Expenditures$/i),
      lastOf(gf),
    );
    expect(table.lines.map((l) => [l.name, l.original, l.receipt.page])).toEqual([
      ["City Council", "City Council", 1],
      ["Finance", "Total Finance", 1],
      ["Debt Service", "Debt Service", 2],
    ]);
    expect(table.total.amount).toBe(124726519);
  });

  it("reads the staffing page to Total City Employees", () => {
    const rows = staffingRows(ctxOf({ 6: STAFFING }), "fy2026-resolve", 6, 7);
    expect(rows.map((r) => r.label)).toContain("General Fund Total:");
    expect(rows.at(-1)?.label).toBe("Total City Employees:");
    expect(cell(lastOf(rows), 5)).toBe(477.8);
  });
});

describe("Portland, Maine documents", () => {
  it("decides each document's stage from its edition", () => {
    for (const b of RESOLVES) {
      expect(b.stage).toBe("adopted");
      expect(b.title).toMatch(/Appropriation Resolve/);
    }
    for (const b of RECOMMENDED) {
      expect(b.stage).toBe("proposed");
      expect(b.title).toMatch(/City Manager's Recommended Budget/);
    }
  });

  it("lists each file once, from the City's document host", () => {
    expect(new Set(DOCUMENTS.map((d) => d.id)).size).toBe(DOCUMENTS.length);
    for (const d of DOCUMENTS)
      expect(d.url).toMatch(
        /^https:\/\/(content\.civicplus\.com\/api\/assets\/me-portland\/|www\.portlandmaine\.gov\/)/,
      );
  });
});
