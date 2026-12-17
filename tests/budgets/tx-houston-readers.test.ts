// Houston's readers: the budget book reader (pipeline/budgets/tx-houston/books.ts), with its group
// headings, subtotals printed under a group's own name, footnote markers between label and figures
// and folios; and the data.houstontx.gov Budget dataset reader (pipeline/budgets/tx-houston/ckan.ts),
// with its query SQL, ROLLUP totals and the edition-based stage.
import { describe, expect, it } from "vitest";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import {
  bookStage,
  bookTable,
  pageLabelOf,
  readBook,
  splitLine,
  tableRows,
} from "../../pipeline/budgets/tx-houston/books.ts";
import {
  adoptedDefinition,
  ckanRows,
  ckanSql,
  ckanSqlUrl,
  ckanTable,
  editionStage,
  resourceName,
  sumValue,
} from "../../pipeline/budgets/tx-houston/ckan.ts";

function context(pages: Record<number, string>, json: Record<string, unknown> = {}): PlaceContext {
  return {
    doc: () => {
      throw new Error("not used");
    },
    pageText: (_doc, page) => {
      const text = pages[page];
      if (text === undefined) throw new Error(`no page ${page}`);
      return text;
    },
    json: (doc) => json[doc],
    htmlText: () => "",
  };
}

const HEADER = [
  "                                       FY2025      FY2026       FY2026       FY2026      FY2027",
  "                                       Actual      Adopted  Current Budget  Estimate      Budget",
];

const GFS_1 = [
  "                                   GENERAL FUND SUMMARY",
  ...HEADER,
  "Beginning Fund Balance - Unassigned  $ 566,725,633  380,797,520  480,864,435  480,864,435  299,911,342",
  "  Revenue and Other Sources",
  "      General Property Taxes     1,420,880,716  1,504,361,909  1,504,361,909  1,451,748,624  1,502,576,649",
  "      Sales Taxes                  919,289,096    902,315,939    902,315,939    920,597,620    942,203,000",
  "  Total Revenue and Other Sources  2,340,169,812  2,406,677,848  2,406,677,848  2,372,346,244  2,444,779,649",
  "Expenditures and Other Uses",
  "   Public Safety",
  "        Fire Department            680,373,832    659,035,100    732,262,375    732,262,375    718,970,217",
  "        Police Department        1,064,519,068  1,110,813,360  1,131,190,938  1,131,190,938  1,218,334,289",
  "   Public Safety                 1,744,892,900  1,769,848,460  1,863,453,313  1,863,453,313  1,937,304,506",
  "",
  "                                         II - 2",
].join("\n");

const GFS_2 = [
  ...HEADER,
  "Elected Officials",
  "     City Council      (1)          15,049,092     19,246,137     22,566,698     22,566,698     16,965,724",
  "     Mayor's Office                  8,693,457      8,128,958      8,065,406      8,065,406      8,402,614",
  "Elected Officials                   23,742,549     27,375,095     30,632,104     30,632,104     25,368,338",
  "Total Expenditures Other than Debt / PAYGO  1,768,635,449  1,797,223,555  1,894,085,417  1,894,085,417  1,962,672,844",
  "Debt Service and PAYGO Capital",
  "      Trans to PIB Bonds Debt Service  380,860,426  324,165,004  324,168,146  324,168,146  322,705,042",
  " Debt Service and PAYGO Capital Projects  380,860,426  324,165,004  324,168,146  324,168,146  322,705,042",
  "Total Expenditures and Other Uses  2,149,495,875  2,121,388,559  2,218,253,563  2,218,253,563  2,285,377,886",
  "(1) Cty Council budget includes funding for Council District Service Project Programs 2027",
  "                                         II - 3",
].join("\n");

const GFS_ITEMS = (ctx: PlaceContext) =>
  readBook(
    ctx,
    "gfs",
    [
      { page: 1, start: /^\s*Actual\s+Adopted/ },
      { page: 2, start: /^\s*Actual\s+Adopted/, stop: /^Total Expenditures and Other Uses$/ },
    ],
    5,
  );

describe("Houston book reader", () => {
  it("splits a row's label from its figures, dropping a footnote marker between them", () => {
    expect(
      splitLine("City Council (1) 15,049,092 19,246,137 22,566,698 22,566,698 16,965,724", 5),
    ).toEqual({
      label: "City Council",
      figures: ["15,049,092", "19,246,137", "22,566,698", "22,566,698", "16,965,724"],
    });
    expect(
      splitLine("Changes to Unassigned Fund Balance (887,114) (97,399) 0 0 (805,914)", 5)
        ?.figures[0],
    ).toBe("(887,114)");
    expect(splitLine("Public Safety", 5)).toBeNull();
  });

  it("reads rows and headings over two pages, passing over folios and the notes after the stop row", () => {
    const items = GFS_ITEMS(context({ 1: GFS_1, 2: GFS_2 }));
    expect(
      items.filter((x) => x.kind === "heading").map((x) => x.kind === "heading" && x.text),
    ).toEqual([
      "Revenue and Other Sources",
      "Expenditures and Other Uses",
      "Public Safety",
      "Elected Officials",
      "Debt Service and PAYGO Capital",
    ]);
    expect(items.at(-1)).toMatchObject({ label: "Total Expenditures and Other Uses", page: 2 });
  });

  it("leaves out subtotals printed under a group's own name and those the place names", () => {
    const ctx = context({ 1: GFS_1, 2: GFS_2 });
    const rows = tableRows(
      GFS_ITEMS(ctx),
      {
        after: /^Expenditures and Other Uses$/,
        end: /^Total Expenditures and Other Uses$/,
        subtotal:
          /^(Total Expenditures Other than Debt ?\/ ?PAYGO|Debt Service and PAYGO Capital Projects)$/,
      },
      "gfs",
    );
    expect(rows.lines.map((r) => r.label)).toEqual([
      "Fire Department",
      "Police Department",
      "City Council",
      "Mayor's Office",
      "Trans to PIB Bonds Debt Service",
    ]);
    const table = bookTable(
      ctx,
      {
        id: "spending-general-fund-by-department",
        measure: "spending",
        scope: "general_fund",
        dimension: "department",
        basisKey: "gf",
        precision: 1,
        doc: "gfs",
        title: "General Fund Summary",
        column: "FY2027 Budget",
        index: 4,
      },
      rows,
    );
    expect(table.lines.reduce((s, l) => s + l.amount, 0)).toBe(table.total.amount);
    expect(table.total.receipt).toMatchObject({ page: 2, pageLabel: "printed page II - 3" });
    expect(table.lines[2]).toMatchObject({ key: "city-council", amount: 16965724 });
  });

  it("refuses a row with the wrong number of figures and a missing total row", () => {
    const bad = GFS_1.replace("942,203,000", "");
    expect(() => GFS_ITEMS(context({ 1: bad, 2: GFS_2 }))).toThrow(/has 4 figures, expected 5/);
    const items = GFS_ITEMS(context({ 1: GFS_1, 2: GFS_2 }));
    expect(() =>
      tableRows(items, { after: /^Public Safety$/, end: /^Grand Total$/ }, "gfs"),
    ).toThrow(/total row/);
  });

  it("scales a table printed in millions and reads one-decimal FTEs", () => {
    const page = [
      "      Category                 Actual      Current Budget    Estimate          Budget   FY2026 Budget       Total",
      " Personnel Services                   2,530           2,633            2,588         2,757         4.75%         36.73%",
      " Supplies                               134             155              157           165         6.45%          2.20%",
      " Total Expenditure                    2,664           2,788            2,745         2,922          5.41%      100.00%",
      "Total may reflect slight variances due to rounding 2027.",
      "                                   14",
    ].join("\n");
    const ctx = context({ 1: page });
    const items = readBook(
      ctx,
      "ces",
      [{ page: 1, start: /^\s*Category\s+Actual/, stop: /^Total Expenditure$/ }],
      6,
    );
    const table = bookTable(
      ctx,
      {
        id: "t",
        measure: "spending",
        scope: "all_funds",
        dimension: "category",
        basisKey: "b",
        precision: 1_000_000,
        scale: 1_000_000,
        doc: "ces",
        title: "Citywide Expenditure by Category",
        column: "FY2027 Budget",
        index: 3,
      },
      tableRows(items, { end: /^Total Expenditure$/ }, "ces"),
    );
    expect(table.total.amount).toBe(2_922_000_000);
    expect(table.lines.map((l) => l.amount)).toEqual([2_757_000_000, 165_000_000]);
    expect(pageLabelOf(ctx, "ces", 1)).toBe("printed page 14");
  });

  it("reads the stage from the book's edition", () => {
    expect(bookStage("FY2027 Proposed Budget")).toEqual({ stage: "proposed", fiscalYear: 2027 });
    expect(bookStage("FY2026 Adopted Budget: General Fund Summary")).toEqual({
      stage: "adopted",
      fiscalYear: 2026,
    });
    expect(() => bookStage("FY2027 Budget in Brief")).toThrow(/not a Proposed Budget/);
  });
});

const RESOURCE = "4d2ef99b-b1fa-4779-8b08-2aa4b4f89189";

const ok = (result: unknown) => ({ success: true, result });

describe("Houston Budget dataset reader", () => {
  it("builds a grouped ROLLUP query over the ordinance's funds or the General Fund", () => {
    const q = {
      resource: RESOURCE,
      fiscalYear: 2024,
      group: "Department Name",
      kind: "Expenditures" as const,
      funds: "budget" as const,
    };
    expect(ckanSql(q)).toBe(
      `SELECT "Department Name" AS label, sum("Adopted") AS amount FROM "${RESOURCE}" WHERE "Fiscal Year" = 2024 AND "Revenue or Expenditure" = 'Expenditures' AND "Fund Type" IN ('General Funds', 'Enterprise Funds', 'Special Revenue Funds') GROUP BY ROLLUP ("Department Name") ORDER BY 1 NULLS LAST`,
    );
    expect(ckanSql({ ...q, funds: "general", kind: "Revenues", group: "GL Category" })).toContain(
      `"Revenue or Expenditure" = 'Revenues' AND "Fund ID" = '1000' GROUP BY ROLLUP ("GL Category")`,
    );
    expect(ckanSqlUrl(q)).toMatch(
      /^https:\/\/data\.houstontx\.gov\/api\/3\/action\/datastore_search_sql\?sql=SELECT%20%22Department%20Name%22/,
    );
    expect(() => ckanSql({ ...q, resource: "x; DROP" })).toThrow(/not a CKAN resource/);
    expect(() => ckanSql({ ...q, group: 'a" OR 1=1' })).toThrow(/not a column name/);
  });

  it("reads groups and the one ROLLUP total, in whole dollars", () => {
    const ctx = context(
      {},
      {
        good: ok({
          records: [
            { label: "Finance", amount: "23435450" },
            { label: "Library", amount: "0" },
            { label: "Legal Department", amount: 19855493 },
            { label: null, amount: "43290943" },
          ],
        }),
        twoTotals: ok({
          records: [
            { label: null, amount: "1" },
            { label: null, amount: "1" },
          ],
        }),
        cents: ok({
          records: [
            { label: "X", amount: "12.50" },
            { label: null, amount: "12.50" },
          ],
        }),
        failed: { success: false, error: { message: "Access denied" } },
      },
    );
    expect(ckanRows(ctx, "good").total).toBe(43290943);
    const table = ckanTable(ctx, {
      id: "spending-general-fund-by-department",
      measure: "spending",
      scope: "general_fund",
      dimension: "department",
      basisKey: "gf",
      precision: 1,
      doc: "good",
      page: null,
      pageLabel: "data.houstontx.gov datastore query",
      title: "Budget 2024, Adopted",
      column: "Adopted",
      totalLabel: "ROLLUP total",
    });
    expect(table.lines.map((l) => l.key)).toEqual(["finance", "legal-department"]);
    expect(table.total).toMatchObject({ amount: 43290943, receipt: { row: "ROLLUP total" } });
    expect(() => ckanRows(ctx, "twoTotals")).toThrow(/one total row/);
    expect(() => ckanRows(ctx, "cents")).toThrow(/whole dollars/);
    expect(() => ckanRows(ctx, "failed")).toThrow(/not a successful CKAN/);
    expect(sumValue("100.00", "x")).toBe(100);
  });

  it("takes the stage from the edition: the Adopted field of a Budget year, as the publisher defines it", () => {
    const ctx = context(
      {},
      {
        pkg: ok({ resources: [{ id: RESOURCE, name: "Budget 2024" }] }),
        fields: ok({
          fields: [
            {
              id: "Adopted",
              info: {
                notes:
                  "City Council passes (or adopts) the Annual Operating Budget during the June preceding each fiscal year.",
              },
            },
          ],
        }),
        otherFields: ok({ fields: [{ id: "Adopted", info: { notes: "Budget as amended" } }] }),
      },
    );
    expect(resourceName(ctx, "pkg", RESOURCE)).toBe("Budget 2024");
    expect(editionStage("Budget 2024", "Adopted")).toEqual({ stage: "adopted", fiscalYear: 2024 });
    expect(() => editionStage("Budget 2024", "Current")).toThrow(/not the Adopted column/);
    expect(() => editionStage("Payroll 2024", "Adopted")).toThrow(/not a year of the Budget/);
    expect(adoptedDefinition(ctx, "fields")).toMatch(/^City Council passes/);
    expect(() => adoptedDefinition(ctx, "otherFields")).toThrow(/not defined as the budget/);
  });
});
