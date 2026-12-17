// San Diego's book reader (pipeline/budgets/ca-san-diego/books.ts): wrapped labels with the figures on
// the first, middle or last line, fund-type headings and subtotals, untitled continuation pages,
// blank cells in the Draft Budget, percent signs printed apart, folios and edition footers; and its
// stage alias (sandiego/aliases.ts).
import { describe, expect, it } from "vitest";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";
import {
  budgetColumn,
  editionStage,
  footerOf,
  pageLabelOf,
  placeFigures,
  readSchedule,
  scheduleTable,
  splitLine,
  words,
  type ScheduleSpec,
} from "../../pipeline/budgets/ca-san-diego/books.ts";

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

const FOOTER = (folio: number, edition: string) => [
  "",
  `                                   - ${folio} -                                 City of San Diego`,
  `                                                                    ${edition}`,
];

const TABLE_1 = [
  "                                                            Citywide Budget Overview",
  "    Table 1 - Change in Total City Expenditures from Fiscal Years 2025 - 2027 by",
  "                                 Fund Type/Program",
  "                                                     FY 2026             FY 2027         FY 2026 –",
  "                                    FY 2025         Adopted             Adopted           FY 2027      Percent",
  "Fund Type                           Actuals          Budget              Budget           Change       Change",
  "General Fund              $   2,176,546,411 $   2,167,433,989   $   2,256,647,832 $     89,213,843        4.1%",
  "",
  "Internal Service Funds          196,250,575       234,144,403        225,696,347        (8,448,056)      (3.6%)",
  "Capital Improvements",
  "                               1,145,091,106      843,743,919        858,083,119        14,339,200        1.7%",
  "Program",
  "Total                     $   3,517,887,992 $   3,245,322,311 $   3,340,427,298 $   95,104,987         2.9%",
  ...FOOTER(22, "Fiscal Year 2027 Adopted Budget"),
].join("\n");

const T1_SPEC: ScheduleSpec = {
  doc: "book",
  pages: [31],
  title: /^\s*Table 1\s*[-–:]\s*Change in Total City Expenditures/,
  header: /^\s*Fund Type\s+.*Change\s*$/,
  end: /^Total$/,
  columns: 5,
};

const HEADINGS = /^(General Fund|Special Revenue Funds|Enterprise Funds|Other Funds)$/;
const SUBTOTAL =
  /^((General Fund|Special Revenue Funds|Enterprise Funds|Other Funds) Total|Total (General Fund|Special Revenue Funds|Enterprise Funds|Other Funds))$/;

const SCHEDULE_IV_1 = [
  "                                Financial Summary and Schedules",
  "                         Schedule IV - Summary of FTE Positions by Fund",
  "                                                                FY 2019          FY 2020               FY 2021",
  "Fund Type/Title                                                  Actual   Adopted Budget        Adopted Budget",
  "",
  "General Fund",
  " General Fund                                                  7,614.12         7,727.86                 7,640.02",
  "Total General Fund                                             7,614.12         7,727.86                 7,640.02",
  "",
  "Special Revenue Funds",
  " Engineering & Capital Projects Fund                            774.75            825.50                   825.50",
  " Fire/Emergency Medical Services Transport Program",
  "                                                                 17.00             15.00                    15.00",
  " Fund",
  " Maintenance Assessment District (MAD)",
  "                                                                 25.00             24.50                    24.50",
  " Management Fund",
  "Total Special Revenue Funds                                       816.75            865.00                   865.00",
  ...FOOTER(164, "Fiscal Year 2021 Adopted Budget"),
].join("\n");

// The continuation page prints neither the title nor the column header.
const SCHEDULE_IV_2 = [
  "                                          Financial Summary and Schedules",
  "",
  "Other Funds",
  " City Employee's Retirement System Fund                   63.00          63.00                    63.00",
  "Total Other Funds                                         63.00          63.00                    63.00",
  "",
  "",
  "Total Budget FTE Positions                              8,493.87      8,655.86                 8,568.02",
  ...FOOTER(165, "Fiscal Year 2021 Adopted Budget"),
].join("\n");

const S4_SPEC: ScheduleSpec = {
  doc: "book",
  pages: [182, 183],
  title: /^\s*Schedule IV\s*[-–]\s*Summary of (Budgeted )?FTE( Positions)? by Fund\s*$/,
  header: /^\s*(Department|Fund Type\/Title)\s+.*Budget\s*$/,
  end: /^Total Budget(ed)? FTE Positions$/,
  columns: 3,
  headings: HEADINGS,
};

describe("San Diego's book reader", () => {
  it("reads the edition's stage from the footer's wording, never a column", () => {
    expect(editionStage("Fiscal Year 2027 Draft Budget")).toEqual({
      stage: "proposed",
      fiscalYear: 2027,
    });
    expect(editionStage("Fiscal Year 2022 Proposed Budget").stage).toBe("proposed");
    expect(editionStage("Fiscal Year 2027 Adopted Budget").stage).toBe("adopted");
    expect(() => editionStage("Fiscal Year 2027 Final Budget")).toThrow();
    expect(() => editionStage("FY 2027 Adopted Budget")).toThrow();
  });

  it("splits words, dropping a lone $ and joining a % printed apart", () => {
    expect(words("Property Tax   $      570.6 $   601.9   38.9 %")).toEqual([
      "Property",
      "Tax",
      "570.6",
      "601.9",
      "38.9%",
    ]);
    expect(
      splitLine("Internal Service Funds   196,250,575   (8,448,056)   (3.6%)").figures,
    ).toEqual(["196,250,575", "(8,448,056)", "(3.6%)"]);
  });

  it("places the figures of a row with blank cells by column edge", () => {
    // "Government Affairs  7.00  -": the dash stands for the blank cells to its right.
    expect(placeFigures(["7.00", "-"], [60, 64], [60, 81, 104], "x")).toEqual(["7.00", "-", "-"]);
    // "Fleet Operations & Energy  3.30": only the budget year's cell is printed.
    expect(placeFigures(["3.30"], [104], [60, 81, 104], "x")).toEqual(["-", "-", "3.30"]);
    expect(() => placeFigures(["3.30"], [95], [60, 81, 104], "x")).toThrow(/line up/);
  });

  it("joins a label wrapped around its figures and reads Table 1", () => {
    const ctx = context({ 31: TABLE_1 });
    const rows = readSchedule(ctx, T1_SPEC);
    expect(rows.map((r) => r.label)).toEqual([
      "General Fund",
      "Internal Service Funds",
      "Capital Improvements Program",
      "Total",
    ]);
    expect(rows[2]?.figures[2]).toBe("858,083,119");
    expect(pageLabelOf(ctx, "book", 31)).toBe("printed page 22");
    expect(footerOf(ctx, "book", 31)).toBe("Fiscal Year 2027 Adopted Budget");
  });

  it("reads a schedule over a continuation page, with headings, subtotals and wrapped labels", () => {
    const ctx = context({ 182: SCHEDULE_IV_1, 183: SCHEDULE_IV_2 });
    const column = budgetColumn(ctx, S4_SPEC, "Fiscal Year 2021 Adopted Budget");
    expect(column).toBe("Fiscal Year 2021 Adopted Budget: FY 2021 Adopted Budget");
    const table = scheduleTable(ctx, S4_SPEC, {
      id: "positions-all-funds-by-fund",
      measure: "positions",
      scope: "all_funds",
      dimension: "fund",
      basisKey: "fte",
      precision: 0.01,
      title: "Schedule IV - Summary of FTE Positions by Fund",
      column,
      index: 2,
      subtotal: SUBTOTAL,
    });
    expect(table.lines.map((l) => [l.original, l.amount, l.receipt.page])).toEqual([
      ["General Fund", 7640.02, 182],
      ["Engineering & Capital Projects Fund", 825.5, 182],
      ["Fire/Emergency Medical Services Transport Program Fund", 15, 182],
      ["Maintenance Assessment District (MAD) Management Fund", 24.5, 182],
      ["City Employee's Retirement System Fund", 63, 183],
    ]);
    expect(table.total.amount).toBe(8568.02);
    expect(table.total.receipt.pageLabel).toBe("printed page 165");
  });

  it("refuses a page whose footer names another edition unless declared, and checks the header", () => {
    const ctx = context({ 182: SCHEDULE_IV_1, 183: SCHEDULE_IV_2 });
    expect(() => budgetColumn(ctx, S4_SPEC, "Fiscal Year 2021 Proposed Budget")).toThrow(/footer/);
    const misprinted = context({
      182: SCHEDULE_IV_1.replace(
        "                    Fiscal Year 2021 Adopted Budget",
        "                    Fiscal Year 2021 Proposed Budget",
      ),
      183: SCHEDULE_IV_2,
    });
    expect(() => budgetColumn(misprinted, S4_SPEC, "Fiscal Year 2021 Adopted Budget")).toThrow(
      /footer/,
    );
    expect(
      budgetColumn(misprinted, S4_SPEC, "Fiscal Year 2021 Adopted Budget", [
        { pages: [182], footer: "Fiscal Year 2021 Proposed Budget", reason: "test" },
      ]),
    ).toBe("Fiscal Year 2021 Adopted Budget: FY 2021 Adopted Budget");
  });

  it("stops on a row with too many figures or a label left over", () => {
    const extra = TABLE_1.replace("4.1%", "4.1% 7");
    expect(() => readSchedule(context({ 31: extra }), T1_SPEC)).toThrow(/figures, expected 5/);
    const noTotal = TABLE_1.replace(/^Total .*$/m, "Grand total of nothing");
    expect(() => readSchedule(context({ 31: noTotal }), T1_SPEC)).toThrow();
  });
});

describe("San Diego's stage alias", () => {
  it("reads the Draft Budget's budget-year column as proposed", () => {
    expect(aliasStage("Fiscal Year 2027 Draft Budget: FY 2027 Draft Budget")).toBe("proposed");
    expect(aliasStage("Fiscal Year 2026 Draft Budget: FY 2026 Draft Budget")).toBe("proposed");
  });

  it("does not match other years, other editions or a bare header", () => {
    expect(aliasStage("Fiscal Year 2027 Draft Budget: FY 2026 Draft Budget")).toBeNull();
    expect(aliasStage("Fiscal Year 2027 Draft Budget: FY 2026 Adopted Budget")).toBeNull();
    expect(aliasStage("Fiscal Year 2027 Adopted Budget: FY 2027 Adopted Budget")).toBeNull();
    expect(aliasStage("FY 2027 Draft Budget")).toBeNull();
    expect(aliasStage("Draft Budget")).toBeNull();
  });
});
