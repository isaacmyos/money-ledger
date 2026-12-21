// Louisiana (state government). Fiscal year July 1 to June 30, named for the year it ends. The
// budget is annual: the Governor's Executive Budget goes to the Legislature with the General
// Appropriation Bill (HB 1 of each regular session), which the Legislature passes in May or June;
// the Governor signs it, often with line-item vetoes, before July 1. Separate acts appropriate the
// ancillary agencies, the judiciary, the Legislature and capital outlay (HB 2).
//
// Proposed: the Governor's Executive Budget as published by the Division of Administration's Office
// of Planning and Budget (OPB, www.doa.la.gov), budget-year column ("Recommended FY 2026-2027").
// Adopted: OPB's State Budget for the year, "the official state budget" OPB prepares after the
// session under R.S. 39:56 (its column "Appropriated FY 2026-2027"). Both books print the same
// statewide tables, read here:
// - "Total Means of Financing - Appropriations and Requirements" (all funds) and "State General Fund
//   - Appropriations and Requirements" (State General Fund (Direct)), by department and the other
//   appropriation acts, whole dollars. FY 2022 and 2023 print each over two pages ("General
//   Operating Appropriations" and "Other Appropriations").
// - The Comparative Statement's REVENUE block, the means of financing the budget counts on
//   (State General Fund revenue, self-generated revenue, statutory dedications, federal funds),
//   exclusive of double counts, in millions: "Budgeted revenue estimate (Comparative Statement)".
// - "Statewide State General Fund Revenues and Expenditures": the State General Fund revenue the
//   Revenue Estimating Conference's official forecast gives for the year (December or January for
//   the proposal, May for the enacted budget): "Budgeted revenue estimate (...)".
//
// Line-item vetoes. OPB's State Budget states the budget as enacted, after the Governor acted on
// HB 1, so sustained vetoes are already out of its figures and nothing is subtracted (the lead's
// clarification from Nebraska). Each adopted snapshot's notes say so and show the evidence, read by
// this file: the bill page's history (whether the Governor signed "with one or more line-item
// vetoes"), the Governor's veto message (how many), and the House Fiscal Division's Statewide
// Budget Tracker, which prints HB 1's steps including a "Line Item Veto" column and the "Enacted"
// result. For FY 2024 to 2026 OPB's State General Fund total, and each department a veto touched,
// must equal the tracker's Enacted figure, or the place stops. For FY 2022 and 2023 the tracker
// folds the vetoes into its conference committee column and OPB's total is a little lower than
// the tracker's; the departments that differ are declared below and listed in the notes, and any
// other difference stops the place. For FY 2027 no tracker of the enacted budget is posted; the
// State Budget's own statewide statement lists the "Transfer of vetoed items to the Overcollections
// Fund", which is read and noted.
//
// Supplemental appropriations. Later acts (the next regular session's supplemental appropriations
// bill) amend a year's budget. OPB's State Budget is prepared after the session that enacts the
// budget, so they are not in its figures; each adopted snapshot says so and names the act from the
// House Fiscal Division's summary where one is posted.
//
// Dates come from the Legislature's bill page for HB 1 (legis.la.gov): prefiling, the House
// Appropriations and Senate Finance committee reports, the votes, the Governor's signature and the
// effective date (July 1). Positions are not recorded: OPB's Position Analysis pages print
// authorized (T.O.) positions, but the FY 2022 State Budget reprints the FY 2021 page (positions
// "as of EOB 12/01/2019") and later Executive Budgets print the first column blank for some
// departments. Hosts' robots.txt (www.doa.la.gov, legis.la.gov: none, HTTP 404;
// house.louisiana.gov: disallows only /private/) allow every path read here.
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { lineOf, quotedEvent, totalOf, type TableMeta } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  appropriationRows,
  appropriationTable,
  billSteps,
  comparativeRevenue,
  generalFundRevenue,
  scheduleKey,
  supplementalAct,
  trackerHeading,
  trackerRows,
  vetoCount,
  type Page,
  type Step,
  type StepKind,
} from "./books.ts";
import { itemAt } from "../../../shared/must.ts";

const OPB = "Louisiana Division of Administration, Office of Planning and Budget";
const HFD = "Louisiana House of Representatives, House Fiscal Division";
const LEGISLATURE = "Louisiana State Legislature";
const TERMS =
  "Public record published by the State of Louisiana; no license stated, reused as a public record with attribution";

const ALL_FUNDS_BASIS =
  "Total means of financing (all funds) of the year's appropriations and requirements: the General Appropriation Act (HB 1), the ancillary, judicial and legislative expense acts, the capital outlay act's cash portion, and non-appropriated requirements (constitutionally required debt service and similar). Interagency transfers and the ancillary agencies (internal service funds) are counted again in the agency that spends them";
const GENERAL_BASIS =
  "State General Fund (Direct): the State General Fund appropriated in the same acts and requirements, without interagency transfers, self-generated revenue, statutory dedications or federal funds";
const REVENUE_ALL_BASIS = (table: string) =>
  `Budgeted revenue estimate (${table}): the means of financing the budget counts on for the year, exclusive of double counts: State General Fund revenue (the Revenue Estimating Conference's official forecast), any cash balance or fund used, self-generated revenue, statutory dedications and federal funds. Printed in millions. An estimate, not actual collections.`;
const REVENUE_GENERAL_BASIS = (table: string, conference: string) =>
  `Budgeted revenue estimate (${table}): State General Fund revenue for the year as forecast by the Revenue Estimating Conference at its meeting of ${conference}, the official forecast the budget is built on. An estimate, not actual collections.`;
const COMPARATIVE = "Comparative Statement";
const STATEWIDE = "Statewide State General Fund Revenues and Expenditures";

/** One agency printed two ways. */
const ALIASES: Readonly<Record<string, string>> = {
  "Department of Culture Recreation and Tourism": "Department of Culture, Recreation, and Tourism",
};

// ---- the documents ----

type Pg = [number, string];

interface Book {
  slug: string;
  /** The pages of the State General Fund and Total Means of Financing tables. */
  sgf: Pg[];
  tmof: Pg[];
  comparative: Pg;
  revenue: Pg;
}

interface Tracker {
  path: string;
  /** The page of the step that holds the vetoes (null where the Governor vetoed nothing) and of the enacted budget. */
  veto: [number, string] | null;
  enacted: number;
}

interface Year {
  fy: number;
  exec: Book;
  state: Book;
  /** legis.la.gov document id of the Governor's HB 1 veto message, null when he vetoed nothing. */
  vetoMessage: number | null;
  tracker: Tracker | null;
  /** OPB's State General Fund total differs from the tracker's Enacted total (FY 2022, 2023). */
  totalDiffers: boolean;
  /**
   * Schedules a veto touched whose State General Fund in OPB's State Budget differs from the
   * tracker's Enacted figure, for the years whose tracker folds the vetoes into another column.
   */
  vetoDiffers: string[];
  /** The House Fiscal Division's summary of the year's later supplemental appropriations. */
  supplemental: string | null;
  /** About the Executive Budget edition read. */
  execNote: string | null;
}

const execBook = (slug: string, sgf: Pg[], tmof: Pg[], comparative: Pg, revenue: Pg): Book => ({
  slug,
  sgf,
  tmof,
  comparative,
  revenue,
});

const TWO_PAGE_EXEC = {
  sgf: [
    [43, "27"],
    [44, "28"],
  ] as Pg[],
  tmof: [
    [45, "29"],
    [46, "30"],
  ] as Pg[],
};
const TWO_PAGE_STATE = {
  sgf: [
    [43, "31"],
    [44, "32"],
  ] as Pg[],
  tmof: [
    [45, "33"],
    [46, "34"],
  ] as Pg[],
};

const HFD_BASE = "https://house.louisiana.gov/housefiscal/DOCS_APP_BDGT_MEETINGS/";

const YEARS: Year[] = [
  {
    fy: 2027,
    exec: execBook(
      "qwgnwhlf/fy27-executive-budget.pdf",
      [[47, "31"]],
      [[48, "32"]],
      [17, "1"],
      [45, "29"],
    ),
    state: execBook(
      "4calauw0/state_budget_fy27.pdf",
      [[43, "31"]],
      [[44, "32"]],
      [13, "1"],
      [41, "29"],
    ),
    vetoMessage: 1481792,
    tracker: null,
    totalDiffers: false,
    vetoDiffers: [],
    supplemental: null,
    execNote:
      'OPB lists this book as the "2026-2027 Executive Budget (Revised 2/5/2026)"; the revised edition is the one posted and read.',
  },
  {
    fy: 2026,
    exec: execBook(
      "g44bc5vq/fy26_exec_bud_3-6-2025-v2.pdf",
      [[43, "27"]],
      [[44, "28"]],
      [17, "1"],
      [55, "39"],
    ),
    state: execBook(
      "05ndglek/state_budget_fy26.pdf",
      [[43, "31"]],
      [[44, "32"]],
      [13, "1"],
      [41, "29"],
    ),
    vetoMessage: null,
    tracker: {
      path: "DOCS_AppBudgetMeetings2026/2026Docs/FY 2026 Statewide Budget Tracker.pdf",
      veto: null,
      enacted: 11,
    },
    totalDiffers: false,
    vetoDiffers: [],
    supplemental: null,
    execNote:
      "The edition OPB posts is a second version dated March 6, 2025 (file fy26_exec_bud_3-6-2025-v2.pdf); it is the one read.",
  },
  {
    fy: 2025,
    exec: execBook(
      "12hj5bbj/fy25_execbudget.pdf",
      [[47, "31"]],
      [[48, "32"]],
      [17, "1"],
      [45, "29"],
    ),
    state: execBook(
      "j02pbrkk/state_budget_fy25.pdf",
      [[41, "29"]],
      [[42, "30"]],
      [13, "1"],
      [39, "27"],
    ),
    vetoMessage: 1383008,
    tracker: {
      path: "DOCS_AppBudgetMeetings2025/2025Docs/FY 2025 Statewide Budget Tracker.pdf",
      veto: [12, "Line Item Veto"],
      enacted: 13,
    },
    totalDiffers: false,
    vetoDiffers: [],
    supplemental:
      "DOCS_AppBudgetMeetings2026/2026Docs/FY 2025 Supplemental Appropriations by Agency.pdf",
    execNote: null,
  },
  {
    fy: 2024,
    exec: execBook(
      "uqwp0a4m/fy23_execbudget.pdf",
      [[47, "31"]],
      [[48, "32"]],
      [17, "1"],
      [45, "29"],
    ),
    state: execBook(
      "nvdk0jqn/statebudget_fy24.pdf",
      [[43, "31"]],
      [[44, "32"]],
      [13, "1"],
      [41, "29"],
    ),
    vetoMessage: 1333291,
    tracker: {
      path: "DOCS_AppBudgetMeetings2024/New_Folder/FY 2024 Statewide Budget Tracker.pdf",
      veto: [14, "Line Item Vetoes"],
      enacted: 15,
    },
    totalDiffers: false,
    vetoDiffers: [],
    supplemental: "DOCS_AppBudgetMeetings2025/2025Docs/2024 RS Supplemental Bill by Agency.pdf",
    execNote:
      "OPB posts the FY 2023-2024 Executive Budget under the file name fy23_execbudget.pdf; its tables are headed FY 2023-2024.",
  },
  {
    fy: 2023,
    exec: execBook(
      "ud0fwlfv/fy23_execbudget.pdf",
      TWO_PAGE_EXEC.sgf,
      TWO_PAGE_EXEC.tmof,
      [17, "1"],
      [33, "17"],
    ),
    state: execBook(
      "rxylnb4l/statebudget_fy23.pdf",
      TWO_PAGE_STATE.sgf,
      TWO_PAGE_STATE.tmof,
      [13, "1"],
      [27, "15"],
    ),
    vetoMessage: 1285900,
    tracker: {
      path: "DOCS_APPBudgetMeetings2022/FY 2023 State Budget Tracker.pdf",
      veto: [12, "Conference Committee/Line Item Vetoes"],
      enacted: 13,
    },
    totalDiffers: true,
    vetoDiffers: [],
    supplemental:
      "DOCS_AppBudgetMeetings2024/New_Folder/FY 2023 Supplemental Appropriations by Agency.pdf",
    execNote: null,
  },
  {
    fy: 2022,
    exec: execBook(
      "0mocmolz/fy22_execbudget.pdf",
      TWO_PAGE_EXEC.sgf,
      TWO_PAGE_EXEC.tmof,
      [17, "1"],
      [33, "17"],
    ),
    state: execBook(
      "blwfrui5/statebudget_fy22.pdf",
      TWO_PAGE_STATE.sgf,
      TWO_PAGE_STATE.tmof,
      [13, "1"],
      [27, "15"],
    ),
    vetoMessage: 1234182,
    tracker: {
      path: "DOCS_APPBudgetMeetings2021/FY 2022 State Budget Tracker.pdf",
      veto: [12, "Conference Committee/Line Item Vetoes"],
      enacted: 13,
    },
    totalDiffers: true,
    vetoDiffers: ["capital-outlay", "executive"],
    supplemental: "DOCS_APPBudgetMeetings2022/FY 2022 Supplemental Appropriations by Agency.pdf",
    execNote: null,
  },
];

/** "2026-2027" for FY 2027. */
const yearLabel = (fy: number) => `${fy - 1}-${fy}`;
const sessionCode = (fy: number) => `${String(fy - 1).slice(2)}RS`;
const sessionName = (fy: number) => `${fy - 1} Regular Session`;
const hfdUrl = (path: string) => HFD_BASE + path.split(" ").join("%20");

const ids = (fy: number) => ({
  exec: `executive-budget-fy${fy}`,
  state: `state-budget-fy${fy}`,
  bill: `hb1-${fy - 1}rs-bill-page`,
  veto: `hb1-${fy - 1}rs-veto-message`,
  tracker: `hfd-budget-tracker-fy${fy}`,
  supplemental: `hfd-supplemental-fy${fy}`,
});

function documentsOf(y: Year): DocumentSpec[] {
  const id = ids(y.fy);
  const label = yearLabel(y.fy);
  const docs: DocumentSpec[] = [
    {
      id: id.exec,
      title: `Executive Budget, Fiscal Year ${label} (the Governor's budget recommendations)`,
      publisher: OPB,
      url: `https://www.doa.la.gov/media/${y.exec.slug}`,
      format: "pdf",
      file: `executive-budget-fy${y.fy}.pdf`,
      coversYear: y.fy,
      terms: TERMS,
    },
    {
      id: id.state,
      title: `State Budget, Fiscal Year ${label} (the official state budget as enacted)`,
      publisher: OPB,
      url: `https://www.doa.la.gov/media/${y.state.slug}`,
      format: "pdf",
      file: `state-budget-fy${y.fy}.pdf`,
      coversYear: y.fy,
      terms: TERMS,
    },
    {
      id: id.bill,
      title: `HB1, ${sessionName(y.fy)}: bill page and history (General Appropriation Bill for Fiscal Year ${label})`,
      publisher: LEGISLATURE,
      url: `https://legis.la.gov/legis/BillInfo.aspx?s=${sessionCode(y.fy)}&b=HB1&sbi=y`,
      format: "html",
      file: `hb1-${sessionCode(y.fy).toLowerCase()}-bill-page.html`,
      coversYear: y.fy,
      terms: TERMS,
    },
  ];
  if (y.vetoMessage !== null)
    docs.push({
      id: id.veto,
      title: `HB1 Veto Message, ${sessionName(y.fy)} (the Governor's line-item vetoes)`,
      publisher: LEGISLATURE,
      url: `https://legis.la.gov/legis/ViewDocument.aspx?d=${y.vetoMessage}`,
      format: "pdf",
      file: `hb1-${sessionCode(y.fy).toLowerCase()}-veto-message.pdf`,
      coversYear: y.fy,
      terms: TERMS,
    });
  if (y.tracker)
    docs.push({
      id: id.tracker,
      title: `FY ${y.fy} Statewide Budget Tracker (State General Fund at each step of HB 1, to the enacted budget)`,
      publisher: HFD,
      url: hfdUrl(y.tracker.path),
      format: "pdf",
      file: `hfd-budget-tracker-fy${y.fy}.pdf`,
      coversYear: y.fy,
      terms: TERMS,
    });
  if (y.supplemental)
    docs.push({
      id: id.supplemental,
      title: `FY ${y.fy} Supplemental Appropriations by Department/Agency`,
      publisher: HFD,
      url: hfdUrl(y.supplemental),
      format: "pdf",
      file: `hfd-supplemental-fy${y.fy}.pdf`,
      coversYear: y.fy,
      terms: TERMS,
    });
  return docs;
}

// ---- the snapshots ----

const pages = (pgs: Pg[]): Page[] =>
  pgs.map(([page, folio]) => ({ page, pageLabel: `printed page ${folio}` }));

interface Read {
  snapshot: BudgetSnapshot;
  sgf: BudgetTable;
  tmof: BudgetTable;
  /** The State Budget's "Transfer of vetoed items" line, where printed. */
  vetoedTransfer: { label: string; amount: number } | null;
}

function snapshotOf(ctx: PlaceContext, y: Year, stage: "proposed" | "adopted"): Read {
  const id = ids(y.fy);
  const label = yearLabel(y.fy);
  const proposed = stage === "proposed";
  const doc = proposed ? id.exec : id.state;
  const book = proposed ? y.exec : y.state;
  const word = proposed ? "Recommended" : "Appropriated";
  const column = `${word} FY ${label}`;
  const text = (page: number) => ctx.pageText(doc, page);
  const common = { doc, precision: 1, aliases: ALIASES, columnLabel: column } as const;
  const tmof = appropriationTable(text, {
    ...common,
    id: "all-funds-by-department",
    measure: "spending",
    scope: "all_funds",
    dimension: "department",
    basisKey: "appropriations-and-requirements",
    pages: pages(book.tmof),
  });
  const sgf = appropriationTable(text, {
    ...common,
    id: "general-fund-by-department",
    measure: "spending",
    scope: "general_fund",
    dimension: "department",
    basisKey: "appropriations-and-requirements",
    pages: pages(book.sgf),
  });

  // The Comparative Statement's REVENUE block, budget-year column, in millions.
  const [cPage, cFolio] = book.comparative;
  const comparativeColumn = proposed ? "EXECUTIVE BUDGET" : "APPROPRIATED";
  const comp = comparativeRevenue(text(cPage), comparativeColumn, label);
  const compTitle = `Budgeted revenue estimate (${COMPARATIVE})`;
  const compMeta: TableMeta = {
    id: "revenue-by-source",
    measure: "revenue",
    scope: "all_funds",
    dimension: "source",
    basisKey: "funds-available-excluding-double-counts",
    precision: 100_000,
    doc,
    page: cPage,
    pageLabel: `printed page ${cFolio}`,
    title: compTitle,
  };
  const compColumn = `${comparativeColumn} FY ${label}`;
  const compTotal = lineOf(compMeta, comp.total.label, comp.total.amount, compColumn);
  const revenueTable: BudgetTable = {
    id: compMeta.id,
    measure: "revenue",
    scope: "all_funds",
    dimension: "source",
    basisKey: compMeta.basisKey,
    precision: compMeta.precision,
    title: compTitle,
    total: { amount: compTotal.amount, receipt: compTotal.receipt },
    lines: comp.rows
      .filter((r) => r.amount !== 0)
      .map((r) => lineOf(compMeta, r.label, r.amount, compColumn)),
  };

  // The State General Fund revenue the Revenue Estimating Conference forecast.
  const [rPage, rFolio] = book.revenue;
  const sgfRevenue = generalFundRevenue(text(rPage));
  const generalRevenue: BudgetTotal = {
    measure: "revenue",
    scope: "general_fund",
    basisKey: "rec-official-forecast",
    basis: REVENUE_GENERAL_BASIS(STATEWIDE, longDate(sgfRevenue.conference)),
    value: {
      amount: sgfRevenue.amount,
      receipt: {
        doc,
        page: rPage,
        pageLabel: `printed page ${rFolio}`,
        table: STATEWIDE,
        row: sgfRevenue.label,
        column: null,
      },
    },
  };

  const notes: string[] = [
    `Spending is the budget-year column ("${column}") of OPB's "${tmof.title}" and "${sgf.title}" tables; departments with no appropriation that year are left out.`,
    `Revenue is labeled as an estimate: the Comparative Statement's means of financing (in millions) and the Revenue Estimating Conference's State General Fund forecast of ${longDate(sgfRevenue.conference)}, as the book prints them.`,
  ];
  if (proposed && y.execNote) notes.push(y.execNote);
  const snapshot: BudgetSnapshot = {
    id: `fy${y.fy}-${stage}`,
    fiscalYear: y.fy,
    stage,
    stageLabel: proposed ? "Governor's Executive Budget" : "State Budget (as enacted)",
    role: "budget_year",
    columnLabel: proposed
      ? `Executive Budget [FY ${label}]: ${column}`
      : `State Budget [FY ${label}]: ${column}`,
    totals: [
      totalOf(tmof, ALL_FUNDS_BASIS),
      totalOf(sgf, GENERAL_BASIS),
      totalOf(revenueTable, REVENUE_ALL_BASIS(COMPARATIVE)),
      generalRevenue,
    ],
    tables: [tmof, sgf, revenueTable],
    notes,
  };
  return { snapshot, sgf, tmof, vetoedTransfer: proposed ? null : sgfRevenue.vetoedTransfer };
}

const usd = (n: number) => `${n < 0 ? "-" : ""}$${Math.abs(n).toLocaleString("en-US")}`;

function longDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

// ---- line-item vetoes and supplemental appropriations ----

/** The adopted snapshot's notes on vetoes, after checking OPB's figures against the tracker. */
function vetoNotes(ctx: PlaceContext, y: Year, steps: Map<StepKind, Step>): string[] {
  const id = ids(y.fy);
  const notes: string[] = [];
  const signed = steps.get("signed");
  if (!signed)
    throw new Error(`FY ${y.fy}: HB 1's history does not record the Governor's signature`);
  const vetoed = signed.action.includes("line-item vetoes");
  if (vetoed !== (y.vetoMessage !== null))
    throw new Error(`FY ${y.fy}: the bill history and the place file disagree on line-item vetoes`);
  const act = /Act No\. (\d+)/.exec(signed.action)?.[1];
  // A veto the Legislature overrode would be back in the act; none is recorded for HB 1.
  if (/overrid|notwithstanding the (governor'?s )?veto/i.test(ctx.htmlText(id.bill)))
    throw new Error(`FY ${y.fy}: HB 1's history records a veto override; the figures need review`);
  if (vetoed) {
    const doc = ctx.doc(id.veto);
    const count = vetoCount(
      Array.from({ length: doc.document.pages ?? 0 }, (_, i) => ctx.pageText(id.veto, i + 1)).join(
        "\n",
      ),
    );
    notes.push(
      `Line-item vetoes: the Governor signed HB 1 of the ${sessionName(y.fy)} (Act No. ${act}) on ${longDate(signed.date)} "with one or more line-item vetoes"; his veto message lists ${count}, and the bill's history records no override, so the vetoes stand. OPB's State Budget states the budget as enacted, so the vetoed items are not in these figures and nothing is subtracted.`,
    );
  } else
    notes.push(
      `Line-item vetoes: none. The Governor signed HB 1 of the ${sessionName(y.fy)} (Act No. ${act}) on ${longDate(signed.date)} without line-item vetoes (bill history: "${signed.action}").`,
    );

  if (!y.tracker) {
    notes.push(
      `The House Fiscal Division has not posted a tracker of the FY ${y.fy} enacted budget, so OPB's figures are not checked against one.`,
    );
    return notes;
  }
  const t = y.tracker;
  const heading = trackerHeading(ctx.pageText(id.tracker, t.enacted));
  if (!/^State Budget\s*(-\s*)?Enacted\b/.test(heading))
    throw new Error(`FY ${y.fy}: tracker page ${t.enacted} is "${heading}", not Enacted`);
  const enacted = trackerRows(ctx.pageText(id.tracker, t.enacted));
  const byKey = (rows: { label: string; amount: number }[]) => {
    const map = new Map<string, number>();
    for (const r of rows) {
      const key = scheduleKey(r.label);
      if (key === null) continue;
      if (map.has(key)) throw new Error(`FY ${y.fy}: two rows for schedule ${key}`);
      map.set(key, r.amount);
    }
    return map;
  };
  const trackerMap = byKey(enacted.rows.map((r) => ({ label: r.label, amount: r.generalFund })));
  const opbRows = y.state.sgf.flatMap(
    ([page], i) => appropriationRows(ctx.pageText(id.state, page), i < y.state.sgf.length - 1).rows,
  );
  const opbMap = byKey(opbRows.map((r) => ({ label: r.label, amount: r.year })));
  const opbTotal = appropriationRows(ctx.pageText(id.state, itemAt(y.state.sgf, -1)[0]), false)
    .total?.year as number;

  let vetoText = "";
  const vetoKeys: string[] = [];
  if (t.veto) {
    const [page, name] = t.veto;
    const vHeading = trackerHeading(ctx.pageText(id.tracker, page));
    if (!vHeading.includes(name))
      throw new Error(`FY ${y.fy}: tracker page ${page} is "${vHeading}", not ${name}`);
    const veto = trackerRows(ctx.pageText(id.tracker, page));
    for (const r of veto.rows) {
      const key = scheduleKey(r.label);
      if (key !== null && r.generalFund !== 0) vetoKeys.push(key);
    }
    vetoText = ` after its "${name}" column (${usd(veto.grandTotal)} of State General Fund)`;
  }
  const vetoSet = [...new Set(vetoKeys)].sort();
  const amounts = (ks: string[]) =>
    ks
      .map((k) => `${k} (OPB ${usd(opbMap.get(k) ?? 0)}, tracker ${usd(trackerMap.get(k) ?? 0)})`)
      .join("; ");
  const differ = (ks: Iterable<string>) =>
    [...ks].filter((k) => (trackerMap.get(k) ?? 0) !== (opbMap.get(k) ?? 0)).sort();
  const vetoDiff = differ(vetoSet);
  if (vetoDiff.join() !== [...y.vetoDiffers].sort().join())
    throw new Error(
      `FY ${y.fy}: schedules the vetoes touched that differ from the tracker: [${vetoDiff.join(", ")}], declared [${y.vetoDiffers.join(", ")}]`,
    );
  const totalEqual = opbTotal === enacted.grandTotal;
  if (totalEqual === y.totalDiffers)
    throw new Error(
      `FY ${y.fy}: OPB's total ${usd(opbTotal)} against the tracker's ${usd(enacted.grandTotal)} is not as declared`,
    );
  const source = `the House Fiscal Division's FY ${y.fy} Statewide Budget Tracker (page ${t.enacted}, its Enacted step)`;
  if (totalEqual) {
    if (vetoDiff.length > 0)
      throw new Error(`FY ${y.fy}: totals agree but vetoed schedules differ`);
    notes.push(
      `Checked: OPB's State General Fund total, ${usd(opbTotal)}, equals the Enacted total in ${source}${vetoText}${vetoSet.length > 0 ? `, and OPB's figure for each schedule the vetoes touched (${vetoSet.join(", ")}) equals the tracker's` : ""}.`,
    );
  } else {
    if (t.veto?.[1] !== "Conference Committee/Line Item Vetoes")
      throw new Error(
        `FY ${y.fy}: only a tracker that folds the vetoes into another column may differ`,
      );
    const all = differ(new Set([...trackerMap.keys(), ...opbMap.keys()]));
    notes.push(
      `Checked against ${source}${vetoText}: OPB's State General Fund total is ${usd(opbTotal)}, the tracker's ${usd(enacted.grandTotal)}. The tracker prints the conference committee's changes and the vetoes in one column, so the check cannot isolate the vetoes. Of the schedules that column touched (${vetoSet.join(", ")}), ${vetoDiff.length > 0 ? `these differ: ${amounts(vetoDiff)}` : "OPB's figure equals the tracker's for every one"}. All schedules that differ: ${amounts(all)}.`,
    );
  }
  return notes;
}

function supplementalNote(ctx: PlaceContext, y: Year): string {
  if (!y.supplemental)
    return `Supplemental appropriations: any made for FY ${y.fy} in later sessions amend this budget and are not in these figures (OPB's State Budget is prepared after the session that enacts the budget); none is recorded here.`;
  const act = supplementalAct(ctx.pageText(ids(y.fy).supplemental, 1));
  return `Supplemental appropriations: ${act} of the ${y.fy} Regular Session made later supplemental appropriations for FY ${y.fy} (House Fiscal Division, "FY ${y.fy} Supplemental Appropriations"); they amend this budget and are not in these figures, which are the budget as enacted in the ${sessionName(y.fy)}.`;
}

// ---- events ----

const STEP_EVENTS: { kind: StepKind; event: BudgetEvent["kind"]; label: (s: Step) => string }[] = [
  {
    kind: "prefiled",
    event: "proposed_filed",
    label: () =>
      "HB 1, the General Appropriation Bill as the Governor's Executive Budget proposes it, is prefiled in the House",
  },
  {
    kind: "house-committee",
    event: "committee_report",
    label: () => "The House Committee on Appropriations reports HB 1 with amendments",
  },
  { kind: "house-passage", event: "floor_vote", label: () => "The House passes HB 1" },
  {
    kind: "senate-committee",
    event: "committee_report",
    label: () => "The Senate Committee on Finance reports HB 1 with amendments",
  },
  {
    kind: "senate-passage",
    event: "floor_vote",
    label: () => "The Senate passes HB 1 with amendments",
  },
  {
    kind: "senate-conference",
    event: "floor_vote",
    label: () => "The Senate adopts the conference committee report on HB 1",
  },
  {
    kind: "house-final",
    event: "floor_vote",
    label: (s) =>
      s.action.includes("Conference")
        ? "The House adopts the conference committee report on HB 1 (final passage)"
        : "The House concurs in the Senate amendments to HB 1 (final passage)",
  },
  {
    kind: "signed",
    event: "adopted",
    label: (s) =>
      `The Governor signs HB 1, Act No. ${/Act No\. (\d+)/.exec(s.action)?.[1]}${s.action.includes("line-item vetoes") ? ", with line-item vetoes" : ""}`,
  },
  {
    kind: "effective",
    event: "fiscal_year_start",
    label: () => "The fiscal year begins and HB 1 takes effect",
  },
];

function eventsOf(ctx: PlaceContext, y: Year, steps: Map<StepKind, Step>): BudgetEvent[] {
  const doc = ids(y.fy).bill;
  const events: BudgetEvent[] = [];
  for (const e of STEP_EVENTS) {
    const s = steps.get(e.kind);
    if (!s) continue;
    let date = s.date;
    if (e.kind === "effective") {
      const m = /(\d\d)\/(\d\d)\/(\d{4})/.exec(s.action);
      if (!m) throw new Error("effective date not printed");
      date = `${m[3]}-${m[1]}-${m[2]}`;
      if (date !== `${y.fy - 1}-07-01`) throw new Error(`FY ${y.fy}: HB 1 takes effect on ${date}`);
    }
    events.push(
      quotedEvent(ctx, {
        kind: e.event,
        date,
        label: e.label(s),
        status: "held",
        receipt: {
          doc,
          page: null,
          pageLabel: "bill page, History",
          table: "HB1 history",
          row: null,
          column: null,
          quote: s.quote,
        },
      }),
    );
  }
  for (const need of ["prefiled", "signed"] as StepKind[])
    if (!steps.has(need)) throw new Error(`FY ${y.fy}: HB 1's history has no ${need} entry`);
  return events.sort((a, b) => a.date.localeCompare(b.date));
}

// ---- the cycles ----

function cycleOf(ctx: PlaceContext, y: Year): CycleDraft {
  const steps = billSteps(ctx.htmlText(ids(y.fy).bill), y.fy - 1);
  const proposed = snapshotOf(ctx, y, "proposed");
  const adopted = snapshotOf(ctx, y, "adopted");
  adopted.snapshot.notes.push(...vetoNotes(ctx, y, steps));
  if (adopted.vetoedTransfer)
    adopted.snapshot.notes.push(
      `OPB's "${STATEWIDE}" statement lists "${adopted.vetoedTransfer.label}" (${usd(adopted.vetoedTransfer.amount)}) among the year's other requirements: the State General Fund the vetoes left unappropriated is transferred out, so it is not in the appropriations above.`,
    );
  adopted.snapshot.notes.push(supplementalNote(ctx, y));
  return {
    cycle: `fy${y.fy}`,
    cycleLabel: `FY ${yearLabel(y.fy)} (July 1, ${y.fy - 1} to June 30, ${y.fy})`,
    cadence: "annual",
    events: eventsOf(ctx, y, steps),
    snapshots: [proposed.snapshot, adopted.snapshot],
    notes: [
      `Proposed: the Governor's Executive Budget for FY ${yearLabel(y.fy)} (OPB). Adopted: OPB's State Budget for FY ${yearLabel(y.fy)}, the budget as enacted in the ${sessionName(y.fy)} (HB 1 and the other appropriation acts).`,
      "Dates come from HB 1's history on the Legislature's bill page; the Executive Budget's release date is not recorded.",
    ],
  };
}

export const LOUISIANA: PlaceBudgetSpec = {
  placeId: "22",
  placeName: "Louisiana",
  fiscalYearStartMonth: 7,
  documents: YEARS.flatMap(documentsOf),
  // In the FY 2025 books the Comparative Statement prints STATUTORY DEDICATIONS and TOTAL FUNDS
  // AVAILABLE as overlapping text, which pdfplumber reads as one merged line ("STTOATTAULT FOURNYD
  // ..."); pdftotext -raw reads each row whole.
  secondReadingAlternates: ["executive-budget-fy2025", "state-budget-fy2025"].map((doc) => ({
    doc,
    table: `Budgeted revenue estimate (${COMPARATIVE})`,
    method: "pdftotext-raw" as const,
    reason:
      "The Comparative Statement prints STATUTORY DEDICATIONS and TOTAL FUNDS AVAILABLE as overlapping text, which pdfplumber merges into one garbled line; pdftotext -raw reads each row whole.",
  })),
  cycles: (ctx) => YEARS.map((y) => cycleOf(ctx, y)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "Double counts: the total means of financing counts interagency transfers and the ancillary agencies (internal service funds such as the Office of Technology Services, Office of Group Benefits and Office of Risk Management) again in the agency that spends them; Census counts each dollar once.",
          "Plan versus spending: the budget is set before the year and amended later (budget adjustments, the next session's supplemental appropriations); Census counts what was spent.",
          "Capital: the State Budget counts the capital outlay act's cash portion; projects financed by bonds and capital spending from earlier years' appropriations are in Census's spending, not in the year's budget.",
          "Insurance trusts: unemployment and pension benefits paid from trust funds are outside Census general expenditure, while the budget counts contributions and administration.",
          "Funds outside the budget: some spending is not appropriated (for example higher education institutions' own non-appropriated revenue and some federal disaster recovery funds), while Census counts state government spending broadly.",
        ],
      },
    ],
    unavailable: null,
  },
};
