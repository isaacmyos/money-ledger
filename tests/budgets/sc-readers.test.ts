// South Carolina's readers (pipeline/budgets/sc/readers.ts): the Recapitulation of Part IA in the
// Governor's bill and in the act, and the two Statements of Revenues. The page text below is copied
// from the FY 2027 documents as pdftotext -layout prints it (trimmed where noted). The last test
// reads the cached acts with pdfplumber and confirms that the Part IA lines the place file
// subtracts as vetoed are exactly the text each act sets in bold italics (skipped where the books
// are not cached or pdfplumber is not installed).
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PART_IA_VETOES, govRevenueColumn } from "../../pipeline/budgets/sc/45.ts";
import {
  amountOf,
  readActRecap,
  readActRevenue,
  readGovRecap,
  readGovRevenue,
} from "../../pipeline/budgets/sc/readers.ts";
import { hasPdfplumber } from "../../pipeline/lib/pdf.ts";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";
import { ROOT, rawCached } from "./raw-cache.ts";

const GOV = [
  "                                                                                                                                                      p. 263",
  "                                                                                                        RECAPITULATION",
  "                                                                           2025-2026                             2026-2027                    2026-2027",
  "                                                                        APPROPRIATIONS                          GOVERNOR                   WAYS & MEANS",
  "                                                                  TOTAL              GENERAL           TOTAL               GENERAL      TOTAL         GENERAL",
  "                                                                  FUNDS                FUNDS           FUNDS                 FUNDS      FUNDS           FUNDS",
  "            SEC. NO.                                                  (1)                   (2)             (3)                   (4)     (5)               (6)",
  "            96    SECRETARY OF STATE'S OFFICE                    5,321,907            1,663,606       5,612,857             1,663,606",
  "            97    COMPTROLLER GENERAL'S OFFICE                   7,177,091            6,091,657       7,177,091             6,091,657",
  "            98    STATE TREASURER'S OFFICE                      14,187,130            2,650,321      14,511,130             2,804,321",
  "            99    RETIREMENT SYSTEM INVESTMENT                  16,503,000                           18,503,000",
  "                  COMMISSION",
  "                                   GRAND TOTAL               39,160,420,867                       42,761,828,100",
  "                                   STATE OF SOUTH CAROLINA                       13,246,162,593                        14,037,887,021",
  "",
  "                                   SOURCE OF FUNDS",
  "                                   APPROP GENERAL FUNDS      13,246,162,593                       14,037,887,021",
  "                                   FEDERAL FUNDS             12,487,697,316                       14,063,649,265",
  "                                   OTHER FUNDS               13,426,560,958                       14,660,291,814",
  "                                   GRAND TOTAL               39,160,420,867                       42,761,828,100",
].join("\n");
const REV1 = [
  "                                                                                                                                                                                   PAGE 264",
  "",
  "",
  "                                                                        STATEMENT OF REVENUES",
  "                                                             ESTIMATE OF GENERAL, SCHOOL, TRANSPORTATION,",
  "                                                      EDUCATION IMPROVEMENT ACT AND EDUCATION LOTTERY REVENUES",
  "                                                                          FISCAL YEAR 2026-27",
  "                                                                                                                                                         Board of",
  "                                                                                                                                   Appropriations    Economic Advisors        Governor's",
  "                                                                                                                                       Act               Estimate              Estimate",
  "                                                                                                                                                        FY 2026-27            FY 2026-27",
  "                                                                                                                                    FY 2025-26       November 18, 2025",
  "General Fund Revenues:",
  " Sales and Use Tax..................................................................................................           $     5,086,141,000   $    5,408,120,000   $    5,408,120,000",
  " Individual Income Tax...........................................................................................                    6,226,288,000        6,638,154,000        6,490,874,000",
  " Corporate Income Tax............................................................................................                    1,204,382,000        1,204,382,000        1,204,382,000",
  " Other Source Revenues..........................................................................................                        18,572,940           22,411,000           22,411,000",
  "             Subtotal.......................................................................................................       14,185,228,964        15,009,879,000       14,813,685,000",
].join("\n");
const REV2 = [
  "                                                                                                                                                                   PAGE 265",
  "",
  "",
  "                                                                   STATEMENT OF REVENUES",
  "                                                        ESTIMATE OF GENERAL, SCHOOL, TRANSPORTATION,",
  "                                                 EDUCATION IMPROVEMENT ACT AND EDUCATION LOTTERY REVENUES",
  "                                                                     FISCAL YEAR 2026-27",
  "                                                                                                                                          Board of",
  "                                                                                                                   Appropriations     Economic Advisors       Governor's",
  "                                                                                                                       Act                Estimate             Estimate",
  "                                                                                                                                         FY 2026-27           FY 2026-27",
  "                                                                                                                    FY 2025-26        November 18, 2025",
  "  Less:",
  "             Transfer to Tax Relief Trust Fund (\u00a711-11-150)......................................                     (814,021,523)         (824,641,979)       (824,641,979)",
  "             Revenue transferred to Recurring Appropriations....................................                       124,319,000                   -            48,844,000",
  "Total General Fund Revenues...................................................................................      13,495,526,441        14,185,237,021      14,037,887,021",
].join("\n");
const ACT206 = [
  "206                   STATUTES AT LARGE                          (No. 259",
  "                    General and Permanent Laws--2026",
  "                        RECAPITULATION",
  "",
  "V040 DEBT SERVICE                           153,914,766          153,914,766",
  "X220 AID TO SUBDIVISIONS - ST TREASURER     346,856,286          346,856,286",
  "",
  "GRAND TOTAL                               42,693,837,462",
  "STATE OF SOUTH CAROLINA                                        13,989,981,021",
  "",
  "SOURCE OF FUNDS",
  "APPROP GENERAL FUNDS                      13,989,981,021",
  "FEDERAL FUNDS                             14,036,525,486",
  "OTHER FUNDS                               14,667,330,955",
  "GRAND TOTAL                               42,693,837,462",
  "",
  "",
  "",
  "                  STATEMENT OF REVENUES",
  "",
  "      ESTIMATE OF GENERAL, SCHOOL, TRANSPORTATION,",
  "            EDUCATION IMPROVEMENT ACT AND",
  "              EDUCATION LOTTERY REVENUES",
  "                    FISCAL YEAR 2026-27",
  "",
  "General Fund",
  " Sales and Use Tax                                         5,382,926,000",
  " Individual Income Tax                                     6,450,793,000",
  " Corporate Income Tax                                      1,151,675,000",
  " Insurance Taxes                                             399,725,000",
  " Admissions Tax                                               43,304,000",
  " Alcoholic Liquor Tax                                        127,095,000",
  " Bank Tax                                                     72,038,000",
  " Beer and Wine Tax                                           106,304,000",
  " Business Filing Fees                                         12,226,000",
  " Circuit & Family Court Fines                                  7,208,000",
  " Corporation License Tax                                     215,404,000",
  " Documentary Tax                                             140,317,000",
  " Earned on Investments                                       465,000,000",
  " Indirect Cost Recoveries                                     13,329,000",
  " Motor Vehicle Licenses                                       11,832,000",
  " Nursing Home Licenses/Fees                                    2,801,000",
  " Parole & Probation Supervision Fees                           3,393,000",
  " Private Car Lines Tax                                         8,025,000",
  " Public Service Authority                                     23,334,000",
  " Purchase Card Rebates                                         4,741,000",
  " Record Search Fees                                            4,461,000",
  " Savings & Loan Association Tax                                1,273,000",
  " Security Dealer Fees                                         38,185,000",
  " Tobacco Tax                                                  26,043,000",
  "",
].join("\n");
const ACT207 = [
  "No. 259)             OF SOUTH CAROLINA                           207",
  "                  General and Permanent Laws--YYYY",
  "                  STATEMENT OF REVENUES",
  "",
  " Unclaimed Property Fund Transfer                        15,000,000",
  " Workers' Compensation Insurance Tax                     14,936,000",
  " Other Source Revenues                                   24,411,000",
  "Total General Fund Revenues                          14,765,779,000",
  "",
  "Less:",
  "Transfer to Tax Relief Trust Funds (\u00a711-11-150)       (824,641,979)",
  "",
  "Revenue Transferred to Recurring Appropriations         48,844,000",
  "",
  "Net General Fund Revenues                            13,989,981,021",
  "",
  "Education Improvement Act Fund Revenues          1,400,132,000",
  "Nonrecurring",
  " FY 2024-25 EIA Surplus                             26,273,494",
  " FY 2025-26 Projected EIA Surplus                   52,958,289",
  "   Total Education Improvement Act Fund Revenues 1,479,363,783",
  "",
  "Transportation Fund Revenues                          3,086,906,976",
  "",
  "Education Lottery Account Revenues                     503,200,000",
  " Surplus Lottery Revenues                               49,315,091",
  "   Total Education Lottery Account Revenues            552,515,091",
  "",
  "Total Estimated Revenues (\u00a711-11-410)                19,933,408,850",
  "",
  "                        END OF PART IA",
  "",
].join("\n");

const pages =
  (texts: Record<number, string>) =>
  (p: number): string => {
    const t = texts[p];
    if (t === undefined) throw new Error(`no page ${p}`);
    return t;
  };

describe("figures", () => {
  it("reads whole dollars and parenthesized negatives", () => {
    expect(amountOf("42,693,837,462")).toBe(42693837462);
    expect(amountOf("(824,641,979)")).toBe(-824641979);
    expect(() => amountOf("12.5")).toThrow();
  });
});

describe("the Governor's recapitulation", () => {
  // PDF page 263 of the FY 2027 Governor's bill, Part IA: the last agencies and the totals.
  const recap = readGovRecap(pages({ 263: GOV }), 263, 263);
  it("places figures in their numbered columns and joins wrapped names", () => {
    const rsic = recap.agencies.find((r) => r.code === "99");
    expect(rsic?.label).toBe("RETIREMENT SYSTEM INVESTMENT COMMISSION");
    // No general funds: columns (1) and (3) only.
    expect([...(rsic?.figures ?? new Map()).entries()]).toEqual([
      [0, 16503000],
      [2, 18503000],
    ]);
    expect(recap.agencies.find((r) => r.code === "98")?.figures.get(3)).toBe(2804321);
  });
  it("reads the totals and the sources of funds", () => {
    expect(recap.grandTotal.figures.get(2)).toBe(42761828100);
    expect(recap.generalTotal.figures.get(3)).toBe(14037887021);
    expect(recap.generalTotal.figures.has(2)).toBe(false);
    expect(recap.sources.map((s) => s.label)).toEqual([
      "APPROP GENERAL FUNDS",
      "FEDERAL FUNDS",
      "OTHER FUNDS",
    ]);
    expect(recap.sourcesTotal.figures.get(2)).toBe(42761828100);
  });
  it("refuses a page without the numbered column header", () => {
    const noHeader = GOV.split("\n")
      .filter((l) => !l.includes("SEC. NO."))
      .join("\n");
    expect(() => readGovRecap(pages({ 1: noHeader }), 1, 1)).toThrow(/SEC\. NO\./);
  });
});

describe("the act's recapitulation and statement of revenues", () => {
  // Printed pages 206 and 207 of Act No. 259 of 2026 (the end of the Recapitulation and the
  // Statement of Revenues).
  const read = pages({ 206: ACT206, 207: ACT207 });
  it("reads agency rows, one figure meaning total funds only", () => {
    const recap = readActRecap(read, 206, 206);
    expect(
      recap.agencies.map((r) => [r.code, r.label, r.figures.get(0), r.figures.get(1)]),
    ).toEqual([
      ["V040", "DEBT SERVICE", 153914766, 153914766],
      ["X220", "AID TO SUBDIVISIONS - ST TREASURER", 346856286, 346856286],
    ]);
    expect(recap.grandTotal.figures.get(0)).toBe(42693837462);
    expect(recap.generalTotal.figures.get(1)).toBe(13989981021);
    expect(recap.sources.map((s) => s.figures.get(0))).toEqual([
      13989981021, 14036525486, 14667330955,
    ]);
  });
  it("reads General Fund revenue over the page break, to the total and the net", () => {
    const rev = readActRevenue(read, 206);
    expect(rev.rows[0]).toMatchObject({ label: "Sales and Use Tax", page: 206 });
    expect(rev.rows.at(-1)).toMatchObject({ label: "Other Source Revenues", page: 207 });
    expect(rev.rows.reduce((s, r) => s + (r.figures.get(0) ?? 0), 0)).toBe(14765779000);
    expect(rev.total.figures.get(0)).toBe(14765779000);
    expect(rev.net.figures.get(0)).toBe(13989981021);
  });
});

describe("the Governor's statement of revenues", () => {
  // FY 2027: page 1 trimmed to three sources, Other Source Revenues and the Subtotal; page 2's top.
  const rev = readGovRevenue(pages({ 1: REV1, 2: REV2 }));
  it("reads the Governor's Estimate column, the Subtotal and the net total", () => {
    expect(rev.rows.map((r) => [r.label, r.figures.get(2)])).toEqual([
      ["Sales and Use Tax", 5408120000],
      ["Individual Income Tax", 6490874000],
      ["Corporate Income Tax", 1204382000],
      ["Other Source Revenues", 22411000],
    ]);
    expect(rev.total.figures.get(2)).toBe(14813685000);
    expect(rev.net.figures.get(2)).toBe(14037887021);
    expect(rev.net.figures.get(1)).toBe(14185237021);
  });
  it("is read as proposed through the approved alias, which matches nothing else", () => {
    expect(aliasStage(govRevenueColumn("2026-27"))).toBe("proposed");
    expect(aliasStage(govRevenueColumn("2021-22"))).toBe("proposed");
    for (const other of [
      // The Board of Economic Advisors' column beside it, bare or with the edition.
      "Board of Economic Advisors Estimate FY 2026-27",
      "Governor McMaster's Proposed Budget, Statement of Revenues: Board of Economic Advisors Estimate FY 2026-27",
      // The header alone, without the Governor's edition and table.
      "Governor's Estimate FY 2026-27",
      // The ratified act's Statement of Revenues and spending columns, as the place file records them.
      "Act No. 259 of 2026 (R. 276, H. 5126), General Appropriations Act, Statement of Revenues: FISCAL YEAR 2026-27",
      "Act No. 259 of 2026 (R. 276, H. 5126), General Appropriations Act, Statement of Revenues: Governor's Estimate FY 2026-27",
      "Act No. 259 of 2026 (R. 276, H. 5126), General Appropriations Act, TOTAL FUNDS",
      "Act No. 259 of 2026 (R. 276, H. 5126), General Appropriations Act, GENERAL FUNDS",
      "Governor McMaster's Proposed Budget, Part IA Recapitulation: 2026-2027 GOVERNOR TOTAL FUNDS (3)",
      "Governor McMaster's Proposed Budget, Part IA Recapitulation: 2026-2027 GOVERNOR GENERAL FUNDS (4)",
      // Another table of the Governor's edition, and a trailing word.
      "Governor McMaster's Proposed Budget, Part IA Recapitulation: Governor's Estimate FY 2026-27",
      `${govRevenueColumn("2026-27")} (revised)`,
    ])
      expect(aliasStage(other), other).toBeNull();
  });
});

const FONT_SCRIPT = `
import sys, json, pdfplumber
out = {}
with pdfplumber.open(sys.argv[1]) as pdf:
    for i, page in enumerate(pdf.pages, 1):
        words = page.extract_words(extra_attrs=["fontname"])
        marked = [w["text"] for w in words if "Italic" in w["fontname"] or "Oblique" in w["fontname"]]
        if marked:
            out[i] = " ".join(marked)
print(json.dumps(out))
`;
import { z } from "zod";
import { parseJson } from "../../shared/read-json.ts";

describe("vetoed Part IA lines are the act's bold-italic text", () => {
  const ready = rawCached("45") && hasPdfplumber();
  for (const [fy, { file, vetoes }] of PART_IA_VETOES) {
    it.runIf(ready)(
      `FY ${fy}`,
      () => {
        const path = join(ROOT, "data", "raw", "budgets", "45", file);
        const found = parseJson(
          execFileSync("python3", ["-I", "-c", FONT_SCRIPT, path], { encoding: "utf8" }),
          z.record(z.string(), z.string()),
          "the font check",
        );
        const want: Record<string, string> = {};
        for (const v of vetoes) {
          const figs = [v.total, ...(v.general === null ? [] : [v.general])].map((n) =>
            n.toLocaleString("en-US"),
          );
          const text = [v.row, ...figs].join(" ");
          want[v.page] = want[v.page] ? `${want[v.page]} ${text}` : text;
        }
        const got = Object.fromEntries(
          Object.entries(found).map(([p, t]) => [p, t.replace(/\*/g, "").trim()]),
        );
        expect(got).toEqual(want);
      },
      600_000,
    );
  }
});
