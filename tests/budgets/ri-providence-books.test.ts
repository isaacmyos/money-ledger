// Providence's ordinance-book readers (pipeline/budgets/ri-providence/books.ts) and its edition rule
// (editionStage in pipeline/budgets/ri-providence/4459000.ts). Page text copied from the books
// (shortened): the FY 2021 to 2024 account-unit summary and credit-style receipts, the FY 2025 on
// department summary and plain receipts.
import { describe, expect, it } from "vitest";
import { editionStage } from "../../pipeline/budgets/ri-providence/4459000.ts";
import {
  printedAmount,
  readAcctUnitSummary,
  readDepartmentSummary,
  readReceipts,
} from "../../pipeline/budgets/ri-providence/books.ts";
import { bookFor } from "../../pipeline/budgets/ri-providence/documents.ts";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";

// FY 2021 approved, page 10: "made up as" wraps, figures printed as credits.
const RECEIPTS_2021 = [
  "WHEREAS, The receipts for the fiscal year ending June 30, 2021, have been estimated to",
  "amount to FIVE HUNDRED TEN MILLION ... DOLLARS AND NO CENTS ($510,917,760.00), made up as",
  "follows:",
  " SUMMARY REVENUE ACCOUNTS                                                     REVENUES",
  " 41000: TAX REVENUES                                                          (344,417,025)",
  " 42000: FED & STATE REVENUES & REIMBURSEMENTS                                  (99,178,807)",
  " 45200: RENTAL INCOME                                                                   -",
  " 48000: OTHER REVENUES",
  "                                                                               (67,321,928)",
  " Total                                                                        (510,917,760)",
  "NOW, THEREFORE, BE IT ORDAINED BY THE CITY OF PROVIDENCE:",
].join("\n");

// FY 2026 approved, page 10: an unlabeled total, and NOW, THEREFORE on the next page.
const RECEIPTS_2026 = [
  "WHEREAS, The receipts for the fiscal year ending June 30, 2026, have been estimated to",
  "amount to SIX HUNDRED ... ($624,786,592)",
  "made up as follows:",
  "                                                FY2026 Adopted",
  "                                                   Revenues",
  "                Tax Revenues                      395,042,979.00",
  "                State Grants                                 -",
  "                State Revenue                     229,743,613.00",
  "                                                  624,786,592.00",
  "",
  "                                                  1",
].join("\n");

describe("printedAmount", () => {
  it("reads credits, minus signs, cents of zero and dashes", () => {
    expect(printedAmount("(1,234)")).toMatchObject({ value: -1234, parenthesized: true });
    expect(printedAmount("-3,000,000").value).toBe(-3_000_000);
    expect(printedAmount("403,205,140.00").value).toBe(403_205_140);
    expect(printedAmount("-").value).toBe(0);
  });
  it("refuses cents and dotted figures unless declared", () => {
    expect(() => printedAmount("1,234.50")).toThrow();
    expect(() => printedAmount("6.344.750")).toThrow();
    expect(printedAmount("6.344.750", ["6.344.750"]).value).toBe(6_344_750);
  });
});

describe("readReceipts", () => {
  it("reads credit-style receipts as positive, joins a wrapped row and checks the stated total", () => {
    const r = readReceipts(RECEIPTS_2021);
    expect(r.fiscalYear).toBe(2021);
    expect(r.column).toBe("REVENUES");
    expect(r.rows.map((x) => [x.name, x.amount])).toEqual([
      ["TAX REVENUES", 344_417_025],
      ["FED & STATE REVENUES & REIMBURSEMENTS", 99_178_807],
      ["RENTAL INCOME", 0],
      ["OTHER REVENUES", 67_321_928],
    ]);
    expect(r.total).toEqual({ label: "Total", amount: 510_917_760 });
    expect(r.linesSum).toBe(510_917_760);
  });
  it("reads an unlabeled total and a header on two lines", () => {
    const r = readReceipts(RECEIPTS_2026);
    expect(r.column).toBe("FY2026 Adopted Revenues");
    expect(r.total).toEqual({ label: null, amount: 624_786_592 });
    expect(r.rows).toHaveLength(3);
  });
  it("reports rows that do not add up, and refuses a total other than the stated one", () => {
    const short = RECEIPTS_2021.replace("(344,417,025)", "(344,397,025)");
    expect(readReceipts(short).linesSum).toBe(510_897_760);
    const wrong = RECEIPTS_2021.replace(
      "Total                                                                        (510,917,760)",
      "Total (510,917,761)",
    );
    expect(() => readReceipts(wrong)).toThrow(/not the stated/);
  });
});

// FY 2023 and 2024 books (shortened): account units, a truncated "TOTA", a missing "TOTAL" word.
const UNITS = [
  "    SUMMARY OF CITY BUDGET EXPENSES for FISCAL YEAR 2024",
  "                                          Proposed",
  "                          MAYORAL OFFICES (FY-2024 Budget)",
  "                                         Acct-Unit 101-101: Mayor's Office",
  "                                                          Employee Benefits           1,320,862",
  "                                                                   Salaries           2,576,133",
  "                                                                  Supplies              (3,000)",
  "             Acct-Unit 101-101 (Mayor's Office) TOTAL:     3,893,995",
  "   EQUITY INCLUSION BELONGING",
  "      Acct-Unit 101-919: DEPT EQUITY INCLUSION BELONG.",
  "                                                                   Salaries             411,347",
  "Acct-Unit 101-919 (DEPT EQUITY INCLUSION BELONG.) TOTA            411,347",
  "      Acct-Unit 101-901: Recorder of Deeds",
  "                                                                   Salaries             629,000",
  "Acct-Unit 101-901 (Recorder of Deeds)            629,488",
  "                    MAYORAL OFFICES TOTAL:                 4,934,830",
  "                                                                  3",
  "            FISCAL YEAR 2024 BUDGET TOTAL:                  4,934,830",
].join("\n");

describe("readAcctUnitSummary", () => {
  it("reads unit totals, checks groups and the budget total, and reports object mismatches", () => {
    const s = readAcctUnitSummary([{ page: 12, text: UNITS }], 2024);
    expect(s.lines.map((l) => [l.code, l.name, l.amount])).toEqual([
      ["101", "Mayor's Office", 3_893_995],
      ["919", "DEPT EQUITY INCLUSION BELONG.", 411_347],
      ["901", "Recorder of Deeds", 629_488],
    ]);
    expect(s.total?.amount).toBe(4_934_830);
    expect(s.objectMismatches).toEqual([{ code: "901", difference: 488 }]);
  });
  it("refuses a budget total the units do not add up to", () => {
    const wrong = UNITS.replace(
      "BUDGET TOTAL:                  4,934,830",
      "BUDGET TOTAL: 4,934,831",
    );
    expect(() => readAcctUnitSummary([{ page: 12, text: wrong }], 2024)).toThrow(/add up/);
  });
  it("refuses another year's summary", () => {
    expect(() => readAcctUnitSummary([{ page: 12, text: UNITS }], 2023)).toThrow();
  });
});

// FY 2025 and 2026 books (shortened): a wrapped department name, a wrapped object label, a stray
// unlabeled figure, and a department printing a dash.
const DEPARTMENTS = [
  "                  Summary of Budgeted Expenditures for Fiscal Year 2026",
  "                                                         FY2026",
  "                                                         Adopted",
  "                                                       Expenditures",
  "105 - Law Department                                          8,150,909",
  "                                         Salaries             3,283,066",
  "                                         Employee",
  "                                         Benefits             4,867,843",
  "                                                              9,395,797",
  "919 - Diversity, Equity, Inclusion, &",
  "Belonging                                   185,329",
  "                       Salaries              59,923",
  "                       Employee Benefits    125,406",
  "918 - Parking Administration                                -",
  "                                    Salaries                -",
  "000 - Non Departmental                                  150,033,705",
  "                                    Salaries            (3,500,000)",
  "                                    Supplies            153,533,705",
].join("\n");

describe("readDepartmentSummary", () => {
  it("reads departments, joins wrapped labels and reports stray figures", () => {
    const s = readDepartmentSummary([{ page: 13, text: DEPARTMENTS }], 2026);
    expect(s.lines.map((l) => [l.code, l.name, l.amount])).toEqual([
      ["105", "Law Department", 8_150_909],
      ["919", "Diversity, Equity, Inclusion, & Belonging", 185_329],
      ["918", "Parking Administration", 0],
      ["000", "Non Departmental", 150_033_705],
    ]);
    expect(s.total).toBeNull();
    expect(s.unlabeled).toEqual(["9,395,797"]);
    expect(s.objectMismatches).toEqual([]);
    expect(s.objectSum).toBe(8_150_909 + 185_329 + 150_033_705);
  });
  it("refuses a summary for another year", () => {
    expect(() => readDepartmentSummary([{ page: 13, text: DEPARTMENTS }], 2027)).toThrow();
  });
});

describe("editionStage", () => {
  const ctxWith = (cover: string): PlaceContext => ({
    doc: () => {
      throw new Error("not used");
    },
    pageText: () => cover,
    json: () => null,
    htmlText: () => "",
  });
  it("takes the stage from the cover's edition word", () => {
    const b = bookFor(2023, "adopted");
    expect(editionStage(ctxWith("CITY OF PROVIDENCE\n APPROVED ORDINANCES\n"), b)).toBe("adopted");
    expect(() => editionStage(ctxWith("CITY OF PROVIDENCE\n PROPOSED ORDINANCES\n"), b)).toThrow();
  });
  it("refuses a cover that names an edition where the City's link text was used", () => {
    const b = bookFor(2025, "proposed");
    expect(
      editionStage(ctxWith("City of Providence\nFiscal Year 2025\nMunicipal\nOrdinances"), b),
    ).toBe("proposed");
    expect(() =>
      editionStage(ctxWith("City of Providence\nAdopted\nFiscal Year 2025"), b),
    ).toThrow();
  });
});
