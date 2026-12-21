// California (state government). Fiscal year July 1 to June 30, named for the year it ends. The
// budget is annual: the Governor proposes it by January 10 (the Governor's Budget), revises the
// proposal in mid-May (the May Revision), the Legislature must pass the budget bill by June 15,
// and the Governor signs the Budget Act before July 1. Later amendments to the Budget Act (budget
// bill juniors, early action packages) are not recorded.
//
// Figures come from the Department of Finance's eBudget site (ebudget.ca.gov):
//
// - The Governor's Budget and the enacted budget: DOF's summary schedules (./schedules.ts), each
//   printed "at 2026-27 Governor's Budget" in January and again "at 2026 Budget Act" with the
//   enacted budget. Schedule 9 gives spending by department, agency, fund and category; Schedule
//   8 revenues by source and category; Schedule 4 positions by agency; Schedule 1 the totals.
// - The May Revision: DOF publishes no summary schedules with it. eBudget's May Revision Budget
//   Detail page shows, for each agency, the January figure and the May Revision's change, and
//   adds them; its data (api/.../m/<year>/statistics/revised) is read here, and each May Revision
//   figure is that sum. The January figures are checked against the Governor's Budget Schedule 9.
// - Dates: eBudget's publication information for each version ("Released on January 09, 2026").
//
// DOF heads the budget year's column "Estimated 2026-27" (Schedule 4: "Proposed 2026-27*") in both
// the Governor's Budget and the Budget Act editions; only the schedule's title names the stage.
// Column labels here are the schedule title and the column header together, as both are printed:
// "SCHEDULE 9 AT 2026 BUDGET ACT: Estimated 2026-27 / Budget Total" (docs/budgets-requests.md).
// A snapshot's stage comes from the edition (editionStage in ./schedules.ts), never a header.
//
// All-funds spending is DOF's Budget Total of state funds plus federal funds, both printed for
// every department in Schedule 9. The May Revision data has no federal funds, so its all-funds
// figures are the Budget Total only, on their own basis, with a note saying so.
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetReceipt,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { quotedEvent, totalOf } from "../lib/build.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  readSchedule1,
  readSchedule4,
  readSchedule8,
  readSchedule9,
  editionStage,
  requireHeader,
  SCH4_POSITIONS,
  SCH8,
  SCH9,
  scheduleFigure,
  scheduleTitle,
  type Schedule9,
  type ScheduleRow,
} from "./schedules.ts";
import { firstItems, itemAt, must } from "../../../shared/must.ts";

const DOF = "California Department of Finance";
const TERMS =
  "Public record published by the State of California (Department of Finance, eBudget); no license stated, reused as a public record with attribution";
const EB = "https://ebudget.ca.gov";

/** Fiscal years ending 2022 to 2027 (2021-22 to 2026-27). */
const YEARS = [2027, 2026, 2025, 2024, 2023, 2022] as const;

/** "2026-27" for the year ending 2027. */
const label = (fy: number) => `${fy - 1}-${String(fy).slice(2)}`;
/** eBudget serves the current cycle under /budget/ and earlier ones under /publication/. */
const apiType = (fy: number) => (fy === 2027 ? "budget" : "publication");

type Edition = "gov" | "enacted";
const SCHEDULES = [1, 4, 8, 9] as const;

const docId = (edition: Edition, n: number, fy: number) => `${edition}-sch${n}-${fy}`;
const mrId = (fy: number) => `mr-detail-${fy}`;
const infoId = (pit: "p" | "m" | "e", fy: number) => `info-${pit}-${fy}`;

const SCHEDULE_NAMES: Record<(typeof SCHEDULES)[number], string> = {
  1: "General Budget Summary",
  4: "Position and Salary Cost Estimates",
  8: "Comparative Statement of Revenues",
  9: "Comparative Statement of Expenditures",
};

function documents(fy: number): DocumentSpec[] {
  const year = label(fy);
  const schedules = (["gov", "enacted"] as const).flatMap((edition) =>
    SCHEDULES.map((n): DocumentSpec => ({
      id: docId(edition, n, fy),
      title:
        edition === "gov"
          ? `Schedule ${n} at ${year} Governor's Budget: ${SCHEDULE_NAMES[n]}`
          : `Schedule ${n} at ${fy - 1} Budget Act: ${SCHEDULE_NAMES[n]} (enacted budget)`,
      publisher: DOF,
      url: `${EB}/${year}/pdf/${edition === "gov" ? "" : "Enacted/"}BudgetSummary/BS_SCH${n}.pdf`,
      format: "pdf",
      file: `${year}-${edition}-BS_SCH${n}.pdf`,
      coversYear: fy,
      terms: TERMS,
    })),
  );
  const api = `${EB}/api/${apiType(fy)}`;
  const info = (pit: "p" | "m" | "e", title: string): DocumentSpec => ({
    id: infoId(pit, fy),
    title: `eBudget publication information: ${year} ${title}`,
    publisher: DOF,
    url: `${api}/${pit}/${year}/appInfo`,
    format: "json",
    file: `${year}-${pit}-appInfo.json`,
    coversYear: fy,
    terms: TERMS,
  });
  return [
    ...schedules,
    {
      id: mrId(fy),
      title: `May Revision to the Governor's Budget ${year}: Budget Detail by state agency (eBudget data)`,
      publisher: DOF,
      url: `${api}/m/${year}/statistics/revised`,
      format: "json",
      file: `${year}-m-statistics-revised.json`,
      coversYear: fy,
      terms: TERMS,
    },
    info("p", "Governor's Budget"),
    info("m", "May Revision"),
    info("e", "Enacted Budget"),
  ];
}

const KEY = {
  allFunds: "state-and-federal-funds",
  total: "budget-total",
  general: "general-fund",
  revenue: "revenues-transfers-loans",
  special: "special-funds",
  positions: "schedule-4-positions",
} as const;

const BASIS = {
  allFunds:
    "State and federal funds: DOF's Budget Total (the General Fund, special funds and selected bond funds, which Schedule 1 calls the expenditure total) plus federal funds, both from Schedule 9, Comparative Statement of Expenditures. Other non-governmental cost funds and reimbursements are not in it",
  general:
    "General Fund expenditures (Schedule 1, General Budget Summary; Schedule 9 prints the same General Fund total)",
  revenue:
    'General Fund and special fund revenues, transfers and loans (Schedule 8 total, equal to the two funds\' "revenues and transfers" in Schedule 1). Transfers and loans between the General Fund and special funds offset across the two funds; federal funds and bond proceeds are not in it',
  generalRevenue: "General Fund revenues and transfers (Schedule 1, General Budget Summary)",
  specialRevenue: "Special fund revenues and transfers (Schedule 1, General Budget Summary)",
  positions:
    "Positions (personnel years) of every state agency, all funds, including the University of California and the California State University (Schedule 4, Position and Salary Cost Estimates)",
  mrTotal:
    "DOF's Budget Total: the General Fund, special funds and selected bond funds (eBudget's \"Total State Funds\"); federal funds, other non-governmental cost funds and reimbursements are not in it",
  mrGeneral: "General Fund expenditures",
} as const;

/** A schedule's figures are in thousands of dollars. */
const THOUSANDS = 1000;
const dollars = (figure: string) => Math.round(scheduleFigure(figure) * THOUSANDS);

/** The printed name without the "Totals," prefix or a footnote mark, tidied. */
function nameOf(printed: string): { name: string; key: string } {
  const bare = printed
    .replace(/^(TOTALS|Totals), ?/, "")
    .replace(/\s+\d\/$/, "")
    .trim();
  return normalizeLabel(bare);
}

interface Sheet {
  doc: string;
  title: string;
}

function cite(sheet: Sheet, row: ScheduleRow, table: string, column: string): BudgetCite {
  return {
    doc: sheet.doc,
    page: row.page,
    pageLabel: row.pageLabel,
    table,
    row: row.label,
    column,
  };
}

interface ScheduleTableSpec {
  id: string;
  measure: BudgetTable["measure"];
  scope: BudgetTable["scope"];
  dimension: BudgetTable["dimension"];
  basisKey: string;
  title: string;
  sheet: Sheet;
  rows: ScheduleRow[];
  total: ScheduleRow;
  column: number;
  columnLabel: string;
  /** Positions are printed to tenths; money in thousands. */
  positions?: boolean;
}

/** A table of schedule rows, one column; rows printing a dash or zero are left out. */
function scheduleTable(t: ScheduleTableSpec): BudgetTable {
  const amount = (row: ScheduleRow) => {
    const figure = itemAt(row.figures, t.column);
    return t.positions ? scheduleFigure(figure) : dollars(figure);
  };
  const lines: BudgetLine[] = t.rows
    .filter((row) => amount(row) !== 0)
    .map((row) => ({
      ...nameOf(row.label),
      original: row.label,
      amount: amount(row),
      receipt: cite(t.sheet, row, t.title, t.columnLabel),
    }));
  return {
    id: t.id,
    measure: t.measure,
    scope: t.scope,
    dimension: t.dimension,
    basisKey: t.basisKey,
    precision: t.positions ? 0.1 : THOUSANDS,
    title: t.title,
    total: { amount: amount(t.total), receipt: cite(t.sheet, t.total, t.title, t.columnLabel) },
    lines,
  };
}

/** The budget year's column in a schedule: schedule title, then the column header as printed. */
const column = (sheet: Sheet, year: string, sub: string) => `${sheet.title}: ${year} / ${sub}`;

const LABEL_NOTE = (fy: number) =>
  `DOF heads the budget year's column "Estimated ${label(fy)}" in Schedules 8 and 9 and "Proposed ${label(fy)}*" in Schedule 4, in the Governor's Budget and Budget Act editions alike; the schedule's title ("at ${label(fy)} Governor's Budget", "at ${fy - 1} Budget Act") says which version the figures are, so each column label here begins with it.`;

const UC_NOTE =
  "Schedule 4's footnote: beginning with the 2026-27 budget cycle, the University of California counts thousands of employees it previously left out of its full-time equivalents, so its positions are not comparable with earlier years.";

/** The Governor's Budget (proposed) or the enacted budget (adopted), from DOF's summary schedules. */
function scheduleSnapshot(
  ctx: PlaceContext,
  fy: number,
  edition: Edition,
): { snapshot: BudgetSnapshot; sch9: Schedule9; sheet9: Sheet } {
  const year = label(fy);
  const sheet = (n: number): Sheet => {
    const doc = docId(edition, n, fy);
    return { doc, title: scheduleTitle(ctx, doc) };
  };
  const [s1, s4, s8, s9] = firstItems([sheet(1), sheet(4), sheet(8), sheet(9)], 4);
  const expected =
    edition === "gov"
      ? new RegExp(`^SCHEDULE \\d+ AT ${year} GOVERNOR'S BUDGET$`)
      : new RegExp(`^SCHEDULE \\d+ AT ${fy - 1} BUDGET ACT$`);
  for (const s of [s1, s4, s8, s9])
    if (!expected.test(s.title)) throw new Error(`${s.doc}: unexpected title "${s.title}"`);
  // The stage is the edition's, read from the schedule titles; column headers never decide it.
  const stage = editionStage(s9.title);
  for (const s of [s1, s4, s8])
    if (editionStage(s.title) !== stage)
      throw new Error(`${s.doc}: another edition than ${s9.doc}`);
  if (stage !== (edition === "gov" ? "proposed" : "adopted"))
    throw new Error(`${s9.doc}: the ${edition} documents are the ${stage} edition`);
  requireHeader(ctx, s9.doc, new RegExp(`Estimated ${year}\\s*$`, "m"));
  requireHeader(ctx, s8.doc, new RegExp(`Estimated ${year}\\s*$`, "m"));
  requireHeader(ctx, s4.doc, /Actuals? Estimated Proposed Actuals? Estimated Proposed/);
  requireHeader(ctx, s4.doc, new RegExp(`${year}\\* ${fy - 3}-\\d{2}\\*`));

  const pages = (doc: string) =>
    Array.from({ length: ctx.doc(doc).document.pages ?? 0 }, (_, i) => i + 1);
  const sch9 = readSchedule9(ctx, s9.doc, pages(s9.doc));
  const sch8 = readSchedule8(ctx, s8.doc, pages(s8.doc));
  const sch4 = readSchedule4(ctx, s4.doc, 1);
  const sch1 = readSchedule1(ctx, s1.doc, year);

  const est = `Estimated ${year}`;
  const col9 = (sub: string) => column(s9, est, sub);
  const col8 = (sub: string) => column(s8, est, sub);
  const exp = "Comparative Statement of Expenditures";
  const rev = "Comparative Statement of Revenues";
  const all = { measure: "spending", scope: "all_funds", basisKey: KEY.allFunds } as const;
  const gf = { measure: "spending", scope: "general_fund", basisKey: KEY.general } as const;
  const allRev = { measure: "revenue", scope: "all_funds", basisKey: KEY.revenue } as const;
  const gfRev = { measure: "revenue", scope: "general_fund", basisKey: KEY.general } as const;
  const t9 = (
    id: string,
    kind: typeof gf,
    dimension: BudgetTable["dimension"],
    title: string,
    rows: ScheduleRow[],
    col: number,
    sub: string,
  ) =>
    scheduleTable({
      id,
      ...kind,
      dimension,
      title: `${exp} (${title})`,
      sheet: s9,
      rows,
      total: sch9.grandTotal,
      column: col,
      columnLabel: col9(sub),
    });
  const t8 = (
    id: string,
    kind: typeof allRev | typeof gfRev,
    dimension: BudgetTable["dimension"],
    title: string,
    rows: ScheduleRow[],
    col: number,
    sub: string,
  ) =>
    scheduleTable({
      id,
      ...kind,
      dimension,
      title: `${rev} (${title})`,
      sheet: s8,
      rows,
      total: sch8.grandTotal,
      column: col,
      columnLabel: col8(sub),
    });

  // All funds: DOF's Budget Total (state funds) plus federal funds, both printed on every row of
  // Schedule 9. The schedule prints no sum of the two, so each all-funds figure adds them.
  const stateAndFederal = (row: ScheduleRow, title: string): BudgetValue => ({
    amount:
      dollars(itemAt(row.figures, SCH9.budgetTotal)) +
      dollars(itemAt(row.figures, SCH9.federalFunds)),
    receipt: {
      ...cite(s9, row, title, col9("Budget Total + Federal Funds")),
      derived: {
        method: `${stage} all-funds figure = Budget Total plus Federal Funds, both printed on this row of ${s9.title}`,
        inputs: [
          cite(s9, row, title, col9("Budget Total")),
          cite(s9, row, title, col9("Federal Funds")),
        ],
      },
    },
  });
  const allFundsTable = (
    id: string,
    dimension: BudgetTable["dimension"],
    what: string,
    rows: ScheduleRow[],
  ): BudgetTable => {
    const title = `${exp} (${what}, state and federal funds)`;
    return {
      id,
      ...all,
      dimension,
      precision: THOUSANDS,
      title,
      total: stateAndFederal(sch9.grandTotal, title),
      lines: rows
        .map((row) => ({
          ...nameOf(row.label),
          original: row.label,
          ...stateAndFederal(row, title),
        }))
        .filter((l) => l.amount !== 0),
    };
  };

  // Spending by fund: the grand total row's General Fund, special funds, bond funds and federal
  // funds columns, each printed.
  const byFundTitle = `${exp} (grand total by fund)`;
  const fundLines: BudgetLine[] = (
    [
      [SCH9.generalFund, "General Fund"],
      [SCH9.specialFunds, "Special Funds"],
      [SCH9.bondFunds, "Selected Bond Funds"],
      [SCH9.federalFunds, "Federal Funds"],
    ] as const
  ).map(([c, name]) => ({
    ...normalizeLabel(name),
    original: name,
    amount: dollars(itemAt(sch9.grandTotal.figures, c)),
    receipt: cite(s9, sch9.grandTotal, byFundTitle, col9(name)),
  }));
  const byFund: BudgetTable = {
    id: "spending-all-funds-by-fund",
    ...all,
    dimension: "fund",
    precision: THOUSANDS,
    title: byFundTitle,
    total: stateAndFederal(sch9.grandTotal, byFundTitle),
    lines: fundLines.filter((l) => l.amount !== 0),
  };

  const tables: BudgetTable[] = [
    allFundsTable(
      "spending-all-funds-by-department",
      "department",
      "department totals",
      sch9.departments,
    ),
    allFundsTable("spending-all-funds-by-agency", "department", "agency totals", sch9.agencies),
    byFund,
    allFundsTable(
      "spending-all-funds-by-category",
      "category",
      "grand total by category",
      sch9.categories,
    ),
    t9(
      "spending-general-fund-by-department",
      gf,
      "department",
      "department totals",
      sch9.departments,
      SCH9.generalFund,
      "General Fund",
    ),
    t9(
      "spending-general-fund-by-agency",
      gf,
      "department",
      "agency totals",
      sch9.agencies,
      SCH9.generalFund,
      "General Fund",
    ),
    t9(
      "spending-general-fund-by-category",
      gf,
      "category",
      "grand total by category",
      sch9.categories,
      SCH9.generalFund,
      "General Fund",
    ),
    t8(
      "revenue-all-funds-by-source",
      allRev,
      "source",
      "revenue sources, transfers and loans",
      sch8.sources,
      SCH8.total,
      "Total",
    ),
    t8(
      "revenue-all-funds-by-category",
      allRev,
      "category",
      "category totals, transfers and loans",
      sch8.categories,
      SCH8.total,
      "Total",
    ),
    t8(
      "revenue-general-fund-by-source",
      gfRev,
      "source",
      "revenue sources, transfers and loans",
      sch8.sources,
      SCH8.generalFund,
      "General Fund",
    ),
    t8(
      "revenue-general-fund-by-category",
      gfRev,
      "category",
      "category totals, transfers and loans",
      sch8.categories,
      SCH8.generalFund,
      "General Fund",
    ),
    scheduleTable({
      id: "positions-all-funds-by-agency",
      measure: "positions",
      scope: "all_funds",
      dimension: "department",
      basisKey: KEY.positions,
      title: "Position and Salary Cost Estimates (positions)",
      sheet: s4,
      rows: sch4.agencies,
      total: sch4.grandTotal,
      column: SCH4_POSITIONS,
      columnLabel: column(s4, `Proposed ${year}*`, "Positions"),
      positions: true,
    }),
  ];

  const s1Value = (row: ScheduleRow, index: number, sub: string): BudgetValue => ({
    amount: dollars(itemAt(row.figures, index)),
    receipt: cite(s1, row, "General Budget Summary", column(s1, year, sub)),
  });
  const first = (id: string) =>
    must(
      tables.find((t) => t.id === id),
      "a match in tables",
    );
  // Schedule 1's expenditure total is Schedule 9's Budget Total; refuse the edition if they differ.
  if (
    scheduleFigure(itemAt(sch1.expenditures.figures, 4)) !==
    scheduleFigure(itemAt(sch9.grandTotal.figures, SCH9.budgetTotal))
  )
    throw new Error(`${s1.doc}: expenditure total differs from Schedule 9's Budget Total`);
  const totals: BudgetTotal[] = [
    totalOf(byFund, BASIS.allFunds),
    { ...gf, basis: BASIS.general, value: s1Value(sch1.expenditures, 1, "General Fund") },
    totalOf(first("revenue-all-funds-by-source"), BASIS.revenue),
    {
      ...gfRev,
      basis: BASIS.generalRevenue,
      value: s1Value(sch1.revenues, 1, "General Fund"),
    },
    {
      measure: "revenue",
      scope: "non_general_fund",
      basisKey: KEY.special,
      basis: BASIS.specialRevenue,
      value: s1Value(sch1.revenues, 2, "Special Funds"),
    },
    totalOf(first("positions-all-funds-by-agency"), BASIS.positions),
  ];
  const snapshot: BudgetSnapshot = {
    id: `fy${fy}-${stage}`,
    fiscalYear: fy,
    stage,
    stageLabel: edition === "gov" ? "Governor's Budget" : `${fy - 1} Budget Act (enacted)`,
    role: "budget_year",
    columnLabel: col9("Budget Total"),
    totals,
    tables,
    notes: [
      LABEL_NOTE(fy),
      "All-funds spending is DOF's Budget Total of state funds (General Fund, special funds and selected bond funds) plus federal funds, both printed in Schedule 9 for every department; Schedule 9 prints no sum of the two, so each all-funds figure adds them. Other non-governmental cost funds and reimbursements are not in either.",
      'Department totals are DOF\'s "Totals" rows for each organization code ("0110-Senate"); agency totals are its "TOTALS" rows for each agency, which include statewide items such as debt service and employee compensation under General Government.',
      ...(fy >= 2027 ? [UC_NOTE] : []),
    ],
  };
  return { snapshot, sch9, sheet9: s9 };
}

/** One agency's row of eBudget's May Revision Budget Detail data (thousands of dollars). */
interface MayRevisionRow {
  legalTitl: string;
  generalFundTotal: number;
  specialFundTotal: number;
  bondFundTotal: number;
  stateBudgetYearDols: number;
  revisedGeneralStateFunds: number;
  revisedSpecialStateFunds: number;
  revisedBondStateFunds: number;
  revisedTotalStateFunds: number;
  revisedGrandTotalStateFunds: number;
}

function mayRevisionRows(ctx: PlaceContext, doc: string): MayRevisionRow[] {
  const data = ctx.json(doc);
  if (!Array.isArray(data) || data.length === 0) throw new Error(`${doc}: no agencies`);
  const fields = [
    "generalFundTotal",
    "specialFundTotal",
    "bondFundTotal",
    "stateBudgetYearDols",
    "revisedGeneralStateFunds",
    "revisedSpecialStateFunds",
    "revisedBondStateFunds",
    "revisedTotalStateFunds",
    "revisedGrandTotalStateFunds",
  ] as const;
  return data.map((raw: unknown) => {
    const r = raw as Record<string, unknown>;
    if (typeof r.legalTitl !== "string") throw new Error(`${doc}: an agency without a name`);
    for (const f of fields)
      if (typeof r[f] !== "number" || !Number.isInteger(r[f]))
        throw new Error(`${doc} ${r.legalTitl}: ${f} is not a whole number`);
    return r as unknown as MayRevisionRow;
  });
}

const MR_TABLE = "May Revision Budget Detail: State Agencies";
const MR_PAGE = "eBudget May Revision Budget Detail (data by agency)";

/**
 * The May Revision: for each agency, the January figure plus the May Revision's change, as eBudget's
 * May Revision Budget Detail adds them. The January figures must equal the Governor's Budget
 * Schedule 9 totals, column by column, or the cycle is refused.
 */
function mayRevisionSnapshot(
  ctx: PlaceContext,
  fy: number,
  gov: { sch9: Schedule9; sheet9: Sheet },
): BudgetSnapshot {
  const doc = mrId(fy);
  const rows = mayRevisionRows(ctx, doc);
  const year = label(fy);
  const gt = gov.sch9.grandTotal;
  const printed = (c: number) => scheduleFigure(itemAt(gt.figures, c));
  const sum = (f: (r: MayRevisionRow) => number) => rows.reduce((acc, r) => acc + f(r), 0);
  const january = [
    ["generalFundTotal", SCH9.generalFund],
    ["specialFundTotal", SCH9.specialFunds],
    ["bondFundTotal", SCH9.bondFunds],
    ["stateBudgetYearDols", SCH9.budgetTotal],
  ] as const;
  for (const [field, c] of january)
    if (sum((r) => r[field]) !== printed(c))
      throw new Error(
        `${doc}: January ${field} adds up to ${sum((r) => r[field])}, Governor's Budget Schedule 9 prints ${printed(c)}`,
      );
  for (const r of rows)
    if (
      r.revisedTotalStateFunds !==
      r.revisedGeneralStateFunds + r.revisedSpecialStateFunds + r.revisedBondStateFunds
    )
      throw new Error(
        `${doc} ${r.legalTitl}: the change in state funds is not the sum of its funds`,
      );
  const grandChange = rows[0]?.revisedGrandTotalStateFunds as number;
  if (rows.some((r) => r.revisedGrandTotalStateFunds !== grandChange))
    throw new Error(`${doc}: agencies disagree on the total change`);
  if (sum((r) => r.revisedTotalStateFunds) !== grandChange)
    throw new Error(`${doc}: agencies' changes do not add up to the total change ${grandChange}`);

  const jsonCite = (row: string | null, columnLabel: string): BudgetCite => ({
    doc,
    page: null,
    pageLabel: MR_PAGE,
    table: MR_TABLE,
    row,
    column: columnLabel,
  });
  const sch9Cite = (c: number, sub: string): BudgetCite =>
    cite(
      gov.sheet9,
      gt,
      "Comparative Statement of Expenditures (grand total)",
      column(gov.sheet9, `Estimated ${year}`, sub),
    );
  const derived = (
    row: string | null,
    columnLabel: string,
    method: string,
    inputs: BudgetCite[],
  ): BudgetReceipt => ({ ...jsonCite(row, columnLabel), derived: { method, inputs } });

  const FUNDS = {
    total: {
      jan: "stateBudgetYearDols",
      chg: "revisedTotalStateFunds",
      c: SCH9.budgetTotal,
      sub: "Budget Total",
      label: "State Fund",
    },
    general: {
      jan: "generalFundTotal",
      chg: "revisedGeneralStateFunds",
      c: SCH9.generalFund,
      sub: "General Fund",
      label: "General Fund",
    },
    special: {
      jan: "specialFundTotal",
      chg: "revisedSpecialStateFunds",
      c: SCH9.specialFunds,
      sub: "Special Funds",
      label: "Special Fund",
    },
    bond: {
      jan: "bondFundTotal",
      chg: "revisedBondStateFunds",
      c: SCH9.bondFunds,
      sub: "Selected Bond Funds",
      label: "Bond Fund",
    },
  } as const;
  type Fund = (typeof FUNDS)[keyof typeof FUNDS];
  const mayLabel = (f: Fund) => `May Revision Total ${f.label}*`;

  const agencyLine = (r: MayRevisionRow, f: Fund): BudgetLine => ({
    ...normalizeLabel(r.legalTitl),
    original: r.legalTitl,
    amount: (r[f.jan] + r[f.chg]) * THOUSANDS,
    receipt: derived(
      r.legalTitl,
      mayLabel(f),
      `May Revision proposed figure = "January Proposed Total ${f.label}*" (${f.jan}) plus the May Revision's "Change*" (${f.chg}), the sum eBudget's May Revision Budget Detail shows`,
      [
        jsonCite(r.legalTitl, `January Proposed Total ${f.label}* (${f.jan})`),
        jsonCite(r.legalTitl, `Change* (${f.chg})`),
      ],
    ),
  });
  /** A fund's May Revision total: the Governor's Budget's printed total plus the agencies' changes. */
  const fundTotal = (f: Fund): BudgetValue => {
    const change = f === FUNDS.total ? grandChange : sum((r) => r[f.chg]);
    const changeCite =
      f === FUNDS.total
        ? jsonCite(null, "Change* total (revisedGrandTotalStateFunds)")
        : jsonCite(null, `Change* (${f.chg}), every agency`);
    return {
      amount: (printed(f.c) + change) * THOUSANDS,
      receipt: derived(
        "TOTALS",
        mayLabel(f),
        f === FUNDS.total
          ? "May Revision proposed total = the Governor's Budget total printed in Schedule 9 (GRAND TOTAL, Budget Total) plus the May Revision's total change in state funds, as eBudget's data states it"
          : `May Revision proposed total = the Governor's Budget total printed in Schedule 9 (GRAND TOTAL, ${f.sub}) plus the May Revision's changes to the ${f.sub} of every agency, added up as eBudget's May Revision Budget Detail does`,
        [sch9Cite(f.c, f.sub), changeCite],
      ),
    };
  };

  const agencyTable = (id: string, f: Fund, scope: "all_funds" | "general_fund"): BudgetTable => ({
    id,
    measure: "spending",
    scope,
    dimension: "department",
    basisKey: scope === "all_funds" ? KEY.total : KEY.general,
    precision: THOUSANDS,
    title: `${MR_TABLE} (${f === FUNDS.total ? "Total State Funds" : "General Fund"})`,
    total: fundTotal(f),
    lines: rows.map((r) => agencyLine(r, f)).filter((l) => l.amount !== 0),
  });
  const allAgencies = agencyTable("spending-all-funds-by-agency", FUNDS.total, "all_funds");
  const gfAgencies = agencyTable("spending-general-fund-by-agency", FUNDS.general, "general_fund");
  const byFund: BudgetTable = {
    id: "spending-all-funds-by-fund",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: KEY.total,
    precision: THOUSANDS,
    title: `${MR_TABLE} (totals by fund)`,
    total: fundTotal(FUNDS.total),
    lines: [FUNDS.general, FUNDS.special, FUNDS.bond]
      .map((f) => {
        const value = fundTotal(f);
        const name = f.sub;
        return {
          ...normalizeLabel(name),
          original: name,
          amount: value.amount,
          receipt: value.receipt,
        };
      })
      .filter((l) => l.amount !== 0),
  };
  return {
    id: `fy${fy}-proposed-may-revision`,
    fiscalYear: fy,
    stage: "proposed",
    stageLabel: "May Revision",
    role: "budget_year",
    columnLabel: mayLabel(FUNDS.total),
    totals: [totalOf(allAgencies, BASIS.mrTotal), totalOf(gfAgencies, BASIS.mrGeneral)],
    tables: [allAgencies, gfAgencies, byFund],
    notes: [
      `California's Budget Total excludes federal funds ($${(printed(SCH9.federalFunds) * THOUSANDS).toLocaleString("en-US")} in the January Governor's Budget, Schedule 9). eBudget's May Revision data gives no federal funds by agency, so the May Revision's all-funds figures are state funds only and are not on the same basis as the Governor's Budget and enacted all-funds figures, which add federal funds.`,
      "The May Revision is the Governor's revised proposal, released in May after the April tax receipts; it is a proposal, not the enacted budget.",
      "DOF publishes no summary schedules with the May Revision. Each figure is eBudget's January (Governor's Budget) figure for the agency plus the May Revision's change, the sum eBudget's May Revision Budget Detail page shows; the January figures equal the Governor's Budget Schedule 9 totals for every fund.",
      "Only spending by agency and by fund is recorded for the May Revision. Revenue is not: DOF publishes no Schedule 8 with it, its Budget Detail data has no revenue, and the May Revision Budget Summary's Revenue Estimates chapter prints its revenue forecast tables as images, which are not read. Its January position counts by agency do not equal Schedule 4's, so positions are not recorded either.",
    ],
  };
}

/** The date in eBudget's publication note ("Released on January 09, 2026"). */
function publicationDate(ctx: PlaceContext, doc: string): { date: string; quote: string } {
  const info = ctx.json(doc) as { publicationDate?: unknown };
  const quote = info.publicationDate;
  const m =
    typeof quote === "string"
      ? /^(Released|Revised|Enacted) on ([A-Z][a-z]+) (\d{2}), (\d{4})$/.exec(quote)
      : null;
  if (!m || typeof quote !== "string") throw new Error(`${doc}: no publication date`);
  const month = new Date(`${m[2]} 1, 2000`).getMonth() + 1;
  if (!month) throw new Error(`${doc}: unknown month ${m[2]}`);
  return { date: `${m[4]}-${String(month).padStart(2, "0")}-${m[3]}`, quote };
}

function events(ctx: PlaceContext, fy: number): BudgetEvent[] {
  const year = label(fy);
  const event = (
    pit: "p" | "m" | "e",
    kind: BudgetEvent["kind"],
    eventLabel: string,
  ): BudgetEvent => {
    const doc = infoId(pit, fy);
    const { date, quote } = publicationDate(ctx, doc);
    return quotedEvent(ctx, {
      kind,
      date,
      label: eventLabel,
      status: "held",
      receipt: {
        doc,
        page: null,
        pageLabel: "eBudget publication information",
        table: "Publication information",
        row: null,
        column: null,
        quote,
      },
    });
  };
  return [
    event("p", "proposed_released", `Governor releases the ${year} Governor's Budget`),
    event(
      "m",
      "proposed_released",
      `Governor releases the May Revision to the ${year} Governor's Budget`,
    ),
    event("e", "adopted", `${fy - 1} Budget Act enacted`),
  ];
}

/** Census differences for the cross-check year, with the federal funds figure read from the book. */
const CENSUS_YEAR = 2024;
const censusDifferences: string[] = [];

function noteCensusDifferences(sch9: Schedule9): void {
  const federal = dollars(itemAt(sch9.grandTotal.figures, SCH9.federalFunds));
  const state = dollars(itemAt(sch9.grandTotal.figures, SCH9.budgetTotal));
  censusDifferences.length = 0;
  censusDifferences.push(
    `Both count federal money: the budget figure is DOF's Budget Total of state funds ($${state.toLocaleString("en-US")}) plus the federal funds Schedule 9 at the ${CENSUS_YEAR - 1} Budget Act prints beside it ($${federal.toLocaleString("en-US")}).`,
    "Other non-governmental cost funds (such as University of California and California State University revenues outside state funds) and reimbursements are outside the budget figure; Census counts the universities' spending.",
    "Plan versus spending: the Budget Act figure is the plan when the budget was enacted in June 2023; Census counts what was spent in fiscal 2024, after later amendments to the budget.",
    "Bond funds: only selected bond funds are in the budget figure; Census counts capital outlay from every source. Unemployment insurance and other insurance trust spending is outside Census general expenditure.",
  );
}

function cycle(ctx: PlaceContext, fy: number): CycleDraft {
  const gov = scheduleSnapshot(ctx, fy, "gov");
  const enacted = scheduleSnapshot(ctx, fy, "enacted");
  if (fy === CENSUS_YEAR) noteCensusDifferences(enacted.sch9);
  return {
    cycle: `fy${fy}`,
    cycleLabel: `Fiscal year ${label(fy)} (July 1, ${fy - 1} to June 30, ${fy})`,
    cadence: "annual",
    events: events(ctx, fy),
    snapshots: [gov.snapshot, mayRevisionSnapshot(ctx, fy, gov), enacted.snapshot],
    notes: [
      "The Legislature's budget hearings and its passage of the budget bill (due by June 15) are not dated here: the dates recorded are those eBudget gives for each version.",
      "Amendments to the Budget Act later in the fiscal year (budget bill juniors, early action) are not recorded; the enacted figures are the Budget Act as DOF summarized it at enactment.",
    ],
  };
}

export const CALIFORNIA: PlaceBudgetSpec = {
  placeId: "06",
  placeName: "California",
  fiscalYearStartMonth: 7,
  documents: YEARS.flatMap(documents),
  cycles: (ctx) => YEARS.map((fy) => cycle(ctx, fy)),
  census: {
    comparisons: [
      {
        fiscalYear: CENSUS_YEAR,
        cycle: `fy${CENSUS_YEAR}`,
        snapshot: `fy${CENSUS_YEAR}-adopted`,
        differences: censusDifferences,
      },
    ],
    unavailable: null,
  },
};
