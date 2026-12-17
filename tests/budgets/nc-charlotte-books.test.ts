// Charlotte's book reader (pipeline/budgets/nc-charlotte/books.ts): labels wrapped above and below
// their figures, footnote markers on labels and figures, percent columns, the By Fund table's
// varying figure count, headings and checked subtotals, short rows, misprinted subtotals, and
// refusals.
import { describe, expect, it } from "vitest";
import {
  bookTable,
  cleanLabel,
  folio,
  readRows,
  splitRow,
  valueOf,
  type BookTableMeta,
  type RowTableSpec,
} from "../../pipeline/budgets/nc-charlotte/books.ts";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";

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

const page = (body: string, folioText = "12") => `${body}\n\n                     ${folioText}\n`;

const BY_FUND: RowTableSpec = {
  start: /^\s*Fund \/ Activity\s+Operating\s+Change\s+Capital\s+Change\s+Total\s+Change\s*$/,
  end: /^Total Budget$/,
  kind: "money",
  figures: "last",
  footnotes: true,
};

const GF: RowTableSpec = {
  start: /^\s*Department\s+Actual\s+Actual\s+(Budget|Adopted)\s+(Proposed|Adopted)\S*\s+Change\s*$/,
  end: /^Total General Fund Expenditures$/,
  kind: "money",
  figures: 4,
  column: 3,
  footnotes: true,
};

const REVENUE: RowTableSpec = {
  start: /^\s*Actual\s+Actual\s+(Adopted|Budget)\s+(Proposed|Adopted)\s+FY \d{4}\s*$/,
  end: /^Total General Fund Revenues$/,
  kind: "money",
  figures: 4,
  column: 3,
  footnotes: "glued",
  headings: true,
  subtotal: /^Total$/,
  skip: /^Total (Transfers and|Other Revenues$)/,
  short: true,
};

const POSITIONS: RowTableSpec = {
  start: /FTEs?\s+Change\s*$/,
  end: /^Total All Funds$/,
  kind: "fte",
  figures: 5,
  column: 3,
  footnotes: true,
  figureFootnotes: true,
  subtotal: /^Total (General Fund|Enterprise Funds)$/,
};

describe("splitRow", () => {
  it("drops percent figures, spaced or not", () => {
    expect(
      splitRow(
        "City Attorney   $5,105,477  $5,954,095  $6,754,633  $7,010,116   3.8 %",
        "money",
        4,
      ),
    ).toEqual({
      label: "City Attorney",
      figures: ["$5,105,477", "$5,954,095", "$6,754,633", "$7,010,116"],
      indent: 0,
    });
    expect(
      splitRow(
        "Aviation  $401,489,175  -8.8%  $533,040,110  11.9%  $934,529,285  1.9%",
        "money",
        "last",
      ).figures,
    ).toEqual(["$401,489,175", "$533,040,110", "$934,529,285"]);
  });

  it("keeps a hyphen that ends a label, and reads a row of dashes only when complete", () => {
    expect(splitRow("   Services Provided -", "money", 4)).toEqual({
      label: "Services Provided -",
      figures: [],
      indent: 3,
    });
    expect(
      splitRow(
        " Law Enforcement Services -  $18,225,087  $19,604,652  $19,875,395  $20,783,791  4.6 %",
        "money",
        4,
      ).label,
    ).toBe("Law Enforcement Services -");
    expect(splitRow(" Business Privilege Licenses  -  -  -  -  0.0 %", "money", 4).figures).toEqual(
      ["-", "-", "-", "-"],
    );
  });

  it("drops footnote markers set after money figures and splits figures printed together", () => {
    expect(
      splitRow(
        "  Development Plan Review Fees  $3,248,886  $2,893,285  $218,490 2  $343,650  57.3 %",
        "money",
        4,
      ).figures,
    ).toEqual(["$3,248,886", "$2,893,285", "$218,490", "$343,650"]);
    expect(
      splitRow("  Occupancy Taxes - CRVA3  $4,746,023  $3,233,481  $4,152,692  -3", "money", 4)
        .figures,
    ).toEqual(["$4,746,023", "$3,233,481", "$4,152,692", "-"]);
    expect(
      splitRow(
        "  Property Tax - Current Year Base  $368,376,608$380,566,561 $391,354,486 $404,745,521  3.4 %",
        "money",
        4,
      ).figures,
    ).toEqual(["$368,376,608", "$380,566,561", "$391,354,486", "$404,745,521"]);
  });

  it("reads FTE figures with superscript and plain-digit footnote markers", () => {
    expect(
      splitRow("Contracting and Procurement3 7 8   –   –   70.00³   63.00⁷ ⁸   -7.00", "fte", 5)
        .figures,
    ).toEqual(["–", "–", "70.00", "63.00", "-7.00"]);
    expect(
      splitRow("Charlotte Business Inclusion1   -   -   -   12.001   12.00", "fte", 5, true)
        .figures,
    ).toEqual(["-", "-", "-", "12.00", "12.00"]);
    expect(
      splitRow("Charlotte Business Inclusion1   -   -   -   12.001   12.00", "fte", 5).figures,
    ).toHaveLength(1);
  });
});

describe("cleanLabel and valueOf", () => {
  it("strips footnote markers after a name", () => {
    expect(cleanLabel("General Services1 3 4 6 9", true)).toBe("General Services");
    expect(cleanLabel("Housing and Neighborhood Services5,10", true)).toBe(
      "Housing and Neighborhood Services",
    );
    expect(cleanLabel("General Services¹,3", true)).toBe("General Services");
    expect(cleanLabel("Finance²", false)).toBe("Finance");
    expect(cleanLabel("Occupancy Taxes - CRVA3", "glued")).toBe("Occupancy Taxes - CRVA");
    expect(cleanLabel("Customer Services - CharMeck 311", "glued")).toBe(
      "Customer Services - CharMeck 311",
    );
  });

  it("reads money and FTE figures and refuses malformed ones", () => {
    expect(valueOf("-$65,717", "money")).toBe(-65717);
    expect(valueOf("($73,001,752)", "money")).toBe(-73001752);
    expect(valueOf("(74,044,669)", "money")).toBe(-74044669);
    expect(valueOf("$–", "money")).toBeNull();
    expect(valueOf("1,286.00", "fte")).toBe(1286);
    expect(() => valueOf("$307,202,1311", "money")).toThrow(/not a money figure/);
  });

  it("finds the printed page number at the foot", () => {
    const ctx = context({ 1: page("Text", "iii"), 2: "Text\nno number here\n" });
    expect(folio(ctx, "book", 1)).toBe("printed page iii");
    expect(() => folio(ctx, "book", 2)).toThrow(/no page number/);
  });
});

describe("readRows", () => {
  it("joins labels wrapped above or below their figures (By Fund and Activity)", () => {
    const ctx = context({
      1: page(`                    FY 2025     Percent    FY 2025    Percent    FY 2025   Percent
     Fund / Activity      Operating    Change     Capital    Change      Total    Change
 General Fund            $827,866,604   7.7 %                         $827,866,604   7.7 %
 General Capital
   Investment Plan                              $517,076,036  302.3 %  $517,076,036 302.3 %
Charlotte Area Transit   $274,569,997    3.6%   $224,890,383 284.1%    $499,460,380   54.3%
  System
 Pay-As-You-Go¹            $26,011,312  1,042.0 %                       $26,011,312 1,042.0 %
Total Budget           $1,128,447,913   7.5% $741,966,419   56.3% $1,870,414,332   25.1%
Expenditures from one city fund to another (i.e., transfers) must be appropriated in both funds.`),
    });
    const rows = readRows(ctx, "book", [1], BY_FUND);
    expect(rows.map((r) => [r.clean, r.value, r.role])).toEqual([
      ["General Fund", 827866604, "item"],
      ["General Capital Investment Plan", 517076036, "item"],
      ["Charlotte Area Transit System", 499460380, "item"],
      ["Pay-As-You-Go", 26011312, "item"],
      ["Total Budget", 1870414332, "total"],
    ]);
    expect(rows[0]?.pageLabel).toBe("printed page 12");
  });

  it("reads a total whose label wraps above its figures, and ignores notes below it", () => {
    const ctx = context({
      1: page(`Department        Actual    Actual    Budget    Adopted    Change
 Housing and Neighborhood   $30,036,707  $22,045,705  $26,988,576  $25,515,548  -5.5 %
   Services5,10
 Police9,10       $301,674,433  $339,128,625  $364,491,534  $366,194,870  0.5 %
Total General Fund
 Expenditures     $331,711,140  $361,174,330  $391,480,110  $391,710,418  5.2%
1
    FY 2024 included the realignment of the Charlotte Business Inclusion Division`),
    });
    const rows = readRows(ctx, "book", [1], GF);
    expect(rows.map((r) => [r.label, r.clean, r.value])).toEqual([
      ["Housing and Neighborhood Services5,10", "Housing and Neighborhood Services", 25515548],
      ["Police9,10", "Police", 366194870],
      ["Total General Fund Expenditures", "Total General Fund Expenditures", 391710418],
    ]);
  });

  it("refuses a row with the wrong number of figures", () => {
    const ctx = context({
      1: page(`Department   Actual   Actual   Budget   Adopted   Change
 Fire    $174,484,875   $207,798,347   $236,148,943   13.6 %
Total General Fund Expenditures   $1  $2  $3  $4  1%`),
    });
    expect(() => readRows(ctx, "book", [1], GF)).toThrow(/"Fire" has 3 figures, expected 4/);
  });

  it("reads grouped revenue over pages, checks each group, skips wider subtotals", () => {
    const head = `                    FY 2024    FY 2025    FY 2026    FY 2027    FY 2026
                     Actual     Actual    Adopted    Proposed   FY 2027`;
    const ctx = context({
      1: page(
        `${head}
PROPERTY TAX
 Property Tax          $455,462,133 $479,687,954 $494,861,043 $584,135,664   18.0 %
Total                  $455,462,133 $479,687,954 $494,861,043 $584,135,664   18.0%
Interlocal Grants and
Agreements
  Customer Services - CharMeck  $1,577,337  $1,698,271  $1,562,097  $1,034,745  -33.8 %
    311
  Rebates                        -      -$2,400,000  -$2,400,000    -0.0 %
  Fleet Maintenance           $3,096,307  $1,412,454        $–        $–   –%
Total                         $4,673,644  $3,110,725 $1,562,097 -$1,365,255  -10.8%`,
        "7",
      ),
      2: page(
        `${head}
Transferred Revenues
  Heavy Equipment Tax       $1,702,743  $1,519,771  $1,210,070  $1,219,821   0.8 %
Total                       $1,702,743  $1,519,771  $1,210,070  $1,219,821   0.8%
Total Transfers and
Intragovernmental Revenues  $1,702,743  $1,519,771  $1,210,070  $1,219,821   0.8%
Total General Fund Revenues   $1  $2  $3  $583,990,230   10.5%`,
        "8",
      ),
    });
    const rows = readRows(ctx, "book", [1, 2], REVENUE);
    expect(
      rows.filter((r) => r.role === "item").map((r) => [r.clean, r.value, r.pageLabel]),
    ).toEqual([
      ["Property Tax", 584135664, "printed page 7"],
      ["Customer Services - CharMeck 311", 1034745, "printed page 7"],
      ["Rebates", -2400000, "printed page 7"],
      ["Fleet Maintenance", null, "printed page 7"],
      ["Heavy Equipment Tax", 1219821, "printed page 8"],
    ]);
    expect(rows.filter((r) => r.role === "skip").map((r) => r.label)).toEqual([
      "Total Transfers and Intragovernmental Revenues",
    ]);
  });

  it("refuses a group whose items do not add up to its subtotal", () => {
    const ctx = context({
      1: page(`  Actual   Actual   Adopted   Adopted   FY 2026
PROPERTY TAX
 Property Tax     $1  $2  $3  $100   1%
 Penalties        $1  $2  $3  $50    1%
Total             $1  $2  $3  $160   1%
Total General Fund Revenues   $1  $2  $3  $160   1%`),
    });
    expect(() => readRows(ctx, "book", [1], REVENUE)).toThrow(
      /subtotal "Total" is 160, its 2 rows add up to 150/,
    );
  });

  it("checks FTE subtotals and reads footnoted figures", () => {
    const ctx = context({
      1: page(`                 FY 2024   FY 2025   FY 2026   FY 2027   FY 2027
Departments
                 Budget FTEs Budget FTEs Budget FTEs Budget FTEs FTE Change
Charlotte Business Inclusion1   12.00   13.00   –³    –     –
City Attorney's Office8      45.00   48.00   52.00   48.00⁸   -4.00
Total General Fund           57.00   61.00   52.00   48.00   -4.00
Aviation                    829.00  907.00  954.00  975.00   21.00
Total Enterprise Funds      829.00  907.00  954.00  975.00   21.00
Total All Funds             886.00  968.00 1,006.00 1,023.00  17.00`),
    });
    const rows = readRows(ctx, "book", [1], POSITIONS);
    expect(rows.map((r) => [r.clean, r.value, r.role])).toEqual([
      ["Charlotte Business Inclusion", null, "item"],
      ["City Attorney's Office", 48, "item"],
      ["Total General Fund", 48, "subtotal"],
      ["Aviation", 975, "item"],
      ["Total Enterprise Funds", 975, "subtotal"],
      ["Total All Funds", 1023, "total"],
    ]);
  });

  it("accepts a misprinted subtotal only at its printed figure, and checks the total", () => {
    const letter = (sub: string, total: string) =>
      page(`        Proposed FY 2023 Budget (Net of Transfers)
   General Capital Investment Plan       $307,202,131
   General Capital Debt Service           $56,640,291
   Pay-As-You-Go Funds                     $1,011,320
   Sub-Total Capital Investments         ${sub}
   Total All Funds                       ${total}`);
    const spec: RowTableSpec = {
      start: /^\s*Proposed FY 2023 Budget \(Net of Transfers\)\s*$/,
      end: /^Total All Funds$/,
      kind: "money",
      figures: "last",
      subtotal: /^Sub-?Total\b/i,
    };
    const misprinted = {
      ...spec,
      misprintedSubtotals: [{ label: /^Sub-Total Capital Investments$/, printed: 366_991_632 }],
    };
    expect(() =>
      readRows(context({ 1: letter("$366,991,632", "$364,853,742") }), "b", [1], spec),
    ).toThrow(/subtotal/);
    const rows = readRows(
      context({ 1: letter("$366,991,632", "$364,853,742") }),
      "b",
      [1],
      misprinted,
    );
    expect(rows.at(-1)?.value).toBe(364853742);
    expect(() =>
      readRows(context({ 1: letter("$366,991,632", "$366,991,632") }), "b", [1], misprinted),
    ).toThrow(/its rows add up to 364853742/);
    expect(() =>
      readRows(context({ 1: letter("$366,000,000", "$364,853,742") }), "b", [1], misprinted),
    ).toThrow(/subtotal/);
  });
});

describe("bookTable", () => {
  it("builds lines with receipts, leaving out dashes, named after aliases", () => {
    const ctx = context({
      1: page(`Department   Actual   Actual   Budget   Adopted   Change
 City Attorney's Office8   $1   $2   $3   $700   1 %
 Charlotte Business Inclusion¹,7   $1   $2   $3   $–   –%
 Police9,10   $1   $2   $3   $300   1 %
Total General Fund Expenditures   $1  $2  $3  $1,000  1%`),
    });
    const meta: BookTableMeta = {
      id: "gf",
      measure: "spending",
      scope: "general_fund",
      dimension: "department",
      basisKey: "general-fund-gross",
      precision: 1,
      doc: "book",
      pages: [1],
      title: "Summary of Expenditures: General Fund Gross Expenditures",
      columnLabel: "FY 2026 Adopted",
      spec: GF,
      aliases: { "City Attorney's Office": "City Attorney" },
    };
    const table = bookTable(ctx, meta);
    expect(table.lines.map((l) => [l.key, l.name, l.original, l.amount])).toEqual([
      ["city-attorney", "City Attorney", "City Attorney's Office8", 700],
      ["police", "Police", "Police9,10", 300],
    ]);
    expect(table.total.amount).toBe(1000);
    expect(table.lines[0]?.receipt).toEqual({
      doc: "book",
      page: 1,
      pageLabel: "printed page 12",
      table: "Summary of Expenditures: General Fund Gross Expenditures",
      row: "City Attorney's Office8",
      column: "FY 2026 Adopted",
    });
  });
});
