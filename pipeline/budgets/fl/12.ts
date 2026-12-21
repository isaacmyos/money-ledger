// Florida (state government). Fiscal year July 1 to June 30, named for the year it ends. The
// Legislature appropriates one year at a time in the General Appropriations Act (GAA).
//
// Proposed: the Governor's recommended General Appropriations Act, which the Executive Office of
// the Governor publishes in bill form with each year's budget recommendations
// (floridabudgetfy2627.com keeps every year since FY 2019-20). Adopted: the enrolled General
// Appropriations Act, the bill as both chambers passed it (flsenate.gov). Both print the act's
// own total ("TOTAL THIS GENERAL APPROPRIATION ACT": General Revenue, trust funds, positions, all
// funds) and the same summary schedules (pipeline/budgets/fl/gaa.ts reads them):
//
// - spending by department, all funds and General Revenue, and positions, in millions of dollars
//   to one decimal (positions to hundredths): SUMMARY BY SECTION BY DEPARTMENT, operating and
//   fixed capital outlay;
// - spending by appropriation category, all funds and General Revenue, in whole dollars: SUMMARY
//   FOR ALL SECTIONS;
// - spending by fund (General Revenue, the Lottery, PECO and Tobacco trust funds, other trust
//   funds): the total row of SUMMARY BY SECTION BY DEPARTMENT.
//
// The enrolled act is what the Legislature passed. The Governor then signs it with line-item
// vetoes, which are not subtracted here (each cycle's notes say so).
//
// Revenue is not recorded: Florida does not budget revenue. The Governor's "Receipts by Source"
// tables and the Legislature's revenue figures are the Revenue Estimating Conference's forecasts,
// which the method does not accept as a budget.
//
// Pages are PDF indexes; pageLabel gives the printed folio, which runs one behind the PDF page.
// The Governor's budget site sends its certificate without the DigiCert EV RSA CA G2 intermediate;
// a fresh download needs CURL_CA_BUNDLE with that intermediate added (see the cycle notes and
// docs/budgets-requests.md). The cached books need no network.
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent } from "../lib/build.ts";
import { tidyName } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  ALL_SECTIONS_TITLE,
  DEPARTMENT_TITLE,
  printedLine,
  readActTotals,
  readAllSections,
  readDepartments,
  type ActTotals,
  type DepartmentColumn,
  type PageText,
} from "./gaa.ts";
import { firstItems } from "../../../shared/must.ts";

const EOG = "Executive Office of the Governor of Florida";
const SENATE = "The Florida Senate (Florida Legislature)";
const TERMS =
  "Public record of the State of Florida (chapter 119, Florida Statutes); no license stated, reused as a public record with attribution";
const GOV_SITE = "https://floridabudgetfy2627.com/content";
const FLSENATE = "https://www.flsenate.gov/Session/Bill";
const PRESS = "https://www.flgov.com/eog/news/press";

const KEY = {
  all: "gaa-total",
  general: "general-revenue",
  trust: "trust-funds",
  fte: "gaa-positions",
};

/** "2026-27" for the fiscal year ending 2027. */
const fyLabel = (fy: number) => `${fy - 1}-${String(fy).slice(2)}`;

const BASIS = {
  all: (who: string) =>
    `Every appropriation in the act (its "TOTAL THIS GENERAL APPROPRIATION ACT"), operating and fixed capital outlay, from the General Revenue Fund and all trust funds (federal money is appropriated from trust funds), ${who}. Money moved from one trust fund to another and appropriated again is counted in both places`,
  general: (who: string) =>
    `The General Revenue Fund, Florida's general fund, as the act appropriates it ${who}`,
  trust: (who: string) =>
    `All trust funds (state and federal), as the act appropriates them ${who}: all funds less the General Revenue Fund`,
  fte: (who: string) =>
    `Full-time-equivalent positions the act authorizes (salary rate positions), all funds, ${who}`,
};

const WHO = {
  proposed: "as the Governor recommended",
  adopted: "as both chambers of the Legislature passed it, before the Governor's line-item vetoes",
} as const;

/** The summaries print department names abbreviated; these are the departments' names. */
const DEPARTMENTS: Record<string, string> = {
  "ADMINISTERED FUNDS": "Administered Funds",
  "AGENCY/HEALTH CARE ADMIN": "Agency for Health Care Administration",
  "AGENCY/PERSONS WITH DISABL": "Agency for Persons with Disabilities",
  "AGRIC/CONSUMER SVCS/COMMR": "Department of Agriculture and Consumer Services",
  "BUSINESS/PROFESSIONAL REG": "Department of Business and Professional Regulation",
  "CHILDREN & FAMILIES": "Department of Children and Families",
  "CITRUS, DEPT OF": "Department of Citrus",
  // The Department of Economic Opportunity was renamed the Department of Commerce in 2023.
  "ECONOMIC OPPORTUNITY": "Department of Commerce (Economic Opportunity until 2023)",
  COMMERCE: "Department of Commerce (Economic Opportunity until 2023)",
  "CORRECTIONS, DEPT OF": "Department of Corrections",
  "EDUCATION/EARLY LEARNING": "Education: Early Learning",
  "EDUCATION/PUBLIC SCHOOLS": "Education: Public Schools",
  "EDUCATION/FL COLLEGES": "Education: Florida College System",
  "EDUCATION/UNIVERSITIES": "Education: State Universities",
  "EDUCATION/OTHER": "Education: Other",
  "ELDER AFFAIRS, DEPT OF": "Department of Elder Affairs",
  "ENVIR PROTECTION, DEPT OF": "Department of Environmental Protection",
  "FINANCIAL SERVICES": "Department of Financial Services",
  "FISH/WILDLIFE CONSERV COMM": "Fish and Wildlife Conservation Commission",
  "FL COMMISN/OFFENDER REVIEW": "Florida Commission on Offender Review",
  "GOVERNOR, EXECUTIVE OFFICE": "Executive Office of the Governor",
  "HEALTH, DEPT OF": "Department of Health",
  "HIWAY SAFETY/MTR VEH, DEPT": "Department of Highway Safety and Motor Vehicles",
  "JUSTICE ADMINISTRATION": "Justice Administration",
  "JUVENILE JUSTICE, DEPT OF": "Department of Juvenile Justice",
  "LAW ENFORCEMENT, DEPT OF": "Department of Law Enforcement",
  "LEGAL AFFAIRS/ATTY GENERAL": "Department of Legal Affairs and Attorney General",
  "LEGISLATIVE BRANCH": "Legislative Branch",
  "LOTTERY, DEPARTMENT OF THE": "Department of the Lottery",
  "MANAGEMENT SRVCS, DEPT OF": "Department of Management Services",
  "MILITARY AFFAIRS, DEPT OF": "Department of Military Affairs",
  "PUBLIC SERVICE COMMISSION": "Public Service Commission",
  "REVENUE, DEPARTMENT OF": "Department of Revenue",
  "STATE COURT SYSTEM": "State Court System",
  "STATE, DEPT OF": "Department of State",
  "TRANSPORTATION, DEPT OF": "Department of Transportation",
  "VETERANS’ AFFAIRS, DEPT OF": "Department of Veterans' Affairs",
};

const CATEGORIES: Record<string, string> = {
  "TOTAL STATE OPERATIONS": "State Operations",
  "TOTAL AID TO LOC GOV - OPERATION": "Aid to Local Governments (Operating)",
  "TOTAL PYMT OF PEN, BEN & CLAIMS": "Payment of Pensions, Benefits and Claims",
  "TOTAL PASS THRU/ST & FED FUNDS": "Pass-Through of State and Federal Funds",
  "TOTAL MEDICAID AND TANF": "Medicaid and TANF",
  "TOTAL TRANS TO OTHER ENTITIES": "Transfers to Other Entities",
  "TOTAL STATE CAPITAL OUTLAY - DMS": "State Capital Outlay: Department of Management Services",
  "TOTAL ST CAPITAL OUTLAY - AGENCY": "State Capital Outlay: Agencies",
  "TOTAL STATE CAPITAL OUTLAY - DOT": "State Capital Outlay: Department of Transportation",
  "TOTAL STATE CAPITAL OUTLAY-PECO": "State Capital Outlay: Public Education Capital Outlay",
  "TOTAL AID TO LOC GOVT-CAP OUTLAY": "Aid to Local Governments (Fixed Capital Outlay)",
  "TOTAL DEBT SERVICE": "Debt Service",
};

/** The fund columns of the department summary, named as the funds are. */
const FUNDS: [DepartmentColumn, string][] = [
  ["GENERAL REVENUE", "General Revenue Fund"],
  ["LOTTERY", "Educational Enhancement Trust Fund (Lottery)"],
  ["PECO", "Public Education Capital Outlay and Debt Service Trust Fund (PECO)"],
  ["TOBACCO", "Tobacco Settlement Trust Fund"],
  ["OTHER TRUST", "Other trust funds"],
];

/** Alias tables keyed by the tidied printed label, as normalizeLabel looks them up. */
const keyed = (names: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(names).map(([printed, name]) => [tidyName(printed), name]));
const DEPARTMENT_ALIASES = keyed(DEPARTMENTS);
const CATEGORY_ALIASES = keyed(CATEGORIES);
const FUND_ALIASES = keyed(Object.fromEntries(FUNDS));

// ---- the documents of each year ----

interface Pages {
  /** The page with "TOTAL THIS GENERAL APPROPRIATION ACT". */
  total: number;
  /** SUMMARY FOR ALL SECTIONS and the operating-and-FCO part of SUMMARY BY SECTION BY DEPARTMENT; null where the document does not print them. */
  summaries: { allSections: number[]; departments: number[] } | null;
}

interface Book {
  id: string;
  title: string;
  url: string;
  file: string;
  pages: Pages;
}

interface Page {
  id: string;
  title: string;
  url: string;
  file: string;
}

interface Dated {
  date: string;
  quote: string;
}

interface Year {
  fy: number;
  gov: Book;
  /** The Governor's announcement of the recommendations. */
  release: Page & Dated;
  act: Book & { bill: string; chapter: string };
  /** The enacted bill's history page: final passage, approval, effective date. */
  history: Page & { passed: Dated; approved: Dated; effective: string };
  /** The Senate Appropriations Committee's hearing of the Senate's budget bill. */
  hearing: { page: Page; label: string } & Dated;
  notes: string[];
}

const govBill = (fy: number, path: string, pages: Pages): Book => ({
  id: `gov-rec-fy${fy}`,
  title: `Fiscal Year ${fyLabel(fy)} Governor's Recommended General Appropriations Act`,
  url: `${GOV_SITE}/${path}`,
  file: `gov-rec-fy${fy}.pdf`,
  pages,
});

const enrolled = (
  fy: number,
  session: string,
  bill: string,
  chapter: string,
  pages: Pages,
): Year["act"] => {
  const [kind, number] = firstItems(bill.split(" "), 2);
  return {
    id: `gaa-fy${fy}`,
    title: `General Appropriations Act for Fiscal Year ${fyLabel(fy)}, ${bill} (${session}), enrolled; chapter ${chapter}, Laws of Florida`,
    url: `${FLSENATE}/${session.replace(/ .*/, "")}/${number.replace("-", "")}/BillText/er/PDF`,
    file: `gaa-fy${fy}-${kind.toLowerCase()}${number.replace("-", "").toLowerCase()}-enrolled.pdf`,
    bill,
    chapter,
    pages,
  };
};

const billPage = (session: string, bill: string, title: string): Page => {
  const [kind, number] = firstItems(bill.split(" "), 2);
  const n = number.replace("-", "");
  return {
    id: `bill-${kind.toLowerCase()}${n.toLowerCase()}-${session.toLowerCase()}`,
    title: `${bill} (${session} session): ${title}, bill history`,
    url: `${FLSENATE}/${session}/${n}`,
    file: `bill-${kind.toLowerCase()}${n.toLowerCase()}-${session.toLowerCase()}.html`,
  };
};

const press = (fy: number, path: string, title: string, d: Dated): Year["release"] => ({
  id: `gov-release-fy${fy}`,
  title,
  url: `${PRESS}/${path}`,
  file: `gov-release-fy${fy}.html`,
  ...d,
});

const summaries = (allSections: number, departments: number): Pages["summaries"] => ({
  allSections: [allSections, allSections + 1],
  departments: [departments, departments + 1],
});

const HEARING = (bill: string) =>
  `Senate Appropriations Committee hearing: the committee reports ${bill}, the Senate's budget bill, favorably`;

const VETO_NOTE =
  "The adopted figures are the enrolled act as the Legislature passed it. The Governor approved it with line-item vetoes, which are not subtracted: the enacted budget is smaller by the vetoed amounts.";

const YEARS: Year[] = [
  {
    fy: 2027,
    gov: govBill(2027, "Current/reports/2026-Governors-Bill.pdf", {
      total: 407,
      summaries: summaries(417, 421),
    }),
    release: press(
      2027,
      "2025/governor-ron-desantis-announces-floridians-first-2026-2027-budget",
      "Governor Ron DeSantis Announces the Floridians First 2026-2027 Budget",
      {
        date: "2025-12-10",
        quote:
          "Governor Ron DeSantis Announces the Floridians First 2026-2027 Budget December 10 2025",
      },
    ),
    act: enrolled(2027, "2026E", "HB 5001-E", "2026-232", {
      total: 536,
      summaries: summaries(546, 550),
    }),
    history: {
      ...billPage("2026E", "HB 5001-E", "General Appropriations Act"),
      passed: {
        date: "2026-05-29",
        quote: "Passed as amended by Conference Committee Report; YEAS 35 NAYS 0 -SJ 359",
      },
      approved: { date: "2026-06-29", quote: "Governor vetoed specific Line Item(s)" },
      effective:
        "Effective Date: Except as otherwise provided herein, this act shall take effect July 1, 2026",
    },
    hearing: {
      page: billPage("2026", "SB 2500", "Appropriations"),
      label: `${HEARING("SB 2500")} (regular session)`,
      date: "2026-02-18",
      quote: "Submitted as Committee Bill and Reported Favorably by Appropriations; YEAS 18 NAYS 0",
    },
    notes: [
      "The 2026 regular session ended on March 13, 2026 without a budget (SB 2500 and HB 5001 died in conference). The Legislature passed the budget in Special Session E: HB 5001-E, passed May 29, 2026 and approved by the Governor, with line-item vetoes, on June 29, 2026 (chapter 2026-232, Laws of Florida).",
    ],
  },
  {
    fy: 2026,
    gov: govBill(2026, "FY26/reports/2025-Governors-Bill.pdf", {
      total: 363,
      summaries: summaries(373, 377),
    }),
    release: press(
      2026,
      "2025/governor-ron-desantis-announces-focus-fiscal-responsibility-2025-2026-budget",
      "Governor Ron DeSantis Announces the Focus on Fiscal Responsibility 2025-2026 Budget",
      {
        date: "2025-02-03",
        quote:
          "Governor Ron DeSantis Announces the Focus on Fiscal Responsibility 2025-2026 Budget February 3 2025",
      },
    ),
    act: enrolled(2026, "2025", "SB 2500", "2025-198", {
      total: 534,
      summaries: summaries(544, 548),
    }),
    history: {
      ...billPage("2025", "SB 2500", "Appropriations"),
      passed: {
        date: "2025-06-16",
        quote: "Passed as amended by Conference Committee Report; YEAS 34 NAYS 0 -SJ 1534",
      },
      approved: { date: "2025-06-30", quote: "Governor vetoed specific Line Item(s)" },
      effective: "Effective Date: 7/1/2025 except as otherwise provided",
    },
    hearing: {
      page: billPage("2025", "SB 2500", "Appropriations"),
      label: HEARING("SB 2500"),
      date: "2025-04-02",
      quote: "Submitted as Committee Bill and Reported Favorably by Appropriations; YEAS 18 NAYS 0",
    },
    notes: [
      "The 2025 regular session was extended; both chambers passed SB 2500 on June 16, 2025, and the Governor approved it, with line-item vetoes, on June 30, 2025 (chapter 2025-198, Laws of Florida).",
    ],
  },
  {
    fy: 2025,
    gov: govBill(2025, "FY25/reports/2024-Governors-Bill.pdf", {
      total: 389,
      summaries: summaries(399, 403),
    }),
    release: press(
      2025,
      "2023/governor-ron-desantis-announces-focus-floridas-future-budget-recommendations-fiscal",
      "Governor Ron DeSantis Announces the Focus on Florida's Future Budget Recommendations for Fiscal Year 2024-2025",
      {
        date: "2023-12-05",
        quote:
          "Governor Ron DeSantis Announces the Focus on Florida’s Future Budget Recommendations for Fiscal Year 2024-2025 December 5 2023",
      },
    ),
    act: enrolled(2025, "2024", "HB 5001", "2024-231", {
      total: 509,
      summaries: summaries(519, 523),
    }),
    history: {
      ...billPage("2024", "HB 5001", "General Appropriations Act"),
      passed: {
        date: "2024-03-08",
        quote: "Passed as amended by Conference Committee Report; YEAS 39 NAYS 0 -SJ 1292",
      },
      approved: { date: "2024-06-12", quote: "Governor vetoed specific Line Item(s)" },
      effective:
        "Effective Date: Except as otherwise provided herein, this act shall take effect July 1, 2024",
    },
    hearing: {
      page: billPage("2024", "SB 2500", "Appropriations"),
      label: HEARING("SB 2500"),
      date: "2024-01-31",
      quote: "Submitted as Committee Bill and Reported Favorably by Appropriations; YEAS 18 NAYS 0",
    },
    notes: [],
  },
  {
    fy: 2024,
    gov: govBill(2024, "FY24/reports/Governors-Bill.pdf", {
      total: 391,
      summaries: summaries(401, 405),
    }),
    release: press(
      2024,
      "2023/governor-ron-desantis-announces-framework-freedom-budget",
      "Governor Ron DeSantis Announces Framework for Freedom Budget",
      {
        date: "2023-02-01",
        quote: "Governor Ron DeSantis Announces Framework for Freedom Budget February 1 2023",
      },
    ),
    act: enrolled(2024, "2023", "SB 2500", "2023-239", {
      total: 501,
      summaries: summaries(511, 515),
    }),
    history: {
      ...billPage("2023", "SB 2500", "Appropriations"),
      passed: {
        date: "2023-05-05",
        quote: "Passed as amended by Conference Committee Report; YEAS 38 NAYS 0 -SJ 1136",
      },
      approved: { date: "2023-06-15", quote: "Governor vetoed specific Line Item(s)" },
      effective: "Effective Date: 7/1/2023 except as otherwise provided",
    },
    hearing: {
      page: billPage("2023", "SB 2500", "Appropriations"),
      label: HEARING("SB 2500"),
      date: "2023-03-28",
      quote: "Submitted as Committee Bill and Reported Favorably by Appropriations; YEAS 17 NAYS 0",
    },
    notes: [],
  },
  {
    fy: 2023,
    gov: govBill(2023, "FY23/reports/Governors-Bill.pdf", {
      total: 371,
      summaries: summaries(381, 385),
    }),
    release: press(
      2023,
      "2021/governor-ron-desantis-announces-freedom-first-budget",
      "Governor Ron DeSantis Announces The Freedom First Budget",
      {
        date: "2021-12-09",
        quote: "Governor Ron DeSantis Announces The Freedom First Budget December 9 2021",
      },
    ),
    act: enrolled(2023, "2022", "HB 5001", "2022-156", {
      total: 503,
      summaries: summaries(513, 517),
    }),
    history: {
      ...billPage("2022", "HB 5001", "General Appropriations Act"),
      passed: {
        date: "2022-03-14",
        quote: "Passed as amended by Conference Committee Report; YEAS 33 NAYS 0 -SJ 1175",
      },
      approved: { date: "2022-06-02", quote: "Governor vetoed specific Line Item(s)" },
      effective: "Effective Date: 7/1/2022",
    },
    hearing: {
      page: billPage("2022", "SB 2500", "Appropriations"),
      label: HEARING("SB 2500"),
      date: "2022-02-09",
      quote: "Submitted as Committee Bill and Reported Favorably by Appropriations; YEAS 19 NAYS 0",
    },
    notes: [],
  },
  {
    fy: 2022,
    gov: govBill(2022, "FY22/reports/Governors-Bill.pdf", {
      total: 348,
      summaries: summaries(358, 362),
    }),
    release: press(
      2022,
      "2021/governor-ron-desantis-announces-his-florida-leads-budget-proposal-fy-2021-2022",
      "Governor Ron DeSantis Announces His “Florida Leads” Budget Proposal for FY 2021-2022",
      {
        date: "2021-01-28",
        quote:
          "Governor Ron DeSantis Announces His “Florida Leads” Budget Proposal for FY 2021-2022 January 28 2021",
      },
    ),
    act: enrolled(2022, "2021", "SB 2500", "2021-36", { total: 453, summaries: null }),
    history: {
      ...billPage("2021", "SB 2500", "Appropriations"),
      passed: {
        date: "2021-04-30",
        quote: "Passed as amended by Conference Committee Report; YEAS 39 NAYS 0 -SJ 1057",
      },
      approved: { date: "2021-06-02", quote: "Governor vetoed specific Line Item(s)" },
      effective: "Effective Date: 7/1/2021 except as otherwise provided",
    },
    hearing: {
      page: billPage("2021", "SB 2500", "Appropriations"),
      label: HEARING("SB 2500"),
      date: "2021-03-31",
      quote: "Submitted as Committee Bill and Reported Favorably by Appropriations; YEAS 20 NAYS 0",
    },
    notes: [
      "The enrolled act for FY 2021-22 does not print the summary schedules (they are in the engrossed bill, not in the enrolled text), so the adopted snapshot records the act's own totals only: all funds, General Revenue, trust funds and positions.",
    ],
  },
  {
    fy: 2021,
    gov: govBill(2021, "FY21/reports/Governors-Bill.pdf", {
      total: 347,
      summaries: summaries(357, 361),
    }),
    release: press(
      2021,
      "2019/governor-ron-desantis-announces-his-bolder-brighter-better-future-budget-fy-2020",
      "Governor Ron DeSantis Announces His Bolder, Brighter, Better Future Budget for FY 2020-2021",
      {
        date: "2019-11-18",
        quote:
          "Governor Ron DeSantis Announces His Bolder, Brighter, Better Future Budget for FY 2020-2021 November 18 2019",
      },
    ),
    act: enrolled(2021, "2020", "HB 5001", "2020-111", {
      total: 443,
      summaries: summaries(453, 457),
    }),
    history: {
      ...billPage("2020", "HB 5001", "General Appropriations Act"),
      passed: {
        date: "2020-03-19",
        quote: "Passed as amended by Conference Committee Report; YEAS 32 NAYS 0 -SJ 1140",
      },
      approved: { date: "2020-06-29", quote: "Governor vetoed specific Line Item(s)" },
      effective: "Effective Date: 7/1/2020",
    },
    hearing: {
      page: billPage("2020", "SB 2500", "Appropriations"),
      label: HEARING("SB 2500"),
      date: "2020-02-05",
      quote: "Submitted as Committee Bill and Reported Favorably by Appropriations; YEAS 19 NAYS 0",
    },
    notes: [],
  },
  {
    fy: 2020,
    gov: govBill(2020, "FY20/reports/Governors-Bill.pdf", {
      total: 348,
      summaries: summaries(358, 362),
    }),
    release: press(
      2020,
      "2019/governor-ron-desantis-announces-his-bold-vision-brighter-future-budget-fy-2019-2020",
      "Governor Ron DeSantis Announces His Bold Vision for a Brighter Future Budget for FY 2019-2020",
      {
        date: "2019-02-01",
        quote:
          "Governor Ron DeSantis Announces His Bold Vision for a Brighter Future Budget for FY 2019-2020 February 1 2019",
      },
    ),
    act: enrolled(2020, "2019", "SB 2500", "2019-115", {
      total: 434,
      summaries: summaries(444, 448),
    }),
    history: {
      ...billPage("2019", "SB 2500", "Appropriations"),
      passed: {
        date: "2019-05-04",
        quote: "Passed as amended by Conference Committee Report; YEAS 38 NAYS 0 -SJ 1175",
      },
      approved: { date: "2019-06-21", quote: "Governor vetoed specific Line Item(s)" },
      effective: "Effective Date: 7/1/2019 except as otherwise provided",
    },
    hearing: {
      page: billPage("2019", "SB 2500", "Appropriations"),
      label: HEARING("SB 2500"),
      date: "2019-03-27",
      quote: "Submitted as Committee Bill and Reported Favorably by Appropriations; YEAS 21 NAYS 0",
    },
    notes: [],
  },
];

// ---- snapshots ----

function totals(t: ActTotals, who: string): BudgetTotal[] {
  const f = t.figures;
  return [
    {
      measure: "spending",
      scope: "all_funds",
      basisKey: KEY.all,
      basis: BASIS.all(who),
      value: f["TOTAL ALL FUNDS"],
    },
    {
      measure: "spending",
      scope: "general_fund",
      basisKey: KEY.general,
      basis: BASIS.general(who),
      value: f["FROM GENERAL REVENUE FUND"],
    },
    {
      measure: "spending",
      scope: "non_general_fund",
      basisKey: KEY.trust,
      basis: BASIS.trust(who),
      value: f["FROM TRUST FUNDS"],
    },
    {
      measure: "positions",
      scope: "all_funds",
      basisKey: KEY.fte,
      basis: BASIS.fte(who),
      value: f["TOTAL POSITIONS"],
    },
  ];
}

const MILLION = 1_000_000;
const millions = (v: number) => Math.round(v * MILLION);

function summaryTables(ctx: PlaceContext, book: Book): { tables: BudgetTable[]; column: string } {
  const pages = book.pages.summaries;
  if (!pages) return { tables: [], column: "" };
  const pageText: PageText = (p) => ctx.pageText(book.id, p);
  const d = readDepartments(pageText, pages.departments, book.id);
  const a = readAllSections(pageText, pages.allSections, book.id);

  const departmentTable = (
    id: string,
    c: DepartmentColumn,
    scope: BudgetTable["scope"],
    measure: BudgetTable["measure"],
    basisKey: string,
  ): BudgetTable => {
    const column = d.column(c);
    const amount = (v: number) => (measure === "positions" ? v : millions(v));
    const cite = { doc: book.id, table: DEPARTMENT_TITLE, column };
    return {
      id,
      measure,
      scope,
      dimension: "department",
      basisKey,
      precision: measure === "positions" ? 0.01 : 100_000,
      title: DEPARTMENT_TITLE,
      total: {
        amount: amount(d.total.values[c] ?? NaN),
        receipt: {
          doc: book.id,
          page: d.total.page,
          pageLabel: d.total.pageLabel,
          table: DEPARTMENT_TITLE,
          row: d.total.label,
          column,
        },
      },
      lines: d.lines
        .filter((l) => (l.values[c] ?? 0) !== 0)
        .map((l) => printedLine(l, amount(l.values[c] ?? 0), cite, DEPARTMENT_ALIASES)),
    };
  };

  const categoryTable = (
    id: string,
    c: "GEN REVENUE" | "ALL FUNDS",
    scope: BudgetTable["scope"],
    basisKey: string,
  ): BudgetTable => {
    const column = a.column(c);
    const cite = { doc: book.id, table: ALL_SECTIONS_TITLE, column };
    const total = a.total.values[c];
    if (total === undefined) throw new Error(`${book.id}: TOTAL ALL SECTIONS prints no ${c}`);
    return {
      id,
      measure: "spending",
      scope,
      dimension: "category",
      basisKey,
      precision: 1,
      title: ALL_SECTIONS_TITLE,
      total: {
        amount: total,
        receipt: {
          doc: book.id,
          page: a.total.page,
          pageLabel: a.total.pageLabel,
          table: ALL_SECTIONS_TITLE,
          row: a.total.label,
          column,
        },
      },
      lines: a.categories
        .filter((r) => (r.values[c] ?? 0) !== 0)
        .map((r) => printedLine(r, r.values[c] ?? 0, cite, CATEGORY_ALIASES)),
    };
  };

  const fundTable: BudgetTable = {
    id: "by-fund",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: KEY.all,
    precision: 100_000,
    title: `${DEPARTMENT_TITLE}, total row`,
    total: {
      amount: millions(d.total.values["ALL FUNDS"] ?? NaN),
      receipt: {
        doc: book.id,
        page: d.total.page,
        pageLabel: d.total.pageLabel,
        table: `${DEPARTMENT_TITLE}, total row`,
        row: d.total.label,
        column: d.column("ALL FUNDS"),
      },
    },
    lines: FUNDS.filter(([c]) => (d.total.values[c] ?? 0) !== 0).map(([c]) =>
      printedLine(
        { ...d.total, label: c },
        millions(d.total.values[c] ?? 0),
        { doc: book.id, table: `${DEPARTMENT_TITLE}, total row`, column: d.column(c) },
        FUND_ALIASES,
      ),
    ),
  };
  // The fund lines are columns of one printed row: each line's row is that row's label.
  for (const l of fundTable.lines) l.receipt.row = d.total.label;

  return {
    column: d.column("ALL FUNDS"),
    tables: [
      departmentTable("by-department", "ALL FUNDS", "all_funds", "spending", KEY.all),
      departmentTable(
        "general-revenue-by-department",
        "GENERAL REVENUE",
        "general_fund",
        "spending",
        KEY.general,
      ),
      departmentTable("positions-by-department", "POSITIONS", "all_funds", "positions", KEY.fte),
      categoryTable("by-category", "ALL FUNDS", "all_funds", KEY.all),
      categoryTable("general-revenue-by-category", "GEN REVENUE", "general_fund", KEY.general),
      fundTable,
    ],
  };
}

function snapshot(ctx: PlaceContext, y: Year, stage: "proposed" | "adopted"): BudgetSnapshot {
  const book = stage === "proposed" ? y.gov : y.act;
  const act = readActTotals((p) => ctx.pageText(book.id, p), book.pages.total, book.id);
  const { tables, column } = summaryTables(ctx, book);
  const notes =
    stage === "adopted"
      ? [VETO_NOTE]
      : [
          "The Governor's recommendations as the Executive Office of the Governor printed them in bill form, with the same summary schedules as the act.",
        ];
  return {
    id: `fy${y.fy}-${stage}`,
    fiscalYear: y.fy,
    stage,
    stageLabel:
      stage === "proposed"
        ? "Governor's Recommended General Appropriations Act"
        : `General Appropriations Act, enrolled (${y.act.bill})`,
    role: "budget_year",
    columnLabel: column || act.figures["TOTAL ALL FUNDS"].receipt.column || "",
    totals: totals(act, WHO[stage]),
    tables,
    notes,
  };
}

function events(ctx: PlaceContext, y: Year): BudgetEvent[] {
  const at = (page: Page, table: string, quote: string) => ({
    doc: page.id,
    page: null,
    pageLabel: "bill history",
    table,
    row: null,
    column: null,
    quote,
  });
  return [
    quotedEvent(ctx, {
      kind: "proposed_released",
      date: y.release.date,
      label: `Governor announces the recommended budget for FY ${fyLabel(y.fy)}`,
      status: "held",
      receipt: { ...at(y.release, "Press release", y.release.quote), pageLabel: "press release" },
    }),
    quotedEvent(ctx, {
      kind: "hearing",
      date: y.hearing.date,
      label: y.hearing.label,
      status: "held",
      receipt: at(y.hearing.page, "Bill History", y.hearing.quote),
    }),
    quotedEvent(ctx, {
      kind: "adopted",
      date: y.history.passed.date,
      label: `House and Senate adopt the conference report and pass ${y.act.bill}, the General Appropriations Act`,
      status: "held",
      receipt: at(y.history, "Bill History", y.history.passed.quote),
    }),
    quotedEvent(ctx, {
      kind: "adopted",
      date: y.history.approved.date,
      label: `Governor approves ${y.act.bill}, with line-item vetoes (chapter ${y.act.chapter}, Laws of Florida)`,
      status: "held",
      receipt: at(y.history, "Bill History", y.history.approved.quote),
    }),
    quotedEvent(ctx, {
      kind: "fiscal_year_start",
      date: `${y.fy - 1}-07-01`,
      label: "The fiscal year begins (the act takes effect)",
      status: "held",
      receipt: {
        ...at(y.history, "Effective Date", y.history.effective),
        pageLabel: "bill summary",
      },
    }),
  ];
}

function cycle(ctx: PlaceContext, y: Year): CycleDraft {
  return {
    cycle: `fy${y.fy}`,
    cycleLabel: `Fiscal year ${fyLabel(y.fy)} (July 1, ${y.fy - 1} to June 30, ${y.fy})`,
    cadence: "annual",
    events: events(ctx, y),
    snapshots: [snapshot(ctx, y, "proposed"), snapshot(ctx, y, "adopted")],
    notes: [
      ...y.notes,
      "Revenue is not recorded: Florida's budget appropriates spending; its revenue figures are the Revenue Estimating Conference's forecasts, not a budget.",
      "Department, fund and positions tables are the act's SUMMARY BY SECTION BY DEPARTMENT (operating and fixed capital outlay), printed in millions of dollars to one decimal; the Department of Education's lines are the five parts of the summary's education recap, which together equal its Section 1 (Lottery) and Section 2 appropriations.",
    ],
  };
}

// ---- documents ----

function documents(): DocumentSpec[] {
  const out: DocumentSpec[] = [];
  const seen = new Set<string>();
  const add = (d: DocumentSpec) => {
    if (seen.has(d.id)) return;
    seen.add(d.id);
    out.push(d);
  };
  for (const y of YEARS) {
    add({
      id: y.gov.id,
      title: y.gov.title,
      publisher: EOG,
      url: y.gov.url,
      format: "pdf",
      file: y.gov.file,
      coversYear: y.fy,
      terms: TERMS,
    });
    add({
      id: y.act.id,
      title: y.act.title,
      publisher: "Florida Legislature (via The Florida Senate)",
      url: y.act.url,
      format: "pdf",
      file: y.act.file,
      coversYear: y.fy,
      terms: TERMS,
    });
    add({
      id: y.release.id,
      title: y.release.title,
      publisher: EOG,
      url: y.release.url,
      format: "html",
      file: y.release.file,
      coversYear: y.fy,
      terms: TERMS,
    });
    for (const p of [y.history, y.hearing.page])
      add({
        id: p.id,
        title: p.title,
        publisher: SENATE,
        url: p.url,
        format: "html",
        file: p.file,
        coversYear: y.fy,
        terms: TERMS,
      });
  }
  return out;
}

const CENSUS_DIFFERENCES = [
  "Plan against spending: the act appropriates before the fiscal year begins; Census counts what was spent.",
  "The enrolled act is the budget as the Legislature passed it; the Governor's line-item vetoes, not subtracted here, lower the enacted budget.",
  "Appropriations added during the year by budget amendment (chiefly federal grants received after the session) are in Census's spending and not in the act.",
  "Unspent appropriations carried forward from earlier years are spent, and counted by Census, in a later year; money the act appropriates but agencies do not spend is counted by Census nowhere.",
  "Census counts state universities' spending of their own revenues (contracts and grants, auxiliary enterprises), which the act does not appropriate.",
  "Money moved from one trust fund to another and appropriated again is counted twice in the act and once by Census.",
  "Census general expenditure leaves out insurance trust spending (pension and unemployment benefits); those benefits are not paid by appropriation in the act either.",
];

export const FLORIDA: PlaceBudgetSpec = {
  placeId: "12",
  placeName: "Florida",
  fiscalYearStartMonth: 7,
  documents: documents(),
  cycles: (ctx) => YEARS.map((y) => cycle(ctx, y)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: CENSUS_DIFFERENCES,
      },
      {
        fiscalYear: 2023,
        cycle: "fy2023",
        snapshot: "fy2023-adopted",
        differences: CENSUS_DIFFERENCES,
      },
    ],
    unavailable: null,
  },
};
