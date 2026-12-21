// Boston's book readers (pipeline/budgets/ma-boston/books.ts): zero-width characters, drop capitals,
// footnote markers, labels printed below their figures, labels continued from the row above, and
// the department table read by word position (centred and wrapped labels, rows split over two
// lines, dashes, broken figures, refusals).
import { describe, expect, it } from "vitest";
import {
  cleanPageText,
  departmentRows,
  quotedBookEvent,
  readSummaryRows,
  rowFigure,
  type DepartmentPageBounds,
} from "../../pipeline/budgets/ma-boston/books.ts";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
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

const Z = "\u200b";

describe("cleanPageText", () => {
  it("removes zero-width characters and nothing else", () => {
    expect(cleanPageText(`${Z}Property Tax${Z}   ${Z}3,649.4${Z}`)).toBe("Property Tax   3,649.4");
  });
});

describe("readSummaryRows", () => {
  const spec = {
    start: /^\s*EXPENDITURES\s*$/,
    end: /^Total Expenditures$/,
    columns: 4,
    skipLabels: /^Total Appropriations$/,
  };

  it("reads a drop capital printed below its label, and a footnote marker", () => {
    const text = [
      "  EXPENDITURES",
      `  ${Z}City Appropriations (2)${Z}      1,720.8    1,923.6   1,864.4   1,844.2`,
      "   oston Public Health Commission",
      "  B                                   131.6      140.3     145.9     148.4",
      "  (2)",
      "        Total Appropriations        1,852.4    2,063.9   2,010.3   1,992.6",
      "        Total Expenditures          1,852.4    2,063.9   2,010.3   1,992.6",
    ].join("\n");
    const rows = readSummaryRows(text, spec);
    expect(rows.map((r) => r.label)).toEqual([
      "City Appropriations (2)",
      "Boston Public Health Commission",
      "Total Expenditures",
    ]);
    expect(rows[1]?.figures).toEqual(["131.6", "140.3", "145.9", "148.4"]);
  });

  it("takes a label from the line below its figures when asked", () => {
    const text = [
      "EXPENDITURES",
      "        1,494.3     1,539.9     1,644.2     1,739.1",
      "City Appropriations (2)",
      "          114.8       120.8       130.3       140.1",
      "Boston Public Health Commission (2)",
      "        1,609.1     1,660.7     1,774.5     1,879.2",
      "                 Total Expenditures",
    ].join("\n");
    const rows = readSummaryRows(text, { ...spec, labelBelow: true });
    expect(rows.map((r) => r.label)).toEqual([
      "City Appropriations (2)",
      "Boston Public Health Commission (2)",
      "Total Expenditures",
    ]);
  });

  it("joins a label line that continues the row above", () => {
    const text = [
      "          ($M)     ($M)      ($M)     (%)      Budget",
      "       Departmental",
      "      Revenues (incl.        $447     $467      $20      4.4%      9.7%",
      "   interest on City funds)",
      "          Excises            $273      $312     $38     14.1%      6.4%",
      "       Revenue Total         $720      $779     $58      8.1%     16.1%",
    ].join("\n");
    const rows = readSummaryRows(text, {
      start: /^\s*\(\$M\)/,
      end: /^Revenue Total$/,
      columns: 5,
      continuesAbove: /^interest on City funds\)$/,
    });
    expect(rows.map((r) => r.label)).toEqual([
      "Departmental Revenues (incl. interest on City funds)",
      "Excises",
      "Revenue Total",
    ]);
    expect(rows[1]?.figures).toEqual(["273", "312", "38", "14.1%", "6.4%"]);
  });

  it("refuses a row with the wrong number of figures and a missing total", () => {
    expect(() => readSummaryRows("EXPENDITURES\nPensions  1.0  2.0  3.0", spec)).toThrow(
      /has 3 figures, expected 4/,
    );
    expect(() => readSummaryRows("EXPENDITURES\nPensions  1.0  2.0  3.0  4.0", spec)).toThrow(
      /total row/,
    );
  });
});

describe("rowFigure and quotedBookEvent", () => {
  const ctx = context({
    3: `${Z}GRAND TOTAL${Z}   4,469,044,320   4,759,402,770   4,913,005,300   ${Z}4,942,387,983${Z}\n${Z}April 8th, 2026 –The Mayor${Z} submitted the`,
  });

  it("reads the one matching line's figure", () => {
    const v = rowFigure(ctx, {
      doc: "rev",
      page: 3,
      pageLabel: "p",
      table: "t",
      row: "GRAND TOTAL",
      column: "FY27 Budget",
      match: /^GRAND TOTAL$/,
      columns: 4,
      index: 3,
    });
    expect(v.amount).toBe(4_942_387_983);
  });

  it("finds a quote once zero-width characters are removed", () => {
    const e = quotedBookEvent(ctx, {
      kind: "proposed_filed",
      date: "2026-04-08",
      label: "filed",
      status: "held",
      receipt: {
        doc: "exec",
        page: 3,
        pageLabel: "p",
        table: "t",
        row: null,
        column: null,
        quote: "April 8th, 2026 –The Mayor submitted the",
      },
    });
    expect(e.date).toBe("2026-04-08");
    expect(() =>
      quotedBookEvent(ctx, { ...e, receipt: { ...e.receipt, quote: "June 10th" } }),
    ).toThrow(/quote not found/);
  });
});

// Words as words.py gives them: [x0, x1, top, bottom, text].
type W = [number, number, number, number, string];
const EDGES = [318, 389, 454, 521, 584];

function figures(top: number, cells: (string | null)[]): W[] {
  return cells.flatMap((c, i): W[] =>
    c === null ? [] : [[itemAt(EDGES, i) - 6 * c.length, itemAt(EDGES, i), top, top + 8, c]],
  );
}
function label(top: number, text: string, x = 150): W[] {
  return text.split(" ").map((t, i): W => [x + i * 30, x + i * 30 + 25, top, top + 8, t]);
}
const header: W[] = [
  [58, 90, 60, 68, "CABINET"],
  [148, 200, 60, 68, "DEPARTMENT"],
  [470, 500, 60, 68, "FY27"],
];
const bounds: DepartmentPageBounds = { page: 1, pageLabel: "p1", bottom: 700 };
const spec = { columns: 5, read: 3, mergeSplitRows: true };

describe("departmentRows", () => {
  it("gives each label line to the nearest row, and joins a row split over two lines", () => {
    const words: W[] = [
      ...header,
      ...label(85, "Office of Language"),
      ...label(95, "Communications"),
      ...figures(95, ["2,177,508", "2,159,638", "2,160,042", "2,058,343", "(101,699)"]),
      ...label(105, "Access"),
      ...label(118, "Mayor's Office of"),
      ...figures(123, ["54,328,014", "56,923,561", "54,468,982", "52,311,197", null]),
      ...label(128, "Housing"),
      ...figures(127.5, [null, null, null, null, "(2,157,785)"]),
      ...label(150, "GRAND TOTAL", 210),
      ...figures(150, ["56,505,522", "59,083,199", "56,629,024", "54,369,540", "(2,259,484)"]),
      ...label(60, "Cabinet words are left of the column", 20),
    ];
    const rows = departmentRows(words, bounds, spec);
    expect(rows.map((r) => r.label)).toEqual([
      "Office of Language Communications Access",
      "Mayor's Office of Housing",
      "GRAND TOTAL",
    ]);
    expect(rows[1]?.figures).toEqual([
      "54,328,014",
      "56,923,561",
      "54,468,982",
      "52,311,197",
      "(2,157,785)",
    ]);
  });

  it("puts a blank cell and a dash in their columns", () => {
    const words: W[] = [
      ...header,
      ...label(85, "Office of Diversity"),
      ...figures(85, ["0", "0", "354,667", null, "-354,667"]),
      ...label(95, "Housing Accelerator"),
      ...figures(95, ["0", "110,000,000", null, null, "0"]),
      [450, 453, 95, 103, "-"],
      ...label(105, "Law Department"),
      ...figures(105, ["1", "2", "3", "4", "1"]),
    ];
    const rows = departmentRows(words, bounds, { ...spec, mergeSplitRows: false });
    expect(rows[0]?.figures).toEqual(["0", "0", "354,667", "-", "-354,667"]);
    expect(rows[1]?.figures).toEqual(["0", "110,000,000", "-", "-", "0"]);
  });

  it("wraps labels below their row when asked, and reads an unlabeled subtotal", () => {
    const words: W[] = [
      ...header,
      ...label(85, "Office of Police Accountability &"),
      ...figures(85, [null, null, null, "1,300,500", "1,300,500"]),
      ...label(92.5, "Transparency"),
      ...figures(92.5, ["0", "0", "0", null, null]),
      ...figures(100, ["0", "0", "0", "1,300,500", "1,300,500"]),
    ];
    const rows = departmentRows(words, bounds, {
      ...spec,
      wrapBelow: true,
      unlabeledSubtotals: true,
    });
    expect(rows.map((r) => r.label)).toEqual([
      "Office of Police Accountability & Transparency",
      "Total",
    ]);
    expect(() => departmentRows(words, bounds, { ...spec, wrapBelow: true })).toThrow(
      /has no label/,
    );
  });

  it("refuses a label as near two rows, and a broken figure in the column read", () => {
    const ambiguous: W[] = [
      ...header,
      ...label(85, "One"),
      ...figures(85, ["1", "2", "3", "4", "1"]),
      ...label(95, "Between"),
      ...label(105, "Two"),
      ...figures(105, ["1", "2", "3", "4", "1"]),
    ];
    expect(() => departmentRows(ambiguous, bounds, spec)).toThrow(/about as near two rows/);
    const broken: W[] = [
      ...header,
      ...label(85, "Fire Department"),
      ...figures(85, ["1", "2", "3", "4", "1"]),
      ...label(95, "Police Department"),
      ...figures(95, ["1", "2", "3", null, "1"]),
      [488, 492, 95, 103, "4"],
      [492, 521, 95, 103, ",697,853"],
    ];
    expect(() => departmentRows(broken, bounds, spec)).toThrow(/broken figure in the column read/);
  });

  it("needs a header line or explicit bounds", () => {
    const words: W[] = [...label(85, "Fire"), ...figures(85, ["1", "2", "3", "4", "1"])];
    expect(() => departmentRows(words, bounds, spec)).toThrow(/no header line/);
    expect(
      departmentRows(words, { ...bounds, top: 50, deptX: 140 }, spec).map((r) => r.label),
    ).toEqual(["Fire"]);
  });
});
