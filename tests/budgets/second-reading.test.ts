// The second reading's fingerprint (pipeline/budgets/lib/fingerprint.ts): a place that asks for it
// reads its PDF pages once, stores the hash of the confirmed figures, and later runs that find the
// same hash skip the pdfplumber pass.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { BudgetCite, BudgetCycleFile } from "../../schema/budgets.ts";
import { assembleCycles } from "../../pipeline/budgets/lib/assemble.ts";
import { figureFingerprint } from "../../pipeline/budgets/lib/fingerprint.ts";
import { hasPdfplumber } from "../../pipeline/lib/pdf.ts";
import type {
  CycleDraft,
  LoadedDocument,
  PlaceBudgetSpec,
} from "../../pipeline/budgets/lib/place.ts";
import { itemAt } from "../../shared/must.ts";
import { fakeContext } from "../support/budget-context.ts";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "fixtures/sideways-table.pdf");
const SHA = "d".repeat(64);

const docs = new Map<string, LoadedDocument>([
  [
    "book",
    {
      spec: {
        id: "book",
        title: "Fiscal Year 2027 Adopted Budget",
        publisher: "Test State",
        url: "https://example.gov/book.pdf",
        format: "pdf",
        file: "book.pdf",
        coversYear: 2027,
        terms: "public",
      },
      absPath: FIXTURE,
      document: {
        id: "book",
        title: "Fiscal Year 2027 Adopted Budget",
        publisher: "Test State",
        url: "https://example.gov/book.pdf",
        format: "pdf",
        sha256: SHA,
        bytes: 1,
        retrieved: "2026-12-12",
        pages: 2,
        sourceId: "budgets-test-book",
      },
    },
  ],
]);

const cite = (row: string): BudgetCite => ({
  doc: "book",
  page: 1,
  pageLabel: "printed page 1",
  table: "Upright summary",
  row,
  column: "FY 2027 Adopted Budget",
});

/** One adopted snapshot whose single figure is printed on page 1 of the fixture as "Total 1,234". */
function spec(amount: number, fingerprint: boolean): PlaceBudgetSpec {
  const draft: CycleDraft = {
    cycle: "fy2027",
    cycleLabel: "Fiscal year 2027",
    cadence: "annual",
    events: [],
    notes: [],
    snapshots: [
      {
        id: "fy2027-adopted",
        fiscalYear: 2027,
        stage: "adopted",
        stageLabel: "Adopted",
        role: "budget_year",
        columnLabel: "FY 2027 Adopted Budget",
        totals: [
          {
            measure: "spending",
            scope: "all_funds",
            basisKey: "all",
            basis: "all funds",
            value: { amount, receipt: cite("Total") },
          },
        ],
        tables: [],
        notes: [],
      },
    ],
  };
  return {
    placeId: "99",
    placeName: "Test State",
    fiscalYearStartMonth: 7,
    documents: [],
    secondReadingFingerprint: fingerprint,
    cycles: () => [draft],
    census: { comparisons: [], unavailable: "test" },
  };
}

const ctx = fakeContext({});
const assemble = (s: PlaceBudgetSpec, trusted?: Map<string, string>): BudgetCycleFile =>
  itemAt(assembleCycles(s, docs, ctx, true, trusted), 0);
const secondReading = (f: BudgetCycleFile) => f.checks.find((c) => c.id === "second-reading");

describe.skipIf(!hasPdfplumber())("second reading with a fingerprint", () => {
  it("stores nothing extra unless the place asks, so existing places regenerate unchanged", () => {
    const check = secondReading(assemble(spec(1234, false)));
    expect(check).toBeDefined();
    expect(check).not.toHaveProperty("fingerprint");
  });

  it("stores the hash of the figures once every one is confirmed", () => {
    const s = spec(1234, true);
    const check = secondReading(assemble(s));
    const expected = figureFingerprint(
      s.cycles(fakeContext({}))[0]?.snapshots ?? [],
      new Map([["book", { format: "pdf", sha256: SHA }]]),
    );
    expect(check?.fingerprint).toBe(expected);
  });

  it("blocks a figure pdfplumber cannot read, and stores nothing for it", () => {
    expect(() => assemble(spec(9999, true))).toThrow(/not read by pdfplumber/);
  });

  it("skips the page reading when the committed fingerprint matches, and reads again when it does not", () => {
    const good = secondReading(assemble(spec(1234, true)))?.fingerprint as string;
    // 9999 is not on the page: only a skipped reading lets it through, which is what a matching
    // fingerprint means (the same figures were confirmed before). A different one is read again.
    const forged = spec(9999, true);
    const real = figureFingerprint(
      forged.cycles(fakeContext({}))[0]?.snapshots ?? [],
      new Map([["book", { format: "pdf", sha256: SHA }]]),
    ) as string;
    expect(secondReading(assemble(forged, new Map([["fy2027", real]])))?.fingerprint).toBe(real);
    expect(() => assemble(forged, new Map([["fy2027", good]]))).toThrow(/not read by pdfplumber/);
  });
});
