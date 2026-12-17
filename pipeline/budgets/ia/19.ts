// Iowa (state government). Fiscal year July 1 to June 30, named for the year it ends. Iowa budgets
// one year at a time: the Governor submits budget recommendations in January (Iowa Code 8.21-8.22,
// due by February 1, built on the December Revenue Estimating Conference estimate); the General
// Assembly passes some ten appropriations acts, one per joint appropriations subcommittee plus a
// standing appropriations act and supplemental state aid, mostly in the last weeks of the session;
// the Governor signs them or item-vetoes appropriations within 30 days of adjournment. Each fiscal
// year is its own annual cycle.
//
// Both stages are read from the Legislative Services Agency's (LSA) Fiscal Services Division
// tracking of the appropriations, which prints the same tables for both:
//
// Proposed: Appendix B ("Tracking") of LSA's "Analysis of the Governor's Budget and
// Recommendations" for the fiscal year, column "Gov Rec FY <year>": General Fund and Other Funds
// appropriations by appropriations subcommittee (Summary Data) and by department (each
// department's "Total" row on the detail pages, which the reader checks against each
// subcommittee's total). Revenue: the budgeted revenue estimate the Governor's budget is built on,
// the December Revenue Estimating Conference's (REC) net General Fund receipts, from the
// analysis's "Projected Condition of the General Fund". For FY 2027 the Governor's own book, the
// Department of Management's Iowa Budget Report, is read too: its General Fund and All Other
// Funds totals ("FY 2027 Total Governor's Recommended") must equal LSA's (they do, to the dollar).
// The Department of Management keeps only the current book online, so earlier years rest on LSA.
//
// Adopted: the "Appropriations Tracking" volume of LSA's end-of-session Fiscal Report (the
// "Graybook"): General Fund, Other Funds and FTE positions by subcommittee and by department.
// Vetoes (the lead's clarification, from Nebraska): where the Governor item-vetoed appropriations,
// the tracking prints "Final Action", "Item Veto" and "Net Final Action" columns, and "Net Final
// Action FY <year>" ("the final enacted appropriations ... after the Governor's item vetoes") is
// read, so nothing is subtracted again; the vetoes' totals are given in the notes. Where the
// Governor vetoed nothing, the tracking says so on the page ("The Governor did not item veto any
// appropriations ..."), and the reader requires that sentence before reading "Final Action". The
// budgeted revenue estimate is the Fiscal Report's "Projected Condition of the General Fund",
// column "Enacted FY <year>", net receipts (the March REC estimate plus transfers).
//
// The all-funds total is derived: General Fund plus Other Funds, both printed on the same Summary
// Data pages. LSA prints no all-funds table by department.
//
// Dates: the cover of LSA's Preliminary Analysis of the Governor's Budget Recommendations, dated
// the day the Governor's recommendations were transmitted to the Legislature, and the Governor's
// press release announcing her signature of appropriations bills of the session.
//
// Not recorded, and why:
// - Revenue by source where the edition prints the Revenue Estimating Conference table only as a
//   chart or image (the Governor's-budget analyses for FY 2026 and FY 2027, the 2024 Fiscal
//   Report). Elsewhere it is read, by source of receipts, as "Budgeted revenue estimate (<table>)":
//   the December estimate in the Governor's-budget analysis ("Estimated FY <year>") and the March
//   estimate in the Fiscal Report ("REC FY <yy> Estimate <date>"), each column recorded with its
//   document and table so the approved aliases in ./aliases.ts read its stage from the edition.
// - Proposed FTE positions: the Governor's-budget analysis prints no FTE tracking.
// - FY 2024 adopted revenue and FTE: the 2023 Fiscal Report prints its condition figure and its
//   FTE tracking as images.
// - Federal funds and block grants (a separate section of some Fiscal Reports), and supplemental
//   appropriations made in a later session, which amend the adopted budget.
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
  BudgetValue,
} from "../../../schema/budgets.ts";
import {
  layoutTable,
  lineOf,
  printedFigure,
  quotedEvent,
  totalOf,
  type TableMeta,
} from "../lib/build.ts";
import { tidyName } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  amountOf,
  columnHeaders,
  columnIndex,
  conditionFigure,
  conditionHeaders,
  folio,
  readDepartments,
  readRecConference,
  readRecProjection,
  readSummary,
  type RecTable,
} from "./readers.ts";

const LSA = "Iowa Legislative Services Agency, Fiscal Services Division";
const DOM = "Iowa Department of Management";
const GOVERNOR = "Office of the Governor of Iowa";
const TERMS =
  "Public record of the State of Iowa; no license stated, reused as a public record with attribution";
const DOCS = "https://www.legis.iowa.gov/docs/publications";

const BASIS_KEY = {
  gf: "gf-appropriations",
  otherGov: "other-funds-gov-analysis",
  otherEnacted: "other-funds-fiscal-report",
  allGov: "gf-plus-other-funds-gov-analysis",
  allEnacted: "gf-plus-other-funds-fiscal-report",
  revenue: "gf-net-receipts-rec",
  fte: "fte-budgeted",
} as const;

const BASIS = {
  gf: "General Fund appropriations as LSA tracks them: the appropriations acts plus current-law standing appropriations, before reversions; supplemental appropriations made in a later session are not included.",
  otherGov:
    "Appropriations from state funds other than the General Fund (Rebuild Iowa Infrastructure Fund, Primary Road Fund, Health Care Trust Fund, Skilled Worker and Job Creation Fund and others), as tracked in LSA's analysis of the Governor's budget. An appropriation from one fund to another (the RIIF's to the Technology Reinvestment Fund) is counted in both.",
  otherEnacted:
    "Appropriations from funds other than the General Fund, as tracked in LSA's end-of-session Fiscal Report, which also lists appropriated federal block grant funds such as TANF under Health and Human Services, so its grouping differs from the Governor's-budget analysis. An appropriation from one fund to another (the RIIF's to the Technology Reinvestment Fund) is counted in both.",
  allGov:
    "General Fund plus Other Funds appropriations, as tracked in LSA's analysis of the Governor's budget. Federal funds outside these appropriations, non-appropriated funds and the Regents institutions' own revenue are not included.",
  allEnacted:
    "General Fund plus Other Funds appropriations, as tracked in LSA's end-of-session Fiscal Report, after the Governor's item vetoes. Federal funds outside these appropriations, non-appropriated funds and the Regents institutions' own revenue are not included.",
  revenue: (when: string, table = "Projected Condition of the General Fund") =>
    `Budgeted revenue estimate (${table}): net General Fund receipts including transfers as the Revenue Estimating Conference estimated them ${when}, the estimate the budget is built on. An estimate, not actual collections.`,
  fte: "Budgeted full-time equivalent positions, appropriated (authorized in the acts) and non-appropriated, as LSA tracks them; budgeted positions typically reflect full staffing.",
} as const;

// ---------------------------------------------------------------------------------------------
// The documents, year by year.

interface Section {
  /** PDF page of the Summary Data table. */
  summary: number;
  /** First and last PDF page of the detail pages (department totals). */
  detail: [number, number];
  /** Figures per row. */
  columns: number;
  /** The column read, as the header prints it (name over fiscal year). */
  header: string;
}

interface Condition {
  doc: string;
  page: number;
  columns: number;
  header: string;
  /** "Net Receipts" as the figure labels it. */
  row: RegExp;
}

interface Year {
  year: number;
  /** The calendar year of the legislative session that enacted the budget. */
  session: number;
  gov: {
    doc: DocumentSpec;
    gf: Section;
    other: Section;
    condition: Condition;
    revenueWhen: string;
    prelim: DocumentSpec;
    prelimQuote: string;
    prelimDate: string;
    /** PDF page of the Revenue Estimating Conference projection, where printed as text. */
    rec: number | null;
  };
  enacted: {
    doc: DocumentSpec;
    gf: Section;
    other: Section;
    fte: Section | null;
    info: DocumentSpec | null;
    condition: Condition | null;
    revenueWhen: string;
    /** The Fiscal Report's Revenue Estimating Conference table, where printed as text. */
    rec: { doc: string; page: number } | null;
    signed: { doc: DocumentSpec; date: string; quote: string } | null;
  };
  notes: string[];
}

const lagr = (id: string, num: string, fy: string): DocumentSpec => ({
  id,
  title: `Analysis of the Governor's Budget and Recommendations — ${fy}`,
  publisher: LSA,
  url: `${DOCS}/LAGR/${num}.pdf`,
  format: "pdf",
  file: `lagr-${num}.pdf`,
  coversYear: Number(fy.slice(3, 7)),
  terms: TERMS,
});

const lagrp = (id: string, num: string, fy: string): DocumentSpec => ({
  id,
  title: `Preliminary Analysis of the Governor's Budget and Recommendations — ${fy}`,
  publisher: LSA,
  url: `${DOCS}/LAGRP/${num}.pdf`,
  format: "pdf",
  file: `lagrp-${num}.pdf`,
  coversYear: Number(fy.slice(3, 7)),
  terms: TERMS,
});

const tracking = (id: string, num: string, session: number): DocumentSpec => ({
  id,
  title: `${session} Appropriations Tracking (Fiscal Report ${session})`,
  publisher: LSA,
  url: `${DOCS}/FR/${num}.pdf`,
  format: "pdf",
  file: `fr-${num}.pdf`,
  coversYear: session + 1,
  terms: TERMS,
});

const fiscalInfo = (id: string, num: string, session: number): DocumentSpec => ({
  id,
  title: `${session} Fiscal Information (Fiscal Report ${session})`,
  publisher: LSA,
  url: `${DOCS}/FR/${num}.pdf`,
  format: "pdf",
  file: `fr-${num}.pdf`,
  coversYear: session + 1,
  terms: TERMS,
});

const release = (id: string, path: string, title: string, year: number): DocumentSpec => ({
  id,
  title,
  publisher: GOVERNOR,
  url: `https://governor.iowa.gov/press-release/${path}`,
  format: "html",
  file: `governor-${path.slice(0, 10)}.html`,
  coversYear: year,
  terms: TERMS,
});

const DOM_BOOK: DocumentSpec = {
  id: "dom-budget-report-fy2027",
  title: "Iowa Budget Report, FY 2027",
  publisher: DOM,
  url: "https://dom.iowa.gov/media/984/download?inline",
  format: "pdf",
  file: "dom-iowa-budget-report-fy2027.pdf",
  coversYear: 2027,
  terms: TERMS,
};

const netReceipts = /^Net Receipts\b/;

const YEARS: Year[] = [
  {
    year: 2027,
    session: 2026,
    gov: {
      doc: lagr("lagr-fy2027", "1595910", "FY 2027"),
      gf: { summary: 252, detail: [253, 269], columns: 4, header: "Gov Rec FY 2027" },
      other: { summary: 270, detail: [271, 289], columns: 4, header: "Gov Rec FY 2027" },
      condition: {
        doc: "lagr-fy2027",
        page: 14,
        columns: 3,
        header: "Gov Rec FY 2027",
        row: netReceipts,
      },
      revenueWhen: "on December 11, 2025",
      prelim: lagrp("lagrp-fy2027", "1595211", "FY 2027"),
      prelimQuote:
        "PRELIMINARY ANALYSIS OF THE GOVERNOR’S BUDGET RECOMMENDATIONS FY 2027 FISCAL SERVICES DIVISION JANUARY 13, 2026",
      prelimDate: "2026-01-13",
      rec: null,
    },
    enacted: {
      doc: tracking("fr-tracking-2026", "1618998", 2026),
      gf: { summary: 3, detail: [5, 21], columns: 8, header: "Net Final Action FY 2027" },
      other: { summary: 25, detail: [27, 48], columns: 6, header: "Net Final Action FY 2027" },
      fte: { summary: 51, detail: [53, 78], columns: 4, header: "Final Action FY 2027" },
      info: fiscalInfo("fr-info-2026", "1618997", 2026),
      condition: {
        doc: "fr-info-2026",
        page: 3,
        columns: 3,
        header: "Enacted FY 2027",
        row: netReceipts,
      },
      revenueWhen:
        "on March 12, 2026 (before the session's revenue legislation, which the Fiscal Report prints separately as revenue adjustments)",
      rec: { doc: "fr-info-2026", page: 18 },
      signed: {
        doc: release(
          "governor-2026-06-02",
          "2026-06-02/gov-reynolds-acts-final-bills-2026-legislative-session",
          "Gov. Reynolds acts on final bills of 2026 legislative session",
          2027,
        ),
        date: "2026-06-02",
        quote: "Governor Reynolds signed the following appropriations bills into law",
      },
    },
    notes: [
      "The 2026 tracking's General Fund Act Totals page prints a Grand Total of $9,644,170,781 after vetoes (its HF 2783 line, $1,040,922,676, is not the act's Final Action less its $500,000 veto), and the Fiscal Report's Comparison of All State Funds Appropriated prints $9,644.0 million. The Summary Data page's $9,641,670,781 is read: its subcommittees add up to it, the department totals add up to each subcommittee, and it equals the Projected Condition of the General Fund's enacted Total Appropriations ($9,641.7 million, after $1.1 million of vetoes).",
    ],
  },
  {
    year: 2026,
    session: 2025,
    gov: {
      doc: lagr("lagr-fy2026", "1520305", "FY 2026"),
      gf: { summary: 245, detail: [246, 264], columns: 4, header: "Gov Rec FY 2026" },
      other: { summary: 265, detail: [266, 285], columns: 4, header: "Gov Rec FY 2026" },
      condition: {
        doc: "lagr-fy2026",
        page: 14,
        columns: 3,
        header: "Gov Rec FY 2026",
        row: netReceipts,
      },
      revenueWhen: "on December 12, 2024",
      prelim: lagrp("lagrp-fy2026", "1518943", "FY 2026"),
      prelimQuote:
        "PRELIMINARY ANALYSIS OF THE GOVERNOR’S BUDGET RECOMMENDATIONS FY 2026 FISCAL SERVICES DIVISION JANUARY 14, 2025",
      prelimDate: "2025-01-14",
      rec: null,
    },
    enacted: {
      doc: tracking("fr-tracking-2025", "1543048", 2025),
      gf: { summary: 3, detail: [5, 24], columns: 8, header: "Net Final Action FY 2026" },
      other: { summary: 27, detail: [29, 50], columns: 6, header: "Final Action FY 2026" },
      fte: { summary: 61, detail: [63, 85], columns: 4, header: "Final Action FY 2026" },
      info: fiscalInfo("fr-info-2025", "1543047", 2025),
      condition: {
        doc: "fr-info-2025",
        page: 2,
        columns: 3,
        header: "Enacted FY 2026",
        row: netReceipts,
      },
      revenueWhen:
        "on March 13, 2025 (before the session's revenue legislation, which the Fiscal Report prints separately as revenue adjustments)",
      rec: { doc: "fr-info-2025", page: 13 },
      signed: {
        doc: release(
          "governor-2025-06-11",
          "2025-06-11/gov-reynolds-acts-final-bills-2025-legislative-session",
          "Gov. Reynolds acts on final bills of 2025 legislative session",
          2026,
        ),
        date: "2025-06-11",
        quote: "signed the following appropriations bills",
      },
    },
    notes: [],
  },
  {
    year: 2025,
    session: 2024,
    gov: {
      doc: lagr("lagr-fy2025", "1444140", "FY 2025"),
      gf: { summary: 248, detail: [249, 267], columns: 4, header: "Gov Rec FY 2025" },
      other: { summary: 268, detail: [269, 288], columns: 4, header: "Gov Rec FY 2025" },
      condition: {
        doc: "lagr-fy2025",
        page: 14,
        columns: 3,
        header: "Gov. Rec. FY 2025",
        row: netReceipts,
      },
      revenueWhen: "on December 13, 2023",
      prelim: lagrp("lagrp-fy2025", "1442463", "FY 2025"),
      prelimQuote:
        "PRELIMINARY ANALYSIS OF THE GOVERNOR’S BUDGET RECOMMENDATIONS FY 2025 FISCAL SERVICES DIVISION JANUARY 9, 2024",
      prelimDate: "2024-01-09",
      rec: 35,
    },
    enacted: {
      doc: tracking("fr-tracking-2024", "1456459", 2024),
      gf: { summary: 3, detail: [5, 24], columns: 4, header: "Final Action FY 2025" },
      other: { summary: 27, detail: [29, 48], columns: 6, header: "Final Action FY 2025" },
      fte: { summary: 51, detail: [53, 76], columns: 4, header: "Final Action FY 2025" },
      info: fiscalInfo("fr-info-2024", "1456458", 2024),
      condition: {
        doc: "fr-info-2024",
        page: 2,
        columns: 3,
        header: "Enacted FY 2025",
        row: netReceipts,
      },
      revenueWhen:
        "in March 2024 (before the session's revenue legislation, which the Fiscal Report prints separately as revenue adjustments)",
      rec: null,
      signed: {
        doc: release(
          "governor-2024-05-09",
          "2024-05-09/gov-reynolds-signs-several-bills-law",
          "Gov. Reynolds signs several bills into law",
          2025,
        ),
        date: "2024-05-09",
        quote: "A bill for an act relating to and making appropriations to the judicial branch",
      },
    },
    notes: [],
  },
  {
    year: 2024,
    session: 2023,
    gov: {
      doc: lagr("lagr-fy2024", "1367346", "FY 2024"),
      gf: { summary: 262, detail: [263, 279], columns: 4, header: "Gov Rec FY 2024" },
      other: { summary: 280, detail: [281, 299], columns: 4, header: "Gov Rec FY 2024" },
      condition: {
        doc: "lagr-fy2024",
        page: 12,
        columns: 3,
        header: "Gov Rec FY 2024",
        row: netReceipts,
      },
      revenueWhen: "on December 14, 2022",
      prelim: lagrp("lagrp-fy2024", "1366505", "FY 2024"),
      prelimQuote:
        "PRELIMINARY ANALYSIS OF THE GOVERNOR’S BUDGET RECOMMENDATIONS FY 2024 FISCAL SERVICES DIVISION JANUARY 10, 2023",
      prelimDate: "2023-01-10",
      rec: 36,
    },
    enacted: {
      doc: tracking("fr-tracking-2023", "1377058", 2023),
      gf: { summary: 3, detail: [5, 25], columns: 4, header: "Final Action FY 2024" },
      other: { summary: 29, detail: [30, 49], columns: 4, header: "Final Action FY 2024" },
      fte: null,
      info: fiscalInfo("fr-info-2023", "1377059", 2023),
      condition: null,
      revenueWhen:
        "on March 10, 2023 (before the session's revenue legislation, which the Fiscal Report prints separately as revenue adjustments)",
      rec: { doc: "fr-info-2023", page: 13 },
      signed: {
        doc: release(
          "governor-2023-06-01",
          "2023-06-01/gov-reynolds-signs-final-bills-2023-legislative-session",
          "Gov. Reynolds signs final bills of 2023 legislative session",
          2024,
        ),
        date: "2023-06-01",
        quote:
          "relating to and making appropriations involving state government entities associated with agriculture, natural resources, and environmental protection",
      },
    },
    notes: [
      "Not recorded for the adopted budget: FTE positions. The 2023 Fiscal Report prints its FTE tracking and its Projected Condition of the General Fund as images, which this pipeline does not read. The revenue total is the Revenue Estimating Conference table's Net Receipts Plus Transfers (March 10, 2023), which in the other years equals the Projected Condition figure's net receipts.",
    ],
  },
  {
    year: 2023,
    session: 2022,
    gov: {
      doc: lagr("lagr-fy2023", "1285598", "FY 2023"),
      gf: { summary: 250, detail: [251, 267], columns: 5, header: "Gov Rec FY 2023" },
      other: { summary: 268, detail: [269, 287], columns: 5, header: "Gov Rec FY 2023" },
      condition: {
        doc: "lagr-fy2023",
        page: 15,
        columns: 3,
        header: "Gov Rec FY 2023",
        row: netReceipts,
      },
      revenueWhen: "on December 13, 2021",
      prelim: lagrp("lagrp-fy2023", "1285407", "FY 2023"),
      prelimQuote:
        "PRELIMINARY ANALYSIS OF THE GOVERNOR’S BUDGET RECOMMENDATIONS FY 2023 FISCAL SERVICES DIVISION JANUARY 11, 2022",
      prelimDate: "2022-01-11",
      rec: 36,
    },
    enacted: {
      doc: tracking("fr-tracking-2022", "1293556", 2022),
      gf: { summary: 3, detail: [5, 21], columns: 6, header: "Final Action FY 2023" },
      other: { summary: 25, detail: [27, 46], columns: 6, header: "Final Action FY 2023" },
      fte: { summary: 49, detail: [51, 72], columns: 4, header: "Final Action FY 2023" },
      info: fiscalInfo("fr-info-2022", "1293555", 2022),
      condition: {
        doc: "fr-info-2022",
        page: 2,
        columns: 3,
        header: "Enacted FY 2023",
        row: netReceipts,
      },
      revenueWhen:
        "on March 10, 2022 (before the session's revenue legislation, which the Fiscal Report prints separately as revenue adjustments)",
      rec: { doc: "fr-info-2022", page: 13 },
      signed: {
        doc: release(
          "governor-2022-06-17",
          "2022-06-17/gov-reynolds-signs-several-bills-law",
          "Gov. Reynolds signs several bills into law",
          2023,
        ),
        date: "2022-06-17",
        quote: "A bill for an act relating to appropriations to the justice system",
      },
    },
    notes: [
      "The Governor's signing release of June 17, 2022 says she item vetoed sections 7 and 8 of HF 2558 (Judicial Branch Appropriations Act); LSA's tracking states that she \"did not item veto any appropriations\" in the 2022 session, so those sections did not change an appropriation and nothing is subtracted.",
    ],
  },
  {
    year: 2022,
    session: 2021,
    gov: {
      doc: lagr("lagr-fy2022", "1208817", "FY 2022 and FY 2023"),
      gf: { summary: 223, detail: [224, 240], columns: 6, header: "Gov Rec FY 2022" },
      other: { summary: 241, detail: [242, 260], columns: 6, header: "Gov Rec FY 2022" },
      condition: {
        doc: "lagr-fy2022",
        page: 15,
        columns: 4,
        header: "Gov Rec FY 2022",
        row: netReceipts,
      },
      revenueWhen: "on December 11, 2020",
      prelim: lagrp("lagrp-fy2022", "1208512", "FY 2022 and FY 2023"),
      prelimQuote:
        "PRELIMINARY ANALYSIS OF THE GOVERNOR’S BUDGET RECOMMENDATIONS FY 2022 and FY 2023 FISCAL SERVICES DIVISION JANUARY 12, 2021",
      prelimDate: "2021-01-12",
      rec: 40,
    },
    enacted: {
      doc: tracking("fr-tracking-2021", "1224184", 2021),
      gf: { summary: 3, detail: [5, 21], columns: 6, header: "Final Action FY 2022" },
      other: { summary: 25, detail: [27, 47], columns: 4, header: "Final Action FY 2022" },
      fte: { summary: 59, detail: [61, 82], columns: 4, header: "Final Action FY 2022" },
      info: fiscalInfo("fr-info-2021", "1223000", 2021),
      condition: {
        doc: "fr-info-2021",
        page: 2,
        columns: 3,
        header: "Enacted FY 2022",
        row: netReceipts,
      },
      revenueWhen:
        "on March 19, 2021 (before the session's revenue legislation, which the Fiscal Report prints separately as revenue adjustments)",
      rec: { doc: "fr-info-2021", page: 9 },
      signed: null,
    },
    notes: [
      "In January 2021 the Governor recommended two years (FY 2022 and FY 2023); this cycle reads the FY 2022 column. The FY 2023 cycle reads the recommendation of January 2022.",
      "The 2021 Fiscal Report's Other Funds tracking prints two Summary Data pages: by subcommittee (PDF page 25, Grand Total $1,275,493,406) and by act (PDF page 26, $1,217,058,068). The subcommittee page is read, and the department totals on the detail pages add up to it; the by-act page is not used.",
      "No dated source was found for the signing of the 2021 session's appropriations acts, so the cycle has no adoption date.",
    ],
  },
];

// ---------------------------------------------------------------------------------------------
// Reading.

const fundTitle = (fund: string) => `Summary Data: ${fund}`;

interface ReadSection {
  bySubcommittee: BudgetTable;
  byDepartment: BudgetTable;
  /** Every column's Grand Total, by header, for notes (the Item Veto column). */
  grandTotals: Map<string, number | null>;
  summaryText: string;
}

function readSection(
  ctx: PlaceContext,
  doc: string,
  fund: "General Fund" | "Other Funds" | "FTE Positions",
  s: Section,
  meta: {
    id: string;
    measure: "spending" | "positions";
    scope: "general_fund" | "non_general_fund" | "all_funds";
    basisKey: string;
    precision: number;
  },
): ReadSection {
  const text = ctx.pageText(doc, s.summary);
  const index = columnIndex(text, s.columns, s.header);
  const headers = columnHeaders(text, s.columns);
  const summaryRows = readSummary(text, fund, s.columns);
  const pageLabel = folio(text, s.summary);
  const base: TableMeta = {
    id: `${meta.id}-by-subcommittee`,
    measure: meta.measure,
    scope: meta.scope,
    dimension: "category",
    basisKey: meta.basisKey,
    precision: meta.precision,
    doc,
    page: s.summary,
    pageLabel,
    title: fundTitle(fund),
  };
  const bySubcommittee = layoutTable(ctx, {
    ...base,
    layout: { start: /^\s*\(1\)\s+\(2\)/, end: /^Grand Total$/, columns: s.columns },
    column: index,
    columnLabel: s.header,
  });
  const pages: { page: number; text: string }[] = [];
  for (let p = s.detail[0]; p <= s.detail[1]; p++)
    pages.push({ page: p, text: ctx.pageText(doc, p) });
  const { departments, subcommittees } = readDepartments(pages, fund, s.columns, meta.precision);
  // Every subcommittee on the Summary Data page has its detail total, equal in the column read.
  for (const row of summaryRows.slice(0, -1)) {
    const detail = subcommittees.get(row.label);
    if (!detail) throw new Error(`${doc}: no detail pages total for ${row.label} (${fund})`);
    if (amountOf(detail[index] ?? "-") !== amountOf(row.figures[index] ?? "-"))
      throw new Error(`${doc}: ${row.label} (${fund}) detail total differs from Summary Data`);
  }
  if (subcommittees.size !== summaryRows.length - 1)
    throw new Error(`${doc}: ${fund} detail pages have ${subcommittees.size} subcommittees`);
  const seen = new Map<string, number>();
  for (const d of departments)
    seen.set(
      `${d.subcommittee}|${d.department}`,
      (seen.get(`${d.subcommittee}|${d.department}`) ?? 0) + 1,
    );
  const lines: BudgetLine[] = [];
  for (const d of departments) {
    const value = amountOf(d.figures[index] ?? "-");
    if (value === null || value === 0) continue;
    const repeated = (seen.get(`${d.subcommittee}|${d.department}`) ?? 0) > 1;
    // A department printed in two blocks of one subcommittee (capitals apart from operations)
    // keeps both blocks, told apart by the page each is printed on.
    const name = `${tidyName(d.department)} (${d.subcommittee}${repeated ? `, page ${folio(ctx.pageText(doc, d.page), d.page).replace(/^printed page /, "")}` : ""})`;
    const lineMeta: TableMeta = {
      ...base,
      id: `${meta.id}-by-department`,
      dimension: "department",
      page: d.page,
      pageLabel: folio(ctx.pageText(doc, d.page), d.page),
      title: `${d.subcommittee}: ${fund}`,
      aliases: { [tidyName(d.label)]: name },
    };
    lines.push(lineOf(lineMeta, d.label, value, s.header));
  }
  const byDepartment: BudgetTable = {
    ...bySubcommittee,
    id: `${meta.id}-by-department`,
    dimension: "department",
    title: `${fund}: department totals on the subcommittee pages`,
    lines,
  };
  const grandTotals = new Map<string, number | null>();
  const grand = summaryRows.at(-1);
  headers.forEach((h, i) => grandTotals.set(h, amountOf(grand?.figures[i] ?? "-")));
  return { bySubcommittee, byDepartment, grandTotals, summaryText: text };
}

/** The page's statement on item vetoes, and the Item Veto column's total where there is one. */
function vetoStatement(r: ReadSection, header: string, year: number, fund: string): string {
  const flat = r.summaryText.replace(/\s+/g, " ");
  const vetoColumn = `Item Veto FY ${year}`;
  if (r.grandTotals.has(vetoColumn)) {
    if (header !== `Net Final Action FY ${year}`)
      throw new Error(`${fund}: the page prints item vetoes; read "Net Final Action FY ${year}"`);
    const veto = r.grandTotals.get(vetoColumn) ?? 0;
    const note = /NOTE: ([^.]*item vetoed[^.]*\.)/.exec(flat)?.[1] ?? "";
    return `${fund}: the "${vetoColumn}" column totals $${Math.abs(veto).toLocaleString("en-US")}${note ? ` ("${note}")` : ""}; the figures read are "${header}", after the vetoes, so nothing is subtracted again.`;
  }
  const none = /The Governor did not item veto any [^.]*\./.exec(flat)?.[0];
  if (!none)
    throw new Error(`${fund}: the page neither prints item vetoes nor says there were none`);
  return `${fund}: "${none}" The figures read are "${header}".`;
}

function cite(
  ctx: PlaceContext,
  doc: string,
  page: number,
  table: string,
  row: string | null,
  column: string | null,
): BudgetCite {
  return { doc, page, pageLabel: folio(ctx.pageText(doc, page), page), table, row, column };
}

function revenueTotal(ctx: PlaceContext, c: Condition, when: string): BudgetTotal {
  const text = ctx.pageText(c.doc, c.page);
  const headers = conditionHeaders(text, /^\s*FY 20\d\d\s+FY 20\d\d/, c.columns);
  const index = headers.indexOf(c.header);
  if (index < 0)
    throw new Error(`${c.doc} p${c.page}: no column "${c.header}" in ${headers.join(" | ")}`);
  const { label, amount } = conditionFigure(text, c.row, c.columns, index);
  return {
    measure: "revenue",
    scope: "general_fund",
    basisKey: BASIS_KEY.revenue,
    basis: BASIS.revenue(when),
    value: {
      amount,
      receipt: cite(ctx, c.doc, c.page, "Projected Condition of the General Fund", label, c.header),
    },
  };
}

/**
 * The condition figure's appropriations (millions, one decimal) must agree with the General Fund
 * tracking total read: a check that the tracking column is the budget the figure describes.
 */
function checkAppropriations(ctx: PlaceContext, c: Condition, gfTotal: number): void {
  const text = ctx.pageText(c.doc, c.page);
  const headers = conditionHeaders(text, /^\s*FY 20\d\d\s+FY 20\d\d/, c.columns);
  const index = headers.indexOf(c.header);
  const rows = [/^Total Appropriations\b/, /^Appropriations\s+\$/];
  const agrees = rows.some((row) => {
    try {
      return Math.abs(conditionFigure(text, row, c.columns, index).amount - gfTotal) <= 50_000;
    } catch {
      return false;
    }
  });
  if (!agrees)
    throw new Error(
      `${c.doc} p${c.page}: no appropriations row agrees with the General Fund total ${gfTotal}`,
    );
}

function allFunds(
  gf: BudgetTable,
  other: BudgetTable,
  stage: "proposed" | "adopted",
  key: string,
  basis: string,
): BudgetTotal {
  const g = gf.total.receipt;
  const o = other.total.receipt;
  const value: BudgetValue = {
    amount: gf.total.amount + other.total.amount,
    receipt: {
      doc: g.doc,
      page: g.page,
      pageLabel: `${g.pageLabel} and ${o.pageLabel}`,
      table: "Summary Data: General Fund and Other Funds",
      row: "Grand Total",
      column: g.column,
      derived: {
        method: `${stage} all funds = the General Fund Grand Total plus the Other Funds Grand Total, both in column "${g.column}" of LSA's Summary Data pages`,
        inputs: [
          {
            doc: g.doc,
            page: g.page,
            pageLabel: g.pageLabel,
            table: g.table,
            row: g.row,
            column: g.column,
          },
          {
            doc: o.doc,
            page: o.page,
            pageLabel: o.pageLabel,
            table: o.table,
            row: o.row,
            column: o.column,
          },
        ],
      },
    },
  };
  return { measure: "spending", scope: "all_funds", basisKey: key, basis, value };
}

/**
 * The Revenue Estimating Conference's estimate by source of receipts, as a table: the budgeted
 * revenue estimate the budget is built on, in the column the stage's edition prints for it. The
 * column is recorded as "<document title>: <table title>: <header>", which the approved aliases in
 * ./aliases.ts read as that edition's stage.
 */
function recTable(
  ctx: PlaceContext,
  doc: DocumentSpec,
  page: number,
  read: RecTable,
  when: string,
): { table: BudgetTable; total: BudgetTotal } {
  const column = `${doc.title}: ${read.title}: ${read.header}`;
  const meta: TableMeta = {
    id: "revenue-by-source",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: BASIS_KEY.revenue,
    precision: 100_000,
    doc: doc.id,
    page,
    pageLabel: folio(ctx.pageText(doc.id, page), page),
    title: `Budgeted revenue estimate (${read.title})`,
  };
  const table: BudgetTable = {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: {
      amount: read.total.amount,
      receipt: {
        doc: doc.id,
        page,
        pageLabel: meta.pageLabel,
        table: meta.title,
        row: read.total.label,
        column,
      },
    },
    lines: read.rows
      .filter((r) => r.amount !== 0)
      .map((r) => lineOf(meta, r.label, r.amount, column)),
  };
  return { table, total: { ...totalOf(table, BASIS.revenue(when, read.title)) } };
}

function proposed(ctx: PlaceContext, y: Year): BudgetSnapshot {
  const g = y.gov;
  const doc = g.doc.id;
  const gf = readSection(ctx, doc, "General Fund", g.gf, {
    id: "gf",
    measure: "spending",
    scope: "general_fund",
    basisKey: BASIS_KEY.gf,
    precision: 1,
  });
  const other = readSection(ctx, doc, "Other Funds", g.other, {
    id: "other-funds",
    measure: "spending",
    scope: "non_general_fund",
    basisKey: BASIS_KEY.otherGov,
    precision: 1,
  });
  checkAppropriations(ctx, g.condition, gf.bySubcommittee.total.amount);
  const totals: BudgetTotal[] = [
    {
      measure: "spending",
      scope: "general_fund",
      basisKey: BASIS_KEY.gf,
      basis: BASIS.gf,
      value: gf.bySubcommittee.total,
    },
    {
      measure: "spending",
      scope: "non_general_fund",
      basisKey: BASIS_KEY.otherGov,
      basis: BASIS.otherGov,
      value: other.bySubcommittee.total,
    },
    allFunds(gf.bySubcommittee, other.bySubcommittee, "proposed", BASIS_KEY.allGov, BASIS.allGov),
    revenueTotal(ctx, g.condition, g.revenueWhen),
  ];
  const notes = [
    `Read from Appendix B (Tracking) of LSA's ${g.doc.title}, column "${g.gf.header}": General Fund and Other Funds appropriations by appropriations subcommittee (Summary Data) and by department (each department's Total row on the subcommittee pages, which add up to each subcommittee's total).`,
    "A department funded through more than one subcommittee (the Board of Regents, the Department of Management) is listed once per subcommittee, named with the subcommittee.",
    g.rec
      ? "Not recorded: FTE positions (the analysis prints no FTE tracking)."
      : "Not recorded: FTE positions (the analysis prints no FTE tracking) and revenue by source (this year's analysis prints the Revenue Estimating Conference projection only as a chart).",
  ];
  const tables = [gf.bySubcommittee, gf.byDepartment, other.bySubcommittee, other.byDepartment];
  if (g.rec) {
    const rec = recTable(
      ctx,
      g.doc,
      g.rec,
      readRecProjection(ctx.pageText(doc, g.rec), y.year),
      g.revenueWhen,
    );
    tables.push(rec.table);
  }
  if (y.year === 2027) {
    // The Governor's own book prints the same two totals.
    const gfDom = printedFigure(ctx, {
      doc: DOM_BOOK.id,
      page: 6,
      pageLabel: "printed page 6",
      table: "General Fund Appropriation by Function",
      row: "Total General Fund Appropriations",
      column: "FY 2027 Total Governor's Recommended",
      match: /^\s*Total General Fund Appropriations\s/,
    });
    const otherDom = printedFigure(ctx, {
      doc: DOM_BOOK.id,
      page: 30,
      pageLabel: "printed page 30",
      table: "All Other Funds Appropriation by Function",
      row: "Total All Other Funds Appropriation",
      column: "FY 2027 Total Governor's Recommended",
      match: /^\s*Total All Other Funds Appropriation\s/,
    });
    for (const page of [6, 30]) {
      const t = ctx.pageText(DOM_BOOK.id, page);
      if (!t.includes("Total Governor's") || !t.includes("Recommended"))
        throw new Error(`${DOM_BOOK.id} p${page}: no "Total Governor's Recommended" column`);
    }
    totals.push(
      {
        measure: "spending",
        scope: "general_fund",
        basisKey: BASIS_KEY.gf,
        basis: `${BASIS.gf} As printed in the Department of Management's Iowa Budget Report.`,
        value: gfDom,
      },
      {
        measure: "spending",
        scope: "non_general_fund",
        basisKey: BASIS_KEY.otherGov,
        basis: `${BASIS.otherGov} As printed in the Department of Management's Iowa Budget Report.`,
        value: otherDom,
      },
    );
    notes.push(
      "The Department of Management's Iowa Budget Report, FY 2027 (the Governor's book) prints the same General Fund ($9,671,276,172) and All Other Funds ($1,557,504,222) totals in its \"FY 2027 Total Governor's Recommended\" column (printed pages 6 and 30); they are recorded on the same bases, and the checks require them to equal LSA's.",
    );
  }
  return {
    id: `fy${y.year}-proposed`,
    fiscalYear: y.year,
    stage: "proposed",
    stageLabel: "Governor's budget recommendations",
    role: "budget_year",
    columnLabel: `${g.doc.title}: ${g.gf.header}`,
    totals,
    tables,
    notes,
  };
}

function adopted(ctx: PlaceContext, y: Year): BudgetSnapshot {
  const e = y.enacted;
  const doc = e.doc.id;
  const gf = readSection(ctx, doc, "General Fund", e.gf, {
    id: "gf",
    measure: "spending",
    scope: "general_fund",
    basisKey: BASIS_KEY.gf,
    precision: 1,
  });
  const other = readSection(ctx, doc, "Other Funds", e.other, {
    id: "other-funds",
    measure: "spending",
    scope: "non_general_fund",
    basisKey: BASIS_KEY.otherEnacted,
    precision: 1,
  });
  const notes = [
    `Read from LSA's ${e.doc.title}: General Fund${e.fte ? ", Other Funds and FTE positions" : " and Other Funds"} by appropriations subcommittee (Summary Data) and by department (each department's Total row on the subcommittee pages, which add up to each subcommittee's total).`,
    `Vetoes. ${vetoStatement(gf, e.gf.header, y.year, "General Fund")}`,
    `Vetoes. ${vetoStatement(other, e.other.header, y.year, "Other Funds")}`,
    "A department funded through more than one subcommittee (the Board of Regents, the Department of Management) is listed once per subcommittee, named with the subcommittee.",
    "Iowa enacts its budget in several appropriations acts, signed on different days; supplemental appropriations made in the next session amend this budget and are not included.",
  ];
  const totals: BudgetTotal[] = [
    {
      measure: "spending",
      scope: "general_fund",
      basisKey: BASIS_KEY.gf,
      basis: BASIS.gf,
      value: gf.bySubcommittee.total,
    },
    {
      measure: "spending",
      scope: "non_general_fund",
      basisKey: BASIS_KEY.otherEnacted,
      basis: BASIS.otherEnacted,
      value: other.bySubcommittee.total,
    },
    allFunds(
      gf.bySubcommittee,
      other.bySubcommittee,
      "adopted",
      BASIS_KEY.allEnacted,
      BASIS.allEnacted,
    ),
  ];
  const tables = [gf.bySubcommittee, gf.byDepartment, other.bySubcommittee, other.byDepartment];
  if (e.fte) {
    const fte = readSection(ctx, doc, "FTE Positions", e.fte, {
      id: "fte",
      measure: "positions",
      scope: "all_funds",
      basisKey: BASIS_KEY.fte,
      precision: 0.01,
    });
    notes.push(`Vetoes. ${vetoStatement(fte, e.fte.header, y.year, "FTE Positions")}`);
    totals.push({
      measure: "positions",
      scope: "all_funds",
      basisKey: BASIS_KEY.fte,
      basis: BASIS.fte,
      value: fte.bySubcommittee.total,
    });
    tables.push(fte.bySubcommittee, fte.byDepartment);
  }
  if (e.condition) {
    checkAppropriations(ctx, e.condition, gf.bySubcommittee.total.amount);
    totals.push(revenueTotal(ctx, e.condition, e.revenueWhen));
  }
  if (e.rec) {
    const info = e.info;
    if (!info || info.id !== e.rec.doc)
      throw new Error(`fy${y.year}: the REC table is not in the Fiscal Information`);
    const rec = recTable(
      ctx,
      info,
      e.rec.page,
      readRecConference(ctx.pageText(info.id, e.rec.page), y.year),
      e.revenueWhen,
    );
    tables.push(rec.table);
    // Where the Projected Condition figure is not readable, the table's total is the snapshot's.
    if (!e.condition) totals.push(rec.total);
  }
  return {
    id: `fy${y.year}-adopted`,
    fiscalYear: y.year,
    stage: "adopted",
    stageLabel: `Enacted appropriations (${y.session} session, after item vetoes)`,
    role: "budget_year",
    columnLabel: `${e.doc.title}: ${e.gf.header}`,
    totals,
    tables,
    notes: [...notes, ...y.notes],
  };
}

function events(ctx: PlaceContext, y: Year): BudgetEvent[] {
  const out: BudgetEvent[] = [
    quotedEvent(ctx, {
      kind: "proposed_released",
      date: y.gov.prelimDate,
      label: `Governor's FY ${y.year} budget recommendations released (the date of LSA's preliminary analysis of them)`,
      status: "held",
      receipt: {
        doc: y.gov.prelim.id,
        page: 1,
        pageLabel: "cover",
        table: "Cover",
        row: null,
        column: null,
        quote: y.gov.prelimQuote,
      },
    }),
  ];
  const s = y.enacted.signed;
  if (s)
    out.push(
      quotedEvent(ctx, {
        kind: "adopted",
        date: s.date,
        label: `Governor signs appropriations bills for FY ${y.year} (press release; the session's other appropriations acts were signed on other days)`,
        status: "held",
        receipt: {
          doc: s.doc.id,
          page: null,
          pageLabel: "press release",
          table: "Press release",
          row: null,
          column: null,
          quote: s.quote,
        },
      }),
    );
  return out;
}

function cycle(ctx: PlaceContext, y: Year): CycleDraft {
  return {
    cycle: `fy${y.year}`,
    cycleLabel: `FY ${y.year} (July 1, ${y.year - 1} to June 30, ${y.year})`,
    cadence: "annual",
    events: events(ctx, y),
    snapshots: [proposed(ctx, y), adopted(ctx, y)],
    notes: [
      "Both stages are read from the Iowa Legislative Services Agency's tracking of the appropriations: its analysis of the Governor's budget (proposed) and its end-of-session Fiscal Report (adopted).",
      "The Other Funds figures of the two stages are on different bases: the Fiscal Report also lists appropriated federal block grants (such as TANF), the Governor's-budget analysis does not.",
    ],
  };
}

const documents: DocumentSpec[] = [
  DOM_BOOK,
  ...YEARS.flatMap((y) => [
    y.gov.doc,
    y.gov.prelim,
    y.enacted.doc,
    ...(y.enacted.info ? [y.enacted.info] : []),
    ...(y.enacted.signed ? [y.enacted.signed.doc] : []),
  ]),
];

export const IOWA: PlaceBudgetSpec = {
  placeId: "19",
  placeName: "Iowa",
  fiscalYearStartMonth: 7,
  documents,
  secondReadingFingerprint: true,
  cycles: (ctx) => YEARS.map((y) => cycle(ctx, y)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "Plan versus spending: the appropriations were enacted in 2023; Census counts what was spent in fiscal 2024.",
          "Federal funds: most federal grants (Medicaid's federal share, highway and education grants) are spent without a state appropriation and are not in these figures; Census counts them as state spending.",
          "The Regents universities and their hospitals: the budget appropriates their General Fund support only; Census counts all of their spending, from tuition, patient revenue and grants.",
          "Non-appropriated funds (fees and revolving funds spent under standing authority outside the appropriations acts) are in Census's spending and not in the tracking.",
          "Transfers: an appropriation from one state fund to another (the RIIF's to the Technology Reinvestment Fund) is counted in both funds here; Census counts each dollar once.",
          "Supplemental appropriations made in the 2024 session, and spending of appropriations carried over from earlier years, are in Census's spending and not in the 2023 session's budget; reversions are the reverse.",
        ],
      },
    ],
    unavailable: null,
  },
};
