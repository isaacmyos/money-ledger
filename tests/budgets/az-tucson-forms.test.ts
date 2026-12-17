// Tucson's readers for Arizona's official budget forms (pipeline/budgets/az-tucson/forms.ts), its
// documents (pipeline/budgets/az-tucson/documents.ts) and its stage aliases
// (pipeline/budgets/az-tucson/aliases.ts). Page text is copied from the FY 2027 final budget's
// schedules (Resolution No. 24129) and shortened; rows between those kept are left out (Schedule F's second page continues the Business
// Services department that the first page opens), so the
// printed totals are not the sums of the rows here. PAGE_E_BLANKS uses two rows of the FY 2027
// recommended Schedule E (blank cells) under a constructed total.
import { describe, expect, it } from "vitest";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import { ALIASES } from "../../pipeline/budgets/az-tucson/aliases.ts";
import {
  DOCUMENTS,
  FORMS,
  formsFor,
  type Forms,
} from "../../pipeline/budgets/az-tucson/documents.ts";
import {
  departmentTotals,
  fundTypeTable,
  generalFundDepartments,
  generalFundSources,
  positionsByFundType,
  scheduleATotals,
  type FormTableMeta,
} from "../../pipeline/budgets/az-tucson/forms.ts";

const PAGE_A = [
  "                                                                  Schedule A Resolution No. 24129",
  "                                                                                 Fiscal Year 2027",
  "2027     Budgeted Expenditures/Expenses          E     13            767,557,297               639,926,655                   26,759,780             306,559,062                                            497,085,632              128,744,998            100,859,737               2,467,493,161",
].join("\n");

const PAGE_C = [
  "                                                                                        ESTIMATED                 ACTUAL              ESTIMATED",
  "                                                                                        REVENUES                REVENUES*             REVENUES",
  "                              SOURCE OF REVENUES                                           2026                    2026                  2027",
  "GENERAL FUND",
  "  Local taxes",
  "                                 Business Privilege Tax                            $            327,950,350 $       307,553,253 $         311,293,353",
  "                                 Public Utility Tax                                              32,425,380          28,958,197            28,958,197",
  "  Charges for Services",
  "                                 City Attorney                                                        5,000               5,000                 5,000",
  "  Fines and forfeits",
  "                                 City Attorney                                     $                150,000 $           330,000 $             150,000",
  "                                       Total General Fund                          $            760,203,050 $       713,918,386 $         742,173,607",
  "                                                                  Total Special Revenue Funds $         422,366,768 $            313,020,873 $       478,828,235",
  "                                                                     Total Debt Service Funds $                 -    $               265,587 $               -",
  "                                                                     TOTAL ALL FUNDS $                2,057,044,660 $           1,456,612,924 $          2,105,169,710",
].join("\n");

const PAGE_E = [
  "",
  "                                                                   ADOPTED                     EXPENDITURE/",
  "                                                                  BUDGETED                        EXPENSE                           ACTUAL                  BUDGETED",
  "                                                                EXPENDITURES/                   ADJUSTMENTS                      EXPENDITURES/            EXPENDITURES/",
  "                                                                  EXPENSES                       APPROVED                          EXPENSES*                EXPENSES",
  "               FUND/DEPARTMENT                                       2026                           2026                              2026                     2027",
  "GENERAL FUND",
  "  Business Services Department                      $                      19,785,921 $                       269,003 $                  18,568,380                   19,606,926",
  "  City Attorney                                                            12,955,279                        (207,814)                   11,342,634                   11,593,023",
  "  Mayor and Council                                                         7,864,926                       2,401,734                     9,588,248                    9,367,800",
  "                                 Total General Fund $                     831,791,024 $                                (0) $            753,169,831 $                767,557,297",
  "                          Total Special Revenue Funds $            625,068,302 $                (2,640) $             574,481,759 $           639,926,655",
  "                             Total Debt Service Funds $             28,421,350 $                  -        $           28,421,350 $            26,759,780",
  "                           Total Internal Service Funds $                  119,491,178   $                   2,640.00     $             124,151,516   $              128,744,998",
  "                                   TOTAL ALL FUNDS $                     2,413,121,724 $                               0 $            1,833,808,218 $              2,467,493,161",
].join("\n");

const PAGE_E_BLANKS = [
  "",
  "                                                                   ADOPTED                     EXPENDITURE/",
  "                                                                  BUDGETED                        EXPENSE                           ACTUAL                  BUDGETED",
  "                                                                EXPENDITURES/                   ADJUSTMENTS                      EXPENDITURES/            EXPENDITURES/",
  "                                                                  EXPENSES                       APPROVED                          EXPENSES*                EXPENSES",
  "               FUND/DEPARTMENT                                       2026                           2026                              2026                     2027",
  "GENERAL FUND",
  "  Business Services Department                      $                       19,785,921 $                                 $                18,568,380                   19,606,926",
  "  Convention Center                                                                -                                                             -                         33,455",
  "                                 Total General Fund $                     831,791,024 $                                (0) $            753,169,831 $                 19,640,381",
].join("\n");

const PAGE_F1 = [
  "                                                               ADOPTED            EXPENDITURE/",
  "                                                              BUDGETED              EXPENSE                      ACTUAL",
  "                                                            EXPENDITURES/         ADJUSTMENTS                 EXPENDITURES/            BUDGETED EXPENDITURES/",
  "                                                              EXPENSES             APPROVED                     EXPENSES*                    EXPENSES",
  "",
  "",
  "                                                                2026                  2026                        2026                          2027",
  "",
  "DEPARTMENT/FUND",
  "  Mayor and Council",
  "  FD101 General Fund                                               7,864,926                  (1,209,750)                6,540,078                     6,884,607",
  "  FD103 General Fund - Investment and One-Time                           -                     1,017,185                   844,853                       243,018",
  "  FD104 General Fund - M&C Strategic Framework                           -                     2,594,299                 2,203,318                     2,240,176",
  "  FD202 Civic Contributions                                            6,000                                                 6,000                         6,000",
  "                                    Department Total    $          7,870,926 $                2,401,734 $                9,594,248 $                   9,373,800",
  "",
  "   City Attorney",
  "   FD101 General Fund                                   $          12,955,279 $               (1,757,814) $            9,792,634 $                     11,122,223",
  "   FD103 General Fund - Investment and One-Time                           -                    1,550,000               1,550,000                          470,800",
  "   FD220 Miscellaneous Federal Grant Funds                            205,920                    133,001                 134,798                          135,198",
  "   FD234 Miscellaneous Non Federal Grant Funds                        170,000                     74,813                  75,622                          138,966",
  "                                     Department Total   $          13,331,199 $                      -    $           11,553,054 $                     11,867,187",
  "",
  "   Business Services",
  "   FD101 General Fund                                              19,696,445                   158,478               18,368,380                       19,606,926",
].join("\n");

const PAGE_F2 = [
  "                                                                           Schedule F Resolution No. 24129",
  "                                                                                CITY OF TUCSON",
  "                                                                        Expenditures/Expenses by Department",
  "                                                                                   Fiscal Year 2027",
  "",
  "",
  "",
  "                                                                      ADOPTED                       EXPENDITURE/",
  "                                                                     BUDGETED                         EXPENSE                           ACTUAL",
  "                                                                   EXPENDITURES/                    ADJUSTMENTS                      EXPENDITURES/               BUDGETED EXPENDITURES/",
  "                                                                     EXPENSES                        APPROVED                          EXPENSES*                       EXPENSES",
  "",
  "",
  "                                                                          2026                            2026                              2026                                2027",
  "",
  "DEPARTMENT/FUND",
  "                                        Department Total      $              48,937,546 $                           268,867 $                    52,635,603 $                            49,652,695",
  "",
  "",
  "    Environmental Services",
  "    FD101 General Fund                                        $                  818,515 $                                      $                   830,320                                     -",
  "    FD502 Environmental Services                                              73,652,020                                                         72,194,388                              82,925,252",
  "    FD503 Environmental Services Grant Fund                                      245,700                                                            245,700                                 245,700",
  "                                     Department Total         $               74,716,235 $                              -       $                73,270,409 $                            83,170,952",
  "",
  "    Includes actual expenditures/expenses recognized on the modified accrual or accrual basis as of the date the proposed budget was prepared, plus estimated expenditures/expenses for the",
  "*   remainder of the fiscal year.",
  "",
  "                        TOTAL ALL DEPARTMENTS               $            2,413,121,723    $                             0    $              1,833,892,659    $                       2,467,493,161",
].join("\n");

const PAGE_G = [
  "                                                                Schedule G Resolution No. 24129",
  "                                                        Full-Time Employees and Personnel Compensation",
  "                                                                        Fiscal Year 2027",
  "                                                                                                                                                           Total Estimated",
  "                                                Full-Time          Employee Salaries,                             Healthcare          Other Benefit           Personnel",
  "                                             Equivalent (FTE)      and Hourly Costs         Retirement Costs        Costs                Costs              Compensation",
  "                 FUND                              2027                 2027                      2027              2027                  2027                   2027",
  "GENERAL FUND                                          3,547.67 $            295,672,805 $         115,162,394 $      52,240,355 $           40,696,461 $         503,772,015",
  "             Total Special Revenue Funds                433.74 $             38,275,679 $         58,071,207 $        5,282,065 $            5,136,277 $         106,765,228",
  "                   Total Enterprise Funds               863.20 $             60,343,648 $         14,748,570 $       12,556,554 $            9,098,489 $          96,747,261",
  "               Total Internal Service Fund               28.00 $              2,174,541 $            677,829 $          357,271 $             262,432 $            3,472,073",
  "                   Total Fiduciary Funds                  3.00 $               194,661 $              51,359 $           18,068 $              23,390 $              287,478",
  "                    TOTAL ALL FUNDS                   4,875.61 $            396,661,334 $         188,711,359 $      70,454,313 $           55,217,049 $          711,044,055",
  "                                                                                                                                  Schedule G to Resolution No. 24129",
].join("\n");

const base = formsFor(2027, "final");
if (!base) throw new Error("no FY 2027 final forms");
const FINAL: Forms = { ...base, pages: { A: 1, C: [2, 2], E: [3, 3], F: [4, 5], G: [6, 6] } };
const PAGES: Record<number, string> = {
  1: PAGE_A,
  2: PAGE_C,
  3: PAGE_E,
  4: PAGE_F1,
  5: PAGE_F2,
  6: PAGE_G,
  7: PAGE_E_BLANKS,
};
const ctx = {
  pageText: (_doc: string, page: number) => {
    const text = PAGES[page];
    if (text === undefined) throw new Error(`no page ${page}`);
    return text;
  },
} as unknown as PlaceContext;

const meta = (id: string): FormTableMeta => ({
  id,
  measure: "spending",
  scope: "all_funds",
  dimension: "fund",
  basisKey: "x",
  precision: 1,
  title: id,
  column: "BUDGETED EXPENDITURES/EXPENSES 2027",
});
const amounts = (t: { lines: { name: string; amount: number }[] }) =>
  Object.fromEntries(t.lines.map((l) => [l.name, l.amount]));

describe("Tucson budget forms", () => {
  it("reads Schedule A line 13: the General Fund and Total All Funds", () => {
    const a = scheduleATotals(ctx, FINAL, (c) => c);
    expect(a?.general.amount).toBe(767_557_297);
    expect(a?.all.amount).toBe(2_467_493_161);
    expect(a?.all.receipt.column).toBe("Total All Funds");
  });

  it("reads Schedule E's fund-type totals from the budget year's column, a dash as nothing", () => {
    const t = fundTypeTable(ctx, FINAL, "E", meta("e"));
    expect(t.total.amount).toBe(2_467_493_161);
    expect(amounts(t)).toEqual({
      "General Fund": 767_557_297,
      "Special Revenue Funds": 639_926_655,
      "Debt Service Funds": 26_759_780,
      "Internal Service Funds": 128_744_998,
    });
    expect(t.lines[0]?.original).toBe("Total General Fund");
  });

  it("reads the General Fund's departments, placing figures by column where cells are blank", () => {
    const t = generalFundDepartments(ctx, FINAL, meta("gf"));
    expect(t.total.amount).toBe(767_557_297);
    expect(amounts(t)).toEqual({
      "Business Services Department": 19_606_926,
      "City Attorney": 11_593_023,
      "Mayor and Council": 9_367_800,
    });
    const blanks = generalFundDepartments(
      ctx,
      { ...FINAL, pages: { ...FINAL.pages, E: [7, 7] } },
      meta("gf"),
    );
    expect(amounts(blanks)).toEqual({
      "Business Services Department": 19_606_926,
      "Convention Center": 33_455,
    });
  });

  it("names each department total by its heading, across pages and past the footnote", () => {
    const t = departmentTotals(ctx, FINAL, meta("f"));
    expect(t.total.amount).toBe(2_467_493_161);
    expect(t.lines.map((l) => [l.name, l.amount, l.receipt.page])).toEqual([
      ["Mayor and Council", 9_373_800, 4],
      ["City Attorney", 11_867_187, 4],
      ["Business Services", 49_652_695, 5],
      ["Environmental Services", 83_170_952, 5],
    ]);
  });

  it("reads the General Fund's revenue sources with their categories", () => {
    const t = generalFundSources(ctx, FINAL, meta("c"));
    expect(t.total.amount).toBe(742_173_607);
    expect(t.lines.map((l) => [l.original, l.name, l.amount])).toEqual([
      ["Business Privilege Tax", "Business Privilege Tax (Local taxes)", 311_293_353],
      ["Public Utility Tax", "Public Utility Tax (Local taxes)", 28_958_197],
      ["City Attorney", "City Attorney (Charges for Services)", 5_000],
      ["City Attorney", "City Attorney (Fines and forfeits)", 150_000],
    ]);
    const funds = fundTypeTable(ctx, FINAL, "C", meta("c"));
    expect(amounts(funds)).toEqual({
      "General Fund": 742_173_607,
      "Special Revenue Funds": 478_828_235,
    });
    expect(funds.total.amount).toBe(2_105_169_710);
  });

  it("reads Schedule G's FTE by fund type", () => {
    const t = positionsByFundType(ctx, FINAL, {
      ...meta("g"),
      measure: "positions",
      precision: 0.01,
    });
    expect(t.total.amount).toBe(4_875.61);
    expect(amounts(t)).toEqual({
      "General Fund": 3_547.67,
      "Special Revenue Funds": 433.74,
      "Enterprise Funds": 863.2,
      "Internal Service Funds": 28,
      "Fiduciary Funds": 3,
    });
  });
});

describe("Tucson documents", () => {
  it("names each edition's stage in its title, and never calls the tentative budget adopted", () => {
    for (const f of FORMS) {
      if (f.edition === "recommended") expect(f.title).toMatch(/Recommended Budget/);
      if (f.edition === "tentative") expect(f.title).toMatch(/Tentative Budget/);
      if (f.edition === "final") expect(f.title).toMatch(/Final Budget/);
      expect(f.title).not.toMatch(/adopt/i);
    }
    expect(new Set(DOCUMENTS.map((d) => d.id)).size).toBe(DOCUMENTS.length);
  });

  it("reads the FY 2026 tentative forms from the agenda, not as the adopted budget", () => {
    const tentative = formsFor(2026, "tentative");
    const final = formsFor(2026, "final");
    expect(tentative?.resolution).toBe("23918");
    expect(final?.resolution).toBe("23934");
    expect(FORMS.some((f) => f.url.includes("state_forms__schedules_a_through_g"))).toBe(false);
  });
});

describe("Tucson stage aliases", () => {
  it("declares three, none yet approved", () => {
    expect(ALIASES).toHaveLength(3);
    for (const a of ALIASES) expect(a.approved).toBeUndefined();
  });

  it("reads the tentative budget as proposed, never adopted", () => {
    expect(
      aliasStage(
        "City of Tucson Tentative Budget, Fiscal Year 2027 (Resolution No. 24123): BUDGETED EXPENDITURES/EXPENSES 2027",
      ),
    ).toBe("proposed");
    expect(
      aliasStage(
        "City of Tucson Tentative Budget, Fiscal Year 2027 (Resolution No. 24123), Schedule C: ESTIMATED REVENUES 2027",
      ),
    ).toBe("proposed");
  });

  it("reads each edition's budget-year revenue estimate at its edition's stage", () => {
    expect(
      aliasStage(
        "City of Tucson Recommended Budget, Fiscal Year 2027, Schedule C: ESTIMATED REVENUES 2027",
      ),
    ).toBe("proposed");
    expect(
      aliasStage(
        "City of Tucson Final Budget, Fiscal Year 2027 (Resolution No. 24129), Schedule C: ESTIMATED REVENUES 2027",
      ),
    ).toBe("adopted");
  });

  it("matches no current-year column, bare header or other edition", () => {
    for (const other of [
      "City of Tucson Final Budget, Fiscal Year 2027 (Resolution No. 24129), Schedule C: ESTIMATED REVENUES 2026",
      "City of Tucson Tentative Budget, Fiscal Year 2027 (Resolution No. 24123): BUDGETED EXPENDITURES/EXPENSES 2026",
      "City of Tucson Recommended Budget, Fiscal Year 2027, Schedule C: ESTIMATED REVENUES 2026",
      "ESTIMATED REVENUES 2027",
      "BUDGETED EXPENDITURES/EXPENSES 2027",
      "ADOPTED BUDGETED EXPENDITURES/EXPENSES 2026",
      "City of Tucson Final Budget, Fiscal Year 2027 (Resolution No. 24129): BUDGETED EXPENDITURES/EXPENSES 2027",
      "City of Phoenix Tentative Budget, Fiscal Year 2027 (Resolution No. 24123): BUDGETED EXPENDITURES/EXPENSES 2027",
    ])
      for (const a of ALIASES) expect(a.pattern.test(other)).toBe(false);
  });
});
