// Sacramento's book reader (pipeline/budgets/ca-sacramento/books.ts): the edition in the running
// head, group headings and subtotals, folios, labels ending in a number, the budget year's column
// found in the header, letter-spaced rows, an unlabeled total, and label repairs.
import { describe, expect, it } from "vitest";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import {
  editionOf,
  editionStage,
  pageLabelOf,
  readSchedule,
  scheduleFigure,
  scheduleTable,
  splitLine,
  yearColumn,
  type ScheduleSpec,
} from "../../pipeline/budgets/ca-sacramento/books.ts";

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

const HEADER = [
  "                                                                                                Change",
  "                         FY2023/24       FY2024/25       FY2025/26       FY2025/26       FY2026/27          More/(Less)",
  "                          Actuals         Actuals        Approved        Am ended        Approved        Approved/Am ended",
];

const S1B = [
  "FY2026/27 Approved Budget\u0003",
  "                                           Schedule 1B",
  "                    Current Operations – Appropriations by Department (in 000s)",
  ...HEADER,
  "Mayor Offices",
  "    Mayor/Council                $      8,265    $      9,214    $      9,649    $     11,772    $      8,781 $                (2,991)",
  "    Subtotal Mayor Offices              8,265           9,214           9,649          11,772           8,781                  (2,991)",
  "Operating Offices                     190,000         200,000         210,000         210,000         220,000                  10,000",
  "    Economic Development Department          -               -               -               -          9,149                   9,149",
  "    State Route 160                          1               -               -               -              -                       -",
  "    Cityw ide and Community Support     119,928         130,719         139,025         141,140         162,035                  20,896",
  "    Non-Appropriated                   (22,268)        (20,203)        (26,006)        (26,006)        (26,905)                   (900)",
  "                         Total   $ 1,271,179     $ 1,356,570     $ 1,537,138     $ 1,529,922     $   153,060 $                 69,500",
  "",
  "                                                                156",
].join("\n");

const TITLE = /^Current Operations – Appropriations by Department \(in 000s\)$/;
const START = /^\s*(Actuals|Am ?ended)\s+(Actuals|Am ?ended|Approved)\s/;
const SKIP =
  /^((Mayor Offices|Charter Offices|Operating Offices|Other Offices)( \(continued\))?|Subtotal .*)$/;

const spec = (over: Partial<ScheduleSpec> = {}): ScheduleSpec => ({
  doc: "book",
  pages: [156],
  title: TITLE,
  start: START,
  end: /^Total$/,
  columns: 6,
  skip: SKIP,
  ...over,
});

describe("editions", () => {
  it("maps the edition to a stage and the fiscal year it ends", () => {
    expect(editionStage("FY2026/27 Approved Budget")).toEqual({
      stage: "adopted",
      fiscalYear: 2027,
    });
    expect(editionStage("FY2026/27 Proposed Budget")).toEqual({
      stage: "proposed",
      fiscalYear: 2027,
    });
    expect(() => editionStage("FY2026/28 Approved Budget")).toThrow(/do not follow/);
    expect(() => editionStage("FY2026/27 Amended Budget")).toThrow(/not an edition/);
  });

  it("reads the running head, ignoring a control character after it, and the folio", () => {
    const ctx = context({ 156: S1B });
    expect(editionOf(ctx, "book", 156)).toBe("FY2026/27 Approved Budget");
    expect(pageLabelOf(ctx, "book", 156)).toBe("printed page 156");
    expect(() => editionOf(context({ 1: "Schedule 1B\n12" }), "book", 1)).toThrow(/running head/);
  });
});

describe("rows", () => {
  it("splits figures from the label, dropping a lone dollar sign", () => {
    expect(splitLine("  Mayor/Council   $  8,265  $ (2,991)  -")).toEqual({
      label: "Mayor/Council",
      figures: ["8,265", "(2,991)", "-"],
    });
  });

  it("skips headings and subtotals, keeps a label ending in a number, ends at the total", () => {
    const rows = readSchedule(context({ 156: S1B }), spec());
    expect(rows.map((r) => [r.label, r.skipped])).toEqual([
      ["Mayor/Council", false],
      ["Subtotal Mayor Offices", true],
      ["Operating Offices", true],
      ["Economic Development Department", false],
      ["State Route 160", false],
      ["Cityw ide and Community Support", false],
      ["Non-Appropriated", false],
      ["Total", false],
    ]);
  });

  it("refuses a row with the wrong number of figures", () => {
    const bad = S1B.replace("9,149                   9,149", "9,149");
    expect(() => readSchedule(context({ 156: bad }), spec())).toThrow(/expected 6/);
  });

  it("gives an unlabeled total row the declared label only when declared", () => {
    const page = S1B.replace(
      "                         Total   $ 1,271,179",
      "                                 $ 1,271,179",
    );
    expect(() => readSchedule(context({ 156: page }), spec())).toThrow(/no label/);
    const rows = readSchedule(context({ 156: page }), spec({ unlabeledTotal: "Total" }));
    expect(rows.at(-1)?.label).toBe("Total");
  });

  it("joins a wrapped label only where declared, and applies a declared repair", () => {
    const page = [
      "FY2026/27 Proposed Budget",
      "   Summary of Revenues, Appropriations, & Changes in Fund Balance (in 000s)",
      "        Governm ental** Enterprise   Service  Other Gov't  Gross  Net*",
      "            Funds         Funds       Funds     Funds      Total  Total",
      "Current Resources",
      "    Revenues",
      "         Taxes             $  628,030  $  36,929   -  $  38,374  $703,332 $  703,332",
      "         Licenses",
      "            es, o and",
      "                        es, a d        36,455   135   -   7,500   44,090   44,090",
      "    Total Current Resources            664,485  37,064 -  45,874  747,422  747,422",
    ].join("\n");
    const s2a = spec({
      pages: [145],
      title: /^Summary of Revenues, Appropriations, & Changes in Fund Balance \(in 000s\)$/,
      start: /^\s*Current Resources\b/,
      end: /^Total Current Resources$/,
      skip: /^(Revenues|Current Operations)$/,
      headings: /^(Revenues|Current Operations)$/,
      labelOnly: "wrap",
    });
    const rows = readSchedule(context({ 145: page }), s2a);
    expect(rows.map((r) => r.label)).toEqual([
      "Taxes",
      "Licenses es, o and es, a d",
      "Total Current Resources",
    ]);
    const repaired = readSchedule(context({ 145: page }), {
      ...s2a,
      repairs: [{ page: 145, read: "Licenses es, o and es, a d", printed: "Licenses and Permits" }],
    });
    expect(repaired[1]?.label).toBe("Licenses and Permits");
    expect(() =>
      readSchedule(context({ 145: page }), {
        ...s2a,
        repairs: [{ page: 145, read: "Permits", printed: "Licenses and Permits" }],
      }),
    ).toThrow(/was not used/);
  });
});

describe("the budget year's column", () => {
  it("is found in the header, whatever columns come before it", () => {
    const ctx = context({ 156: S1B });
    const found = yearColumn(ctx, spec(), "FY2026/27", "Approved");
    expect(found.columns).toBe(6);
    expect(found.column.index).toBe(4);
    expect(found.column.label).toBe("FY2026/27 Approved");
    expect(() => yearColumn(ctx, spec(), "FY2026/27", "Proposed")).toThrow(/no single/);

    // Two earlier years only (the FY2023/24 book's Schedule 1C).
    const short = S1B.replace(
      HEADER.slice(1).join("\n"),
      [
        "                         FY2021/22       FY2022/23       FY2023/24          More/(Less)",
        "                          Actuals        Am ended        Approved        Approved/Am ended",
      ].join("\n"),
    );
    const shortFound = yearColumn(context({ 156: short }), spec(), "FY2023/24", "Approved");
    expect(shortFound).toMatchObject({ columns: 4, column: { index: 2 } });
  });

  it("reads a table and its total from that column, in thousands", () => {
    const ctx = context({ 156: S1B });
    const { column, columns } = yearColumn(ctx, spec(), "FY2026/27", "Approved");
    const table = scheduleTable(
      ctx,
      { ...spec(), columns },
      {
        id: "spending-all-funds-by-department",
        measure: "spending",
        scope: "all_funds",
        dimension: "department",
        basisKey: "current-operations",
        precision: 1000,
        scale: 1000,
        title: "Schedule 1B",
        column,
        aliases: { "Cityw ide and Community Support": "Citywide and Community Support" },
      },
    );
    expect(table.lines.map((l) => [l.name, l.original, l.amount])).toEqual([
      ["Mayor/Council", "Mayor/Council", 8_781_000],
      ["Economic Development Department", "Economic Development Department", 9_149_000],
      ["Citywide and Community Support", "Cityw ide and Community Support", 162_035_000],
      ["Non-Appropriated", "Non-Appropriated", -26_905_000],
    ]);
    expect(table.total.amount).toBe(153_060_000);
    expect(table.total.receipt).toMatchObject({
      page: 156,
      pageLabel: "printed page 156",
      row: "Total",
      column: "FY2026/27 Approved",
    });
  });

  it("finds a letter-spaced row and records the label as printed", () => {
    const page = [
      "FY2022/23 Approved Budget",
      "                     Staffing by Fund (in Full-Time Equivalents)",
      "                 FY2019/20   FY2020/21   FY2021/22   FY2021/22   FY2022/23   More/(Less)",
      "                  Actuals     Actuals    Approved    Am ended    Approved   Approved/Am ended",
      "  G o v e rnm e nt a l F unds",
      "       M ayo r/Co uncil       36.00   37.00   32.00   32.00   32.00   -",
      "       S ubt o t a l G e ne ra l F und   3,638.23   3,684.61   2,873.46   2,917.46   2,929.36   11.90",
      "",
      "  101",
    ].join("\n");
    const ctx = context({ 102: page });
    const s1d = spec({
      pages: [102],
      title: /^Staffing by Fund \(in Full-Time Equivalents\)$/i,
      end: /^SubtotalGeneralFund$/,
      skip: /^$/,
      squash: true,
    });
    const { column } = yearColumn(ctx, s1d, "FY2022/23", "Approved");
    const value = scheduleFigure(
      ctx,
      s1d,
      { scale: 1, title: "Schedule 1D", column },
      /^SubtotalGeneralFund$/,
      "Subtotal General Fund",
    );
    expect(value.amount).toBe(2929.36);
    expect(value.receipt).toMatchObject({
      row: "Subtotal General Fund",
      pageLabel: "printed page 101",
    });
  });
});
