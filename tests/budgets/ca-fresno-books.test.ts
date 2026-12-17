// Fresno's budget book reader (pipeline/budgets/ca-fresno/books.ts): rows read from the right with a
// fixed number of figures, so footnote markers stay in labels; group headings skipped and wrapped
// labels joined; "Less:" deductions recorded as negative lines; the General Fund Overview's nested
// sub-items left out. Page text copied from the books (FY 2026-2027 Adopted and Proposed Budgets).
import { describe, expect, it } from "vitest";
import {
  bookTable,
  pageLabelOf,
  readRows,
  withoutFootnotes,
  type RowSpec,
} from "../../pipeline/budgets/ca-fresno/books.ts";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";

const ctxOf = (page: string): PlaceContext => ({
  doc: () => {
    throw new Error("not used");
  },
  pageText: () => page,
  json: () => null,
  htmlText: () => "",
});

const GROUPS =
  /^(General Fund Departments|Special Revenue( Fund)? Departments|Enterprise( Fund)? Departments|Local Taxes|Intergovernmental)$/;

const DEPARTMENTS = [
  "                                                                                                           % Change",
  "                                                               FY 2025        FY 2026          FY 2027    FY 2026 to",
  "Department                                                     Actuals       Amended          Adopted        FY 2027",
  "General Fund Departments",
  "Mayor/CMO                                                    4,130,500       5,737,100       5,605,600          (2.3)",
  "Police                                                     283,984,100     291,926,100     307,973,700            5.5",
  "                                              Subtotal     288,114,600     297,663,200     313,579,300          (8.4)",
  "",
  "Special Revenue Fund Departments",
  "Parks, After School, Recreation & Community",
  "Services                                                   100,910,900     134,846,600     146,127,200            8.4",
  "                                              Subtotal     100,910,900     134,846,600     146,127,200          (4.3)",
  "",
  "Less: Interdepartmental Charges                             184,484,400     212,998,700     214,348,800          0.6",
  "                                  Total Net City Budget     204,540,100     219,511,100     245,357,700          0.4",
  "",
  "FY 2026-2027 Adopted Budget                                                                                    A-5",
].join("\n");

const SUMMARY: RowSpec = {
  start: /Actuals\s+Amended\s+Adopted\b/,
  end: /^(Total )?Net City Budget$/,
  columns: 4,
  groups: GROUPS,
};

describe("readRows", () => {
  it("skips group headings, joins a label printed on two lines and ends at the total", () => {
    const rows = readRows(DEPARTMENTS, SUMMARY);
    expect(rows.map((r) => r.label)).toEqual([
      "Mayor/CMO",
      "Police",
      "Subtotal",
      "Parks, After School, Recreation & Community Services",
      "Subtotal",
      "Less: Interdepartmental Charges",
      "Total Net City Budget",
    ]);
    expect(rows[3]?.figures).toEqual(["100,910,900", "134,846,600", "146,127,200", "8.4"]);
  });

  it("keeps a footnote marker set apart from the label in the label", () => {
    const page = [
      "   Department - Full-Time Equivalent (FTE)                        Adopted           Adopted         Amended          Changes          Proposed",
      "   City Attorney (2)                                                 178.75            191.00            193.00             1.00           194.00",
      "                                        Grand Total FTE            4,578.55       4,817.80 (6)         4,826.80          26.21          4,853.01",
    ].join("\n");
    const spec: RowSpec = {
      start: /Full-Time Equivalent \(FTE\)/,
      end: /^Grand Total FTE$/,
      columns: 5,
      innerFootnotes: true,
    };
    const rows = readRows(page, spec);
    expect(rows[0]?.label).toBe("City Attorney (2)");
    expect(rows[1]?.figures).toEqual(["4,578.55", "4,817.80", "4,826.80", "26.21", "4,853.01"]);
  });

  it("refuses a row with too few figures", () => {
    const page = [
      "Department     Actuals   Amended   Adopted   FY 2027",
      "Police         283,984,100     291,926,100",
      "Total Net City Budget   1   2   3   4",
    ].join("\n");
    expect(() => readRows(page, SUMMARY)).toThrow(/has 2 figures, expected 4/);
  });
});

describe("withoutFootnotes", () => {
  it("removes trailing footnote markers, with or without a space", () => {
    expect(withoutFootnotes("City Attorney (2)")).toBe("City Attorney");
    expect(withoutFootnotes("PARCS(1)(3)")).toBe("PARCS");
    expect(withoutFootnotes("Police Department (6)(7)(9)(10)")).toBe("Police Department");
    expect(withoutFootnotes("Sales Tax(a)")).toBe("Sales Tax");
    expect(withoutFootnotes("Fresno Area Express (FAX)")).toBe("Fresno Area Express (FAX)");
  });
});

describe("bookTable", () => {
  it("records subtotals as nothing and deductions as negative lines, so lines add to the net total", () => {
    const table = bookTable(ctxOf(DEPARTMENTS), {
      id: "spending-all-funds-by-department",
      measure: "spending",
      scope: "all_funds",
      dimension: "department",
      basisKey: "net-city-budget",
      precision: 1,
      doc: "fy2027-adopted",
      page: 24,
      pageLabel: "printed page A-5",
      title: "Appropriations Summary by Department/Primary Funding Source",
      rows: SUMMARY,
      column: 2,
      columnLabel: "FY 2027 Adopted",
      subtotal: /^Subtotal$/,
      less: /^Less:/,
      names: { "Mayor/CMO": "Office of the Mayor and City Manager" },
    });
    expect(table.lines.map((l) => [l.name, l.amount])).toEqual([
      ["Office of the Mayor and City Manager", 5_605_600],
      ["Police", 307_973_700],
      ["Parks, After School, Recreation and Community Services", 146_127_200],
      ["Less: Interdepartmental Charges", -214_348_800],
    ]);
    expect(table.lines[0]?.original).toBe("Mayor/CMO");
    expect(table.total.amount).toBe(245_357_700);
    expect(table.lines.reduce((a, l) => a + l.amount, 0)).toBe(table.total.amount);
  });

  it("reads only the General Fund Overview's outer rows, in thousands", () => {
    const page = [
      "    (in thousands)                                      Actuals      Amended          Estimate        Budget",
      "    REVENUES",
      "    Sales Tax(a)                                         141,601        143,769         148,498      152,658",
      "    Franchise Fees:",
      "       Comcast                                             2,495          2,900           2,392        2,255",
      "          Subtotal                                        10,960         11,307          11,176       11,379",
      "    Franchise Fees                                        23,392         23,748          24,786       26,206",
      "                      Total Operating Revenue            164,993        167,517         173,284      178,864",
    ].join("\n");
    const table = bookTable(ctxOf(page), {
      id: "revenue-general-fund-proper-by-source",
      measure: "revenue",
      scope: "general_fund",
      dimension: "source",
      basisKey: "general-fund-proper-operating-revenue",
      precision: 1000,
      doc: "fy2027-adopted",
      page: 60,
      pageLabel: "printed page A-40",
      title: "Budgeted revenue estimate (General Fund Overview, 1000-1001 General Fund: Revenues)",
      rows: {
        start: /^\s*REVENUES\s*$/,
        end: /^Total Operating Revenue$/,
        columns: 4,
        noWrap: true,
      },
      column: 3,
      columnLabel: "FY 2027 Adopted Budget",
      outerOnly: true,
      scale: 1000,
    });
    expect(table.lines.map((l) => [l.name, l.amount])).toEqual([
      ["Sales Tax", 152_658_000],
      ["Franchise Fees", 26_206_000],
    ]);
    expect(table.total.amount).toBe(178_864_000);
  });

  it("keeps FTE to the hundredth", () => {
    const page = [
      "   Department - Full-Time Equivalent (FTE)       Adopted   Adopted   Amended   Changes   Adopted",
      "   Police                                       1,330.00  1,330.00  1,330.00     2.75  1,332.75",
      "                              Grand Total FTE   1,330.00  1,330.00  1,330.00     2.75  1,332.75",
    ].join("\n");
    const table = bookTable(ctxOf(page), {
      id: "positions-all-funds-by-department",
      measure: "positions",
      scope: "all_funds",
      dimension: "department",
      basisKey: "authorized-fte",
      precision: 0.01,
      doc: "fy2027-adopted",
      page: 30,
      pageLabel: "printed page A-11",
      title: "Authorized Position Detail",
      rows: { start: /Full-Time Equivalent \(FTE\)/, end: /^Grand Total FTE$/, columns: 5 },
      column: 4,
      columnLabel: "FY 2027 Adopted",
    });
    expect(table.lines[0]?.amount).toBe(1332.75);
    expect(table.total.amount).toBe(1332.75);
  });
});

describe("pageLabelOf", () => {
  it("reads the folio at the foot of a page, else the motions list's page count, else the PDF page", () => {
    expect(pageLabelOf(ctxOf("x\nFY 2026-2027 Adopted Budget          A - 11\n"), "d", 30)).toBe(
      "printed page A-11",
    );
    expect(pageLabelOf(ctxOf("x\nPage 1 of 7 Print Date: 6/16/2026 7:24 PM\n"), "d", 1)).toBe(
      "printed page 1 of 7",
    );
    expect(pageLabelOf(ctxOf("x\nrespectively.\n"), "d", 11)).toBe("PDF page 11");
  });
});
