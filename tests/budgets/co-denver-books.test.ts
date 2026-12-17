// Denver's book reader (pipeline/budgets/co-denver/books.ts): figures printed against their labels or
// neighbours, FTE runs, stray marker glyphs of the October drafts, headings and wrapped labels,
// rows kept by label, the running footer, and refusals.
import { describe, expect, it } from "vitest";
import {
  bookFigure,
  bookTable,
  cleanLine,
  readRows,
  splitRow,
  type BookTableSpec,
} from "../../pipeline/budgets/co-denver/books.ts";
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

describe("splitRow", () => {
  it("splits figures glued to the label and to each other by their comma groups", () => {
    expect(
      splitRow(
        "    General Fund Total Operations1,627,925,767 1,569,207,795 1,596,922,956",
        "money",
      ),
    ).toEqual({
      label: "General Fund Total Operations",
      figures: ["1,627,925,767", "1,569,207,795", "1,596,922,956"],
    });
    expect(
      splitRow("Property Tax 187,650 193,311186,76986,839 87,075 84,874", "money").figures,
    ).toEqual(["187,650", "193,311", "186,769", "86,839", "87,075", "84,874"]);
    expect(splitRow("Interest Earnings 21,347 21,08021,6660 - -", "money").figures).toEqual([
      "21,347",
      "21,080",
      "21,666",
      "0",
      "-",
      "-",
    ]);
  });

  it("reads dollar signs, parentheses and dashes, doubled dashes included", () => {
    expect(
      splitRow("Total Net Expenditures (All Funds)$5,178,597 $5,674,368 $5,658,218", "money"),
    ).toEqual({
      label: "Total Net Expenditures (All Funds)",
      figures: ["5,178,597", "5,674,368", "5,658,218"],
    });
    expect(splitRow("Unspent Agency Appropriations - (13,250)(15,000)", "money").figures).toEqual([
      "-",
      "(13,250)",
      "(15,000)",
    ]);
    expect(
      splitRow("Sales and Use Taxes -- - 1,249,711 1,337,890 1,384,925", "money").figures,
    ).toEqual(["-", "-", "-", "1,249,711", "1,337,890", "1,384,925"]);
  });

  it("keeps a hyphen or number inside the label", () => {
    expect(
      splitRow("Transfer to CIF - Infrastructure Repl 3,040,085 - 3,040,085", "money"),
    ).toEqual({
      label: "Transfer to CIF - Infrastructure Repl",
      figures: ["3,040,085", "-", "3,040,085"],
    });
    expect(
      splitRow(
        "911 Emergency Communications 48.660.00 48.66 48.660.0048.66 47.660.00 47.66 (1.00)0.00 (1.00)",
        "fte",
      ),
    ).toEqual({
      label: "911 Emergency Communications",
      figures: [
        "48.66",
        "0.00",
        "48.66",
        "48.66",
        "0.00",
        "48.66",
        "47.66",
        "0.00",
        "47.66",
        "(1.00)",
        "0.00",
        "(1.00)",
      ],
    });
  });

  it("splits FTE runs by their two decimals", () => {
    expect(
      splitRow(
        "  Total Citywide Personnel (All Funds)13,882.791,012.61 14,895.40 13,076.87860.3913,937.26 13,067.94304.08 13,372.02 (8.93)(556.31)(565.24)",
        "fte",
      ).figures,
    ).toEqual([
      "13,882.79",
      "1,012.61",
      "14,895.40",
      "13,076.87",
      "860.39",
      "13,937.26",
      "13,067.94",
      "304.08",
      "13,372.02",
      "(8.93)",
      "(556.31)",
      "(565.24)",
    ]);
  });
});

describe("cleanLine", () => {
  it("drops the October drafts' marker glyphs between columns and at the start of a line", () => {
    expect(
      cleanLine(
        "nGeneral Government                                       o   $295,040        p     $307,918         q       $304,149",
      ),
    ).toBe("General Government $295,040 $307,918 $304,149");
    expect(
      cleanLine(
        "~                                              Total       $1,663,272        ﾀ   $1,666,176         ﾁ     $1,683,658",
      ),
    ).toBe("Total $1,663,272 $1,666,176 $1,683,658");
    expect(cleanLine("DCR Elections Division 29.00 36.00 65.00 � (36.00)")).toBe(
      "DCR Elections Division 29.00 36.00 65.00 (36.00)",
    );
  });

  it("keeps ampersands, apostrophes and capitals", () => {
    expect(cleanLine("Licenses & Permits 55,175")).toBe("Licenses & Permits 55,175");
    expect(cleanLine("Mayor’s Office 12.00")).toBe("Mayor’s Office 12.00");
    expect(cleanLine("A 1")).toBe("A 1");
  });
});

const FOOTER = "2027 Proposed Budget";
const EXHIBIT2 = [
  "Budget Summary - Exhibit 2",
  "                                                    2025            2026         2027",
  "($ in Thousands)                                  Actual     Estimated       Budget",
  "General Fund",
  "General Administration                           64,675 57,803 60,363",
  "Parks, Recreation, and",
  "Culturals                                       150,668 138,439 140,965",
  "                 General Fund Total Operations$215,343 $196,242 $201,328",
  "General Contingency                              - 33,476 34,601",
  "                                General Fund Total$215,343 $229,718 $235,929",
  "Debt Service Funds",
  "General Obligation Bonds                         164,715 165,408 162,103",
  "                         Total Debt Service Funds$164,715 $165,408 $162,103",
  "",
  "                                  57                     2027 Proposed Budget",
].join("\n");

const HEADINGS = /^(General Fund|Debt Service Funds)$/;

function spec(over: Partial<BookTableSpec> = {}): BookTableSpec {
  return {
    id: "t",
    measure: "spending",
    scope: "general_fund",
    dimension: "department",
    basisKey: "b",
    precision: 1000,
    scale: 1000,
    doc: "book",
    title: "Exhibit 2",
    pages: [57],
    rows: {
      start: /^\(\$ in Thousands\) Actual Estimated Budget$/,
      end: /^General Fund Total$/,
      columns: 3,
      mode: "money",
      headings: HEADINGS,
    },
    notLines: /^General Fund Total Operations$/,
    column: 2,
    columnLabel: "2027 Budget",
    footer: FOOTER,
    ...over,
  };
}

describe("readRows and bookTable", () => {
  it("drops headings, joins wrapped labels, leaves out subtotals and dashes, scales thousands", () => {
    const table = bookTable(context({ 57: EXHIBIT2 }), spec());
    expect(table.lines.map((l) => [l.original, l.amount])).toEqual([
      ["General Administration", 60_363_000],
      ["Parks, Recreation, and Culturals", 140_965_000],
      ["General Contingency", 34_601_000],
    ]);
    expect(table.total.amount).toBe(235_929_000);
    expect(table.total.receipt).toMatchObject({
      page: 57,
      pageLabel: "printed page 57",
      row: "General Fund Total",
      column: "2027 Budget",
    });
  });

  it("with keep, reads only the named rows and the total", () => {
    const rows = readRows(
      context({ 57: EXHIBIT2 }),
      "book",
      [57],
      {
        start: /^\(\$ in Thousands\) Actual Estimated Budget$/,
        end: /^Total Debt Service Funds$/,
        columns: 3,
        mode: "money",
        headings: HEADINGS,
        keep: /^General Fund Total$/,
      },
      FOOTER,
    );
    expect(rows.map((r) => r.label)).toEqual(["General Fund Total", "Total Debt Service Funds"]);
  });

  it("reads one row's figure with its receipt", () => {
    const value = bookFigure(context({ 57: EXHIBIT2 }), spec(), /^General Administration$/);
    expect(value.amount).toBe(60_363_000);
    expect(value.receipt.row).toBe("General Administration");
  });

  it("refuses a page without the edition's footer, a short row and a missing total", () => {
    const ctx = context({ 57: EXHIBIT2.replace("2027 Proposed Budget", "2026 Proposed Budget") });
    expect(() => bookTable(ctx, spec())).toThrow(/does not print "2027 Proposed Budget"/);
    const short = EXHIBIT2.replace("64,675 57,803 60,363", "57,803 60,363");
    expect(() => bookTable(context({ 57: short }), spec())).toThrow(/has 2 figures, expected 3/);
    const noTotal = EXHIBIT2.replace("General Fund Total$", "Fund Total$");
    expect(() => bookTable(context({ 57: noTotal }), spec())).toThrow(/total row .* not found/);
  });

  it("refuses a label that still carries a stray glyph", () => {
    const bad = EXHIBIT2.replace("General Administration ", "^General Administration ");
    expect(() => bookTable(context({ 57: bad }), spec())).toThrow(/stray text-layer glyphs/);
  });

  it("passes over unlabeled rows of zeros and the sideways pages' title", () => {
    const fte = [
      "Agency/Department Perm Temp Total Perm Temp Total Perm Temp Total Perm Temp Total",
      "City Attorney 157.388.73 166.11 127.814.44132.25 138.812.00 140.81 11.00 (2.44)8.56",
      "                  0.000.00 0.00 0.000.000.00 0.000.00 0.00 0.00 0.00 0.00",
      "Personnel Comparison",
      "64",
      "2027 Proposed Budget",
      "        General Administration157.388.73 166.11 127.814.44132.25 138.812.00 140.81 11.00 (2.44)8.56",
      "        Total General Fund157.388.73 166.11 127.814.44132.25 138.812.00 140.81 11.00 (2.44)8.56",
    ].join("\n");
    const rows = readRows(
      context({ 64: fte }),
      "book",
      [64],
      {
        start: /^Agency\/Department Perm/,
        end: /^Total General Fund$/,
        columns: 12,
        mode: "fte",
        skip: /^Personnel Comparison$/,
        keep: /^General Administration$/,
      },
      FOOTER,
    );
    expect(rows.map((r) => [r.label, r.figures[8]])).toEqual([
      ["General Administration", "140.81"],
      ["Total General Fund", "140.81"],
    ]);
  });
});
