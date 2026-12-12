// State of Mississippi. Fiscal year July 1 to June 30, named for the year it ends. Mississippi
// budgets one year at a time: agencies submit requests on August 1; in November the Joint
// Legislative Budget Committee (JLBC) adopts the revenue estimate, and in December it adopts its
// Budget Recommendation (the "Memorandum", prepared by the Legislative Budget Office, LBO); the
// Governor publishes an Executive Budget Recommendation (EBR) under Section 27-103-139; the
// Legislature passes some eighty appropriation bills by the end of its session (spring), and the
// Governor may veto items (Constitution, Article IV, Section 73).
//
// Proposed (two versions a year where both are published):
// - JLBC's Budget Recommendation, its LBOIS report "Summary Report of General Fund Agencies (and of
//   Special Fund Agencies) By Function of Government", column "<yyyy> LBR": every agency's General
//   Funds (GF), State Support Special Funds (SSSF), State Support, Other Special Funds (OSF,
//   federal and other) and total (TOT), and the Grand Totals. FY 2022, 2023, 2024, 2026, 2027 and
//   2028 (the Committee adopted none for FY 2025). The FY 2022 to 2024 memoranda print Statement I,
//   whose "Estimated FY <yyyy> General Fund Revenue" is the budget's revenue estimate.
// - The Governor's EBR, "State Support Funds Only" by agency, column "FY <yyyy> EBR Total State
//   Support": FY 2025, 2026 and 2028 (governorreeves.ms.gov no longer links the FY 2027 book, and
//   links none before FY 2025).
//
// Adopted: LBO's Budget Bulletin for each year ("Appropriations Made By The Legislature For Fiscal
// Year <yyyy>"), Schedule IV "Fiscal Year <yyyy> Total State Appropriations": every appropriation
// of the session by bill and agency in General Funds, State Support Special Funds, Federal Funds,
// Other Funds and Total; and the statement "General Funds Available for Funding Fiscal Year <yyyy>
// Budget", whose projected General Fund revenue (Department of Revenue collections and other) is
// the budget's revenue estimate. FY 2022 to 2027.
//
// Vetoes (the lead's clarification, from Nebraska): the recorded enacted figure leaves out
// sustained vetoes. From FY 2026 Schedule IV states it reflects appropriations "approved by the
// Governor", and the bulletin says the vetoed amounts are not reflected; nothing is subtracted, and
// the place file checks one vetoed bill each year against Schedule IA. Before that the schedule
// printed the bills as passed: the FY 2022 and FY 2023 bulletins mark vetoed lines ("^") that
// Schedule IV still counts, and those are subtracted (VETOES below, each checked against the page).
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetReceipt,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent, totalOf } from "../lib/build.ts";
import { nameKey, normalizeLabel, tidyName } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  amountOf,
  clean,
  folioOf,
  millionsOf,
  readEbr,
  readLbr,
  readRevenueEstimate,
  readScheduleIV,
  SCHEDULE_IV_COLUMNS,
  statementFigure,
  type LbrEntry,
  type LbrFund,
  type ScheduleRow,
} from "./readers.ts";

const LBO = "Mississippi Legislative Budget Office";
const JLBC = "Mississippi Joint Legislative Budget Committee (Legislative Budget Office)";
const GOVERNOR = "Office of the Governor of Mississippi (Governor Tate Reeves)";
const TERMS =
  "Public record published by the State of Mississippi; no license stated, reused as a public record with attribution";

const ALL_FUNDS_BASIS =
  "Schedule IV, Total State Appropriations: every appropriation and reappropriation the session made for the fiscal year, by bill and agency, from General Funds, State Support Special Funds (Education Enhancement, Health Care Expendable, Tobacco Control, Capital Expense, Gulf Coast Restoration, Coronavirus State Fiscal Recovery and other state-source special funds), federal funds and other special funds, including the Department of Transportation and the special fund agencies. Reappropriations of the prior year's unspent balances are included, as the schedule prints them";
const GF_BASIS =
  "General Funds appropriated and reappropriated for the fiscal year (Schedule IV's General Funds column), the State General Fund only";
const LBR_ALL_BASIS =
  "Every agency's recommended appropriation from all funds (General Funds, State Support Special Funds and Other Special Funds, which include federal funds), as the Committee's report totals them (Grand Totals, TOT)";
const LBR_GF_BASIS = "General Funds (GF) the Committee recommends, every agency";
const STATE_SUPPORT_BASIS =
  "State Support: General Funds plus State Support Special Funds (Education Enhancement, Health Care Expendable, Tobacco Control, Capital Expense and other state-source special funds). Not federal funds or agencies' other special funds. Recorded under the general-fund scope for want of a state-funds scope; it is wider than the State General Fund";
const REVENUE_BASIS =
  "Budgeted revenue estimate: the State General Fund revenue the budget is built on (Department of Revenue collections and other General Fund receipts), before the 2% set-aside the law withholds from appropriation. An estimate, not collections";

const fmt = (n: number) => `$${n.toLocaleString("en-US")}`;

// ---- documents ----

interface Bulletin {
  fy: number;
  file: string;
}
const BULLETINS: Bulletin[] = [2027, 2026, 2025, 2024, 2023, 2022].map((fy) => ({
  fy,
  file: `fy${String(fy).slice(2)}_bulletin.pdf`,
}));

interface Memo {
  fy: number;
  file: string;
  /** The memorandum's date as printed on its first page. */
  date: string;
  iso: string;
  /** Statement I page and row, where the memorandum prints one (FY 2022 to 2024). */
  statement?: { page: number; row: RegExp };
  /** How the first page words the submission, as printed ("hereby submits"; the FY 2024 memorandum prints the section number with U+2010 hyphens). */
  submits?: string;
  section?: string;
  /** The page of the "State General Fund Revenue Estimate" table by source (FY 2022 to 2024). */
  revenueTable?: number;
}
const MEMOS: Memo[] = [
  { fy: 2028, file: "fy28_jlbc_rec.pdf", date: "December 9, 2026", iso: "2026-12-09" },
  { fy: 2027, file: "fy27_jlbc_rec.pdf", date: "December 10, 2025", iso: "2025-12-10" },
  { fy: 2026, file: "fy26_jlbc_rec.pdf", date: "December 11, 2024", iso: "2024-12-11" },
  {
    fy: 2024,
    file: "fy24_jlbc_rec.pdf",
    date: "December 6, 2022",
    iso: "2022-12-06",
    section: "27\u2010103\u2010113",
    statement: { page: 4, row: /^\s*14\s+Estimated FY 2024 General Fund Revenue\s/ },
    revenueTable: 5,
  },
  {
    fy: 2023,
    file: "fy23_jlbc_rec.pdf",
    date: "December 7, 2021",
    iso: "2021-12-07",
    submits: "hereby submits",
    statement: { page: 6, row: /^\s*14\.\s+Estimated FY 2023 General Fund Revenue\s/ },
    revenueTable: 7,
  },
  {
    fy: 2022,
    file: "fy22_jlbc_rec.pdf",
    date: "December 7, 2020",
    iso: "2020-12-07",
    submits: "hereby submits",
    statement: { page: 5, row: /^\s*14\.\s+Estimated FY 2022 General Fund Revenue\s/ },
    revenueTable: 6,
  },
];

interface Ebr {
  fy: number;
  url: string;
  file: string;
  /** The column header as printed. */
  header: string;
  /** The date printed on the table pages, when it is the release date. */
  date?: { page: number; text: string; iso: string };
  /**
   * The funding-sources page's General Fund Revenue Estimate, where its column is headed as the
   * approved alias reads it ("FY <yyyy> Projected Funds Available").
   */
  revenue?: { page: number; header: string };
}
const EBRS: Ebr[] = [
  {
    fy: 2028,
    url: "https://governorreeves.ms.gov/wp-content/uploads/FY-2028-EBR-FINAL.pdf",
    file: "ms-ebr-fy2028.pdf",
    header: "FY 2028 EBR Total State Support Funds",
  },
  {
    fy: 2026,
    url: "https://governorreeves.ms.gov/wp-content/uploads/FY-2026-EBR-FINAL-11152024.pdf",
    file: "ms-ebr-fy2026.pdf",
    header: "FY 2026 EBR Total State Support",
    date: { page: 12, text: "November 15, 2024", iso: "2024-11-15" },
    revenue: { page: 16, header: "FY 2026 Projected Funds Available" },
  },
  {
    fy: 2025,
    url: "https://governorreeves.ms.gov/wp-content/uploads/FY-2025-EBR.pdf",
    file: "ms-ebr-fy2025.pdf",
    header: "FY 2025 EBR Total State Support",
    date: { page: 11, text: "January 31, 2024", iso: "2024-01-31" },
  },
];

/** The Governor's releases, for the EBRs whose book is not dated (FY 2028's prints last year's date) or not linked (FY 2027). */
const RELEASES = [
  {
    fy: 2028,
    url: "https://governorreeves.ms.gov/governor-tate-reeves-releases-fiscal-year-2028-executive-budget-recommendation/",
    date: "November 17, 2026",
    iso: "2026-11-17",
  },
  {
    fy: 2027,
    url: "https://governorreeves.ms.gov/governor-tate-reeves-releases-fiscal-year-2027-executive-budget-recommendation/",
    date: "November 14, 2025",
    iso: "2025-11-14",
  },
];

const bulletinId = (fy: number) => `bulletin-fy${fy}`;
const memoId = (fy: number) => `jlbc-recommendation-fy${fy}`;
const ebrId = (fy: number) => `ebr-fy${fy}`;
const releaseId = (fy: number) => `ebr-release-fy${fy}`;
const bulletinTitle = (fy: number) =>
  fy === 2022
    ? `Budget Bulletin, Fiscal Year ${fy}: Appropriations Made by the Legislature for Fiscal Year ${fy} Compared With Fiscal Year ${fy - 1} Appropriations`
    : `Budget Bulletin, Fiscal Year ${fy}: Appropriations Made By The Legislature For Fiscal Year ${fy} Compared With Fiscal Year ${fy - 1} Appropriations`;
const memoTitle = (fy: number) =>
  `Joint Legislative Budget Committee, Fiscal Year ${fy} Budget Recommendation (Memorandum and Legislative Budget Committee Recommendations report)`;
const ebrTitle = (fy: number) => `FY ${fy} Executive Budget Recommendation`;

const DOCUMENTS: DocumentSpec[] = [
  ...BULLETINS.map((b): DocumentSpec => ({
    id: bulletinId(b.fy),
    title: bulletinTitle(b.fy),
    publisher: LBO,
    url: `https://www.lbo.ms.gov/pdfs/${b.file}`,
    format: "pdf",
    file: `ms-${b.file}`,
    coversYear: b.fy,
    terms: TERMS,
  })),
  ...MEMOS.map((m): DocumentSpec => ({
    id: memoId(m.fy),
    title: memoTitle(m.fy),
    publisher: JLBC,
    url: `https://www.lbo.ms.gov/pdfs/${m.file}`,
    format: "pdf",
    file: `ms-${m.file}`,
    coversYear: m.fy,
    terms: TERMS,
  })),
  ...EBRS.map((e): DocumentSpec => ({
    id: ebrId(e.fy),
    title: ebrTitle(e.fy),
    publisher: GOVERNOR,
    url: e.url,
    format: "pdf",
    file: e.file,
    coversYear: e.fy,
    terms: TERMS,
  })),
  ...RELEASES.map((r): DocumentSpec => ({
    id: releaseId(r.fy),
    title: `Governor Tate Reeves Releases Fiscal Year ${r.fy} Executive Budget Recommendation`,
    publisher: GOVERNOR,
    url: r.url,
    format: "html",
    file: `ms-ebr-release-fy${r.fy}.html`,
    coversYear: r.fy,
    terms: TERMS,
  })),
];

// ---- helpers ----

function pageCount(ctx: PlaceContext, doc: string): number {
  const n = ctx.doc(doc).document.pages;
  if (!n) throw new Error(`${doc}: no page count`);
  return n;
}

/** The pages of a document whose text matches every pattern. */
function pagesWhere(ctx: PlaceContext, doc: string, patterns: RegExp[]): number[] {
  const out: number[] = [];
  for (let p = 1; p <= pageCount(ctx, doc); p++) {
    const text = ctx.pageText(doc, p);
    if (patterns.every((re) => re.test(text))) out.push(p);
  }
  if (out.length === 0) throw new Error(`${doc}: no page matches ${patterns.join(" and ")}`);
  return out;
}

function bulletinLabel(ctx: PlaceContext, doc: string, page: number): string {
  const folio = folioOf(ctx.pageText(doc, page));
  return folio ? `printed page ${folio}` : `PDF page ${page}`;
}

function memoLabel(ctx: PlaceContext, doc: string, page: number): string {
  const m = /\bPage (\d+)\b/.exec(ctx.pageText(doc, page));
  return m ? `report page ${m[1]}` : `PDF page ${page}`;
}

function ebrLabel(ctx: PlaceContext, doc: string, page: number): string {
  const m = /\bPage (\d+) of (\d+)\b/.exec(ctx.pageText(doc, page));
  return m ? `State Support table, page ${m[1]} of ${m[2]}` : `PDF page ${page}`;
}

function expectOnPage(ctx: PlaceContext, doc: string, page: number, phrases: string[]): void {
  const text = clean(ctx.pageText(doc, page)).replace(/\s+/g, " ");
  for (const p of phrases)
    if (!text.includes(p)) throw new Error(`${doc} p${page}: "${p}" is not on the page`);
}

interface Meta {
  id: string;
  measure: BudgetTable["measure"];
  scope: BudgetTable["scope"];
  dimension: BudgetTable["dimension"];
  basisKey: string;
  title: string;
}

interface Item {
  /** The row label exactly as printed. */
  original: string;
  /** The name to show (the printed label, with the heading it is printed under where indented). */
  display: string;
  /** Section heading, used to tell apart two rows printed with the same label. */
  section: string;
  amount: number;
  receipt: BudgetReceipt;
}

/** A table from items; zero rows are left out; rows printed twice with one label are told apart by their section. */
function tableOf(
  meta: Meta,
  items: Item[],
  total: { amount: number; receipt: BudgetReceipt },
): BudgetTable {
  const kept = items.filter((i) => i.amount !== 0);
  const seen = new Set<string>();
  const lines: BudgetLine[] = kept.map((i) => {
    let { name, key } = normalizeLabel(i.display);
    if (seen.has(key)) {
      name = `${name} (${tidyName(i.section)})`;
      key = nameKey(name);
    }
    if (seen.has(key)) throw new Error(`${meta.id}: "${i.original}" printed twice in ${i.section}`);
    seen.add(key);
    return { key, name, original: i.original, amount: i.amount, receipt: i.receipt };
  });
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: 1,
    title: meta.title,
    total,
    lines,
  };
}

const cite = (
  doc: string,
  page: number,
  pageLabel: string,
  table: string,
  row: string | null,
  column: string | null,
): BudgetCite => ({ doc, page, pageLabel, table, row, column });

// ---- vetoes in the FY 2022 and FY 2023 bulletins ----

interface VetoLine {
  /** The vetoed line as printed (a pattern for its row, which must carry the "^" mark). */
  row: RegExp;
  amount: number;
}

interface Veto {
  fy: number;
  /** Schedule IV's row that counts the vetoed lines: bill and label. */
  bill: string;
  label: string;
  /** The fund column of Schedule IV the vetoed lines are in (index into SCHEDULE_IV_COLUMNS). */
  column: 1;
  /** The schedule that lists the vetoed lines, and the note on vetoes it prints. */
  schedule: string;
  note: string;
  lines: VetoLine[];
  /**
   * Printed lines whose last figures (the budget year's column) add up to Schedule IV's figure
   * for the row and column, so the vetoed lines are shown to be inside it.
   */
  parts: { row: RegExp }[];
  /** Schedule IV rows whose figure in the column belongs to `parts` besides the vetoed row. */
  otherRows?: { bill: string; label: string }[];
}

export const VETOES: Veto[] = [
  {
    fy: 2022,
    bill: "S2948",
    label: "Finance & Administration, Department of",
    column: 1,
    schedule: "CAPITAL EXPENSE FUND",
    note: "the Governor vetoed these sections of SB 2948 of the 2021 Regular Session",
    lines: [
      {
        row: /^\s*City of Greenville - Downtown Park Improvements\s+0\s+500,000\s+\^\s*$/,
        amount: 500_000,
      },
      {
        row: /^\s*City of Scooba - Improvements to Sports and Athletic Fields and Related Facilities\s+0\s+50,000\s+\^\s*$/,
        amount: 50_000,
      },
      {
        row: /^\s*Town of Mathiston - Baseball Park and Related Facilities\s+0\s+50,000\s+\^\s*$/,
        amount: 50_000,
      },
    ],
    // The Capital Expense Fund's Finance and Administration subtotal for FY 2022 (which counts the
    // three vetoed lines) is Schedule IV's F&A row plus its BOB Capital Projects row.
    parts: [{ row: /^\s*Subtotal\s+230,000\s+114,168,800\s*$/ }],
    otherRows: [{ bill: "S2948", label: "Finance & Administration - BOB - Capital Projects" }],
  },
  {
    fy: 2023,
    bill: "S3010",
    label: "University of Mississippi Medical Ctr - Cons",
    column: 1,
    schedule: "CORONAVIRUS STATE FISCAL RECOVERY FUNDS",
    note: "the Governor vetoed Section 24 of SB 3010 of the 2022 Regular Session",
    lines: [
      {
        row: /^\s*University of Mississippi Medical Center for Hospital Renovation \(SB 3010 2022 RS\)\s+0\s+50,000,000\s+\^\s*$/,
        amount: 50_000_000,
      },
    ],
    // UMMC's State Support Special Funds in Schedule IV are the four SB 3010 lines of the special
    // fund schedules: the vetoed $50,000,000, the School of Nursing lost-revenue transfer, and its
    // Health Care Expendable Fund and Tobacco Control appropriations.
    parts: [
      {
        row: /^\s*University of Mississippi Medical Center for Hospital Renovation \(SB 3010 2022 RS\)\s+0\s+50,000,000\s+\^\s*$/,
      },
      {
        row: /^\s*UMMC School of Nursing Building - Lost Revenue Transfer \(SB 3010 2022 RS\)\s+0\s+55,000,000\s*$/,
      },
      {
        row: /^\s*University of Mississippi Medical Center - Consolidated \(SB 3010 2022 RS\)\s+6,888,029\s+7,333,029\s*$/,
      },
      {
        row: /^\s*University of Mississippi Medical Center - Consolidated\s+2,380,431\s+2,380,431\s*$/,
      },
    ],
  },
];

/** The one page and line of the bulletin (outside Schedule IV) matching a row pattern. */
function findLine(ctx: PlaceContext, doc: string, row: RegExp): { page: number; line: string } {
  const found: { page: number; line: string }[] = [];
  for (let p = 1; p <= pageCount(ctx, doc); p++)
    for (const line of clean(ctx.pageText(doc, p)).split("\n"))
      if (row.test(line)) found.push({ page: p, line });
  if (found.length !== 1) throw new Error(`${doc}: ${found.length} lines match ${row}, expected 1`);
  return found[0] as { page: number; line: string };
}

const lastFigures = (line: string) =>
  line
    .replace(/\^/g, "")
    .trim()
    .split(/\s+/)
    .filter((w) => /^\$?\(?-?[\d,]+\)?$/.test(w) && /\d/.test(w));

/** Checks a veto against the bulletin and returns the vetoed lines' cites and their sum. */
function vetoInputs(
  ctx: PlaceContext,
  v: Veto,
  schedule: ScheduleRow[],
): { cites: BudgetCite[]; amount: number; notePage: number } {
  const doc = bulletinId(v.fy);
  const cites: BudgetCite[] = [];
  let amount = 0;
  const column = `FY ${v.fy} Appropriations`;
  for (const l of v.lines) {
    const at = findLine(ctx, doc, l.row);
    expectOnPage(ctx, doc, at.page, [v.schedule]);
    const figs = lastFigures(at.line);
    if (amountOf(figs.at(-1) as string) !== l.amount)
      throw new Error(`${doc} p${at.page}: vetoed line is not ${l.amount}`);
    cites.push(
      cite(
        doc,
        at.page,
        bulletinLabel(ctx, doc, at.page),
        v.schedule,
        at.line.trim().replace(/\s{2,}.*$/, ""),
        column,
      ),
    );
    amount += l.amount;
  }
  const notePage = findLine(
    ctx,
    doc,
    new RegExp(
      `^\\s*\\^ Pursuant to Article IV, Section 73 of the Mississippi Constitution, ${v.note.replace(/[()]/g, "\\$&")}\\.\\s*$`,
    ),
  ).page;
  // The vetoed lines are inside Schedule IV's figure: the parts add up to it.
  const rowFigure = (bill: string, label: string) => {
    const rows = schedule.filter((r) => r.bill === bill && r.label === label);
    if (rows.length !== 1)
      throw new Error(`Schedule IV ${v.fy}: ${rows.length} rows ${bill} ${label}`);
    return amountOf((rows[0] as ScheduleRow).figures[v.column]);
  };
  const parts = v.parts.reduce((acc, p) => {
    const at = findLine(ctx, doc, p.row);
    return acc + amountOf(lastFigures(at.line).at(-1) as string);
  }, 0);
  const inSchedule =
    rowFigure(v.bill, v.label) +
    (v.otherRows ?? []).reduce((acc, r) => acc + rowFigure(r.bill, r.label), 0);
  if (parts !== inSchedule)
    throw new Error(
      `${doc}: the lines that include the veto add up to ${parts}, Schedule IV prints ${inSchedule}; the vetoed lines may not be in Schedule IV`,
    );
  return { cites, amount, notePage };
}

/** Checks that Schedule IA, which the bulletin says leaves vetoed amounts out, agrees with Schedule IV. */
interface VetoCheck {
  fy: number;
  bill: string;
  label: string;
  statement: string;
}
export const VETO_CHECKS: VetoCheck[] = [
  {
    fy: 2027,
    bill: "H1924",
    label: "Attorney General, Office of the",
    statement:
      "Governor line-item vetoed House Bill 1924 and Senate Bill 3071, 2026 Regular Session, which reduced the final State Support for FY 2027 by $1.65 million of GCRF funds and $1.55 million of Opioid Settlement funds. Therefore, these amounts are not reflected in this schedule.",
  },
  {
    fy: 2027,
    bill: "S3071",
    label: "Gulf Coast Restoration Funds",
    statement:
      "Governor line-item vetoed House Bill 1924 and Senate Bill 3071, 2026 Regular Session, which reduced the final State Support for FY 2027 by $1.65 million of GCRF funds and $1.55 million of Opioid Settlement funds. Therefore, these amounts are not reflected in this schedule.",
  },
  {
    fy: 2026,
    bill: "H0019",
    label: "Health, State Department of",
    statement:
      "The Governor vetoed $1.96 million in HCEF in HB 0019, MS Department of Health. Therefore, this amount is not reflected in the schedule.",
  },
];

function checkScheduleIA(ctx: PlaceContext, c: VetoCheck, schedule: ScheduleRow[]): void {
  const doc = bulletinId(c.fy);
  expectOnPage(ctx, doc, 4, [c.statement]);
  const pages = pagesWhere(ctx, doc, [/Schedule IA\b/, /State Support Appropriations/]);
  const re = new RegExp(
    `^${c.bill}\\s+${c.label.replace(/[(),.]/g, "\\$&")}\\s+(\\S+)\\s+(\\S+)\\s+`,
  );
  const found = pages.flatMap((p) =>
    clean(ctx.pageText(doc, p))
      .split("\n")
      .map((l) => re.exec(l))
      .filter((m): m is RegExpExecArray => m !== null),
  );
  if (found.length !== 1)
    throw new Error(`${doc} Schedule IA: ${found.length} rows ${c.bill} ${c.label}`);
  const ia = amountOf((found[0] as RegExpExecArray)[2] as string);
  const rows = schedule.filter((r) => r.bill === c.bill && r.label === c.label);
  if (rows.length !== 1)
    throw new Error(`${doc} Schedule IV: ${rows.length} rows ${c.bill} ${c.label}`);
  const r = rows[0] as ScheduleRow;
  const iv = amountOf(r.figures[0]) + amountOf(r.figures[1]);
  if (ia !== iv)
    throw new Error(
      `${doc}: Schedule IA's ${c.label} (${ia}) is not Schedule IV's state support (${iv})`,
    );
}

// ---- adopted: the Budget Bulletin ----

function adopted(ctx: PlaceContext, fy: number): BudgetSnapshot {
  const doc = bulletinId(fy);
  expectOnPage(ctx, doc, 1, [
    "BUDGET BULLETIN",
    `FISCAL YEAR ${fy}`,
    `For Fiscal Year ${fy} Compared With Fiscal Year ${fy - 1} Appropriations`.replace(
      "For",
      fy === 2022 ? "for" : "For",
    ),
  ]);
  const pages = pagesWhere(ctx, doc, [
    /^\s*Schedule IV\s*$/m,
    new RegExp(`Fiscal Year ${fy} Total State Appropriations`),
  ]);
  const sched = readScheduleIV(
    fy,
    pages.map((page) => ({ page, text: ctx.pageText(doc, page) })),
  );
  const title = `Schedule IV, Fiscal Year ${fy} Total State Appropriations`;
  const col = (c: number) => `${title}: ${SCHEDULE_IV_COLUMNS[c]}`;
  const rowCite = (r: ScheduleRow, c: number): BudgetReceipt =>
    cite(doc, r.page, bulletinLabel(ctx, doc, r.page), title, `${r.bill} ${r.label}`, col(c));
  const totalCite = (c: number): BudgetReceipt =>
    cite(
      doc,
      sched.total.page,
      bulletinLabel(ctx, doc, sched.total.page),
      title,
      sched.total.label,
      col(c),
    );
  const display = (r: ScheduleRow) => (r.parent ? `${r.parent}: ${r.label}` : r.label);

  // Vetoed lines the schedule still counts (FY 2022 and 2023).
  const notes: string[] = [];
  const veto = VETOES.find((v) => v.fy === fy);
  const vetoed = veto ? vetoInputs(ctx, veto, sched.rows) : null;
  const derive = (
    printed: BudgetReceipt,
    amount: number,
    what: string,
  ): { amount: number; receipt: BudgetReceipt } => {
    if (!veto || !vetoed) return { amount, receipt: printed };
    const base: BudgetCite = { ...printed };
    return {
      amount: amount - vetoed.amount,
      receipt: {
        ...base,
        derived: {
          method: `adopted ${what} = Schedule IV's figure as passed (${fmt(amount)}) minus the line items the Governor vetoed, which Schedule IV still counts (${fmt(vetoed.amount)}; ${veto.note}, a veto that stood)`,
          inputs: [{ ...base }, ...vetoed.cites],
        },
      },
    };
  };
  const isVetoRow = (r: ScheduleRow) =>
    veto !== undefined && r.bill === veto.bill && r.label === veto.label;

  const allItems: Item[] = sched.rows.map((r) => {
    const printed = rowCite(r, 4);
    const amount = amountOf(r.figures[4]);
    const v = isVetoRow(r)
      ? derive(printed, amount, "appropriation")
      : { amount, receipt: printed };
    return { original: `${r.bill} ${r.label}`, display: display(r), section: r.section, ...v };
  });
  const allTotal = derive(totalCite(4), amountOf(sched.total.figures[4]), "total of all funds");
  const byAgency = tableOf(
    {
      id: "spending-all-funds-by-agency",
      measure: "spending",
      scope: "all_funds",
      dimension: "department",
      basisKey: "schedule-iv-total",
      title,
    },
    allItems,
    allTotal,
  );
  const gfItems: Item[] = sched.rows.map((r) => ({
    original: `${r.bill} ${r.label}`,
    display: display(r),
    section: r.section,
    amount: amountOf(r.figures[0]),
    receipt: rowCite(r, 0),
  }));
  const gfTotal = { amount: amountOf(sched.total.figures[0]), receipt: totalCite(0) };
  const gfByAgency = tableOf(
    {
      id: "spending-general-fund-by-agency",
      measure: "spending",
      scope: "general_fund",
      dimension: "department",
      basisKey: "general-funds",
      title,
    },
    gfItems,
    gfTotal,
  );
  const fundItems: Item[] = [0, 1, 2, 3].map((c) => {
    const printed = totalCite(c);
    const amount = amountOf(sched.total.figures[c] as string);
    const v =
      veto && c === veto.column
        ? derive(printed, amount, "State Support Special Funds")
        : { amount, receipt: printed };
    const name = [
      "General Funds",
      "State Support Special Funds",
      "Federal Funds",
      "Other Special Funds",
    ][c] as string;
    return { original: SCHEDULE_IV_COLUMNS[c] as string, display: name, section: "", ...v };
  });
  const byFund = tableOf(
    {
      id: "spending-all-funds-by-fund",
      measure: "spending",
      scope: "all_funds",
      dimension: "fund",
      basisKey: "schedule-iv-total",
      title: `${title} (TOTAL STATE APPROPRIATIONS by fund)`,
    },
    fundItems,
    allTotal,
  );

  // The General Fund statement agrees with Schedule IV's General Funds.
  const stmt = 4;
  const stmtTitle = `General Funds Available for Funding Fiscal Year ${fy} Budget`;
  expectOnPage(ctx, doc, stmt, [stmtTitle.toUpperCase(), `Projected Revenue FY ${fy}`]);
  const stmtText = ctx.pageText(doc, stmt);
  const appropriated = statementFigure(
    stmtText,
    /^\s*TOTAL APPROPRIATIONS, REAPPROPRIATIONS & TRANSFERS FY \d{4}\s/,
  );
  const stmtGf = Math.abs(amountOf(appropriated.figure));
  if (stmtGf !== gfTotal.amount)
    notes.push(
      `The statement of General Funds available (${bulletinLabel(ctx, doc, stmt)}) prints "${appropriated.label}" of ${fmt(stmtGf)}, ${fmt(stmtGf - gfTotal.amount)} more than Schedule IV's General Funds (${fmt(gfTotal.amount)}): its total also counts transfers out of the General Fund that are not appropriations to an agency.`,
    );

  // Budgeted revenue estimate.
  const stmtLabel = bulletinLabel(ctx, doc, stmt);
  const revTitle = `Budgeted revenue estimate (${stmtTitle}: Projected Revenue FY ${fy})`;
  const revRows = [
    statementFigure(stmtText, /^\s*Department of Revenue Collections\s/),
    statementFigure(stmtText, /^\s*Other than Department of Revenue Collections\s/),
  ];
  const revTotalRow = statementFigure(
    stmtText,
    /^\s*TOTAL PROJECTED GENERAL FUND REVENUE FY \d{4}\s/,
  );
  const revenue = tableOf(
    {
      id: "revenue-general-fund-by-source",
      measure: "revenue",
      scope: "general_fund",
      dimension: "source",
      basisKey: "general-fund-revenue-estimate",
      title: revTitle,
    },
    revRows.map((r) => ({
      original: r.label,
      display: r.label,
      section: "",
      amount: amountOf(r.figure),
      receipt: cite(doc, stmt, stmtLabel, revTitle, r.label, null),
    })),
    {
      amount: amountOf(revTotalRow.figure),
      receipt: cite(doc, stmt, stmtLabel, revTitle, revTotalRow.label, null),
    },
  );

  // The bulletin's page of funding sources may print a different total from Schedule IV's (FY 2027).
  const chart = findLine(ctx, doc, /^\s*Total State Budget for Fiscal Year \d{4}\s/);
  const chartTotal = amountOf(lastFigures(chart.line).at(-1) as string);
  const scheduleTotal = amountOf(sched.total.figures[4]);
  if (chartTotal !== scheduleTotal) {
    const chartText = clean(ctx.pageText(doc, chart.page));
    const differing = (
      [
        "General Funds",
        "State Support Special Funds",
        "Federal Funds",
        "Other Special Funds",
      ] as const
    )
      .map((label, c) => {
        const line = chartText
          .split("\n")
          .find((l) => new RegExp(`^\\s*${label}\\s+\\$?\\s*[\\d,]+\\s*$`).test(l));
        const printed = line ? amountOf(lastFigures(line).at(-1) as string) : null;
        return { label, printed, schedule: amountOf(sched.total.figures[c] as string) };
      })
      .filter((f) => f.printed !== f.schedule);
    notes.push(
      `The bulletin's "Funding Sources For Appropriations" page (${bulletinLabel(ctx, doc, chart.page)}) prints a Total State Budget of ${fmt(chartTotal)}, ${fmt(chartTotal - scheduleTotal)} more than Schedule IV's TOTAL STATE APPROPRIATIONS (${fmt(scheduleTotal)}) (${differing.map((f) => `${f.label}: ${f.printed === null ? "not read" : fmt(f.printed)} against ${fmt(f.schedule)}`).join("; ")}). Schedule IV, which lists every appropriation by bill, is the table recorded.`,
    );
  }

  for (const c of VETO_CHECKS.filter((x) => x.fy === fy)) checkScheduleIA(ctx, c, sched.rows);
  if (veto && vetoed)
    notes.push(
      `Vetoes: Schedule IV lists the bills as the Legislature passed them, and in FY ${fy} it still counts ${fmt(vetoed.amount)} of line items in the ${tidyName(veto.schedule)} schedule that the bulletin marks "^": "${veto.note}" (${bulletinLabel(ctx, doc, vetoed.notePage)}). The veto stood, so the figures here subtract it: ${veto.bill} ${veto.label}, State Support Special Funds and the all-funds total are derived (Schedule IV's figure minus the vetoed lines, each cited). The place file checks that the lines that include the veto add up to Schedule IV's figure.`,
    );
  else if (fy >= 2026)
    notes.push(
      `Vetoes: from FY 2026 Schedule IV reflects the appropriations "approved by the Governor", and the bulletin's notes (${bulletinLabel(ctx, doc, 4)}) say the vetoed amounts are not reflected (${VETO_CHECKS.filter(
        (x) => x.fy === fy,
      )
        .map((x) => `"${x.statement}"`)
        .filter((s, i, a) => a.indexOf(s) === i)
        .join(
          " ",
        )}), so nothing is subtracted. The place file checks that Schedule IA, which the note covers, and Schedule IV print the same state support for ${VETO_CHECKS.filter(
        (x) => x.fy === fy,
      )
        .map((x) => `${x.bill} ${x.label}`)
        .join(" and ")}.`,
    );
  else
    notes.push(
      `Vetoes: the FY ${fy} bulletin marks no vetoed appropriation for FY ${fy}, so nothing is subtracted. Partial vetoes of the session's bond and capital bills that LBO's Legislative Session Budget Summary reports (Local Improvements Projects Fund disbursements and transfers) are made outside the appropriation bills and are not in Schedule IV.`,
    );
  if (fy === 2025)
    notes.push(
      "The 2024 session's Senate Bill 2180 (Capitol Complex Improvement District courts), which the Governor vetoed on May 10, 2024, made no appropriation; the courts' own appropriation bill funded its judges ($342,874 of General Funds, LBO's 2024 Legislative Session Budget Summary), was not vetoed and is counted; the funds lapse at the end of FY 2025.",
    );

  return {
    id: `fy${fy}-adopted`,
    fiscalYear: fy,
    stage: "adopted",
    stageLabel: `Appropriations made by the Legislature (Budget Bulletin, Fiscal Year ${fy})`,
    role: "budget_year",
    columnLabel: col(4),
    totals: [
      totalOf(byAgency, ALL_FUNDS_BASIS),
      totalOf(gfByAgency, GF_BASIS),
      totalOf(revenue, REVENUE_BASIS),
    ],
    tables: [byAgency, byFund, gfByAgency, revenue],
    notes: [
      `The Legislative Budget Office's Budget Bulletin for FY ${fy}, Schedule IV: every appropriation of the session for FY ${fy} by bill and agency (the Legislature passes the budget as some eighty bills). Additional and deficit appropriations for FY ${fy} made in the next session are not in it (the next bulletin lists them in Schedule V, for information only).`,
      `Revenue is the budget's revenue estimate: the bulletin's statement of General Funds available prints the projected General Fund revenue for FY ${fy} (Department of Revenue collections and other receipts) that the appropriations were set against. It is labeled a budgeted revenue estimate (the lead's ruling); the statement prints these figures under the heading "Projected Revenue FY ${fy}" in a column with no header, so the document's title names the stage. The law withholds 2% of it from appropriation (the set-aside).`,
      ...notes,
      "No positions are recorded: the bulletin prints none (the appropriation bills authorize positions agency by agency).",
    ],
  };
}

// ---- proposed: JLBC Budget Recommendation ----

function proposedJlbc(ctx: PlaceContext, m: Memo): BudgetSnapshot {
  const doc = memoId(m.fy);
  expectOnPage(ctx, doc, 1, [
    `${m.date} MEMORANDUM`,
    `submits its Fiscal Year ${m.fy} Budget Recommendation`,
  ]);
  const pages = pagesWhere(ctx, doc, [new RegExp(`${m.fy} LBR\\s+Amount`)]);
  const report = readLbr(
    m.fy,
    pages.map((page) => ({ page, text: ctx.pageText(doc, page) })),
  );
  const title = `Fiscal Year ${m.fy} Legislative Budget Committee Recommendations, Summary Report of General Fund Agencies (and Special Fund Agencies) By Function of Government`;
  const column = `Fiscal Year ${m.fy} Legislative Budget Committee Recommendations: ${report.column}`;
  const rowCite = (e: LbrEntry, f: LbrFund): BudgetReceipt =>
    cite(
      doc,
      e.page,
      memoLabel(ctx, doc, e.page),
      title,
      `${e.name || "Grand Totals"} ${f === "SSSF" ? e.sssLabel : f}`,
      column,
    );
  const byFund = (f: LbrFund) =>
    report.agencies.map((e) => ({
      original: e.name,
      display: e.name,
      section: e.section,
      amount: amountOf(e.figures[f]),
      receipt: rowCite(e, f),
    }));
  const grand = (f: LbrFund) => ({
    amount: amountOf(report.grand.figures[f]),
    receipt: rowCite(report.grand, f),
  });
  const all = tableOf(
    {
      id: "spending-all-funds-by-agency",
      measure: "spending",
      scope: "all_funds",
      dimension: "department",
      basisKey: "lbr-total",
      title,
    },
    byFund("TOT"),
    grand("TOT"),
  );
  const fund = tableOf(
    {
      id: "spending-all-funds-by-fund",
      measure: "spending",
      scope: "all_funds",
      dimension: "fund",
      basisKey: "lbr-total",
      title: `${title} (Grand Totals by fund)`,
    },
    (["GF", "SSSF", "OSF"] as const).map((f) => ({
      original: f === "SSSF" ? report.grand.sssLabel : f,
      display: {
        GF: "General Funds",
        SSSF: "State Support Special Funds",
        OSF: "Other Special Funds (federal and other)",
      }[f],
      section: "",
      ...grand(f),
    })),
    grand("TOT"),
  );
  const gf = tableOf(
    {
      id: "spending-general-fund-by-agency",
      measure: "spending",
      scope: "general_fund",
      dimension: "department",
      basisKey: "general-funds",
      title,
    },
    byFund("GF"),
    grand("GF"),
  );
  const ss = tableOf(
    {
      id: "spending-state-support-by-agency",
      measure: "spending",
      scope: "general_fund",
      dimension: "department",
      basisKey: "state-support",
      title,
    },
    byFund("State Support"),
    grand("State Support"),
  );
  const totals: BudgetTotal[] = [
    totalOf(all, LBR_ALL_BASIS),
    totalOf(gf, LBR_GF_BASIS),
    totalOf(ss, STATE_SUPPORT_BASIS),
  ];
  const extraTables: BudgetTable[] = [];
  const notes = [
    `The Joint Legislative Budget Committee's Budget Recommendation for FY ${m.fy} (the memorandum of ${m.date}, "as required by the provisions of Section 27-103-113, Mississippi Code of 1972"), column "${report.column}" of its report of every agency by fund. The Committee is the Legislature's own (the Lieutenant Governor, the Speaker and the money committees' chairs); its recommendation is the base the appropriation bills are written from. The report's Actual, Estimated and Requested columns are not read.`,
    "State support (General Funds plus State Support Special Funds) is recorded under the general-fund scope on its own basis, for comparison with the Governor's recommendation, which covers state support only.",
  ];
  if (m.statement) {
    const text = ctx.pageText(doc, m.statement.page);
    expectOnPage(ctx, doc, m.statement.page, ["STATEMENT I", "GENERAL FUND"]);
    const f = statementFigure(text, m.statement.row);
    const stTitle = `Budgeted revenue estimate (Statement I, General Fund, Funds Available for FY ${m.fy - 1} and FY ${m.fy})`;
    totals.push({
      measure: "revenue",
      scope: "general_fund",
      basisKey: "general-fund-revenue-estimate",
      basis: REVENUE_BASIS,
      value: {
        amount: amountOf(f.figure),
        receipt: cite(
          doc,
          m.statement.page,
          `PDF page ${m.statement.page}`,
          stTitle,
          f.label,
          null,
        ),
      },
    });
    const tables: BudgetTable[] = [];
    let revenueHeader = "";
    if (m.revenueTable) {
      const rp = m.revenueTable;
      expectOnPage(ctx, doc, rp, [
        "State General Fund Revenue Estimate",
        `FY ${m.fy - 1} Sine Die and FY ${m.fy}`,
        "(Dollar Figures in Millions)",
      ]);
      const est = readRevenueEstimate(m.fy, ctx.pageText(doc, rp));
      const rvTitle = `Budgeted revenue estimate (State General Fund Revenue Estimate, FY ${m.fy - 1} Sine Die and FY ${m.fy})`;
      // Recorded as "<edition>: <table>: <header>", which the approved alias (ms/aliases.ts) reads as proposed.
      const rvColumn = `Joint Legislative Budget Committee, Fiscal Year ${m.fy} Budget Recommendation: State General Fund Revenue Estimate: ${est.header}`;
      const byLabel = tableOf(
        {
          id: "revenue-general-fund-by-source",
          measure: "revenue",
          scope: "general_fund",
          dimension: "source",
          basisKey: "general-fund-revenue-estimate",
          title: rvTitle,
        },
        est.rows.map((r) => ({
          original: r.label,
          display: r.label.replace(/\*+$/, ""),
          section: "",
          amount: millionsOf(r.figure),
          receipt: cite(doc, rp, `PDF page ${rp}`, rvTitle, r.label, rvColumn),
        })),
        {
          amount: millionsOf(est.total.figure),
          receipt: cite(doc, rp, `PDF page ${rp}`, rvTitle, est.total.label, rvColumn),
        },
      );
      tables.push({ ...byLabel, precision: 100_000 });
      revenueHeader = est.header;
    }
    extraTables.push(...tables);
    notes.push(
      `Revenue is the General Fund revenue estimate the Committee adopted and built the recommendation on (Statement I, "${f.label.replace(/^\d+\.?\s*/, "")}", a single column with no header), labeled a budgeted revenue estimate (the lead's ruling). By source, it is the memorandum's "State General Fund Revenue Estimate" table (millions, to one decimal; precision $100,000), column "${revenueHeader}", read as proposed under the lead's approved alias; the Department of Revenue and other-than-DOR subtotals are left out.`,
    );
  } else
    notes.push(
      "No revenue figure: this memorandum states the revenue estimate only in its text, rounded to millions.",
    );
  return {
    id: `fy${m.fy}-proposed-jlbc`,
    fiscalYear: m.fy,
    stage: "proposed",
    stageLabel: "Joint Legislative Budget Committee Budget Recommendation",
    role: "budget_year",
    columnLabel: column,
    totals,
    tables: [all, fund, gf, ss, ...extraTables],
    notes,
  };
}

// ---- proposed: the Governor's Executive Budget Recommendation ----

function proposedEbr(ctx: PlaceContext, e: Ebr): BudgetSnapshot {
  const doc = ebrId(e.fy);
  const pages = pagesWhere(ctx, doc, [/State Support Funds Only/, /Agencies \/ Budgets/]);
  for (const p of pages) expectOnPage(ctx, doc, p, [ebrTitle(e.fy), "State Support Funds Only"]);
  const headerWords = e.header.split(" ");
  for (const w of headerWords) expectOnPage(ctx, doc, pages[0] as number, [w]);
  const { rows, total } = readEbr(pages.map((page) => ({ page, text: ctx.pageText(doc, page) })));
  const title = `${ebrTitle(e.fy)}, State Support Funds Only`;
  const column = `${ebrTitle(e.fy)}: ${e.header}`;
  const table = tableOf(
    {
      id: "spending-state-support-by-agency",
      measure: "spending",
      scope: "general_fund",
      dimension: "department",
      basisKey: "state-support",
      title,
    },
    rows.map((r) => ({
      original: r.name,
      display: r.name,
      section: "",
      amount: amountOf(r.figures[1]),
      receipt: cite(doc, r.page, ebrLabel(ctx, doc, r.page), title, r.name, column),
    })),
    {
      amount: amountOf(total.figures[1]),
      receipt: cite(doc, total.page, ebrLabel(ctx, doc, total.page), title, total.name, column),
    },
  );
  const notes = [
    `The Governor's Executive Budget Recommendation for FY ${e.fy}, which covers state support funds only (General Funds and State Support Special Funds), by agency: column "${e.header}". Federal funds and agencies' other special funds are not in it, so there is no all-funds figure. The total is the table's "Total State Support Agencies"; the book's funding-sources page adds amounts it leaves unallocated.`,
    "Recorded under the general-fund scope on the state-support basis, for want of a state-funds scope; it is wider than the State General Fund.",
  ];
  const totals: BudgetTotal[] = [totalOf(table, STATE_SUPPORT_BASIS)];
  if (e.revenue) {
    const rp = e.revenue.page;
    // The header is printed over three lines ("FY 2026" / "Projected Funds" / "Available").
    expectOnPage(ctx, doc, rp, ["Funding Sources", `FY ${e.fy}`, "Projected Funds", "Available"]);
    const f = statementFigure(ctx.pageText(doc, rp), /^\s*General Fund Revenue Estimate\s/);
    const rvTitle = `Budgeted revenue estimate (${ebrTitle(e.fy)}, Funding Sources)`;
    totals.push({
      measure: "revenue",
      scope: "general_fund",
      basisKey: "general-fund-revenue-estimate",
      basis: REVENUE_BASIS,
      value: {
        amount: amountOf(f.figure),
        // "<edition>: <header>", which the approved alias (ms/aliases.ts) reads as proposed.
        receipt: cite(
          doc,
          rp,
          ebrLabel(ctx, doc, rp),
          rvTitle,
          f.label,
          `${ebrTitle(e.fy)}: ${e.revenue.header}`,
        ),
      },
    });
    notes.push(
      `Revenue is the General Fund revenue estimate the recommendation is built on (the funding-sources page, column "${e.revenue.header}"), labeled a budgeted revenue estimate (the lead's ruling) and read as proposed under the lead's approved alias.`,
    );
  } else if (e.fy === 2028)
    notes.push(
      'The book\'s General Fund Revenue Estimate sits in a column headed only "FY 2028 Projected", which the approved alias ("FY <yyyy> Projected Funds Available") does not cover, so it is not recorded.',
    );
  if (e.fy === 2028)
    notes.push(
      'The table pages print the date "November 15, 2025", a year before this book (its letter mentions a law signed on July 17, 2026); the release date is taken from the Governor\'s news release.',
    );
  return {
    id: `fy${e.fy}-proposed-governor`,
    fiscalYear: e.fy,
    stage: "proposed",
    stageLabel: "Governor's Executive Budget Recommendation",
    role: "budget_year",
    columnLabel: column,
    totals,
    tables: [table],
    notes,
  };
}

// ---- events ----

function events(ctx: PlaceContext, fy: number): BudgetEvent[] {
  const out: BudgetEvent[] = [];
  const e = EBRS.find((x) => x.fy === fy);
  const r = RELEASES.find((x) => x.fy === fy);
  if (e?.date)
    out.push(
      quotedEvent(ctx, {
        kind: "proposed_released",
        date: e.date.iso,
        label: `Governor's FY ${fy} Executive Budget Recommendation`,
        status: "held",
        receipt: {
          ...cite(
            ebrId(fy),
            e.date.page,
            ebrLabel(ctx, ebrId(fy), e.date.page),
            `${ebrTitle(fy)}, State Support Funds Only`,
            null,
            null,
          ),
          quote: `${ebrTitle(fy)} State Support Funds Only ${e.date.text}`,
        },
      }),
    );
  else if (r)
    out.push(
      quotedEvent(ctx, {
        kind: "proposed_released",
        date: r.iso,
        label: `Governor releases the FY ${fy} Executive Budget Recommendation`,
        status: "held",
        receipt: {
          doc: releaseId(fy),
          page: null,
          pageLabel: "news release",
          table: `Governor Tate Reeves Releases Fiscal Year ${fy} Executive Budget Recommendation`,
          row: null,
          column: null,
          quote: `FOR IMMEDIATE RELEASE ${r.date}`,
        },
      }),
    );
  const m = MEMOS.find((x) => x.fy === fy);
  if (m)
    out.push(
      quotedEvent(ctx, {
        kind: "proposed_released",
        date: m.iso,
        label: `Joint Legislative Budget Committee submits its FY ${fy} Budget Recommendation`,
        status: "held",
        receipt: {
          ...cite(memoId(fy), 1, "PDF page 1", "Memorandum", null, null),
          quote: `${m.date} MEMORANDUM As required by the provisions of Section ${m.section ?? "27-103-113"}, Mississippi Code of 1972, the Joint Legislative Budget Committee ${m.submits ?? "submits"} its Fiscal Year ${fy} Budget Recommendation`,
        },
      }),
    );
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// ---- cycles ----

const YEARS = [2028, 2027, 2026, 2025, 2024, 2023, 2022];

function cycle(ctx: PlaceContext, fy: number): CycleDraft {
  const snapshots: BudgetSnapshot[] = [];
  const memo = MEMOS.find((m) => m.fy === fy);
  const ebr = EBRS.find((e) => e.fy === fy);
  if (memo) snapshots.push(proposedJlbc(ctx, memo));
  if (ebr) snapshots.push(proposedEbr(ctx, ebr));
  if (BULLETINS.some((b) => b.fy === fy)) snapshots.push(adopted(ctx, fy));
  const notes = [
    "Mississippi budgets one year at a time. Two recommendations precede the session: the Joint Legislative Budget Committee's (December, prepared by the Legislative Budget Office) and the Governor's Executive Budget Recommendation. The Legislature enacts the budget as some eighty appropriation bills; the Legislative Budget Office's Budget Bulletin lists them all.",
    "Dates of final passage and signature are on the Legislature's bill status pages (one per appropriation bill) and are not recorded; the proposals' dates are.",
  ];
  if (!memo)
    notes.push(
      fy === 2025
        ? 'The Joint Legislative Budget Committee adopted no recommendation for FY 2025 (the Legislative Budget Office\'s Publications page lists the FY 2025 Budget Book as "not adopted" and posts no FY 2025 memorandum).'
        : `No Joint Legislative Budget Committee recommendation for FY ${fy} is read.`,
    );
  if (!ebr)
    notes.push(
      fy === 2027
        ? "The Governor's FY 2027 Executive Budget Recommendation was released on November 14, 2025, but governorreeves.ms.gov no longer links the book (its FY 2027 page and release now link the FY 2028 book), so its figures are not recorded."
        : `The Governor's FY ${fy} Executive Budget Recommendation is not posted on governorreeves.ms.gov (the site links the books from FY 2025 on), so its figures are not recorded.`,
    );
  if (fy === 2028)
    notes.push("The FY 2028 budget is not enacted yet: the 2027 session begins in January 2027.");
  return {
    cycle: `fy${fy}`,
    cycleLabel: `Fiscal year ${fy} (July 1, ${fy - 1} to June 30, ${fy})`,
    cadence: "annual",
    events: events(ctx, fy),
    snapshots,
    notes,
  };
}

export const MISSISSIPPI: PlaceBudgetSpec = {
  placeId: "28",
  placeName: "Mississippi",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  cycles: (ctx) => YEARS.map((fy) => cycle(ctx, fy)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "The budget is appropriations, set before the year; Census counts what was spent. Appropriated authority, federal funds especially, is not all spent.",
          "Schedule IV includes reappropriations of earlier years' unspent capital and special fund balances, which Census counts in the year they are spent.",
          "Schedule IV includes the Department of Transportation, the special fund agencies and agencies' other special funds (fees, trust and revolving funds); some of these are insurance trusts or enterprise-like activity outside Census general expenditure, and payments between state agencies are counted twice.",
          "Spending outside appropriations is in Census and not the budget: the universities' and community colleges' own revenue (tuition, auxiliaries, the university hospitals' patient revenue beyond the appropriation), bond-funded capital spent without appropriation in the year, and component units.",
          "Additional and deficit appropriations made in the next session are not in the enacted figure.",
        ],
      },
    ],
    unavailable: null,
  },
};
