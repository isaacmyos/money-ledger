// The documented alternative to the pdfplumber second reading (lib/alternate-reading.ts): an exact
// pdftotext -raw re-read of the same row, only for tables the place declares.

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { rawConfirms } from "../../pipeline/budgets/lib/alternate-reading.ts";
import { hasRaw } from "../support/raw.ts";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "fixtures/sideways-table.pdf");
const LA = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../data/raw/budgets/0644000/fy2023-adopted-budget.pdf",
);

describe("pdftotext -raw re-read of a row", () => {
  it("confirms the printed figure after the row's label, and nothing else", () => {
    expect(rawConfirms(FIXTURE, 1, "Total", 1234)).toBe(true);
    expect(rawConfirms(FIXTURE, 1, "Total", 1235)).toBe(false);
    expect(rawConfirms(FIXTURE, 1, "No such row", 1234)).toBe(false);
    expect(rawConfirms(FIXTURE, 1, "", 1234)).toBe(false);
  });

  // The raw budget books are not committed, so this check runs only where they were fetched.
  it.runIf(hasRaw(LA))(
    "reads a two-digit position count that pdfplumber spaces apart (Los Angeles Exhibit C)",
    () => {
      // pdfplumber reads "Cannibis Regulation 1 0.6 2 6"; the raw order prints "Cannibis Regulation 10.6 26".
      expect(rawConfirms(LA, 193, "Cannibis Regulation", 26)).toBe(true);
      // A figure of another row, or one digit off, is not confirmed by this row.
      expect(rawConfirms(LA, 193, "Cannibis Regulation", 27)).toBe(false);
      expect(rawConfirms(LA, 193, "Animal Services", 26)).toBe(false);
    },
  );
});
