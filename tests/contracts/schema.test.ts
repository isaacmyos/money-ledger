// schema/contracts.ts refuses files whose lists don't add up or whose definitions are missing.
import { describe, expect, it } from "vitest";
import { validateContractsFile } from "../../schema/contracts.ts";

const period = {
  year: 2025,
  label: "Calendar year 2025",
  complete: true,
  count: 3,
  total: 300,
  byAgency: [
    { name: "Department of Streets", amount: 200, count: 2 },
    { name: "Not recorded", amount: 100, count: 1 },
  ],
  vendors: {
    rows: [{ name: "Acme Paving Inc", amount: 200, count: 2, kind: "o" }],
    otherNamed: 0,
    notNamed: 100,
    notNamedCount: 1,
  },
  byMethod: { rows: [{ name: "Bid", amount: 300, count: 3 }], other: 0, otherCount: 0 },
};

const file = (over: Record<string, unknown> = {}, p: Record<string, unknown> = {}) => ({
  schemaVersion: 1,
  placeId: "1714000",
  name: "Chicago",
  kind: "city",
  notes: ["Contract values are not payments."],
  datasets: [
    {
      id: "test-contracts",
      name: "Contracts",
      publisher: "City",
      url: "https://example.gov/contracts",
      record: "contracts",
      basis: "awarded",
      yearKind: "calendar",
      yearDefinition: "Contracts counted in the calendar year of their approval date, as recorded.",
      value: "award",
      valueDefinition: "The amount awarded, as the source records it; not money paid by the City.",
      coverage: "Every contract the City approved, as its procurement system records them.",
      agencyField: "Department",
      methodField: "Procurement type",
      asOf: "2026-12-01",
      periods: [{ ...period, ...p }],
      sourceIds: ["contracts-test"],
      notes: [],
      ...over,
    },
  ],
});

describe("schema/contracts.ts", () => {
  it("accepts a file whose lists add up", () => {
    expect(() => validateContractsFile(file())).not.toThrow();
  });

  it("refuses vendors, agencies or methods that don't add up to the total", () => {
    expect(() => validateContractsFile(file({}, { total: 301 }))).toThrow(/sum/);
    expect(() =>
      validateContractsFile(file({}, { vendors: { ...period.vendors, notNamed: 99 } })),
    ).toThrow(/vendors sum/);
    expect(() =>
      validateContractsFile(file({}, { byMethod: { ...period.byMethod, other: 1 } })),
    ).toThrow(/methods/);
  });

  it("keeps fields and lists together, and a list of active contracts as one period", () => {
    expect(() => validateContractsFile(file({ agencyField: null }))).toThrow(/agencyField/);
    expect(() => validateContractsFile(file({ methodField: null }))).toThrow(/methodField/);
    expect(() => validateContractsFile(file({ basis: "active" }))).toThrow(/active/);
    expect(() =>
      validateContractsFile(file({ basis: "active" }, { label: "Active on December 1, 2026" })),
    ).not.toThrow();
  });

  it("asks for definitions in words", () => {
    expect(() => validateContractsFile(file({ valueDefinition: "Amount" }))).toThrow();
  });
});
