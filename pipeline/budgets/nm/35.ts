// New Mexico (state government). Fiscal year July 1 to June 30, named for the year it ends. The
// budget is annual: each regular session (60 days in odd years, 30 in even) passes a General
// Appropriation Act (House Bill 2) for the fiscal year that begins the following July 1. The
// Governor (Department of Finance and Administration, DFA) and the Legislative Finance Committee
// (LFC) each publish a recommendation in December or January; HB 2 is introduced as LFC's bill and
// rewritten by the House Appropriations and Finance Committee. The Governor may veto items and
// parts of it, and signs after the session has adjourned, so the vetoes stand unless an
// extraordinary session overrides them.
//
// Proposed: the Governor's Executive Budget Recommendation (DFA), FY 2022 to FY 2027. Table 1
// ("Executive Recurring Budget Recommendation - General Fund") and Table 2 ("... - Total Funds"),
// "Executive Recommendation Summary (Dollars in Thousands)", column "FY<yy> Recomm": the recurring
// operating budget by agency and by group (Total Judicial, Total Higher Education...) with the
// recommended compensation increase, and the Grand Total. Appendix A, DFA's General Fund Financial
// Summary, gives the budgeted revenue: the budget year's "Subtotal Recurring Revenue", the
// Consensus Revenue Estimating Group's (CREG) August estimate as updated in December, plus any
// recurring revenue change the Governor proposes.
//
// Adopted: FY 2027 only, from LFC's Post-Session Review of April 2026 and the act itself (Laws 2026,
// Chapter 67).
// - General Fund by agency: the Review's Appendix C, "HB 2 - FY27 General Fund Appropriations
//   Summary by Agency", column "Final Total", which is the act after the Governor's line-item
//   vetoes (its "Governor Action Changes" column, CYFD's $7,662.0 thousand), so nothing is
//   subtracted again (the lead's veto clarification in docs/budgets-requests.md).
// - All funds: the act's Section 4 prints its totals as passed ("TOTAL <section>" rows and "GRAND
//   TOTAL FISCAL YEAR 2027 APPROPRIATIONS"), before the vetoes. Each section total that a sustained
//   veto changed, and the grand total, is derived: the printed total minus the vetoes the Review's
//   Appendix D ("General Appropriation Act Vetoes") lists for that section. The reader requires each
//   declared veto on Appendix D and that they add to its printed "Section 4 Total", or it stops.
// - Revenue: Appendix A, "General Fund Financial Summary, 2026 Session - Post-Veto", the FY 2027
//   "Total Recurring Revenue" (CREG's December 2025 estimate plus the session's revenue changes).
//
// Not recorded, and why:
// - Adopted figures for FY 2022 to FY 2026. The act as passed prints appropriations before the
//   vetoes, and every one of those acts was signed with line-item vetoes (Chapters 137 of 2021, 54
//   of 2022, 210 of 2023, 69 of 2024, 160 of 2025: dozens of vetoed passages each, named by page and
//   line, not by amount). LFC's Post-Session Reviews, which state each year's act after the vetoes,
//   are listed on nmlegis.gov only through a form that answers this workspace's request with an
//   error page unless it carries a session cookie (no cookies are sent), and only the current
//   year's review is linked directly. So those years hold the proposal only, and each says so.
// - The Census cross-check (FY 2024): no adopted FY 2024 figure, for the reason above.
// - LFC's own budget recommendation: it is the Legislature's committee's proposal, not the
//   executive's, and HB 2 as introduced follows it; the Governor's recommendation is the proposal.
// - Positions: the act prints authorized FTE by program but no total, and the Executive
//   Recommendation's summary tables print none.
// - Nonrecurring (special, supplemental, deficiency, IT) appropriations and capital outlay: outside
//   the recurring budget both editions total.
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { lineOf, quotedEvent, type TableMeta } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  actPageNumber,
  actTotalRows,
  billActions,
  execFolio,
  execRows,
  lfcGaaRows,
  millions,
  splitRow,
  thousands,
} from "./readers.ts";

const TERMS =
  "Public record of the State of New Mexico; no license stated, reused as a public record with attribution";
const DFA = "New Mexico Department of Finance and Administration, State Budget Division";
const LFC = "New Mexico Legislative Finance Committee";
const LEGISLATURE = "New Mexico Legislature";
const DFA_UPLOADS = "https://www.nmdfa.state.nm.us/wp-content/uploads";
const NMLEGIS = "https://www.nmlegis.gov";

/** Thousands printed to one decimal: the printed unit is $100. */
const TENTH_OF_THOUSAND = 100;

interface ExecBook {
  fy: number;
  path: string;
  /** PDF pages of Table 1 (General Fund) and Table 2 (Total Funds), first and last. */
  gf: [number, number];
  tf: [number, number];
  /** PDF page of Appendix A's General Fund Financial Summary (revenue) and the month it is dated. */
  gffs: number;
  gffsMonth: string;
}

const EXEC_BOOKS: ExecBook[] = [
  {
    fy: 2022,
    path: "2021/01/FY22-Executive-Budget-Recommendation-1.pdf",
    gf: [27, 33],
    tf: [34, 40],
    gffs: 175,
    gffsMonth: "January 2021",
  },
  {
    fy: 2023,
    path: "2022/01/Fiscal-Year-2023-Executive-Budget-Recommendation.pdf",
    gf: [35, 40],
    tf: [41, 48],
    gffs: 153,
    gffsMonth: "January 2022",
  },
  {
    fy: 2024,
    path: "2023/01/Fiscal-Year-2024-Executive-Budget-Recommendation.pdf",
    gf: [23, 30],
    tf: [31, 39],
    gffs: 147,
    gffsMonth: "January 2023",
  },
  {
    fy: 2025,
    path: "2024/01/FY25-Executive-Budget-Recommendation.pdf",
    gf: [27, 34],
    tf: [35, 43],
    gffs: 166,
    gffsMonth: "January 2024",
  },
  {
    fy: 2026,
    path: "2024/12/Executive-Budget-FY26-Digital-1.pdf",
    gf: [31, 38],
    tf: [39, 47],
    gffs: 176,
    gffsMonth: "December 2024",
  },
  {
    fy: 2027,
    path: "2025/12/FY27-Executive-Budget-Recommendation.pdf",
    gf: [27, 34],
    tf: [35, 43],
    gffs: 164,
    gffsMonth: "December 2025",
  },
];

/** The session that passed each fiscal year's General Appropriation Act, and its chapter. */
const SESSIONS: Record<number, { session: string; chapter: number }> = {
  2022: { session: "21", chapter: 137 },
  2023: { session: "22", chapter: 54 },
  2024: { session: "23", chapter: 210 },
  2025: { session: "24", chapter: 69 },
  2026: { session: "25", chapter: 160 },
  2027: { session: "26", chapter: 67 },
};

const yy = (fy: number) => String(fy).slice(2);
const execId = (fy: number) => `executive-recommendation-fy${fy}`;
const execTitle = (fy: number) => `FY ${yy(fy)} Executive Budget Recommendation`;
const billId = (fy: number) => `hb2-status-${2000 + Number(SESSIONS[fy]?.session)}`;

const PSR_ID = "lfc-post-session-review-2026";
const PSR_TITLE = "Legislating for Results: Post-Session Review, April 2026";
const ACT_ID = "general-appropriation-act-2026";
const ACT_TITLE =
  "General Appropriation Act of 2026 (House Bill 2 and 3, final version; Laws 2026, Chapter 67)";

const documents: DocumentSpec[] = [
  ...EXEC_BOOKS.map((b): DocumentSpec => ({
    id: execId(b.fy),
    title: execTitle(b.fy),
    publisher: DFA,
    url: `${DFA_UPLOADS}/${b.path}`,
    format: "pdf",
    file: `executive-budget-recommendation-fy${b.fy}.pdf`,
    coversYear: b.fy,
    terms: TERMS,
  })),
  ...EXEC_BOOKS.map((b): DocumentSpec => {
    const s = SESSIONS[b.fy];
    if (!s) throw new Error(`no session for FY ${b.fy}`);
    return {
      id: billId(b.fy),
      title: `20${s.session} Regular Session - HB 2 (General Appropriation Act of 20${s.session}): bill status`,
      publisher: LEGISLATURE,
      url: `${NMLEGIS}/Legislation/Legislation?chamber=H&legType=B&legNo=2&year=${s.session}`,
      format: "html",
      file: `hb2-status-20${s.session}.html`,
      coversYear: b.fy,
      terms: TERMS,
    };
  }),
  {
    id: PSR_ID,
    title: PSR_TITLE,
    publisher: LFC,
    url: `${NMLEGIS}/Entity/LFC/Documents/Session_Publications/Post_Session_Fiscal_Reviews/2026%20Post%20Session.pdf`,
    format: "pdf",
    file: "lfc-post-session-review-2026.pdf",
    coversYear: 2027,
    terms: TERMS,
  },
  {
    id: ACT_ID,
    title: ACT_TITLE,
    publisher: LEGISLATURE,
    url: `${NMLEGIS}/Sessions/26%20Regular/final/HB0002.pdf`,
    format: "pdf",
    file: "general-appropriation-act-2026.pdf",
    coversYear: 2027,
    terms: TERMS,
  },
];

// ---- proposed: the Executive Budget Recommendation ----

const EXEC_BASIS_GF =
  "The Governor's recurring General Fund budget recommendation: every agency's recurring operating appropriation (Section 4 of the General Appropriation Act, the Legislature's own feed bill included) plus the recommended compensation increases. Nonrecurring special, supplemental, deficiency and IT appropriations and capital outlay are not included";
const EXEC_BASIS_ALL =
  "The Governor's recurring budget recommendation from all funds (General Fund, other state funds, internal service funds and interagency transfers, federal funds): every agency's recurring operating appropriation plus the recommended compensation increases. Interagency transfers are counted in both agencies. Nonrecurring appropriations and capital outlay are not included";
const EXEC_REVENUE_BASIS =
  "Budgeted revenue estimate: recurring General Fund revenue for the budget year, the Consensus Revenue Estimating Group's August estimate as updated in December, plus any recurring revenue change the Governor's recommendation includes (DFA's General Fund Financial Summary, Appendix A). An estimate, not collections";

function execPageLabel(ctx: PlaceContext, doc: string, page: number): string {
  const folio = execFolio(ctx.pageText(doc, page));
  return folio === null ? `PDF page ${page}` : `printed page ${folio}`;
}

/** The table's title as the first page prints it ("Table 1: FY27 Executive Recurring ..."). */
function execTableTitle(pageText: string, which: "General Fund" | "Total Funds"): string {
  const line = pageText
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .find((l) => l.includes("Executive Recurring Budget Recommendation"));
  if (!line) throw new Error("no table title");
  const title = /^Table \d/.test(line) || /Table \d$/.test(line) ? line : `${line} (${which})`;
  return /General Fund|Total Funds/.test(title) ? title : `${title} - ${which}`;
}

interface ExecRead {
  agency: BudgetLine[];
  group: BudgetLine[];
  total: BudgetValue;
  title: string;
  /** Agency rows the table prints twice under the same code and name. */
  repeated: string[];
}

function readExecTable(
  ctx: PlaceContext,
  b: ExecBook,
  which: "General Fund" | "Total Funds",
): ExecRead {
  const doc = execId(b.fy);
  const [first, last] = which === "General Fund" ? b.gf : b.tf;
  const title = execTableTitle(ctx.pageText(doc, first), which);
  const column = `${execTitle(b.fy)}: FY${yy(b.fy)} Recomm`;
  const agency: BudgetLine[] = [];
  const group: BudgetLine[] = [];
  const repeated: string[] = [];
  let total: BudgetValue | null = null;
  for (let page = first; page <= last; page++) {
    const text = ctx.pageText(doc, page);
    const head = text.split("\n").slice(0, 16).join("\n");
    if (!new RegExp(`^\\s*${which}\\s*$`, "m").test(head))
      throw new Error(`${doc} p${page}: not the ${which} table`);
    if (!/Recomm\s+Change\s+Change\s*$/m.test(head) || !new RegExp(`FY ?${yy(b.fy)}\\b`).test(head))
      throw new Error(`${doc} p${page}: no FY${yy(b.fy)} Recomm column header`);
    const meta: TableMeta = {
      id: "",
      measure: "spending",
      scope: which === "General Fund" ? "general_fund" : "all_funds",
      dimension: "department",
      basisKey: "executive-recurring",
      precision: TENTH_OF_THOUSAND,
      doc,
      page,
      pageLabel: execPageLabel(ctx, doc, page),
      title,
    };
    for (const row of execRows(text)) {
      const amount = thousands(row.figures[2] ?? "");
      if (row.kind === "grand-total") {
        if (total) throw new Error(`${doc}: two Grand Total rows`);
        if (amount === null) throw new Error(`${doc}: Grand Total prints a dash`);
        total = { amount, receipt: lineOf(meta, row.label, amount, column).receipt };
        continue;
      }
      if (amount === null || amount === 0) continue;
      if (row.kind === "agency") {
        const line = lineOf(meta, row.label, amount, column);
        // FY 2026's Table 2 prints "92400 Public Education Department" on two rows with different
        // figures. Both are kept as printed; the second is named apart so the lines stay distinct.
        if (agency.some((l) => l.key === line.key)) {
          repeated.push(row.label);
          agency.push({
            ...line,
            key: `${line.key}-second-row`,
            name: `${line.name} (second row)`,
          });
        } else agency.push(line);
      }
      if (row.kind === "group" || row.kind === "compensation-total")
        group.push(lineOf(meta, row.label, amount, column));
    }
  }
  if (!total) throw new Error(`${doc}: no Grand Total for the ${which} table`);
  return { agency, group, total, title, repeated };
}

function execTables(read: ExecRead, scope: "general_fund" | "all_funds"): BudgetTable[] {
  const base = {
    measure: "spending" as const,
    scope,
    basisKey: "executive-recurring",
    precision: TENTH_OF_THOUSAND,
    total: read.total,
  };
  const tag = scope === "general_fund" ? "general-fund" : "all-funds";
  return [
    {
      ...base,
      id: `${tag}-by-agency`,
      dimension: "department",
      title: read.title,
      lines: read.agency,
    },
    {
      ...base,
      id: `${tag}-by-group`,
      dimension: "category",
      title: `${read.title}: group totals`,
      lines: read.group,
    },
  ];
}

/** The last of `count` figures on the one line of a page whose label matches `row`, in millions. */
function millionsFigure(
  ctx: PlaceContext,
  at: Omit<BudgetCite, "row"> & { page: number; row: RegExp; count: number },
): BudgetValue {
  const hits = ctx
    .pageText(at.doc, at.page)
    .split("\n")
    .map((l) => splitRow(l, at.count))
    .filter((r): r is { label: string; figures: string[] } => r !== null && at.row.test(r.label));
  const hit = hits[0];
  if (hits.length !== 1 || !hit)
    throw new Error(`${at.doc} p${at.page}: ${hits.length} rows match ${at.row}`);
  const amount = millions(hit.figures[at.count - 1] ?? "");
  if (amount === null) throw new Error(`${at.doc} p${at.page}: ${at.row} prints a dash`);
  return {
    amount,
    receipt: {
      doc: at.doc,
      page: at.page,
      pageLabel: at.pageLabel,
      table: at.table,
      row: hit.label,
      column: at.column,
    },
  };
}

/** The year header of a General Fund Financial Summary must end with the budget year. */
function requireYearHeader(text: string, fy: number, where: string): void {
  const ok = text
    .split("\n")
    .some((l) =>
      new RegExp(`FY ?(20)?\\d\\d\\s+FY ?(20)?\\d\\d\\s+FY ?(20)?${yy(fy)}\\s*$`).test(l.trim()),
    );
  if (!ok) throw new Error(`${where}: no year header ending FY ${fy}`);
}

function proposedSnapshot(ctx: PlaceContext, b: ExecBook): BudgetSnapshot {
  const gf = readExecTable(ctx, b, "General Fund");
  const all = readExecTable(ctx, b, "Total Funds");
  const doc = execId(b.fy);
  const gffsText = ctx.pageText(doc, b.gffs);
  requireYearHeader(gffsText, b.fy, `${doc} p${b.gffs}`);
  const revenueTable = `Budgeted revenue estimate (General Fund Financial Summary, ${b.gffsMonth}: Recurring Revenue)`;
  const revenue = millionsFigure(ctx, {
    doc,
    page: b.gffs,
    pageLabel: execPageLabel(ctx, doc, b.gffs),
    table: revenueTable,
    column: `${execTitle(b.fy)}, Appendix A: General Fund Financial Summary: Est. FY${yy(b.fy)}`,
    row: /^Subtotal Recurring Revenue$/,
    count: 3,
  });
  const totals: BudgetTotal[] = [
    {
      measure: "spending",
      scope: "general_fund",
      basisKey: "executive-recurring",
      basis: EXEC_BASIS_GF,
      value: gf.total,
    },
    {
      measure: "spending",
      scope: "all_funds",
      basisKey: "executive-recurring",
      basis: EXEC_BASIS_ALL,
      value: all.total,
    },
    {
      measure: "revenue",
      scope: "general_fund",
      basisKey: "gffs-recurring-revenue",
      basis: EXEC_REVENUE_BASIS,
      value: revenue,
    },
  ];
  return {
    id: `fy${b.fy}-proposed`,
    fiscalYear: b.fy,
    stage: "proposed",
    stageLabel: "Governor's Executive Budget Recommendation",
    role: "budget_year",
    columnLabel: `${execTitle(b.fy)}: FY${yy(b.fy)} Recomm`,
    totals,
    tables: [...execTables(gf, "general_fund"), ...execTables(all, "all_funds")],
    notes: [
      ...[
        ...gf.repeated.map(
          (r) =>
            `Table 1 prints "${r}" on two rows with different figures; both are kept as printed, the second named "(second row)".`,
        ),
        ...all.repeated.map(
          (r) =>
            `Table 2 prints "${r}" on two rows with different figures; both are kept as printed, the second named "(second row)".`,
        ),
      ],
      `The Governor's recurring budget as DFA's Executive Budget Recommendation prints it (Tables 1 and 2, "Executive Recommendation Summary", dollars in thousands, column "FY${yy(b.fy)} Recomm"). Agency lines are the five-digit business units; the program rows printed under them are not lines. Nonrecurring appropriations (the book's Table 4) and capital outlay are not included.`,
      `Revenue is the budget year's recurring General Fund revenue in DFA's General Fund Financial Summary (${b.gffsMonth}): the Consensus Revenue Estimating Group's estimate plus any recurring revenue change the recommendation includes, printed in millions of dollars. A budgeted revenue estimate, not collections.`,
    ],
  };
}

// ---- adopted: FY 2027, the Post-Session Review and the act ----

const ADOPTED_COLUMN =
  "General Appropriation Act of 2026 (Laws 2026, Chapter 67), after the Governor's line-item vetoes";
const LFC_GF_BASIS =
  "General Fund recurring appropriations of the General Appropriation Act of 2026 by agency, after the Governor's line-item vetoes, with the act's compensation appropriations, as LFC's Post-Session Review totals them (TOTAL GENERAL APPROPRIATION ACT). The Legislature's feed bill, a separate act, is not included";
const ACT_GF_BASIS =
  "General Fund appropriations of Section 4 (recurring operating budgets) of the General Appropriation Act of 2026 after the Governor's sustained line-item vetoes. Compensation (Section 8), special, supplemental, deficiency and IT appropriations, fund transfers and the feed bill are not included";
const ACT_ALL_BASIS =
  "Section 4 (recurring operating budgets) of the General Appropriation Act of 2026 from all funds (General Fund, other state funds, internal service funds and interagency transfers, federal funds) after the Governor's sustained line-item vetoes. Interagency transfers are counted in both agencies. Compensation (Section 8), special, supplemental, deficiency and IT appropriations, fund transfers, capital outlay and the feed bill are not included";
const ADOPTED_REVENUE_BASIS =
  "Budgeted revenue estimate: recurring General Fund revenue for FY 2027 that the enacted budget rests on, the Consensus Revenue Estimating Group's December 2025 estimate plus the 2026 session's recurring revenue changes, as LFC's post-veto General Fund Financial Summary states it. An estimate, not collections";

interface Veto {
  /** Item number in the Review's Appendix D. */
  item: number;
  /** The act's page the veto falls on, as Appendix D gives it. */
  actPage: number;
  agency: string;
  fund: "general" | "other";
  /** Thousands. */
  amount: number;
  /** The Appendix D line that prints it (pdftotext -layout). */
  line: RegExp;
  /** The Section 4 total row of the section the act's page falls in. */
  section: string;
}

/**
 * The 2026 vetoes of Section 4 appropriations with a dollar amount, from Appendix D ("General
 * Appropriation Act Vetoes"); every other Section 4 veto there is language only ("X"). The reader
 * requires each line and that they add to Appendix D's printed Section 4 Total.
 */
const VETOES_2026: Veto[] = [
  {
    item: 2,
    actPage: 71,
    agency: "Department of Wildlife",
    fund: "other",
    amount: 932.4,
    line: /^\s*4\s+71\s+\$\s+\(932\.4\)\s*$/m,
    section: "TOTAL AGRICULTURE, ENERGY AND NATURAL RESOURCES",
  },
  {
    item: 6,
    actPage: 95,
    agency: "HCA",
    fund: "other",
    amount: 2000.0,
    line: /^\s*6\s+4\s+95\s+HCA\s+\$\s+\(2,000\.0\)\s*$/m,
    section: "TOTAL HEALTH, HOSPITALS AND HUMAN SERVICES",
  },
  {
    item: 8,
    actPage: 121,
    agency: "CYFD",
    fund: "general",
    amount: 7662.0,
    line: /^\s*4\s+121-122\s+CYFD\s+\$\s+\(7,662\.0\)\s*$/m,
    section: "TOTAL HEALTH, HOSPITALS AND HUMAN SERVICES",
  },
];
const PSR_VETO_PAGES = [65, 66];
const SECTION_4_VETO_TOTAL = { general: 7662.0, other: 2932.4, total: 10594.4 };
const VETO_TABLE = "Appendix D - General Appropriation Act Vetoes (in thousands)";

/** PDF pages of the act holding Section 4's TOTAL rows, the last with the GRAND TOTAL. */
const ACT_TOTAL_PAGES = [5, 21, 48, 66, 80, 123, 133, 136, 139, 178, 184];

function vetoCites(ctx: PlaceContext): { veto: Veto; cite: BudgetCite }[] {
  const pages = PSR_VETO_PAGES.map((p) => ({ page: p, text: ctx.pageText(PSR_ID, p) }));
  const out = VETOES_2026.map((veto) => {
    const at = pages.filter((p) => veto.line.test(p.text));
    const hit = at[0];
    if (at.length !== 1 || !hit)
      throw new Error(`veto item ${veto.item} not found once on Appendix D`);
    return {
      veto,
      cite: {
        doc: PSR_ID,
        page: hit.page,
        pageLabel: `printed page ${hit.page - 6}`,
        table: VETO_TABLE,
        row: `Item ${veto.item}: Section 4, page ${veto.actPage}, ${veto.agency}`,
        column: veto.fund === "general" ? "General Fund" : "OSF/ISIA/ FF",
      },
    };
  });
  const totalLine = /Section 4 Total\s+\$\s+\(7,662\.0\)\s+\$\s+\(2,932\.4\)\s+\$\s+\(10,594\.4\)/;
  if (!pages.some((p) => totalLine.test(p.text)))
    throw new Error("Appendix D: no Section 4 Total row");
  const sum = (fund: Veto["fund"]) =>
    Math.round(VETOES_2026.filter((v) => v.fund === fund).reduce((a, v) => a + v.amount, 0) * 10);
  if (
    sum("general") !== Math.round(SECTION_4_VETO_TOTAL.general * 10) ||
    sum("other") !== Math.round(SECTION_4_VETO_TOTAL.other * 10) ||
    Math.round((SECTION_4_VETO_TOTAL.general + SECTION_4_VETO_TOTAL.other) * 10) !==
      Math.round(SECTION_4_VETO_TOTAL.total * 10)
  )
    throw new Error("the declared Section 4 vetoes do not add to Appendix D's Section 4 Total");
  return out;
}

const VETO_METHOD =
  "adopted (after vetoes) = the act's printed Section 4 figure as passed minus the Governor's line-item vetoes in it, as LFC's Post-Session Review lists them (Appendix D)";

function actSection4(ctx: PlaceContext): {
  table: BudgetTable;
  all: BudgetValue;
  general: BudgetValue;
} {
  const vetoes = vetoCites(ctx);
  const sections: { label: string; total: number; cite: BudgetCite; actPage: number }[] = [];
  let grand: { figures: string[]; cite: Omit<BudgetCite, "column"> } | null = null;
  for (const page of ACT_TOTAL_PAGES) {
    const text = ctx.pageText(ACT_ID, page);
    const printed = actPageNumber(text);
    if (printed === null) throw new Error(`${ACT_ID} p${page}: no bill page number`);
    for (const row of actTotalRows(text)) {
      const cite = {
        doc: ACT_ID,
        page,
        pageLabel: `bill page ${printed}`,
        table: "Section 4, General Appropriation Act of 2026",
        row: row.label,
      };
      if (/^GRAND TOTAL FISCAL YEAR 2027 APPROPRIATIONS$/.test(row.label)) {
        if (row.figures.length !== 5) throw new Error("GRAND TOTAL does not print five figures");
        grand = { figures: row.figures, cite };
        continue;
      }
      if (grand) throw new Error(`a TOTAL row after the GRAND TOTAL on p${page}`);
      const total = thousands(row.figures.at(-1) ?? "");
      if (total === null) throw new Error(`${row.label} prints a dash`);
      sections.push({
        label: row.label,
        total,
        actPage: printed,
        cite: { ...cite, column: "General Appropriation Act of 2026, Section 4: Total/Target" },
      });
    }
  }
  if (!grand) throw new Error("no GRAND TOTAL FISCAL YEAR 2027 APPROPRIATIONS row");
  if (sections.length !== 11)
    throw new Error(`expected 11 Section 4 TOTAL rows, read ${sections.length}`);
  // Each veto falls in the first section whose TOTAL row is printed on or after its page.
  for (const { veto } of vetoes) {
    const section = sections.find((s) => s.actPage >= veto.actPage);
    if (section?.label !== veto.section)
      throw new Error(`veto item ${veto.item} (page ${veto.actPage}) is not in ${veto.section}`);
  }
  const meta: TableMeta = {
    id: "section-4-by-function",
    measure: "spending",
    scope: "all_funds",
    dimension: "category",
    basisKey: "act-section-4",
    precision: TENTH_OF_THOUSAND,
    doc: ACT_ID,
    page: null,
    pageLabel: "",
    title: "General Appropriation Act of 2026, Section 4: section totals (all funds), after vetoes",
  };
  const lines: BudgetLine[] = sections.map((s) => {
    const own = vetoes.filter((v) => v.veto.section === s.label);
    const line = lineOf(
      { ...meta, page: s.cite.page, pageLabel: s.cite.pageLabel },
      s.label,
      s.total,
      s.cite.column ?? "",
    );
    if (own.length === 0) return { ...line, receipt: s.cite };
    const cut = own.reduce((a, v) => a + Math.round(v.veto.amount * 1000), 0);
    return {
      ...line,
      amount: s.total - cut,
      receipt: {
        ...s.cite,
        derived: { method: VETO_METHOD, inputs: [s.cite, ...own.map((v) => v.cite)] },
      },
    };
  });
  const figure = (i: number) => {
    const v = thousands(grand?.figures[i] ?? "");
    if (v === null) throw new Error("GRAND TOTAL prints a dash");
    return v;
  };
  const allCite: BudgetCite = {
    ...grand.cite,
    column: "General Appropriation Act of 2026, Section 4: Total/Target",
  };
  const gfCite: BudgetCite = {
    ...grand.cite,
    column: "General Appropriation Act of 2026, Section 4: General Fund",
  };
  const cutAll = vetoes.reduce((a, v) => a + Math.round(v.veto.amount * 1000), 0);
  const cutGf = vetoes
    .filter((v) => v.veto.fund === "general")
    .reduce((a, v) => a + Math.round(v.veto.amount * 1000), 0);
  const all: BudgetValue = {
    amount: figure(4) - cutAll,
    receipt: {
      ...allCite,
      derived: { method: VETO_METHOD, inputs: [allCite, ...vetoes.map((v) => v.cite)] },
    },
  };
  const general: BudgetValue = {
    amount: figure(0) - cutGf,
    receipt: {
      ...gfCite,
      derived: {
        method: VETO_METHOD,
        inputs: [gfCite, ...vetoes.filter((v) => v.veto.fund === "general").map((v) => v.cite)],
      },
    },
  };
  return {
    table: {
      id: meta.id,
      measure: "spending",
      scope: "all_funds",
      dimension: "category",
      basisKey: meta.basisKey,
      precision: TENTH_OF_THOUSAND,
      title: meta.title,
      total: all,
      lines,
    },
    all,
    general,
  };
}

function lfcGeneralFundTable(ctx: PlaceContext): BudgetTable {
  const pages = [61, 62, 63, 64];
  const title =
    "Appendix C - HB 2 - FY27 General Fund Appropriations Summary by Agency (in thousands)";
  const column =
    "LFC Post-Session Review (2026), Appendix C: HB 2 - FY27 General Fund Appropriations Summary by Agency: Final Total";
  const lines: BudgetLine[] = [];
  let total: BudgetValue | null = null;
  for (const page of pages) {
    const text = ctx.pageText(PSR_ID, page);
    if (!text.includes("HB 2 - FY27 General Fund Appropriations Summary by Agency"))
      throw new Error(`${PSR_ID} p${page}: not Appendix C`);
  }
  // Rows are read across the pages in order; each is cited on the page that prints it.
  const perPage = pages.map((p) => ({ page: p, text: ctx.pageText(PSR_ID, p) }));
  const rows = lfcGaaRows(perPage.map((p) => p.text));
  const pageOf = (label: string, dollars: string[]) => {
    const pattern = dollars.at(-1) ?? "";
    const found = perPage.filter((p) => p.text.includes(label) && p.text.includes(pattern));
    const hit = found[0];
    if (!hit) throw new Error(`Appendix C: cannot place "${label}"`);
    return hit.page;
  };
  for (const row of rows) {
    const final = row.dollars.at(-1) ?? "";
    const amount = thousands(final);
    const isAgency = /^\d{5}\s/.test(row.label);
    const isComp = row.label === "COMPENSATION/OTHER*";
    const isTotal = row.label === "TOTAL GENERAL APPROPRIATION ACT";
    if (!isAgency && !isComp && !isTotal) continue;
    if (row.dollars.length < 6 || row.dollars.length > 7)
      throw new Error(`Appendix C: "${row.label}" prints ${row.dollars.length} dollar figures`);
    const page = pageOf(row.label, row.dollars);
    const meta: TableMeta = {
      id: "general-fund-by-agency",
      measure: "spending",
      scope: "general_fund",
      dimension: "department",
      basisKey: "lfc-gaa-general-fund",
      precision: TENTH_OF_THOUSAND,
      doc: PSR_ID,
      page,
      pageLabel: `printed page ${page - 6}`,
      title,
    };
    if (isTotal) {
      if (amount === null) throw new Error("TOTAL GENERAL APPROPRIATION ACT prints a dash");
      total = { amount, receipt: lineOf(meta, row.label, amount, column).receipt };
      continue;
    }
    if (amount === null || amount === 0) continue;
    lines.push(lineOf(meta, row.label, amount, column));
  }
  if (!total) throw new Error("Appendix C: no total");
  return {
    id: "general-fund-by-agency",
    measure: "spending",
    scope: "general_fund",
    dimension: "department",
    basisKey: "lfc-gaa-general-fund",
    precision: TENTH_OF_THOUSAND,
    title,
    total,
    lines,
  };
}

function adoptedSnapshot2027(ctx: PlaceContext): BudgetSnapshot {
  const gf = lfcGeneralFundTable(ctx);
  const s4 = actSection4(ctx);
  const gffsPage = 57;
  const gffs = ctx.pageText(PSR_ID, gffsPage);
  if (!/General Fund Financial Summary\s+2026 Session - Post-Veto/.test(gffs.replace(/\s+/g, " ")))
    throw new Error("Post-Session Review p57 is not the post-veto General Fund Financial Summary");
  requireYearHeader(gffs, 2027, `${PSR_ID} p${gffsPage}`);
  const revenue = millionsFigure(ctx, {
    doc: PSR_ID,
    page: gffsPage,
    pageLabel: `printed page ${gffsPage - 6}`,
    table:
      "Budgeted revenue estimate (Appendix A - General Fund Financial Summary, 2026 Session - Post-Veto: Total Recurring Revenue)",
    column:
      "LFC Post-Session Review (2026), Appendix A: General Fund Financial Summary, 2026 Session - Post-Veto: Estimate FY2027",
    row: /^Total Recurring Revenue$/,
    count: 3,
  });
  const fmt = (n: number) => `$${n.toLocaleString("en-US")}`;
  return {
    id: "fy2027-adopted",
    fiscalYear: 2027,
    stage: "adopted",
    stageLabel: "General Appropriation Act of 2026, after the Governor's line-item vetoes",
    role: "budget_year",
    columnLabel: ADOPTED_COLUMN,
    totals: [
      {
        measure: "spending",
        scope: "general_fund",
        basisKey: "lfc-gaa-general-fund",
        basis: LFC_GF_BASIS,
        value: gf.total,
      },
      {
        measure: "spending",
        scope: "general_fund",
        basisKey: "act-section-4",
        basis: ACT_GF_BASIS,
        value: s4.general,
      },
      {
        measure: "spending",
        scope: "all_funds",
        basisKey: "act-section-4",
        basis: ACT_ALL_BASIS,
        value: s4.all,
      },
      {
        measure: "revenue",
        scope: "general_fund",
        basisKey: "gffs-recurring-revenue",
        basis: ADOPTED_REVENUE_BASIS,
        value: revenue,
      },
    ],
    tables: [gf, s4.table],
    notes: [
      "Vetoes: the Governor signed House Bill 2 (Laws 2026, Chapter 67) on March 11, 2026, after the session adjourned, with line-item vetoes. LFC's Post-Session Review lists them in Appendix D; in Section 4, three carry amounts: Department of Wildlife other state funds $932.4 thousand (page 71), Health Care Authority internal service funds/interagency transfers $2,000.0 thousand (page 95) and Children, Youth and Families Department General Fund $7,662.0 thousand (pages 121-122); the rest strike language only. Section 4 Total: General Fund $(7,662.0), other funds $(2,932.4), total $(10,594.4) thousand.",
      `General Fund by agency is LFC's Appendix C "Final Total" column, which already leaves out the vetoes (its "Governor Action Changes" column), so nothing is subtracted from it. Its total, ${fmt(gf.total.amount)}, is LFC's TOTAL GENERAL APPROPRIATION ACT, which includes the act's compensation appropriations and leaves out the Legislature's feed bill.`,
      `All funds is the act's Section 4 as passed less the Section 4 vetoes, section by section (derived figures citing the act's total row and Appendix D): ${fmt(s4.all.amount)}. The act's General Fund Section 4 total less the CYFD veto is ${fmt(s4.general.amount)}; it differs from LFC's General Fund total because LFC's total adds compensation and other items outside Section 4.`,
      "Revenue is the FY 2027 Total Recurring Revenue in LFC's post-veto General Fund Financial Summary (Appendix A, in millions): the Consensus Revenue Estimating Group's August 2025 estimate, its December 2025 update and the 2026 session's recurring revenue changes. A budgeted revenue estimate, not collections.",
    ],
  };
}

// ---- events ----

function events(ctx: PlaceContext, b: ExecBook): BudgetEvent[] {
  const s = SESSIONS[b.fy];
  if (!s) throw new Error(`no session for FY ${b.fy}`);
  const sessionYear = 2000 + Number(s.session);
  const out: BudgetEvent[] = [];
  const [month, year] = b.gffsMonth.split(" ");
  const monthNumber = String(
    [
      "January",
      "February",
      "March",
      "April",
      "May",
      "June",
      "July",
      "August",
      "September",
      "October",
      "November",
      "December",
    ].indexOf(month ?? "") + 1,
  ).padStart(2, "0");
  out.push(
    quotedEvent(ctx, {
      kind: "proposed_released",
      date: `${year}-${monthNumber}`,
      label: `The Governor's FY ${b.fy} Executive Budget Recommendation (its General Fund Financial Summary is dated ${b.gffsMonth})`,
      status: "held",
      receipt: {
        doc: execId(b.fy),
        page: b.gffs,
        pageLabel: execPageLabel(ctx, execId(b.fy), b.gffs),
        table: "Appendix A: General Fund Financial Summary",
        row: null,
        column: null,
        quote: `GENERAL FUND FINANCIAL SUMMARY ${b.gffsMonth}`,
      },
    }),
  );
  const doc = billId(b.fy);
  const actions = billActions(ctx.htmlText(doc), sessionYear);
  const add = (kind: BudgetEvent["kind"], pattern: RegExp, label: string, required: boolean) => {
    const hits = actions.filter((a) => pattern.test(a.text));
    const hit = hits[0];
    if (hits.length > 1) throw new Error(`${doc}: ${hits.length} actions match ${pattern}`);
    if (!hit) {
      if (required) throw new Error(`${doc}: no action ${pattern}`);
      return;
    }
    out.push(
      quotedEvent(ctx, {
        kind,
        date: hit.date,
        label,
        status: "held",
        receipt: {
          doc,
          page: null,
          pageLabel: "bill status page, actions",
          table: "Bill actions",
          row: null,
          column: null,
          quote: hit.quote,
        },
      }),
    );
  };
  add(
    "committee_report",
    /^HAFC: Reported by committee/,
    "The House Appropriations and Finance Committee reports its substitute for HB 2",
    true,
  );
  add("floor_vote", /^Passed in the House of Representatives/, "The House passes HB 2", true);
  add(
    "committee_report",
    /^SFC: Reported by committee/,
    "The Senate Finance Committee reports HB 2 with amendments",
    true,
  );
  add("floor_vote", /^Passed in the Senate/, "The Senate passes HB 2", true);
  add(
    "floor_vote",
    /^House has concurred with Senate Amendments/,
    "The House concurs in the Senate's amendments",
    false,
  );
  add(
    "floor_vote",
    /^House Report Adopted/,
    "The House adopts the conference committee's report",
    false,
  );
  add(
    "floor_vote",
    /^Senate Report Adopted/,
    "The Senate adopts the conference committee's report",
    false,
  );
  add(
    "adopted",
    new RegExp(`^Signed by Governor - Chapter ${s.chapter}$`),
    `The Governor signs the General Appropriation Act of ${sessionYear} with line-item vetoes (Laws ${sessionYear}, Chapter ${s.chapter})`,
    true,
  );
  return out;
}

// ---- cycles ----

const NO_ADOPTED = (fy: number, chapter: number, session: number) =>
  `No adopted snapshot: the General Appropriation Act of ${session} (Laws ${session}, Chapter ${chapter}) was signed with line-item vetoes, and the act prints its appropriations as passed, before them; the Governor's message states each veto by page and line, not by amount. LFC's Post-Session Review states the act after the vetoes, but nmlegis.gov links only the latest review directly (earlier ones only through a form this pipeline cannot use without a session cookie), so no FY ${fy} figure net of vetoes could be read.`;

function cycle(ctx: PlaceContext, b: ExecBook): CycleDraft {
  const s = SESSIONS[b.fy];
  if (!s) throw new Error(`no session for FY ${b.fy}`);
  const session = 2000 + Number(s.session);
  const snapshots = [
    proposedSnapshot(ctx, b),
    ...(b.fy === 2027 ? [adoptedSnapshot2027(ctx)] : []),
  ];
  return {
    cycle: `fy${b.fy}`,
    cycleLabel: `Fiscal year ${b.fy} (July 1, ${b.fy - 1} to June 30, ${b.fy})`,
    cadence: "annual",
    events: events(ctx, b),
    snapshots,
    notes: [
      "Proposed figures are the Governor's recurring budget recommendation (DFA). The Legislative Finance Committee publishes its own recommendation, which House Bill 2 follows as introduced; it is not recorded here.",
      ...(b.fy === 2027
        ? [
            "Adopted figures come from LFC's Post-Session Review (April 2026) and the act (Laws 2026, Chapter 67), after the Governor's line-item vetoes. Proposed and adopted totals are on different bases (the recommendation includes compensation and the feed bill; the act's Section 4 does not), so their difference is not the Legislature's change; the Review's Appendix C sets the General Fund recommendation ($11,329,142.1 thousand, the recommendation's Grand Total) beside the final total by agency.",
          ]
        : [NO_ADOPTED(b.fy, s.chapter, session)]),
    ],
  };
}

export const NEW_MEXICO: PlaceBudgetSpec = {
  placeId: "35",
  placeName: "New Mexico",
  fiscalYearStartMonth: 7,
  documents,
  cycles: (ctx) => EXEC_BOOKS.map((b) => cycle(ctx, b)),
  census: {
    comparisons: [],
    unavailable:
      "Census's latest year for New Mexico is FY 2024, and there is no adopted FY 2024 figure net of the Governor's line-item vetoes: the General Appropriation Act of 2023 prints appropriations as passed, and LFC's 2023 Post-Session Review, which states them after the vetoes, is not reachable from this pipeline (nmlegis.gov lists earlier reviews only through a form that needs a session cookie).",
  },
};
