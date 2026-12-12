// The District of Columbia's readers: the Local Budget Act as the D.C. Law Library prints it
// (pipeline/budgets/dc/act.ts: the operating total clause with its funds and the Federal Portion
// act's citation, the title paragraphs, agency paragraphs with ":", ". -", a soft hyphen or " -"
// before the amount, a paragraph the Library splits in two, a fund list that forgets its closing
// parenthesis, an agency with no amount, and a misprinted amount), and Table 3-1 of the Revenue
// chapter (pipeline/budgets/dc/revenue.ts: the "Original" column counted from the right, rows with
// a blank actual year, the edition in the footer). Fixture text is copied from the acts and
// chapters the place file reads.
import { describe, expect, it } from "vitest";
import {
  localPart,
  partsOf,
  readLocalBudgetAct,
  readTotalClause,
} from "../../pipeline/budgets/dc/act.ts";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import { revenueTable } from "../../pipeline/budgets/dc/revenue.ts";

const CLAUSE_2027 =
  'the total amount appropriated in this act for operating expenses for the District of Columbia for Fiscal Year 2027 shall not exceed the sum of the total revenues of the District of Columbia for such fiscal year or $21,876,166,228 (of which $12,242,076,569 shall be from local funds, $782,454,817 shall be from dedicated taxes, $1,354,806,079 shall be from federal grant funds, $4,188,440,725 shall be from Medicaid payments, $765,043,115 shall be from other funds, $38,500,000 shall be from other federal funds, $13,095,406 shall be from private grant funds, $1,357,336 shall be from private donations, $153,297,999 shall be from funds requested to be appropriated by the Congress as federal payments pursuant to the Fiscal Year 2027 Federal Portion Budget Request Act of 2026, passed on June 23, 2026 (Enrolled version of Bill 26-658) ("Fiscal Year 2027 Federal Portion Budget Request Act of 2026"), $133,060,665 shall be from enterprise and other funds – dedicated taxes, and $2,204,033,517 shall be from enterprise and other funds);';

const CLAUSE_2023_PART =
  'shall not exceed the lesser of the sum of the total revenues of the District of Columbia for such fiscal year or $1,212,814,622 (of which $854,320 shall be from private donations; $357,960,302 shall be from funds requested to be appropriated by the Congress as federal payments pursuant to the Fiscal Year 2023 Federal Portion Budget Request Act of 2023, passed on May 24, 2022 (Enrolled version of Bill 24-715) ("the Fiscal Year 2023 Federal Portion Budget Request Act of 2022") and federal payment funds for COVID relief, and $854,000,000 shall be from enterprise and other funds); provided further, that';

describe("the operating total clause", () => {
  it("reads the total and every fund, dropping the Federal Portion act's passage", () => {
    const { total, funds } = readTotalClause(CLAUSE_2027);
    expect(total).toBe(21_876_166_228);
    expect(funds).toHaveLength(11);
    expect(funds[0]).toEqual({ name: "local funds", amount: 12_242_076_569 });
    expect(funds[8]).toEqual({
      name: "funds requested to be appropriated by the Congress as federal payments pursuant to the Fiscal Year 2027 Federal Portion Budget Request Act of 2026",
      amount: 153_297_999,
    });
    expect(funds.at(-1)).toEqual({ name: "enterprise and other funds", amount: 2_204_033_517 });
    expect(funds.reduce((a, f) => a + f.amount, 0)).toBe(total);
  });
  it("splits a list joined by a semicolon and keeps the COVID relief payments in the fund's name", () => {
    const { funds } = readTotalClause(CLAUSE_2023_PART);
    expect(funds.map((f) => f.amount)).toEqual([854_320, 357_960_302, 854_000_000]);
    expect(funds[1]?.name).toMatch(/Act of 2023 and federal payment funds for COVID relief$/);
  });
  it("refuses a clause it cannot read", () => {
    expect(() => readTotalClause("shall not exceed $5 for anything")).toThrow();
  });
});

describe("an agency's funds", () => {
  it("finds the local part in an including list, or the whole amount from local funds", () => {
    expect(
      localPart(
        4_092_650,
        " (including $3,934,552 from local funds and $158,098 from other funds); provided",
      ),
    ).toBe(3_934_552);
    expect(localPart(15_678_839, " from local funds;")).toBe(15_678_839);
    expect(localPart(844_105_090, " from enterprise and other funds; provided")).toBe(0);
    // FY 2023: the list ends with ";" instead of ")".
    expect(
      localPart(
        56_850_000,
        " (including $1,850,000 from local funds and $55,000,000 from other funds;",
      ),
    ).toBe(1_850_000);
  });
  it('lists the parts, "from" or "in"', () => {
    expect(
      partsOf(
        " (including $123,778,046 from local funds and $10,001,000 in federal grant funds); provided",
      ),
    ).toEqual([123_778_046, 10_001_000]);
    expect(partsOf(" from local funds;")).toEqual([]);
  });
});

const page = (body: string) => `<html><body><main>
<h1>D.C. Law 99-1. Fiscal Year 2099 Local Budget Act of 2098.</h1>
<h1>DISTRICT OF COLUMBIA BUDGET FOR THE FISCAL YEAR ENDING SEPTEMBER 30, 2099</h1>
<p class="text-indent-2 "><span class="level-num">(1)</span> the total amount appropriated in this act shall not exceed the sum of the total revenues or $1,003,000 (of which $600,000 shall be from local funds, and $403,000 shall be from other funds);</p>
${body}
<h1>Reserve Accounts</h1>
<p class="text-indent-1 ">(1) Cash Flow Reserve Account. All funds deposited are authorized for expenditure.</p>
<h1>Capital Outlay</h1>
<p class="text-indent-1 ">For capital construction projects, a net increase of $3,507,739,000, of which $2,584,694,000 shall be from local funds</p>
</main></body></html>`;

describe("the act's titles and agencies", () => {
  it("reads every separator, a split paragraph, an agency with no amount and the capital outlay", () => {
    const act = readLocalBudgetAct(
      page(`<h1>Governmental Direction and Support</h1>
<p class="text-indent-1 "> For governmental direction and support, $1,000,000 (including $600,000 from local funds and $400,000 from other funds), to be allocated as follows:</p>
<p class="text-indent-2 "><span class="level-num" id="§2/governmental-direction-and-support(1)">(1)</span> Board of Elections: $100,000 from local funds;</p>
<p class="text-indent-2 "><span class="level-num" id="§2/governmental-direction-and-support(2)">(2)</span> Board of Ethics and Government Accountability. - $200,000 (including</p>
<p>$150,000 from local funds and $50,000 from other funds); provided, that all funds deposited</p>
<p class="text-indent-2 "><span class="level-num">(3)</span> Office of the Deputy Mayor for Planning and Economic Development. ­ $300,000 (including $150,000 from local funds and $150,000 from other funds);</p>
<p class="text-indent-2 "><span class="level-num">(4)</span> Rental Housing Commission - $400,000 (including $200,000 from local funds and $200,000 from other funds);</p>
<p class="text-indent-2 "><span class="level-num">(5)</span> Workforce Investments Account. - to be increased as authorized under the Revised Revenue Estimate heading of this act.</p>
<h1>Enterprise and Other</h1>
<p class="text-indent-1 "> The amount of $3,000 (including $3,000 from enterprise and other funds), shall be provided to enterprise funds as follows:</p>
<p class="text-indent-2 "><span class="level-num">(1)</span> Washington Aqueduct. - $3,000 from enterprise and other funds.</p>`),
    );
    expect(act.total).toBe(1_003_000);
    expect(act.capital).toBe(3_507_739_000);
    expect(act.titles.map((t) => [t.name, t.amount, t.local])).toEqual([
      ["Governmental Direction and Support", 1_000_000, 600_000],
      ["Enterprise and Other", 3_000, 0],
    ]);
    const gds = act.titles[0]?.agencies ?? [];
    expect(gds.map((a) => [a.name, a.amount, a.local])).toEqual([
      ["Board of Elections", 100_000, 100_000],
      ["Board of Ethics and Government Accountability", 200_000, 150_000],
      ["Office of the Deputy Mayor for Planning and Economic Development", 300_000, 150_000],
      ["Rental Housing Commission", 400_000, 200_000],
      ["Workforce Investments Account", 0, 0],
    ]);
    expect(gds.every((a) => a.wellFormed)).toBe(true);
  });
  it("flags a misprinted amount and keeps its listed parts", () => {
    const act = readLocalBudgetAct(
      page(`<h1>Enterprise and Other</h1>
<p class="text-indent-1 "> The amount of $100,000,000 (including $100,000,000 from enterprise and other funds), shall be provided:</p>
<p class="text-indent-2 "><span class="level-num">(1)</span> Housing Production Trust Fund. - $100,000,00 (including $26,538,000 from enterprise and other funds and $73,462,000 from enterprise and other funds - dedicated taxes);</p>`),
    );
    const hptf = act.titles[0]?.agencies[0];
    expect(hptf?.printed).toBe("$100,000,00");
    expect(hptf?.wellFormed).toBe(false);
    expect(hptf?.parts).toEqual([26_538_000, 73_462_000]);
  });
  it("refuses a numbered paragraph it cannot read", () => {
    expect(() =>
      readLocalBudgetAct(
        page(`<h1>Financing and Other</h1>
<p class="text-indent-1 "> For financing and other costs, $5 (including $5 from local funds), to be allocated as follows:</p>
<p class="text-indent-2 "><span class="level-num">(1)</span> Something printed without an amount;</p>`),
      ),
    ).toThrow(/paragraph not read/);
  });
});

const TABLE_31 = `Table 3-1
General Fund Revenues, FY 2022-2027
(Dollars in Thousands)
                                        FY 2022        FY 2023    FY 2024    FY 2025    FY 2026    FY 2027
Type of Revenue                           Actual        Revised   Original Projected  Projected  Projected
Local Fund - Baseline                9,886,771      9,711,760 9,687,962 9,869,299 10,178,472 10,505,715
Level Change                                           -175,011    -23,798    181,337    309,173    327,243
  Taxes (net)                          9,221,936      9,034,217  9,070,589  9,278,660  9,600,342  9,941,717
  General Purpose Non-Tax Revenues       624,165        633,812    575,915    548,882    535,148    521,016
  Transfer from Lottery (net)             40,670          43,731    41,458     41,758     42,982     42,982
Dedicated/Special Purpose - Baseline 1,214,921      1,343,952 1,339,462 1,344,122 1,347,687 1,354,790
  Dedicated Taxes                        545,249        589,125    615,279    635,521    649,836    646,367
  Special Purpose (O-Type) Revenues      669,671        754,827    724,183    708,602    697,851    708,423
Total Revenue - Baseline            11,101,692     11,055,712 11,027,424 11,213,421 11,526,159 11,860,505

Revenue Policy Proposals                                     -     63,859      247,850      246,888      248,212

Total Revenue with Proposals        11,101,692     11,055,712 11,091,283 11,461,271 11,773,047 12,108,717

Revenue                                                              FY 2024 Approved Budget and Financial Plan
3-2
`;

function fakeContext(text: string): PlaceContext {
  return {
    doc: () =>
      ({
        spec: {},
        absPath: "",
        document: { pages: 2 },
      }) as unknown as ReturnType<PlaceContext["doc"]>,
    pageText: (_doc: string, p: number) => (p === 2 ? text : "3\nRevenue\n3-1\n"),
    json: () => null,
    htmlText: () => "",
  };
}

describe("Table 3-1, the budgeted revenue estimate", () => {
  it("reads the budget year's Original column from the right, including the policy proposals", () => {
    const t = revenueTable(
      fakeContext(TABLE_31),
      { doc: "rev", fy: 2024, edition: "FY 2024 Approved Budget and Financial Plan" },
      "key",
    );
    expect(t.title).toBe(
      "Budgeted revenue estimate (Table 3-1, General Fund Revenues, FY 2022-2027)",
    );
    expect(t.lines.map((l) => [l.original, l.amount])).toEqual([
      ["Taxes (net)", 9_070_589_000],
      ["General Purpose Non-Tax Revenues", 575_915_000],
      ["Transfer from Lottery (net)", 41_458_000],
      ["Dedicated Taxes", 615_279_000],
      ["Special Purpose (O-Type) Revenues", 724_183_000],
      ["Revenue Policy Proposals", 63_859_000],
    ]);
    expect(t.total.amount).toBe(11_091_283_000);
    expect(t.total.receipt.column).toBe("FY 2024 Original");
    expect(t.total.receipt.pageLabel).toBe("printed page 3-2");
  });
  it("refuses another edition and a year that is not the Original column", () => {
    const ctx = fakeContext(TABLE_31.replace("Approved", "Proposed"));
    expect(() =>
      revenueTable(
        ctx,
        { doc: "rev", fy: 2024, edition: "FY 2024 Approved Budget and Financial Plan" },
        "key",
      ),
    ).toThrow(/footer/);
    expect(() =>
      revenueTable(
        fakeContext(TABLE_31),
        { doc: "rev", fy: 2025, edition: "FY 2024 Approved Budget and Financial Plan" },
        "key",
      ),
    ).toThrow(/Original/);
  });
});
