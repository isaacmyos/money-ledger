// Raleigh's ArcGIS open-data reader (pipeline/budgets/nc-raleigh/arcgis.ts) and place file: query
// URLs, tables read for one budget year with their totals from a separate sum query, refusal of
// responses it cannot read, and the adopted-only stage of every snapshot.
import { describe, expect, it } from "vitest";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import { RALEIGH } from "../../pipeline/budgets/nc-raleigh/3755000.ts";
import {
  arcgisSum,
  arcgisTable,
  arcgisUrl,
  wholeDollars,
} from "../../pipeline/budgets/nc-raleigh/arcgis.ts";

const feature = (attributes: Record<string, unknown>) => ({ attributes });

const DOCS: Record<string, unknown> = {
  byFund: {
    features: [
      feature({ Budget_Year: 2018, Fund_Description: "General Fund", amount: 490607875 }),
      feature({ Budget_Year: 2019, Fund_Description: "General Fund", amount: 509116788 }),
      feature({ Budget_Year: 2019, Fund_Description: "Housing Bond Fund", amount: 0 }),
      feature({
        Budget_Year: 2019,
        Fund_Description: "Public Utilities Fund",
        amount: 235472453.00000003,
      }),
    ],
  },
  total: {
    features: [
      feature({ Budget_Year: 2018, amount: 1 }),
      feature({ Budget_Year: 2019, amount: 744589241 }),
    ],
  },
  short: { features: [feature({ Budget_Year: 2019, amount: 744589240 })] },
  twice: {
    features: [
      feature({ Budget_Year: 2019, amount: 1 }),
      feature({ Budget_Year: 2019, amount: 2 }),
    ],
  },
  truncated: { features: [], exceededTransferLimit: true },
  unlabeled: { features: [feature({ Budget_Year: 2019, amount: 5 })] },
  cents: { features: [feature({ Budget_Year: 2019, Fund_Description: "X", amount: 12.5 })] },
  error: { error: { code: 400, message: "" } },
};

const ctx = { json: (doc: string) => DOCS[doc] } as unknown as PlaceContext;

const cite = (doc: string) => ({
  doc,
  pageLabel: "ArcGIS query on Adopted Expense Budget: sum by Budget_Year; row Budget_Year 2019",
  table: "Adopted Expense Budget, sum by Budget_Year",
  column: "Adopted Expense Budget: Budget_Amount, Budget_Year 2019",
});

const meta = (doc: string, total = "total") => ({
  id: "spending-all-funds-by-fund",
  measure: "spending" as const,
  scope: "all_funds" as const,
  dimension: "fund" as const,
  basisKey: "raleigh-adopted-expense-dataset",
  precision: 1,
  doc,
  page: null,
  pageLabel: "ArcGIS query on Adopted Expense Budget: sum by Budget_Year and Fund_Description",
  title: "Adopted Expense Budget, sum by Budget_Year and Fund_Description",
  group: "Fund_Description",
  column: "Adopted Expense Budget: Budget_Amount, Budget_Year 2019",
  fiscalYear: 2019,
  total: cite(total),
});

describe("Raleigh ArcGIS reader", () => {
  it("builds a statistics query URL grouped by Budget_Year, ordered for stable bytes", () => {
    expect(arcgisUrl({ service: "Adopted_Expense_Budget", group: "Fund_Description" })).toBe(
      "https://services.arcgis.com/v400IkDOw1ad7Yad/arcgis/rest/services/Adopted_Expense_Budget/FeatureServer/0/query?where=1%3D1&groupByFieldsForStatistics=Budget_Year%2CFund_Description&outStatistics=%5B%7B%22statisticType%22%3A%22sum%22%2C%22onStatisticField%22%3A%22Budget_Amount%22%2C%22outStatisticFieldName%22%3A%22amount%22%7D%5D&orderByFields=Budget_Year%2CFund_Description&f=json",
    );
    expect(
      arcgisUrl({ service: "Adopted_Revenue_Budget", where: "Fund_Description = 'General Fund'" }),
    ).toContain(
      "where=Fund_Description%20%3D%20'General%20Fund'&groupByFieldsForStatistics=Budget_Year&",
    );
  });

  it("reads one year's lines and its total from the sum query, leaving out zero rows", () => {
    const table = arcgisTable(ctx, meta("byFund"));
    expect(table.lines.map((l) => [l.original, l.amount])).toEqual([
      ["General Fund", 509116788],
      ["Public Utilities Fund", 235472453],
    ]);
    expect(table.lines[0]?.receipt).toMatchObject({
      doc: "byFund",
      page: null,
      row: "General Fund",
      column: "Adopted Expense Budget: Budget_Amount, Budget_Year 2019",
    });
    expect(table.total.amount).toBe(744589241);
    expect(table.total.receipt).toMatchObject({
      doc: "total",
      row: "Budget_Year 2019",
      page: null,
    });
  });

  it("keeps the sum query's total as served even when the lines disagree (the sum check catches it)", () => {
    const table = arcgisTable(ctx, meta("byFund", "short"));
    const sum = table.lines.reduce((a, l) => a + l.amount, 0);
    expect(sum - table.total.amount).toBe(1);
  });

  it("refuses truncated, error, unlabeled and fractional responses and a sum with several rows", () => {
    expect(() => arcgisTable(ctx, meta("truncated"))).toThrow(/exceededTransferLimit/);
    expect(() => arcgisTable(ctx, meta("error"))).toThrow(/not an ArcGIS query response|error/);
    expect(() => arcgisTable(ctx, meta("unlabeled"))).toThrow(/has no Fund_Description/);
    expect(() => arcgisTable(ctx, meta("cents"))).toThrow(/whole-dollar/);
    expect(() => arcgisSum(ctx, cite("twice"), 2019)).toThrow(/expected one row/);
    expect(() => arcgisSum(ctx, cite("total"), 2020)).toThrow(/expected one row/);
    expect(wholeDollars(-42, "x")).toBe(-42);
    expect(() => wholeDollars("42", "x")).toThrow();
  });
});

describe("Raleigh place file", () => {
  it("reads only the City's adopted datasets, each query once, over https", () => {
    const urls = RALEIGH.documents.map((d) => d.url);
    expect(new Set(urls).size).toBe(urls.length);
    for (const d of RALEIGH.documents) {
      expect(d.url).toMatch(
        /^https:\/\/services\.arcgis\.com\/v400IkDOw1ad7Yad\/arcgis\/rest\/services\/Adopted_(Expense|Revenue)_Budget\/FeatureServer\/0\/query\?/,
      );
      expect(d.title).toMatch(/Adopted (Expense|Revenue) Budget/);
      expect(d.format).toBe("json");
    }
    expect(RALEIGH.fiscalYearStartMonth).toBe(7);
  });
});
