// West Virginia (state government). Fiscal year July 1 to June 30, named for the year it ends. The
// budget is annual: each January the Governor submits the Executive Budget and a Budget Bill, the
// Legislature passes the Budget Bill (Senate and House bills "by request of the Executive"), and the
// Governor approves it, with or without line-item deletions and reductions.
//
// Proposed: the Governor's Proposed Budget Bill as the State Budget Office posts it
// (budget.wv.gov/executive-budget/archives): Title II, Section 1 (general revenue) by account
// (spending unit), every Title II section total, and their sum (the all-funds figure, derived). The
// Executive Budget's Volume I statement "General Revenue Fund: Revenues, Expenditures, and Changes
// in Cash Balance" gives the budget year's General Revenue Fund revenue estimate (recorded as a
// budgeted revenue estimate, under the lead's ruling) and its recommended general revenue
// appropriation, which must equal the bill's Section 1 total.
//
// Adopted: the Legislature's enrolled Budget Bill (budget.wv.gov/approved-budget), read the same
// way, but only where the Governor's line-item vetoes do not touch the figures, because the
// enrolled bill prints the appropriations as passed and the Governor's veto letters (and the
// journal pages that print them) are scanned images, which this pipeline does not read. Under the
// lead's veto clarification (docs/budgets-requests.md, from Nebraska) the enacted figure must leave
// out sustained vetoes. So:
// - Where the bill record says "Approved by Governor" with no deletions or reductions (FY 2021,
//   2022, 2024), every section of the enrolled bill is recorded.
// - Where it records deletions or reductions, the next year's Executive Budget states the year's
//   general revenue appropriation as the State Budget Office carries it after the Governor's action
//   ("FY 2025 Appropriations (FY 2025 Budget Bill) (SB 200)", net of vetoes; or the bill's total
//   and a separate "Governor Vetoes" line, for FY 2026). If that statement equals the enrolled
//   Section 1 total and prints no veto line (FY 2023), no veto reduced general revenue, and the
//   enrolled Section 1 is recorded by account; the other sections are not (the deletions fell
//   there, in amounts we cannot read). Otherwise (FY 2025, 2026) only the general revenue total is
//   recorded, from the statement, as a restatement, and labeled so.
// - FY 2027 (SB 250 of 2026, approved "with deletions and reductions") has no adopted snapshot yet:
//   the FY 2028 Executive Budget, due in January 2027, will print the figure after vetoes.
//
// Dates come from the Legislature's bill record of the enacted bill (www.wvlegislature.gov
// Bill_Status: introduction, each chamber's passage, the concurrence vote and the Governor's
// approval) and the enrolled bill's definition of the fiscal year.
//
// Revenue by source: Volume I's "General Revenue Fund Statement of Revenues by Source" (thousands),
// the budget year's column ("FY 2027" over "Estimate"), labeled "Budgeted revenue estimate (...)";
// the stage comes from the edition through the alias the lead approved (./aliases.ts). The enacted
// bill adopts no revenue, so adopted snapshots have none.
//
// Not recorded: positions (the bill appropriates no positions; Volume I's FTE schedules
// are not read); the Governor's adjustment letters (amendments to the proposal during the session);
// supplemental appropriations (later acts amending the budget); nonappropriated special revenue
// and federal funds, which are outside the bill.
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
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  readGeneralRevenue,
  readSectionTotals,
  revenueBySourceColumn,
  statementLine,
  wholeDocumentPages,
  type BillFigure,
  type GeneralRevenueSection,
  type SectionTotal,
} from "./bill.ts";

const TERMS =
  "Public record of the State of West Virginia; no license stated, reused as a public record with attribution";
const BUDGET_OFFICE = "West Virginia State Budget Office (Department of Revenue)";
const LEGISLATURE = "West Virginia Legislature";
const media = (n: number) => `https://budget.wv.gov/media/${n}/download?inline`;

const GR_BASIS_KEY = "general-revenue-appropriations";
const GR_BASIS =
  "General Revenue Fund appropriations in Title II, Section 1 of the Budget Bill, including the general revenue claims against the state awarded in Section 8. Excludes Section 9 appropriations from the general revenue surplus accrued in the prior year and supplemental appropriations made after the bill.";
const ALL_BASIS_KEY = "budget-bill-title-ii-sections";
const ALL_BASIS =
  "Every section total of Title II of the Budget Bill added together: general revenue, the State Road Fund, other (appropriated special revenue) funds, lottery, excess lottery, federal funds, federal block grants, and the surplus-accrued and special revenue sections. Transfers between funds (such as the $65 million excess lottery transfer to the General Revenue Fund) are counted in both funds. Nonappropriated special revenue and nonappropriated federal funds are outside the bill.";
const REVENUE_BASIS_KEY = "general-revenue-fund-estimate";

interface Year {
  fy: number;
  /** Governor's Proposed Budget Bill (budget.wv.gov media id). */
  proposedBill: number;
  /** Executive Budget Volume I for this year (media id) and the page of its GRF cash statement. */
  volume1: number;
  statementPage: number;
  /** The enrolled bill. */
  enrolled: number;
  bill: { chamber: "Senate" | "House"; number: number; session: number };
}

const YEARS: Year[] = [
  {
    fy: 2021,
    proposedBill: 220,
    volume1: 222,
    statementPage: 23,
    enrolled: 47,
    bill: { chamber: "Senate", number: 150, session: 2020 },
  },
  {
    fy: 2022,
    proposedBill: 225,
    volume1: 227,
    statementPage: 23,
    enrolled: 43,
    bill: { chamber: "House", number: 2022, session: 2021 },
  },
  {
    fy: 2023,
    proposedBill: 231,
    volume1: 232,
    statementPage: 15,
    enrolled: 51,
    bill: { chamber: "Senate", number: 250, session: 2022 },
  },
  {
    fy: 2024,
    proposedBill: 235,
    volume1: 237,
    statementPage: 15,
    enrolled: 45,
    bill: { chamber: "House", number: 2024, session: 2023 },
  },
  {
    fy: 2025,
    proposedBill: 240,
    volume1: 242,
    statementPage: 15,
    enrolled: 50,
    bill: { chamber: "Senate", number: 200, session: 2024 },
  },
  {
    fy: 2026,
    proposedBill: 245,
    volume1: 246,
    statementPage: 21,
    enrolled: 46,
    bill: { chamber: "House", number: 2026, session: 2025 },
  },
  {
    fy: 2027,
    proposedBill: 3,
    volume1: 4,
    statementPage: 20,
    enrolled: 271,
    bill: { chamber: "Senate", number: 250, session: 2026 },
  },
];

const billName = (y: Year) => `${y.bill.chamber} Bill ${y.bill.number}`;
const enrolledTitle = (y: Year) =>
  `Enrolled Committee Substitute for ${billName(y)} (${y.bill.session} Regular Session): an act making appropriations of public money out of the Treasury, fiscal year ${y.fy}`;
const proposedTitle = (y: Year) => `Governor's Proposed Budget Bill FY ${y.fy}`;
const volume1Title = (y: Year) =>
  `Governor's Recommended FY ${y.fy} Budget: Executive Budget, Volume I Budget Report`;
const historyUrl = (y: Year) =>
  `https://www.wvlegislature.gov/Bill_Status/Bills_history.cfm?input=${y.bill.number}&year=${y.bill.session}&sessiontype=RS&btype=bill`;

const id = {
  proposed: (y: Year) => `proposed-bill-fy${y.fy}`,
  volume1: (y: Year) => `executive-budget-vol1-fy${y.fy}`,
  enrolled: (y: Year) => `enrolled-bill-fy${y.fy}`,
  history: (y: Year) => `bill-history-fy${y.fy}`,
};

const DOCUMENTS: DocumentSpec[] = YEARS.flatMap((y) => [
  {
    id: id.proposed(y),
    title: proposedTitle(y),
    publisher: BUDGET_OFFICE,
    url: media(y.proposedBill),
    format: "pdf" as const,
    file: `fy${y.fy}-governors-proposed-budget-bill.pdf`,
    coversYear: y.fy,
    terms: TERMS,
  },
  {
    id: id.volume1(y),
    title: volume1Title(y),
    publisher: BUDGET_OFFICE,
    url: media(y.volume1),
    format: "pdf" as const,
    file: `fy${y.fy}-executive-budget-volume-1.pdf`,
    coversYear: y.fy,
    terms: TERMS,
  },
  {
    id: id.enrolled(y),
    title: enrolledTitle(y),
    publisher: LEGISLATURE,
    url: media(y.enrolled),
    format: "pdf" as const,
    file: `fy${y.fy}-enrolled-budget-bill.pdf`,
    coversYear: y.fy,
    terms: TERMS,
  },
  {
    id: id.history(y),
    title: `Bill history: ${billName(y)}, ${y.bill.session} Regular Session (the Budget Bill for fiscal year ${y.fy})`,
    publisher: LEGISLATURE,
    url: historyUrl(y),
    format: "html" as const,
    file: `fy${y.fy}-bill-history.html`,
    coversYear: y.fy,
    terms: TERMS,
  },
]);

// Whole-document page text, one pdftotext run per document (the bills run to 220 pages).
const PAGES = new Map<string, string[]>();
function pagesOf(ctx: PlaceContext, docId: string): string[] {
  let pages = PAGES.get(docId);
  if (!pages) {
    pages = wholeDocumentPages(ctx.doc(docId).absPath);
    PAGES.set(docId, pages);
  }
  return pages;
}

/** "printed page 85": the page's folio, the last line that is a number alone. */
function folio(pages: string[], page: number): string {
  const lines = (pages[page - 1] ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
  const last = [...lines].reverse().find((l) => /^\d{1,3}$/.test(l));
  return last ? `printed page ${last}` : `PDF page ${page}`;
}

interface BillReading {
  docId: string;
  /** The column as recorded: the edition, then the bill's own heading. */
  edition: string;
  gr: GeneralRevenueSection;
  sections: SectionTotal[];
  pages: string[];
}

function readBill(ctx: PlaceContext, docId: string, edition: string): BillReading {
  const pages = pagesOf(ctx, docId);
  const gr = readGeneralRevenue(pages);
  const sections = readSectionTotals(pages);
  const s1 = sections.find((s) => s.section === 1);
  if (!s1 || s1.amount !== gr.total.amount || s1.page !== gr.total.page)
    throw new Error(`${docId}: the Section 1 total is read two ways that disagree`);
  return { docId, edition, gr, sections, pages };
}

const GR_TABLE = "Title II, Section 1. Appropriations from general revenue";
const SECTIONS_TABLE = "Title II – Appropriations: section totals";

function grTable(r: BillReading, stage: "proposed" | "adopted"): BudgetTable {
  const column = `${r.edition}: General Revenue Fund`;
  const counts = new Map<string, number>();
  for (const a of r.gr.accounts) counts.set(a.name, (counts.get(a.name) ?? 0) + 1);
  const cite = (page: number, row: string, table = GR_TABLE): BudgetCite => ({
    doc: r.docId,
    page,
    pageLabel: folio(r.pages, page),
    table,
    row,
    column,
  });
  const lines: BudgetLine[] = r.gr.accounts.map((a) => {
    // Two accounts may share a name (two "Division of Administrative Services"); the fund tells them apart.
    const original = (counts.get(a.name) ?? 0) > 1 ? `${a.name} (Fund ${a.fund})` : a.name;
    const { key, name } = normalizeLabel(original);
    return { key, name, original, amount: a.amount, receipt: cite(a.page, original) };
  });
  if (r.gr.claims.amount > 0) {
    const original = "Awards for claims against the state (general revenue funds, Section 8)";
    const { key, name } = normalizeLabel(original);
    lines.push({
      key,
      name,
      original,
      amount: r.gr.claims.amount,
      receipt: cite(
        r.gr.claims.page,
        r.gr.claims.label,
        "Title II, Section 8. Awards for claims against the state",
      ),
    });
  }
  return {
    id: "general-revenue-by-account",
    measure: "spending",
    scope: "general_fund",
    dimension: "department",
    basisKey: GR_BASIS_KEY,
    precision: 1,
    title: `${GR_TABLE} (${stage}), by account`,
    total: { amount: r.gr.total.amount, receipt: cite(r.gr.total.page, r.gr.total.label) },
    lines,
  };
}

function grTotal(table: BudgetTable): BudgetTotal {
  return {
    measure: "spending",
    scope: "general_fund",
    basisKey: GR_BASIS_KEY,
    basis: GR_BASIS,
    value: table.total,
  };
}

function sectionsTableAndTotal(r: BillReading, stage: "proposed" | "adopted") {
  const column = `${r.edition}: Total TITLE II`;
  const cite = (s: BillFigure): BudgetCite => ({
    doc: r.docId,
    page: s.page,
    pageLabel: folio(r.pages, s.page),
    table: SECTIONS_TABLE,
    row: s.label,
    column,
  });
  const lines: BudgetLine[] = r.sections.map((s) => {
    const { key, name } = normalizeLabel(s.label);
    return { key, name, original: s.label, amount: s.amount, receipt: cite(s) };
  });
  const sum = r.sections.reduce((a, s) => a + s.amount, 0);
  const first = r.sections[0] as SectionTotal;
  const value: BudgetValue = {
    amount: sum,
    receipt: {
      ...cite(first),
      row: "All Title II sections",
      derived: {
        method: `${stage} all-funds appropriation = the sum of the ${r.sections.length} section totals Title II of the ${stage === "proposed" ? "Governor's proposed" : "enrolled"} Budget Bill prints (the bill prints no grand total)`,
        inputs: r.sections.map(cite),
      },
    },
  };
  const table: BudgetTable = {
    id: "title-ii-sections",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: ALL_BASIS_KEY,
    precision: 1,
    title: `${SECTIONS_TABLE} (${stage})`,
    total: value,
    lines,
  };
  const total: BudgetTotal = {
    measure: "spending",
    scope: "all_funds",
    basisKey: ALL_BASIS_KEY,
    basis: ALL_BASIS,
    value,
  };
  return { table, total };
}

const STATEMENT_TABLE = "General Revenue Fund: Revenues, Expenditures, and Changes in Cash Balance";

/** A line of the State Budget Office's GRF statement in a Volume I, with its receipt. */
function statementFigure(
  ctx: PlaceContext,
  y: Year,
  row: RegExp,
  column: (label: string) => string | null,
) {
  const pages = pagesOf(ctx, id.volume1(y));
  const text = pages[y.statementPage - 1] as string;
  if (!text.includes("Changes in Cash Balance"))
    throw new Error(
      `${id.volume1(y)} p${y.statementPage} is not the General Revenue Fund statement`,
    );
  const line = statementLine(text, row);
  const value: BudgetValue = {
    amount: line.amount,
    receipt: {
      doc: id.volume1(y),
      page: y.statementPage,
      pageLabel: folio(pages, y.statementPage),
      table: STATEMENT_TABLE,
      row: line.label,
      column: column(line.label),
    },
  };
  return { ...line, value };
}

const REVENUE_TABLE = "General Revenue Fund Statement of Revenues by Source";

/** Volume I's General Revenue Fund revenue by source, the budget year's "Estimate" column. */
function revenueBySource(ctx: PlaceContext, y: Year): BudgetTable {
  const doc = id.volume1(y);
  const pages = pagesOf(ctx, doc);
  const found = pages
    .map((p, i) =>
      /^\s*Sources? of Revenue\s+Collections/m.test(p) && p.includes("Personal Income Tax")
        ? i + 1
        : 0,
    )
    .filter((p) => p > 0);
  const page = found[0];
  if (found.length !== 1 || page === undefined)
    throw new Error(
      `${doc}: ${found.length} pages print the General Revenue Fund revenue by source`,
    );
  const column = revenueBySourceColumn(ctx.pageText(doc, page), y.fy);
  return layoutTable(ctx, {
    id: "general-revenue-by-source",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: REVENUE_BASIS_KEY,
    precision: 1000,
    scale: 1000,
    doc,
    page,
    pageLabel: folio(pages, page),
    title: `Budgeted revenue estimate (${REVENUE_TABLE})`,
    layout: {
      start: /^\s*Sources? of Revenue\s+Collections/,
      end: /^Total$/,
      columns: 9,
      // A footnote mark printed alone on its line (FY 2021 to 2023 books).
      skip: /^\s*\d\s*$/,
    },
    column,
    columnLabel: `${volume1Title(y)}: ${REVENUE_TABLE}: FY ${y.fy} Estimate`,
  });
}

function proposedSnapshot(ctx: PlaceContext, y: Year): BudgetSnapshot {
  const r = readBill(ctx, id.proposed(y), proposedTitle(y));
  const gr = grTable(r, "proposed");
  const { table: sections, total: all } = sectionsTableAndTotal(r, "proposed");
  // The Executive Budget's recommended general revenue appropriation is the bill's Section 1.
  const rec = statementFigure(
    ctx,
    y,
    new RegExp(`FY ?${y.fy} Appropriations \\(FY ${y.fy} Budget Bill\\)`),
    () => null,
  );
  if (rec.amount !== gr.total.amount)
    throw new Error(
      `FY ${y.fy}: the Executive Budget recommends ${rec.amount} of general revenue appropriations, the proposed bill's Section 1 totals ${gr.total.amount}`,
    );
  const revenue = statementFigure(
    ctx,
    y,
    new RegExp(`FY ${y.fy} (General )?Revenue Estimate`),
    () => null,
  );
  const revenueTotal: BudgetTotal = {
    measure: "revenue",
    scope: "general_fund",
    basisKey: REVENUE_BASIS_KEY,
    basis: `Budgeted revenue estimate (${STATEMENT_TABLE}): the Governor's official estimate of General Revenue Fund collections for fiscal year ${y.fy}, which the recommended general revenue appropriations rest on (the Legislature may not appropriate more). An estimate, not actual collections.`,
    value: revenue.value,
  };
  return {
    id: `fy${y.fy}-proposed`,
    fiscalYear: y.fy,
    stage: "proposed",
    stageLabel: "Governor's Proposed Budget Bill",
    role: "budget_year",
    columnLabel: `${proposedTitle(y)}: General Revenue Fund`,
    totals: [grTotal(gr), all, revenueTotal],
    tables: [gr, sections, revenueBySource(ctx, y)],
    notes: [
      `The Governor's Budget Bill as the State Budget Office posts it with the Executive Budget. Its general revenue total equals the recommended FY ${y.fy} appropriations in the Executive Budget's ${STATEMENT_TABLE} (Volume I, PDF page ${y.statementPage}).`,
      "The all-funds figure adds the bill's Title II section totals, which the bill prints without a grand total; transfers between funds are counted in both funds.",
      "The Governor's adjustment letters (changes to the proposal sent during the session) are not recorded.",
    ],
  };
}

interface Approval {
  event: BudgetEvent;
  vetoes: boolean;
}

/** The bill record's events; whether the Governor approved it with deletions or reductions. */
function historyEvents(ctx: PlaceContext, y: Year): Approval & { events: BudgetEvent[] } {
  const doc = id.history(y);
  const text = ctx.htmlText(doc);
  if (!text.includes(billName(y)) && !text.includes(`Bill ${y.bill.number}`))
    throw new Error(`${doc} is not the record of ${billName(y)}`);
  const date = (mmddyy: string) => {
    const [m, d, yy] = mmddyy.split("/");
    return `20${yy}-${m}-${d}`;
  };
  const cite = (quote: string) => ({
    doc,
    page: null,
    pageLabel: "Bill history (Bill Status page)",
    table: "Bill history",
    row: null,
    column: null,
    quote,
  });
  const events: BudgetEvent[] = [];
  const intro = [...text.matchAll(/Introduced in (Senate|House) (\d\d\/\d\d\/\d\d)/g)].at(-1);
  if (!intro) throw new Error(`${doc}: no introduction`);
  events.push(
    quotedEvent(ctx, {
      kind: "proposed_filed",
      date: date(intro[2] as string),
      label: `The Governor's Budget Bill (${billName(y)}) introduced in the ${intro[1]} by request of the Executive`,
      status: "held",
      receipt: cite(intro[0]),
    }),
  );
  for (const m of text.matchAll(/Committee substitute reported (\d\d\/\d\d\/\d\d)/g))
    events.push(
      quotedEvent(ctx, {
        kind: "committee_report",
        date: date(m[1] as string),
        label: `Committee substitute for ${billName(y)} reported (Finance)`,
        status: "held",
        receipt: cite(m[0]),
      }),
    );
  const votes =
    /(Passed (Senate|House) \(Roll No\. \d+\)|(House|Senate) [A-Za-z ]*(?:concurred|amended)[^0-9()]*?passed bill \(Roll No\. \d+\)) (\d\d\/\d\d\/\d\d)/g;
  for (const m of text.matchAll(votes))
    events.push(
      quotedEvent(ctx, {
        kind: "floor_vote",
        date: date(m[4] as string),
        label: `${billName(y)}: ${m[1]}`,
        status: "held",
        receipt: cite(m[0]),
      }),
    );
  const approvals = [
    ...text.matchAll(
      /(Approved by Governor[^0-9]*?) ?(\d{1,2}\/\d{1,2}\/\d{2,4}) (\d\d\/\d\d\/\d\d)/g,
    ),
  ];
  // The record lists the approval three times (the bill's own entry and each journal's); the
  // bill's own entry is the one without "- House Journal" or "- Senate Journal".
  const own = approvals.filter(
    (m) =>
      !text
        .slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 20)
        .includes("Journal"),
  );
  const approval = own[0] ?? approvals[0];
  if (!approval) throw new Error(`${doc}: no approval by the Governor`);
  const vetoes = (approval[1] as string).includes("with");
  if (approvals.some((m) => (m[1] as string).includes("with") !== vetoes))
    throw new Error(`${doc}: the approval entries disagree on deletions or reductions`);
  const event = quotedEvent(ctx, {
    kind: "adopted",
    date: date(approval[3] as string),
    label: vetoes
      ? `${(approval[1] as string).trim()} (line-item vetoes)`
      : `Approved by the Governor without line-item vetoes`,
    status: "held",
    receipt: cite(approval[0]),
  });
  events.push(event);
  return { events, event, vetoes };
}

function fiscalYearStart(ctx: PlaceContext, y: Year): BudgetEvent {
  const doc = id.enrolled(y);
  const pages = pagesOf(ctx, doc);
  const quote = `period from July 1, ${y.fy - 1}, through June 30, ${y.fy}`;
  const page = pages.findIndex((p) => p.replace(/\s+/g, " ").includes(quote)) + 1;
  if (page < 1) throw new Error(`${doc}: the fiscal year's definition not found`);
  return quotedEvent(ctx, {
    kind: "fiscal_year_start",
    date: `${y.fy - 1}-07-01`,
    label: `Fiscal year ${y.fy} begins`,
    status: "held",
    receipt: {
      doc,
      page,
      pageLabel: folio(pages, page),
      table: "Title I, Sec. 2. Definitions",
      row: null,
      column: null,
      quote,
    },
  });
}

const enrolledEdition = (y: Year) =>
  `Enrolled Committee Substitute for ${billName(y)} (${y.bill.session} Regular Session), Title II – Appropriations`;

function adoptedSnapshot(
  ctx: PlaceContext,
  y: Year,
  vetoes: boolean,
): { snapshot: BudgetSnapshot | null; notes: string[] } {
  const next = YEARS.find((n) => n.fy === y.fy + 1);
  const r = readBill(ctx, id.enrolled(y), enrolledEdition(y));
  if (!vetoes) {
    const gr = grTable(r, "adopted");
    const { table: sections, total: all } = sectionsTableAndTotal(r, "adopted");
    if (next) {
      const said = statementFigure(
        ctx,
        next,
        new RegExp(`FY ${y.fy} Appropriations \\(FY ${y.fy} Budget Bill\\)(?!.*[Vv]eto)`),
        () => null,
      );
      if (said.amount !== gr.total.amount)
        throw new Error(
          `FY ${y.fy}: the next Executive Budget states ${said.amount}, the enrolled Section 1 totals ${gr.total.amount}`,
        );
    }
    return {
      snapshot: {
        id: `fy${y.fy}-adopted`,
        fiscalYear: y.fy,
        stage: "adopted",
        stageLabel: "Enrolled Budget Bill (approved without line-item vetoes)",
        role: "budget_year",
        columnLabel: `${enrolledEdition(y)}: General Revenue Fund`,
        totals: [grTotal(gr), all],
        tables: [gr, sections],
        notes: [
          `The Governor approved ${billName(y)} with no deletions or reductions (the Legislature's bill record), so the enrolled bill's figures are the enacted budget.`,
          "The all-funds figure adds the bill's Title II section totals, which the bill prints without a grand total; transfers between funds are counted in both funds.",
          "Supplemental appropriations made later in the year amend the budget and are not included.",
        ],
      },
      notes: [],
    };
  }
  if (!next)
    return {
      snapshot: null,
      notes: [
        `No adopted snapshot yet: the Governor approved ${billName(y)} with deletions and reductions, listed only in his veto letter, which the State Budget Office and the Senate Journal publish as scanned images. The enrolled bill prints the appropriations before the vetoes, so it is not recorded as the enacted budget. The FY ${y.fy + 1} Executive Budget (January ${y.fy}) will state the general revenue appropriation after the vetoes.`,
      ],
    };
  // The next Executive Budget's statement of the year's general revenue appropriation.
  const column = (label: string) => label;
  const stated = statementFigure(
    ctx,
    next,
    new RegExp(`FY ${y.fy} Appropriations \\(FY ${y.fy} Budget Bill\\)(?!.*[Vv]eto)`),
    column,
  );
  const statementPage = pagesOf(ctx, id.volume1(next))[next.statementPage - 1] ?? "";
  const vetoLines = statementPage
    .split("\n")
    .filter((l) => new RegExp(`FY ${y.fy} Appropriations.*[Vv]eto`).test(l)).length;
  const notes = [
    `The Governor approved ${billName(y)} with deletions and/or reductions. His veto letter is published only as scanned images, so the enrolled bill (which prints the appropriations before the vetoes) is not recorded, and only the general revenue total is: the State Budget Office's statement of the FY ${y.fy} general revenue appropriation in the FY ${next.fy} Executive Budget (${STATEMENT_TABLE}, Volume I, PDF page ${next.statementPage}).`,
  ];
  let value: BudgetValue;
  let columnLabel: string;
  if (vetoLines === 0) {
    if (stated.amount === r.gr.total.amount) {
      // The statement carries the enrolled amount: no veto reduced general revenue. The deletions
      // fell in other sections, so Section 1 is recorded by account and the other sections are not.
      const gr = grTable(r, "adopted");
      return {
        snapshot: {
          id: `fy${y.fy}-adopted`,
          fiscalYear: y.fy,
          stage: "adopted",
          stageLabel: "Enrolled Budget Bill, general revenue (no general revenue item vetoed)",
          role: "budget_year",
          columnLabel: `${enrolledEdition(y)}: General Revenue Fund`,
          totals: [grTotal(gr)],
          tables: [gr],
          notes: [
            `The Governor approved ${billName(y)} with deletions. The State Budget Office's statement of the FY ${y.fy} general revenue appropriation in the FY ${next.fy} Executive Budget (${STATEMENT_TABLE}, Volume I, PDF page ${next.statementPage}) equals the enrolled Section 1 total and lists no veto, so no general revenue appropriation was vetoed and Section 1 is recorded as enrolled.`,
            "The other sections (State Road Fund, special revenue, lottery, federal funds) are not recorded and there is no all-funds figure: the deletions are listed only in the Governor's veto letter, published as scanned images.",
          ],
        },
        notes: [],
      };
    }
    value = stated.value;
    columnLabel = stated.label;
    notes.push(
      `The statement carries the appropriation at ${stated.amount.toLocaleString("en-US")}, ${(r.gr.total.amount - stated.amount).toLocaleString("en-US")} less than the enrolled Section 1 total of ${r.gr.total.amount.toLocaleString("en-US")}, and prints no separate veto line: the State Budget Office's figure after the Governor's deletions.`,
    );
    if (stated.amount > r.gr.total.amount)
      throw new Error(`FY ${y.fy}: the stated appropriation exceeds the enrolled one`);
  } else {
    const veto = statementFigure(
      ctx,
      next,
      new RegExp(`FY ${y.fy} Appropriations.*[Vv]eto`),
      column,
    );
    if (stated.amount !== r.gr.total.amount)
      throw new Error(
        `FY ${y.fy}: the statement's bill amount ${stated.amount} is not the enrolled Section 1 total ${r.gr.total.amount}`,
      );
    value = {
      amount: stated.amount - veto.amount,
      receipt: {
        ...stated.value.receipt,
        row: `${stated.label}, less ${veto.label}`,
        column: `${stated.label}, less ${veto.label}`,
        derived: {
          method: `adopted general revenue appropriation for FY ${y.fy} after the Governor's vetoes = the FY ${y.fy} Budget Bill's general revenue appropriations less the Governor's general revenue vetoes, both as the State Budget Office's statement prints them (the bill amount equals the enrolled bill's Section 1 total)`,
          inputs: [stated.value.receipt, veto.value.receipt],
        },
      },
    };
    columnLabel = `${stated.label}, less ${veto.label}`;
    notes.push(
      `The statement prints the enrolled amount, ${stated.amount.toLocaleString("en-US")}, and the Governor's vetoes, ${veto.amount.toLocaleString("en-US")}, on separate lines; the recorded figure is the first less the second.`,
    );
  }
  return {
    snapshot: {
      id: `fy${y.fy}-adopted`,
      fiscalYear: y.fy,
      stage: "adopted",
      stageLabel: `Adopted FY ${y.fy} general revenue, after the Governor's line-item vetoes, as restated in the FY ${next.fy} Executive Budget`,
      role: "prior_year_restated",
      columnLabel,
      totals: [
        {
          measure: "spending",
          scope: "general_fund",
          basisKey: GR_BASIS_KEY,
          basis: `${GR_BASIS} After the Governor's line-item vetoes.`,
          value,
        },
      ],
      tables: [],
      notes: [
        ...notes,
        "The other sections and the all-funds figure are not recorded, since their vetoes are listed only in the scanned letter. Supplemental appropriations made later in the year are not included.",
      ],
    },
    notes: [],
  };
}

function cycle(ctx: PlaceContext, y: Year): CycleDraft {
  const history = historyEvents(ctx, y);
  const proposed = proposedSnapshot(ctx, y);
  const adopted = adoptedSnapshot(ctx, y, history.vetoes);
  return {
    cycle: `fy${y.fy}`,
    cycleLabel: `Fiscal year ${y.fy} (July 1, ${y.fy - 1} to June 30, ${y.fy})`,
    cadence: "annual",
    events: [...history.events, fiscalYearStart(ctx, y)],
    snapshots: adopted.snapshot ? [proposed, adopted.snapshot] : [proposed],
    notes: [
      `The Budget Bill for fiscal year ${y.fy} was ${billName(y)} of the ${y.bill.session} Regular Session. Proposed figures come from the Governor's Proposed Budget Bill; adopted figures from the enrolled bill, or where the Governor's vetoes change them, from the State Budget Office's next Executive Budget.`,
      ...adopted.notes,
    ],
  };
}

export const WEST_VIRGINIA: PlaceBudgetSpec = {
  placeId: "54",
  placeName: "West Virginia",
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
          "The budget's all-funds figure adds every section of the Budget Bill, so transfers between funds (the $65 million excess lottery transfer to the General Revenue Fund, lottery transfers to other funds) count twice; Census counts each dollar once.",
          "Nonappropriated special revenue funds and nonappropriated federal funds (much of higher education's own revenue, many trust and federal pass-through accounts) are outside the bill and in Census's spending.",
          "Section 9 appropriates the prior year's general revenue surplus ($1,165,478,000 for FY 2024): one-time money that is in the bill and spent over several years.",
          "Supplemental appropriations enacted during the year (the 2023 extraordinary sessions) and reappropriated balances from earlier years are spent in the year but are not in the bill.",
          "The budget is a plan made before the year; Census counts what was spent. Utilities, liquor stores and insurance trusts (pensions, unemployment, workers' compensation) are outside Census general expenditure.",
        ],
      },
    ],
    unavailable: null,
  },
};
