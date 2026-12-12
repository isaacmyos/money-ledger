// Connecticut's budget-bill reader (pipeline/budgets/ct/appropriations.ts): fund sections with
// agencies, totals, lapses and net rows; revenue-estimate sections with groups, sub-headings and
// subtotals; and refusal of what it cannot place.
import { describe, expect, it } from "vitest";
import {
  readFundSections,
  readRevenueSections,
  type BillPages,
} from "../../pipeline/budgets/ct/appropriations.ts";

/** A printed line: a label and up to two figures right-aligned under the year columns. */
const row = (label: string, a = "", b = "") =>
  `${label.padEnd(44)}${a.padStart(16)}${b.padStart(16)}`;

const pages = (texts: string[], noise: RegExp[] = []): BillPages => ({
  pageText: (p) => texts[p - 1] ?? "",
  first: 1,
  last: texts.length,
  noise,
});

const FOOTER = /^Public Act No\. \d+-\d+\s+\d+ of \d+$/;

const PAGE_1 = [
  "   Section 1. (Effective July 1, 2025) The following sums are appropriated",
  "from the GENERAL FUND for the annual periods indicated for the",
  "purposes described.",
  "",
  row("", "2025-2026", "2026-2027"),
  " LEGISLATIVE",
  "",
  " COMMISSION ON WOMEN, CHILDREN,",
  " SENIORS, EQUITY AND OPPORTUNITY",
  row(" Personal Services", "1,127,850", "1,227,933"),
  row(" Other Expenses", "60,000", "60,000"),
  row(" AGENCY TOTAL", "1,187,850", "1,287,933"),
  "",
  " ELECTIONS ENFORCEMENT",
  " COMMISSION",
  row(" Elections Enforcement Commission", "4,257,796", "4,255,296"),
  "",
  " STATE COMPTROLLER - FRINGE",
  " BENEFITS",
  row(" State Employees Retirement Contributions -", "1,410,902,244", "1,324,870,699"),
  " UAL",
  row(" Unemployment Compensation", "4,128,400", "4,049,400"),
  row(" AGENCY TOTAL", "1,415,030,644", "1,328,920,099"),
  "",
  "",
  "Public Act No. 25-168                                   1 of 9",
].join("\n");

const PAGE_2 = [
  "                         House Bill No. 7287",
  " NON-FUNCTIONAL",
  "",
  " STATE COMPTROLLER -",
  " MISCELLANEOUS",
  row(" Nonfunctional - Change to Accruals", "", "261,199"),
  row(" AGENCY TOTAL", "", "261,199"),
  "",
  row(" Adjust Requested Funding - Judicial", "", "18,106"),
  row(" TOTAL - GENERAL FUND", "1,420,476,290", "1,334,724,527"),
  "",
  " LESS:",
  "",
  row(" Unallocated Lapse", "-63,710,570", "-73,710,570"),
  "",
  row(" NET - GENERAL FUND", "1,356,765,720", "1,261,013,957"),
  "",
  "   Sec. 2. (Effective July 1, 2025) The following sums are appropriated",
  "from the TOURISM FUND for the annual periods indicated for the",
  "purposes described.",
  "",
  row("", "2025-2026", "2026-2027"),
  " CONSERVATION AND DEVELOPMENT",
  "",
  " DEPARTMENT OF ECONOMIC AND COMMUNITY",
  " DEVELOPMENT",
  row(" Statewide Marketing", "17,884,502", "18,709,502"),
  "",
  "   Sec. 3. (Effective July 1, 2025) (a) The Secretary of the Office of Policy",
  "and Management may make reductions in allotments.",
].join("\n");

describe("Connecticut budget bill reader: fund sections", () => {
  const sections = readFundSections(pages([PAGE_1, PAGE_2], [FOOTER, /^House Bill No\. \d+$/]));

  it("reads each fund's section until the first section that is not an appropriation", () => {
    expect(sections.map((s) => [s.section, s.fund])).toEqual([
      [1, "GENERAL FUND"],
      [2, "TOURISM FUND"],
    ]);
  });

  it("joins wrapped agency names, takes AGENCY TOTAL or a lone account, and skips a wrapped account label in capitals", () => {
    const general = sections[0];
    expect(general?.agencies.map((a) => [a.agency, a.row.label, a.row.values, a.row.page])).toEqual(
      [
        [
          "COMMISSION ON WOMEN, CHILDREN, SENIORS, EQUITY AND OPPORTUNITY",
          "AGENCY TOTAL",
          [1187850, 1287933],
          1,
        ],
        [
          "ELECTIONS ENFORCEMENT COMMISSION",
          "Elections Enforcement Commission",
          [4257796, 4255296],
          1,
        ],
        ["STATE COMPTROLLER - FRINGE BENEFITS", "AGENCY TOTAL", [1415030644, 1328920099], 1],
        ["STATE COMPTROLLER - MISCELLANEOUS", "AGENCY TOTAL", [null, 261199], 2],
      ],
    );
  });

  it("places a lone figure under its own year column", () => {
    expect(sections[0]?.unattached.map((r) => [r.label, r.values])).toEqual([
      ["Adjust Requested Funding - Judicial", [null, 18106]],
    ]);
  });

  it("reads the total, the lapses and the net row", () => {
    const general = sections[0];
    expect(general?.total?.values).toEqual([1420476290, 1334724527]);
    expect(general?.lapses.map((l) => [l.label, l.values])).toEqual([
      ["Unallocated Lapse", [-63710570, -73710570]],
    ]);
    expect(general?.net?.values).toEqual([1356765720, 1261013957]);
  });

  it("keeps a one-agency fund with no total row", () => {
    const tourism = sections[1];
    expect(tourism?.total).toBeNull();
    expect(tourism?.agencies.map((a) => [a.agency, a.row.values])).toEqual([
      ["DEPARTMENT OF ECONOMIC AND COMMUNITY DEVELOPMENT", [17884502, 18709502]],
    ]);
  });

  it("refuses an agency with several accounts and no AGENCY TOTAL", () => {
    const text = [
      "Sec. 1. (Effective July 1, 2025) The following sums are appropriated from the BANKING FUND for the annual periods indicated for the purposes described.",
      row("", "2025-2026", "2026-2027"),
      " DEPARTMENT OF BANKING",
      row(" Personal Services", "15,476,809", "15,496,809"),
      row(" Other Expenses", "1,378,010", "1,375,510"),
      "",
      " LABOR DEPARTMENT",
      row(" Customized Services", "965,689", "965,689"),
      row(" TOTAL - BANKING FUND", "17,820,508", "17,838,008"),
    ].join("\n");
    expect(() => readFundSections(pages([text]))).toThrow(/2 accounts and no AGENCY TOTAL/);
  });
});

const REVENUE = [
  "   Sec. 460. (Effective July 1, 2025) The appropriations in section 1 of this",
  "act are supported by the GENERAL FUND revenue estimates as",
  "follows:",
  "",
  row("", "2025-2026", "2026-2027"),
  " TAXES",
  " Personal Income",
  row("    Withholding", "$9,287,200,000", "$9,645,100,000"),
  row("    Estimates and Finals", "3,343,700,000", "3,434,700,000"),
  row(" Sales and Use", "5,103,100,000", "5,230,300,000"),
  row(" Miscellaneous", "21,900,000", "21,300,000"),
  row(" TOTAL TAXES", "17,755,900,000", "18,331,400,000"),
  "",
  row(" Refunds of Taxes", "(1,966,800,000)", "(2,040,800,000)"),
  row(" NET GENERAL FUND REVENUE", "15,789,100,000", "16,290,600,000"),
  "",
  " OTHER REVENUE",
  row(" Miscellaneous", "189,100,000", "194,100,000"),
  row(" Transfer to Budget Reserve Fund -", "(730,400,000)", "(622,700,000)"),
  "  Volatility Cap",
  row(" NET TOTAL OTHER REVENUE", "(541,300,000)", "(428,600,000)"),
  "",
  row(" TOTAL GENERAL FUND REVENUE", "15,247,800,000", "15,862,000,000"),
  "",
  "   Sec. 461. (Effective July 1, 2025) The appropriations in section 2 of this",
  "act are supported by the TOURISM FUND revenue estimates as follows:",
  "",
  row("", "2025-2026", "2026-2027"),
  row(" Room Occupancy Tax", "$15,500,000", "$16,000,000"),
  row(" TOTAL TOURISM", "15,500,000", "16,000,000"),
  " FUND REVENUE",
  "",
  "   Sec. 462. (Effective July 1, 2025) The Secretary shall grant aid as follows:",
  row("Branford", "100,000", "100,000"),
].join("\n");

describe("Connecticut budget act reader: revenue estimates", () => {
  const sections = readRevenueSections(pages([REVENUE]));

  it("reads each fund's revenue section and its last total row, wrapped label joined", () => {
    expect(sections.map((s) => [s.section, s.fund, s.total.label, s.total.values])).toEqual([
      [460, "GENERAL FUND", "TOTAL GENERAL FUND REVENUE", [15247800000, 15862000000]],
      [461, "TOURISM FUND", "TOTAL TOURISM FUND REVENUE", [15500000, 16000000]],
    ]);
  });

  it("passes over subtotals, keeps groups and sub-headings, and joins a wrapped row label", () => {
    const general = sections[0];
    expect(general?.lines.map((l) => [l.group, l.subheading, l.label, l.row.values[0]])).toEqual([
      ["TAXES", "Personal Income", "Withholding", 9287200000],
      ["TAXES", "Personal Income", "Estimates and Finals", 3343700000],
      ["TAXES", null, "Sales and Use", 5103100000],
      ["TAXES", null, "Miscellaneous", 21900000],
      ["TAXES", null, "Refunds of Taxes", -1966800000],
      ["OTHER REVENUE", null, "Miscellaneous", 189100000],
      ["OTHER REVENUE", null, "Transfer to Budget Reserve Fund - Volatility Cap", -730400000],
    ]);
    const sum = (c: 0 | 1) => general?.lines.reduce((x, l) => x + (l.row.values[c] ?? 0), 0);
    expect([sum(0), sum(1)]).toEqual(general?.total.values);
  });
});
