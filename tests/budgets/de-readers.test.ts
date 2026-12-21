// Delaware's readers on page text as pdftotext -layout prints it (pipeline/budgets/de/act.ts,
// summary.ts, status.ts) and its stage aliases (pipeline/budgets/de/aliases.ts). Fixture text is
// copied from the documents the place file reads (FY 2027 act, Laws of Delaware 85:324; OMB's FY
// 2022 Financial Summary; Senate Joint Resolution No. 22). No raw files needed.
import { describe, expect, it } from "vitest";
import {
  departmentRows,
  readSection1,
  stripLineNumber,
  totalsRows,
} from "../../pipeline/budgets/de/act.ts";
import { ALIASES } from "../../pipeline/budgets/de/aliases.ts";
import {
  isoDate,
  readBillStatus,
  readRevenueResolution,
} from "../../pipeline/budgets/de/status.ts";
import { readFiscalOverview, readRevenueTable } from "../../pipeline/budgets/de/summary.ts";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";
import { itemAt } from "../../shared/must.ts";

const TOTALS_2027 = [
  "                                                                                          Year ending June 30, 2027",
  "1                      Personnel                                                                    $",
  "2    TFO       TFC       NSF       ASF        GF                                    TFO            ASF                 GF",
  "3",
  "4                                                       TOTALS",
  "5",
  "6    1,587.0   296.0    1,774.4    1,908.4   11,813.4   TOTAL -- DEPARTMENTS        478,901.0    1,127,259.1          4,148,269.1",
  "7",
  "8                         360.0                793.0    TOTAL -- HIGHER EDUCATION                                      330,329.2",
  " 9",
  "10                         44.6      18.2    16,922.8   TOTAL -- PUBLIC EDUCATION                    6,251.2          2,518,197.2",
  "11",
  "12   1,587.0   296.0    2,179.0    1,926.6   29,529.2   GRAND TOTAL                 478,901.0    1,133,510.3          6,996,795.5",
].join("\n");

const DELDOT_2027 = [
  " 1                          (55-00-00) DEPARTMENT OF TRANSPORTATION",
  " 2",
  " 3          Personnel                                                            $ Line Item",
  " 45   NSF    TFO      TFC     (55-01-00) Office of the Secretary               GF          TFO",
  "  5                             (55-11-60) Toll Administration",
  "15            517.0           TOTAL -- Motor Vehicles                          5,000.0       66,021.6",
  "16",
  "17",
  "18          1,587.0   296.0   TOTAL -- DEPARTMENT OF TRANSPORTATION            5,000.0      478,901.0",
  "",
].join("\n");

const DSCYF_2027 = [
  " 1                       (37-00-00) DEPARTMENT OF SERVICES FOR CHILDREN,",
  " 2                                    YOUTH AND THEIR FAMILIES",
  " 3",
  " 4           Personnel                                                          $ Program                  $ Line Item",
  " 5   NSF      ASF         GF                                                  ASF        GF             ASF           GF",
  " 6                                 (37-05-00) Youth Rehabilitative Services",
  "36    31.3      43.8     1,234.4   TOTAL -- DEPARTMENT OF                                              18,664.1      238,395.3",
  "37                                          SERVICES FOR CHILDREN,",
  "38                                          YOUTH AND THEIR FAMILIES",
  "",
].join("\n");

const GUARD_2027 = [
  " 1                               (76-00-00) DELAWARE NATIONAL GUARD",
  " 2",
  " 3           Personnel                                                        $ Program                 $ Line Item",
  " 4   NSF       ASF       GF                                                 ASF        GF             ASF         GF",
  " 5                               (76-01-01) Delaware National Guard",
  "18    99.5                31.5   TOTAL -- DELAWARE NATIONAL GUARD                                                       6,467.6",
].join("\n");

const REVENUE_2022 = [
  "  Financial Summary",
  "                                         GENERAL FUND REVENUE",
  "                                                         ($ Millions)",
  "                                                                     Fiscal Year          Fiscal Year            Fiscal Year",
  "                                                                        2020                 2021                   2022",
  "                                                                       Actual              Forecast               Forecast",
  " Personal Income Taxes                                               $       1,666.2      $       1,939.9       $        1,894.5",
  " Corporation Income Taxes                                                      160.0                191.8                  162.3",
  " Franchise Taxes                                                               957.7                996.1                  996.1",
  " Gross Receipts Tax                                                            253.8                263.5                  276.4",
  " Hospital Board and Treatment Sales                                             26.3                  23.4                   23.7",
  " Dividends and Interest                                                         47.1                  78.8                   33.9",
  " Public Utility Taxes                                                           35.8                  37.9                   32.0",
  " Cigarette Taxes                                                               119.2                110.5                  106.4",
  " Realty Transfer Taxes                                                         166.2                204.9                  184.9",
  " Insurance Taxes                                                                76.4                  88.4                   76.0",
  " Abandoned Property                                                            554.0                554.0                  525.0",
  " Business Entity Fees                                                          127.0                130.0                  132.9",
  " Bank Franchise Taxes                                                           80.9                  68.7                   87.9",
  " Lottery Sales                                                                 177.4                196.9                  213.6",
  " Limited Partnerships and Limited Liability",
  "                                                                               345.1                373.6                  373.6",
  " Companies",
  " Uniform Commercial Code                                                        25.6                  25.6                   26.2",
  " Other Revenues                                                                 86.6                  89.0                   91.2",
  " Total Revenue                                                       $       4,905.2      $       5,373.0       $        5,236.6",
  " LESS: Revenue Refunds                                                       (379.4)                (473.7)                (471.2)",
  " NET REVENUE                                                         $       4,525.8      $        4,899.3      $        4,765.4",
  " ADJUSTMENTS:",
  "  Personal Income Taxes                                                                             (18.8)                  (10.5)",
  "   Lottery Sales                                                                                                              (0.8)",
  "                                                                                                    (18.8)                  (11.3)",
  " TOTAL                                                                                    $        4,880.5      $        4,754.1",
  "The Delaware Economic and Financial Advisory Council (DEFAC) adopted Fiscal Year 2021 and Fiscal Year 2022 revenue estimates at the",
  "December 2020 meeting.",
  "                                                                7",
].join("\n");

const OVERVIEW_2022 = [
  "Financial Summary",
  "                                            FISCAL OVERVIEW",
  "                                                    ($ Millions)",
  "                                                                Fiscal Year           Fiscal Year           Fiscal Year",
  "                                                                   2020                  2021                  2022",
  "                                                                  Actual              Estimated             Estimated",
  "  Revenue                                                       $     4,525.8     $         4,880.5     $        4,754.1 *",
  "  Appropriations",
  "      Operating Budget                                                4,451.9               4,547.0              4,706.1",
  "      Grants-In-Aid                                                      55.1                  54.5                 55.5",
  "      Supplemental                                                       62.0                     -                 35.7",
  "      General Funds to Capital                                          184.3                  35.4                260.5",
  "  Total Appropriations                                                4,753.2               4,636.9              5,057.8",
  "  Continuing and Encumbered",
].join("\n");

const SJR22 = [
  "                                           SENATE JOINT RESOLUTION NO. 22",
  "     THE OFFICIAL GENERAL FUND REVENUE ESTIMATE FOR FISCAL YEAR 2027.",
  "8             NOW, THEREFORE:",
  "9             BE IT RESOLVED by the Senate and House of Representatives of the 153rd General Assembly of the",
  "10   State of Delaware, with the approval of the Governor, that the estimated gross general fund revenue for Fiscal Year",
  "11   2027 is $7,841.3 million, estimated revenue refunds are $563.8 million, estimated net State general fund revenue is",
  "12   $7,277.5 million and estimated unencumbered funds are $408.8 million.",
].join("\n");

// The bill detail pages as lib/html.ts turns them into text (shortened).
const SB335_PAGE =
  "Glossary of Terms Senate Bill 335 153rd General Assembly (2025 - 2026) Progress Status: Signed 6/30/26 What typically happens next? The General Assembly has ended, the current status is the final status. Details Introduced on: 6/16/26 Primary Sponsor: Paradee Volume:Chapter: Laws of Delaware .\"> 85:324 Governor's Advisory Number: 45";
const HB500_PAGE =
  "Glossary of Terms House Bill 500 153rd General Assembly (2025 - 2026) Progress Status: Signed 7/6/26 (7/6/2026 Line-Item Veto - See Governor's Advisory #46) What typically happens next? The General Assembly has ended, the current status is the final status. Details Introduced on: 6/25/26 Primary Sponsor: Heffernan Volume:Chapter: Laws of Delaware .\"> 85:341";
const SB225_PAGE =
  'Glossary of Terms Senate Bill 225 153rd General Assembly (2025 - 2026) Progress Status: Senate Finance 1/29/26 What typically happens next? The General Assembly has ended, the current status is the final status. Details Introduced on: 1/29/26 Primary Sponsor: Sokola Volume:Chapter: Laws of Delaware ."> N/A';

describe("Section 1 of the budget act", () => {
  it("blanks the printed line numbers and keeps every column in place", () => {
    expect(stripLineNumber("36    31.3      43.8")).toBe("      31.3      43.8");
    expect(stripLineNumber(" 45   NSF    TFO")).toBe("      NSF    TFO");
    expect(stripLineNumber("          1,587.0   296.0")).toBe("          1,587.0   296.0");
  });

  it("places Transportation's figures under its own header (GF and TFO, NSF TFO TFC)", () => {
    const rows = departmentRows(DELDOT_2027, 52);
    expect(rows).toHaveLength(1); // "TOTAL -- Motor Vehicles" is a division, not a department
    const [r] = rows;
    expect(r?.label).toBe("TOTAL -- DEPARTMENT OF TRANSPORTATION");
    expect(r?.dollars.GF?.value).toBe(5000);
    expect(r?.dollars.TFO?.value).toBe(478901);
    expect(r?.positions.TFO?.value).toBe(1587);
    expect(r?.positions.TFC?.value).toBe(296);
    expect(r?.positions.NSF).toBeUndefined();
  });

  it("joins a department name wrapped over two lines", () => {
    const [r] = departmentRows(DSCYF_2027, 39);
    expect(r?.name).toBe("DEPARTMENT OF SERVICES FOR CHILDREN, YOUTH AND THEIR FAMILIES");
    expect(r?.dollars.ASF?.value).toBe(18664.1);
    expect(r?.dollars.GF?.value).toBe(238395.3);
    expect(r?.positions).toMatchObject({
      NSF: { value: 31.3 },
      ASF: { value: 43.8 },
      GF: { value: 1234.4 },
    });
  });

  it("places a lone figure by its column, leaving blank funds out", () => {
    const [r] = departmentRows(GUARD_2027, 58);
    expect(r?.dollars.GF?.value).toBe(6467.6);
    expect(r?.dollars.ASF).toBeUndefined();
    expect(r?.positions.NSF?.value).toBe(99.5);
    expect(r?.positions.GF?.value).toBe(31.5);
    expect(r?.positions.ASF).toBeUndefined();
  });

  it("reads the TOTALS page by fund", () => {
    const rows = totalsRows(TOTALS_2027, 66);
    expect(rows.map((r) => r.label)).toEqual([
      "TOTAL -- DEPARTMENTS",
      "TOTAL -- HIGHER EDUCATION",
      "TOTAL -- PUBLIC EDUCATION",
      "GRAND TOTAL",
    ]);
    const gt = rows[3];
    expect(gt?.dollars.TFO?.value).toBe(478901);
    expect(gt?.dollars.ASF?.value).toBe(1133510.3);
    expect(gt?.dollars.GF?.value).toBe(6996795.5);
    expect(gt?.positions.GF?.value).toBe(29529.2);
    expect(rows[1]?.dollars.GF?.value).toBe(330329.2);
    expect(rows[1]?.dollars.ASF).toBeUndefined();
  });

  it("stops when the departments do not add up to the GRAND TOTAL", () => {
    const first =
      " 1                          (01-00-00) LEGISLATIVE\n 4   NSF       ASF       GF                                                 ASF        GF             ASF         GF\n43                      115.0   TOTAL -- LEGISLATIVE                                                                    30,397.5";
    const pages = [first, TOTALS_2027];
    expect(() => readSection1((p) => itemAt(pages, p - 1), 2)).toThrow(/GRAND TOTAL is/);
  });
});

describe("OMB's Financial Summary", () => {
  it("reads the budget year's revenue by source, joining a wrapped label", () => {
    const t = readRevenueTable(REVENUE_2022, 2022);
    expect(t.column).toBe("Fiscal Year 2022 Forecast");
    expect(t.sources).toHaveLength(17);
    expect(t.sources[0]).toEqual({
      label: "Personal Income Taxes",
      printed: "1,894.5",
      value: 1894.5,
    });
    expect(t.sources.find((s) => s.label.startsWith("Limited"))?.label).toBe(
      "Limited Partnerships and Limited Liability Companies",
    );
    expect(t.refunds.value).toBe(-471.2);
    expect(t.net.value).toBe(4765.4);
    // Only the budget year's adjustments: "Lottery Sales (0.8)" prints in FY 2022 only.
    expect(t.adjustments.map((a) => [a.label, a.value])).toEqual([
      ["Personal Income Taxes", -10.5],
      ["Lottery Sales", -0.8],
    ]);
    expect(t.adjustedTotal?.value).toBe(4754.1);
  });

  it("refuses a table for another year", () => {
    expect(() => readRevenueTable(REVENUE_2022, 2023)).toThrow(/no column header/);
  });

  it("reads the Fiscal Overview's appropriations, the budget year's column", () => {
    const o = readFiscalOverview(OVERVIEW_2022, 2022);
    expect(o.column).toBe("Fiscal Year 2022 Estimated");
    expect(o.appropriations.map((a) => [a.label, a.value])).toEqual([
      ["Operating Budget", 4706.1],
      ["Grants-In-Aid", 55.5],
      ["Supplemental", 35.7],
      ["General Funds to Capital", 260.5],
    ]);
    expect(o.total.value).toBe(5057.8);
  });
});

describe("the General Assembly's pages", () => {
  it("reads a signed bill with no veto", () => {
    const s = readBillStatus(SB335_PAGE);
    expect(s.bill).toBe("Senate Bill 335");
    expect(s.signed).toBe("2026-06-30");
    expect(s.signedQuote).toBe("Progress Status: Signed 6/30/26");
    expect(s.veto).toBe(false);
    expect(s.chapter).toBe("85:324");
    expect(s.introduced).toBe("2026-06-16");
  });

  it("sees a line-item veto next to the signature", () => {
    const s = readBillStatus(HB500_PAGE);
    expect(s.signed).toBe("2026-07-06");
    expect(s.veto).toBe(true);
  });

  it("reads a bill that was never signed (the Governor's bill)", () => {
    const s = readBillStatus(SB225_PAGE);
    expect(s.signed).toBeNull();
    expect(s.introducedQuote).toBe("Introduced on: 1/29/26");
    expect(s.chapter).toBeNull();
  });

  it("converts dates", () => {
    expect(isoDate("7/1/25")).toBe("2025-07-01");
  });

  it("reads the revenue estimate resolution and checks gross less refunds", () => {
    const r = readRevenueResolution(SJR22, 2027);
    expect(r.heading).toBe("SENATE JOINT RESOLUTION NO. 22");
    expect(r.gross.value).toBe(7841.3);
    expect(r.refunds.value).toBe(563.8);
    expect(r.net.value).toBe(7277.5);
    expect(() => readRevenueResolution(SJR22.replace("$7,277.5", "$7,277.4"), 2027)).toThrow(
      /gross less refunds/,
    );
    expect(() => readRevenueResolution(SJR22, 2026)).toThrow(/not the Fiscal Year 2026/);
  });
});

describe("Delaware's stage aliases", () => {
  it("are anchored and name one stage each", () => {
    for (const a of ALIASES) {
      expect(a.pattern.source.startsWith("^")).toBe(true);
      expect(a.pattern.source.endsWith("$")).toBe(true);
    }
  });

  it("read the Financial Summary's budget-year columns as proposed", () => {
    expect(
      aliasStage(
        "Fiscal Year 2027 Governor's Recommended Operating Budget: Financial Summary: General Fund Revenue: Fiscal Year 2027 Forecast",
      ),
    ).toBe("proposed");
    expect(
      aliasStage(
        "Fiscal Year 2027 Governor's Recommended Operating Budget: Financial Summary: Fiscal Overview: Fiscal Year 2027 Estimated",
      ),
    ).toBe("proposed");
  });

  it("read the revenue estimate resolution as adopted", () => {
    expect(
      aliasStage(
        "Senate Joint Resolution No. 22: estimated net State general fund revenue for Fiscal Year 2027",
      ),
    ).toBe("adopted");
    expect(
      aliasStage(
        "House Joint Resolution No. 6: estimated net State general fund revenue for Fiscal Year 2026",
      ),
    ).toBe("adopted");
  });

  it("do not match other columns", () => {
    for (const header of [
      // The current year's forecast in the same table is not the proposal.
      "Fiscal Year 2027 Governor's Recommended Operating Budget: Financial Summary: General Fund Revenue: Fiscal Year 2026 Forecast",
      "Fiscal Year 2027 Governor's Recommended Operating Budget: Financial Summary: Fiscal Overview: Fiscal Year 2026 Estimated",
      "Fiscal Year 2027 Governor's Recommended Operating Budget: Financial Summary: General Fund Revenue: Fiscal Year 2025 Actual",
      "Fiscal Year 2027 Forecast",
      "Fiscal Year 2027 Estimated",
      "Senate Joint Resolution No. 22: estimated unencumbered funds for Fiscal Year 2027",
      "estimated net State general fund revenue for Fiscal Year 2027",
    ])
      expect(aliasStage(header)).toBeNull();
  });
});
