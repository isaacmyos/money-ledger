// Texas's Legislative Budget Board readers (pipeline/budgets/tx/lbb.ts), on page text laid out the
// way pdftotext -layout prints the Fiscal Size-up's Appendix B: four figures per row, labels that
// wrap onto an indented second line, group headings, nested subtotals, interagency contracts that
// the article total subtracts, and notes after the table.
import { describe, expect, it } from "vitest";
import type { BudgetTable } from "../../schema/budgets.ts";
import {
  appendixAgencyTable,
  expandLigatures,
  joinSplitFigures,
  readAppendixFigure,
  readAppendixPage,
  rowFigure,
  splitLine,
  summaryTable,
} from "../../pipeline/budgets/tx/lbb.ts";
import { recordEntry } from "../../shared/must.ts";
import { fakeContext } from "../support/budget-context.ts";

const HEAD = (article: string, heading: string) => [
  "APPENDIX B – SUMMARY OF STATE BUDGET BY FISCAL YEAR",
  "",
  "FIGURE B1 (CONTINUED)",
  heading,
  "                                         EXPENDED        BUDGETED     APPROPRIATED    APPROPRIATED",
  `${article.padEnd(40)}   2024            2025            2026            2027`,
];

const row = (label: string, ...figures: string[]) =>
  `${label.padEnd(44)}${figures.map((f) => f.padStart(14)).join("  ")}`;

const PAGES: Record<number, string> = {
  1: [
    "ALL FUNDS",
    "FIGURE B1",
    "ALL FUNDS – STATEWIDE SUMMARY",
    "                                         EXPENDED        BUDGETED     APPROPRIATED    APPROPRIATED",
    " FUNCTION                                   2024            2025            2026            2027",
    row(" Article I – General Government", "$100", "$110", "$95", "$90"),
    row(" Article III – Agencies of Education", "$200", "$210", "$220", "$230"),
    "   Public Education                         $150            $160            $170            $180",
    row(" Article XII – American Rescue Plan Act of 2021", "$0", "$0", "$13", "$0"),
    row(" Total, All Functions", "$300", "$320", "$328", "$320"),
    " N       :",
    " (1)  Appropriated 2026 and 2027 amounts incorporate certain appropriation adjustments.",
  ].join("\n"),
  2: [
    ...HEAD("ARTICLE I – GENERAL GOVERNMENT", "ALL FUNDS – GENERAL GOVERNMENT"),
    row("Oﬃce of the Attorney General", "$60", "$70", "$55", "$50"),
    row("Trusteed Programs within the Oﬃce", "$30", "$5,37 6", "$30", "$28"),
    "  of the Governor",
    row("Subtotal, General Government", "$90", "$5,446", "$85", "$78"),
    row("Retirement and Group Insurance", "$15", "$15", "$15", "$17"),
    row("Subtotal, Employee Benefits", "$15", "$15", "$15", "$17"),
    row("Less Interagency Contracts", "$5", "$5,351", "$5", "$5"),
    row("Total, Article I – General Government", "$100", "$110", "$95", "$90"),
    "N       :",
    "(1)   Budgeted 2025 incorporates appropriation adjustments.",
    "S         : Legislative Budget Board.",
  ].join("\n"),
  3: [
    ...HEAD("ARTICLE III – AGENCIES OF EDUCATION", "ALL FUNDS – AGENCIES OF EDUCATION"),
    "Public Education",
    row(" Texas Education Agency", "$150", "$160", "$170", "$180"),
    "Employee Benefits",
    row(" Retirement and Group Insurance", "$50", "$50", "$50", "$50"),
    "LEGISLATIVE BUDGET BOARD STAFF – ID: 9046        FISCAL SIZE-UP 2026–27 BIENNIUM      559",
  ].join("\n"),
  4: [
    ...HEAD("ARTICLE III – AGENCIES OF EDUCATION", "ALL FUNDS – AGENCIES OF EDUCATION"),
    row(" Lease Payments", "$0", "$0", "$0", "$0"),
    row("Total, Article III – Agencies of Education", "$200", "$210", "$220", "$230"),
    "N       :",
  ].join("\n"),
  5: [
    ...HEAD("ARTICLE XII – ARPA", "ALL FUNDS – AMERICAN RESCUE PLAN ACT (ARPA) OF 2021"),
    row(" Oﬃce of the Attorney General", "$0", "$0", "$13", "$0"),
    row(" Total, Article XII – ARPA", "$0", "$0", "$13", "$0"),
  ].join("\n"),
  6: [
    "                              RECAPITULATION - ALL ARTICLES",
    "Number of Full-Time-Equivalents (FTE) -",
    "  Appropriated Funds                                  239,550.0             241,034.3",
  ].join("\n"),
};

const ctx = fakeContext({
  pageText: (_doc: string, page: number) => {
    const text = PAGES[page];
    if (text === undefined) throw new Error(`no page ${page}`);
    return text;
  },
});

const meta = {
  measure: "spending",
  scope: "all_funds",
  dimension: "category",
  basisKey: "lbb-all-funds",
  precision: 1,
  doc: "fsu",
} as const;

function summary(column: number): BudgetTable {
  return summaryTable(ctx, {
    ...meta,
    id: "by-article",
    page: 1,
    pageLabel: "printed page 555",
    title: "FIGURE B1, ALL FUNDS – STATEWIDE SUMMARY",
    start: /^\s*FUNCTION\s+20\d\d\s/,
    end: /^Total, All Functions$/,
    skip: /^\s+(Public|Higher) Education\b/,
    columns: 4,
    column,
    columnLabel: `APPROPRIATED ${2024 + column}`,
  });
}

const FIGURE = {
  doc: "fsu",
  pages: [2, 3, 4, 5].map((page) => ({ page, pageLabel: `printed page ${page + 554}` })),
  columns: 4,
};

describe("figures", () => {
  it("rejoins a figure split inside a digit group", () => {
    expect(joinSplitFigures(["$5,37", "6,191", "$5,574,095"])).toEqual([
      "$5,376,191",
      "$5,574,095",
    ]);
    expect(joinSplitFigures(["$12", "6,191"])).toEqual(["$12", "6,191"]);
  });

  it("takes at most the expected number of figures, so a label keeps its year", () => {
    expect(splitLine("Article XII – Act of 2021   $0   $0  $13  $0", 4)).toEqual({
      label: "Article XII – Act of 2021",
      figures: ["$0", "$0", "$13", "$0"],
    });
    expect(splitLine("Fort Bend   ($243,147)   $344,297").figures).toEqual([
      "($243,147)",
      "$344,297",
    ]);
  });

  it("expands the typeface's ligatures", () => {
    expect(expandLigatures("Oﬃce of the Governor")).toBe("Office of the Governor");
  });
});

describe("statewide summary", () => {
  it("reads the article rows, skips the education sub-rows and drops zeros", () => {
    const t = summary(2);
    expect(t.lines.map((l) => [l.original, l.amount])).toEqual([
      ["Article I – General Government", 95],
      ["Article III – Agencies of Education", 220],
      ["Article XII – American Rescue Plan Act of 2021", 13],
    ]);
    expect(t.total.amount).toBe(328);
    expect(t.total.receipt.row).toBe("Total, All Functions");
  });
});

describe("Appendix B article pages", () => {
  it("joins wrapped labels, passes over headings and stops at the notes", () => {
    const rows = readAppendixPage(recordEntry(PAGES, 2), { page: 2, pageLabel: "p", columns: 4 });
    expect(rows.map((r) => r.label)).toEqual([
      "Oﬃce of the Attorney General",
      "Trusteed Programs within the Oﬃce of the Governor",
      "Subtotal, General Government",
      "Retirement and Group Insurance",
      "Subtotal, Employee Benefits",
      "Less Interagency Contracts",
      "Total, Article I – General Government",
    ]);
    expect(rows[1]?.figures).toEqual(["$30", "$5,376", "$30", "$28"]);
    expect(rows[0]?.table).toBe("FIGURE B1 (CONTINUED), ALL FUNDS – GENERAL GOVERNMENT");
    const edu = readAppendixPage(recordEntry(PAGES, 3), { page: 3, pageLabel: "p", columns: 4 });
    expect(edu.map((r) => r.label)).toEqual([
      "Texas Education Agency",
      "Retirement and Group Insurance",
    ]);
  });

  it("checks each article's lines, less interagency contracts, against its total", () => {
    const articles = readAppendixFigure(ctx, FIGURE);
    expect(articles.map((a) => [a.article, a.rows.length])).toEqual([
      ["ARTICLE I – GENERAL GOVERNMENT", 4],
      ["ARTICLE III – AGENCIES OF EDUCATION", 3],
      ["ARTICLE XII – ARPA", 1],
    ]);
    const original = recordEntry(PAGES, 2);
    PAGES[2] = original.replace("$55 ", "$65 ");
    try {
      expect(() => readAppendixFigure(ctx, FIGURE)).toThrow(/lines add to/);
    } finally {
      PAGES[2] = original;
    }
  });

  it("builds the statewide table by agency, with articles named on repeated lines", () => {
    const t = appendixAgencyTable(ctx, {
      ...meta,
      id: "by-agency",
      dimension: "department",
      title: "by agency",
      figure: FIGURE,
      column: 2,
      columnLabel: "APPROPRIATED 2026",
      summary: summary(2),
    });
    expect(t.lines.map((l) => [l.name, l.amount])).toEqual([
      ["Office of the Attorney General", 55],
      ["Trusteed Programs within the Office of the Governor", 30],
      ["Retirement and Group Insurance (Article I)", 15],
      ["Less Interagency Contracts (Article I)", -5],
      ["Texas Education Agency", 170],
      ["Retirement and Group Insurance (Article III)", 50],
      ["Office of the Attorney General (Article XII)", 13],
    ]);
    expect(t.lines.reduce((a, l) => a + l.amount, 0)).toBe(t.total.amount);
    expect(t.lines[0]?.original).toBe("Oﬃce of the Attorney General");
    expect(t.lines[4]?.receipt).toMatchObject({ page: 3, pageLabel: "printed page 557" });
  });

  it("refuses an article whose total differs from the summary page", () => {
    const wrong = summary(3);
    expect(() =>
      appendixAgencyTable(ctx, {
        ...meta,
        id: "by-agency",
        dimension: "department",
        title: "by agency",
        figure: FIGURE,
        column: 2,
        columnLabel: "APPROPRIATED 2026",
        summary: wrong,
      }),
    ).toThrow(/the summary prints/);
  });
});

describe("row figures", () => {
  it("reads one column of a row with several figures", () => {
    const at = {
      doc: "gaa",
      page: 6,
      pageLabel: "printed page xi",
      table: "RECAPITULATION - ALL ARTICLES (All Funds)",
      row: "Number of Full-Time-Equivalents (FTE) - Appropriated Funds",
      column: "For the Years Ending August 31, 2027",
      match: /^\s*Appropriated Funds\s/,
      columns: 2,
    };
    expect(rowFigure(ctx, { ...at, columnIndex: 1 }).amount).toBe(241034.3);
    expect(rowFigure(ctx, { ...at, columnIndex: 0 }).receipt).toEqual({
      doc: "gaa",
      page: 6,
      pageLabel: "printed page xi",
      table: at.table,
      row: at.row,
      column: at.column,
    });
  });
});
