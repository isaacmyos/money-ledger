// Massachusetts readers (pipeline/budgets/ma/readers.ts) and the edition-based stage
// (pipeline/budgets/ma/25.ts): budget.digital.mass.gov page data, Section 1A revenue, CTHRU query
// URLs and sums, and refusal of anything they cannot read.
import { describe, expect, it } from "vitest";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import { editionStage } from "../../pipeline/budgets/ma/25.ts";
import {
  cthruTable,
  cthruUrl,
  dropFootnoteStars,
  millions,
  section1aTable,
  shoutingAliases,
  socrataDollars,
  summaryTable,
  visibleLabel,
} from "../../pipeline/budgets/ma/readers.ts";

const page = (content: unknown, title = "Summary FY27 Budget") => ({
  result: { data: { site: { siteMetadata: { title } }, content } },
});

const SUMMARY = page({
  budgetSummary: {
    headers: [
      { name: "State Organization", value: "organization" },
      { name: "FY 2027 GAA", value: "gaa", footnote: "1" },
    ],
    total: { organization: "Total", gaa: 300 },
    data: [
      { organization: "Judiciary", gaa: 100 },
      { organization: "Legislature", gaa: 200 },
      { organization: "Blank Office", gaa: null },
    ],
    footnotes: [{ index: "1", text: "GAA: General Appropriations Act" }],
  },
});

const SECTION_1A = page(
  {
    totalTable: {
      title: "Fiscal Year 2027 Revenue by Source and Fund (in millions)",
      headers: [{ name: "All Budgeted Funds", value: "allBudgetedFunds" }],
      data: [{ source: "Tax Transfers" }, { source: "Non-Tax Revenue Total" }],
    },
    tables: [
      {
        title: "Tax Transfers",
        headers: [{ name: "All Budgeted Funds", value: "allBudgetedFunds" }],
        data: [
          { source: '<a href="x">Sales Tax Transfer to the MBTA</a>', allBudgetedFunds: -1444.3 },
          { source: "Surtax Transfer***", allBudgetedFunds: -1725 },
          { source: "Tax Transfers", allBudgetedFunds: -3169.3 },
        ],
      },
      {
        title: "Non-Tax Revenue",
        headers: [{ name: "All Budgeted Funds", value: "allBudgetedFunds" }],
        data: [
          { source: "Federal Reimbursements", allBudgetedFunds: 15828.8 },
          { source: "Public Utilities", allBudgetedFunds: 0 },
          { source: "Non-Tax Revenue Total", allBudgetedFunds: 15828.8 },
          { source: "Grand Total", allBudgetedFunds: 12659.5 },
        ],
      },
    ],
  },
  "Governor's FY27 Budget Recommendation",
);

const REPEATS = page({
  totalTable: {
    title: "T",
    headers: [{ name: "All Budgeted Funds", value: "allBudgetedFunds" }],
    data: [],
  },
  tables: [
    {
      title: "House 1 Tax Initiatives",
      headers: [{ name: "All Budgeted Funds", value: "allBudgetedFunds" }],
      data: [
        { source: "Sales Tax Acceleration", allBudgetedFunds: 306 },
        { source: "Transferred to Off-Budget Trusts", allBudgetedFunds: -277.4 },
        { source: "Vaping", allBudgetedFunds: 6 },
        { source: "Transferred to Off-Budget Trusts", allBudgetedFunds: -0.2 },
        { source: "Grand Total", allBudgetedFunds: 34.4 },
      ],
    },
  ],
});

const DOCS: Record<string, unknown> = {
  summary: SUMMARY,
  section1a: SECTION_1A,
  repeats: REPEATS,
  departments: [
    { department_name: "DEPARTMENT of AGRICULTURAL RESOURCES", amount: "35000000.0" },
    { department_name: "Division of Occupational Licensure", amount: "20000000" },
    { department_name: "EMPTY OFFICE", amount: "0.0" },
  ],
  total: [{ amount: "55000000.0" }],
  cents: [{ department_name: "X", amount: "12.50" }],
};

const ctx = { json: (doc: string) => DOCS[doc] } as unknown as PlaceContext;

const meta = (doc: string) => ({
  id: "t",
  measure: "spending" as const,
  scope: "all_funds" as const,
  dimension: "department" as const,
  basisKey: "b",
  precision: 1,
  doc,
  page: null,
  pageLabel: "label",
  title: "Title",
});

describe("Massachusetts budget.digital.mass.gov reader", () => {
  it("reads one column of a summary tab with its printed Total, the footnote spelled out", () => {
    const { table, column } = summaryTable(ctx, {
      ...meta("summary"),
      tab: "budgetSummary",
      field: "gaa",
      header: "FY 2027 GAA",
      footnoteInLabel: true,
    });
    expect(column).toBe("FY 2027 GAA (GAA: General Appropriations Act)");
    expect(table.lines.map((l) => [l.name, l.amount])).toEqual([
      ["Judiciary", 100],
      ["Legislature", 200],
    ]);
    expect(table.total.amount).toBe(300);
    expect(table.total.receipt).toMatchObject({ row: "Total", column, page: null });
  });

  it("refuses a column whose header is not the one expected", () => {
    expect(() =>
      summaryTable(ctx, {
        ...meta("summary"),
        tab: "budgetSummary",
        field: "gaa",
        header: "FY 2026 GAA",
      }),
    ).toThrow(/headed "FY 2027 GAA"/);
  });

  it("reads Section 1A sources, skipping subtotals, with the Grand Total as the total", () => {
    const { table } = section1aTable(ctx, {
      ...meta("section1a"),
      measure: "revenue",
      dimension: "source",
      precision: 100_000,
      field: "allBudgetedFunds",
      header: "All Budgeted Funds",
    });
    expect(table.lines.map((l) => [l.original, l.amount])).toEqual([
      ["Sales Tax Transfer to the MBTA", -1_444_300_000],
      ["Surtax Transfer", -1_725_000_000],
      ["Federal Reimbursements", 15_828_800_000],
    ]);
    expect(table.total.amount).toBe(12_659_500_000);
    expect(table.total.receipt.row).toBe("Grand Total");
  });

  it("names a repeated source row for the row above it", () => {
    const { table } = section1aTable(ctx, {
      ...meta("repeats"),
      field: "allBudgetedFunds",
      header: "All Budgeted Funds",
    });
    expect(table.lines.map((l) => [l.name, l.original])).toEqual([
      ["Sales Tax Acceleration", "Sales Tax Acceleration"],
      [
        "Sales Tax Acceleration: Transferred to Off-Budget Trusts",
        "Transferred to Off-Budget Trusts",
      ],
      ["Vaping", "Vaping"],
      ["Vaping: Transferred to Off-Budget Trusts", "Transferred to Off-Budget Trusts"],
    ]);
  });

  it("converts millions to one decimal into dollars and refuses finer figures", () => {
    expect(millions(6827.9, "x")).toBe(6_827_900_000);
    expect(millions(-0.2, "x")).toBe(-200_000);
    expect(() => millions(1.25, "x")).toThrow(/more than one decimal/);
    expect(() => millions("1", "x")).toThrow();
  });

  it("tidies page-data labels", () => {
    expect(visibleLabel('<a href="y" target="_blank">Sales Tax Transfer to the MSBA</a>')).toBe(
      "Sales Tax Transfer to the MSBA",
    );
    expect(dropFootnoteStars("Surtax Transfer to Education and Transportation Fund***")).toBe(
      "Surtax Transfer to Education and Transportation Fund",
    );
  });
});

describe("Massachusetts CTHRU reader", () => {
  it("builds a grouped sum query ordered by the group, and a filtered plain sum", () => {
    expect(cthruUrl({ fiscalYear: 2027, group: "fund_name" })).toBe(
      "https://cthru.data.socrata.com/resource/kv7m-35wn.json?$select=fund_name%2C%20sum(original_enacted_budget)%20AS%20amount&$where=fiscal_year%3D2027&$group=fund_name&$order=fund_name&$limit=5000",
    );
    expect(cthruUrl({ fiscalYear: 2024, where: "fund_number='0010'" })).toBe(
      "https://cthru.data.socrata.com/resource/kv7m-35wn.json?$select=sum(original_enacted_budget)%20AS%20amount&$where=fiscal_year%3D2024%20AND%20fund_number%3D'0010'",
    );
  });

  it("reads whole-dollar sums and refuses cents", () => {
    expect(socrataDollars("60229836980.0", "x")).toBe(60_229_836_980);
    expect(socrataDollars("12", "x")).toBe(12);
    expect(() => socrataDollars("12.50", "x")).toThrow(/whole-dollar/);
  });

  it("builds a table from a grouped query, title-casing shouting labels and leaving out zeros", () => {
    const table = cthruTable(ctx, {
      ...meta("departments"),
      group: "department_name",
      column: "Original Enacted Budget",
      total: { doc: "total", pageLabel: "q", table: "t", column: "Original Enacted Budget" },
    });
    expect(table.lines.map((l) => [l.name, l.original, l.amount])).toEqual([
      ["Department of Agricultural Resources", "DEPARTMENT of AGRICULTURAL RESOURCES", 35_000_000],
      ["Division of Occupational Licensure", "Division of Occupational Licensure", 20_000_000],
    ]);
    expect(table.total.amount).toBe(55_000_000);
    expect(() =>
      cthruTable(ctx, {
        ...meta("cents"),
        group: "department_name",
        column: "Original Enacted Budget",
        total: { doc: "total", pageLabel: "q", table: "t", column: "Original Enacted Budget" },
      }),
    ).toThrow(/whole-dollar/);
  });

  it("aliases only labels that are nearly all capitals", () => {
    expect(
      shoutingAliases([
        "EXECUTIVE OFFICE for ADMINISTRATION and FINANCE",
        "Supplier Diversity Office",
        "SENATE",
      ]),
    ).toEqual({
      "EXECUTIVE OFFICE for ADMINISTRATION and FINANCE":
        "Executive Office for Administration and Finance",
    });
  });
});

describe("Massachusetts stage from the edition", () => {
  it("reads the Governor's recommendation as proposed and the budget summary as adopted", () => {
    expect(editionStage("Governor's FY27 Budget Recommendation", 2027)).toBe("proposed");
    expect(editionStage("Summary FY27 Budget", 2027)).toBe("adopted");
  });

  it("refuses another year's edition or an unknown site", () => {
    expect(() => editionStage("Governor's FY26 Budget Recommendation", 2027)).toThrow();
    expect(() => editionStage("Capital Investment Plan FY27", 2027)).toThrow();
  });
});
