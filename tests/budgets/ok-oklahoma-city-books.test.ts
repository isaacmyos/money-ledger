// Oklahoma City's table reader (pipeline/budgets/ok-oklahoma-city/books.ts) and its documents
// (pipeline/budgets/ok-oklahoma-city/documents.ts). Page text copied from the FY 2027 books and shortened
// (totals recomputed for the rows kept): the Expenditure Summary Table (section headings,
// subtotals, a fund printed under both operating and non-operating funds, a "Less Interfund
// Transfers (1)" row whose footnote mark is not a figure), the Budgeted Positions by Department
// table (percents in parentheses, "N/A"), and the Revenue Detail Table's category totals.
import { describe, expect, it } from "vitest";
import { cell } from "../../pipeline/budgets/lib/book-table.ts";
import { bookTable, readRows } from "../../pipeline/budgets/ok-oklahoma-city/books.ts";
import { BOOKS, DOCUMENTS, bookFor } from "../../pipeline/budgets/ok-oklahoma-city/documents.ts";
import { fakeContext } from "../support/budget-context.ts";

const HEADER = [
  "                                          Actual        Adopted         Adopted",
  "                                           FY25          FY26            FY27",
];
const START = /^FY25\s+FY26\s+FY27$/;

const FUNDS_OPERATING = [
  ...HEADER,
  "Operating Funds",
  "General Operating Funds",
  "  General Fund*                        $606,308,592     $617,110,983     $638,945,486",
  "Total General Operating Funds          $606,308,592     $617,110,983     $638,945,486",
  "Special Revenue Funds",
  "  Hotel/Motel Tax Fund*                  16,938,811       24,877,136       33,824,831",
  "  OCMAPS Sales Tax Fund                           0                0                0",
  "Total Special Revenue Funds             $16,938,811      $24,877,136      $33,824,831",
  "Subtotal Operating Funds               $623,247,403     $641,988,119     $672,770,317",
  "  Less Interfund Transfers (1)         (132,113,091)    (129,072,724)    (134,371,687)",
  "Total Operating Funds                  $491,134,312     $512,915,395     $538,398,630",
  "                                           B-33",
  "                                                                        Table of Contents",
].join("\n");

const FUNDS_NON_OPERATING = [
  ...HEADER,
  "Non-Operating Funds",
  "Capital Improvement Funds",
  "  Hotel/Motel Tax Fund*                          12,288,587          11,850,084        18,322,246",
  "  MAPS 4 Program Fund                            90,886,123         434,076,605       465,968,129",
  "Total Capital Improvement Funds                $103,174,710        $445,926,689      $484,290,375",
  "Total Non-Operating Funds                      $103,174,710        $445,926,689      $484,290,375",
  "Subtotal All Funds                             $594,309,022        $958,842,084    $1,022,689,005",
  "    Less Interfund Transfers (2)                (125,868,766)       (154,118,228)     (156,732,429)",
  "Total All Funds                                $468,440,256        $804,723,856      $865,956,576",
  "* Indicates the Fund has both an Operating and Non-Operating component",
  "                                                  B-34",
].join("\n");

const POSITIONS = [
  "                                         FY25             FY26         FY27",
  "Department                              Adopted          Adopted      Adopted      Change        %",
  "Airports                                    149.00           149.00       149.00     0.00            0.0%",
  "Development Services                        192.00           190.00       189.00    (1.00)         (0.5%)",
  " Fire Grants                                 0.00             0.00         0.00     0.00             N/A",
  "Subtotal                                    341.00           339.00       338.00    (1.00)        (0.3%)",
  "                                                  B-30",
].join("\n");

const REVENUE = [
  ...HEADER,
  "General Operating Funds",
  "General Fund",
  "Taxes",
  "  Sales Tax                            $324,874,400   $330,319,581    $341,459,607",
  "  Use Tax                               101,304,055    106,253,080     109,143,832",
  "Total Taxes                            $426,178,455   $436,572,661    $450,603,439",
  "Fines",
  "   Traffic Fines                         $3,474,316     $2,954,721      $3,783,187",
  "Total Fines                              $3,474,316     $2,954,721      $3,783,187",
  "Fund Balance                                    $0     $5,133,446              $0",
  "Total General Fund - Operating**       $429,652,771   $444,660,828    $454,386,626",
  "                                       B-15                          Table of Contents",
].join("\n");

const pages: Record<number, string> = {
  68: FUNDS_OPERATING,
  69: FUNDS_NON_OPERATING,
  65: POSITIONS,
  50: REVENUE,
};
const text = (p: number) => {
  const t = pages[p];
  if (t === undefined) throw new Error(`no page ${p}`);
  return t;
};

const SUBTOTALS =
  /^(Total (General Operating|Special Revenue|Operating|Capital Improvement|Non-Operating) Funds|Subtotal (Operating|All) Funds|Operating Funds|General Operating Funds|Special Revenue Funds|Non-Operating Funds|Capital Improvement Funds|\* Indicates .*)$/;

describe("readRows", () => {
  it("passes over headings and subtotals and keeps a footnote mark in the label", () => {
    const r = readRows(
      text,
      [
        { page: 68, start: START },
        { page: 69, start: START },
      ],
      /^Total All Funds$/,
      3,
      SUBTOTALS,
    );
    expect(r.rows.map((x) => x.label)).toEqual([
      "General Fund*",
      "Hotel/Motel Tax Fund*",
      "OCMAPS Sales Tax Fund",
      "Less Interfund Transfers (1)",
      "Hotel/Motel Tax Fund*",
      "MAPS 4 Program Fund",
      "Less Interfund Transfers (2)",
    ]);
    expect(r.rows.map((x) => x.page)).toEqual([68, 68, 68, 68, 69, 69, 69]);
    expect(cell(r.total, 2)).toBe(865_956_576);
    const sum = r.rows.reduce((s, x) => s + (cell(x, 2) ?? 0), 0);
    expect(sum).toBe(865_956_576);
  });

  it("reads percents in parentheses and N/A as figures", () => {
    const r = readRows(
      text,
      [{ page: 65, start: /^Department\s+Adopted\s+Adopted\s+Adopted\s+Change\s+%$/ }],
      /^Subtotal$/,
      5,
    );
    expect(r.rows.map((x) => x.label)).toEqual(["Airports", "Development Services", "Fire Grants"]);
    expect(r.rows[1]?.figures).toEqual(["192.00", "190.00", "189.00", "(1.00)", "(0.5%)"]);
    expect(cell(r.total, 2)).toBe(338);
  });

  it("stops on a row with the wrong number of figures", () => {
    const bad = (p: number) => (p === 1 ? `FY25 FY26 FY27\nPolice   1   2\nTotal   1   2   3` : "");
    expect(() => readRows(bad, [{ page: 1, start: START }], /^Total$/, 3)).toThrow(
      /has 2 figures, expected 3/,
    );
  });
});

const ctx = fakeContext({
  pageText: (_doc: string, page: number) => text(page),
});

describe("bookTable", () => {
  it("names a fund printed in both sections by section, and drops zero rows", () => {
    const t = bookTable(ctx, "fy2027-adopted", {
      id: "spending-by-fund",
      title: "Expenditure Summary Table (all funds, by fund)",
      measure: "spending",
      scope: "all_funds",
      dimension: "fund",
      basisKey: "okc-all-funds",
      spans: [
        { page: 68, start: START },
        { page: 69, start: START },
      ],
      end: /^Total All Funds$/,
      skip: SUBTOTALS,
      column: 2,
      columnLabel: "Adopted FY27",
      section: (r, twice) =>
        r.label.endsWith("*") || twice ? (r.page === 68 ? "operating" : "non-operating") : null,
    });
    expect(t.lines.map((l) => l.name)).toEqual([
      "General Fund (operating)",
      "Hotel/Motel Tax Fund (operating)",
      "Less Interfund Transfers (1)",
      "Hotel/Motel Tax Fund (non-operating)",
      "MAPS 4 Program Fund",
      "Less Interfund Transfers (2)",
    ]);
    expect(t.lines[1]?.original).toBe("Hotel/Motel Tax Fund*");
    expect(new Set(t.lines.map((l) => l.key)).size).toBe(t.lines.length);
    expect(t.lines.at(-1)?.amount).toBe(-156_732_429);
    expect(t.total.amount).toBe(865_956_576);
    expect(t.lines[0]?.receipt.pageLabel).toBe("printed page B-33");
  });

  it("keeps only the revenue detail's category totals and names them without 'Total'", () => {
    const t = bookTable(ctx, "fy2027-adopted", {
      id: "general-fund-revenue-by-source",
      title:
        "Budgeted revenue estimate (Revenue Detail Table: General Fund, operating, by category)",
      measure: "revenue",
      scope: "general_fund",
      dimension: "source",
      basisKey: "okc-general-fund-operating-revenue",
      spans: [{ page: 50, start: START }],
      end: /^Total General Fund - Operating\**$/,
      skip: /^(General Operating Funds|General Fund)$/,
      keep: /^(Total (?!General Fund).*|Fund Balance)$/,
      dropPrefix: /^Total /,
      column: 1,
      columnLabel: "Adopted FY26",
    });
    expect(t.lines.map((l) => [l.name, l.amount])).toEqual([
      ["Taxes", 436_572_661],
      ["Fines", 2_954_721],
      ["Fund Balance", 5_133_446],
    ]);
    expect(t.total.amount).toBe(444_660_828);
  });
});

describe("documents", () => {
  it("has one book per edition and year, each titled with its edition", () => {
    const ids = BOOKS.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const b of BOOKS) {
      expect(b.title).toContain(b.stage === "adopted" ? "Adopted Budget" : "Proposed Budget");
      expect(b.url).toMatch(/^https:\/\/www\.okc\.gov\/files\/assets\//);
    }
    expect(bookFor(2026, "adopted").url).toContain("fy26-adopted-budget.pdf");
    expect(bookFor(2026, "proposed").url).toContain("fy26-proposed-budget.pdf");
    expect(DOCUMENTS.length).toBe(BOOKS.length);
  });
});
