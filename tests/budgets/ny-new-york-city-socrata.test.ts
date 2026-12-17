// New York City's NYC Open Data reader (pipeline/budgets/ny-new-york-city/socrata.ts) and its place file: query
// URLs, grouped and multi-column tables with their totals, refusal of rows it cannot read, the
// edition-based stage, and the editions' publication dates against the release dates recorded.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { BudgetCycleFile } from "../../schema/budgets.ts";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import { EDITION_SPECS } from "../../pipeline/budgets/ny-new-york-city/3651000.ts";
import {
  editionStage,
  socrataColumns,
  socrataSum,
  socrataTable,
  socrataUrl,
  wholeAmount,
} from "../../pipeline/budgets/ny-new-york-city/socrata.ts";

const DOCS: Record<string, unknown> = {
  agency: [
    { agency_name: "POLICE DEPARTMENT", amount: "6556410640" },
    { agency_name: "CITYWIDE SAVINGS INITIATIVES", amount: "-312569487" },
    { agency_name: "EMPTY AGENCY", amount: "0" },
  ],
  total: [{ amount: "6243841153" }],
  cents: [{ amount: "6243841153.00" }],
  unlabeled: [{ amount: "5" }],
  funding: [{ total: "100", city: "70", federal: "30", state: "0" }],
};

const ctx = { json: (doc: string) => DOCS[doc] } as unknown as PlaceContext;

const cite = (doc: string, alias = "amount") => ({
  doc,
  pageLabel: "NYC Open Data query: sum of Financial Plan Amount, all rows",
  table: "Expense Budget, sum of all rows",
  column: "Financial Plan Amount",
  alias,
  row: "Total of all rows",
});

const meta = (doc: string, total = "total") => ({
  id: "spending-all-funds-by-agency",
  measure: "spending" as const,
  scope: "all_funds" as const,
  dimension: "department" as const,
  basisKey: "nyc-expense-budget",
  precision: 1,
  doc,
  page: null,
  pageLabel: "NYC Open Data query: sum by Agency Name",
  title: "Expense Budget, sum by Agency Name",
  group: "agency_name",
  column: "Financial Plan Amount",
  alias: "amount",
  total: cite(total),
});

describe("New York City NYC Open Data reader", () => {
  it("builds a grouped sum query ordered by the group, and a multi-column sum", () => {
    expect(
      socrataUrl({
        dataset: "mwzb-yiwb",
        sums: [["amount", "financial_plan_amount"]],
        group: "agency_name",
        where: "publication_date='20260630' AND fiscal_year='2027'",
      }),
    ).toBe(
      "https://data.cityofnewyork.us/resource/mwzb-yiwb.json?$select=agency_name%2C%20sum(financial_plan_amount)%20AS%20amount&$where=publication_date%3D'20260630'%20AND%20fiscal_year%3D'2027'&$group=agency_name&$order=agency_name&$limit=5000",
    );
    expect(
      socrataUrl({
        dataset: "39g5-gbp3",
        sums: [
          ["total", "t"],
          ["city", "c"],
        ],
        where: "x='1'",
      }),
    ).toBe(
      "https://data.cityofnewyork.us/resource/39g5-gbp3.json?$select=sum(t)%20AS%20total%2C%20sum(c)%20AS%20city&$where=x%3D'1'",
    );
    expect(() => socrataUrl({ dataset: "x", sums: [], where: "y" })).toThrow(/at least one/);
  });

  it("reads whole sums, with or without zero cents, and refuses anything else", () => {
    expect(wholeAmount("117791473676", "t")).toBe(117791473676);
    expect(wholeAmount("128025895111.00", "t")).toBe(128025895111);
    expect(wholeAmount("-15000000.00", "t")).toBe(-15000000);
    expect(() => wholeAmount("12.50", "t")).toThrow(/whole sum/);
    expect(() => wholeAmount(12, "t")).toThrow(/whole sum/);
    expect(() => wholeAmount(undefined, "t")).toThrow(/whole sum/);
  });

  it("reads lines from the grouped query and the total from the sum query, keeping negatives and leaving out zeros", () => {
    const table = socrataTable(ctx, meta("agency"));
    expect(table.lines.map((l) => [l.original, l.name, l.amount])).toEqual([
      ["POLICE DEPARTMENT", "Police Department", 6556410640],
      ["CITYWIDE SAVINGS INITIATIVES", "Citywide Savings Initiatives", -312569487],
    ]);
    expect(table.total.amount).toBe(6243841153);
    expect(table.lines[0]?.receipt).toMatchObject({
      doc: "agency",
      page: null,
      row: "POLICE DEPARTMENT",
      column: "Financial Plan Amount",
    });
    expect(socrataTable(ctx, meta("agency", "cents")).total.amount).toBe(6243841153);
  });

  it("refuses a row without a group label, a non-query page, or a sum query with several rows", () => {
    expect(() => socrataTable(ctx, meta("unlabeled"))).toThrow(/has no agency_name/);
    expect(() => socrataTable(ctx, { ...meta("agency"), page: 3 })).toThrow(/has no page/);
    expect(() => socrataSum(ctx, cite("agency"))).toThrow(/expected one row/);
  });

  it("reads a multi-column query as one line per column, its total from the same query", () => {
    const table = socrataColumns(ctx, {
      ...meta("funding"),
      dimension: "fund",
      columns: [
        { alias: "city", label: "City Funds", column: "City Funds Financial Plan Amount" },
        { alias: "federal", label: "Federal Funds", column: "Federal Funds Financial Plan Amount" },
        { alias: "state", label: "State Funds", column: "State  Funds Financial Plan Amount" },
      ],
      total: cite("funding", "total"),
    });
    expect(table.lines.map((l) => [l.name, l.amount, l.receipt.column])).toEqual([
      ["City Funds", 70, "City Funds Financial Plan Amount"],
      ["Federal Funds", 30, "Federal Funds Financial Plan Amount"],
    ]);
    expect(table.total.amount).toBe(100);
    expect(() =>
      socrataColumns(ctx, { ...meta("funding"), columns: [], total: cite("total") }),
    ).toThrow(/not in funding/);
  });

  it("takes the stage from the edition: Preliminary and Executive are proposed, Adopted adopted", () => {
    expect(editionStage("Preliminary")).toBe("proposed");
    expect(editionStage("Executive")).toBe("proposed");
    expect(editionStage("Adopted")).toBe("adopted");
    expect(() => editionStage("Modified" as never)).toThrow(/Unknown/);
  });
});

describe("New York City editions", () => {
  it("reads three editions per fiscal year, each once", () => {
    const keys = EDITION_SPECS.map((e) => `${e.fiscalYear}-${e.edition}`);
    expect(new Set(keys).size).toBe(keys.length);
    const years = [...new Set(EDITION_SPECS.map((e) => e.fiscalYear))];
    for (const fy of years)
      expect(
        EDITION_SPECS.filter((e) => e.fiscalYear === fy)
          .map((e) => e.edition)
          .sort(),
      ).toEqual(["Adopted", "Executive", "Preliminary"]);
  });

  const dir = join(import.meta.dirname, "..", "..", "data", "budgets", "3651000");
  it.skipIf(!existsSync(dir))(
    "dates each proposal's release on the publication date of its edition's rows",
    () => {
      const years = [...new Set(EDITION_SPECS.map((e) => e.fiscalYear))];
      for (const fy of years) {
        const file = JSON.parse(readFileSync(join(dir, `fy${fy}.json`), "utf8")) as BudgetCycleFile;
        const released = file.events
          .filter((e) => e.kind === "proposed_released")
          .map((e) => e.date.replace(/-/g, ""))
          .sort();
        const published = EDITION_SPECS.filter(
          (e) => e.fiscalYear === fy && e.edition !== "Adopted",
        )
          .map((e) => e.expenseDate)
          .sort();
        expect(released, `fy${fy}`).toEqual(published);
      }
    },
  );
});
