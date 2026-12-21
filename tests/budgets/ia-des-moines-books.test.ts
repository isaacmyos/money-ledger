// The City of Des Moines's book readers (pipeline/budgets/ia-des-moines/books.ts), its edition rule
// (pipeline/budgets/ia-des-moines/1921000.ts) and its stage alias (pipeline/budgets/ia-des-moines/aliases.ts).
// Page text copied from the books and shortened (totals recomputed for the rows kept).
import { describe, expect, it } from "vitest";
import { editionStage } from "../../pipeline/budgets/ia-des-moines/1921000.ts";
import { ALIASES } from "../../pipeline/budgets/ia-des-moines/aliases.ts";
import {
  columnLabels,
  folio,
  readDepartmentSubtotals,
  readSummaryBlock,
  splitRow,
} from "../../pipeline/budgets/ia-des-moines/books.ts";
import { BOOKS, bookFor } from "../../pipeline/budgets/ia-des-moines/documents.ts";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import { itemAt } from "../../shared/must.ts";

const HEADER = [
  "                                                          2024-25                           2025-26                          2026-27             2026-27",
  "                                                          ACTUAL                ADOPTED               AMENDED               RECOMM.              % TOTAL",
];

// FY 2026-27 adopted book, Budget Summary, shortened.
const SUMMARY = [
  "                                                                                                            FINANCIAL TABLES",
  "Budget Summary",
  "",
  ...HEADER,
  "ALL OPERATING FUNDS - EXPENDITURE BUDGET",
  "     Special Revenue                                     240,898,879            215,052,837           219,415,602            221,089,478            26%",
  "     General                                             273,169,053            245,916,326           251,920,501            255,521,245            30%",
  "     Special Assessment                                           ---                25,000                25,000                 25,000            <1%",
  "                                                         514,067,932            460,994,163           471,361,103            476,635,723           100%",
  "",
  "The tables below provide more detailed breakdown of each from the table above.",
  "",
  ...HEADER,
  "GENERAL FUND",
  "The General Fund is the general operating fund of the city for general service departments. Public safety, parks, cemetery, library and recreation programs",
  "accounted for in this fund.",
  "       Police                                              86,829,336              85,688,232             86,321,229            89,225,459            35%",
  "       Fire                                                56,851,499              57,043,354             56,128,261            58,690,449            23%",
  "                                                          143,680,835             142,731,586            142,449,490           147,915,908           100%",
  "",
  "                                                                                                                                                              1",
].join("\n");

const DEPARTMENT_HEADER = [
  "                                                                                  FINANCIAL TABLES",
  "Expenditures by Department and Activity",
  "",
  "                                                            2024-25                 2025-26                  2026-27",
  "               DEPARTMENT AND ACTIVITY                      ACTUAL        ADOPTED             AMENDED       RECOMM.",
];

// FY 2026-27 adopted book, Expenditures by Department and Activity, two pages shortened.
const DEPARTMENTS_1 = [
  ...DEPARTMENT_HEADER,
  "City Clerk",
  "  Administration                                               733,738       848,701             910,526        921,669",
  "  Animal License                                                68,115       101,913             103,816        107,872",
  "  Parking Violations Collections                                83,572        41,600              41,600         41,600",
  "                                      Subtotal City Clerk      885,426       992,214           1,055,942      1,071,141",
  "Housing Services",
  "  Housing Services - Section 8                                22,180,053     21,468,898          22,600,000     23,450,000",
  "  Equity Office                                                220,374            ---                 ---            ---",
  "                        Subtotal Housing Services            22,400,427     21,468,898          22,600,000     23,450,000",
  "",
  "                                                                                                                           5",
].join("\n");
const DEPARTMENTS_2 = [
  ...DEPARTMENT_HEADER,
  "Public Works Department",
  "  Central Stores B                                               75,142         86,500               86,500         86,500",
  "                        Subtotal Public Works Department         75,142         86,500               86,500         86,500",
  "                         Total Departmental Expenditures     23,360,995     22,547,612          23,742,442     24,607,641",
  "",
  "                                                                                                                              9",
].join("\n");

describe("Des Moines book readers", () => {
  it("reads printed page numbers", () => {
    expect(folio(SUMMARY, 10)).toBe("printed page 1");
    expect(folio("text\n  - 10 -  \n", 15)).toBe("printed page 10");
    expect(folio("text\n-4-\n", 9)).toBe("printed page 4");
    expect(folio("no footer here", 3)).toBe("PDF page 3");
  });

  it("splits a row's label from its figures, keeping numbers that belong to the label", () => {
    expect(
      splitRow("  Lease Purchase Supplement 2014   152,106   100,823   100,823   ---", 4),
    ).toEqual({
      label: "Lease Purchase Supplement 2014",
      figures: ["152,106", "100,823", "100,823", "---"],
    });
    expect(splitRow("  Housing Services - Section 8   1   2   3   4", 4).label).toBe(
      "Housing Services - Section 8",
    );
  });

  it("joins each column's name with its fiscal year", () => {
    expect(columnLabels(itemAt(HEADER, 0), itemAt(HEADER, 1))).toEqual([
      "2024-25 ACTUAL",
      "2025-26 ADOPTED",
      "2025-26 AMENDED",
      "2026-27 RECOMM.",
      "2026-27 % TOTAL",
    ]);
    expect(
      columnLabels(
        "      2019-20      2020-21      2021-22      2021-22      2022-23",
        "      ACTUAL   ADOPTED   AMENDED   ADOPTED   % TOTAL   PROJECTED",
      ),
    ).toEqual([
      "2019-20 ACTUAL",
      "2020-21 ADOPTED",
      "2020-21 AMENDED",
      "2021-22 ADOPTED",
      "2021-22 % TOTAL",
      "2022-23 PROJECTED",
    ]);
    expect(() => columnLabels("2024-25 2025-26", "ACTUAL ADOPTED AMENDED RECOMM.")).toThrow(
      /do not fit/,
    );
    expect(() => columnLabels("2024-25 2025-26 2026-27", "ADOPTED AMENDED RECOMM. ACTUAL")).toThrow(
      /do not start/,
    );
  });

  it("reads a Budget Summary block and its unlabeled total", () => {
    const page = { page: 10, text: SUMMARY };
    const funds = readSummaryBlock(page, /^ALL OPERATING FUNDS - EXPENDITURE BUDGET$/, 1);
    expect(funds.heading).toBe("ALL OPERATING FUNDS - EXPENDITURE BUDGET");
    expect(funds.columns[1]).toBe("2025-26 ADOPTED");
    expect(funds.rows.map((r) => [r.label, r.amount])).toEqual([
      ["Special Revenue", 215_052_837],
      ["General", 245_916_326],
      ["Special Assessment", 25_000],
    ]);
    expect(funds.total.amount).toBe(460_994_163);
    const general = readSummaryBlock(page, /^GENERAL FUND$/, 1);
    expect(general.rows.map((r) => r.label)).toEqual(["Police", "Fire"]);
    expect(general.total.amount).toBe(142_731_586);
    // A dash is no budget, not zero dollars.
    expect(readSummaryBlock(page, /^ALL OPERATING/, 0).rows[2]?.amount).toBeNull();
  });

  it("refuses a summary row that leaves a column blank, and a share read as dollars", () => {
    const blank = SUMMARY.replace(
      "     Special Assessment                                           ---                25,000                25,000                 25,000            <1%",
      "     Housing Grants                                                                                                                            <1%",
    );
    expect(() => readSummaryBlock({ page: 10, text: blank }, /^ALL OPERATING FUNDS/, 1)).toThrow(
      /leaves a column blank/,
    );
    expect(() => readSummaryBlock({ page: 10, text: SUMMARY }, /^GENERAL FUND$/, 4)).toThrow(
      /is a share/,
    );
  });

  it("reads department subtotals over pages and checks them against their activities", () => {
    const table = readDepartmentSubtotals(
      [
        { page: 14, text: DEPARTMENTS_1 },
        { page: 18, text: DEPARTMENTS_2 },
      ],
      1,
    );
    expect(table.columns[1]).toBe("2025-26 ADOPTED");
    expect(table.departments.map((d) => [d.label, d.amount, d.page])).toEqual([
      ["Subtotal City Clerk", 992_214, 14],
      ["Subtotal Housing Services", 21_468_898, 14],
      ["Subtotal Public Works Department", 86_500, 18],
    ]);
    expect(table.total).toMatchObject({
      label: "Total Departmental Expenditures",
      amount: 22_547_612,
    });
    const wrong = DEPARTMENTS_1.replace("     992,214  ", "     992,999  ");
    expect(() =>
      readDepartmentSubtotals(
        [
          { page: 14, text: wrong },
          { page: 18, text: DEPARTMENTS_2 },
        ],
        1,
      ),
    ).toThrow(/activities add up to 992214/);
    expect(() => readDepartmentSubtotals([{ page: 14, text: DEPARTMENTS_1 }], 1)).toThrow(
      /not found/,
    );
  });
});

function coverContext(covers: Record<string, string>): PlaceContext {
  return {
    doc: () => {
      throw new Error("not used");
    },
    pageText: (id, page) => {
      if (page !== 1) throw new Error("only the cover");
      return covers[id] ?? "";
    },
    json: () => null,
    htmlText: () => "",
  };
}

describe("Des Moines editions", () => {
  it("takes each book's stage from its cover and the City's link text", () => {
    const ctx = coverContext({
      "fy2027-adopted": "        FINANCE\nADOPTED\nOPERATING BUDGET\nFISCAL YEAR 2027\n",
      "fy2025-adopted": "FINANCE DEPARTMENT\nADOPTED OPERATING BUDGET\nFISCAL YEAR 2025",
      "fy2022-adopted":
        "    Adopted\nOperating Budget\n Department Detail\n For the Fiscal Year\nEnding June 30, 2022\n",
      "fy2021-recommended":
        " Recommended\nOperating Budget\n Department Detail\n For the Fiscal Year\nEnding June 30, 2021\n",
    });
    expect(editionStage(ctx, bookFor(2027, "adopted"))).toBe("adopted");
    expect(editionStage(ctx, bookFor(2025, "adopted"))).toBe("adopted");
    expect(editionStage(ctx, bookFor(2022, "adopted"))).toBe("adopted");
    expect(editionStage(ctx, bookFor(2021, "proposed"))).toBe("proposed");
  });

  it("refuses a cover that names another edition or year", () => {
    const ctx = coverContext({
      "fy2022-adopted":
        " Recommended\nOperating Budget\n Department Detail\n For the Fiscal Year\nEnding June 30, 2022\n",
      "fy2023-adopted":
        "    Adopted\nOperating Budget\n Department Detail\n For the Fiscal Year\nEnding June 30, 2024\n",
      "fy2026-adopted": "Capital Improvement Program",
    });
    expect(() => editionStage(ctx, bookFor(2022, "adopted"))).toThrow(/cover reads/);
    expect(() => editionStage(ctx, bookFor(2023, "adopted"))).toThrow(/fiscal 2024/);
    expect(() => editionStage(ctx, bookFor(2026, "adopted"))).toThrow(/cover reads/);
  });

  it("lists every book once, each with its edition's word in the title", () => {
    expect(new Set(BOOKS.map((b) => b.id)).size).toBe(BOOKS.length);
    for (const b of BOOKS)
      expect(b.title).toMatch(b.stage === "proposed" ? /Recommended/ : /Adopted/);
  });
});

describe("Des Moines stage alias", () => {
  const alias = ALIASES[0];
  it("reads a fiscal year's RECOMM. column as proposed, and nothing else", () => {
    expect(ALIASES).toHaveLength(1);
    expect(alias?.stage).toBe("proposed");
    for (const yes of ["2020-21 RECOMM.", "2026-27 RECOMM."])
      expect(alias?.pattern.test(yes)).toBe(true);
    for (const no of [
      "2020-21 ADOPTED",
      "2020-21 AMENDED",
      "RECOMM.",
      "2026-27 RECOMMENDED",
      "FY 2026-27 RECOMM.",
      "2026-27 RECOMM. % TOTAL",
    ])
      expect(alias?.pattern.test(no)).toBe(false);
  });
});
