// City of San Diego (0666000). The fiscal year runs July 1 to June 30 and is named for the year it
// ends: FY 2027 is July 1, 2026 to June 30, 2027. By April 15 the Mayor releases the budget the
// Charter calls the proposed budget (Article VII, Section 69): the "Proposed Budget" to FY 2025,
// the "Draft Budget" from FY 2026. The Independent Budget Analyst reports on it, the Mayor issues a
// May Revision, the City Council (or its Budget Review Committee) reviews it in May, approves the
// budget with its modifications in June, the Mayor may veto line items and the Council override
// them, and the Council then adopts the Appropriation Ordinance, which makes the Adopted Budget law.
//
// Source: the Department of Finance's budget books on sandiego.gov, each one PDF holding Volumes I
// to III. Read with ./books.ts, from Volume I:
// - Table 1, Change in Total City Expenditures by Fund Type/Program (whole dollars): the five
//   operating fund types and the Capital Improvements Program (CIP), the book's headline total;
// - Schedule I, General Fund expenditures and revenues by department;
// - Schedule II, operating expenditures and revenues by fund (every operating fund, without the
//   CIP);
// - Schedules III and IV, budgeted FTE positions, General Fund by department and all funds by fund;
// - the General Fund Revenues section's Table 2, General Fund revenue by category (in millions).
// Dates come from the "Budget Process" pages of each Adopted Budget, which say what happened.
//
// The stage comes from the book's edition (`editionStage` in ./books.ts), which the footer of every
// page read must name: "Fiscal Year 2027 Draft Budget" is the proposal, "Fiscal Year 2027 Adopted
// Budget" the adopted budget. Columns are recorded with the edition, both printed on the page
// ("Fiscal Year 2027 Draft Budget: FY 2027 Draft Budget"); ./aliases.ts reads the Draft Budget's
// columns as proposed.
//
// Not recorded, and why:
// - Proposed budgets for FY 2021 and FY 2023 to FY 2026: sandiego.gov keeps the current Draft
//   Budget (pb_full.pdf, FY 2027) and the FY 2022 Proposed Budget (fy22pb_full.pdf) and no other
//   proposed book from those years (the guessed paths answer 404; the budget pages link only the
//   adopted books). The open data portal's operating budget dataset
//   (seshat.datasd.org/operating_budget/budget_operating_datasd.csv) has proposed rows for FY 2024
//   and FY 2025, but it is a CSV of account-level rows with no printed totals (a format the schema
//   does not take, and every total would be this pipeline's own sum), so it is not read.
// - The FY 2027 May Revision: a memorandum listing changes to the Draft Budget, not a budget with
//   its own totals by fund or department.
// - The Capital Improvements Program by fund (Schedule II, Capital Expenditures by Fund) and
//   Schedules V to VIII: the CIP is in the Table 1 total; the rest is detail.
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent, totalOf } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  budgetColumn,
  editionStage,
  pageLabelOf,
  scheduleTable,
  type BookTableMeta,
  type FooterMisprint,
  type ScheduleSpec,
} from "./books.ts";
import { matchGroup } from "../../../shared/must.ts";

const FINANCE = "City of San Diego Department of Finance";
const TERMS =
  "Public record published by the City of San Diego on sandiego.gov; no license stated, reused as a public record with attribution";
const FILES = "https://www.sandiego.gov/sites/default/files/";

/** Where each table is printed in a book: PDF page indexes. */
interface BookPages {
  t1: number;
  gfRevenue: number;
  s1Revenue: number[];
  s1Spending: number[];
  s2Revenue: number[];
  s2Spending: number[];
  s3: number[];
  s4: number[];
}

interface Book {
  /** The edition as the book's footer names it. */
  edition: string;
  url: string;
  pages: BookPages;
  /** Pages whose footer names another edition (checked: their column headers name this one). */
  misprints?: FooterMisprint[];
}

const BOOKS: Book[] = [
  {
    edition: "Fiscal Year 2027 Adopted Budget",
    url: `${FILES}2026-08/fy27ab_full.pdf`,
    pages: {
      t1: 31,
      gfRevenue: 66,
      s1Revenue: [129],
      s1Spending: [130],
      s2Revenue: [131, 132],
      s2Spending: [133, 134],
      s3: [139],
      s4: [140],
    },
  },
  {
    // The Draft Budget page links the current year's book at a fixed path (pb_full.pdf), which
    // the next Draft Budget will replace; the manifest keeps the sha256 of the copy read.
    edition: "Fiscal Year 2027 Draft Budget",
    url: `${FILES}pb_full.pdf`,
    pages: {
      t1: 33,
      gfRevenue: 66,
      s1Revenue: [132],
      s1Spending: [133],
      s2Revenue: [134, 135, 136],
      s2Spending: [137, 138, 139],
      s3: [145],
      s4: [146, 147],
    },
  },
  {
    edition: "Fiscal Year 2026 Adopted Budget",
    url: `${FILES}2025-08/fy26ab_full.pdf`,
    pages: {
      t1: 37,
      gfRevenue: 74,
      s1Revenue: [159],
      s1Spending: [160],
      s2Revenue: [161, 162, 163],
      s2Spending: [164, 165, 166],
      s3: [172, 173],
      s4: [174, 175],
    },
  },
  {
    edition: "Fiscal Year 2025 Adopted Budget",
    url: `${FILES}2024-08/fy25ab_full.pdf`,
    pages: {
      t1: 51,
      gfRevenue: 90,
      s1Revenue: [184],
      s1Spending: [185],
      s2Revenue: [186, 187, 188],
      s2Spending: [189, 190, 191],
      s3: [197, 198],
      s4: [199, 200],
    },
  },
  {
    edition: "Fiscal Year 2024 Adopted Budget",
    url: `${FILES}fy24ab_full.pdf`,
    pages: {
      t1: 51,
      gfRevenue: 88,
      s1Revenue: [175],
      s1Spending: [176],
      s2Revenue: [177, 178, 179],
      s2Spending: [180, 181, 182],
      s3: [188],
      s4: [189],
    },
  },
  {
    edition: "Fiscal Year 2023 Adopted Budget",
    url: `${FILES}fy23ab_full.pdf`,
    pages: {
      t1: 47,
      gfRevenue: 82,
      s1Revenue: [175, 176],
      s1Spending: [177, 178],
      s2Revenue: [179, 180, 181],
      s2Spending: [182, 183, 184],
      s3: [190, 191],
      s4: [192, 193],
    },
  },
  {
    edition: "Fiscal Year 2022 Adopted Budget",
    url: `${FILES}fy22ab_full.pdf`,
    misprints: [
      {
        // Schedules I to IV of the FY 2022 Adopted Budget keep the Proposed Budget's footer, but
        // their column headers read "FY 2022 Adopted Budget" and their figures are the adopted
        // ones: they agree with Table 1 (page 45, footer "Adopted"), not with the Proposed Budget.
        pages: [169, 170, 171, 172, 173, 174, 175, 176, 177, 178, 184, 185, 186, 187],
        footer: "Fiscal Year 2022 Proposed Budget",
        reason:
          'Schedules I to IV of the FY 2022 Adopted Budget (printed pages 150 to 168) carry the footer "Fiscal Year 2022 Proposed Budget", left over from the proposed book; their column headers read "FY 2022 Adopted Budget" and their figures agree with the adopted Table 1, not with the Proposed Budget.',
      },
    ],
    pages: {
      t1: 45,
      gfRevenue: 84,
      s1Revenue: [169, 170],
      s1Spending: [171, 172],
      s2Revenue: [173, 174, 175],
      s2Spending: [176, 177, 178],
      s3: [184, 185],
      s4: [186, 187],
    },
  },
  {
    edition: "Fiscal Year 2022 Proposed Budget",
    url: `${FILES}fy22pb_full.pdf`,
    pages: {
      t1: 45,
      gfRevenue: 82,
      s1Revenue: [157, 158],
      s1Spending: [159, 160],
      s2Revenue: [161, 162, 163],
      s2Spending: [164, 165, 166],
      s3: [172, 173],
      s4: [174, 175],
    },
  },
  {
    edition: "Fiscal Year 2021 Adopted Budget",
    url: `${FILES}fy21ab_full.pdf`,
    pages: {
      t1: 47,
      gfRevenue: 82,
      s1Revenue: [165, 166],
      s1Spending: [167, 168],
      s2Revenue: [169, 170, 171],
      s2Spending: [172, 173, 174],
      s3: [180, 181],
      s4: [182, 183],
    },
  },
];

const bookOf = (b: Book) => editionStage(b.edition);
const docId = (b: Book) => `fy${bookOf(b).fiscalYear}-${bookOf(b).stage}`;

const DOCUMENTS: DocumentSpec[] = BOOKS.map((b) => ({
  id: docId(b),
  title: `${b.edition} (Volumes 1 to 3)`,
  publisher: FINANCE,
  url: b.url,
  format: "pdf" as const,
  file: `${docId(b)}.pdf`,
  coversYear: bookOf(b).fiscalYear,
  terms: TERMS,
}));

// ---- the tables ----

/** The fund-type headings Schedules II and IV group their funds under. */
const FUND_TYPES =
  "General Fund|Special Revenue Funds|Capital Projects? Funds|Enterprise Funds|Internal Service Funds|Other Funds";
const HEADINGS = new RegExp(`^(${FUND_TYPES})$`);
const SUBTOTAL = new RegExp(`^((${FUND_TYPES}) Total|Total (${FUND_TYPES}))$`);

/** The last line of a schedule's column header: "Department  Actuals  Budget  Budget". */
const SCHEDULE_HEADER = /^\s*(Department|Fund Type\/Title)\s+.*Budget\s*$/;

const SPECS = {
  t1: (doc: string, p: BookPages): ScheduleSpec => ({
    doc,
    pages: [p.t1],
    title: /^\s*Table 1\s*[-–:]\s*Change in Total City Expenditures/,
    header: /^\s*Fund Type\s+.*Change\s*$/,
    end: /^Total$/,
    columns: 5,
  }),
  gfRevenue: (doc: string, p: BookPages): ScheduleSpec => ({
    doc,
    pages: [p.gfRevenue],
    title: /^\s*Table 2\s*[-–:]\s*Fiscal Year \d{4} General Fund Revenues \(in millions\)/,
    header: /^\s*Revenue Category\s+/,
    end: /^Total$/,
    columns: 6,
  }),
  s1Revenue: (doc: string, p: BookPages): ScheduleSpec => ({
    doc,
    pages: p.s1Revenue,
    title: /^\s*Schedule I\s*[-–]\s*Summary of General Fund Revenues by Department\s*$/,
    header: SCHEDULE_HEADER,
    end: /^Total General Fund Revenues$/,
    columns: 3,
  }),
  s1Spending: (doc: string, p: BookPages): ScheduleSpec => ({
    doc,
    pages: p.s1Spending,
    title: /^\s*Schedule I\s*[-–]\s*Summary of General Fund Expenditures by Department\s*$/,
    header: SCHEDULE_HEADER,
    end: /^Total General Fund Expenditures$/,
    columns: 3,
  }),
  s2Revenue: (doc: string, p: BookPages): ScheduleSpec => ({
    doc,
    pages: p.s2Revenue,
    title: /^\s*Schedule II\s*[-–]\s*Summary of Revenues by Fund\s*$/,
    header: SCHEDULE_HEADER,
    end: /^(Combined Revenues Total|Total Combined Budget Revenues)$/,
    columns: 3,
    headings: HEADINGS,
  }),
  s2Spending: (doc: string, p: BookPages): ScheduleSpec => ({
    doc,
    pages: p.s2Spending,
    title: /^\s*Schedule II\s*[-–]\s*Summary of Operating Expenditures by Fund\s*$/,
    header: SCHEDULE_HEADER,
    end: /^(Combined Operating Expenditures Total|Total Combined Budget Expenditures)$/,
    columns: 3,
    headings: HEADINGS,
  }),
  s3: (doc: string, p: BookPages): ScheduleSpec => ({
    doc,
    pages: p.s3,
    title:
      /^\s*Schedule III\s*[-–]\s*Summary of (Budgeted )?General Fund FTE( Positions)? by Department\s*$/,
    header: SCHEDULE_HEADER,
    end: /^Total (General Fund Budgeted FTE|Budget FTE Positions)$/,
    columns: 3,
  }),
  s4: (doc: string, p: BookPages): ScheduleSpec => ({
    doc,
    pages: p.s4,
    title: /^\s*Schedule IV\s*[-–]\s*Summary of (Budgeted )?FTE( Positions)? by Fund\s*$/,
    header: SCHEDULE_HEADER,
    end: /^Total Budget(ed)? FTE Positions$/,
    columns: 3,
    headings: HEADINGS,
  }),
} as const;

const BASIS_KEY = {
  spendingAll: "operating-and-cip",
  spendingOperating: "operating-funds",
  spendingGeneral: "general-fund",
  revenueAll: "operating-funds-revenue",
  revenueGeneral: "general-fund-revenue",
  positionsAll: "budgeted-fte-all-funds",
  positionsGeneral: "budgeted-fte-general-fund",
} as const;

const BASIS = {
  spendingAll:
    "Total City expenditures as Table 1 counts them: the five operating fund types (General, Special Revenue, Capital Project, Enterprise and Internal Service Funds) and the year's Capital Improvements Program (CIP) budget. Transfers between funds and internal service charges are counted in the fund that pays and again in the fund that spends; the Water and Sewer utilities and the Airports are included.",
  spendingOperating:
    "Combined operating expenditures of every operating fund (Schedule II): the General, Special Revenue, Capital Project, Enterprise and Internal Service Funds, without the Capital Improvements Program. Transfers between funds and internal service charges are counted in the fund that pays and again in the fund that spends.",
  spendingGeneral:
    "General Fund expenditures by department (Schedule I), including Citywide Program Expenditures and the General Fund's transfers out.",
  revenueAll:
    "Budgeted revenue estimate of every operating fund (Schedule II, Summary of Revenues by Fund): taxes, fees, charges, intergovernmental revenue, interest and transfers in, counted in each fund that receives them, so a transfer between funds is counted again. Fund balance used to balance a fund is not revenue and is not included. An estimate, not actual collections.",
  revenueGeneral:
    "Budgeted revenue estimate of the General Fund (Schedule I, Summary of General Fund Revenues by Department; Table 2 by category, in millions), including transfers in from other funds. An estimate, not actual collections.",
  positionsAll:
    "Budgeted full-time equivalent (FTE) positions in every fund (Schedule IV), including the City Employees' Retirement System Fund.",
  positionsGeneral:
    "Budgeted full-time equivalent (FTE) positions in the General Fund (Schedule III).",
} as const;

const est = (printed: string) => `Budgeted revenue estimate (${printed})`;

function agree(a: number, b: number, what: string): void {
  if (a !== b) throw new Error(`${what}: ${a} is not ${b}`);
}

function lineAmount(t: BudgetTable, name: RegExp): number {
  const found = t.lines.filter((l) => name.test(l.original));
  if (found.length !== 1 || !found[0]) throw new Error(`${t.id}: no single line ${name}`);
  return found[0].amount;
}

function snapshotOf(ctx: PlaceContext, b: Book): BudgetSnapshot {
  const { stage, fiscalYear } = bookOf(b);
  const doc = docId(b);
  const word = matchGroup(/ (Adopted|Proposed|Draft) Budget$/, b.edition, 1);
  const spec = (k: keyof typeof SPECS) => SPECS[k](doc, b.pages);
  const table = (
    k: keyof typeof SPECS,
    m: Omit<BookTableMeta, "column" | "index"> & { index?: number },
  ): BudgetTable =>
    scheduleTable(ctx, spec(k), {
      ...m,
      index: m.index ?? 2,
      column: budgetColumn(ctx, spec(k), b.edition, b.misprints),
    });

  const t1 = table("t1", {
    id: "spending-all-funds-by-fund-type",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: BASIS_KEY.spendingAll,
    precision: 1,
    title: "Table 1 - Change in Total City Expenditures by Fund Type/Program",
  });
  const s2Spending = table("s2Spending", {
    id: "spending-all-funds-by-fund",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: BASIS_KEY.spendingOperating,
    precision: 1,
    title: "Schedule II - Summary of Operating Expenditures by Fund",
    subtotal: SUBTOTAL,
  });
  const s1Spending = table("s1Spending", {
    id: "spending-general-fund-by-department",
    measure: "spending",
    scope: "general_fund",
    dimension: "department",
    basisKey: BASIS_KEY.spendingGeneral,
    precision: 1,
    title: "Schedule I - Summary of General Fund Expenditures by Department",
  });
  const s2Revenue = table("s2Revenue", {
    id: "revenue-all-funds-by-fund",
    measure: "revenue",
    scope: "all_funds",
    dimension: "fund",
    basisKey: BASIS_KEY.revenueAll,
    precision: 1,
    title: est("Schedule II - Summary of Revenues by Fund"),
    subtotal: SUBTOTAL,
  });
  const s1Revenue = table("s1Revenue", {
    id: "revenue-general-fund-by-department",
    measure: "revenue",
    scope: "general_fund",
    dimension: "department",
    basisKey: BASIS_KEY.revenueGeneral,
    precision: 1,
    title: est("Schedule I - Summary of General Fund Revenues by Department"),
  });
  const gfRevenue = table("gfRevenue", {
    id: "revenue-general-fund-by-category",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: BASIS_KEY.revenueGeneral,
    precision: 1_000_000,
    scale: 1_000_000,
    title: est(`Table 2 - Fiscal Year ${fiscalYear} General Fund Revenues (in millions)`),
  });
  const s3 = table("s3", {
    id: "positions-general-fund-by-department",
    measure: "positions",
    scope: "general_fund",
    dimension: "department",
    basisKey: BASIS_KEY.positionsGeneral,
    precision: 0.01,
    title: "Schedule III - Summary of General Fund FTE Positions by Department",
  });
  const s4 = table("s4", {
    id: "positions-all-funds-by-fund",
    measure: "positions",
    scope: "all_funds",
    dimension: "fund",
    basisKey: BASIS_KEY.positionsAll,
    precision: 0.01,
    title: "Schedule IV - Summary of FTE Positions by Fund",
    subtotal: SUBTOTAL,
  });

  // The tables print the same figures in several places; requiring them to agree confirms each
  // was read from the budget year's column of the right table.
  const where = doc;
  agree(
    lineAmount(t1, /^General Fund$/),
    s1Spending.total.amount,
    `${where}: Table 1 General Fund`,
  );
  agree(
    t1.total.amount - lineAmount(t1, /^Capital Improvements? Program$/),
    s2Spending.total.amount,
    `${where}: Table 1 total less the CIP against Schedule II operating expenditures`,
  );
  agree(
    lineAmount(s2Spending, /^General Fund$/),
    s1Spending.total.amount,
    `${where}: Schedule II General Fund`,
  );
  agree(
    lineAmount(s2Revenue, /^General Fund$/),
    s1Revenue.total.amount,
    `${where}: Schedule II General Fund revenue`,
  );
  agree(
    lineAmount(s4, /^General Fund$/),
    s3.total.amount,
    `${where}: Schedule IV General Fund FTE`,
  );

  const totals: BudgetTotal[] = [
    totalOf(t1, BASIS.spendingAll),
    totalOf(s2Spending, BASIS.spendingOperating),
    totalOf(s1Spending, BASIS.spendingGeneral),
    totalOf(s2Revenue, BASIS.revenueAll),
    totalOf(s1Revenue, BASIS.revenueGeneral),
    totalOf(s4, BASIS.positionsAll),
    totalOf(s3, BASIS.positionsGeneral),
  ];
  const notes = [
    `Read from the ${b.edition}, Volume I (Table 1, the General Fund Revenues section's Table 2 and Schedules I to IV), ${pageLabelOf(ctx, doc, b.pages.t1)} onward.`,
    "Revenue figures are budgeted revenue estimates, not collections.",
    ...(b.misprints ?? []).map((m) => m.reason),
  ];
  if (word === "Draft")
    notes.push(
      "The City calls the Mayor's proposed budget the Draft Budget from FY 2026 (the Proposed Budget before): the budget the Mayor releases by April 15 under Charter Article VII, Section 69, before the City Council acts.",
    );
  return {
    id: `fy${fiscalYear}-${stage}`,
    fiscalYear,
    stage,
    stageLabel: word === "Adopted" ? "Adopted Budget" : `${word} Budget`,
    role: "budget_year",
    columnLabel: t1.total.receipt.column as string,
    totals,
    tables: [t1, s2Spending, s1Spending, s2Revenue, s1Revenue, gfRevenue, s4, s3],
    notes,
  };
}

// ---- the dates ----

interface EventSpec {
  kind: BudgetEvent["kind"];
  date: string;
  label: string;
  page: number;
  quote: string;
}

/** The steps each Adopted Budget's "Budget Process" pages say happened. */
const EVENTS: Record<number, EventSpec[]> = {
  2027: [
    {
      kind: "proposed_released",
      date: "2026-04-15",
      label: "Mayor releases the Fiscal Year 2027 Draft Budget",
      page: 29,
      quote: "The Mayor released the Fiscal Year 2027 Draft Budget to the public on April 15, 2026",
    },
    {
      kind: "hearing",
      date: "2026-05-18",
      label: "City Council reviews the Mayor's May Revision",
      page: 29,
      quote:
        "On May 18, 2026, City Council reviewed the Mayor’s May Revision to the Fiscal Year 2027 Draft Budget",
    },
    {
      kind: "floor_vote",
      date: "2026-06-09",
      label: "City Council approves the budget with modifications",
      page: 29,
      quote: "On June 9, 2026, City Council approved the Fiscal Year",
    },
    {
      kind: "adopted",
      date: "2026-06-23",
      label: "City Council adopts the Appropriation Ordinance",
      page: 29,
      quote:
        "On June 23, 2026, City Council adopted the Appropriation Ordinance, codifying the Fiscal Year 2027 Adopted Budget into law",
    },
  ],
  2026: [
    {
      kind: "proposed_released",
      date: "2025-04-15",
      label: "Mayor releases the Fiscal Year 2026 Draft Budget",
      page: 33,
      quote: "The Mayor released the Fiscal Year 2026 Draft Budget to the public on April 15, 2025",
    },
    {
      kind: "hearing",
      date: "2025-05-19",
      label: "City Council reviews the Mayor's May Revision",
      page: 34,
      quote:
        "On May 19, 2025, City Council reviewed the Mayor’s May Revision to the Fiscal Year 2026 Draft Budget",
    },
    {
      kind: "floor_vote",
      date: "2025-06-10",
      label: "City Council approves the budget with modifications",
      page: 34,
      quote:
        "On June 10, 2025, City Council approved the Fiscal Year 2026 Adopted Budget with modiﬁcations",
    },
    {
      kind: "floor_vote",
      date: "2025-06-23",
      label: "City Council overrides several of the Mayor's line-item vetoes",
      page: 34,
      quote:
        "On June 23, 2025, several of the Mayor's line-item vetoes to the Council-approved Fiscal Year 2026 Budget were over-ridden",
    },
    {
      kind: "adopted",
      date: "2025-06-30",
      label: "City Council adopts the Appropriation Ordinance",
      page: 34,
      quote: "On June 30, 2025, City Council adopted the Appropriation Ordinance",
    },
  ],
  2025: [
    {
      kind: "proposed_released",
      date: "2024-04-12",
      label: "Mayor releases the Fiscal Year 2025 Proposed Budget",
      page: 46,
      quote:
        "The Mayor released the Fiscal Year 2025 Proposed Budget to the public on April 12, 2024",
    },
  ],
  2024: [
    {
      kind: "proposed_released",
      date: "2023-04-14",
      label: "Mayor releases the Fiscal Year 2024 Proposed Budget",
      page: 46,
      quote:
        "The Mayor released the Fiscal Year 2024 Proposed Budget to the public on April 14, 2023",
    },
    {
      kind: "hearing",
      date: "2023-05-18",
      label: "Budget Review Committee reviews the Mayor's May Revision",
      page: 47,
      quote: "On May 18, 2023, the Budget Review Committee reviewed the Mayor’s May Revision",
    },
    {
      kind: "floor_vote",
      date: "2023-06-12",
      label: "City Council approves the budget with modifications",
      page: 47,
      quote:
        "On June 12, 2023, the City Council approved the Fiscal Year 2024 Budget, with modifications",
    },
    {
      kind: "adopted",
      date: "2023-06-27",
      label: "City Council adopts the Appropriation Ordinance",
      page: 47,
      quote:
        "On June 27, 2023, the Appropriation Ordinance was presented to, and adopted by, the City Council",
    },
  ],
  2023: [
    {
      kind: "proposed_released",
      date: "2022-04-15",
      label: "Mayor releases the Fiscal Year 2023 Proposed Budget",
      page: 42,
      quote:
        "The Mayor released the Fiscal Year 2023 Proposed Budget to the public on April 15, 2022",
    },
    {
      kind: "hearing",
      date: "2022-05-19",
      label: "Budget Review Committee begins its review of the Mayor's May Revision",
      page: 43,
      quote:
        "On May 19, 2022, the Budget Review Committee began its review of the Mayor’s May Revision",
    },
    {
      kind: "floor_vote",
      date: "2022-06-13",
      label: "City Council approves the budget with modifications",
      page: 43,
      quote: "the City Council adopted the budget on June 13, 2022",
    },
    {
      kind: "adopted",
      date: "2022-06-28",
      label: "City Council adopts the Appropriation Ordinance",
      page: 43,
      quote:
        "On June 28, 2022, the Appropriation Ordinance was presented and adopted by the City Council",
    },
  ],
  2022: [
    {
      kind: "proposed_released",
      date: "2021-04-15",
      label: "Mayor releases the Fiscal Year 2022 Proposed Budget",
      page: 40,
      quote: "The Mayor released the Proposed Budget on April 15, 2021",
    },
    {
      kind: "hearing",
      date: "2021-05-20",
      label: "Budget Review Committee begins its review of the Mayor's May Revision",
      page: 41,
      quote:
        "On May 20, 2021, the Budget Review Committee began their review of the Mayor’s May Revision",
    },
    {
      kind: "adopted",
      date: "2021-06-29",
      label: "City Council adopts the Appropriation Ordinance",
      page: 41,
      quote:
        "On June 29, 2021, the Appropriation Ordinance was presented and adopted by the City Council",
    },
  ],
  2021: [
    {
      kind: "proposed_released",
      date: "2020-04-15",
      label: "Mayor releases the Fiscal Year 2021 Proposed Budget",
      page: 42,
      quote:
        "The Mayor released the Fiscal Year 2021 Proposed Budget to the public on April 15, 2020",
    },
    {
      kind: "hearing",
      date: "2020-05-21",
      label: "Budget Review Committee begins its review of the Mayor's May Revision",
      page: 43,
      quote:
        "On May 21, 2020, the Budget Review Committee began their review of the Mayor’s May Revision",
    },
    {
      kind: "adopted",
      date: "2020-06-30",
      label: "City Council adopts the Appropriation Ordinance",
      page: 43,
      quote:
        "On June 30, 2020, the Appropriation Ordinance was presented and adopted by the City Council",
    },
  ],
};

function eventsOf(ctx: PlaceContext, fiscalYear: number): BudgetEvent[] {
  const adopted = BOOKS.find(
    (b) => bookOf(b).fiscalYear === fiscalYear && bookOf(b).stage === "adopted",
  );
  if (!adopted) return [];
  const doc = docId(adopted);
  return (EVENTS[fiscalYear] ?? []).map((e) =>
    quotedEvent(ctx, {
      kind: e.kind,
      date: e.date,
      label: e.label,
      status: "held",
      receipt: {
        doc,
        page: e.page,
        pageLabel: pageLabelOf(ctx, doc, e.page),
        table: "Budget Process",
        row: null,
        column: null,
        quote: e.quote,
      },
    }),
  );
}

const YEAR_BOUNDS = ["July 1", "June 30"];

function cycleOf(ctx: PlaceContext, fiscalYear: number): CycleDraft {
  const books = BOOKS.filter((b) => bookOf(b).fiscalYear === fiscalYear);
  const snapshots = books
    .map((b) => snapshotOf(ctx, b))
    .sort((a, b) => (a.stage === b.stage ? 0 : a.stage === "proposed" ? -1 : 1));
  const notes: string[] = [];
  if (!snapshots.some((s) => s.stage === "proposed"))
    notes.push(
      `No proposed budget for FY ${fiscalYear}: sandiego.gov no longer publishes that year's Proposed or Draft Budget book (only the FY 2022 Proposed Budget and the current Draft Budget are posted).`,
    );
  if (fiscalYear === 2025)
    notes.push(
      "The FY 2025 Adopted Budget's Budget Process page describes the May and June 2024 steps (Budget Review Committee review, Council approval, Appropriation Ordinance) in the future tense, so their dates are not recorded as held.",
    );
  if (fiscalYear === 2026)
    notes.push(
      "The Mayor vetoed several line items of the Council-approved FY 2026 budget on June 18, 2025; the Council overrode several of the vetoes on June 23, 2025. The Adopted Budget's figures are the budget as finalized.",
    );
  return {
    cycle: `fy${fiscalYear}`,
    cycleLabel: `Fiscal year ${fiscalYear} (${YEAR_BOUNDS[0]}, ${fiscalYear - 1} to ${YEAR_BOUNDS[1]}, ${fiscalYear})`,
    cadence: "annual",
    events: eventsOf(ctx, fiscalYear),
    snapshots,
    notes,
  };
}

const YEARS = [...new Set(BOOKS.map((b) => bookOf(b).fiscalYear))].sort((a, b) => b - a);

export const SAN_DIEGO: PlaceBudgetSpec = {
  placeId: "0666000",
  placeName: "San Diego",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  secondReadingAlternates: [
    {
      doc: "fy2027-proposed",
      table: "Schedule IV - Summary of FTE Positions by Fund",
      method: "pdftotext-raw",
      reason:
        'On page 146 of the FY 2027 Draft Budget pdfplumber sets the first digit of nine FY 2027 FTE figures apart ("7 35.42" for 735.42); pdftotext -raw prints each of those rows whole.',
    },
  ],
  cycles: (ctx) => YEARS.map((y) => cycleOf(ctx, y)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "Utilities: the budget includes the Water Utility Operating Fund and the Sewer funds (Enterprise Funds); Census general expenditure leaves water supply out and counts sewerage.",
          "Transfers between funds and internal service charges: Table 1 counts them in the fund that pays and again in the fund that spends (Internal Service Funds are budgeted on top of the charges to departments); Census counts each dollar once.",
          "Capital: the budget counts the year's Capital Improvements Program appropriations; Census counts capital outlay spent in the year, including projects funded by bonds and appropriations of earlier years.",
          "Plan against spending: the budget is set before the year; Census counts what was spent, and departments leave part of their budgets unspent.",
          "Pensions: the budget counts the City's contribution to the City Employees' Retirement System; the retirement system's own benefit payments (an insurance trust) are outside Census general expenditure.",
        ],
      },
    ],
    unavailable: null,
  },
};
