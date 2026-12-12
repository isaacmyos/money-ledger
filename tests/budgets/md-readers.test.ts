// Maryland's readers (pipeline/budgets/md/readers.ts): figures placed by where they end on the line
// (blank cells in the FY 2023 Fiscal Digest and the Budget Highlights), labels that end in a number,
// continued pages without a header, the Fiscal Digest's agencies (a total row, or one program row
// and no total), its unlabeled grand total, and the arithmetic it refuses.
import { describe, expect, it } from "vitest";
import {
  columnEdges,
  columnTable,
  figure,
  pageLabel,
  placeCells,
  readDigestSummary,
  splitLine,
} from "../../pipeline/budgets/md/readers.ts";

/** A row: label padded to `width`, then each figure right-aligned in a 16-character column. */
const row = (label: string, figures: (string | null)[], width = 60) =>
  label.padEnd(width) + figures.map((f) => (f ?? "").padStart(16)).join("");

describe("splitLine", () => {
  it("takes the figures from the right and keeps the label", () => {
    const s = splitLine(row("Department of State Police", ["614,171", null, "690,314"]));
    expect(s.label).toBe("Department of State Police");
    expect(s.cells.map((c) => c.text)).toEqual(["614,171", "690,314"]);
    expect(s.cells[1]?.end).toBe(108);
  });

  it("keeps a number set one space after a word in the label", () => {
    const s = splitLine(row("R60H00     Maryland 529", ["27.00", "-"]));
    expect(s.label).toBe("R60H00 Maryland 529");
    expect(s.cells.map((c) => c.text)).toEqual(["27.00", "-"]);
  });

  it("reads negatives and dashes", () => {
    expect(figure("(3.00)")).toBe(-3);
    expect(figure("1,234,567")).toBe(1234567);
    expect(figure("-")).toBeNull();
    expect(figure(null)).toBeNull();
  });
});

describe("placing figures in columns", () => {
  it("takes a full row in order and places a short row by its edges", () => {
    expect(
      placeCells(
        [
          { text: "1", end: 10 },
          { text: "2", end: 22 },
        ],
        [10, 20],
      ),
    ).toEqual(["1", "2"]);
    expect(placeCells([{ text: "5", end: 29 }], [10, 20, 30])).toEqual([null, null, "5"]);
  });

  it("refuses a figure in no column", () => {
    expect(() => placeCells([{ text: "5", end: 45 }], [10, 20, 30])).toThrow(/in no column/);
  });

  it("takes the edges from full rows, or from the header when no row is full", () => {
    const rows = [
      [
        { text: "1", end: 10 },
        { text: "2", end: 20 },
      ],
      [{ text: "3", end: 20 }],
    ];
    expect(columnEdges(rows, 2, "")).toEqual([10, 20]);
    expect(columnEdges([[{ text: "3", end: 20 }]], 2, "Name      FY 2026   FY 2027")).toEqual([
      17, 27,
    ]);
  });
});

describe("columnTable", () => {
  const header =
    "".padEnd(60) + "FY 2025".padStart(16) + "FY 2026".padStart(16) + "FY 2027".padStart(16);
  it("reads rows over pages, blank cells included, and stops at the total", () => {
    const first = [
      "All Budgeted Funds as Proposed (in thousands of $)",
      header,
      row("Maryland Department of Health", ["22,372,615", "24,016,137", "23,066,505"]),
      row("Department of Social and Economic Mobility", [null, "16,542", "25,775"]),
    ].join("\n");
    const second = [
      row("Maryland Thoroughbred Racetrack Operating Authority", ["13,484", null, null]),
      row("Total", ["22,386,099", "24,032,679", "23,092,280"]),
      row("Reversions", [null, "(125,767)", "(100,000)"]),
    ].join("\n");
    const rows = columnTable(
      [
        { page: 34, text: first },
        { page: 35, text: second },
      ],
      { header: /FY \d{4}\s+FY \d{4}\s+FY \d{4}/, columns: 3, end: /^Total$/ },
    );
    expect(rows.map((r) => [r.label, r.cells, r.page])).toEqual([
      ["Maryland Department of Health", ["22,372,615", "24,016,137", "23,066,505"], 34],
      ["Department of Social and Economic Mobility", [null, "16,542", "25,775"], 34],
      ["Maryland Thoroughbred Racetrack Operating Authority", ["13,484", null, null], 35],
      ["Total", ["22,386,099", "24,032,679", "23,092,280"], 35],
    ]);
  });

  it("refuses a first page without the header and a table without its total", () => {
    const spec = { header: /FY \d{4}\s+FY \d{4}\s+FY \d{4}/, columns: 3, end: /^Total$/ };
    expect(() => columnTable([{ page: 1, text: row("A", ["1", "2", "3"]) }], spec)).toThrow(
      /column header/,
    );
    expect(() =>
      columnTable([{ page: 1, text: [header, row("A", ["1", "2", "3"])].join("\n") }], spec),
    ).toThrow(/total row/);
  });
});

describe("readDigestSummary", () => {
  const header = row("RSTARS     STARS AND", [
    "General Funds",
    "Special Funds",
    "Federal Funds",
    "Total Funds",
    "Reimbursable",
  ]);
  const page = (lines: string[]) => [header, ...lines].join("\n");

  it("reads agencies by their total rows or their single program row, and the grand total", () => {
    const text = page([
      "B75                    Legislative Branch",
      row("B75A0101   21010101    Senate", ["14,814,668", "-", "-", "14,814,668", "-"]),
      row("B75A0102   21010102    House of Delegates", ["28,404,583", "-", "-", "28,404,583", "-"]),
      row("B75                    Total Legislative Branch", [
        "43,219,251",
        "-",
        "-",
        "43,219,251",
        "-",
      ]),
      "X00                    Public Debt",
      row("X00A0001   20010001    Redemption and Interest on State Bonds", [
        "425,100,000",
        "1,016,700,000",
        "7,500,000",
        "1,449,300,000",
        null,
      ]),
      "Y01                    State Reserve Fund",
      "Y01A02                 Dedicated Purpose Account",
      row("Y01A0201   90010201    Dedicated Purpose Account", ["5,000", null, null, "5,000", null]),
      row("", ["468,324,251", "1,016,700,000", "7,500,000", "1,492,524,251", "-"]),
    ]);
    const s = readDigestSummary([{ page: 18, text }]);
    expect(s.agencies.map((a) => [a.code, a.name, a.row.printed, a.row.amounts[3]])).toEqual([
      ["B75", "Legislative Branch", "B75 Total Legislative Branch", 43219251],
      [
        "X00",
        "Public Debt",
        "X00A0001 20010001 Redemption and Interest on State Bonds",
        1449300000,
      ],
      ["Y01", "State Reserve Fund", "Y01A0201 90010201 Dedicated Purpose Account", 5000],
    ]);
    expect(s.total.printed).toBe("");
    expect(s.total.amounts.slice(0, 4)).toEqual([468324251, 1016700000, 7500000, 1492524251]);
  });

  it("refuses a row whose funds do not add to its total", () => {
    const text = page([
      "B75                    Legislative Branch",
      row("B75A0101   21010101    Senate", ["14,814,668", "1", "-", "14,814,668", "-"]),
    ]);
    expect(() => readDigestSummary([{ page: 1, text }])).toThrow(/is not the total/);
  });

  it("refuses agencies that do not add to the grand total", () => {
    const text = page([
      "B75                    Legislative Branch",
      row("B75A0101   21010101    Senate", ["10", "-", "-", "10", "-"]),
      row("Total                  Grand Total", ["11", "-", "-", "11", "-"]),
    ]);
    expect(() => readDigestSummary([{ page: 1, text }])).toThrow(/add up to 10/);
  });

  it("refuses an agency with several programs and no total row", () => {
    const text = page([
      "B75                    Legislative Branch",
      row("B75A0101   21010101    Senate", ["10", "-", "-", "10", "-"]),
      row("B75A0102   21010102    House of Delegates", ["5", "-", "-", "5", "-"]),
      row("Total                  Grand Total", ["15", "-", "-", "15", "-"]),
    ]);
    expect(() => readDigestSummary([{ page: 1, text }])).toThrow(/no total row and 2 program rows/);
  });

  it("refuses a total row that names another agency", () => {
    const text = page([
      "B75                    Legislative Branch",
      row("B75A0101   21010101    Senate", ["10", "-", "-", "10", "-"]),
      row("                       Total Judiciary", ["10", "-", "-", "10", "-"]),
    ]);
    expect(() => readDigestSummary([{ page: 1, text }])).toThrow(/does not close agency B75/);
  });
});

describe("pageLabel", () => {
  it("reads the printed folio, or falls back to the PDF page", () => {
    expect(pageLabel("Total   1\n\n          C.30\n\n", 47)).toBe("printed page C.30");
    expect(pageLabel("x\n   App. II pg.1\n", 57)).toBe("printed page App. II pg.1");
    expect(pageLabel("x\n   I1.2", 35)).toBe("printed page I1.2");
    expect(pageLabel("Grand Total for Exhibit C     71,231,062,128\n", 45)).toBe("PDF page 45");
  });
});
