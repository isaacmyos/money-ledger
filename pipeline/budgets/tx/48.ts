// Texas (state government). Fiscal year September 1 to August 31, named for the year it ends. The
// Legislature meets in odd-numbered years and appropriates a two-year budget, the General
// Appropriations Act (GAA). Before the session the Legislative Budget Board (LBB) staff write the
// recommended budget, the Legislative Budget Estimates (LBE), which is filed as the General
// Appropriations Bill (House Bill 1 and Senate Bill 1); the LBB publishes a House and a Senate
// version. The two chambers amend it, a conference committee settles it, both chambers adopt the
// conference report, and the Governor signs it with line-item vetoes.
//
// Proposed: the LBE "Summary - All Articles" tables (columns "Recommended 2026", "Recommended
// 2027"), from the version for the chamber whose bill became the GAA (Senate Bill 1 in 2021 and
// 2025, House Bill 1 in 2023). Adopted: the LBB's Fiscal Size-up, Appendix B, "Summary of State
// Budget by Fiscal Year" (columns "APPROPRIATED 2026", "APPROPRIATED 2027"): all funds and General
// Revenue by article and by agency, and each method of finance's statewide total. FTE caps come
// from the recapitulation of the LBE and of the GAA as the LBB publishes it.
//
// The LBB's summary books print biennial totals ("Appropriated 2026-27"); those are not recorded,
// because a two-year figure is not a fiscal-year figure. Each year is its own snapshot.
//
// Revenue is not recorded: Texas does not budget revenue. The Comptroller's revenue estimates
// (Biennial Revenue Estimate, Certification Revenue Estimate) are estimates, which the method does
// not accept as a budget. The methods of finance (General Revenue, General Revenue-Dedicated,
// Federal Funds, Other Funds) are recorded as spending by fund.
//
// Pages are PDF indexes; pageLabel gives the printed folio. The Fiscal Size-up's folios run 24
// behind the PDF page.
import type { BudgetEvent, BudgetSnapshot, BudgetTable } from "../../../schema/budgets.ts";
import { layoutTable, quotedEvent, totalOf, type TableMeta } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  appendixAgencyTable,
  rowFigure,
  summaryTable,
  tableOfFigures,
  type AppendixFigure,
} from "./lbb.ts";
import { itemAt } from "../../../shared/must.ts";

const LBB = "Legislative Budget Board";
const TLO = "Texas Legislative Council (Texas Legislature Online)";
const TERMS =
  "Public record published by the State of Texas; no license stated, reused as a public record with attribution";
const SITE = "https://www.lbb.texas.gov";

const BASIS = {
  all: "All funds appropriated (General Revenue, General Revenue-Dedicated, Federal Funds and Other Funds), as the Legislative Budget Board totals them: interagency contracts are excluded, so money one agency pays another is counted once",
  general:
    "General Revenue Funds: the General Revenue Fund and the general revenue accounts that are not dedicated. General Revenue-Dedicated accounts are not included",
  positions:
    "Full-time-equivalent positions paid from appropriated funds: the cap on each agency's staff that the bill sets, summed over all agencies",
} as const;

const KEY = { all: "lbb-all-funds", general: "general-revenue", fte: "appropriated-fte" } as const;

/** The LBE prints article names its own way; these are the Fiscal Size-up's names for them. */
const ARTICLE_NAMES: Record<string, string> = {
  "ARTICLE I - General Government": "Article I – General Government",
  "ARTICLE II - Health and Human Services": "Article II – Health and Human Services",
  "ARTICLE III - Agencies of Education": "Article III – Agencies of Education",
  "ARTICLE IV - The Judiciary": "Article IV – Judiciary",
  "ARTICLE V - Public Safety and Criminal Justice":
    "Article V – Public Safety and Criminal Justice",
  "ARTICLE VI - Natural Resources": "Article VI – Natural Resources",
  "ARTICLE VII - Business and Economic Development":
    "Article VII – Business and Economic Development",
  "ARTICLE VIII - Regulatory": "Article VIII – Regulatory",
  "ARTICLE IX - General Provisions": "Article IX – General Provisions",
  "ARTICLE X - The Legislature": "Article X – Legislature",
};

/** One name per method of finance, whichever book prints it. */
const FUND_NAMES: Record<string, string> = {
  "General Revenue": "General Revenue Funds",
  "General Revenue-Dedicated": "General Revenue–Dedicated Funds",
  "General Revenue–dedicated Funds": "General Revenue–Dedicated Funds",
};

type Fund = "gr" | "grd" | "federal" | "other" | "all";
const FUNDS: Fund[] = ["gr", "grd", "federal", "other"];

// ---- proposed: Legislative Budget Estimates ----

interface Estimates {
  id: string;
  title: string;
  url: string;
  file: string;
  coversYear: number;
  /** "Summary - All Articles" page of each method of finance; folio is the page less 3. */
  pages: Record<Fund, number>;
  /** How the summary pages print each method of finance, in parentheses under the title. */
  heading: Record<Fund, string>;
  /** "SUBMITTED TO THE ... TEXAS LEGISLATURE JANUARY 2025", from the cover. */
  submitted: string;
}

const LBE_HEADING: Record<Fund, string> = {
  gr: "General Revenue",
  grd: "General Revenue-Dedicated",
  federal: "Federal Funds",
  other: "Other Funds",
  all: "All Funds",
};

const LBE_PAGES: Record<Fund, number> = { gr: 4, grd: 5, federal: 6, other: 7, all: 8 };

const ESTIMATES = {
  s89: {
    id: "lbe-senate-2025",
    title:
      "Legislative Budget Estimates by Program, Articles I, II, and III – Public Education, Fiscal Years 2023 to 2027, Senate (LBB recommendations)",
    url: `${SITE}/Documents/Appropriations_Bills/89/LBB_Recommended_Senate/LBE_Senate_Program_I-III_PE_89R.pdf`,
    file: "LBE_Senate_Program_I-III_PE_89R.pdf",
    coversYear: 2027,
    pages: LBE_PAGES,
    heading: LBE_HEADING,
    submitted: "SUBMITTED TO THE EIGHTY-NINTH TEXAS LEGISLATURE JANUARY 2025",
  },
  h88: {
    id: "lbe-house-2023",
    title:
      "Legislative Budget Estimates by Program, Articles I, II, and III – Public Education, Fiscal Years 2021 to 2025, House (LBB recommendations)",
    url: `${SITE}/Documents/Appropriations_Bills/88/LBB_Recommended_House/LBE_House_Program_I-III_PE_88R.pdf`,
    file: "LBE_House_Program_I-III_PE_88R.pdf",
    coversYear: 2025,
    pages: LBE_PAGES,
    heading: LBE_HEADING,
    submitted: "SUBMITTED TO THE EIGHTY-EIGHTH TEXAS LEGISLATURE JANUARY 2023",
  },
  s87: {
    id: "lbe-senate-2021",
    title:
      "Legislative Budget Estimates by Program, Articles I, II, and III – Public Education, Fiscal Years 2019 to 2023, Senate (LBB recommendations)",
    url: `${SITE}/Documents/Appropriations_Bills/87/LBB_Recommended_Senate/LBE_Senate_Program_I-III_PE_87th.pdf`,
    file: "LBE_Senate_Program_I-III_PE_87th.pdf",
    coversYear: 2023,
    pages: LBE_PAGES,
    heading: LBE_HEADING,
    submitted: "SUBMITTED TO THE 87TH TEXAS LEGISLATURE JANUARY 2021",
  },
} satisfies Record<string, Estimates>;

// ---- adopted: Fiscal Size-up, Appendix B; GAA recapitulation for FTE ----

interface SizeUp {
  id: string;
  title: string;
  url: string;
  file: string;
  coversYear: number;
  /** Appendix B figures: the statewide summary page, then the article pages. */
  figures: Record<Fund, { figure: string; summary: number; last: number }>;
  /** The fund headings as the summary pages print them. */
  heading: Record<Fund, string>;
  /** Figures whose article pages do not add up to their own totals (see the cycle notes). */
  noAgencyTable?: Fund[];
  /** Later special sessions whose appropriations the appropriated figures include (lead ruling). */
  specialSessions?: string;
}

const FOLIO_OFFSET = 24;

const SIZEUP_HEADING: Record<Fund, string> = {
  all: "ALL FUNDS",
  gr: "GENERAL REVENUE FUNDS",
  grd: "GENERAL REVENUE–DEDICATED FUNDS",
  federal: "FEDERAL FUNDS",
  other: "OTHER FUNDS",
};

const figures = (first: number, lengths: Record<Fund, number>) => {
  const out = {} as Record<Fund, { figure: string; summary: number; last: number }>;
  let page = first;
  (["all", "gr", "grd", "federal", "other"] as const).forEach((fund, i) => {
    out[fund] = { figure: `B${i + 1}`, summary: page, last: page + lengths[fund] };
    page += lengths[fund] + 1;
  });
  return out;
};

const SIZEUPS = {
  fy2027: {
    id: "fiscal-size-up-2026-27",
    title: "Fiscal Size-up, 2026–27 Biennium",
    url: `${SITE}/Documents/Publications/Fiscal_SizeUp/9046_Fiscal_Size-up_26-27_Biennium.pdf`,
    file: "9046_Fiscal_Size-up_26-27_Biennium.pdf",
    coversYear: 2027,
    figures: figures(579, { all: 11, gr: 11, grd: 11, federal: 11, other: 11 }),
    heading: SIZEUP_HEADING,
  },
  fy2025: {
    id: "fiscal-size-up-2024-25",
    title: "Fiscal Size-up, 2024–25 Biennium",
    url: `${SITE}/Documents/Publications/Fiscal_SizeUp/Fiscal_SizeUp_2024-25.pdf`,
    file: "Fiscal_SizeUp_2024-25.pdf",
    coversYear: 2025,
    figures: figures(591, { all: 11, gr: 11, grd: 11, federal: 11, other: 11 }),
    heading: SIZEUP_HEADING,
    specialSessions: "88th Legislature, Second and Fourth Called Sessions, 2023",
  },
  fy2023: {
    id: "fiscal-size-up-2022-23",
    title: "Fiscal Size-up, 2022–23 Biennium",
    url: `${SITE}/Documents/Publications/Fiscal_SizeUp/Fiscal_SizeUp_2022-23.pdf`,
    file: "Fiscal_SizeUp_2022-23.pdf",
    coversYear: 2023,
    figures: figures(551, { all: 12, gr: 11, grd: 11, federal: 12, other: 11 }),
    heading: SIZEUP_HEADING,
    noAgencyTable: ["gr"],
    specialSessions: "87th Legislature, Second and Third Called Sessions, 2021",
  },
} satisfies Record<string, SizeUp>;

interface Act {
  id: string;
  title: string;
  url: string;
  file: string;
  coversYear: number;
  /** The "RECAPITULATION - ALL ARTICLES (All Funds)" page and its folio. */
  recap: number;
  recapLabel: string;
}

const ACTS = {
  fy2027: {
    id: "gaa-2026-27",
    title: "General Appropriations Act for the 2026-27 Biennium",
    url: `${SITE}/Documents/GAA/General_Appropriations_Act_2026_2027.pdf`,
    file: "General_Appropriations_Act_2026_2027.pdf",
    coversYear: 2027,
    recap: 15,
    recapLabel: "printed page xi",
  },
  fy2025: {
    id: "gaa-2024-25",
    title: "General Appropriations Act for the 2024-25 Biennium",
    url: `${SITE}/Documents/GAA/General_Appropriations_Act_2024_2025.pdf`,
    file: "General_Appropriations_Act_2024_2025.pdf",
    coversYear: 2025,
    recap: 15,
    recapLabel: "printed page xi",
  },
  fy2023: {
    id: "gaa-2022-23",
    title: "General Appropriations Act for the 2022-23 Biennium",
    url: `${SITE}/Documents/GAA/General_Appropriations_Act_2022_2023.pdf`,
    file: "General_Appropriations_Act_2022_2023.pdf",
    coversYear: 2023,
    recap: 17,
    recapLabel: "printed page xii",
  },
} satisfies Record<string, Act>;

// ---- bill histories, for the dates ----

interface History {
  id: string;
  title: string;
  url: string;
  file: string;
  coversYear: number;
}

const history = (session: string, bill: string, label: string, coversYear: number): History => ({
  id: `tlo-${session.toLowerCase()}-${bill.toLowerCase()}`,
  title: `${session} History for ${label}`,
  url: `https://capitol.texas.gov/BillLookup/History.aspx?LegSess=${session}&Bill=${bill}`,
  file: `tlo-${session.toLowerCase()}-${bill.toLowerCase()}-history.html`,
  coversYear,
});

const HISTORIES = {
  sb1_89r: history("89R", "SB1", "SB 1", 2027),
  hb1_88r: history("88R", "HB1", "HB 1", 2025),
  sb1_87r: history("87R", "SB1", "SB 1", 2023),
} satisfies Record<string, History>;

const pdf = (d: { id: string; title: string; url: string; file: string; coversYear: number }) =>
  ({ ...d, publisher: LBB, format: "pdf", terms: TERMS }) as DocumentSpec;

const DOCUMENTS: DocumentSpec[] = [
  ...Object.values(ESTIMATES).map(({ id, title, url, file, coversYear }) =>
    pdf({ id, title, url, file, coversYear }),
  ),
  ...Object.values(SIZEUPS).map(({ id, title, url, file, coversYear }) =>
    pdf({ id, title, url, file, coversYear }),
  ),
  ...Object.values(ACTS).map(({ id, title, url, file, coversYear }) =>
    pdf({ id, title, url, file, coversYear }),
  ),
  ...Object.values(HISTORIES).map((h): DocumentSpec => ({
    ...h,
    publisher: TLO,
    format: "html",
    terms: TERMS,
  })),
];

// ---- snapshots ----

const meta = (
  fields: Pick<TableMeta, "id" | "measure" | "scope" | "dimension" | "basisKey" | "title">,
  at: { doc: string; page: number; pageLabel: string },
  aliases?: Record<string, string>,
): TableMeta => ({ ...fields, precision: 1, ...at, ...(aliases ? { aliases } : {}) });

function proposedSnapshot(
  ctx: PlaceContext,
  lbe: Estimates,
  fiscalYear: number,
  which: 0 | 1,
): BudgetSnapshot {
  const columnLabel = `Recommended ${fiscalYear}`;
  const column = 5 + which;
  const at = (fund: Fund) => ({
    doc: lbe.id,
    page: lbe.pages[fund],
    pageLabel: `printed page ${lbe.pages[fund] - 3}`,
  });
  const byArticle = (fund: Fund, id: string, scope: "all_funds" | "general_fund") =>
    layoutTable(ctx, {
      ...meta(
        {
          id,
          measure: "spending",
          scope,
          dimension: "category",
          basisKey: scope === "all_funds" ? KEY.all : KEY.general,
          title: `SUMMARY - ALL ARTICLES (${lbe.heading[fund]})`,
        },
        at(fund),
        ARTICLE_NAMES,
      ),
      layout: { start: /^\s*(20\d\d\s+){6}20\d\d\s*$/, end: /^GRAND TOTAL, /, columns: 7 },
      column,
      columnLabel,
    });
  const all = byArticle("all", "spending-all-funds-by-article", "all_funds");
  const general = byArticle("gr", "spending-general-revenue-by-article", "general_fund");
  const others = (["grd", "federal", "other"] as const).map((fund) =>
    byArticle(fund, `spending-${fund}-by-article`, "all_funds"),
  );
  const byFund = tableOfFigures(
    {
      id: "spending-all-funds-by-fund",
      measure: "spending",
      scope: "all_funds",
      dimension: "fund",
      basisKey: KEY.all,
      precision: 1,
      title: "SUMMARY - ALL ARTICLES, grand total of each method of finance",
      aliases: FUND_NAMES,
    },
    [general, ...others].map((t, i) => ({
      label: lbe.heading[itemAt(FUNDS, i)],
      value: t.total,
    })),
    all.total,
  );
  const fte = rowFigure(ctx, {
    ...at("all"),
    table: `SUMMARY - ALL ARTICLES (${lbe.heading.all})`,
    row: "Number of Full-Time-Equivalents (FTE) - Appropriated Funds",
    column: columnLabel,
    match: /^\s*Number of Full-Time-Equivalents \(FTE\) - Appropriated Funds\s/,
    columns: 7,
    columnIndex: which + 5,
  });
  return {
    id: `fy${fiscalYear}-proposed`,
    fiscalYear,
    stage: "proposed",
    stageLabel: "Legislative Budget Board recommendations (Legislative Budget Estimates)",
    role: "biennium_year",
    columnLabel,
    totals: [
      totalOf(all, BASIS.all),
      totalOf(general, BASIS.general),
      {
        measure: "positions",
        scope: "all_funds",
        basisKey: KEY.fte,
        basis: BASIS.positions,
        value: fte,
      },
    ],
    tables: [all, general, byFund],
    notes: [
      "The proposal is the Legislative Budget Board staff's recommended budget, which is filed as the General Appropriations Bill. Agencies' requests (the \"Requested\" columns) are not recorded.",
      "Spending by agency is printed for this stage only in the article volumes of the Legislative Budget Estimates; it is not recorded here.",
      "The recommendations show Article IX (General Provisions) amounts as their own line; the Fiscal Size-up's appropriated figures place them in the agencies they fund.",
    ],
  };
}

function adoptedSnapshot(
  ctx: PlaceContext,
  sizeUp: SizeUp,
  act: Act,
  fiscalYear: number,
  which: 0 | 1,
): BudgetSnapshot {
  const columnLabel = `APPROPRIATED ${fiscalYear}`;
  const column = 2 + which;
  const fig = (fund: Fund) => sizeUp.figures[fund];
  const summary = (fund: Fund, id: string, scope: "all_funds" | "general_fund") => {
    const f = fig(fund);
    return summaryTable(ctx, {
      ...meta(
        {
          id,
          measure: "spending",
          scope,
          dimension: "category",
          basisKey: scope === "all_funds" ? KEY.all : KEY.general,
          title: `FIGURE ${f.figure}, ${sizeUp.heading[fund]} – STATEWIDE SUMMARY`,
        },
        {
          doc: sizeUp.id,
          page: f.summary,
          pageLabel: `printed page ${f.summary - FOLIO_OFFSET}`,
        },
      ),
      start: /^\s*FUNCTION\s+(19|20)\d\d\s/,
      end: /^Total, All Functions$/,
      columns: 4,
      skip: /^\s+(Public|Higher) Education\b/,
      column,
      columnLabel,
    });
  };
  const agencies = (fund: Fund, id: string, summaryTable: BudgetTable): BudgetTable | null => {
    if (sizeUp.noAgencyTable?.includes(fund)) return null;
    const f = fig(fund);
    const figure: AppendixFigure = {
      doc: sizeUp.id,
      pages: Array.from({ length: f.last - f.summary }, (_, i) => ({
        page: f.summary + 1 + i,
        pageLabel: `printed page ${f.summary + 1 + i - FOLIO_OFFSET}`,
      })),
      columns: 4,
    };
    return appendixAgencyTable(ctx, {
      id,
      measure: "spending",
      scope: summaryTable.scope,
      dimension: "department",
      basisKey: summaryTable.basisKey,
      precision: 1,
      title: `FIGURE ${f.figure} (CONTINUED), ${sizeUp.heading[fund]}, every article: agencies, employee benefits, debt service and interagency contracts`,
      figure,
      column,
      columnLabel,
      summary: summaryTable,
    });
  };
  const all = summary("all", "spending-all-funds-by-article", "all_funds");
  const general = summary("gr", "spending-general-revenue-by-article", "general_fund");
  const others = (["grd", "federal", "other"] as const).map((fund) =>
    summary(fund, `spending-${fund}-by-article`, "all_funds"),
  );
  const byFund = tableOfFigures(
    {
      id: "spending-all-funds-by-fund",
      measure: "spending",
      scope: "all_funds",
      dimension: "fund",
      basisKey: KEY.all,
      precision: 1,
      title: "Appendix B statewide summaries, total of each method of finance",
      aliases: FUND_NAMES,
    },
    [general, ...others].map((t, i) => ({
      label: sizeUp.heading[itemAt(FUNDS, i)],
      value: t.total,
    })),
    all.total,
  );
  const allByAgency = agencies("all", "spending-all-funds-by-agency", all);
  const generalByAgency = agencies("gr", "spending-general-revenue-by-agency", general);
  const fte = rowFigure(ctx, {
    doc: act.id,
    page: act.recap,
    pageLabel: act.recapLabel,
    table: "RECAPITULATION - ALL ARTICLES (All Funds)",
    row: "Number of Full-Time-Equivalents (FTE) - Appropriated Funds",
    column: `For the Years Ending August 31, ${fiscalYear}`,
    match: /^\s*Appropriated Funds\s+[\d,.]+\s+[\d,.]+\s*$/,
    columns: 2,
    columnIndex: which,
  });
  const notes = [
    ...(sizeUp.specialSessions
      ? [`Includes appropriations made in later special sessions (${sizeUp.specialSessions}).`]
      : []),
    "The Legislative Budget Board's appropriated amounts, as its Fiscal Size-up reports them: the General Appropriations Act after the Governor's line-item vetoes, with Article IX (General Provisions) amounts placed in the agencies they fund and other legislation of the same Legislature that affects appropriations, as the Size-up's notes list it.",
    "Spending by agency lists every line Appendix B prints for each article: the agencies, the employee benefits and debt service paid for them (named with their article, since every article prints them), and each article's interagency contracts as a negative line, as the article totals subtract them.",
    "FTE positions are the caps of the General Appropriations Act as the Legislative Budget Board publishes it (its recapitulation of all articles).",
  ];
  if (sizeUp.noAgencyTable?.includes("gr"))
    notes.push(
      "General Revenue by agency is not recorded for this biennium: in the Size-up's Article III General Revenue pages (Figure B2), the agency lines do not add up to the article total that the page and the statewide summary print.",
    );
  return {
    id: `fy${fiscalYear}-adopted`,
    fiscalYear,
    stage: "adopted",
    stageLabel: "General Appropriations Act (as reported in the LBB Fiscal Size-up)",
    role: "biennium_year",
    columnLabel,
    totals: [
      totalOf(all, BASIS.all),
      totalOf(general, BASIS.general),
      {
        measure: "positions",
        scope: "all_funds",
        basisKey: KEY.fte,
        basis: BASIS.positions,
        value: fte,
      },
    ],
    tables: [
      all,
      general,
      byFund,
      ...(allByAgency ? [allByAgency] : []),
      ...(generalByAgency ? [generalByAgency] : []),
    ],
    notes,
  };
}

// ---- cycles ----

const lbeCover = (lbe: Estimates) => ({
  doc: lbe.id,
  page: 1,
  pageLabel: "cover",
  table: "Cover",
  row: null,
  column: null,
  quote: lbe.submitted,
});

const billAction = (h: History, quote: string) => ({
  doc: h.id,
  page: null,
  pageLabel: "bill history page",
  table: "Actions",
  row: null,
  column: null,
  quote,
});

interface CycleSpec {
  first: number;
  lbe: Estimates;
  sizeUp: SizeUp;
  act: Act;
  events: (ctx: PlaceContext) => BudgetEvent[];
  notes: string[];
}

function cycle(ctx: PlaceContext, c: CycleSpec): CycleDraft {
  const second = c.first + 1;
  const years = [
    [c.first, 0],
    [second, 1],
  ] as const;
  return {
    cycle: `fy${c.first}-${second}`,
    cycleLabel: `Biennium FY ${c.first}-${String(second).slice(2)} (September 1, ${c.first - 1} to August 31, ${second})`,
    cadence: "biennial",
    events: c.events(ctx),
    snapshots: [
      ...years.map(([fy, which]) => proposedSnapshot(ctx, c.lbe, fy, which)),
      ...years.map(([fy, which]) => adoptedSnapshot(ctx, c.sizeUp, c.act, fy, which)),
    ],
    notes: c.notes,
  };
}

interface BillDates {
  h: History;
  lbe: Estimates;
  chamber: "Senate" | "House";
  bill: string;
  released: string;
  filed: string;
  hearings: { date: string; quote: string; label: string }[];
  final: { date: string; quote: string; label: string };
  signed: string;
  effective: string;
  start: string;
}

const tloDate = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}`;

function billEvents(ctx: PlaceContext, d: BillDates): BudgetEvent[] {
  const ev = (e: Omit<BudgetEvent, "receipt"> & { receipt: BudgetEvent["receipt"] }) =>
    quotedEvent(ctx, e);
  const prefix = d.chamber === "Senate" ? "S" : "H";
  return [
    ev({
      kind: "proposed_released",
      date: d.released,
      label: `Legislative Budget Board staff submit the recommended budget (Legislative Budget Estimates, ${d.chamber} version)`,
      status: "held",
      receipt: lbeCover(d.lbe),
    }),
    ev({
      kind: "proposed_filed",
      date: d.filed,
      label: `${d.bill}, the General Appropriations Bill, filed in the ${d.chamber}`,
      status: "held",
      receipt: billAction(d.h, `${prefix} Filed ${tloDate(d.filed)}`),
    }),
    ...d.hearings.map((h) =>
      ev({
        kind: "hearing",
        date: h.date,
        label: h.label,
        status: "held",
        receipt: billAction(d.h, h.quote),
      }),
    ),
    ev({
      kind: "adopted",
      date: d.final.date,
      label: d.final.label,
      status: "held",
      receipt: billAction(d.h, d.final.quote),
    }),
    ev({
      kind: "adopted",
      date: d.signed,
      label: "Governor signs the General Appropriations Act, with line-item vetoes",
      status: "held",
      receipt: billAction(d.h, `E Signed by the Governor/line item veto ${tloDate(d.signed)}`),
    }),
    ev({
      kind: "fiscal_year_start",
      date: d.start,
      label: "The biennium begins (the act takes effect)",
      status: "held",
      receipt: billAction(d.h, d.effective),
    }),
  ];
}

const CYCLES: CycleSpec[] = [
  {
    first: 2026,
    lbe: ESTIMATES.s89,
    sizeUp: SIZEUPS.fy2027,
    act: ACTS.fy2027,
    events: (ctx) =>
      billEvents(ctx, {
        h: HISTORIES.sb1_89r,
        lbe: ESTIMATES.s89,
        chamber: "Senate",
        bill: "SB 1 (89th Legislature)",
        released: "2025-01",
        filed: "2025-01-22",
        hearings: [
          {
            date: "2025-01-27",
            quote: "S Considered in public hearing 01/27/2025",
            label: "Senate Finance Committee's first public hearing on SB 1",
          },
          {
            date: "2025-03-31",
            quote: "H Considered in public hearing 03/31/2025",
            label: "House Appropriations Committee's public hearing on SB 1",
          },
        ],
        final: {
          date: "2025-05-31",
          quote: "H House adopts conference committee report 05/31/2025",
          label: "Senate and House adopt the conference committee report on SB 1",
        },
        signed: "2025-06-22",
        effective: "E Effective on 9/1/25",
        start: "2025-09-01",
      }),
    notes: [
      "The 89th Legislature's Second Called Session (2025) appropriated more in Senate Bill 5 ($280.6 million for 2026 and $2.5 million for 2027, as the General Appropriations Act's recapitulation prints them). Those supplemental amounts are not in the adopted figures; the Fiscal Size-up's totals equal the act's Senate Bill 1 totals.",
      "The Legislative Budget Board publishes a House and a Senate version of its recommendations; Senate Bill 1 became the act, so the Senate version is the proposal recorded.",
    ],
  },
  {
    first: 2024,
    lbe: ESTIMATES.h88,
    sizeUp: SIZEUPS.fy2025,
    act: ACTS.fy2025,
    events: (ctx) =>
      billEvents(ctx, {
        h: HISTORIES.hb1_88r,
        lbe: ESTIMATES.h88,
        chamber: "House",
        bill: "HB 1 (88th Legislature)",
        released: "2023-01",
        filed: "2023-01-18",
        hearings: [
          {
            date: "2023-03-23",
            quote: "H Considered in public hearing 03/23/2023",
            label: "House Appropriations Committee's public hearing on HB 1",
          },
          {
            date: "2023-04-12",
            quote: "S Considered in public hearing 04/12/2023",
            label: "Senate Finance Committee's public hearing on HB 1",
          },
        ],
        final: {
          date: "2023-05-27",
          quote: "H House adopts conference committee report 05/27/2023",
          label: "Senate (May 26) and House (May 27) adopt the conference committee report on HB 1",
        },
        signed: "2023-06-18",
        effective: "E Effective on 9/1/23",
        start: "2023-09-01",
      }),
    notes: [
      "The Fiscal Size-up (July 2024) reports appropriations including those of the 88th Legislature's Second and Fourth Called Sessions (2023), as its notes to Appendix B say; the General Appropriations Act as the Legislative Budget Board published it (December 2023) prints the same totals. The adopted figures therefore include those later appropriations for the biennium: the Legislative Budget Board's per-year statements of the act include them.",
      "The Legislative Budget Board publishes a House and a Senate version of its recommendations; House Bill 1 became the act, so the House version is the proposal recorded.",
    ],
  },
  {
    first: 2022,
    lbe: ESTIMATES.s87,
    sizeUp: SIZEUPS.fy2023,
    act: ACTS.fy2023,
    events: (ctx) =>
      billEvents(ctx, {
        h: HISTORIES.sb1_87r,
        lbe: ESTIMATES.s87,
        chamber: "Senate",
        bill: "SB 1 (87th Legislature)",
        released: "2021-01",
        filed: "2021-01-21",
        hearings: [
          {
            date: "2021-02-08",
            quote: "S Considered in public hearing 02/08/2021",
            label: "Senate Finance Committee's first public hearing on SB 1",
          },
          {
            date: "2021-04-12",
            quote: "H Considered in public hearing 04/12/2021",
            label: "House Appropriations Committee's public hearing on SB 1",
          },
        ],
        final: {
          date: "2021-05-27",
          quote: "H House adopts conference committee report 05/27/2021",
          label: "Senate (May 26) and House (May 27) adopt the conference committee report on SB 1",
        },
        signed: "2021-06-18",
        effective: "E Effective on 9/1/21",
        start: "2021-09-01",
      }),
    notes: [
      "The Fiscal Size-up (March 2022) reports appropriations including those of the 87th Legislature's Second and Third Called Sessions (2021), as its notes to Appendix B say. Fiscal 2022 includes Article XII, $13.3 billion of federal American Rescue Plan Act funds appropriated by Senate Bill 8 of the Third Called Session, printed as its own article.",
      "The Legislative Budget Board publishes a House and a Senate version of its recommendations; Senate Bill 1 became the act, so the Senate version is the proposal recorded.",
    ],
  },
];

export const TEXAS: PlaceBudgetSpec = {
  placeId: "48",
  placeName: "Texas",
  fiscalYearStartMonth: 9,
  documents: DOCUMENTS,
  cycles: (ctx) => CYCLES.map((c) => cycle(ctx, c)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024-2025",
        snapshot: "fy2024-adopted",
        differences: [
          "Plan versus spending: the appropriations were set in 2023; Census counts what was spent in fiscal 2024.",
          "The General Appropriations Act appropriates only part of what the State spends: funds held outside the State Treasury and not appropriated, such as much of the public universities' own income, are outside it, while Census counts the spending of every state agency and institution.",
          "Federal Funds are appropriated as estimates; Census counts the federal money actually spent.",
          "The adopted figures include appropriations of the 2023 called sessions, and appropriations that move money into state funds count when appropriated, while Census counts the spending from those funds when it happens.",
          "Interagency contracts are excluded from the appropriated totals, as transfers between a government's own funds are from Census general expenditure.",
        ],
      },
    ],
    unavailable: null,
  },
};
