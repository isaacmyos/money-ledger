// The Austin book reader (pipeline/budgets/tx-austin/books.ts): the stage from the book's edition, the
// printed folio, and a table read across one row of the "by fund type" summary.
import { describe, expect, it } from "vitest";
import {
  FUND_TYPE_COLUMNS,
  editionStage,
  folioLabel,
  fundTypeRowTable,
} from "../../pipeline/budgets/tx-austin/books.ts";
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

// From the 2026-27 Approved Budget, Volume II, printed page 31 (in thousands).
const MAJOR = [
  "                                                                                                    Internal      Special           Debt",
  "                                             General          Reserves          Enterprise           Service       Revenue        Retirement              Total",
  "All Funds Expenditures and Transfers Out",
  "   Personnel                           $1,048,931                      $0          $1,008,956        $360,747    $23,855                   $0 $2,442,489",
  "   Indirect Costs and Transfers            $33,264               $244,645          $1,543,635         $15,994   $263,481              $65,607 $2,166,628",
  "Total Requirements                     $1,543,721               $254,080           $4,381,367      $1,086,908   $669,431           $1,020,500 $8,956,007",
  "          Less: Interfund Transfers**    ($401,780)             ($74,035)         ($1,138,793)      ($270,412) ($166,578)           ($266,752) ($2,318,350)",
  "",
  "Net Total Requirements                        $1,141,941        $180,045          $3,242,574         $816,496      $502,853          $753,748      $6,637,657",
  "",
  "                                                                                                                                                                 31",
].join("\n");

const meta = {
  id: "t",
  measure: "spending" as const,
  scope: "all_funds" as const,
  dimension: "fund" as const,
  basisKey: "b",
  precision: 1000,
  scale: 1000,
  doc: "book",
  page: 31,
  pageLabel: "printed page 31",
  title: "Major Funding Sources ...",
  layout: {
    start: /^\s*All Funds Expenditures and Transfers Out\s*$/,
    end: /^Net Total Requirements$/,
    columns: 7,
  },
};

describe("Austin books", () => {
  it("reads the stage from the edition only", () => {
    expect(editionStage("Proposed Budget")).toBe("proposed");
    expect(editionStage("Approved Budget")).toBe("adopted");
    expect(() => editionStage("Budget as Amended")).toThrow(/not an edition/);
    expect(() => editionStage("2026-27 Approved")).toThrow(/not an edition/);
  });

  it("confirms the printed folio against the page index", () => {
    const ctx = context({ 31: MAJOR, 32: MAJOR });
    expect(folioLabel(ctx, "book", 31)).toBe("printed page 31");
    expect(() => folioLabel(ctx, "book", 32)).toThrow(/folio is 31, not 32/);
  });

  it("reads a table across the Net Total Requirements row", () => {
    const table = fundTypeRowTable(context({ 31: MAJOR }), {
      ...meta,
      row: /^Net Total Requirements$/,
    });
    expect(table.lines.map((l) => l.original)).toEqual(FUND_TYPE_COLUMNS.slice(0, -1));
    expect(table.lines[0]?.amount).toBe(1_141_941_000);
    expect(table.lines[0]?.receipt).toMatchObject({
      row: "Net Total Requirements",
      column: "General",
      page: 31,
    });
    expect(table.total.amount).toBe(6_637_657_000);
    expect(table.total.receipt.column).toBe("Total");
    const sum = table.lines.reduce((acc, l) => acc + l.amount, 0);
    expect(Math.abs(sum - table.total.amount)).toBeLessThanOrEqual(3500);
  });

  it("does not take the Total Requirements row for the net row", () => {
    const table = fundTypeRowTable(context({ 31: MAJOR }), {
      ...meta,
      row: /^Total Requirements$/,
    });
    expect(table.total.amount).toBe(8_956_007_000);
    expect(table.lines.map((l) => l.amount)).toContain(1_543_721_000);
  });

  it("refuses a precision that is not the printed unit", () => {
    expect(() =>
      fundTypeRowTable(context({ 31: MAJOR }), {
        ...meta,
        precision: 1,
        row: /^Total Requirements$/,
      }),
    ).toThrow(/precision/);
  });
});
