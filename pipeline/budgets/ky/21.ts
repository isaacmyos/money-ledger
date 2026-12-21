// Kentucky (21): the Commonwealth's budgets from the Office of State Budget Director (OSBD,
// osbd.ky.gov), FY 2019 to FY 2028.
//
// Kentucky budgets for two years in even-numbered sessions (fiscal year July to June). In 2020 and
// 2021 the General Assembly enacted one-year budgets (FY 2021, then FY 2022), so those two cycles
// are annual.
//
// Proposed: the Governor's Executive Budget Recommendation, as OSBD publishes it. Its Budget in
// Brief prints the General Fund Summary (resources, General Fund appropriations of the three
// branches, balance) with the "Recommended FY 2027" columns; the Executive Branch summary (source
// of funds; expenditures by class, by fund source and by unit, that is by cabinet) is in the Budget
// in Brief through 2020-2022 and in Volume I from 2021-2022 on. The Governor recommends the
// Executive Branch budget; the Legislative and Judicial Branches submit their own, and the General
// Fund Summary carries their figures.
//
// Adopted: OSBD's Budget of the Commonwealth, "the financial plan for Kentucky State Government as
// enacted" by the session. Its Budget in Brief prints the same General Fund Summary ("Enacted FY
// 2027"), the Commonwealth of Kentucky summary (all three branches) and the Executive Branch
// summary. Kentucky's Governor vetoes line items of the budget bills and the General Assembly
// overrides most of them: OSBD's book follows the acts as they became law (its Appropriations and
// Revenue Bills volume prints each act with the vetoes that were not overridden struck out), so its
// figures already leave out sustained vetoes and keep overridden ones, and nothing is subtracted
// (the lead's veto clarification, docs/budgets-requests.md). For 2026 that is checked: the
// Legislative Branch's enacted expenditures equal HB 503's total and leave out the $300,000 of
// SB 197 Section 68 whose veto stood.
//
// Revenue: the General Fund Summary's "Official Revenue Estimate" row (in 2022-2024 enacted and
// 2024-2026 proposed, "Revenue Estimate"), the Consensus Forecasting Group's General Fund estimate
// the budget is built on, labeled "Budgeted revenue estimate (General Fund Summary)" under the
// lead's ruling. Its column names the stage ("Enacted FY 2027"), unlike the detailed estimate
// tables ("FY27 Estimate"), which are not read.
//
// Dates come from the General Assembly's bill record (apps.legislature.ky.gov/record/...) for the
// main budget bill, and from the Governor's budget address printed in the Budget in Brief.
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { lineOf, quotedEvent, type TableMeta } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { aliasStage } from "../lib/stage-aliases.ts";
import {
  columnIndex,
  folioOf,
  gfSummaryRows,
  placeFigures,
  readColumns,
  readRevenueEstimate,
  readSection,
  recordQuote,
  type Columns,
} from "./readers.ts";
import {} from "../../../shared/must.ts";

const OSBD =
  "Kentucky Office of State Budget Director (Governor's Office for Policy and Management)";
const LRC = "Kentucky General Assembly (Legislative Research Commission)";
const TERMS = "Public record of the Commonwealth of Kentucky.";
const DOCS = "https://osbd.ky.gov/Publications/Documents/Budget%20Documents";
const RECENT = "https://osbd.ky.gov/Documents/Most%20Recent%20Publications";

const pdf = (id: string, title: string, url: string, coversYear: number): DocumentSpec => ({
  id,
  title,
  publisher: OSBD,
  url,
  format: "pdf",
  file: `${id}.pdf`,
  coversYear,
  terms: TERMS,
});

const record = (session: string, bill: string, coversYear: number): DocumentSpec => ({
  id: `record-${session}-${bill}`,
  title: `${session.toUpperCase()} ${bill.replace(/^(hb|sb)/, (m) => `${m.toUpperCase()} `)} (bill record)`,
  publisher: LRC,
  url: `https://apps.legislature.ky.gov/record/${session}/${bill}.html`,
  format: "html",
  file: `record-${session}-${bill}.html`,
  coversYear,
  terms: TERMS,
});

// ---- documents ----

const BOC_2026 = pdf(
  "boc-2026-2028-bib",
  "2026-2028 Budget of the Commonwealth: Budget in Brief",
  `${DOCS}/2026-2028%20Budget%20of%20the%20Commonwealth/2026-2028%20Budget%20of%20the%20Commonwealth%20-%20Budget%20in%20Brief.pdf`,
  2027,
);
const BILLS_2026 = pdf(
  "boc-2026-2028-bills",
  "2026-2028 Budget of the Commonwealth: Appropriations and Revenue Bills",
  `${DOCS}/2026-2028%20Budget%20of%20the%20Commonwealth/2026-2028%20Budget%20of%20the%20Commonwealth%20-%20Budget%20Bills.pdf`,
  2027,
);
const EXEC_2026 = pdf(
  "exec-2026-2028-bib",
  "2026-2028 Executive Budget Recommendation: Budget in Brief",
  `${DOCS}/2026-2028%20Executive%20Budget%20Recommendation/2026-28%20Executive%20Budget%20-%20Budget%20in%20Brief.pdf`,
  2027,
);
const EXEC_2026_V1 = pdf(
  "exec-2026-2028-v1",
  "2026-2028 Executive Budget Recommendation: Operating Budget, Volume I",
  `${DOCS}/2026-2028%20Executive%20Budget%20Recommendation/2026-28%20Executive%20Budget%20-%20Operating%20Budget%20-%20Volume%20I.pdf`,
  2027,
);
const BOC_2024 = pdf(
  "boc-2024-2026-bib",
  "2024-2026 Budget of the Commonwealth: Budget in Brief",
  `${DOCS}/2024-2026%20Budget%20of%20the%20Commonwealth/2024-2026%20Budget%20of%20the%20Commonwealth%20-%20Budget%20in%20Brief.pdf`,
  2025,
);
const EXEC_2024 = pdf(
  "exec-2024-2026-bib",
  "2024-2026 Executive Budget Recommendation: Budget in Brief",
  `${RECENT}/00-2024-26_BIB-Budget-FINAL.pdf`,
  2025,
);
const EXEC_2024_V1 = pdf(
  "exec-2024-2026-v1",
  "2024-2026 Executive Budget Recommendation: Volume I",
  `${RECENT}/2024-2026%20Executive%20Budget%20-%20Volume%20I.pdf`,
  2025,
);
const BOC_2022 = pdf(
  "boc-2022-2024-bib",
  "2022-2024 Budget of the Commonwealth: Budget in Brief",
  `${DOCS}/2022-2024%20Budget%20of%20the%20Commonwealth/2022-2024%20Budget%20of%20the%20Commonwealth%20-%20Budget%20in%20Brief.pdf`,
  2023,
);
const EXEC_2022 = pdf(
  "exec-2022-2024-bib",
  "2022-2024 Executive Budget Recommendation: Budget in Brief",
  `${DOCS}/2022-2024%20Executive%20Budget%20Recommendation/2022-2024%20Executive%20Budget%20-%20Budget%20in%20Brief.pdf`,
  2023,
);
const EXEC_2022_V1 = pdf(
  "exec-2022-2024-v1a",
  "2022-2024 Executive Budget Recommendation: Volume I (Part A)",
  `${DOCS}/2022-2024%20Executive%20Budget%20Recommendation/2022-2024%20Executive%20Budget%20-Volume%20I%20%28Part%20A%29.pdf`,
  2023,
);
const BOC_2021 = pdf(
  "boc-2021-2022-bib",
  "2021-2022 Budget of the Commonwealth: Budget in Brief",
  `${DOCS}/2021-2022%20Budget%20of%20the%20Commonwealth/2021-2022%20Budget%20in%20Brief%20-%20FINAL.pdf`,
  2022,
);
const EXEC_2021_V1 = pdf(
  "exec-2021-2022-v1a",
  "2021-2022 Executive Budget Recommendation: Volume I (Part A)",
  `${DOCS}/2021-2022%20Executive%20Budget%20Recommendation/2021-2022%20Executive%20Budget%20-%20Volume%20I%20%28Part%20A%29.pdf`,
  2022,
);
const BOC_2020 = pdf(
  "boc-2020-2021-bib",
  "2020-2021 Budget of the Commonwealth: Budget in Brief",
  `${DOCS}/2020-2021%20Budget%20of%20the%20Commonwealth/2020-2021%20BOC%20-%20Budget%20in%20Brief%20-%20FINAL.pdf`,
  2021,
);
const EXEC_2020 = pdf(
  "exec-2020-2022-bib",
  "2020-2022 Executive Budget Recommendation: Budget in Brief",
  `${DOCS}/2020-2022%20Executive%20Budget%20Recommendation/2020-2022%20Executive%20Budget%20-%20Budget%20in%20Brief.pdf`,
  2021,
);
const BOC_2018 = pdf(
  "boc-2018-2020-bib",
  "2018-2020 Budget of the Commonwealth: Budget in Brief",
  `${DOCS}/2018-2020%20Budget%20of%20the%20Commonwealth/1820%20BOC%20Budget%20in%20Brief%20-%20FINAL.pdf`,
  2019,
);
const EXEC_2018 = pdf(
  "exec-2018-2020-bib",
  "2018-2020 Executive Budget Recommendation: Budget in Brief",
  `${DOCS}/2018-2020%20Executive%20Budget%20Recommendation/Budget%20in%20Brief%20-%20Final%20with%20Cover.pdf`,
  2019,
);

const REC_2026 = record("26rs", "hb500", 2027);
const REC_2024 = record("24rs", "hb6", 2025);
const REC_2022 = record("22rs", "hb1", 2023);
const REC_2021 = record("21rs", "hb192", 2022);
const REC_2020 = record("20rs", "hb352", 2021);
const REC_2018 = record("18rs", "hb200", 2019);

// ---- what each cycle reads ----

interface Where {
  doc: DocumentSpec;
  /** The PDF pages (1-based) the summary runs over; the first holds the column headers. */
  pages: number[];
}

interface EventSpec {
  kind: BudgetEvent["kind"];
  date: string;
  label: string;
  /** For a bill-record event: the action's words, quoted from its date to the end of these words. */
  action?: string;
  nth?: number;
  /** For an event printed in a PDF: the page and the words. */
  pdf?: { doc: DocumentSpec; page: number; quote: string };
}

interface Edition {
  stageLabel: string;
  /** The stage word of the budget years' column headers ("Enacted", "Recommended"). */
  word: string;
  gf: Where;
  exec: Where;
  /** The Commonwealth of Kentucky summary (all three branches), in the enacted book only. */
  commonwealth?: Where;
  /** The Budget in Brief's "General Fund / Official Revenue Estimate FY20xx - FY20xx" table. */
  revenue?: Where;
  notes: (fy: number) => string[];
}

interface CycleSpec {
  cycle: string;
  cycleLabel: string;
  cadence: "annual" | "biennial";
  years: number[];
  session: string;
  bill: string;
  record: DocumentSpec;
  proposed: Edition & { years?: number[] };
  adopted: Edition;
  events: EventSpec[];
  notes: string[];
}

const ADOPTED_NOTE = (session: string, vetoes: string) =>
  `Read from OSBD's Budget of the Commonwealth, the budget "as enacted by the Regular Session of the ${session} General Assembly". ${vetoes} OSBD's figures follow the acts as they became law, with sustained vetoes left out and overridden vetoes kept (its Appropriations and Revenue Bills volume prints each act with the vetoes that were not overridden struck out), so nothing is subtracted.`;

const PROPOSED_NOTE = (book: string) =>
  `Read from the Governor's Executive Budget Recommendation as OSBD published it (${book}). The Governor recommends the Executive Branch budget; the Legislative and Judicial Branches submit their own requests, which the General Fund Summary includes.`;

const CYCLES: CycleSpec[] = [
  {
    cycle: "fy2027-2028",
    cycleLabel:
      "2026-2028 biennium: FY 2027 (July 1, 2026 to June 30, 2027) and FY 2028 (July 1, 2027 to June 30, 2028)",
    cadence: "biennial",
    years: [2027, 2028],
    session: "2026",
    bill: "HB 500",
    record: REC_2026,
    proposed: {
      stageLabel: "Governor's Executive Budget Recommendation",
      word: "Recommended",
      gf: { doc: EXEC_2026, pages: [18] },
      revenue: { doc: EXEC_2026, pages: [20] },
      exec: { doc: EXEC_2026_V1, pages: [9, 10] },
      notes: () => [PROPOSED_NOTE("Budget in Brief and Volume I, January 2026")],
    },
    adopted: {
      stageLabel: "Budget of the Commonwealth (enacted)",
      word: "Enacted",
      gf: { doc: BOC_2026, pages: [6] },
      revenue: { doc: BOC_2026, pages: [13] },
      commonwealth: { doc: BOC_2026, pages: [20, 21] },
      exec: { doc: BOC_2026, pages: [22, 23] },
      notes: () => [
        ADOPTED_NOTE(
          "2026",
          "The Governor vetoed line items of HB 500 on April 13, 2026 and the General Assembly overrode them in part on April 14; the vetoes in SB 197 (the amended Budget Reserve Trust Fund appropriations) stood, the session having ended.",
        ),
      ],
    },
    events: [
      {
        kind: "proposed_released",
        date: "2026-01-07",
        label:
          "Governor Beshear presents his 2026-2028 budget in the State of the Commonwealth address",
        pdf: {
          doc: BOC_2026,
          page: 26,
          quote: "State of the Commonwealth Address GOVER NOR A NDY B ES HEAR January 7, 2026",
        },
      },
      {
        kind: "committee_report",
        date: "2026-02-26",
        label:
          "House Appropriations and Revenue Committee reports HB 500 favorably with a committee substitute",
        action: "reported favorably, to Rules with Committee Substitute (1)",
      },
      {
        kind: "floor_vote",
        date: "2026-02-26",
        label: "House passes HB 500 (81-18)",
        action: "passed 81-18",
      },
      {
        kind: "committee_report",
        date: "2026-03-18",
        label:
          "Senate Appropriations and Revenue Committee reports HB 500 favorably with a committee substitute",
        action: "reported favorably, to Rules with Committee Substitute (1)",
      },
      {
        kind: "floor_vote",
        date: "2026-03-18",
        label: "Senate passes HB 500 (38-0)",
        action: "passed 38-0",
      },
      {
        kind: "floor_vote",
        date: "2026-04-01",
        label: "Senate adopts the Free Conference Committee report and passes HB 500 (38-0)",
        action: "Free Conference Committee report adopted in Senate passed 38-0",
      },
      {
        kind: "floor_vote",
        date: "2026-04-01",
        label: "House adopts the Free Conference Committee report and passes HB 500 (73-21)",
        action: "Free Conference Committee report adopted in House passed 73-21",
      },
      {
        kind: "floor_vote",
        date: "2026-04-14",
        label: "House overrides the Governor's line-item vetoes in part (74-19)",
        action: "vetoes overridden in-part passed 74-19",
      },
      {
        kind: "floor_vote",
        date: "2026-04-14",
        label: "Senate overrides the Governor's line-item vetoes in part (32-6)",
        action: "vetoes overridden in-part passed 32-6",
      },
      {
        kind: "adopted",
        date: "2026-04-14",
        label: "HB 500 becomes law, vetoes overridden in part (Acts Chapter 168)",
        action: "delivered to Secretary of State (Acts Ch. 168)",
      },
      {
        kind: "fiscal_year_start",
        date: "2026-07-01",
        label: "FY 2027 begins",
        pdf: {
          doc: BILLS_2026,
          page: 25,
          quote: "for the fiscal year beginning July 1, 2026, and ending June 30, 2027",
        },
      },
    ],
    notes: [
      "Kentucky's General Assembly enacts the Executive Branch budget (HB 500), the Transportation Cabinet budget (HB 501), the Legislative and Judicial Branch budgets (HB 503, HB 504) and, in 2026, appropriations from the Budget Reserve Trust Fund (HB 900, amended by SB 197). OSBD's summaries cover them all. Dates are those of HB 500.",
    ],
  },
  {
    cycle: "fy2025-2026",
    cycleLabel:
      "2024-2026 biennium: FY 2025 (July 1, 2024 to June 30, 2025) and FY 2026 (July 1, 2025 to June 30, 2026)",
    cadence: "biennial",
    years: [2025, 2026],
    session: "2024",
    bill: "HB 6",
    record: REC_2024,
    proposed: {
      stageLabel: "Governor's Executive Budget Recommendation",
      word: "Recommended",
      gf: { doc: EXEC_2024, pages: [25] },
      revenue: { doc: EXEC_2024, pages: [27] },
      exec: { doc: EXEC_2024_V1, pages: [8, 9] },
      notes: () => [
        PROPOSED_NOTE("Budget in Brief and Volume I, December 2023"),
        'The Budget in Brief\'s General Fund Summary heads the budget years only "FY 2025" and "FY 2026"; the book is the Governor\'s recommendation.',
      ],
    },
    adopted: {
      stageLabel: "Budget of the Commonwealth (enacted)",
      word: "Enacted",
      gf: { doc: BOC_2024, pages: [25] },
      revenue: { doc: BOC_2024, pages: [32] },
      commonwealth: { doc: BOC_2024, pages: [41, 42] },
      exec: { doc: BOC_2024, pages: [44, 45] },
      notes: () => [
        ADOPTED_NOTE(
          "2024",
          "The Governor vetoed 23 line items of HB 6 on April 9, 2024; on April 12 the General Assembly sustained the vetoes relating to Coal Mine Reclamation Sites and overrode the rest.",
        ),
      ],
    },
    events: [
      {
        kind: "proposed_released",
        date: "2023-12-18",
        label: "Governor Beshear presents his 2024-2026 budget in his budget address",
        pdf: {
          doc: BOC_2024,
          page: 76,
          quote: "Budget Address G O V E R N O R A N D Y B E S HE AR December 18, 2023",
        },
      },
      {
        kind: "committee_report",
        date: "2024-02-01",
        label:
          "House Appropriations and Revenue Committee reports HB 6 favorably with a committee substitute",
        action: "reported favorably, to Rules with Committee Substitute (1)",
      },
      {
        kind: "floor_vote",
        date: "2024-02-01",
        label: "House passes HB 6 (77-19)",
        action: "passed 77-19",
      },
      {
        kind: "committee_report",
        date: "2024-03-13",
        label:
          "Senate Appropriations and Revenue Committee reports HB 6 favorably with a committee substitute",
        action: "reported favorably, to Rules with Committee Substitute (1)",
      },
      {
        kind: "floor_vote",
        date: "2024-03-13",
        label: "Senate passes HB 6 (37-1)",
        action: "passed 37-1",
      },
      {
        kind: "floor_vote",
        date: "2024-03-27",
        label: "Senate adopts the Free Conference Committee report and passes HB 6 (36-1)",
        action: "Free Conference Committee report adopted in Senate passed 36-1",
      },
      {
        kind: "floor_vote",
        date: "2024-03-28",
        label: "House adopts the Free Conference Committee report and passes HB 6 (72-26)",
        action: "Free Conference Committee report adopted in House passed 72-26",
      },
      {
        kind: "floor_vote",
        date: "2024-04-12",
        label:
          "House sustains the vetoes on Coal Mine Reclamation Sites and overrides the others (72-27)",
        action: "veto of all other line items overridden passed 72-27",
      },
      {
        kind: "floor_vote",
        date: "2024-04-12",
        label:
          "Senate sustains the vetoes on Coal Mine Reclamation Sites and overrides the others (31-6)",
        action: "veto of all other line items overridden passed 31-6",
      },
      {
        kind: "adopted",
        date: "2024-04-12",
        label: "HB 6 becomes law, vetoes overridden in part (Acts Chapter 175)",
        action: "delivered to Secretary of State (Acts Ch. 175)",
      },
    ],
    notes: [
      "Kentucky's General Assembly enacts the Executive Branch budget (HB 6), the Transportation Cabinet budget and the Legislative and Judicial Branch budgets in separate bills; OSBD's summaries cover them all. Dates are those of HB 6.",
    ],
  },
  {
    cycle: "fy2023-2024",
    cycleLabel:
      "2022-2024 biennium: FY 2023 (July 1, 2022 to June 30, 2023) and FY 2024 (July 1, 2023 to June 30, 2024)",
    cadence: "biennial",
    years: [2023, 2024],
    session: "2022",
    bill: "HB 1",
    record: REC_2022,
    proposed: {
      stageLabel: "Governor's Executive Budget Recommendation",
      word: "Recommended",
      gf: { doc: EXEC_2022, pages: [22] },
      revenue: { doc: EXEC_2022, pages: [24] },
      exec: { doc: EXEC_2022_V1, pages: [9, 10] },
      notes: () => [PROPOSED_NOTE("Budget in Brief and Volume I, Part A, January 2022")],
    },
    adopted: {
      stageLabel: "Budget of the Commonwealth (enacted)",
      word: "Enacted",
      gf: { doc: BOC_2022, pages: [24] },
      commonwealth: { doc: BOC_2022, pages: [38, 39] },
      exec: { doc: BOC_2022, pages: [41, 42] },
      notes: () => [
        ADOPTED_NOTE(
          "2022",
          "The Governor vetoed line items of HB 1 on April 11, 2022; on April 13 the General Assembly sustained the vetoes of items (3), (5), (7), (8), (9) and (13) and overrode the others.",
        ),
        'The General Fund Summary\'s revenue row is headed "Revenue Estimate" in this book; the tax and revenue changes the session enacted are printed on their own row and are not included in it.',
      ],
    },
    events: [
      {
        kind: "proposed_released",
        date: "2022-01-13",
        label: "Governor Beshear presents his 2022-2024 budget in his budget address",
        pdf: {
          doc: BOC_2022,
          page: 79,
          quote: "Governor’s Budget Address Governor Andy Beshear January 13, 2022",
        },
      },
      {
        kind: "committee_report",
        date: "2022-01-20",
        label:
          "House Appropriations and Revenue Committee reports HB 1 favorably with a committee substitute",
        action: "reported favorably, to Rules with Committee Substitute",
      },
      {
        kind: "floor_vote",
        date: "2022-01-20",
        label: "House passes HB 1 (85-8)",
        action: "passed 85-8",
      },
      {
        kind: "committee_report",
        date: "2022-03-09",
        label:
          "Senate Appropriations and Revenue Committee reports HB 1 favorably with a committee substitute",
        action: "reported favorably, to Rules with Committee Substitute (1)",
      },
      {
        kind: "floor_vote",
        date: "2022-03-09",
        label: "Senate passes HB 1 (30-6)",
        action: "passed 30-6",
      },
      {
        kind: "floor_vote",
        date: "2022-03-30",
        label: "Senate adopts the Free Conference Committee report and passes HB 1 (35-0)",
        action: "Free Conference Committee report adopted in Senate passed 35-0",
      },
      {
        kind: "floor_vote",
        date: "2022-03-30",
        label: "House adopts the Free Conference Committee report and passes HB 1 (93-3)",
        action: "Free Conference Committee report adopted in House passed 93-3",
      },
      {
        kind: "floor_vote",
        date: "2022-04-13",
        label:
          "House sustains the vetoes of items (3), (5), (7), (8), (9) and (13) and overrides the others (73-24)",
        action: "veto of other items overridden passed 73-24",
      },
      {
        kind: "floor_vote",
        date: "2022-04-13",
        label:
          "Senate sustains the vetoes of items (3), (5), (7), (8), (9) and (13) and overrides the others (28-9)",
        action: "veto of other items overridden passed 28-9",
      },
      {
        kind: "adopted",
        date: "2022-04-13",
        label: "HB 1 becomes law, vetoes overridden in part (Acts Chapter 199)",
        action: "delivered to Secretary of State (Acts Ch. 199)",
      },
    ],
    notes: [
      "Kentucky's General Assembly enacts the Executive Branch budget (HB 1), the Transportation Cabinet budget and the Legislative and Judicial Branch budgets in separate bills; OSBD's summaries cover them all. Dates are those of HB 1.",
      "Later sessions amended this budget (the 2023 session, and the 2024 session for FY 2024); OSBD's Budget of the Commonwealth records the budget as enacted in 2022, and the amendments are not recorded.",
    ],
  },
  {
    cycle: "fy2022",
    cycleLabel:
      "FY 2022 (July 1, 2021 to June 30, 2022), a one-year budget enacted in the 2021 session",
    cadence: "annual",
    years: [2022],
    session: "2021",
    bill: "HB 192",
    record: REC_2021,
    proposed: {
      stageLabel: "Governor's Executive Budget Recommendation",
      word: "Recommended",
      gf: { doc: EXEC_2021_V1, pages: [22] },
      exec: { doc: EXEC_2021_V1, pages: [29, 30] },
      notes: () => [PROPOSED_NOTE("Volume I, Part A, January 2021")],
    },
    adopted: {
      stageLabel: "Budget of the Commonwealth (enacted)",
      word: "Enacted",
      gf: { doc: BOC_2021, pages: [16] },
      commonwealth: { doc: BOC_2021, pages: [29, 30] },
      exec: { doc: BOC_2021, pages: [32, 33] },
      notes: () => [
        ADOPTED_NOTE(
          "2021",
          "The Governor vetoed 20 line items of HB 192 on March 26, 2021; the General Assembly overrode most of them on March 29, and the record lists line item vetoes #2, #5, #6 and #9 as not overridden.",
        ),
        "This General Fund Summary prints the branches' appropriations and the lapses as separate rows, without branch totals; the General Fund table lists them as printed.",
      ],
    },
    events: [
      {
        kind: "committee_report",
        date: "2021-01-11",
        label:
          "House Appropriations and Revenue Committee reports HB 192 favorably with a committee substitute",
        action: "reported favorably, to Rules with Committee Substitute",
      },
      {
        kind: "floor_vote",
        date: "2021-01-11",
        label: "House passes HB 192 (71-22)",
        action: "passed 71-22",
      },
      {
        kind: "committee_report",
        date: "2021-01-12",
        label:
          "Senate Appropriations and Revenue Committee reports HB 192 favorably with a committee substitute",
        action: "reported favorably, 2nd reading, to Rules with Committee Substitute",
      },
      {
        kind: "floor_vote",
        date: "2021-01-13",
        label: "Senate passes HB 192 (32-0-1)",
        action: "passed 32-0-1",
      },
      {
        kind: "floor_vote",
        date: "2021-03-15",
        label: "Senate adopts the Free Conference Committee report and passes HB 192 (30-0-6)",
        action: "Free Conference Committee report adopted in Senate Bill passed 30-0-6",
      },
      {
        kind: "floor_vote",
        date: "2021-03-15",
        label: "House adopts the Free Conference Committee report and passes HB 192 (74-23)",
        action: "Free Conference Committee report adopted in House Bill passed 74-23",
      },
      {
        kind: "floor_vote",
        date: "2021-03-29",
        label: "House overrides most of the Governor's line-item vetoes (71-24)",
        action: "Bill passed 71-24",
      },
      {
        kind: "floor_vote",
        date: "2021-03-29",
        label: "Senate overrides most of the Governor's line-item vetoes (31-7)",
        action: "Bill passed 31-7",
      },
      {
        kind: "adopted",
        date: "2021-03-30",
        label: "HB 192 becomes law, vetoes #2, #5, #6 and #9 not overridden (Acts Chapter 169)",
        action: "delivered to Secretary of State (Acts Ch. 169)",
      },
    ],
    notes: [
      "In 2020 and 2021 the General Assembly enacted one-year budgets; HB 192 (2021) is the budget for FY 2022. Its executive budget recommendation was published by OSBD in January 2021; no budget address is printed in the books read here, so the proposal's date is not recorded. Dates are those of HB 192.",
    ],
  },
  {
    cycle: "fy2021",
    cycleLabel:
      "FY 2021 (July 1, 2020 to June 30, 2021), a one-year budget enacted in the 2020 session",
    cadence: "annual",
    years: [2021],
    session: "2020",
    bill: "HB 352",
    record: REC_2020,
    proposed: {
      stageLabel: "Governor's Executive Budget Recommendation",
      word: "Recommended",
      gf: { doc: EXEC_2020, pages: [6] },
      exec: { doc: EXEC_2020, pages: [26, 27] },
      notes: () => [
        PROPOSED_NOTE("Budget in Brief, January 2020"),
        'The Governor recommended a two-year budget for FY 2021 and FY 2022; the General Assembly enacted FY 2021 only, so the recommendation for FY 2022 is not recorded. The Executive Branch summary also prints the agencies\' requests ("Requested" columns), which are not read.',
      ],
    },
    adopted: {
      stageLabel: "Budget of the Commonwealth (enacted)",
      word: "Enacted",
      gf: { doc: BOC_2020, pages: [15] },
      commonwealth: { doc: BOC_2020, pages: [28, 29] },
      exec: { doc: BOC_2020, pages: [31, 32] },
      notes: () => [
        ADOPTED_NOTE(
          "2020",
          "The Governor vetoed line items of HB 352 on April 13, 2020 and the General Assembly overrode the vetoes on April 15.",
        ),
      ],
    },
    events: [
      {
        kind: "proposed_released",
        date: "2020-01-28",
        label: "Governor Beshear presents his 2020-2022 budget in his budget address",
        pdf: {
          doc: BOC_2020,
          page: 72,
          quote: "Budget Address Governor Andy Beshear January 28, 2020",
        },
      },
      {
        kind: "committee_report",
        date: "2020-03-05",
        label:
          "House Appropriations and Revenue Committee reports HB 352 favorably with a committee substitute",
        action: "reported favorably, 2nd reading, to Rules with Committee Substitute (1)",
      },
      {
        kind: "floor_vote",
        date: "2020-03-06",
        label: "House passes HB 352 (86-10)",
        action: "passed 86-10",
      },
      {
        kind: "committee_report",
        date: "2020-03-19",
        label:
          "Senate Appropriations and Revenue Committee reports HB 352 favorably with a committee substitute",
        action: "reported favorably, to Rules with Committee Substitute (1)",
      },
      {
        kind: "floor_vote",
        date: "2020-03-19",
        label: "Senate passes HB 352 (24-7)",
        action: "passed 24-7",
      },
      {
        kind: "floor_vote",
        date: "2020-04-01",
        label: "Senate adopts the Free Conference Committee report and passes HB 352 (34-0)",
        action: "Free Conference Committee report adopted in Senate passed 34-0",
      },
      {
        kind: "floor_vote",
        date: "2020-04-01",
        label: "House adopts the Free Conference Committee report and passes HB 352 (80-10)",
        action: "Free Conference Committee report adopted in House passed 80-10",
      },
      {
        kind: "floor_vote",
        date: "2020-04-15",
        label: "House overrides the Governor's line-item vetoes (57-33)",
        action: "veto overridden in House bill passed 57-33",
      },
      {
        kind: "floor_vote",
        date: "2020-04-15",
        label: "Senate overrides the Governor's line-item vetoes (27-7)",
        action: "veto overridden in Senate bill passed 27-7",
      },
      {
        kind: "adopted",
        date: "2020-04-15",
        label: "HB 352 becomes law over the Governor's vetoes (Acts Chapter 92)",
        action: "delivered to Secretary of State (Acts Ch. 92)",
      },
    ],
    notes: [
      "In 2020 the General Assembly enacted a one-year budget (HB 352) for FY 2021, at the start of the COVID-19 pandemic, instead of the two-year budget the Governor recommended. Dates are those of HB 352.",
    ],
  },
  {
    cycle: "fy2019-2020",
    cycleLabel:
      "2018-2020 biennium: FY 2019 (July 1, 2018 to June 30, 2019) and FY 2020 (July 1, 2019 to June 30, 2020)",
    cadence: "biennial",
    years: [2019, 2020],
    session: "2018",
    bill: "HB 200",
    record: REC_2018,
    proposed: {
      stageLabel: "Governor's Executive Budget Recommendation",
      word: "Recommended",
      gf: { doc: EXEC_2018, pages: [8] },
      exec: { doc: EXEC_2018, pages: [14, 15] },
      notes: () => [
        PROPOSED_NOTE("Budget in Brief, January 2018"),
        'The Executive Branch summary also prints the agencies\' requests ("Requested" columns), which are not read.',
      ],
    },
    adopted: {
      stageLabel: "Budget of the Commonwealth (enacted)",
      word: "Enacted",
      gf: { doc: BOC_2018, pages: [7] },
      commonwealth: { doc: BOC_2018, pages: [23, 24] },
      exec: { doc: BOC_2018, pages: [26, 27] },
      notes: () => [
        ADOPTED_NOTE(
          "2018",
          "The Governor vetoed HB 200 on April 9, 2018 and the General Assembly overrode the veto on April 13.",
        ),
      ],
    },
    events: [
      {
        kind: "proposed_released",
        date: "2018-01-16",
        label:
          "The State Budget Director transmits the 2018-2020 Executive Budget to Governor Bevin",
        pdf: {
          doc: EXEC_2018,
          page: 3,
          quote: "January 16, 2018 The Honorable Matthew G. Bevin, Governor",
        },
      },
      {
        kind: "committee_report",
        date: "2018-02-28",
        label:
          "House Appropriations and Revenue Committee reports HB 200 favorably with a committee substitute",
        action: "reported favorably with Committee Substitute",
      },
      {
        kind: "floor_vote",
        date: "2018-03-01",
        label: "House passes HB 200 (76-15)",
        action: "passed 76-15",
      },
      {
        kind: "committee_report",
        date: "2018-03-20",
        label:
          "Senate Appropriations and Revenue Committee reports HB 200 favorably with a committee substitute",
        action: "reported favorably, to Rules with Committee Substitute (1)",
      },
      {
        kind: "floor_vote",
        date: "2018-03-20",
        label: "Senate passes HB 200 (26-11)",
        action: "passed 26-11",
      },
      {
        kind: "floor_vote",
        date: "2018-04-02",
        label: "Senate adopts the Free Conference Committee report and passes HB 200 (25-13)",
        action: "Free Conference Committee report adopted in Senate Bill passed 25-13",
      },
      {
        kind: "floor_vote",
        date: "2018-04-02",
        label: "House adopts the Free Conference Committee report and passes HB 200 (59-36)",
        action: "Free Conference Committee report adopted in House Bill passed 59-36",
      },
      {
        kind: "floor_vote",
        date: "2018-04-13",
        label: "House overrides the Governor's veto (66-28)",
        action: "veto overridden Bill passed 66-28",
      },
      {
        kind: "floor_vote",
        date: "2018-04-13",
        label: "Senate overrides the Governor's veto (26-12)",
        action: "veto overridden Bill passed 26-12",
      },
      {
        kind: "adopted",
        date: "2018-04-14",
        label: "HB 200 becomes law over the Governor's veto (Acts Chapter 169)",
        action: "delivered to Secretary of State (Acts, ch. 169)",
      },
    ],
    notes: [
      "Kentucky's General Assembly enacts the Executive Branch budget (HB 200), the Transportation Cabinet budget and the Legislative and Judicial Branch budgets in separate bills; OSBD's summaries cover them all. Dates are those of HB 200.",
    ],
  },
];

// ---- bases ----

const BASIS = {
  commonwealth:
    "Total expenditures of the Executive, Legislative and Judicial Branches from all funds (General Fund, Tobacco Settlement, Restricted, Federal and Road Funds) for the year, as OSBD's Commonwealth of Kentucky summary prints them (Expenditures by Class, by Fund Source and by Unit share this total). They are spent from the year's appropriations and receipts and from balances carried forward, which the summary's Source of Funds lists.",
  executive:
    "Total expenditures of the Executive Branch from all funds (General Fund, Tobacco Settlement, Restricted, Federal and Road Funds) for the year, as OSBD's Executive Branch summary prints them (Expenditures by Class, by Fund Source and by Unit share this total). The Legislative and Judicial Branches are not included. They are spent from the year's appropriations and receipts and from balances carried forward, which the summary's Source of Funds lists.",
  gf: "General Fund appropriations of the Executive, Legislative and Judicial Branches for the year, as the General Fund Summary totals them (TOTAL APPROPRIATIONS): operating and capital appropriations, appropriations from the Budget Reserve Trust Fund and other appropriations the summary lists, less the lapses it budgets. A different basis from the summaries' General Fund expenditures, which include spending of continued balances.",
  revenue:
    "Budgeted revenue estimate (General Fund Summary): the official General Fund revenue estimate for the year, the Consensus Forecasting Group's estimate the budget is built on, as the General Fund Summary's resources print it. Tax and revenue changes the budget proposes or enacts are printed on their own row and are not included; nor are beginning balances, fund transfers or the Budget Reserve Trust Fund. An estimate, not actual collections.",
};

const BASIS_KEY = {
  commonwealth: "ky-commonwealth-expenditures",
  executive: "ky-executive-branch-expenditures",
  gf: "ky-general-fund-appropriations",
  revenue: "ky-general-fund-official-revenue-estimate",
  revenueBySource: "ky-general-fund-revenue-estimate-by-source",
};

// Names that need judgment: the General Fund Summary prints each branch as "Total Executive
// Branch" or "Appropriations-Executive Branch"; both are the branch.
const BRANCH_ALIASES: Record<string, string> = {
  "Total Executive Branch": "Executive Branch",
  "Total Judicial Branch": "Judicial Branch",
  "Total Legislative Branch": "Legislative Branch",
  "Appropriations-Executive Branch": "Executive Branch",
  "Appropriations-Judicial Branch": "Judicial Branch",
  "Appropriations-Legislative Branch": "Legislative Branch",
};

// ---- readers ----

const pageTexts = (ctx: PlaceContext, w: Where) =>
  w.pages.map((page) => ({ page, text: ctx.pageText(w.doc.id, page) }));

interface Summary {
  title: string;
  columns: Columns;
  read(
    ctx: PlaceContext,
    section: "class" | "fund" | "unit",
  ): { label: string; page: number; values: (number | null)[] }[];
}

const SECTIONS = {
  class: {
    header: /^P?EXPENDITURES BY CLASS\b/,
    title: "Expenditures by Class",
    dimension: "category",
  },
  fund: {
    header: /^P?EXPENDITURES BY FUND\b/,
    title: "Expenditures by Fund Source",
    dimension: "fund",
  },
  unit: {
    header: /^P?EXPENDITURES BY UNIT\b/,
    title: "Expenditures by Unit",
    dimension: "department",
  },
} as const;

function summaryOf(ctx: PlaceContext, w: Where, title: string): Summary {
  const texts = pageTexts(ctx, w);
  const first = texts[0]?.text ?? "";
  if (!first.split("\n").some((l) => l.trim() === title))
    throw new Error(`${w.doc.id} p${w.pages[0]}: no "${title}" summary`);
  const columns = readColumns(first);
  return {
    title,
    columns,
    read(_ctx, section) {
      const s = SECTIONS[section];
      const rows = readSection(texts, s.header, /^TOTAL EXPENDITURES$/);
      const values = placeFigures(rows, columns);
      return rows.map((r, i) => ({ label: r.label, page: r.page, values: values[i] ?? [] }));
    },
  };
}

function summaryTable(
  ctx: PlaceContext,
  w: Where,
  summary: Summary,
  section: "class" | "fund" | "unit",
  col: number,
  scope: "commonwealth" | "executive",
  idPrefix: string,
): BudgetTable {
  const s = SECTIONS[section];
  const rows = summary.read(ctx, section);
  const column = summary.columns.labels[col] ?? "";
  const meta = (page: number): TableMeta => ({
    id: `${idPrefix}-${scope}-${section}`,
    measure: "spending",
    scope: "all_funds",
    dimension: s.dimension,
    basisKey: BASIS_KEY[scope],
    precision: 1,
    doc: w.doc.id,
    page,
    pageLabel: folioOf(ctx, w.doc.id, page),
    title: `${summary.title}: ${s.title}`,
  });
  const total = rows.at(-1);
  const totalValue = total?.values[col];
  if (!total || totalValue === null || totalValue === undefined)
    throw new Error(`${w.doc.id}: ${summary.title} ${s.title} prints no total for ${column}`);
  const lines = rows.slice(0, -1).flatMap((r) => {
    const v = r.values[col];
    return v === null || v === undefined || v === 0
      ? []
      : [lineOf(meta(r.page), r.label, v, column)];
  });
  const m = meta(total.page);
  return {
    id: m.id,
    measure: m.measure,
    scope: m.scope,
    dimension: m.dimension,
    basisKey: m.basisKey,
    precision: 1,
    title: m.title,
    total: {
      amount: totalValue,
      receipt: {
        doc: w.doc.id,
        page: total.page,
        pageLabel: m.pageLabel,
        table: m.title,
        row: total.label,
        column,
      },
    },
    lines,
  };
}

/** The General Fund Summary: General Fund appropriations by branch, and the revenue estimate. */
function gfSummary(
  ctx: PlaceContext,
  w: Where,
  fy: number,
  word: string,
  idPrefix: string,
): { table: BudgetTable; revenue: BudgetTotal } {
  const page = w.pages[0] ?? 0;
  const text = ctx.pageText(w.doc.id, page);
  if (!text.includes("GENERAL FUND SUMMARY"))
    throw new Error(`${w.doc.id} p${page}: no General Fund Summary`);
  const columns = readColumns(text);
  const col = columnIndex(columns, fy, word);
  const column = columns.labels[col] ?? "";
  const rows = gfSummaryRows(text, columns);
  const pageLabel = folioOf(ctx, w.doc.id, page);
  const title = "General Fund Summary";
  const revenueRow = rows.find((r) => /^(Official )?Revenue Estimate$/.test(r.label));
  const revenueValue = revenueRow?.values[col];
  if (!revenueRow || revenueValue === null || revenueValue === undefined)
    throw new Error(`${w.doc.id} p${page}: no revenue estimate for ${column}`);
  const totalAt = rows.findIndex((r) => r.label === "TOTAL APPROPRIATIONS");
  const totalRow = rows[totalAt];
  const totalValue = totalRow?.values[col];
  if (!totalRow || totalValue === null || totalValue === undefined)
    throw new Error(`${w.doc.id} p${page}: no TOTAL APPROPRIATIONS for ${column}`);
  const appropriations = rows.slice(0, totalAt).filter((r) => r.section === "APPROPRIATIONS");
  // Where the summary prints each branch's total, those (and an "Other" row beside them) are the
  // lines; otherwise its rows are the branches' appropriations and the lapses, as printed.
  const branchTotals = appropriations.filter((r) => /^Total .*Branch$|^Other$/.test(r.label));
  const lineRows = branchTotals.some((r) => r.label.startsWith("Total"))
    ? branchTotals
    : appropriations;
  const meta: TableMeta = {
    id: `${idPrefix}-general-fund-by-branch`,
    measure: "spending",
    scope: "general_fund",
    dimension: "department",
    basisKey: BASIS_KEY.gf,
    precision: 1,
    doc: w.doc.id,
    page,
    pageLabel,
    title: `${title}: Appropriations`,
    aliases: BRANCH_ALIASES,
  };
  const lines = lineRows.flatMap((r) => {
    const v = r.values[col];
    return v === null || v === undefined || v === 0 ? [] : [lineOf(meta, r.label, v, column)];
  });
  const table: BudgetTable = {
    id: meta.id,
    measure: "spending",
    scope: "general_fund",
    dimension: "department",
    basisKey: BASIS_KEY.gf,
    precision: 1,
    title: meta.title,
    total: {
      amount: totalValue,
      receipt: { doc: w.doc.id, page, pageLabel, table: meta.title, row: totalRow.label, column },
    },
    lines,
  };
  const revenue: BudgetTotal = {
    measure: "revenue",
    scope: "general_fund",
    basisKey: BASIS_KEY.revenue,
    basis: BASIS.revenue,
    value: {
      amount: revenueValue,
      receipt: {
        doc: w.doc.id,
        page,
        pageLabel,
        table: `${title}: Resources`,
        row: revenueRow.label,
        column,
      },
    },
  };
  return { table, revenue };
}

/**
 * The official General Fund revenue estimate by source (Budget in Brief), the budget year's
 * "Estimate" column. The column is recorded with its edition and table title, and the approved
 * alias (ky/aliases.ts) must read the edition's stage from it, or the table is refused.
 */
function revenueBySource(
  ctx: PlaceContext,
  w: Where,
  fy: number,
  stage: "proposed" | "adopted",
  idPrefix: string,
): { table: BudgetTable; total: BudgetTotal } {
  const page = w.pages[0] ?? 0;
  const t = readRevenueEstimate(ctx.pageText(w.doc.id, page));
  const header = `FY${String(fy).slice(2)} Estimate`;
  const col = t.columns.indexOf(header);
  if (col < 0 || t.columns.lastIndexOf(header) !== col)
    throw new Error(`${w.doc.id} p${page}: no single "${header}" column in ${t.title}`);
  const edition = w.doc.title.split(":")[0] ?? "";
  const column = `${edition}: ${t.title}: ${header}`;
  if (aliasStage(column) !== stage)
    throw new Error(`${w.doc.id}: "${column}" is not read as the ${stage} stage`);
  const label = `Budgeted revenue estimate (${t.title})`;
  const pageLabel = folioOf(ctx, w.doc.id, page);
  const dollars = (v: number) => Math.round(v * t.scale);
  const meta: TableMeta = {
    id: `${idPrefix}-general-fund-revenue-by-source`,
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: BASIS_KEY.revenueBySource,
    precision: t.scale === 1 ? 1 : t.scale / 10,
    doc: w.doc.id,
    page,
    pageLabel,
    title: t.title,
  };
  const totalRow = t.rows.at(-1);
  const totalValue = totalRow?.values[col];
  if (!totalRow || totalValue === undefined) throw new Error(`${t.title}: no total`);
  const lines = t.rows
    .slice(0, -1)
    .filter((r) => (r.values[col] ?? 0) !== 0)
    .map((r) => lineOf(meta, r.label, dollars(r.values[col] ?? 0), column));
  const table: BudgetTable = {
    id: meta.id,
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: BASIS_KEY.revenueBySource,
    precision: meta.precision,
    title: label,
    total: {
      amount: dollars(totalValue),
      receipt: { doc: w.doc.id, page, pageLabel, table: t.title, row: totalRow.label, column },
    },
    lines,
  };
  const basis =
    stage === "adopted"
      ? `${label}: General Fund revenue by source for the year as the enacted Budget of the Commonwealth prints it: the Consensus Forecasting Group's official estimate with the session's tax changes. An estimate, not actual collections.`
      : `${label}: General Fund revenue by source for the year, the Consensus Forecasting Group's official estimate as the Governor's Executive Budget prints it, in millions of dollars to one decimal. Revenue changes the Governor proposes are not included. An estimate, not actual collections.`;
  return { table, total: totalOfTable(table, basis) };
}

/**
 * Revenue tables whose printed lines do not add up to their printed total, left out with a note.
 * Each entry names the exact difference; any other mismatch still blocks the cycle.
 */
const UNBALANCED_REVENUE: { doc: string; fy: number; linesMinusTotal: number }[] = [
  // The 2026-2028 Budget of the Commonwealth's FY27 column: the sources add up to $15,896,120,000
  // and the printed Total General Fund is $15,896,100,000 (the General Fund Summary's $15,882,000,000
  // official estimate plus $14,100,000 of tax changes).
  { doc: BOC_2026.id, fy: 2027, linesMinusTotal: 20_000 },
];

const totalOfTable = (t: BudgetTable, basis: string): BudgetTotal => ({
  measure: t.measure,
  scope: t.scope,
  basisKey: t.basisKey,
  basis,
  value: t.total,
});

function snapshot(
  ctx: PlaceContext,
  c: CycleSpec,
  e: Edition,
  stage: "proposed" | "adopted",
  fy: number,
): BudgetSnapshot {
  const id = `fy${fy}-${stage}`;
  const exec = summaryOf(ctx, e.exec, "Executive Branch");
  const col = columnIndex(exec.columns, fy, e.word);
  const columnLabel = exec.columns.labels[col] ?? "";
  const tables: BudgetTable[] = [];
  const totals: BudgetTotal[] = [];
  if (e.commonwealth) {
    const cw = summaryOf(ctx, e.commonwealth, "Commonwealth of Kentucky");
    const cwCol = columnIndex(cw.columns, fy, e.word);
    const unit = summaryTable(ctx, e.commonwealth, cw, "unit", cwCol, "commonwealth", id);
    tables.push(unit);
    tables.push(summaryTable(ctx, e.commonwealth, cw, "fund", cwCol, "commonwealth", id));
    tables.push(summaryTable(ctx, e.commonwealth, cw, "class", cwCol, "commonwealth", id));
    totals.push(totalOfTable(unit, BASIS.commonwealth));
  }
  const unit = summaryTable(ctx, e.exec, exec, "unit", col, "executive", id);
  tables.push(unit);
  tables.push(summaryTable(ctx, e.exec, exec, "fund", col, "executive", id));
  tables.push(summaryTable(ctx, e.exec, exec, "class", col, "executive", id));
  totals.push(totalOfTable(unit, BASIS.executive));
  const gf = gfSummary(ctx, e.gf, fy, e.word, id);
  tables.push(gf.table);
  totals.push(totalOfTable(gf.table, BASIS.gf), gf.revenue);
  const extraNotes: string[] = [];
  if (e.revenue) {
    const r = revenueBySource(ctx, e.revenue, fy, stage, id);
    const sum = r.table.lines.reduce((acc, l) => acc + l.amount, 0);
    const known = UNBALANCED_REVENUE.find((u) => u.doc === e.revenue?.doc.id && u.fy === fy);
    if (known) {
      if (sum - r.table.total.amount !== known.linesMinusTotal)
        throw new Error(`${id}: the known revenue mismatch is no longer ${known.linesMinusTotal}`);
      extraNotes.push(
        `Revenue by source is not recorded for this year: in "${r.table.total.receipt.table}" (${e.revenue.doc.title}, ${r.table.total.receipt.pageLabel}) the FY${String(fy).slice(2)} sources add up to $${sum.toLocaleString("en-US")} while the printed total is $${r.table.total.amount.toLocaleString("en-US")}. The General Fund Summary's official revenue estimate is recorded.`,
      );
    } else {
      tables.push(r.table);
      totals.push(r.total);
    }
  }
  return {
    id,
    fiscalYear: fy,
    stage,
    stageLabel: e.stageLabel,
    role: c.cadence === "biennial" ? "biennium_year" : "budget_year",
    columnLabel,
    totals,
    tables,
    notes: [
      ...e.notes(fy),
      e.commonwealth
        ? "Spending by unit is read twice: by branch from the Commonwealth of Kentucky summary (all three branches) and by cabinet from the Executive Branch summary. Each has its own basis; they are not added."
        : "Spending by cabinet is the Executive Branch summary's; the Governor's book prints no all-branch summary of all funds. The Legislative and Judicial Branches appear in the General Fund table.",
      "Positions are not recorded: OSBD's summaries print no statewide count of positions.",
      ...extraNotes,
      ...(e.revenue
        ? []
        : [
            'Revenue by source is not recorded for this edition: its revenue estimate tables are not in the layout the approved alias covers (the Budget in Brief\'s "General Fund / Official Revenue Estimate" table of the 2022-2024 Executive Budget and later editions).',
          ]),
    ],
  };
}

function events(ctx: PlaceContext, c: CycleSpec): BudgetEvent[] {
  const text = ctx.htmlText(c.record.id);
  return c.events.map((e) => {
    if (e.pdf)
      return quotedEvent(ctx, {
        kind: e.kind,
        date: e.date,
        label: e.label,
        status: "held",
        receipt: {
          doc: e.pdf.doc.id,
          page: e.pdf.page,
          pageLabel: folioOf(ctx, e.pdf.doc.id, e.pdf.page),
          table: e.pdf.doc.title,
          row: null,
          column: null,
          quote: e.pdf.quote,
        },
      });
    if (!e.action) throw new Error(`${c.cycle}: event "${e.label}" has no source`);
    return quotedEvent(ctx, {
      kind: e.kind,
      date: e.date,
      label: e.label,
      status: "held",
      receipt: {
        doc: c.record.id,
        page: null,
        pageLabel: `${c.bill} bill record, actions of ${e.date}`,
        table: `${c.bill} bill history`,
        row: null,
        column: null,
        quote: recordQuote(text, e.date, e.action, e.nth),
      },
    });
  });
}

/**
 * 2026: the vetoes that stood are out of OSBD's figures. SB 197 Section 68 appropriated $300,000 to
 * the Legislative Research Commission for FY 2027 and its veto was not overridden (the act prints
 * it struck out); the enacted Legislative Branch expenditures equal HB 503's total, without it.
 */
function vetoCheck2026(ctx: PlaceContext, adopted: BudgetSnapshot): string {
  const struck = ctx.pageText(BILLS_2026.id, 213).replace(/\s+/g, " ");
  // The struck-out text opens "**[" followed by a private-use mark the PDF prints before it.
  if (
    !/\*\*\[\S?Section 68\. There is hereby appropriated General Fund moneys in the amount of \$300,000 in fiscal year 2026-2027 from the Budget Reserve Trust Fund Account established in KRS 48\.705 to the Legislative Research Commission budget unit/.test(
      struck,
    )
  )
    throw new Error("2026 veto check: SB 197 Section 68 is not printed struck out on page 213");
  const hb503 = ctx.pageText(BILLS_2026.id, 220).split("\n");
  const at = hb503.findIndex((l) => l.includes("TOTAL - LEGISLATIVE BRANCH BUDGET"));
  const totalLine = hb503.slice(at).find((l) => /^\s*TOTAL\s+[\d,]+\s+[\d,]+\s*$/.test(l));
  const figure = totalLine?.trim().split(/\s+/)[1];
  if (at < 0 || !figure)
    throw new Error("2026 veto check: HB 503's Legislative Branch total not found on page 220");
  const hb503Total = Number(figure.replace(/,/g, ""));
  const leg = adopted.tables
    .find((t) => t.id.endsWith("commonwealth-unit"))
    ?.lines.find((l) => l.original === "Legislative Branch");
  if (!leg || leg.amount !== hb503Total)
    throw new Error(
      `2026 veto check: Legislative Branch FY 2027 ${leg?.amount} is not HB 503's total ${hb503Total}`,
    );
  return `Veto check: the Legislative Branch's enacted FY 2027 expenditures ($${hb503Total.toLocaleString("en-US")}, Commonwealth of Kentucky summary) equal HB 503's TOTAL - LEGISLATIVE BRANCH BUDGET for 2026-27 (Appropriations and Revenue Bills, ${folioOf(ctx, BILLS_2026.id, 220)}) and leave out the $300,000 that SB 197 Section 68 appropriated to the Legislative Research Commission, whose veto was not overridden (printed struck out, ${folioOf(ctx, BILLS_2026.id, 213)}).`;
}

function cycle(ctx: PlaceContext, c: CycleSpec): CycleDraft {
  const proposedYears = c.proposed.years ?? c.years;
  const snapshots: BudgetSnapshot[] = [];
  for (const fy of c.years) {
    if (proposedYears.includes(fy)) snapshots.push(snapshot(ctx, c, c.proposed, "proposed", fy));
    snapshots.push(snapshot(ctx, c, c.adopted, "adopted", fy));
  }
  const notes = [...c.notes];
  if (c.cycle === "fy2027-2028") {
    const adopted2027 = snapshots.find((s) => s.id === "fy2027-adopted");
    if (!adopted2027) throw new Error("no FY 2027 adopted snapshot");
    notes.push(vetoCheck2026(ctx, adopted2027));
  }
  return {
    cycle: c.cycle,
    cycleLabel: c.cycleLabel,
    cadence: c.cadence,
    events: events(ctx, c),
    snapshots,
    notes: [
      ...notes,
      "Each snapshot records, from the column of its own year: spending of all funds by unit, fund source and class (the Executive Branch summary, and for the enacted budget also the Commonwealth of Kentucky summary of all three branches), General Fund appropriations by branch (General Fund Summary), and the official General Fund revenue estimate. Revised, actual and requested columns are not read.",
    ],
  };
}

export const KENTUCKY: PlaceBudgetSpec = {
  placeId: "21",
  placeName: "Kentucky",
  fiscalYearStartMonth: 7,
  // pdfplumber spaces the leading digits of the 2022-2024 Executive Budget's revenue estimate in
  // millions ("9 12.0" for 912.0, where the next column follows closely); those rows are confirmed
  // by the exact pdftotext -raw re-read of the same row instead.
  secondReadingAlternates: [
    {
      doc: EXEC_2022.id,
      table: "General Fund Official Revenue Estimate FY2022 - FY2024 (Millions of Dollars)",
      method: "pdftotext-raw",
      reason:
        'pdfplumber spaces the leading digits of some figures in the 2022-2024 Executive Budget\'s General Fund revenue estimate in millions ("9 12.0" for 912.0)',
    },
  ],
  documents: [
    BOC_2026,
    BILLS_2026,
    EXEC_2026,
    EXEC_2026_V1,
    REC_2026,
    BOC_2024,
    EXEC_2024,
    EXEC_2024_V1,
    REC_2024,
    BOC_2022,
    EXEC_2022,
    EXEC_2022_V1,
    REC_2022,
    BOC_2021,
    EXEC_2021_V1,
    REC_2021,
    BOC_2020,
    EXEC_2020,
    REC_2020,
    BOC_2018,
    EXEC_2018,
    REC_2018,
  ],
  cycles: (ctx) => CYCLES.map((c) => cycle(ctx, c)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2023-2024",
        snapshot: "fy2024-adopted",
        differences: [
          "Plan versus spending: the budget was enacted in April 2022, and later sessions amended it; Census counts what was spent in fiscal 2024.",
          "The budget figure is the Commonwealth of Kentucky summary's total expenditures from all funds, which include spending of balances carried forward and can count money one fund pays another (charges between agencies) in both funds; Census counts each dollar once.",
          "Insurance trust spending (unemployment compensation, retirement benefits) is outside Census general expenditure; where the budget's funds carry it, it is in the budget figure.",
          "Spending the budget does not appropriate is in Census's spending and not in the budget, and capital financed by bonds can fall in different years in the two.",
        ],
      },
    ],
    unavailable: null,
  },
};
