// Las Vegas's readers (pipeline/budgets/nv-las-vegas/books.ts) and its stage alias
// (pipeline/budgets/nv-las-vegas/aliases.ts). The page text below copies lines of the City's Final
// Budget books (Nevada's local-government budget form) as pdftotext -layout prints them.
import { describe, expect, it } from "vitest";
import { ALIASES } from "../../pipeline/budgets/nv-las-vegas/aliases.ts";
import {
  cellAmount,
  checkScheduleBHeader,
  columnTable,
  finalBudgetEdition,
  formFolio,
  readColumnRows,
  type ColumnTableSpec,
} from "../../pipeline/budgets/nv-las-vegas/books.ts";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";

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

// FY 2027 Final Budget, Schedule S-1 (PDF page 11), shortened.
const S1 = [
  "Budget Summary for City of Las Vegas",
  "Schedule S-1",
  "                                                   ACTUAL PRIOR         CURRENT          BUDGET YEAR       BUDGET YEAR       (MEMO ONLY)",
  "                                                   YEAR 6/30/2025     YEAR 6/30/2026       6/30/2027         6/30/2027       COLUMNS 3+4",
  "                                                        (1)                (2)                (3)               (4)              (5)",
  "",
  "    EXPENDITURES - EXPENSES:",
  "     General Government                                225,885,544        140,032,483       145,225,697       236,618,389       381,844,086",
  "     Judicial                                           33,920,037         34,269,947        36,982,283                          36,982,283",
  "     Sanitation                                                                                               123,454,216       123,454,216",
  "     Contingencies                                                                        XXXXXXXXXX        XXXXXXXXXX        XXXXXXXXXX",
  "     Utility Enterprises",
  "     Hospitals",
  "     Debt Service - Principal                           33,377,223        161,366,362        29,694,549     XXXXXXXXXX           29,694,549",
  "    TOTAL EXPENDITURES-EXPENSES                         293,183,804        335,668,792       211,902,529      360,072,605        571,975,134",
  "    Excess of Revenue over (under) Expenditures-",
  "                                                                                                                                           Page 1",
].join("\n");

const S1_SPEC: ColumnTableSpec = {
  markerLine: /\( ?1 ?\)\s+\( ?2 ?\)\s+\( ?3 ?\)\s+\( ?4 ?\)\s+\( ?5 ?\)/,
  marker: /\( ?\d ?\)/g,
  columns: 5,
  start: /EXPENDITURES - EXPENSES:/,
  end: /^TOTAL EXPENDITURES-EXPENSES$/,
};

// FY 2024 Final Budget, Schedule B Summary of the General Fund (PDF page 36): the form's
// markers print "( 1)" here, the header "T ENTATIVE", and the total's label wraps.
const B11 = [
  "                                                       ( 1)              (2)                     (3)               (4 )",
  "                                                                     ESTIMATED",
  "                                                                                       BUDGET YEAR ENDING 6/30/2024",
  "                                               ACTUAL PRIOR           CURRENT",
  "EXPENDITURES BY FUNCTION                       YEAR ENDING           YEAR ENDING         T ENTATIVE               FINAL",
  "AND ACTIVITY                                     6/30/2022             6/30/2023         APPROVED               APPROVED",
  "",
  "   FUNCTION SUMMARY",
  "",
  "General Government                                    58,521,282         72,491,192             79,264,809        79,382,157",
  "Debt Service                                                 7,312            43,872                   43,871            43,871",
  "",
  "TOTAL EXPENDITURES - ALL",
  "FUNCTIONS                                            58,528,594         72,535,064             79,308,680        79,426,028",
  "",
  "                                                                                                                      Page 24",
].join("\n");

const B_SPEC: ColumnTableSpec = {
  markerLine: /\( ?1 ?\)\s+\( ?2 ?\)\s+\( ?3 ?\)\s+\( ?4 ?\)/,
  marker: /\( ?\d ?\)/g,
  columns: 4,
  start: /FUNCTION SUMMARY/,
  end: /^TOTAL EXPENDITURES - ALL FUNCTIONS$/,
};

// FY 2027 Final Budget, General Fund revenues (PDF pages 19 and 21), shortened.
const B8_HEAD = [
  "                                                (1)               (2)              (3)               (4)",
  "                                                              ESTIMATED",
  "                                                                              BUDGET YEAR ENDING 6/30/2027",
  "                                           ACTUAL PRIOR        CURRENT",
  "REVENUES                                   YEAR ENDING       YEAR ENDING       TENTATIVE            FINAL",
  "                                             6/30/2025         6/30/2026       APPROVED           APPROVED",
];
const B8_FIRST = [
  ...B8_HEAD,
  "                     TAXES",
  "Ad Valorem Property Tax                       148,480,264       162,300,000      172,300,000       172,300,000",
  " Total Taxes                                  154,492,013       166,700,000      176,800,000       176,800,000",
  "",
  "Federal Grants                                  2,338,680         1,735,000        1,500,000         1,523,267",
  " Total Intergovernmental Revenues",
  "                                              458,700,394       462,001,319      461,570,144       461,592,346",
  "",
  "                                             CITY OF LAS VEGAS",
  "                                     SCHEDULE B - 100000: GENERAL FUND",
  "                                                                                                            Page 9",
].join("\n");
const B8_LAST = [
  ...B8_HEAD,
  "           FINES & FORFEITS",
  " Total Fines & Forfeits                           8,049,491          8,929,999         8,140,000      8,140,000",
  "",
  "SUBTOTAL REVENUE ALL SOURCES                   621,241,504         637,631,318       646,510,144    646,532,346",
  "",
  "                                              CITY OF LAS VEGAS",
  "                                                                                                        Page 11",
].join("\n");

// FY 2023 Final Budget, Schedule S-2 (PDF page 15), shortened: a dash row and a subtotal.
const S2 = [
  "                                                              PRIOR YEAR             CURRENT YEAR          BUDGET YEAR",
  "                                                             ENDING 06/30/21         ENDING 06/30/22      ENDING 06/30/23",
  "General Government                                                        501                     529                  558",
  "Welfare                                                                   -                       -                    -",
  "Culture & Recreation                                                    1,006                     965                  934",
  "",
  "  TOTAL GENERAL GOVERNMENT                                                  1,507                1,494                1,492",
  "Utilities",
  "Hospitals",
  "",
  "  TOTAL                                                                     1,507                1,494                1,492",
].join("\n");

const S2_SPEC: ColumnTableSpec = {
  markerLine: /ENDING 06\/30\/\d\d\s+ENDING 06\/30\/\d\d\s+ENDING 06\/30\/\d\d/,
  marker: /ENDING 06\/30\/\d\d/g,
  columns: 3,
  start: /ENDING 06\/30\/\d\d\s+ENDING 06\/30\/\d\d\s+ENDING 06\/30\/\d\d/,
  end: /^TOTAL$/,
};

describe("readColumnRows", () => {
  it("places each figure under its column marker, leaving blank and XXXXXXXXXX cells empty", () => {
    const rows = readColumnRows(S1, S1_SPEC);
    expect(rows.map((r) => r.label)).toEqual([
      "General Government",
      "Judicial",
      "Sanitation",
      "Contingencies",
      "Debt Service - Principal",
      "TOTAL EXPENDITURES-EXPENSES",
    ]);
    const judicial = rows[1];
    expect(judicial?.cells).toEqual(["33,920,037", "34,269,947", "36,982,283", null, "36,982,283"]);
    const sanitation = rows[2];
    expect(sanitation?.cells).toEqual([null, null, null, "123,454,216", "123,454,216"]);
    expect(rows[3]?.cells).toEqual([null, null, null, null, null]);
    expect(rows[4]?.cells).toEqual(["33,377,223", "161,366,362", "29,694,549", null, "29,694,549"]);
  });

  it("drops label-only rows that are not continued (Utility Enterprises, Hospitals)", () => {
    const rows = readColumnRows(S1, S1_SPEC);
    expect(rows.some((r) => /Utility|Hospitals/.test(r.label))).toBe(false);
  });

  it('joins a wrapped label in capitals and reads markers printed as "( 1)"', () => {
    const rows = readColumnRows(B11, B_SPEC);
    const total = rows.at(-1);
    expect(total?.label).toBe("TOTAL EXPENDITURES - ALL FUNCTIONS");
    expect(total && cellAmount(total, 3)).toBe(79_426_028);
    expect(rows[1] && cellAmount(rows[1], 2)).toBe(43_871);
  });

  it("gives a figures-only line the label printed above it", () => {
    const rows = readColumnRows(B8_FIRST, {
      ...B_SPEC,
      start: /APPROVED\s+APPROVED/,
      end: /^SUBTOTAL REVENUE ALL SOURCES$/,
      continues: true,
      foot: /^\s*CITY OF LAS VEGAS\s*$/,
    });
    expect(rows.map((r) => r.label)).toEqual([
      "Ad Valorem Property Tax",
      "Total Taxes",
      "Federal Grants",
      "Total Intergovernmental Revenues",
    ]);
    expect(rows[3]?.cells[3]).toBe("461,592,346");
  });

  it("reads a dash as no figure", () => {
    const rows = readColumnRows(S2, S2_SPEC);
    const welfare = rows.find((r) => r.label === "Welfare");
    expect(welfare && cellAmount(welfare, 2)).toBeNull();
    expect(rows.at(-1)?.label).toBe("TOTAL");
  });

  it("refuses a row that puts two figures under one marker", () => {
    const bad = S1.replace(
      "     Judicial                                           33,920,037         34,269,947        36,982,283                          36,982,283",
      "     Judicial                                           33,920,037         34,269,947        36,982,283 1                        36,982,283",
    );
    expect(() => readColumnRows(bad, S1_SPEC)).toThrow(/two figures under column/);
  });

  it("refuses a page without the column markers or the total row", () => {
    expect(() => readColumnRows(S1.replace(/\(5\)/, ""), S1_SPEC)).toThrow(/column marker line/);
    expect(() => readColumnRows(S1, { ...S1_SPEC, end: /^GRAND TOTAL$/ })).toThrow(/not found/);
  });
});

describe("columnTable", () => {
  it("reads a table over pages with the total on the last, picking the category totals", () => {
    const table = columnTable(ctxOf({ 19: B8_FIRST, 21: B8_LAST }), {
      id: "gf-revenue",
      measure: "revenue",
      scope: "general_fund",
      dimension: "source",
      basisKey: "x",
      precision: 1,
      doc: "d",
      page: 19,
      pageLabel: "printed page 9",
      title: "t",
      aliases: { "Total Taxes": "Taxes" },
      spec: {
        ...B_SPEC,
        start: /APPROVED\s+APPROVED/,
        end: /^SUBTOTAL REVENUE ALL SOURCES$/,
        foot: /^\s*CITY OF LAS VEGAS\s*$/,
      },
      column: 3,
      columnLabel: "City of Las Vegas, Schedule B: BUDGET YEAR ENDING 6/30/2027 FINAL APPROVED",
      pages: [
        { page: 19, pageLabel: "printed page 9" },
        { page: 21, pageLabel: "printed page 11" },
      ],
      lines: (row) => row.label.startsWith("Total "),
    });
    expect(table.lines.map((l) => [l.name, l.amount, l.receipt.page])).toEqual([
      ["Taxes", 176_800_000, 19],
      ["Total Intergovernmental Revenues", 461_592_346, 19],
      ["Total Fines and Forfeits", 8_140_000, 21],
    ]);
    expect(table.lines.reduce((a, l) => a + l.amount, 0)).toBe(table.total.amount);
    expect(table.total.receipt).toMatchObject({ page: 21, row: "SUBTOTAL REVENUE ALL SOURCES" });
  });
});

describe("edition and header checks", () => {
  it("accepts the contents page of the year's Final Budget only", () => {
    const toc =
      "                 CITY OF LAS VEGAS, NEVADA\n                    FY 2027 FINAL BUDGET\n                   TABLE OF CONTENTS";
    expect(() => finalBudgetEdition(toc, 2027)).not.toThrow();
    expect(() => finalBudgetEdition(toc, 2026)).toThrow();
    expect(() => finalBudgetEdition(toc.replace("FINAL", "TENTATIVE"), 2027)).toThrow();
  });

  it("requires Schedule B's TENTATIVE and FINAL APPROVED columns for the year", () => {
    expect(() => checkScheduleBHeader(B11, 2024)).not.toThrow();
    expect(() => checkScheduleBHeader(B8_FIRST, 2027)).not.toThrow();
    expect(() => checkScheduleBHeader(B8_FIRST, 2026)).toThrow();
    expect(() => checkScheduleBHeader(B8_FIRST.replace("TENTATIVE", "ESTIMATED"), 2027)).toThrow();
  });

  it("reads the form's printed page number", () => {
    expect(formFolio(B11, 36)).toBe("printed page 24");
    expect(formFolio("no folio", 4)).toBe("PDF page 4");
  });
});

describe("Las Vegas's stage alias (approved 2026-12-13)", () => {
  it("is declared with its approval date", () => {
    expect(ALIASES).toHaveLength(1);
    expect(ALIASES[0]?.approved).toBe("2026-12-13");
  });

  it("reads the Final Budget's TENTATIVE APPROVED column as the proposed stage", () => {
    expect(
      aliasStage("City of Las Vegas, Schedule B: BUDGET YEAR ENDING 6/30/2027 TENTATIVE APPROVED"),
    ).toBe("proposed");
    expect(
      aliasStage("City of Las Vegas, Schedule B: BUDGET YEAR ENDING 6/30/2021 TENTATIVE APPROVED"),
    ).toBe("proposed");
  });

  it("matches no other column", () => {
    for (const header of [
      "City of Las Vegas, Schedule B: BUDGET YEAR ENDING 6/30/2027 FINAL APPROVED",
      "BUDGET YEAR ENDING 6/30/2027 TENTATIVE APPROVED",
      "City of Henderson, Schedule B: BUDGET YEAR ENDING 6/30/2027 TENTATIVE APPROVED",
      "City of Las Vegas, Schedule B: ESTIMATED CURRENT YEAR ENDING 6/30/2026",
      "City of Las Vegas, Schedule B: ACTUAL PRIOR YEAR ENDING 6/30/2025",
      "TOTAL (MEMO ONLY) COLUMNS 3+4",
    ])
      expect(aliasStage(header)).toBeNull();
  });
});
