// Baltimore's book reader (pipeline/budgets/md-baltimore/books.ts): percent cells printed with a
// space, stray cells on a total row, tables by agency with single-row agencies, wrapped and
// indented agency names, and refusals when an agency's rows do not add up.
import { describe, expect, it } from "vitest";
import {
  agencyTable,
  bookTable,
  pageLabel,
  preparePage,
  splitRow,
  tableRows,
  type AgencyTableSpec,
} from "../../pipeline/budgets/md-baltimore/books.ts";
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

const base = {
  doc: "book",
  page: 1,
  pageLabel: "printed page 1",
  measure: "revenue",
  scope: "all_funds",
  dimension: "source",
  basisKey: "all-sources",
  precision: 1,
  title: "Revenue",
} as const;

describe("preparePage and splitRow", () => {
  it("closes up a percent sign printed after a space", () => {
    expect(preparePage("Local Taxes  1,910.5  2,052.0  141.5  7.4 %")).toBe(
      "Local Taxes  1,910.5  2,052.0  141.5  7.4%",
    );
    expect(preparePage("State Shared  272.4  266.9  (5.5)  (2.0)%")).toBe(
      "State Shared  272.4  266.9  (5.5)  (2.0)%",
    );
  });

  it("splits a label from its figures and keeps the indent", () => {
    const row = splitRow("     Federal    244,717   609,468   364,751", 3);
    expect(row).toEqual({
      label: "Federal",
      figures: ["244,717", "609,468", "364,751"],
      indent: 5,
      line: 3,
    });
  });
});

describe("tableRows and bookTable", () => {
  const page = [
    "  Revenue Source    FY24    FY25    FY26    Dollars   Percent",
    "Property Taxes   100   110   120   10   9.1 %",
    "Transfer in (Out)   (5)   (6)   (7)   (1)   16.7 %",
    "Total   95 0   104 0   113   9   8.7 %",
    "Table in dollars.",
  ].join("\n");
  const spec = {
    start: /Revenue Source\s+FY24/,
    end: /^Total$/,
    columns: 5,
    column: 2,
    columnLabel: "FY26",
  };

  it("reads a total row's stray cells from the right only when asked", () => {
    expect(() => tableRows(page, spec)).toThrow(/has 7 figures, expected 5/);
    const rows = tableRows(page, { ...spec, extraOnTotal: true });
    expect(rows.at(-1)?.figures).toEqual(["104", "0", "113", "9", "8.7%"]);
  });

  it("builds a table whose lines add to the total row", () => {
    const table = bookTable(context({ 1: page }), {
      ...base,
      ...spec,
      id: "sources",
      extraOnTotal: true,
    });
    expect(table.lines.map((l) => [l.original, l.amount])).toEqual([
      ["Property Taxes", 120],
      ["Transfer in (Out)", -7],
    ]);
    expect(table.total.amount).toBe(113);
    expect(table.total.receipt.row).toBe("Total");
  });

  it("scales a table printed in millions", () => {
    const millions = [
      "  Revenue Group   FY26   FY27   Dollar   Percent",
      "Local Taxes   1,910.5   2,052.0   141.5   7.4 %",
      "Total General Fund Revenues   1,910.5   2,052.0   141.5   7.4 %",
    ].join("\n");
    const table = bookTable(context({ 1: millions }), {
      ...base,
      id: "groups",
      precision: 100000,
      scale: 1000000,
      start: /Revenue Group/,
      end: /^Total General Fund Revenues$/,
      columns: 4,
      column: 1,
      columnLabel: "FY27",
    });
    expect(table.lines[0]?.amount).toBe(2052000000);
    expect(table.total.amount).toBe(2052000000);
  });

  it("refuses a missing header or total row", () => {
    expect(() => tableRows("nothing here", spec)).toThrow(/header/);
    expect(() =>
      tableRows("  Revenue Source    FY24    FY25    FY26\nTaxes  1  2  3  4  5", spec),
    ).toThrow(/total row/);
  });
});

describe("agencyTable", () => {
  const header = "     Service      Fund Name      FY26      FY27      Dollars";
  const page1 = [
    "OPERATING BUDGET RECOMMENDATIONS        Fiscal 2027 PRELIMINARY BUDGET",
    "Operating Budget Recommendation by Agency, Service, and Fund",
    "                              Budget Amount         Change Amount",
    header,
    "Board of Elections",
    "     899 Fair Conduct of Elections   General    9,629,962   12,388,768   2,758,806",
    "",
    "M-R: Office of Neighborhood Safety and",
    "Engagement",
    "     617 Victim Services             General      100        150        50",
    "                                     Federal       20         30        10",
    "                                     Service Total 120       180        60",
    "                                     Agency Total  120       180        60",
    "                                  119",
  ].join("\n");
  const page2 = [
    "Fiscal 2027 PRELIMINARY BUDGET        OPERATING BUDGET RECOMMENDATIONS",
    "(continued)",
    header,
    " Municipal and Zoning Appeals",
    "     185 Board of Municipal and Zoning   General    700   800   100",
    "     Appeals",
    "Grand Total",
    "     Total Operating Budget            9,630,782   12,389,748   2,758,966",
    "     Less Internal Service                    0            0           0",
    "Table in dollars.",
    "                                  120",
  ].join("\n");
  const spec: AgencyTableSpec = {
    ...base,
    measure: "spending",
    dimension: "department",
    basisKey: "operating-by-agency",
    id: "agencies",
    title: "Operating Budget Recommendation by Agency, Service, and Fund",
    page: 1,
    lastPage: 2,
    start: /^\s*Service\s+Fund Name\s+FY\d\d\s+FY\d\d\s+Dollars/,
    columns: 3,
    column: 1,
    columnLabel: "FY27",
    total: /^Total Operating Budget$/,
  };

  it("reads each agency's total or single row, across pages, to the grand total", () => {
    const table = agencyTable(context({ 1: page1, 2: page2 }), spec);
    expect(table.lines.map((l) => [l.original, l.amount, l.receipt.page, l.receipt.row])).toEqual([
      [
        "Board of Elections",
        12388768,
        1,
        "Board of Elections: 899 Fair Conduct of Elections General",
      ],
      [
        "M-R: Office of Neighborhood Safety and Engagement",
        180,
        1,
        "M-R: Office of Neighborhood Safety and Engagement: Agency Total",
      ],
      [
        "Municipal and Zoning Appeals",
        800,
        2,
        "Municipal and Zoning Appeals: 185 Board of Municipal and Zoning General",
      ],
    ]);
    expect(table.total.amount).toBe(12389748);
    expect(table.total.receipt).toMatchObject({ page: 2, pageLabel: "printed page 120" });
    expect(table.lines[0]?.receipt.pageLabel).toBe("printed page 119");
  });

  it("refuses an agency whose rows do not add up to its Agency Total", () => {
    const bad = page1.replace("Federal       20         30", "Federal       20         31");
    expect(() => agencyTable(context({ 1: bad, 2: page2 }), spec)).toThrow(
      /Engagement's rows add up to 181, its Agency Total is 180/,
    );
  });

  it("refuses an agency with several rows and no Agency Total", () => {
    const bad = page1
      .split("\n")
      .filter((l) => !l.includes("Agency Total"))
      .join("\n");
    expect(() => agencyTable(context({ 1: bad, 2: page2 }), spec)).toThrow(
      /has 2 rows and no Agency Total/,
    );
  });

  it("refuses a table without its grand total", () => {
    expect(() => agencyTable(context({ 1: page1, 2: page1 }), spec)).toThrow(/grand total/);
  });
});

describe("pageLabel", () => {
  it("reads the folio at the foot of the page, or falls back to the PDF page", () => {
    const ctx = context({ 1: "text\n\n   21\n", 2: "text only" });
    expect(pageLabel(ctx, "book", 1)).toBe("printed page 21");
    expect(pageLabel(ctx, "book", 2)).toBe("PDF page 2");
  });
});
