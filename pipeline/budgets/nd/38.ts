// North Dakota (state government). Fiscal year July 1 to June 30, named for the year it ends. The
// budget is biennial and appropriated for the biennium as a whole: the Legislative Assembly meets
// in January of each odd-numbered year and passes some forty appropriation acts, each appropriating
// an agency's (or a group of agencies') budget "for the biennium beginning July 1"; there is no
// single budget act. The Governor's executive budget recommendation is presented to the Assembly
// in December before the session (the budget address). The Governor may veto items of an
// appropriation act, and the Assembly may override.
//
// Every figure is a two-year figure: the acts, the Governor's recommendation and the Legislative
// Council's reports all state appropriations and revenue for the biennium, never by fiscal year,
// so each cycle's figures go in its `biennium` table (label "2025-27" for fiscal 2026-2027) and
// none is split, halved or assigned to a fiscal year (see "Biennium-only cycles" in
// docs/budgets-method.md; Wyoming, pipeline/budgets/wy/, is the model).
//
// Proposed: the Office of Management and Budget's executive budget book for the biennium. Its
// "Comparison of ... Legislative Base and ... Executive Recommendation" prints, by agency, the
// general fund and total funds the Governor recommends ("<biennium> Executive Recommendation") with
// the grand total; its "Comparison of General Fund Revenue by Major Source" prints the executive
// revenue forecast the recommendation rests on (column "Executive Forecast <biennium>"), recorded as
// "Budgeted revenue estimate (...)" under the lead's revenue ruling through the alias in
// nd/aliases.ts. For 2025-27 the recommendation is Governor Armstrong's (January 2025), which
// replaced former Governor Burgum's of December 4, 2024; the Legislative Council compares the
// enacted budget with Armstrong's.
//
// Adopted: the Legislative Council's report "State Budget Actions for the <biennium> Biennium"
// (published after the session): the Total Appropriations Summary (general fund, estimated income
// and all funds, "<biennium> Legislative Appropriations") and "Comparison of <previous> and
// <biennium> Legislative Appropriations" (general fund and total funds by budget). Its revenue is
// the Legislative Council's Final Budget Status Report: "General Fund Revenues" by source, column
// "<year> Current Budget Status", and the Budget Status Summary's "Add estimated revenue" (the
// same report series and date), recorded as "Budgeted revenue estimate (...)"; the beginning
// balance, a balance carried in, is not revenue and is left out of the table and noted.
//
// Vetoes (the lead's clarification): the Legislative Council's figures are the appropriations as
// they stand after the Governor's vetoes (the reports describe each veto, and an item vetoed is
// out of the agency's figure: for 2025-27 the Housing Finance Agency's general fund is $9,850,000,
// "from $10 million to $9.85 million" after the veto of a $150,000 grant), so sustained vetoes are
// already out and nothing is subtracted again. Each adopted snapshot says so.
//
// Not recorded, and why:
// - Fiscal-year snapshots: no source prints a fiscal-year appropriation or revenue figure (the
//   only fiscal-year figures are forecast assumptions such as oil prices); each cycle is
//   biennium-only and the Census cross-check is unavailable.
// - FTE: the books print authorized FTE by biennium, but a two-year table records money only.
// - Dates of passage and signature: the budget is some forty acts passed and signed on different
//   days (the Legislative Council's Final Bill Status Report lists each), so no single adoption
//   date is recorded. The proposal's date is the budget address printed in the executive book.
// - Supplemental and deficiency appropriations of the next session, and the October 2023 special
//   session's changes, amend the adopted budget and are not in the adopted figures (each cycle's
//   notes say so).
import type {
  BudgetBienniumSnapshot,
  BudgetCite,
  BudgetEvent,
  BudgetTable,
} from "../../../schema/budgets.ts";
import { lineOf, quotedEvent, type TableMeta } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  printedFolio,
  readAppropriationsSummary,
  readExecutiveRecommendation,
  readLegislativeAppropriations,
  readRevenueByMajorSource,
  readStatusEstimatedRevenue,
  readStatusRevenues,
  type AgencyTable,
} from "./readers.ts";

const OMB = "North Dakota Office of Management and Budget";
const LC = "North Dakota Legislative Council";
const OMB_TERMS =
  "Public record of the State of North Dakota (Office of Management and Budget); no license stated, reused as a public record with attribution";
const LC_TERMS =
  "Public record of the State of North Dakota (Legislative Council); no license stated, reused as a public record with attribution";
const OMB_FILES = "https://www.omb.nd.gov/sites";
const LC_FILES = "https://ndlegis.gov/sites/default/files/fiscal";

const TWO_YEAR_NOTE =
  "A two-year figure: North Dakota appropriates for the biennium as a whole. It is not a fiscal-year figure and is never split between the two years.";

interface Executive {
  url: string;
  file: string;
  title: string;
  /** PDF pages of the comparison by agency. */
  tablePages: number[];
  tableTitle: string;
  /** The recommendation's column heading, its lines joined. */
  column: string;
  totalRow: RegExp;
  revenuePage: number;
  revenueTitle: string;
  /** The budget address: the page and a quote holding its date. */
  address: { page: number; quote: string; date: string } | null;
  governor: string;
}

interface Legislative {
  sbaUrl: string;
  /** The Executive Summary page with the Total Appropriations Summary (A-1). */
  summaryPage: number;
  comparisonPages: number[];
  /** "As of" date of the Final Budget Status Report. */
  asOf: string;
  assembly: string;
}

interface Session {
  /** The biennium as the state names it: "2025-27". */
  biennium: string;
  /** The year the biennium begins (July 1). */
  start: number;
  executive: Executive;
  legislative: Legislative | null;
  notes: string[];
  /** A scheduled start of the biennium, quoted from the executive book, for a cycle not yet enacted. */
  scheduledStart?: { page: number; quote: string };
  /** A short note for the proposed snapshot. */
  proposedNotes?: string[];
  adoptedNotes?: string[];
}

const SESSIONS: Session[] = [
  {
    biennium: "2027-29",
    start: 2027,
    executive: {
      url: `${OMB_FILES}/default/files/documents/financial-transparency/state-budgets/2027-29-executive-budget-summary.pdf`,
      file: "2027-29-executive-budget-summary.pdf",
      title: "2027-29 Biennium Executive Budget Summary (Governor Kelly Armstrong)",
      tablePages: [38, 39, 40],
      tableTitle:
        "Comparison of 2025-27 Legislative Base and 2027-29 Base Budget Request and Executive Recommendation",
      column: "2027-29 Executive Recommendation",
      totalRow: /^\s*Total All Categories/,
      revenuePage: 72,
      revenueTitle: "Comparison of General Fund Revenue by Major Source",
      address: { page: 9, quote: "December 3, 2026", date: "2026-12-03" },
      governor: "Governor Kelly Armstrong",
    },
    legislative: null,
    scheduledStart: { page: 398, quote: "the 2027-29 budget covers the period July 1, 2027," },
    notes: [
      "The 70th Legislative Assembly meets from January 2027 and will act on this recommendation; the enacted budget will be added when the Legislative Council reports it.",
    ],
  },
  {
    biennium: "2025-27",
    start: 2025,
    executive: {
      url: `${OMB_FILES}/www/files/documents/financial-transparency/state-budgets/2025-27-armstrong-executive-state-budget.pdf`,
      file: "2025-27-armstrong-executive-state-budget.pdf",
      title: "Executive Budget, 2025-2027 Biennium (Governor Kelly Armstrong)",
      tablePages: [11, 12, 13],
      tableTitle: "Comparison of 2023-25 Legislative Base and 2025-27 Executive Recommendation",
      column: "2025-27 Executive Recommendation",
      totalRow: /^\s*TOTAL ALL BUDGETS/,
      revenuePage: 19,
      revenueTitle: "Comparison of General Fund Revenues by Major Source",
      address: null,
      governor: "Governor Kelly Armstrong",
    },
    legislative: {
      sbaUrl: `${LC_FILES}/2025-27/docs/2025-27-state-budget-actions.pdf`,
      summaryPage: 9,
      comparisonPages: [43, 44, 45],
      asOf: "July 15, 2025",
      assembly: "69th",
    },
    proposedNotes: [
      "Governor Armstrong's recommendation (January 2025), which the book calls \"a new budget recommendation with significant changes from the Burgum budget recommendation that was presented to the North Dakota Legislative Assembly on December 4, 2024\". The Legislative Council compares the enacted general fund with this recommendation. Former Governor Burgum's recommendation is not recorded, and the date of Governor Armstrong's is not printed in his book, so the cycle has no proposal date.",
    ],
    adoptedNotes: [
      'Vetoes: the Governor vetoed $150,000 designated for a Native American homelessness liaison grant in Senate Bill No. 2014, "decreasing the amount appropriated and transferred from the general fund by $150,000, from $10 million to $9.85 million" (State Budget Actions); the Housing Finance Agency\'s general fund is printed at $9,850,000, so the veto is already out of these figures. Other vetoed sections and bills described in the report (for example Senate Bill No. 2160) changed no appropriation amount in these tables.',
    ],
    notes: [
      "Supplemental appropriations: any made for 2025-27 by the 2027 Legislative Assembly will amend these appropriations and are not part of the adopted figures here.",
    ],
  },
  {
    biennium: "2023-25",
    start: 2023,
    executive: {
      url: `${OMB_FILES}/www/files/documents/financial-transparency/state-budgets/2023-25-executive-budget-summary-for-web.pdf`,
      file: "2023-25-executive-budget-summary-for-web.pdf",
      title: "2023-25 Biennium Executive Budget Summary (Governor Doug Burgum)",
      tablePages: [23, 24, 25],
      tableTitle:
        "Comparison of 2021-23 Legislative Base and 2023-25 Base Budget Request and Executive Recommendation",
      column: "2023-25 Executive Recommendation",
      totalRow: /^\s*Total All Categories/,
      revenuePage: 54,
      revenueTitle: "Comparison of General Fund Revenue by Major Source",
      address: { page: 9, quote: "December 7, 2022", date: "2022-12-07" },
      governor: "Governor Doug Burgum",
    },
    legislative: {
      sbaUrl: `${LC_FILES}/2023-25/docs/2023-25-state-budget-actions.pdf`,
      summaryPage: 8,
      comparisonPages: [44, 45, 46],
      asOf: "June 06, 2023",
      assembly: "68th",
    },
    adoptedNotes: [
      "Vetoes: the State Budget Actions report describes the Governor's vetoes of sections of Senate Bill No. 2015 (among them the change in the legacy fund earnings definition from 7 to 8 percent and a limit on the Capitol building fund's continuing appropriation); none is an appropriation amount in these tables, and the report's figures are the appropriations as they stand.",
    ],
    notes: [
      'Later changes: the October 2023 special session changed 2023-25 appropriations (the 2025-27 executive budget adjusts them "to reflect the changes passed during the October 2023 special session"), and the 2025 Legislative Assembly made supplemental and deficiency appropriations for 2023-25. The Legislative Council restates 2023-25 appropriations made by the 68th Legislative Assembly as $6,097,329,537 general fund and $19,592,087,647 total funds, and $6,121,680,403 and $19,656,833,513 with the 2025 supplemental and deficiency appropriations (State Budget Actions for 2025-27). They are not part of the adopted figures here, which are the regular session\'s.',
    ],
  },
  {
    biennium: "2021-23",
    start: 2021,
    executive: {
      url: `${OMB_FILES}/www/files/documents/financial-transparency/state-budgets/executivebudgetsummary2021-23.pdf`,
      file: "executivebudgetsummary2021-23.pdf",
      title: "Executive Budget, 2021-2023 Biennium (Governor Doug Burgum)",
      tablePages: [60, 61, 62],
      tableTitle:
        "Comparison of 2019-2021 Legislative Base and 2021-2023 Base Budget Request and Executive Recommendation",
      column: "2021-2023 Executive Recommendation",
      totalRow: /^\s*Total All Categories/,
      revenuePage: 84,
      revenueTitle: "Comparison of General Fund Revenue by Major Source",
      address: { page: 6, quote: "Gov. Doug Burgum December 3, 2020", date: "2020-12-03" },
      governor: "Governor Doug Burgum",
    },
    legislative: {
      sbaUrl: `${LC_FILES}/2021-23/docs/StateBudgetActions2021.pdf`,
      summaryPage: 8,
      comparisonPages: [40, 41, 42],
      asOf: "May 21, 2021",
      assembly: "67th",
    },
    adoptedNotes: [
      "Vetoes: the State Budget Actions report describes the Governor's veto of a section of Senate Bill No. 2030 (higher education challenge grants) providing a penalty for supporting abortion; it is not an appropriation amount, and the report's figures are the appropriations as they stand.",
    ],
    notes: [
      "Supplemental appropriations: the November 2021 special legislative session and the 2023 Legislative Assembly changed 2021-23 appropriations (the Legislative Council later restates them as $5,058,789,985 general fund and $18,185,761,875 total). They are not part of the adopted figures here, which are the 2021 regular session's.",
    ],
  },
  {
    biennium: "2019-21",
    start: 2019,
    executive: {
      url: `${OMB_FILES}/www/files/documents/financial-transparency/state-budgets/executivebudgetsummary2019-21.pdf`,
      file: "executivebudgetsummary2019-21.pdf",
      title: "State of North Dakota Executive Budget, 2019-2021 Biennium (Governor Doug Burgum)",
      tablePages: [33, 34, 35],
      tableTitle:
        "Comparison of 2017-2019 Legislative Appropriation and 2019-2021 Agency Budget Request and Executive Recommendation",
      column: "2019-2021 Executive Recommendation",
      totalRow: /^\s*Total All Categories/,
      revenuePage: 56,
      revenueTitle: "Comparison of General Fund Revenue by Major Source",
      address: { page: 6, quote: "December 5, 2018", date: "2018-12-05" },
      governor: "Governor Doug Burgum",
    },
    legislative: {
      sbaUrl: `${LC_FILES}/2019-21/docs/2019-21_state_budget_actions.pdf`,
      summaryPage: 9,
      comparisonPages: [41, 42, 43],
      asOf: "May 21, 2019",
      assembly: "66th",
    },
    adoptedNotes: [
      "Vetoes: the State Budget Actions report describes the Governor's vetoes of a section on the timing of a transfer and of Senate Bill No. 2244 (driver's license fees for the state highway fund) and a $300,000 veto of 2017-19 Research North Dakota funds; none is a 2019-21 appropriation amount in these tables, and the report's figures are the appropriations as they stand.",
    ],
    notes: [
      "Supplemental appropriations: the 2021 Legislative Assembly appropriated $2.1 billion of federal COVID-19 funds and other deficiency appropriations for 2019-21 (the Legislative Council later restates 2019-21 as $4,965,103,166 general fund and $16,895,317,776 total). They are not part of the adopted figures here, which are the 2019 regular session's.",
    ],
  },
];

/**
 * One agency printed several ways (OMB's books abbreviate; the Legislative Council spells names
 * out), keyed by the tidied printed name, so an agency's lines line up across tables and
 * bienniums. Only spellings of the same budget (by budget number) are joined; agencies renamed or
 * merged (Human Services and Health into Health and Human Services, Job Service into Workforce
 * Development, Insurance and Securities, Water Resources) keep their own names.
 */
const AGENCY_ALIASES: Readonly<Record<string, string>> = {
  "Governor's office": "Governor's Office",
  "Office of the Governor": "Governor's Office",
  "Office of the Secretary of State": "Secretary of State",
  "Management and Budget": "Office of Management and Budget",
  "Information Technology": "Information Technology Department",
  Auditor: "State Auditor",
  "Office of the State Auditor": "State Auditor",
  Treasurer: "State Treasurer",
  "Office of the State Treasurer": "State Treasurer",
  "Office of the Attorney General": "Attorney General",
  "Office of State Tax Commissioner": "Tax Commissioner",
  "Office of the State Tax Commissioner": "Tax Commissioner",
  "Administrative Hearings": "Office of Administrative Hearings",
  "Judicial branch": "Judicial Branch",
  "Comm on Legal Counsel for Indigents": "Commission on Legal Counsel for Indigents",
  "Legal Counsel for Indigents": "Commission on Legal Counsel for Indigents",
  "Retirement and Investment": "Retirement and Investment Office",
  "Public Instruction": "Department of Public Instruction",
  "ND University System": "North Dakota University System Office",
  "North Dakota University System office": "North Dakota University System Office",
  "University System": "North Dakota University System Office",
  "Land Department": "Department of Trust Lands",
  "Trust Lands": "Department of Trust Lands",
  "University of North Dakota (UND)": "University of North Dakota",
  "UND Medical Center": "UND School of Medicine and Health Sciences",
  "UND School of Medicine": "UND School of Medicine and Health Sciences",
  "North Dakota State University (NDSU)": "North Dakota State University",
  "ND State College of Science": "North Dakota State College of Science",
  "North Dakota State School of Science": "North Dakota State College of Science",
  "ND Forest Service": "Forest Service",
  "North Dakota Forest Service": "Forest Service",
  "School for Deaf/Res Ctr for Deaf and HoH": "School for the Deaf",
  "ND Vision Services/School for the Blind": "North Dakota Vision Services - School for the Blind",
  "School for the Blind": "North Dakota Vision Services - School for the Blind",
  "Career and Technical Education": "Department of Career and Technical Education",
  "Dept. of Career and Technical Education": "Department of Career and Technical Education",
  "ND Department of Health": "State Department of Health",
  "Environmental Quality": "Department of Environmental Quality",
  "Veterans' Home": "Veterans Home",
  "Guardianship and Conservatorship": "Office of Guardianship and Conservatorship",
  "Indian Affairs": "Indian Affairs Commission",
  "Department of Veterans' Affairs": "Department of Veterans Affairs",
  "Veterans Affairs": "Department of Veterans Affairs",
  "Health and Human Services": "Department of Health and Human Services",
  "Protection and Advocacy": "Protection and Advocacy Project",
  "Job Service": "Job Service North Dakota",
  Insurance: "Insurance Commissioner",
  "Office of the Insurance Commissioner": "Insurance Commissioner",
  "Labor and Human Rights": "Department of Labor and Human Rights",
  "Office of the Labor Commissioner": "Department of Labor and Human Rights",
  "Dept. of Financial Institutions": "Department of Financial Institutions",
  "Financial Institutions": "Department of Financial Institutions",
  Securities: "Securities Department",
  "ND Housing Finance Agency": "Housing Finance Agency",
  "North Dakota Housing Finance Agency": "Housing Finance Agency",
  "Dept. of Mineral Resources": "Department of Mineral Resources",
  "Mineral Resources": "Department of Mineral Resources",
  "ND Mill and Elevator Association": "Mill and Elevator Association",
  "North Dakota Mill and Elevator": "Mill and Elevator Association",
  "State Mill and Elevator": "Mill and Elevator Association",
  "Corrections and Rehabilitation": "Department of Corrections and Rehabilitation",
  "Department of Corrections and Rehab": "Department of Corrections and Rehabilitation",
  "Office of the Adjutant General": "Adjutant General",
  Commerce: "Department of Commerce",
  "Dept of Commerce": "Department of Commerce",
  Agriculture: "Agriculture Commissioner",
  "Department of Agriculture": "Agriculture Commissioner",
  "North Dakota Department of Agriculture": "Agriculture Commissioner",
  "Branch research centers": "Branch Research Centers",
  "ND State Fair": "State Fair Association",
  "North Dakota State Fair": "State Fair Association",
  "State Fair": "State Fair Association",
  "ND Horse Racing Commission": "Racing Commission",
  "Historical Society": "State Historical Society",
  "Game and Fish": "Game and Fish Department",
  "Department of Parks and Recreation": "Parks and Recreation Department",
  "Parks and Recreation": "Parks and Recreation Department",
  "Water Commission": "State Water Commission",
  Transportation: "Department of Transportation",
};

const docId = (kind: string, s: Session) => `${kind}-${s.start}`;
const end = (s: Session) => s.start + 2;
const fy = (s: Session) => `${s.start + 1}-${end(s)}`;

function documents(s: Session): DocumentSpec[] {
  const coversYear = s.start + 1;
  const out: DocumentSpec[] = [
    {
      id: docId("executive", s),
      title: s.executive.title,
      publisher: OMB,
      url: s.executive.url,
      format: "pdf",
      file: s.executive.file,
      coversYear,
      terms: OMB_TERMS,
    },
  ];
  const l = s.legislative;
  if (l)
    out.push(
      {
        id: docId("budget-actions", s),
        title: `State Budget Actions for the ${s.biennium} Biennium (${l.assembly} Legislative Assembly)`,
        publisher: LC,
        url: l.sbaUrl,
        format: "pdf",
        file: `${s.biennium}-state-budget-actions.pdf`,
        coversYear,
        terms: LC_TERMS,
      },
      {
        id: docId("status-summary", s),
        title: `${s.biennium} Biennium Final Budget Status Report: Budget Status Summary, as of ${l.asOf}`,
        publisher: LC,
        url: `${LC_FILES}/${s.biennium}/docs/sum.pdf`,
        format: "pdf",
        file: `${s.biennium}-final-budget-status-summary.pdf`,
        coversYear,
        terms: LC_TERMS,
      },
      {
        id: docId("status-revenues", s),
        title: `${s.biennium} Biennium Final Budget Status Report: General Fund Revenues, as of ${l.asOf}`,
        publisher: LC,
        url: `${LC_FILES}/${s.biennium}/docs/rev.pdf`,
        format: "pdf",
        file: `${s.biennium}-final-budget-status-revenues.pdf`,
        coversYear,
        terms: LC_TERMS,
      },
    );
  return out;
}

/** How a reader finds a page: its printed folio where it prints one. */
function pageLabel(ctx: PlaceContext, doc: string, page: number): string {
  const folio = printedFolio(ctx.pageText(doc, page));
  return folio ? `PDF page ${page} (printed page ${folio})` : `PDF page ${page}`;
}

/** Two tables by agency (general fund, total funds) from an agency table read off `pages`. */
function agencyTables(
  ctx: PlaceContext,
  doc: string,
  pages: number[],
  read: AgencyTable,
  meta: { title: string; column: string; basisKey: string; idPrefix: string },
): { all: BudgetTable; general: BudgetTable } {
  const labels = pages.map((p) => pageLabel(ctx, doc, p));
  const make = (scope: "all_funds" | "general_fund"): BudgetTable => {
    const pick = (r: { general: number; total: number }) =>
      scope === "all_funds" ? r.total : r.general;
    const column = `${meta.column} ${scope === "all_funds" ? "Total Funds" : "General Fund"}`;
    const metaFor = (pageIndex: number): TableMeta => ({
      id: `${meta.idPrefix}-${scope === "all_funds" ? "all-funds" : "general-fund"}`,
      measure: "spending",
      scope,
      dimension: "department",
      basisKey: meta.basisKey,
      precision: 1,
      doc,
      page: pages[pageIndex - 1] ?? null,
      pageLabel: labels[pageIndex - 1] ?? "",
      title: meta.title,
      aliases: AGENCY_ALIASES,
    });
    const lines = read.rows
      .filter((r) => pick(r) !== 0)
      .map((r) => lineOf(metaFor(r.pageIndex), r.label, pick(r), column));
    const totalMeta = metaFor(read.total.pageIndex);
    const receipt: BudgetCite = {
      doc,
      page: totalMeta.page,
      pageLabel: totalMeta.pageLabel,
      table: meta.title,
      row: read.total.label,
      column,
    };
    return {
      id: totalMeta.id,
      measure: "spending",
      scope,
      dimension: "department",
      basisKey: meta.basisKey,
      precision: 1,
      title: meta.title,
      total: { amount: pick(read.total), receipt },
      lines,
    };
  };
  return { all: make("all_funds"), general: make("general_fund") };
}

function proposed(ctx: PlaceContext, s: Session): BudgetBienniumSnapshot {
  const e = s.executive;
  const doc = docId("executive", s);
  const read = readExecutiveRecommendation(
    e.tablePages.map((p) => ctx.pageText(doc, p)),
    e.totalRow,
  );
  const basisKey = "nd-executive-recommendation";
  const { all, general } = agencyTables(ctx, doc, e.tablePages, read, {
    title: e.tableTitle,
    column: e.column,
    basisKey,
    idPrefix: "by-agency",
  });
  const revenue = readRevenueByMajorSource(ctx.pageText(doc, e.revenuePage), s.biennium);
  const revenueColumn = `${e.revenueTitle}: Executive Forecast ${s.biennium}`;
  const revenueMeta: TableMeta = {
    id: "revenue-by-source",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: "nd-executive-revenue-forecast",
    precision: 1,
    doc,
    page: e.revenuePage,
    pageLabel: pageLabel(ctx, doc, e.revenuePage),
    title: e.revenueTitle,
  };
  const revenueTotal = {
    amount: revenue.total.amount,
    receipt: {
      doc,
      page: e.revenuePage,
      pageLabel: revenueMeta.pageLabel,
      table: e.revenueTitle,
      row: revenue.total.label,
      column: revenueColumn,
    },
  };
  const revenueLabel = `Budgeted revenue estimate (${e.revenueTitle})`;
  return {
    id: `biennium-${s.biennium}-proposed`,
    stage: "proposed",
    stageLabel: `Executive budget recommendation (${e.governor}), Office of Management and Budget`,
    columnLabel: e.column,
    totals: [
      {
        measure: "spending",
        scope: "all_funds",
        basisKey,
        basis:
          "Total funds (general fund, federal funds and special funds) the Governor recommends appropriating to every agency for the biennium, as the executive budget's comparison by agency totals them; continuing appropriations outside the appropriation acts are not included",
        value: all.total,
      },
      {
        measure: "spending",
        scope: "general_fund",
        basisKey,
        basis:
          "General fund the Governor recommends appropriating to every agency for the biennium, ongoing and one-time, as the executive budget's comparison by agency totals it",
        value: general.total,
      },
      {
        measure: "revenue",
        scope: "general_fund",
        basisKey: revenueMeta.basisKey,
        basis: `${revenueLabel}: general fund tax revenue and transfers in for the biennium in the executive revenue forecast on which the recommendation rests; the beginning balance is not included. An estimate, not actual collections.`,
        value: revenueTotal,
      },
    ],
    tables: [
      all,
      general,
      {
        id: revenueMeta.id,
        measure: "revenue",
        scope: "general_fund",
        dimension: "source",
        basisKey: revenueMeta.basisKey,
        precision: 1,
        title: revenueLabel,
        total: revenueTotal,
        lines: revenue.rows.map((r) => lineOf(revenueMeta, r.label, r.amount, revenueColumn)),
      },
    ],
    notes: [TWO_YEAR_NOTE, ...(s.proposedNotes ?? [])],
  };
}

function adopted(ctx: PlaceContext, s: Session, l: Legislative): BudgetBienniumSnapshot {
  const sba = docId("budget-actions", s);
  const comparison = readLegislativeAppropriations(
    l.comparisonPages.map((p) => ctx.pageText(sba, p)),
  );
  const title = `Comparison of ${previous(s)} and ${s.biennium} Legislative Appropriations`;
  const column = `Legislative Appropriation ${s.biennium}`;
  const basisKey = "nd-legislative-appropriations";
  const { all, general } = agencyTables(ctx, sba, l.comparisonPages, comparison, {
    title,
    column,
    basisKey,
    idPrefix: "by-budget",
  });

  const split = readAppropriationsSummary(ctx.pageText(sba, l.summaryPage), s.biennium);
  const summaryTitle = "Total Appropriations Summary";
  const summaryMeta: TableMeta = {
    id: "by-fund",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey,
    precision: 1,
    doc: sba,
    page: l.summaryPage,
    pageLabel: pageLabel(ctx, sba, l.summaryPage),
    title: summaryTitle,
  };
  const summaryCite = (row: string): BudgetCite => ({
    doc: sba,
    page: l.summaryPage,
    pageLabel: summaryMeta.pageLabel,
    table: summaryTitle,
    row,
    column: split.column,
  });

  const revDoc = docId("status-revenues", s);
  const sumDoc = docId("status-summary", s);
  const revenues = readStatusRevenues(ctx.pageText(revDoc, 1));
  const estimated = readStatusEstimatedRevenue(ctx.pageText(sumDoc, 1));
  if (revenues.total.amount - revenues.beginningBalance.amount !== estimated.amount)
    throw new Error(
      `${s.biennium}: the revenue sources do not add to the status summary's estimated revenue`,
    );
  const revColumn = `${s.start} Current Budget Status`;
  const revTitle = "General Fund Revenues";
  const revenueLabel = `Budgeted revenue estimate (Final Budget Status Report: ${revTitle})`;
  const revMeta: TableMeta = {
    id: "revenue-by-source",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: "nd-legislative-revenue-forecast",
    precision: 1,
    doc: revDoc,
    page: 1,
    pageLabel: "page 1",
    title: revTitle,
  };
  const revenueTotal = {
    amount: estimated.amount,
    receipt: {
      doc: sumDoc,
      page: 1,
      pageLabel: "page 1",
      table: "Legislative Changes to the Base Budget: General Fund Appropriations and Revenues",
      row: estimated.label,
      column: "Current Budget Status",
    },
  };
  const generalTotal = general.total;
  if (generalTotal.amount !== split.generalFund || all.total.amount !== split.totalAllFunds)
    throw new Error(`${s.biennium}: the comparison's totals differ from the summary's`);
  return {
    id: `biennium-${s.biennium}-adopted`,
    stage: "adopted",
    stageLabel: `Legislative appropriations of the ${l.assembly} Legislative Assembly, as the Legislative Council's State Budget Actions report states them`,
    columnLabel: column,
    totals: [
      {
        measure: "spending",
        scope: "all_funds",
        basisKey,
        basis:
          "Every appropriation the Legislative Assembly made for the biennium in its regular session, general fund and estimated income (federal and special funds), as the Legislative Council totals them, after the Governor's vetoes that stood; continuing appropriations and later supplemental appropriations are not included",
        value: all.total,
      },
      {
        measure: "spending",
        scope: "general_fund",
        basisKey,
        basis:
          "General fund appropriations the Legislative Assembly made for the biennium in its regular session, ongoing and one-time, as the Legislative Council totals them, after the Governor's vetoes that stood",
        value: general.total,
      },
      {
        measure: "spending",
        scope: "non_general_fund",
        basisKey,
        basis:
          "Estimated income: appropriations from federal and special funds for the biennium, as the Legislative Council totals them",
        value: { amount: split.estimatedIncome, receipt: summaryCite("Estimated income") },
      },
      {
        measure: "revenue",
        scope: "general_fund",
        basisKey: revMeta.basisKey,
        basis: `${revenueLabel}: general fund tax and fee revenue and transfers in for the biennium in the legislative revenue forecast after the session's changes; the beginning balance ($${revenues.beginningBalance.amount.toLocaleString("en-US")}, a balance carried in) is not included. An estimate, not actual collections.`,
        value: revenueTotal,
      },
    ],
    tables: [
      all,
      general,
      {
        id: summaryMeta.id,
        measure: "spending",
        scope: "all_funds",
        dimension: "fund",
        basisKey,
        precision: 1,
        title: summaryTitle,
        total: { amount: split.totalAllFunds, receipt: summaryCite("Total all funds") },
        lines: [
          lineOf(summaryMeta, "General fund", split.generalFund, split.column),
          lineOf(summaryMeta, "Estimated income", split.estimatedIncome, split.column),
        ],
      },
      {
        id: revMeta.id,
        measure: "revenue",
        scope: "general_fund",
        dimension: "source",
        basisKey: revMeta.basisKey,
        precision: 1,
        title: revenueLabel,
        total: revenueTotal,
        lines: revenues.rows.map((r) => lineOf(revMeta, r.label, r.amount, revColumn)),
      },
    ],
    notes: [
      TWO_YEAR_NOTE,
      "The revenue table's sources are printed in the Final Budget Status Report's General Fund Revenues; its total is the same report's Budget Status Summary row \"Add estimated revenue\", which is that page's Total less the beginning balance.",
      ...(s.adoptedNotes ?? []),
    ],
  };
}

function previous(s: Session): string {
  return `${s.start - 2}-${String(s.start).slice(2)}`;
}

function events(ctx: PlaceContext, s: Session): BudgetEvent[] {
  const out: BudgetEvent[] = [];
  const e = s.executive;
  const exec = docId("executive", s);
  if (e.address)
    out.push(
      quotedEvent(ctx, {
        kind: "proposed_released",
        date: e.address.date,
        label: `${e.governor} presents the executive budget recommendation to the Legislative Assembly (budget address)`,
        status: "held",
        receipt: {
          doc: exec,
          page: e.address.page,
          pageLabel: pageLabel(ctx, exec, e.address.page),
          table: "Executive budget address",
          row: null,
          column: null,
          quote: e.address.quote,
        },
      }),
    );
  const label = `The biennium begins (fiscal year ${s.start + 1})`;
  const date = `${s.start}-07-01`;
  if (s.legislative) {
    const sba = docId("budget-actions", s);
    out.push(
      quotedEvent(ctx, {
        kind: "fiscal_year_start",
        date,
        label,
        status: "held",
        receipt: {
          doc: sba,
          page: 2,
          pageLabel: "PDF page 2 (introduction)",
          table: "Introduction",
          row: null,
          column: null,
          quote: `July 1, ${s.start}, through June 30, ${end(s)}, biennium`,
        },
      }),
    );
  } else if (s.scheduledStart) {
    out.push(
      quotedEvent(ctx, {
        kind: "fiscal_year_start",
        date,
        label,
        status: "scheduled",
        receipt: {
          doc: exec,
          page: s.scheduledStart.page,
          pageLabel: pageLabel(ctx, exec, s.scheduledStart.page),
          table: "Glossary",
          row: null,
          column: null,
          quote: s.scheduledStart.quote,
        },
      }),
    );
  }
  return out;
}

function cycle(ctx: PlaceContext, s: Session): CycleDraft {
  const snapshots = [proposed(ctx, s)];
  if (s.legislative) snapshots.push(adopted(ctx, s, s.legislative));
  return {
    cycle: `fy${fy(s)}`,
    cycleLabel: `Fiscal years ${s.start + 1} and ${end(s)} (biennium July 1, ${s.start} to June 30, ${end(s)})`,
    cadence: "biennial",
    events: events(ctx, s),
    snapshots: [],
    biennium: { label: s.biennium, snapshots },
    notes: [
      "North Dakota appropriates for the biennium as a whole, not by fiscal year, so every figure here is a two-year total for the biennium; no figure is given for a single fiscal year, and none is split between the two years.",
      "Proposed figures are the Governor's executive recommendation (Office of Management and Budget); adopted figures are the Legislative Assembly's appropriations as the Legislative Council reports them. Both count appropriations in the appropriation acts and leave out continuing appropriations.",
      "The budget is enacted as some forty appropriation acts, passed and signed on different days during the session, so no single date of adoption is recorded.",
      ...s.notes,
    ],
  };
}

/**
 * The 2027-29 cycle holds the Governor's recommendation only (the Assembly acts in 2027). The site
 * shows such a biennium with a "Not adopted yet" tile, but tests/site/extra-tabs.test.ts requires
 * every tile of a biennium-only Budget tab to read "<span>, two-year total" and so fails on it;
 * the cycle is left out until the budgets lead relaxes that test (docs/budgets-requests.md, North
 * Dakota 2). Set to true and rerun the pipeline to add it; it passes every budgets check.
 */
export const PROPOSED_ONLY_CYCLE_SHOWN = false;

const ACTIVE = SESSIONS.filter((s) => s.legislative !== null || PROPOSED_ONLY_CYCLE_SHOWN);

export const NORTH_DAKOTA: PlaceBudgetSpec = {
  placeId: "38",
  placeName: "North Dakota",
  fiscalYearStartMonth: 7,
  documents: ACTIVE.flatMap(documents),
  cycles: (ctx) => ACTIVE.map((s) => cycle(ctx, s)),
  census: {
    comparisons: [],
    unavailable:
      "North Dakota appropriates for the two-year biennium as a whole, so there is no adopted figure for one fiscal year to set beside Census's fiscal-year general expenditure; a halved or two-year comparison is not approved.",
  },
};
