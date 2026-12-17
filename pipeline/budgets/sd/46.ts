// South Dakota (state government). Fiscal year July 1 to June 30, named for the year it ends. South
// Dakota budgets one year at a time: the Governor proposes a budget in December, the general bill
// is introduced "at the request of the Governor" in January or February, and on the last main day
// of the session in March the Legislature passes the General Appropriations Act (a new bill the
// Joint Committee on Appropriations reports, which replaces the Governor's bill), which the
// Governor signs. The Governor may veto items of an appropriation bill; none of the acts read here
// was vetoed (see the adopted snapshots' notes).
//
// What each snapshot reads (documents in ./documents.ts, readers in ./readers.ts); the stage comes
// from the document's edition, never from a column heading:
// - Proposed: the Bureau of Finance and Management's Governor's Budget Summary Book ("Summary of
//   Governor's Budget"): the general bill's recommended totals by fund and FTE ("TOTAL STATE
//   GOVERNMENT BUDGET (Including Informational Budgets)", column "RECOMMENDED FY 2027") and the
//   General Fund receipts the recommendation rests on ("PROJECTED FY2027", the budgeted revenue
//   estimate). By department: the general bill as introduced for the Governor, whose statewide
//   totals must equal the Summary Book's to the dollar (they do in every year), so its department
//   totals are the recommendation by department. Fiscal Year 2028 has no bill yet (the 2027
//   session begins January 12, 2027): its general funds by department come from the Summary
//   Book's "GENERAL FUND BASE BUDGET".
// - Adopted: the General Appropriations Act as enrolled: each department's totals and the
//   statewide STATE totals (by fund, by object and FTE), and the General Fund receipts the
//   Legislature adopted, from BFM's Budget in Brief.
// - Vetoes (the lead's clarification): the enrolled act is the text the Governor signed; the
//   LRC's record of each act shows no veto, and no vetoed bill amended these acts (one, 2022's
//   HB 1281, would have; its veto was sustained). Nothing is subtracted.
// - Dates: from the House and Senate Journals: the Governor's bill introduced, the Joint Committee
//   on Appropriations' report, each chamber's vote, and the Governor's message that he approved
//   the act; and the start of the fiscal year the act names.
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { layoutTable, quotedEvent } from "../lib/build.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { DOCUMENTS, YEARS, ids, journalTitle, type Journal, type SdYear } from "./documents.ts";
import {
  readApproval,
  readGeneralBill,
  readGeneralFundBase,
  readIntroducedBy,
  readReceiptsHeader,
  readRecommendedTotals,
  readVote,
  type BillBlock,
  type Figure,
  type GeneralBill,
  type SummaryFigure,
} from "./readers.ts";

const BASIS = {
  bill: {
    key: "sd-general-appropriations-act",
    text: "Every appropriation in the general bill (the General Appropriations Act), all funds: general funds and federal and other fund expenditure authority, including the informational budgets the act lists for information (authorities, boards and commissions funded from their own fees or federal grants, such as the South Dakota Housing Development Authority and the professional licensing boards). Internal service funds (for example the Bureau of Information and Technology and the Bureau of Human Resources and Administration, which bill the departments) are appropriated where they spend and again in the departments that pay them, so those dollars appear twice. Not included: special appropriations and amendments of earlier years' acts made in other bills, and continuous appropriations",
  },
  receipts: {
    key: "sd-general-fund-receipts",
    text: "Budgeted revenue estimate: the General Fund receipts the budget rests on, as the table prints them: ongoing receipts by source (sales and use tax, lottery, contractor's excise tax and the rest) and any one-time receipts (transfers and cash carried forward). An estimate, not collections",
  },
};

const FTE_PRECISION = 0.1;

/** Budget in Brief years whose General Fund Receipts page the second reading cannot confirm. */
const BRIEF_REVENUE_UNREAD = new Set([2022]);

/** A department's name without its number, "DEPARTMENT TOTAL," and its abbreviation: "(BFM)". */
const departmentName = (printed: string) =>
  printed
    .replace(/\s*\([A-Z]{2,5}\)\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();

const FUND_NAMES: Readonly<Record<string, string>> = {
  General: "General Funds",
  Federal: "Federal Funds",
  Other: "Other Funds",
};

function findPage(ctx: PlaceContext, doc: string, test: (text: string) => boolean): number {
  const pages = ctx.doc(doc).document.pages ?? 0;
  for (let p = 1; p <= pages; p++) if (test(ctx.pageText(doc, p))) return p;
  throw new Error(`${doc}: no page found`);
}

function allPages(ctx: PlaceContext, doc: string): string[] {
  const pages = ctx.doc(doc).document.pages ?? 0;
  const out: string[] = [];
  for (let p = 1; p <= pages; p++) out.push(ctx.pageText(doc, p));
  return out;
}

const head = (text: string, n: number) => text.split("\n").slice(0, n).join("\n");

/** "printed page 46", from the Summary Book's folio ("FY2027 Governor's Summary Book   46"). */
function bookPageLabel(ctx: PlaceContext, doc: string, page: number): string {
  const foot = ctx.pageText(doc, page).split("\n").slice(-8).join("\n");
  const m =
    /Summary Book\s+(\d{1,3})\s*$/m.exec(foot) ?? /^\s*(\d{1,3})\s+FY\d{4} Governor's/m.exec(foot);
  return m ? `printed page ${m[1]}` : `PDF page ${page}`;
}

/** "printed page 4", from the Budget in Brief's folio (a number alone at the foot of the page). */
function briefPageLabel(ctx: PlaceContext, doc: string, page: number): string {
  const lines = ctx
    .pageText(doc, page)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
  const m = /^(\d{1,3})$/.exec(lines.at(-1) ?? "");
  return m ? `printed page ${m[1]}` : `PDF page ${page}`;
}

// ---------------------------------------------------------------------------------------------
// The general bill (introduced for the Governor, or enrolled)

interface BillEdition {
  doc: string;
  /** "HB 1326 (enrolled)". */
  name: string;
  numbered: boolean;
}

function readBill(ctx: PlaceContext, ed: BillEdition): GeneralBill {
  return readGeneralBill(allPages(ctx, ed.doc), ed.numbered, ed.doc);
}

function billCite(ed: BillEdition, table: string, f: Figure): BudgetCite {
  return {
    doc: ed.doc,
    page: f.page,
    pageLabel: `PDF page ${f.page}`,
    table,
    row: f.row,
    column: f.column,
  };
}

function billTables(
  ed: BillEdition,
  bill: GeneralBill,
  opts: { byFund: boolean },
): { tables: BudgetTable[]; state: BillBlock } {
  const titles = {
    all: `${ed.name}: department totals, total funds`,
    general: `${ed.name}: department totals, general funds`,
    fte: `${ed.name}: department totals, FTE`,
    fund: `${ed.name}: STATE totals, by fund`,
    object: `${ed.name}: STATE totals, by object`,
  };
  const lines = (title: string, pick: (b: BillBlock) => Figure): BudgetLine[] =>
    bill.departments.flatMap((b) => {
      const f = pick(b);
      if (f.value === 0) return [];
      const { name, key } = normalizeLabel(departmentName(b.department));
      return [{ key, name, original: b.label, amount: f.value, receipt: billCite(ed, title, f) }];
    });
  const value = (title: string, f: Figure): BudgetValue => ({
    amount: f.value,
    receipt: billCite(ed, title, f),
  });
  const s = bill.state;
  const table = (
    id: string,
    measure: BudgetTable["measure"],
    scope: BudgetTable["scope"],
    dimension: BudgetTable["dimension"],
    title: string,
    total: Figure,
    ls: BudgetLine[],
  ): BudgetTable => ({
    id,
    measure,
    scope,
    dimension,
    basisKey: BASIS.bill.key,
    precision: measure === "authorized_positions" ? FTE_PRECISION : 1,
    title,
    total: value(title, total),
    lines: ls,
  });
  const fundLines: BudgetLine[] = [s.general, s.federal, s.other].map((f) => {
    const { name, key } = normalizeLabel(f.column, FUND_NAMES);
    return {
      key,
      name,
      original: f.column,
      amount: f.value,
      receipt: billCite(ed, titles.fund, f),
    };
  });
  const objectLines: BudgetLine[] = s.objects.map((f) => {
    const printed = f.row.replace(/^.*: /, "");
    const { name, key } = normalizeLabel(printed);
    return {
      key,
      name,
      original: printed,
      amount: f.value,
      receipt: billCite(ed, titles.object, f),
    };
  });
  const tables = [
    table(
      "spending-by-department",
      "spending",
      "all_funds",
      "department",
      titles.all,
      s.total,
      lines(titles.all, (b) => b.total),
    ),
    table(
      "general-fund-by-department",
      "spending",
      "general_fund",
      "department",
      titles.general,
      s.general,
      lines(titles.general, (b) => b.general),
    ),
    ...(opts.byFund
      ? [
          table(
            "spending-by-fund",
            "spending",
            "all_funds",
            "fund",
            titles.fund,
            s.total,
            fundLines,
          ),
        ]
      : []),
    table(
      "spending-by-object",
      "spending",
      "all_funds",
      "category",
      titles.object,
      s.total,
      objectLines,
    ),
    table(
      "fte-by-department",
      "authorized_positions",
      "all_funds",
      "department",
      titles.fte,
      s.fte,
      lines(titles.fte, (b) => b.fte),
    ),
  ];
  return { tables, state: s };
}

// ---------------------------------------------------------------------------------------------
// BFM: the Governor's Budget Summary Book and the Budget in Brief

const totalsTitle =
  "TOTAL STATE GOVERNMENT BUDGET (Including Informational Budgets): GENERAL APPROPRIATIONS BILL";

interface Recommended {
  totals: BudgetTotal[];
  byFund: BudgetTable;
  byObject: BudgetTable;
  page: number;
}

function recommended(ctx: PlaceContext, fy: number): Recommended {
  const doc = ids(fy).summaryBook;
  const page = findPage(
    ctx,
    doc,
    (t) =>
      head(t, 4).includes("TOTAL STATE GOVERNMENT BUDGET") &&
      head(t, 4).includes("(Including Informational Budgets)") &&
      t.includes("GOVERNOR'S RECOMMENDED"),
  );
  const r = readRecommendedTotals(ctx.pageText(doc, page), fy);
  const pageLabel = bookPageLabel(ctx, doc, page);
  const v = (f: SummaryFigure): BudgetValue => ({
    amount: f.value,
    receipt: { doc, page, pageLabel, table: totalsTitle, row: f.row, column: r.column },
  });
  const line = (f: SummaryFigure): BudgetLine => ({
    ...normalizeLabel(f.row),
    original: f.row,
    ...v(f),
  });
  const total = (
    measure: BudgetTotal["measure"],
    scope: BudgetTotal["scope"],
    f: SummaryFigure,
  ): BudgetTotal => ({
    measure,
    scope,
    basisKey: BASIS.bill.key,
    basis: BASIS.bill.text,
    value: v(f),
  });
  const tableOf = (
    id: string,
    dimension: BudgetTable["dimension"],
    title: string,
    ls: SummaryFigure[],
  ): BudgetTable => ({
    id,
    measure: "spending",
    scope: "all_funds",
    dimension,
    basisKey: BASIS.bill.key,
    precision: 1,
    title,
    total: v(r.total),
    lines: ls.map(line),
  });
  return {
    page,
    totals: [
      total("spending", "all_funds", r.total),
      total("spending", "general_fund", r.general),
      total("authorized_positions", "all_funds", r.fte),
    ],
    byFund: tableOf("spending-by-fund", "fund", `${totalsTitle}: FUNDING SOURCE`, [
      r.general,
      r.federal,
      r.other,
    ]),
    byObject: tableOf("spending-by-object", "category", `${totalsTitle}: EXPENDITURE DETAIL`, [
      r.personalServices,
      r.operatingExpenses,
    ]),
  };
}

function generalFundBase(ctx: PlaceContext, fy: number): BudgetTable {
  const doc = ids(fy).summaryBook;
  const page = findPage(ctx, doc, (t) => head(t, 4).includes("GENERAL FUND BASE BUDGET"));
  const base = readGeneralFundBase(ctx.pageText(doc, page), fy);
  const title = `GOVERNOR RECOMMENDED FY${fy}: GENERAL FUND BASE BUDGET`;
  const pageLabel = bookPageLabel(ctx, doc, page);
  const cite = (f: SummaryFigure): BudgetCite => ({
    doc,
    page,
    pageLabel,
    table: title,
    row: f.row,
    column: base.column,
  });
  return {
    id: "general-fund-by-department",
    measure: "spending",
    scope: "general_fund",
    dimension: "department",
    basisKey: BASIS.bill.key,
    precision: 1,
    title,
    total: { amount: base.total.value, receipt: cite(base.total) },
    lines: base.lines
      .filter((f) => f.value !== 0)
      .map((f) => ({
        ...normalizeLabel(f.row),
        original: f.row,
        amount: f.value,
        receipt: cite(f),
      })),
  };
}

interface Receipts {
  total: BudgetTotal;
  table: BudgetTable;
  column: string;
}

function receipts(
  ctx: PlaceContext,
  doc: string,
  fy: number,
  edition: string,
  pageLabelOf: (page: number) => string,
): Receipts {
  const page = findPage(ctx, doc, (t) => /^\s*GENERAL FUND RECEIPTS\s*$/m.test(head(t, 3)));
  const header = readReceiptsHeader(ctx.pageText(doc, page), fy);
  const column = `Fiscal Year ${fy} ${edition}, General Fund Receipts: ${header}`;
  const table = layoutTable(ctx, {
    id: "general-fund-receipts",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: BASIS.receipts.key,
    precision: 1,
    doc,
    page,
    pageLabel: pageLabelOf(page),
    title: "Budgeted revenue estimate (General Fund Receipts)",
    layout: {
      start: /^\s*FY\d{4}\s+FY\d{4}\s+FY\d{4}\s+FY\d{4}\s*$/,
      end: /^GRAND TOTAL$/,
      columns: 4,
      skip: /^\s*(ONGOING RECEIPTS|ONE.TIME RECEIPTS|SUBTOTAL \()/,
    },
    column: 3,
    columnLabel: column,
  });
  return {
    column,
    table,
    total: {
      measure: "revenue",
      scope: "general_fund",
      basisKey: BASIS.receipts.key,
      basis: BASIS.receipts.text,
      value: table.total,
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Dates

function journalEvent(
  ctx: PlaceContext,
  journal: Journal,
  doc: string,
  kind: BudgetEvent["kind"],
  label: string,
  date: string,
  quote: string,
): BudgetEvent {
  const page = findPage(ctx, doc, (t) => t.replace(/\s+/g, " ").includes(quote));
  return quotedEvent(ctx, {
    kind,
    date,
    label,
    status: "held",
    receipt: {
      doc,
      page,
      pageLabel: `PDF page ${page}`,
      table: journalTitle(journal),
      row: null,
      column: null,
      quote,
    },
  });
}

function events(ctx: PlaceContext, y: SdYear): BudgetEvent[] {
  const id = ids(y.fy);
  const out: BudgetEvent[] = [];
  if (y.govBill) {
    const j = y.govBill.introduced;
    out.push(
      journalEvent(
        ctx,
        j,
        id.journal(j),
        "proposed_filed",
        `${y.govBill.name}, the Governor's recommended budget for fiscal year ${y.fy}, is introduced in the ${j.chamber}`,
        j.date,
        `${y.govBill.name}: FOR AN ACT ENTITLED, An Act to appropriate money for the ordinary expenses of`,
      ),
    );
  }
  const act = y.act;
  if (!act) return out;
  const report = act.report === undefined ? act.first : act.report;
  if (report) {
    const doc = id.journal(report);
    const quote = `${act.name} and returns the same with the recommendation that said bill do pass.`;
    const page = findPage(ctx, doc, (t) => t.replace(/\s+/g, " ").includes(quote));
    if (
      !ctx
        .pageText(doc, page)
        .replace(/\s+/g, " ")
        .includes("Joint Committee on Appropriations respectfully reports")
    )
      throw new Error(
        `${doc}: the do-pass report on ${act.name} is not the Joint Committee on Appropriations'`,
      );
    out.push(
      journalEvent(
        ctx,
        report,
        doc,
        "committee_report",
        `The Joint Committee on Appropriations reports ${act.name}, the general bill, to the ${report.chamber} with the recommendation that it pass`,
        report.date,
        quote,
      ),
    );
  }
  for (const j of [act.first, act.second]) {
    const doc = id.journal(j);
    const page = findPage(ctx, doc, (t) => readVote(t, act.name) !== null);
    const vote = readVote(ctx.pageText(doc, page), act.name);
    if (!vote) throw new Error(`${doc}: no vote on ${act.name}`);
    out.push(
      journalEvent(
        ctx,
        j,
        doc,
        "floor_vote",
        `The ${j.chamber} passes ${act.name} (yeas ${vote.yeas}, nays ${vote.nays})`,
        j.date,
        vote.quote,
      ),
    );
  }
  const a = act.approved;
  const doc = id.journal(a);
  const number = Number(act.name.split(" ")[1]);
  const chamber = act.name.startsWith("HB") ? "House" : "Senate";
  const page = findPage(ctx, doc, (t) => readApproval(t, chamber, number) !== null);
  const approval = readApproval(ctx.pageText(doc, page), chamber, number);
  if (!approval) throw new Error(`${doc}: no approval of ${act.name}`);
  out.push(
    journalEvent(
      ctx,
      a,
      doc,
      "adopted",
      `The Governor approves ${act.name}, the General Appropriations Act for fiscal year ${y.fy} (his message, which lists it with other ${chamber} bills, is printed in the ${journalTitle(a)})`,
      approval.date,
      approval.quote,
    ),
  );
  const fyQuote = `fiscal year ending June 30, ${y.fy}`;
  const actPage = findPage(ctx, id.act, (t) => t.replace(/\s+/g, " ").includes(fyQuote));
  out.push(
    quotedEvent(ctx, {
      kind: "fiscal_year_start",
      date: `${y.fy - 1}-07-01`,
      label: `Fiscal year ${y.fy} begins (the act appropriates for the fiscal year ending June 30, ${y.fy})`,
      status: "held",
      receipt: {
        doc: id.act,
        page: actPage,
        pageLabel: `PDF page ${actPage}`,
        table: "Section 1",
        row: null,
        column: null,
        quote: fyQuote,
      },
    }),
  );
  return out;
}

// ---------------------------------------------------------------------------------------------
// Cycles

const REVENUE_NOTE = (header: string, book: string) =>
  `Revenue: the General Fund receipts of the ${book} ("${header}" column), recorded as "Budgeted revenue estimate (General Fund Receipts)": an estimate the budget rests on, not collections. Federal and other fund revenue is not recorded (no such table).`;

const NOT_INCLUDED =
  "Not included: special appropriations made in separate bills (one-time spending, such as the emergency special appropriations of each session), amendments of the prior year's act, continuous appropriations, and capital financed by the Building Authority's bonds outside the act.";

function proposedSnapshot(ctx: PlaceContext, y: SdYear): BudgetSnapshot {
  const id = ids(y.fy);
  const rec = recommended(ctx, y.fy);
  const rev = receipts(ctx, id.summaryBook, y.fy, "Governor's Budget Summary Book", (p) =>
    bookPageLabel(ctx, id.summaryBook, p),
  );
  const notes = [
    `The Governor's recommended budget for fiscal year ${y.fy}, as the Bureau of Finance and Management's Governor's Budget Summary Book prints it: the general bill's totals by fund and the FTE it recommends ("${totalsTitle}", column "RECOMMENDED FY ${y.fy}"). The Summary Book's other tables (special appropriations recommended in separate bills, and the total with them) are not added.`,
  ];
  let tables: BudgetTable[];
  if (y.govBill) {
    const ed: BillEdition = {
      doc: id.govBill,
      name: `${y.govBill.name} (introduced)`,
      numbered: true,
    };
    const bill = readBill(ctx, ed);
    const s = bill.state;
    for (const [what, a, b] of [
      ["total", s.total.value, rec.byFund.total.amount],
      ["general funds", s.general.value, rec.totals[1]?.value.amount],
    ] as const)
      if (a !== b)
        throw new Error(`${ed.doc}: the bill's STATE ${what} ${a} is not the Summary Book's ${b}`);
    const introducedBy = readIntroducedBy(ctx.pageText(id.govBill, 1));
    const billPart = billTables(ed, bill, { byFund: false });
    tables = [rec.byFund, ...billPart.tables, rev.table];
    notes.push(
      `By department, by object and FTE: the general bill as introduced, ${y.govBill.name} ("Introduced by: ${introducedBy}"), each department's totals and the STATE totals. Its STATE totals equal the Summary Book's recommended totals to the dollar (${s.total.printed} in all, ${s.general.printed} general funds) and its FTE (${s.fte.printed}), so its department totals are the Governor's recommendation by department.`,
      "FTE are the full-time equivalent positions the bill sets for each budget unit, recorded as authorized positions (a ceiling the act sets), never as positions filled.",
    );
  } else {
    tables = [rec.byFund, rec.byObject, generalFundBase(ctx, y.fy), rev.table];
    notes.push(
      `By department: general funds only, from the Summary Book's "GENERAL FUND BASE BUDGET" ("TOTAL GENERAL FUND RECOMMENDED"), which groups departments as the Bureau of Finance and Management does (state aid to education, technical colleges and the employee compensation package on their own lines), so its names differ from the department totals of the general bill recorded for other years. The general bill for fiscal year ${y.fy} will be introduced in the 2027 session (from January 12, 2027); all funds and FTE by department are recorded once it is.`,
      'FTE: the Summary Book\'s "Staffing Level FTE" recommended for the general bill, recorded as authorized positions (the general bill sets FTE for each budget unit), never as positions filled.',
    );
  }
  notes.push(
    REVENUE_NOTE(rev.column.replace(/^.*: /, ""), "Governor's Budget Summary Book"),
    NOT_INCLUDED,
  );
  return {
    id: `fy${y.fy}-proposed`,
    fiscalYear: y.fy,
    stage: "proposed",
    stageLabel: "Governor's Recommended Budget",
    role: "budget_year",
    columnLabel: `GOVERNOR'S RECOMMENDED: RECOMMENDED FY ${y.fy}`,
    totals: [...rec.totals, rev.total],
    tables,
    notes,
  };
}

function vetoNote(y: SdYear): string {
  const act = y.act;
  if (!act) return "";
  const base = `Vetoes: none to subtract. ${act.name} as enrolled is the text both chambers passed and the Governor signed; the Legislative Research Council's record of the bill shows it delivered to the Governor and signed, with no veto, and its list of bills the Governor vetoed in the ${y.fy - 1} session names no general bill.`;
  return y.fy === 2023
    ? `${base} One vetoed bill concerned this act: HB 1281 ("to clarify the contents of the general appropriations act for fiscal year 2023, pertaining to certain federal moneys"), vetoed March 28, 2022; the House's vote to override (40 to 30) fell short of two-thirds and the veto was sustained, so HB 1281 never amended the act, and nothing of it is in these figures.`
    : base;
}

function adoptedSnapshot(ctx: PlaceContext, y: SdYear): BudgetSnapshot | null {
  const act = y.act;
  if (!act) return null;
  const id = ids(y.fy);
  const ed: BillEdition = { doc: id.act, name: `${act.name} (enrolled)`, numbered: false };
  const bill = readBill(ctx, ed);
  const { tables, state } = billTables(ed, bill, { byFund: true });
  const value = (f: Figure, title: string): BudgetValue => ({
    amount: f.value,
    receipt: billCite(ed, title, f),
  });
  const stateTitle = `${ed.name}: STATE totals`;
  const total = (
    measure: BudgetTotal["measure"],
    scope: BudgetTotal["scope"],
    f: Figure,
  ): BudgetTotal => ({
    measure,
    scope,
    basisKey: BASIS.bill.key,
    basis: BASIS.bill.text,
    value: value(f, stateTitle),
  });
  const totals = [
    total("spending", "all_funds", state.total),
    total("spending", "general_fund", state.general),
    total("authorized_positions", "all_funds", state.fte),
  ];
  const notes = [
    `The General Appropriations Act for fiscal year ${y.fy} as enrolled (${act.name}, ${y.fy - 1} session): each department's totals and the statewide STATE totals (${state.total.printed} in all, ${state.general.printed} general funds, ${state.fte.printed} FTE). The departments add up to the STATE totals exactly, by fund, and each block's funds and objects add up to its total.`,
    vetoNote(y),
    "FTE are the full-time equivalent positions the act sets for each budget unit, recorded as authorized positions (a ceiling the act sets), never as positions filled.",
    NOT_INCLUDED,
    'Amendments of this act in the next session (the bill "to revise the General Appropriations Act for fiscal year ...") are supplemental appropriations and are not included.',
  ];
  if (y.budgetInBrief && BRIEF_REVENUE_UNREAD.has(y.fy)) {
    notes.push(
      `Revenue is not recorded for this year: the Budget in Brief's General Fund Receipts page (PDF page 7) is set with spaced characters that pdfplumber, the second reading, reads one character at a time ("$ 1 ,0 2 5 ,4"), so none of its figures can be confirmed.`,
    );
  } else if (y.budgetInBrief) {
    const rev = receipts(ctx, id.budgetInBrief, y.fy, "Budget in Brief", (p) =>
      briefPageLabel(ctx, id.budgetInBrief, p),
    );
    totals.push(rev.total);
    tables.push(rev.table);
    notes.push(
      REVENUE_NOTE(
        rev.column.replace(/^.*: /, ""),
        "Bureau of Finance and Management's Budget in Brief (its summary of the budget as the Legislature adopted it)",
      ),
    );
  }
  return {
    id: `fy${y.fy}-adopted`,
    fiscalYear: y.fy,
    stage: "adopted",
    stageLabel: "General Appropriations Act (enacted)",
    role: "budget_year",
    columnLabel: `${act.name} enrolled, General Appropriations Act: amounts appropriated`,
    totals,
    tables,
    notes,
  };
}

function cycleFor(ctx: PlaceContext, y: SdYear): CycleDraft {
  const snapshots: BudgetSnapshot[] = [proposedSnapshot(ctx, y)];
  const adopted = adoptedSnapshot(ctx, y);
  if (adopted) snapshots.push(adopted);
  const notes = [
    `Fiscal year ${y.fy} runs from July 1, ${y.fy - 1} to June 30, ${y.fy}. South Dakota budgets one year at a time.`,
  ];
  if (!y.act)
    notes.push(
      `The General Appropriations Act for fiscal year ${y.fy} will be passed in the 2027 session (January 12 to March 2027); only the Governor's recommendation (December 2026) is recorded so far.`,
    );
  if (y.fy === 2022 || y.fy === 2023)
    notes.push(
      'The general bill introduced for the Governor names only the Committee on Appropriations as its sponsor in this year (from 2023 the bills add "at the request of the Governor"); its statewide totals equal the Governor\'s recommended totals in the Summary Book to the dollar, which is why it is read as the recommendation.',
    );
  return {
    cycle: `fy${y.fy}`,
    cycleLabel: `Fiscal year ${y.fy} (July 1, ${y.fy - 1} to June 30, ${y.fy})`,
    cadence: "annual",
    events: events(ctx, y),
    snapshots,
    notes,
  };
}

export const SOUTH_DAKOTA: PlaceBudgetSpec = {
  placeId: "46",
  placeName: "South Dakota",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  secondReadingFingerprint: true,
  cycles: (ctx) => YEARS.map((y) => cycleFor(ctx, y)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "The budget figure is every appropriation in the General Appropriations Act for fiscal year 2024 (SB 210 of 2023), all funds; Census counts what the state spent after the year.",
          "Not in the budget figure: special appropriations made in separate bills (one-time spending, including federal pandemic-relief funds the Legislature appropriated outside the general bill), continuous appropriations, amendments made in the next session, capital financed by Building Authority bonds, and spending carried forward from appropriations of earlier years; Census counts that spending.",
          "Counted twice in the budget figure, once in Census: internal service funds (the Bureau of Information and Technology and the Bureau of Human Resources and Administration, among others, bill the departments, whose appropriations pay them).",
          "In the budget figure but outside or partly outside Census general expenditure: informational budgets of authorities and boards the act lists (the South Dakota Housing Development Authority keeps its own accounts outside the state treasury), and the administration of trust funds such as the South Dakota Retirement System.",
        ],
      },
    ],
    unavailable: null,
  },
};
