// Utah's readers (pipeline/budgets/ut/readers.ts): figures placed by the column header they end
// under (blank cells, percentages, a footnote marker, a label ending "(from Table 7)"), a figure
// the PDF splits in two, the year printed over the column read, and the Agencies blocks of LFA's
// subcommittee tables (header on the block's own line, or above the Sources of Finance rows). The
// page text is copied from the books as pdftotext -layout prints it (tests/budgets/ut-pages.ts).
import { describe, expect, it } from "vitest";
import {
  amountOf,
  folio,
  readAgencyBlock,
  readColumnTable,
} from "../../pipeline/budgets/ut/readers.ts";
import {
  GOPB_2025_TABLE_5_SOURCES,
  LFA_2023_EOCJ,
  LFA_2026_CRIMINAL_JUSTICE,
  LFA_2027_TABLE_11,
  LFA_2027_TABLE_2,
} from "./ut-pages.ts";

const LFA_COLUMNS = /^(Appropriated|Supp'l|Supplemental|Revised|Change)$/;

describe("amountOf", () => {
  it("reads parentheses, minus signs, the hyphens some books print, and dashes", () => {
    expect(amountOf("(4,714)")).toBe(-4714);
    expect(amountOf("‐67.8%")).toBe(-67.8);
    expect(amountOf("$30,845,694")).toBe(30845694);
    expect(amountOf("–")).toBeNull();
  });
});

describe("readColumnTable", () => {
  it("reads the FY 2027 Appropriated column of LFA's Table 2, blank cells and all", () => {
    const rows = readColumnTable(LFA_2027_TABLE_2.join("\n"), {
      header: /^\s*Sources of Finance\s+Appropriated/,
      columnWord: LFA_COLUMNS,
      column: 4,
      above: "2027",
      tolerance: 10,
      end: /^Total$/,
    });
    expect(rows.map((r) => [r.label, r.value])).toEqual([
      ["General Fund", 3905666],
      ["General Fund, One-time", 153724],
      ["Transportation Fund, One-time", 2915],
      ["Restricted Revenue", null],
      ["Total", 31633374],
    ]);
  });

  it("refuses a column the year is not printed over", () => {
    expect(() =>
      readColumnTable(LFA_2027_TABLE_2.join("\n"), {
        header: /^\s*Sources of Finance\s+Appropriated/,
        columnWord: LFA_COLUMNS,
        column: 2,
        above: "2027",
        end: /^Total$/,
      }),
    ).toThrow(/not printed over column 2/);
  });

  it("keeps a label that ends in a parenthesis", () => {
    const rows = readColumnTable(LFA_2027_TABLE_11.join("\n"), {
      header: /^\s*Revised\s+Appropriated/,
      columnWord: /^(Revised|Appropriated|Change)$/,
      column: 1,
      above: "2027",
      end: /^Revenue Estimates \(from Table 7\)$/,
    });
    const last = rows.at(-1);
    expect(last?.label).toBe("Revenue Estimates (from Table 7)");
    expect(last?.value).toBe(11888012);
    expect(rows.find((r) => r.label === "Previous Fiscal Year Budget Surplus")?.value).toBeNull();
  });

  it("reads past a figure split in another column, and refuses one split in the column read", () => {
    const spec = {
      header: /^\s*Sources\s+Actuals?\b/,
      columnWord: /^(Actuals?|Authorized|Auth\.|Adjustments|Adj\.|Total|Base)$/,
      column: 6,
      tolerance: 6,
      end: /^Lapsing Balance$/,
    };
    const [heading, header, oneTime, lapsing] = GOPB_2025_TABLE_5_SOURCES;
    const ok = readColumnTable([heading, header, oneTime].join("\n"), {
      ...spec,
      end: /^General Fund, One-time$/,
    });
    expect(ok[0]?.label).toBe("General Fund, One-time");
    expect(ok[0]?.value).toBe(-135278);
    expect(() => readColumnTable([heading, header, lapsing].join("\n"), spec)).toThrow(
      /splits the figure in the column read/,
    );
  });
});

describe("readAgencyBlock", () => {
  it("reads a block that prints its own header (FY 2026, headed Line Items)", () => {
    const block = readAgencyBlock(LFA_2026_CRIMINAL_JUSTICE.join("\n"), 2026);
    expect(block.subcommittee).toBe("Criminal Justice");
    expect(block.columnLabel).toBe("2026 Appropriated");
    expect(block.rows.find((r) => r.label === "Corrections")?.value).toBe(502195100);
    expect(block.total.value).toBe(1397942500);
  });

  it("reads a block under the Sources of Finance header, with a blank cell (FY 2023)", () => {
    const block = readAgencyBlock(LFA_2023_EOCJ.join("\n"), 2023);
    expect(block.subcommittee).toBe("Executive Offices and Criminal Justice");
    expect(block.rows.find((r) => r.label === "Juvenile Justice Services_")?.value).toBeNull();
    expect(block.rows.find((r) => r.label === "Juvenile Justice Services")?.value).toBe(104824400);
    expect(block.total.value).toBe(1299818700);
  });

  it("refuses a year that is not the block's budget year", () => {
    expect(() => readAgencyBlock(LFA_2026_CRIMINAL_JUSTICE.join("\n"), 2027)).toThrow(
      /no "2027 Appropriated" column/,
    );
  });
});

describe("folio", () => {
  it("reads LFA's chapter-page footers and GOPB's page numbers", () => {
    expect(folio("x\nOffice of the Legislative Fiscal Analyst          1-11\n", 28)).toBe(
      "printed page 1-11",
    );
    expect(folio("x\n   STATE OF UTAH   FY28 BUDGET RECOMMENDATIONS   55    .\n", 61)).toBe(
      "printed page 55",
    );
    expect(folio("no footer here", 7)).toBe("PDF page 7");
  });
});
