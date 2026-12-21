// schema/tax-breaks.ts: a report's lines keep the report's marks (never 0 for a figure it doesn't
// give), a total appears only where the report states one, and a PDF's reading is checked.
import { describe, expect, it } from "vitest";
import { validateTaxBreaksFile } from "../../schema/tax-breaks.ts";
import { firstOf, itemAt } from "../../shared/must.ts";

const base = () => ({
  schemaVersion: 1,
  placeId: "37",
  name: "North Carolina",
  report: {
    title: "A Tax Expenditure Report 2025",
    publisher: "Department of Revenue",
    edition: 2025,
    published: null,
    pageUrl: "https://example.gov/ter",
    fileUrl: "https://example.gov/ter.pdf",
    reading: "pdf",
    unit: "Millions of dollars to one decimal, shown in dollars.",
    small: "Less than $100,000",
    definitions: [
      {
        term: "Tax expenditure",
        quote: "A tax expenditure is a device that reduces the amount of tax revenue collected.",
        where: "Introduction",
      },
    ],
    totals: {
      stated: false,
      quote: "Estimates cannot be summed, the report says.",
      where: "Introduction",
    },
  },
  tables: [
    {
      id: "sales",
      tax: "Sales and Use Tax",
      title: "Sales and Use Tax (Article 5)",
      columns: [{ key: "FY25-26", label: "Fiscal year 2025-26", forecast: true }],
      rows: [
        { ref: "1", name: "Food", group: null, values: [1_460_000_000] },
        { ref: "2", name: "Small one", group: null, values: ["small"] },
      ],
      printed: [],
    },
  ],
  statedTotals: [] as unknown[],
  checks: [
    {
      what: "Table 1, Sales and Use Tax, sum of estimates",
      printed: 1_460_000_000,
      extracted: 1_460_000_000,
      tolerance: 0,
      differs: null as string | null,
    },
  ],
  sourceIds: ["tax-breaks-nc"],
  notes: [],
});

describe("tax breaks schema", () => {
  it("accepts a checked report", () => {
    expect(() => validateTaxBreaksFile(base())).not.toThrow();
  });

  it("keeps marks, never a zero for what the report doesn't give", () => {
    const f = base();
    itemAt(firstOf(f.tables).rows, 1).values = ["not a mark"];
    expect(() => validateTaxBreaksFile(f)).toThrow();
  });

  it("needs a value per column", () => {
    const f = base();
    firstOf(firstOf(f.tables).rows).values = [1, 2];
    expect(() => validateTaxBreaksFile(f)).toThrow(/values, 1 columns/);
  });

  it("refuses a total where the report doesn't state one", () => {
    const f = base();
    f.statedTotals = [
      { label: "Sum of all", amount: 1, quote: "Not stated by the report", where: "p1" },
    ];
    expect(() => validateTaxBreaksFile(f)).toThrow(/doesn't state one/);
  });

  it("refuses a PDF read without checks against its printed totals", () => {
    const f = base();
    f.checks = [];
    expect(() => validateTaxBreaksFile(f)).toThrow(/needs checks/);
  });

  it("refuses a check that fails, unless the report's own difference is said", () => {
    const f = base();
    firstOf(f.checks).extracted = 1_459_000_000;
    expect(() => validateTaxBreaksFile(f)).toThrow(/printed 1460000000/);
    firstOf(f.checks).differs = "The report's printed total is $1 million more than its lines.";
    expect(() => validateTaxBreaksFile(f)).not.toThrow();
    firstOf(f.checks).extracted = 1_460_000_000;
    expect(() => validateTaxBreaksFile(f)).toThrow();
  });

  it("needs the report's floor when a line is marked small", () => {
    const f = base();
    f.report.small = null as never;
    expect(() => validateTaxBreaksFile(f)).toThrow(/floor/);
  });
});
