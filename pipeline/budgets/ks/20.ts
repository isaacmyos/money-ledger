// State of Kansas. Fiscal year July 1 to June 30, named for the year it ends. Kansas budgets one
// year at a time: in January the Governor submits the Governor's Budget Report (Division of the
// Budget, budget.kansas.gov), recommending a revised budget for the current year and the budget
// for the next; the Legislature passes the session's appropriation bills (the "Mega Budget Bill",
// in some years an Omnibus bill and an education bill too); the Governor may veto line items, and
// the Legislature may override them in its veto session. After the session the Division of the
// Budget publishes the Comparison Report ("The FY <year> Governor's Budget Report with Legislative
// Authorizations"), whose schedules print, for the budget year, the Governor's recommendation, the
// Governor's budget amendments, the Legislature's changes, the Governor's vetoes and the Approved
// Budget.
//
// Proposed, FY 2022 to 2027: the Governor's Budget Report, Volume 1, column "FY <year> Gov. Rec.":
// Schedule 1.1 (all funding sources, by category and by fund class), Schedule 1.2 (State General
// Fund by category), Schedules 2.1 and 2.2 (all funds and State General Fund by agency), Schedule
// 9.1 (authorized positions by agency) and the "Consensus Revenue Estimate As Adjusted for
// Governor's Recommendations" (State General Fund receipts by source, thousands of dollars).
// Adopted, FY 2022 to 2027: the Comparison Report, column "FY <year> Approved Budget" of the same
// schedules (positions: Schedule 7, "Approved"), and its "Consensus Revenue Estimate As Adjusted
// for Legislation" ("FY <year> Approved"). Revenue is the Consensus Revenue Estimating Group's
// estimate as adjusted, recorded as "Budgeted revenue estimate (<table>)" under the lead's ruling.
// Each snapshot's stage comes from the edition (the Governor's Budget Report is the proposal, the
// Comparison Report's approved budget the enacted one), never from a column heading; the
// current-year columns of both books (revised budgets and supplementals) are not read.
//
// Vetoes (the lead's clarification, from Nebraska): the Comparison Report's Approved Budget is the
// Governor's recommendation plus amendments and the Legislature's changes, less the Governor's
// vetoes, after the veto session: sustained vetoes are out and overridden items are in. In FY 2027
// the Governor vetoed the Legislature's own operating budget ($24,688,536) and the veto was
// overridden; Schedule 2.1 prints the veto in the vetoes column and adds it back with the
// Legislature's changes, so the Legislature's approved budget stays at about $38 million (checked
// below, `checkOverride`). Nothing is subtracted here, and each adopted snapshot says so.
//
// Not used: the Kansas Legislative Research Department's Appropriations Report (klrd.gov). Its
// 2026-2027 edition prints its text in fonts without a character map (pdftotext returns symbols),
// and 2025-2026 is published only as a Power BI dashboard, so it cannot cover every year; the
// Division of the Budget's reports read cleanly for every year. KanView's checkbook is closed to
// robots and is not a budget source. Dates come from the Legislature's bill histories
// (kslegislature.gov), whose robots.txt answers 404 (no rules).
import type { BudgetEvent, BudgetSnapshot, BudgetTable } from "../../../schema/budgets.ts";
import { quotedEvent, totalOf } from "../lib/build.ts";
import { collapse } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { scheduleFigure, scheduleTable, type SchedulePage, type ScheduleSpec } from "./readers.ts";
import { itemAt } from "../../../shared/must.ts";

const DOB = "Kansas Division of the Budget";
const LEG = "Kansas Legislature";
const TERMS = "Public record published by the State of Kansas; reused with attribution";

const ALL_BASIS =
  "Reportable expenditures from all funding sources (the State General Fund and every special revenue fund, federal funds included), operating and capital improvements, as the Division of the Budget totals them. Off-budget expenditures (charges one agency bills another, such as the Department of Administration's and the Office of Information Technology Services' services) are not reportable and are left out to avoid counting them twice";
const SGF_BASIS =
  "Reportable expenditures from the State General Fund, operating and capital improvements";
const REVENUE_BASIS =
  "Budgeted revenue estimate: State General Fund receipts by source, the Consensus Revenue Estimating Group's estimate (Division of the Budget, Department of Revenue, Kansas Legislative Research Department and university economists) as adjusted for the budget's own changes, net of transfers out of the State General Fund. An estimate, not collections";
const POSITIONS_BASIS =
  "Authorized positions: permanent full-time and regular part-time positions, equated to full-time (FTE positions and non-FTE unclassified permanent positions); temporary positions without benefits are not counted. A count of the positions the budget provides for, not a statutory cap";

const AGENCY_ALIASES: Readonly<Record<string, string>> = {
  "Kansas Public Employees Retirement Sys.": "Kansas Public Employees Retirement System",
  "Abstracters' Board of Examiners": "Abstracters Board of Examiners",
  "Public Disclosure Commission": "Kansas Public Disclosure Commission",
  "SC Regional Mental Health Hospital": "South Central Regional Mental Health Hospital",
};
const REVENUE_ALIASES: Readonly<Record<string, string>> = {
  Individual: "Individual Income Tax",
  Corporation: "Corporation Income Tax",
  "Financial Institutions": "Financial Institutions Privilege Tax",
  "Insurance Premium": "Insurance Premiums",
  Gas: "Gas Severance",
  Oil: "Oil Severance",
};

// ---------------------------------------------------------------------------------------------
// Years

interface Pages {
  s11: number;
  s12: number;
  s21: number[];
  s22: number[];
  positions: number[];
  revenue: number;
}

interface BillStep {
  kind: BudgetEvent["kind"];
  date: string;
  label: string;
  quote: string;
}

interface Year {
  fy: number;
  gbr: { file: string; url: string; pages: Pages; letter: string; letterIso: string };
  cmp: { file: string; url: string; pages: Pages };
  /** The session's main appropriation bill and its history page (kslegislature.gov). */
  bill: { name: string; url: string; file: string; steps: BillStep[]; enacted: string };
}

const UPLOADS = "https://budget.kansas.gov/wp-content/uploads/";

const YEARS: Year[] = [
  {
    fy: 2027,
    gbr: {
      file: "FY2027_GBR_Vol1-01.14.2026.pdf",
      url: `${UPLOADS}FY2027_GBR_Vol1-01.14.2026.pdf`,
      pages: {
        s11: 234,
        s12: 235,
        s21: [236, 237, 238],
        s22: [239, 240],
        positions: [289, 290, 291],
        revenue: 34,
      },
      letter: "January 14, 2026",
      letterIso: "2026-01-14",
    },
    cmp: {
      file: "FY2027_Comparison_Report-07.30.2026.pdf",
      url: `${UPLOADS}FY2027_Comparison_Report-07.30.2026.pdf`,
      pages: {
        s11: 107,
        s12: 109,
        s21: [111, 113, 115],
        s22: [117, 119],
        positions: [182, 183, 184],
        revenue: 27,
      },
    },
    bill: {
      name: "2026 House Bill 2513",
      url: "https://www.kslegislature.gov/b2025_26/bills/HB2513/history/?page=2&per_page=20",
      file: "hb2513-2026-history-p2.html",
      enacted:
        "The Governor approved HB 2513 on April 9, 2026, except line-item vetoes; on April 10, 2026 the House and Senate overrode some of them, and the rest were sustained (bill history).",
      steps: [
        {
          kind: "floor_vote",
          date: "2026-03-26",
          label: "Senate adopts the conference committee report on HB 2513 (23-16)",
          quote:
            "Thu, Mar 26, 2026 Senate Conference Committee Report was adopted; Yea 23, Nay 16, Absent 1",
        },
        {
          kind: "adopted",
          date: "2026-03-26",
          label: "House adopts the conference committee report on HB 2513, final passage (67-53)",
          quote:
            "Thu, Mar 26, 2026 House Conference Committee Report was adopted; Yea 67, Nay 53, Absent 5",
        },
      ],
    },
  },
  {
    fy: 2026,
    gbr: {
      file: "FY2026_GBR_Vol_1-UPDATED-01.23.2025.pdf",
      url: `${UPLOADS}FY2026_GBR_Vol_1-UPDATED-01.23.2025.pdf`,
      pages: {
        s11: 242,
        s12: 243,
        s21: [244, 245, 246],
        s22: [247, 248],
        positions: [297, 298, 299],
        revenue: 33,
      },
      letter: "January 16, 2025",
      letterIso: "2025-01-16",
    },
    cmp: {
      file: "FY2026_Comparison_Report-07.16.2025.pdf",
      url: `${UPLOADS}FY2026_Comparison_Report-07.16.2025.pdf`,
      pages: {
        s11: 115,
        s12: 117,
        s21: [119, 121, 123],
        s22: [125, 127],
        positions: [194, 195, 196],
        revenue: 26,
      },
    },
    bill: {
      name: "2025 Senate Bill 125",
      url: "https://www.kslegislature.gov/b2025_26/bills/SB125/history/?page=1&per_page=20",
      file: "sb125-2025-history-p1.html",
      enacted:
        "The Governor approved SB 125 on April 10, 2025, except line-item vetoes; the Senate voted to override all of them that day, and the House overrode part of them on April 11, 2025 (bill history).",
      steps: [
        {
          kind: "floor_vote",
          date: "2025-03-27",
          label: "House adopts the conference committee report on SB 125 (89-36)",
          quote: "Thu, Mar 27, 2025 House Conference Committee Report was adopted; Yea 89, Nay 36",
        },
        {
          kind: "adopted",
          date: "2025-03-27",
          label: "Senate adopts the conference committee report on SB 125, final passage (24-16)",
          quote: "Thu, Mar 27, 2025 Senate Conference Committee Report was adopted; Yea 24, Nay 16",
        },
      ],
    },
  },
  {
    fy: 2025,
    gbr: {
      file: "FY2025_GBR-Vol1-01.16.2024.pdf",
      url: `${UPLOADS}FY2025_GBR-Vol1-01.16.2024.pdf`,
      pages: {
        s11: 256,
        s12: 257,
        s21: [258, 259, 260],
        s22: [261, 262],
        positions: [309, 310, 311, 312, 313, 314],
        revenue: 35,
      },
      letter: "January 11, 2024",
      letterIso: "2024-01-11",
    },
    cmp: {
      file: "FY2025_Comparison_Report-07.03.2024.pdf",
      url: `${UPLOADS}FY2025_Comparison_Report-07.03.2024.pdf`,
      pages: {
        s11: 119,
        s12: 121,
        s21: [123, 125, 127],
        s22: [129, 131],
        positions: [196, 197, 198, 199, 200, 201],
        revenue: 29,
      },
    },
    bill: {
      name: "2024 Senate Bill 28",
      url: "https://www.kslegislature.gov/b2023_24/bills/SB28/history/?page=1&per_page=20",
      file: "sb28-2024-history-p1.html",
      enacted:
        "The Governor approved SB 28 on April 25, 2024, except line-item vetoes; on April 29, 2024 the House and Senate overrode some of them, and the rest were sustained (bill history).",
      steps: [
        {
          kind: "floor_vote",
          date: "2024-04-05",
          label: "House adopts the conference committee report on SB 28 (78-44)",
          quote:
            "Fri, Apr 5, 2024 House Conference Committee Report was adopted; Yea 78, Nay 44, Absent 3",
        },
        {
          kind: "adopted",
          date: "2024-04-05",
          label: "Senate adopts the conference committee report on SB 28, final passage (26-12)",
          quote:
            "Fri, Apr 5, 2024 Senate Conference Committee Report was adopted; Yea 26, Nay 12, Absent 1",
        },
      ],
    },
  },
  {
    fy: 2024,
    gbr: {
      file: "FY2024_GBR-Vol1-UPDATED-02.27.2023.pdf",
      url: `${UPLOADS}FY2024_GBR-Vol1-UPDATED-02.27.2023.pdf`,
      pages: {
        s11: 254,
        s12: 255,
        s21: [256, 257, 258],
        s22: [259, 260],
        positions: [304, 305, 306, 307, 308, 309],
        revenue: 38,
      },
      letter: "January 12, 2023",
      letterIso: "2023-01-12",
    },
    cmp: {
      file: "FY2024_Comparison_Report-06.29.2023-1.pdf",
      url: `${UPLOADS}FY2024_Comparison_Report-06.29.2023-1.pdf`,
      pages: {
        s11: 115,
        s12: 117,
        s21: [119, 121, 123],
        s22: [125, 127],
        positions: [188, 189, 190, 191, 192, 193],
        revenue: 28,
      },
    },
    bill: {
      name: "2023 House Bill 2184",
      url: "https://www.kslegislature.gov/b2023_24/bills/HB2184/history/?page=1&per_page=20",
      file: "hb2184-2023-history-p1.html",
      enacted:
        "The Governor approved HB 2184 on April 20, 2023, except line-item vetoes; on April 26 and 27, 2023 the House and Senate overrode some of them, and the rest were sustained (bill history).",
      steps: [
        {
          kind: "floor_vote",
          date: "2023-04-06",
          label: "Senate adopts the conference committee report on HB 2184 (24-12)",
          quote: "Thu, Apr 6, 2023 Senate Conference Committee Report was adopted; Yea 24, Nay 12",
        },
        {
          kind: "adopted",
          date: "2023-04-06",
          label: "House adopts the conference committee report on HB 2184, final passage (79-44)",
          quote:
            "Thu, Apr 6, 2023 House Conference Committee Report was adopted; Yea 79, Nay 44, Absent 2",
        },
      ],
    },
  },
  {
    fy: 2023,
    gbr: {
      file: "FY2023_GBR_Vol-1-UPDATE_V5_02-07-2022.pdf",
      url: `${UPLOADS}FY2023_GBR_Vol-1-UPDATE_V5_02-07-2022.pdf`,
      pages: {
        s11: 262,
        s12: 263,
        s21: [264, 265, 266],
        s22: [267, 268],
        positions: [314, 315, 316, 317, 318, 319],
        revenue: 36,
      },
      letter: "January 12, 2022",
      letterIso: "2022-01-12",
    },
    cmp: {
      file: "FY-2023_Comparison_Report-Updated-06.06.2023.pdf",
      url: `${UPLOADS}FY-2023_Comparison_Report-Updated-06.06.2023.pdf`,
      pages: {
        s11: 107,
        s12: 109,
        s21: [111, 113, 115],
        s22: [117, 119],
        positions: [176, 177, 178, 179, 180, 181],
        revenue: 26,
      },
    },
    bill: {
      name: "2022 Senate Bill 267",
      url: "https://www.kslegislature.gov/li_2022/b2021_22/measures/sb267/",
      file: "sb267-2022-measure.html",
      enacted:
        "The Governor approved SB 267 on April 19, 2022, except line-item vetoes; the Senate made no motion to reconsider them, so they were sustained (bill history).",
      steps: [
        {
          kind: "floor_vote",
          date: "2022-04-01",
          label: "House adopts the conference committee report on SB 267 (104-12)",
          quote: "Fri, Apr 1, 2022 House Conference Committee Report was adopted; Yea: 104 Nay: 12",
        },
        {
          kind: "adopted",
          date: "2022-04-01",
          label: "Senate adopts the conference committee report on SB 267, final passage (33-5)",
          quote: "Fri, Apr 1, 2022 Senate Conference Committee Report was adopted; Yea: 33 Nay: 5",
        },
      ],
    },
  },
  {
    fy: 2022,
    gbr: {
      file: "FY2022_GBR_Vol1-UPDATED-2-1-2021.pdf",
      url: `${UPLOADS}FY2022_GBR_Vol1-UPDATED-2-1-2021.pdf`,
      pages: {
        s11: 256,
        s12: 257,
        s21: [258, 259, 260],
        s22: [261, 262],
        positions: [311, 312, 313, 314, 315, 316],
        revenue: 37,
      },
      letter: "January 12, 2021",
      letterIso: "2021-01-12",
    },
    cmp: {
      file: "FY2022_Comparison_Report-07.12.2021.pdf",
      url: `${UPLOADS}FY2022_Comparison_Report-07.12.2021.pdf`,
      pages: {
        s11: 103,
        s12: 105,
        s21: [107, 109, 111],
        s22: [113, 115],
        positions: [170, 171, 172, 173, 174, 175],
        revenue: 25,
      },
    },
    bill: {
      name: "2021 House Bill 2007",
      url: "https://www.kslegislature.gov/li_2022/b2021_22/measures/hb2007/",
      file: "hb2007-2021-measure.html",
      enacted:
        "The Governor approved HB 2007 on May 3, 2021 (as the bill history records the action), except line-item vetoes; the House voted to override four of them, but the Senate made no motion to reconsider, so every veto was sustained (bill history).",
      steps: [
        {
          kind: "floor_vote",
          date: "2021-04-09",
          label: "Senate adopts the conference committee report on HB 2007 (21-14)",
          quote: "Fri, Apr 9, 2021 Senate Conference Committee Report was adopted; Yea: 21 Nay: 14",
        },
        {
          kind: "adopted",
          date: "2021-04-09",
          label: "House adopts the conference committee report on HB 2007, final passage (71-52)",
          quote: "Fri, Apr 9, 2021 House Conference Committee Report was adopted; Yea: 71 Nay: 52",
        },
      ],
    },
  },
];

// ---------------------------------------------------------------------------------------------
// Documents

const gbrId = (fy: number) => `gbr-fy${fy}`;
const cmpId = (fy: number) => `comparison-fy${fy}`;
const billId = (fy: number) => `bill-history-fy${fy}`;
const gbrTitle = (fy: number) => `The FY ${fy} Governor's Budget Report, Volume 1`;
const cmpTitle = (fy: number) =>
  `Comparison Report: The FY ${fy} Governor's Budget Report with Legislative Authorizations`;

const DOCUMENTS: DocumentSpec[] = YEARS.flatMap((y) => [
  {
    id: gbrId(y.fy),
    title: gbrTitle(y.fy),
    publisher: DOB,
    url: y.gbr.url,
    format: "pdf" as const,
    file: y.gbr.file,
    coversYear: y.fy,
    terms: TERMS,
  },
  {
    id: cmpId(y.fy),
    title: cmpTitle(y.fy),
    publisher: DOB,
    url: y.cmp.url,
    format: "pdf" as const,
    file: y.cmp.file,
    coversYear: y.fy,
    terms: TERMS,
  },
  {
    id: billId(y.fy),
    title: `${y.bill.name}: bill history`,
    publisher: LEG,
    url: y.bill.url,
    format: "html" as const,
    file: y.bill.file,
    coversYear: y.fy,
    terms: TERMS,
  },
]);

// ---------------------------------------------------------------------------------------------
// Schedules

type Edition = "proposed" | "adopted";

const AGENCY_HEADINGS =
  /^(General Government|Human Services|Education|Public Safety|Agriculture & Natural Resources|Transportation)$/;
const SUMMARY_HEADINGS = /^(Summary of State Expenditures)$/;
/** Revenue groups ("Income Taxes:", "Property Tax/Fee:"), printed with a colon and no figures. */
const REVENUE_HEADINGS = /^[A-Z][A-Za-z &/-]+:$/;

/** The column header's last line, the figures per row and the budget year's column, by edition. */
function layout(edition: Edition, kind: "money" | "positions" | "revenue", fy: number) {
  if (kind === "revenue")
    return {
      start: /^\s*Amount\s+% Change\s+Amount\s+% Change\s+Amount\s+% Change\s*$/,
      yearHeader:
        edition === "proposed"
          ? new RegExp(`FY ${fy} Gov\\. Rec\\.\\s*$`)
          : new RegExp(`FY ${fy} Approved\\s*$`),
      columns: 6,
      column: 4,
    };
  if (edition === "proposed")
    return {
      start: /^\s*Actual\s+Base Budget\s+Gov\. Rec\.\s+Base Budget\s+Gov\. Rec\.\s*$/,
      yearHeader: new RegExp(`FY ${fy - 1}\\s+FY ${fy}\\s+FY ${fy}\\s*$`),
      columns: 5,
      column: 4,
    };
  if (kind === "positions")
    return {
      start: /^\s*Gov\. Rec\.\s+Leg\. Adj\.\s+Approved\s+Gov\. Rec\.\s+Leg\. Adj\.\s+Approved\s*$/,
      yearHeader: new RegExp(`FY ${fy}\\s+FY ${fy}\\s+FY ${fy}\\s*$`),
      columns: 6,
      column: 5,
    };
  return {
    start: /^\s*Recommendation\s+Amendments\s+Changes\s+Vetoes\s+Budget\s*$/,
    yearHeader: new RegExp(`^\\s*FY ${fy}\\s+FY ${fy}\\s*$`),
    columns: 5,
    column: 4,
  };
}

function columnHeader(edition: Edition, kind: "money" | "positions" | "revenue", fy: number) {
  if (edition === "proposed") return `FY ${fy} Gov. Rec.`;
  return kind === "money" ? `FY ${fy} Approved Budget` : `FY ${fy} Approved`;
}

const printed = (page: number): SchedulePage => ({ page, pageLabel: `printed page ${page}` });

function snapshot(ctx: PlaceContext, y: Year, edition: Edition): BudgetSnapshot {
  const fy = y.fy;
  const doc = edition === "proposed" ? gbrId(fy) : cmpId(fy);
  const pages = edition === "proposed" ? y.gbr.pages : y.cmp.pages;
  const text = (page: number) => ctx.pageText(doc, page);
  const money = layout(edition, "money", fy);
  const moneyColumn = columnHeader(edition, "money", fy);
  const spec = (
    title: string,
    extra: Partial<ScheduleSpec> & Pick<ScheduleSpec, "end" | "headings">,
    kind: "money" | "positions" | "revenue" = "money",
  ): ScheduleSpec => {
    const l = layout(edition, kind, fy);
    return {
      title,
      yearHeader: l.yearHeader,
      start: l.start,
      columns: l.columns,
      column: l.column,
      subtotal: /^(Total--|Subtotal--)/,
      ...extra,
    };
  };

  const S11 = "Schedule 1.1--Expenditures Statewide from All Funding Sources";
  const S12 = "Schedule 1.2--State Expenditures from the State General Fund";
  const S21 = "Schedule 2.1--Expenditures from All Funding Sources by Agency";
  const S22 = "Schedule 2.2--Expenditures from the State General Fund by Agency";
  const POS =
    edition === "proposed"
      ? "Schedule 9.1--Authorized Positions by Agency"
      : "Schedule 7--Authorized Positions by Agency";
  const REV_TITLE =
    edition === "proposed"
      ? "As Adjusted for Governor's Recommendations"
      : "As Adjusted for Legislation";

  const byAgency = scheduleTable(
    text,
    pages.s21.map(printed),
    spec(S21, { end: /^Total Expenditures$/, headings: AGENCY_HEADINGS }),
    {
      id: "all-funds-by-agency",
      measure: "spending",
      scope: "all_funds",
      dimension: "department",
      basisKey: "reportable-all-funds",
      precision: 1,
      doc,
      title: S21,
      aliases: AGENCY_ALIASES,
    },
    moneyColumn,
  );
  const sgfByAgency = scheduleTable(
    text,
    pages.s22.map(printed),
    spec(S22, { end: /^Total Expenditures$/, headings: AGENCY_HEADINGS }),
    {
      id: "sgf-by-agency",
      measure: "spending",
      scope: "general_fund",
      dimension: "department",
      basisKey: "sgf-reportable",
      precision: 1,
      doc,
      title: S22,
      aliases: AGENCY_ALIASES,
    },
    moneyColumn,
  );
  const byCategory = scheduleTable(
    text,
    [printed(pages.s11)],
    spec(S11, { end: /^Total Expenditures$/, headings: SUMMARY_HEADINGS }),
    {
      id: "all-funds-by-category",
      measure: "spending",
      scope: "all_funds",
      dimension: "category",
      basisKey: "reportable-all-funds",
      precision: 1,
      doc,
      title: `${S11}: Summary of State Expenditures`,
    },
    moneyColumn,
  );
  const byFund = scheduleTable(
    text,
    [printed(pages.s11)],
    spec(S11, {
      end: /^Total Expenditures$/,
      headings: /^$/,
      from: /^\s*Expenditures by Fund Class\s*$/,
    }),
    {
      id: "all-funds-by-fund",
      measure: "spending",
      scope: "all_funds",
      dimension: "fund",
      basisKey: "reportable-all-funds",
      precision: 1,
      doc,
      title: `${S11}: Expenditures by Fund Class`,
    },
    moneyColumn,
  );
  const sgfByCategory = scheduleTable(
    text,
    [printed(pages.s12)],
    spec(S12, { end: /^Total Expenditures$/, headings: SUMMARY_HEADINGS }),
    {
      id: "sgf-by-category",
      measure: "spending",
      scope: "general_fund",
      dimension: "category",
      basisKey: "sgf-reportable",
      precision: 1,
      doc,
      title: S12,
    },
    moneyColumn,
  );
  const revenueTitle = `Budgeted revenue estimate (Consensus Revenue Estimate ${REV_TITLE})`;
  const revenue = scheduleTable(
    text,
    [printed(pages.revenue)],
    spec(
      REV_TITLE,
      {
        end: /^Total Receipts$/,
        headings: REVENUE_HEADINGS,
        // Group subtotals, and FY 2022 to 2023's "Severance", printed above its parts Gas and Oil.
        subtotal: /^(Total( Taxes| Other Revenues?)?|Severance)$/,
      },
      "revenue",
    ),
    {
      id: "sgf-revenue-by-source",
      measure: "revenue",
      scope: "general_fund",
      dimension: "source",
      basisKey: "sgf-receipts",
      precision: 1000,
      doc,
      title: revenueTitle,
      aliases: REVENUE_ALIASES,
    },
    columnHeader(edition, "revenue", fy),
    1000,
  );
  const positions = scheduleTable(
    text,
    pages.positions.map(printed),
    spec(POS, { end: /^Total--Positions$/, headings: AGENCY_HEADINGS }, "positions"),
    {
      id: "positions-by-agency",
      measure: "positions",
      scope: "all_funds",
      dimension: "department",
      basisKey: "authorized-positions",
      precision: 0.01,
      doc,
      title: POS,
      aliases: AGENCY_ALIASES,
    },
    columnHeader(edition, "positions", fy),
  );

  // The fund table's State General Fund line is the State General Fund total (Schedule 2.2).
  const sgfLine = byFund.lines.find((l) => l.key === "state-general-fund");
  if (!sgfLine || sgfLine.amount !== sgfByAgency.total.amount)
    throw new Error(
      `${doc}: Schedule 1.1's State General Fund (${sgfLine?.amount}) is not Schedule 2.2's total (${sgfByAgency.total.amount})`,
    );
  // Schedule 1.1 prints the same total expenditures as Schedule 2.1.
  for (const t of [byCategory, byFund])
    if (t.total.amount !== byAgency.total.amount)
      throw new Error(`${doc}: ${t.title} total differs from Schedule 2.1's`);

  const tables: BudgetTable[] = [
    byAgency,
    byFund,
    byCategory,
    sgfByAgency,
    sgfByCategory,
    revenue,
    positions,
  ];
  const notes =
    edition === "proposed" ? proposedNotes(y) : adoptedNotes(ctx, y, pages, money.start);
  return {
    id: `fy${fy}-${edition}`,
    fiscalYear: fy,
    stage: edition,
    stageLabel:
      edition === "proposed" ? "Governor's Budget Report (recommended)" : "Approved budget",
    role: "budget_year",
    columnLabel:
      edition === "proposed" ? `${gbrTitle(fy)}: FY ${fy} Gov. Rec.` : `FY ${fy} Approved Budget`,
    totals: [
      totalOf(byAgency, ALL_BASIS),
      totalOf(sgfByAgency, SGF_BASIS),
      totalOf(revenue, REVENUE_BASIS),
      totalOf(positions, POSITIONS_BASIS),
    ],
    tables,
    notes,
  };
}

function proposedNotes(y: Year): string[] {
  const updated = /UPDATE/i.test(y.gbr.file)
    ? ` The Division of the Budget's site posts this volume as an updated edition (${y.gbr.file}); it is the edition read.`
    : "";
  return [
    `The Governor's recommendation for FY ${y.fy}, read from the column "FY ${y.fy} Gov. Rec." of the Governor's Budget Report, Volume 1. The stage comes from the edition (the Governor's Budget Report), not from the column heading.${updated}`,
    `Revenue is the Consensus Revenue Estimating Group's November estimate of State General Fund receipts as the Governor adjusted it for the recommendations ("Consensus Revenue Estimate As Adjusted for Governor's Recommendations"), printed in thousands of dollars: a budgeted revenue estimate, not collections.`,
    "Governor's budget amendments sent to the Legislature after the report are not in these figures; the Comparison Report prints them as their own column.",
  ];
}

function adoptedNotes(ctx: PlaceContext, y: Year, pages: Pages, start: RegExp): string[] {
  const last = itemAt(pages.s21, -1);
  const text = ctx.pageText(cmpId(y.fy), last);
  const row = /^Total Expenditures$/;
  const vetoes = scheduleFigure(text, { start, row, columns: 5, column: 3 }) ?? 0;
  const changes = scheduleFigure(text, { start, row, columns: 5, column: 2 }) ?? 0;
  const fmt = (n: number) => `$${Math.abs(n).toLocaleString("en-US")}`;
  return [
    `The approved budget for FY ${y.fy}, read from the column "FY ${y.fy} Approved Budget" of the Division of the Budget's Comparison Report, published after the session and its veto session. That column is the Governor's recommendation plus the Governor's budget amendments and the Legislature's changes (${changes < 0 ? "less " : ""}${fmt(changes)} all funds), less the Governor's line-item vetoes (${fmt(vetoes)} all funds in the vetoes column of Schedule 2.1, printed page ${last}). Sustained vetoes are out of the approved figures and overridden items are in, so nothing is subtracted here (the lead's clarification on vetoes).`,
    `${y.bill.enacted} The approved budget counts every appropriation bill of the session the Comparison Report names, not only ${y.bill.name}.`,
    `Revenue is the Consensus Revenue Estimating Group's estimate of State General Fund receipts as adjusted for the session's legislation ("Consensus Revenue Estimate As Adjusted for Legislation"), printed in thousands of dollars: a budgeted revenue estimate, not collections.`,
  ];
}

/**
 * FY 2027: the Governor vetoed the Legislature's operating budget ($24,688,536) and the veto was
 * overridden (Comparison Report, printed page 57). The approved budget must keep it: the
 * Legislature's approved State General Fund budget is more than the vetoed amount, which it could
 * not be had the veto been taken out of a budget of about $38 million.
 */
function checkOverride(ctx: PlaceContext, s: BudgetSnapshot): void {
  if (s.fiscalYear !== 2027 || s.stage !== "adopted") return;
  const page = collapse(ctx.pageText(cmpId(2027), 57));
  for (const q of [
    "The Governor vetoed the Legislature’s operating budget in FY 2027 totaling $24,688,536",
    "The Governor’s veto was overridden.",
  ])
    if (!page.includes(q)) throw new Error(`FY 2027 override check: "${q}" not on page 57`);
  const line = s.tables
    .find((t) => t.id === "sgf-by-agency")
    ?.lines.find((l) => l.key === "legislature");
  if (!line || line.amount <= 24_688_536 * 1.5)
    throw new Error(
      `FY 2027: the Legislature's approved State General Fund budget (${line?.amount}) does not keep the overridden $24,688,536`,
    );
}

// ---------------------------------------------------------------------------------------------
// Cycles

function cycle(ctx: PlaceContext, y: Year): CycleDraft {
  const fy = y.fy;
  const proposed = snapshot(ctx, y, "proposed");
  const adopted = snapshot(ctx, y, "adopted");
  checkOverride(ctx, adopted);
  const events: BudgetEvent[] = [
    quotedEvent(ctx, {
      kind: "proposed_released",
      date: y.gbr.letterIso,
      label: `Governor Kelly's budget recommendations for FY ${fy} (the Governor's Budget Report, letter of ${y.gbr.letter})`,
      status: "held",
      receipt: {
        doc: gbrId(fy),
        page: 3,
        pageLabel: "the Governor's letter, PDF page 3",
        table: "Letter from the Governor",
        row: null,
        column: null,
        quote: `Laura Kelly, Governor ${y.gbr.letter} Dear Fellow Kansans:`,
      },
    }),
    ...y.bill.steps.map((s) =>
      quotedEvent(ctx, {
        kind: s.kind,
        date: s.date,
        label: s.label,
        status: "held",
        receipt: {
          doc: billId(fy),
          page: null,
          pageLabel: "bill history (kslegislature.gov)",
          table: "Bill history",
          row: null,
          column: null,
          quote: s.quote,
        },
      }),
    ),
  ];
  return {
    cycle: `fy${fy}`,
    cycleLabel: `Fiscal year ${fy} (July 1, ${fy - 1} to June 30, ${fy})`,
    cadence: "annual",
    events,
    snapshots: [proposed, adopted],
    notes: [
      `Kansas budgets one year at a time. The Governor's Budget Report of January ${fy - 1} recommended a revised FY ${fy - 1} budget and the FY ${fy} budget; the ${fy - 1} Legislature approved both, and the Comparison Report prints both. Only FY ${fy} is recorded here: the revised current-year budgets are supplemental changes to an adopted budget.`,
      "Final passage is the second chamber's adoption of the conference committee report on the session's main appropriation bill. The Governor's signature with line-item vetoes and the veto session come after it; they are described in the adopted snapshot's notes.",
    ],
  };
}

export const KANSAS: PlaceBudgetSpec = {
  placeId: "20",
  placeName: "Kansas",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  secondReadingFingerprint: true,
  cycles: (ctx) => YEARS.map((y) => cycle(ctx, y)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "The budget is the plan approved in the 2023 session for FY 2024; Census counts what was spent in the year. Supplemental changes the 2024 Legislature made to FY 2024, and federal funds (pandemic-era grants among them) spent in FY 2024 from earlier years' appropriations, are in Census's spending and not in the approved figure.",
          "The Division of the Budget's totals are reportable expenditures: off-budget expenditures (services one agency bills another) and non-reportable expenditures are left out. Census also counts each dollar once.",
          "Census general expenditure leaves out insurance trust spending (public employee retirement benefits, unemployment compensation), utilities and liquor stores; the Division of the Budget's books do not say how much of these, if any, their reportable totals hold.",
          "Census counts capital outlay in the year it is spent; the budget counts capital improvements in the year they are budgeted.",
        ],
      },
    ],
    unavailable: null,
  },
};
