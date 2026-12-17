// The City of Billings's book readers (pipeline/budgets/mt-billings/books.ts) and its documents
// (pipeline/budgets/mt-billings/documents.ts). Page text copied from the FY 2027 book and shortened
// (totals recomputed for the rows kept).
import { describe, expect, it } from "vitest";
import {
  FUND_TYPES,
  folio,
  pageTitle,
  readColumnTable,
  readFundTypeTotals,
} from "../../pipeline/budgets/mt-billings/books.ts";
import { BOOKS, DOCUMENTS, bookFor } from "../../pipeline/budgets/mt-billings/documents.ts";

// FY 2027 book, PDF page 270 (printed page 236), shortened.
const FUND_0100 = [
  "                                                                              GENERAL OPERATING FUND",
  "                                                                                     OPERATING BUDGET",
  "FUND 0100",
  "                                                     ACTUAL              ACTUAL              BUDGET               ESTIMATE             APPROVED",
  "                                                     FY 24               FY 25                FY 26                FY 26                 FY 27",
  "",
  "",
  "FUND BALANCE BEGINNING                           $   12,754,877      $   11,664,202      $    12,929,744      $    13,401,169      $    14,279,475",
  "",
  "",
  "REVENUES:",
  "            TAXES                                $   22,520,871      $   22,838,371      $    22,950,496      $    22,831,981      $    23,999,863",
  "            SPECIAL ASSESSMENTS                         11,650                       -                    -                    -                     -",
  "            CONTRIBUTIONS / DONATIONS                                                -",
  "            DEBT PROCEEDS",
  "            MISCELLANEOUS                               18,673                8,776                       -           13,330                         -",
  "",
  "",
  "TOTAL REVENUE                                    $   22,551,194      $   22,847,147      $    22,950,496      $    22,845,311      $    23,999,863",
  "",
  "",
  "EXPENDITURES:",
  "            MAYOR AND CITY COUNCIL               $     310,397       $     393,870       $      467,713       $      454,057       $       412,722",
  "            PARKS, RECREATION AND PUBLIC LANDS        5,195,940             41,599                                             -",
  "            NON-DEPARTMENTAL                         30,017,699          32,668,022           32,733,328           32,532,700           33,810,682",
  "",
  "",
  "TOTAL EXPENDITURES                               $   35,524,036      $   33,103,491      $    33,201,041      $    32,986,757      $    34,223,404",
  "",
  "",
  "                                                         236",
].join("\n");

// FY 2027 book, PDF page 262 (printed page 230), shortened.
const FUND_TYPES_PAGE = [
  "                                                                SUMMARY",
  "                                                               ALL FUNDS",
  "                                                            OPERATING BUDGET",
  "                                                                  FY 27",
  "",
  "                                                            SPECIAL            DEBT             CAPITAL                            INTERNAL",
  "                                          GENERAL           REVENUE           SERVICE          PROJECTS      ENTERPRISE             SERVICE       PERMANENT",
  "",
  "TOTAL REVENUES                        $    45,589,493   $ 180,278,038     $    5,591,640   $     6,418,401   $ 188,074,402     $    39,653,389    $    66,337",
  "TOTAL EXPENDITURES                    $    46,509,960   $ 175,918,532     $    5,119,317   $     5,191,389   $ 169,177,047     $    44,789,538    $    54,000",
  "",
  "                                                                    230",
].join("\n");

describe("Billings book readers", () => {
  it("reads the fund 0100 page by column, placing figures under blank cells", () => {
    const t = readColumnTable({ page: 270, text: FUND_0100 });
    expect(t.columns).toEqual([
      "ACTUAL FY 24",
      "ACTUAL FY 25",
      "BUDGET FY 26",
      "ESTIMATE FY 26",
      "APPROVED FY 27",
    ]);
    const approved = t.expenditures.rows.map((r) => [r[4]?.label, r[4]?.amount]);
    expect(approved).toEqual([
      ["MAYOR AND CITY COUNCIL", 412_722],
      ["PARKS, RECREATION AND PUBLIC LANDS", null],
      ["NON-DEPARTMENTAL", 33_810_682],
    ]);
    // The Parks row prints two actuals and a dash under the estimate; the budget columns are blank.
    const parks = t.expenditures.rows[1]?.map((c) => c.amount);
    expect(parks).toEqual([5_195_940, 41_599, null, null, null]);
    expect(t.expenditures.total[4]?.amount).toBe(34_223_404);
    expect(t.revenues.rows.map((r) => r[0]?.label)).toEqual([
      "TAXES",
      "SPECIAL ASSESSMENTS",
      "CONTRIBUTIONS / DONATIONS",
      "DEBT PROCEEDS",
      "MISCELLANEOUS",
    ]);
    expect(t.revenues.total[4]?.amount).toBe(23_999_863);
    const sum = t.expenditures.rows.reduce((s, r) => s + (r[4]?.amount ?? 0), 0);
    expect(sum).toBe(t.expenditures.total[4]?.amount);
  });

  it("refuses a figure that sits under no column", () => {
    const shifted = FUND_0100.replace(
      "            DEBT PROCEEDS",
      "            DEBT PROCEEDS     5,000",
    );
    expect(() => readColumnTable({ page: 270, text: shifted })).toThrow(/cannot place/);
  });

  it("reads the fund-type totals in the header's order", () => {
    const t = readFundTypeTotals({ page: 262, text: FUND_TYPES_PAGE });
    expect(t.expenditures.map((p) => p.amount)).toEqual([
      46_509_960, 175_918_532, 5_119_317, 5_191_389, 169_177_047, 44_789_538, 54_000,
    ]);
    expect(t.expenditures.reduce((s, p) => s + (p.amount ?? 0), 0)).toBe(446_759_783);
    expect(t.revenues.reduce((s, p) => s + (p.amount ?? 0), 0)).toBe(465_671_700);
    expect(FUND_TYPES).toHaveLength(7);
    const wrongHeader = FUND_TYPES_PAGE.replace("PERMANENT", "TRUST");
    expect(() => readFundTypeTotals({ page: 262, text: wrongHeader })).toThrow(/header/);
  });

  it("reads folios and page titles", () => {
    expect(folio(FUND_0100, 270)).toBe("printed page 236");
    expect(folio("no folio here\n\nIntroduction", 5)).toBe("PDF page 5");
    expect(pageTitle(FUND_TYPES_PAGE, 4)).toBe("SUMMARY ALL FUNDS OPERATING BUDGET FY 27");
  });
});

describe("Billings documents", () => {
  it("records an edition only for the books issued as the approved budget", () => {
    for (const b of BOOKS) {
      if (b.fiscalYear === 2025) {
        expect(b.evidence).toBeNull();
        expect(b.title).not.toMatch(/approved|adopted|proposed|preliminary/i);
      } else {
        expect(b.evidence).toMatch(/\w/);
        expect(b.title).toMatch(/approved/i);
        expect(b.title).not.toMatch(/propos|prelim|recommend/i);
      }
    }
    expect(bookFor(2027).id).toBe("fy2027-approved");
    expect(bookFor(2025).id).toBe("fy2025-book");
  });

  it("writes reader-facing text without ISO dates and lists every book once", () => {
    for (const b of BOOKS)
      expect(`${b.title} ${b.evidence ?? ""}`).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(new Set(DOCUMENTS.map((d) => d.id)).size).toBe(BOOKS.length);
    expect(
      DOCUMENTS.every((d) => d.url.startsWith("https://www.billingsmt.gov/DocumentCenter/View/")),
    ).toBe(true);
  });
});
