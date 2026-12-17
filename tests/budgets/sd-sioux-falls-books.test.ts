// Sioux Falls' table reader (pipeline/budgets/sd-sioux-falls/readers.ts), its documents
// (pipeline/budgets/sd-sioux-falls/documents.ts) and the committed 2027 cycle. Page text copied from
// the books and shortened (totals recomputed for the rows kept): the 2025 General Fund table
// (group headings, subtotals, a transfer row without a percent), the 2023 positions table (a
// position added mid-year marked "1*"), and the 2027 General Fund table (a label wrapped onto
// the line above its figures, the ClearGov page foot).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bookTable, readRows, splitLine } from "../../pipeline/budgets/sd-sioux-falls/readers.ts";
import {
  BOOKS,
  DOCUMENTS,
  MINUTES,
  bookFor,
} from "../../pipeline/budgets/sd-sioux-falls/documents.ts";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";

const GF_2025 = [
  "                                                            2022                2023                 2024              2025               Difference",
  "                                                           Actual              Actual          Original Budget        Budget             $           %",
  "Expenditures",
  "  General Government:",
  "    Mayor                                             $       772,903      $      860,293      $      942,416     $      970,530   $     28,113       3.0%",
  "    City Council                                            1,627,759           1,410,792           2,131,895          1,800,394       (331,501)    -15.5%",
  "       Total General Government                             2,400,662           2,271,085           3,074,311          2,770,924       (303,388)     -9.9%",
  "  Transfers Out",
  "    Enterprise Network Technology                             500,000             600,000                   -                  -              -          -",
  "    Centralized Facilities                                  1,000,000           1,000,000           1,000,000          1,000,000              -      0.0%",
  "    Technology Revolving                                      800,000                   -                   -            500,000         500,000",
  "       Total Transfers                                      2,300,000           1,600,000           1,000,000          1,500,000        500,000     50.0%",
  "          Total Expenditures                          $   4,700,662        $   3,871,085       $   4,074,311      $   4,270,924    $    196,612       4.8%",
  "  Lease Right-to-Use                                            781,230         6,994,660               250,000                -       (250,000)   -100.0%",
  "96 BUDGET & ACTUALS BY FUND",
].join("\n");

const POSITIONS_2023 = [
  "                                                  2020 New       2021 New      2022 New    Positions as   2023 New     2023",
  " Fulltime Positions by Department                 Positions      Positions     Positions    of 06/01/22   Positions   Budget",
  " General Government",
  "      Mayor                                            1                                        4             1         5",
  "      City Council                                                                              16                      16",
  "       Total General Government                        1                                        20            1         21",
  " Public Health                                         1             1*               0        84             1         85",
  " Urban and Economic Development",
  "     Affordable Housing                                              1*                        7                        7",
  "       Total Urban and Economic Development                          1*                        7                        7",
  " Total                                                 2             2                0        111            2         113",
].join("\n");

const GF_2027 = [
  "                                                                FY 2026      FY 2027",
  "Category                     FY 2024 Actual    FY 2025 Actual                          $ Change   % Change",
  "                                                                Budget     Budgeted",
  "GENERAL                       $19,580,039 $21,887,000 $12,375,541 $12,136,993 -$238,548             -1.93%",
  "INNOVATION &",
  "TECHNOLOGY                     $6,138,378 $6,513,092 $7,099,159 $7,406,659 $307,500                  4.33%",
  "Total Expenditures           $25,718,417 $28,400,092 $19,474,700 $19,543,652 $68,952         0.35%",
  "      2027 City of Sioux Falls Budget | Sioux Falls                                               Page 200",
].join("\n");

function ctxOf(pages: Record<string, Record<number, string>>): PlaceContext {
  return {
    doc: () => {
      throw new Error("not used");
    },
    pageText: (doc, page) => {
      const text = pages[doc]?.[page];
      if (text === undefined) throw new Error(`no page ${doc} p${page}`);
      return text;
    },
    json: () => {
      throw new Error("not used");
    },
    htmlText: () => {
      throw new Error("not used");
    },
  };
}

describe("Sioux Falls readers", () => {
  it("splits a line into its label and trailing figures, a lone $ apart", () => {
    expect(splitLine("Total Expenditures   $ 4,700,662   (250,000)  -15.5%")).toEqual({
      label: "Total Expenditures",
      figures: ["4,700,662", "(250,000)", "-15.5%"],
    });
    expect(splitLine("Public Health 1 1* 0 84 1 85").label).toBe("Public Health");
  });

  it("reads the 2025 General Fund table without its headings and subtotals", () => {
    const ctx = ctxOf({ book: { 99: GF_2025 } });
    const table = bookTable(
      ctx,
      {
        id: "gf",
        doc: "book",
        title: "General Fund (Expenditures by Department Comparison)",
        measure: "spending",
        scope: "general_fund",
        dimension: "department",
        basisKey: "sf-general-fund",
        precision: 1,
        columnLabel: "2025 Budget",
      },
      {
        spans: [
          {
            page: 99,
            pageLabel: "printed page 99",
            start: /^Actual\s+Actual\s+Original Budget\s+Budget\s+\$\s+%$/,
          },
        ],
        end: /^Total Expenditures$/,
        counts: [5, 6],
        pick: 3,
        skip: /^Total (?!Expenditures\b)[A-Za-z]/,
        wrapped: false,
      },
    );
    expect(table.lines.map((l) => [l.original, l.amount])).toEqual([
      ["Mayor", 970530],
      ["City Council", 1800394],
      ["Centralized Facilities", 1000000],
      ["Technology Revolving", 500000],
    ]);
    expect(table.total.amount).toBe(4270924);
    expect(table.lines.reduce((a, l) => a + l.amount, 0)).toBe(table.total.amount);
    expect(table.total.receipt).toMatchObject({
      page: 99,
      row: "Total Expenditures",
      column: "2025 Budget",
    });
  });

  it("reads the positions table's last column and passes over a mid-year mark", () => {
    const ctx = ctxOf({ book: { 167: POSITIONS_2023 } });
    const rows = readRows(ctx, "book", {
      spans: [
        { page: 167, pageLabel: "printed page 167", start: /^Fulltime Positions by Department\b/ },
      ],
      end: /^Total$/,
      counts: [1, 2, 3, 4, 5, 6, 7],
      pick: "last",
      skip: /^Total [A-Za-z]/,
      wrapped: false,
    });
    expect(rows.map((r) => [r.label, r.figures.at(-1)])).toEqual([
      ["Mayor", "5"],
      ["City Council", "16"],
      ["Public Health", "85"],
      ["Affordable Housing", "7"],
      ["Total", "113"],
    ]);
  });

  it("refuses to read a figure marked as added mid-year", () => {
    const ctx = ctxOf({ book: { 167: POSITIONS_2023 } });
    expect(() =>
      bookTable(
        ctx,
        {
          id: "p",
          doc: "book",
          title: "t",
          measure: "positions",
          scope: "all_funds",
          dimension: "department",
          basisKey: "k",
          precision: 0.01,
          columnLabel: "c",
        },
        {
          spans: [{ page: 167, pageLabel: "p", start: /^Fulltime Positions by Department\b/ }],
          end: /^Total$/,
          counts: [1, 2, 3, 4, 5, 6, 7],
          pick: 1,
          skip: /^Total [A-Za-z]/,
          wrapped: false,
        },
      ),
    ).toThrow(/marked "1\*"/);
  });

  it("joins a ClearGov label wrapped above its figures and ignores the page foot", () => {
    const ctx = ctxOf({ book: { 200: GF_2027 } });
    const rows = readRows(ctx, "book", {
      spans: [{ page: 200, pageLabel: "page 200", start: /^Budget\s+Budgeted$/ }],
      end: /^Total Expenditures$/,
      counts: [6],
      pick: 3,
      wrapped: true,
    });
    expect(rows.map((r) => [r.label, r.figures[3]])).toEqual([
      ["GENERAL", "12,136,993"],
      ["INNOVATION & TECHNOLOGY", "7,406,659"],
      ["Total Expenditures", "19,543,652"],
    ]);
  });

  it("stops on a row with the wrong number of figures", () => {
    const ctx = ctxOf({ book: { 200: GF_2027.replace("$307,500", "") } });
    expect(() =>
      readRows(ctx, "book", {
        spans: [{ page: 200, pageLabel: "page 200", start: /^Budget\s+Budgeted$/ }],
        end: /^Total Expenditures$/,
        counts: [6],
        pick: 3,
        wrapped: true,
      }),
    ).toThrow(/has 5 figures, expected 6/);
  });
});

describe("Sioux Falls documents", () => {
  it("names the adopted edition in every book's title and no proposed word", () => {
    for (const b of BOOKS) {
      expect(b.title).toMatch(/adopted by the City Council/);
      expect(b.title).not.toMatch(/propos|recommend/i);
      expect(b.url).toMatch(/^https:\/\/www\.siouxfalls\.gov\/files\/assets\/public\//);
    }
    expect(bookFor(2023).file).toBe("fy2023-book.pdf");
    expect(() => bookFor(2019)).toThrow();
  });

  it("has unique ids and files, and minutes URLs for the Clerk's PDFs", () => {
    expect(new Set(DOCUMENTS.map((d) => d.id)).size).toBe(DOCUMENTS.length);
    expect(new Set(DOCUMENTS.map((d) => d.file)).size).toBe(DOCUMENTS.length);
    for (const m of Object.values(MINUTES)) {
      expect(m.url).toMatch(
        /^https:\/\/amv\.siouxfalls\.gov\/OnBaseAgendaOnline\/Documents\/DownloadFileBytes\//,
      );
      expect(m.url).toContain(`meetingId=${m.meetingId}`);
      expect(m.url).not.toContain("'");
    }
  });
});

describe("Sioux Falls 2027 cycle (committed data)", () => {
  const file = JSON.parse(readFileSync("data/budgets/4659020/fy2027.json", "utf8")) as {
    snapshots: {
      id: string;
      totals: { measure: string; scope: string; value: { amount: number } }[];
    }[];
  };
  const total = (id: string, scope: string) =>
    file.snapshots
      .find((s) => s.id === id)
      ?.totals.find((t) => t.measure === "spending" && t.scope === scope)?.value.amount;

  it("derives a proposal that matches the July 30, 2026 release ($794 million, 2.4% over 2026)", () => {
    const proposed = total("fy2027-proposed", "all_funds") ?? 0;
    const adopted = total("fy2027-adopted", "all_funds") ?? 0;
    expect(adopted - proposed).toBe(3_800_000 + 175_000 - 950_000);
    expect(Math.round(proposed / 1e6)).toBe(794);
    expect(Math.round((proposed / 775_452_538 - 1) * 1000) / 10).toBe(2.4);
    expect(
      (total("fy2027-adopted", "general_fund") ?? 0) -
        (total("fy2027-proposed", "general_fund") ?? 0),
    ).toBe(175_000);
  });
});
