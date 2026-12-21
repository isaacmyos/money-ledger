// City and County of Denver (0820000). The fiscal year is the calendar year. The Mayor submits a
// proposed budget by mid-September (the "September Draft"); City Council asks for changes, the
// Mayor answers in mid-October and the Department of Finance posts a revised "October Draft";
// Council amends and adopts the budget in November with the annual appropriation ordinance (the
// "Long Bill"); the adopted budget book follows later.
//
// Source: the Mayor's proposed budget books on denvergov.org (one PDF each), read with ./books.ts:
// - Exhibit 2 (Expenditure Summary - Combined Funds by Year, $000s): General Fund by agency group,
//   and every fund type's total with the all-funds total (gross and net of duplications);
// - General Fund Financial Summary, Schedule 100 ($000s): General Fund resources by category (the
//   budgeted revenue estimate) and uses of resources;
// - Exhibit 1 (Appropriated Governmental Funds, $000s), "Total Appropriated Governmental Funds":
//   financial sources by type and expenditures by agency group of all appropriated governmental
//   funds (the 2027 books only);
// - Personnel Comparison: FTE by agency group in the General Fund and by fund type (the 2027 books).
// Dates come from the Mayor's letters printed in the books and from the City's news releases.
//
// The stage comes from each book's edition: every page read prints the edition's running footer,
// and the cover names it ("Mayor's Proposed 2027 Budget, September Draft"). The budget year's
// columns are headed "2027 Budget" (Exhibits 1 and 2, which name no stage, so the document title
// decides), "2027 Proposed" (Schedule 100) and "2027 Proposed / Total" (Personnel Comparison). The
// tables headed "2027 Estimated" (Schedule 100B, All Funds by Appropriation) and "2027 Projected"
// (Schedule 100's revenue detail) are not read: those words name no budget stage, and the same
// figures are read from the stage-named summaries instead.
//
// Not recorded, and why:
// - Adopted budgets. The adopted books (and earlier proposed books) are linked only from the
//   Budget Book and City Budget Archives pages under .../Budget-and-Management-Office/City-Budget/,
//   which www.denvergov.org's robots.txt disallows for all user agents; those pages were not
//   requested. A handful of file names guessed in the same folder answered 404. The annual
//   appropriation ordinances are on denver.legistar.com, which answers the workspace with an Akamai
//   "Access Denied" (HTTP 403), robots.txt included. The 2027 adopted book is not yet posted (the
//   October draft says its tables "will be updated for the Final Adopted 2027 Budget").
// - "Appropriated" columns of the 2027 books: they are the current year's budget as revised during
//   the year (Schedule 100 heads the same year "2026 Revised"; the book says the prior-year figure
//   "reflects the budget as of the time this book was prepared"), not the adopted budget.
// - The 2026 book's Exhibit 1 and Personnel Comparison pages: their text layer prints every word
//   twice, offset, so neither pdftotext nor pdfplumber reads a figure once.
import type { BudgetEvent, BudgetSnapshot, BudgetTotal } from "../../../schema/budgets.ts";
import { quotedEvent, totalOf } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { bookFigure, bookTable, type BookTableSpec, type RowSpec } from "./books.ts";
import { itemAt } from "../../../shared/must.ts";

const BMO = "City and County of Denver, Department of Finance, Budget and Management Office";
const TERMS =
  "Public record published by the City and County of Denver on denvergov.org; no license stated, reused as a public record with attribution";
const FILES = "https://www.denvergov.org/files/assets/public";
const DIRECTORY =
  "https://www.denvergov.org/Government/Agencies-Departments-Offices/Agencies-Departments-Offices-Directory";

interface Book {
  id: string;
  title: string;
  url: string;
  fiscalYear: number;
  /** The running footer every page prints. */
  footer: string;
  /** "September Draft" or "October Draft". */
  draft: string;
  pages: {
    exhibit1?: number;
    exhibit2: [number, number];
    schedule100: number;
    /** Personnel Comparison: the General Fund pages, the last one also printing the fund types. */
    fte?: number[];
  };
}

const BOOKS: Book[] = [
  {
    id: "fy2027-proposed-september",
    title: "Mayor's Proposed 2027 Budget, September Draft",
    url: `${FILES}/v/2/finance/documents/budget/2027/mayors-proposed-2027-budget_september-draft.pdf`,
    fiscalYear: 2027,
    footer: "2027 Proposed Budget",
    draft: "September Draft",
    pages: { exhibit1: 53, exhibit2: [57, 58], schedule100: 74, fte: [64, 65, 66, 67] },
  },
  {
    id: "fy2027-proposed-october",
    title: "Mayor's Proposed 2027 Budget, October Draft",
    url: `${FILES}/v/2/finance/documents/budget/2027/mayors-2027-proposed-budget_october-draft_10-19-2026.pdf`,
    fiscalYear: 2027,
    footer: "2027 Proposed Budget - October Draft",
    draft: "October Draft",
    pages: { exhibit1: 65, exhibit2: [69, 70], schedule100: 86, fte: [76, 77, 78, 79] },
  },
  {
    id: "fy2026-proposed-october",
    title: "Mayor's Proposed 2026 Budget, October Draft",
    url: `${FILES}/v/5/finance/documents/budget/2026/mayors-proposed-budget_final-october-draft_10-20-25.pdf`,
    fiscalYear: 2026,
    footer: "2026 Proposed Budget - October Draft",
    draft: "October Draft",
    pages: { exhibit2: [70, 71], schedule100: 82 },
  },
];

const NEWS_2027 = "finance-news-2026-04-28";
const NEWS_2026 = "housing-news-2025-10-20";

const DOCUMENTS: DocumentSpec[] = [
  ...BOOKS.map((b) => ({
    id: b.id,
    title: b.title,
    publisher: BMO,
    url: b.url,
    format: "pdf" as const,
    file: `${b.id}.pdf`,
    coversYear: b.fiscalYear,
    terms: TERMS,
  })),
  {
    id: NEWS_2027,
    title: "Denver Begins Budget Planning for 2027 (Department of Finance news, April 28, 2026)",
    publisher: "City and County of Denver, Department of Finance",
    url: `${DIRECTORY}/Department-of-Finance/News/2026/Denver-Begins-Budget-Planning-for-2027`,
    format: "html",
    file: `${NEWS_2027}.html`,
    coversYear: 2027,
    terms: TERMS,
  },
  {
    id: NEWS_2026,
    title:
      "Mayor Mike Johnston Shares Revised 2026 Budget Proposal (Department of Housing Stability news, October 20, 2025)",
    publisher: "City and County of Denver",
    url: `${DIRECTORY}/Department-of-Housing-Stability/News/Mayor-Mike-Johnston-Shares-Revised-2026-Budget-Proposal`,
    format: "html",
    file: `${NEWS_2026}.html`,
    coversYear: 2026,
    terms: TERMS,
  },
];

// ---- names ----

/** Renames, keyed by the tidied name: one agency group or fund type printed two ways. */
const ALIASES: Readonly<Record<string, string>> = {
  Administration: "General Administration",
  "General Fund Total": "General Fund",
  "General Fund Total Appropriations": "General Fund",
  "Total Appropriated Special Revenue Funds": "Appropriated Special Revenue Funds",
  "Appropriated Special Revenue Funds Total": "Appropriated Special Revenue Funds",
  "Total Internal Service Funds": "Internal Service Funds",
  "Internal Service Funds Total": "Internal Service Funds",
  "Total Enterprise Funds": "Enterprise Funds",
  "Enterprise Funds Total": "Enterprise Funds",
  "Total Debt Service Funds": "Debt Service Funds",
  "Debt Service Funds Total": "Debt Service Funds",
  "Total Capital Projects Funds": "Capital Projects Funds",
  "Capital Projects Funds Total": "Capital Projects Funds",
  "Total General Fund": "General Fund",
  "Total Special Revenue Funds": "Special Revenue Funds",
  "Parks and Recreation and Cultural Facilities": "Parks, Recreation, and Culturals",
  "Parks and Recreation": "Parks, Recreation, and Culturals",
  "Health-Environmental Health": "Health",
  "Environmental Health": "Health",
  "Office of Economic Development": "Economic Development",
};

// ---- the tables ----

const thousands = { precision: 1000, scale: 1000 } as const;

/** Exhibit 2's column header: "2025 Actual / 2026 Estimated / 2027 Budget". */
const EXHIBIT2_HEADER = /^\(\$ in Thousands\) Actual Estimated Budget$/;
const EXHIBIT2_HEADINGS =
  /^(General Fund|Appropriated Special Revenue Funds|Internal Service Funds - Operations|Enterprise Funds - Operations|Debt Service Funds|Capital Project Funds|Capital Improvement Funds|Less Duplications Budgeted)$/;
const GF_TOTAL = /^General Fund Total( Appropriations)?$/;
const ALL_FUNDS_TOTAL = /^(Total Expenditures \(All Funds\)|Expenditures \(All Funds\) Total)$/;
const NET_TOTAL = /^(Total Net Expenditures \(All Funds\)|Net Expenditures \(All Funds\) Total)$/;
/** Each fund type's total in Exhibit 2. */
const FUND_TYPE_TOTALS =
  /^(General Fund Total( Appropriations)?|(Total )?Appropriated Special Revenue Funds( Total)?|(Total )?Internal Service Funds( Total)?|(Total )?Enterprise Funds( Total)?|(Total )?Debt Service Funds( Total)?|(Total )?Capital Projects Funds( Total)?)$/;

function exhibit2Rows(end: RegExp): RowSpec {
  return { start: EXHIBIT2_HEADER, end, columns: 3, mode: "money", headings: EXHIBIT2_HEADINGS };
}

const FTE_HEADER =
  /^Agency\/Department Perm Temp Total Perm Temp Total Perm Temp Total Perm Temp Total$/;
/** The sideways Personnel Comparison pages print their title and edge marks among the rows. */
const FTE_SKIP = /^(Personnel Comparison|\|)$/;
const FTE_GROUPS =
  /^(General Administration|Community Planning and Development|Economic Development|Finance|General Services|Environmental Health|Housing Stability|Independent Agencies|Parks and Recreation and Cultural Facilities|Public Safety|Technology Services|Transportation and Infrastructure)$/;
const FTE_FUND_TYPES =
  /^Total (General Fund|Internal Service Funds|Enterprise Funds|Special Revenue Funds)$/;

interface BookTables {
  gfByAgency: BookTableSpec;
  allByFundType: BookTableSpec;
  gfUses: BookTableSpec;
  gfRevenue: BookTableSpec;
  govRevenue?: BookTableSpec;
  govSpending?: BookTableSpec;
  fteGf?: BookTableSpec;
  fteAll?: BookTableSpec;
}

function tablesOf(b: Book): BookTables {
  const year = String(b.fiscalYear);
  const base = { doc: b.id, footer: b.footer, aliases: ALIASES };
  const exhibit2 =
    "Budget Summary - Exhibit 2: 2026-2027 Expenditure Summary - Combined Funds by Year";
  const exhibit2Title =
    b.fiscalYear === 2026
      ? "Budget Summary - Exhibit 2: 2025-2026 Expenditure Summary - Combined Funds by Year"
      : exhibit2;
  const budgetColumn = `${year} Budget`;
  const schedule100 = "General Fund Financial Summary, Schedule 100";
  const exhibit1 =
    "Exhibit 1: Appropriated Governmental Funds, Total Appropriated Governmental Funds";
  const tables: BookTables = {
    gfByAgency: {
      ...base,
      ...thousands,
      id: "spending-general-fund-by-agency",
      measure: "spending",
      scope: "general_fund",
      dimension: "department",
      basisKey: "gf-uses",
      title: `${exhibit2Title} (General Fund)`,
      pages: [b.pages.exhibit2[0]],
      rows: exhibit2Rows(GF_TOTAL),
      notLines: /^General Fund (Total Operations|Operations Total)$/,
      column: 2,
      columnLabel: budgetColumn,
    },
    allByFundType: {
      ...base,
      ...thousands,
      id: "spending-all-funds-by-fund-type",
      measure: "spending",
      scope: "all_funds",
      dimension: "fund",
      basisKey: "all-funds-gross",
      title: exhibit2Title,
      pages: b.pages.exhibit2,
      rows: { ...exhibit2Rows(ALL_FUNDS_TOTAL), keep: FUND_TYPE_TOTALS },
      column: 2,
      columnLabel: budgetColumn,
    },
    gfUses: {
      ...base,
      ...thousands,
      id: "spending-general-fund-uses",
      measure: "spending",
      scope: "general_fund",
      dimension: "category",
      basisKey: "gf-uses",
      title: `${schedule100} (Uses of Resources)`,
      pages: [b.pages.schedule100],
      rows: {
        start: /^Uses of Resources$/,
        end: /^Total$/,
        columns: 3,
        mode: "money",
      },
      column: 2,
      columnLabel: `${year} Proposed`,
    },
    gfRevenue: {
      ...base,
      ...thousands,
      id: "revenue-general-fund-by-category",
      measure: "revenue",
      scope: "general_fund",
      dimension: "source",
      basisKey: "gf-resources",
      title: `Budgeted revenue estimate (${schedule100}, Financial Resources)`,
      pages: [b.pages.schedule100],
      rows: {
        start: /^\(\$ in thousands\) Final Revised Proposed$/i,
        end: /^Total$/,
        columns: 3,
        mode: "money",
        headings: /^Financial Resources$/,
      },
      column: 2,
      columnLabel: `${year} Proposed`,
    },
  };
  if (b.pages.exhibit1 !== undefined) {
    const header = /^\(\$ in Thousands\) Actual Estimated Budget Actual Estimated Budget$/;
    tables.govRevenue = {
      ...base,
      ...thousands,
      id: "revenue-governmental-funds-by-type",
      measure: "revenue",
      scope: "all_funds",
      dimension: "source",
      basisKey: "governmental-funds",
      title: `Budgeted revenue estimate (${exhibit1}, Financial Sources)`,
      pages: [b.pages.exhibit1],
      rows: {
        start: header,
        end: /^(Total Financial Sources|Financial Sources Total)$/,
        columns: 6,
        mode: "money",
        headings: /^Financial Sources:$/,
      },
      column: 5,
      // The column group's heading ("Total Appropriated Governmental Funds") is in the title: its
      // word "Appropriated" names no stage of this book, which is the Mayor's proposal.
      columnLabel: budgetColumn,
    };
    tables.govSpending = {
      ...base,
      ...thousands,
      id: "spending-governmental-funds-by-agency",
      measure: "spending",
      scope: "all_funds",
      dimension: "department",
      basisKey: "governmental-funds",
      title: `${exhibit1} (Expenditures)`,
      pages: [b.pages.exhibit1],
      rows: {
        start: /^Expenditures:$/,
        end: /^(Total Expenditures|Expenditures Total)$/,
        columns: 6,
        mode: "money",
      },
      column: 5,
      columnLabel: budgetColumn,
    };
  }
  if (b.pages.fte !== undefined) {
    const fteBase = {
      ...base,
      measure: "positions" as const,
      precision: 0.01,
      scale: 1,
      column: 8,
      columnLabel: `${year} Proposed / Total`,
    };
    tables.fteGf = {
      ...fteBase,
      id: "positions-general-fund-by-agency",
      scope: "general_fund",
      dimension: "department",
      basisKey: "fte",
      title: "Personnel Comparison (General Fund, by agency)",
      pages: b.pages.fte,
      rows: {
        start: FTE_HEADER,
        end: /^Total General Fund$/,
        columns: 12,
        mode: "fte",
        skip: FTE_SKIP,
        keep: FTE_GROUPS,
      },
    };
    tables.fteAll = {
      ...fteBase,
      id: "positions-all-funds-by-fund-type",
      scope: "all_funds",
      dimension: "fund",
      basisKey: "fte",
      title: "Personnel Comparison (all funds, by fund type)",
      pages: [itemAt(b.pages.fte, -1)],
      rows: {
        start: FTE_HEADER,
        end: /^Total Citywide Personnel \(All Funds\)$/,
        columns: 12,
        mode: "fte",
        skip: FTE_SKIP,
        keep: FTE_FUND_TYPES,
      },
    };
  }
  return tables;
}

// ---- snapshots ----

const GF_USES_BASIS =
  "General Fund uses of resources: annual appropriations to agencies (operations and transfers out) plus the General Contingency, less the estimated unspent agency appropriations the budget assumes (Exhibit 2's General Fund total equals Schedule 100's total uses); the legal appropriation is this figure plus the estimated unspent amount";

function snapshotOf(ctx: PlaceContext, b: Book): BudgetSnapshot {
  const t = tablesOf(b);
  const gfByAgency = bookTable(ctx, t.gfByAgency);
  const gfUses = bookTable(ctx, t.gfUses);
  const allByFundType = bookTable(ctx, t.allByFundType);
  const gfRevenue = bookTable(ctx, t.gfRevenue);
  const tables = [gfByAgency, gfUses, allByFundType, gfRevenue];
  const net = bookFigure(ctx, { ...t.allByFundType, rows: exhibit2Rows(NET_TOTAL) }, NET_TOTAL);
  const totals: BudgetTotal[] = [
    totalOf(
      allByFundType,
      "Exhibit 2's total expenditures of all funds: the General Fund (net of estimated unspent appropriations), appropriated special revenue funds, internal service and enterprise fund operations, debt service funds and capital project funds, before removing internal service charges and transfers between funds (which are counted twice)",
    ),
    {
      measure: "spending",
      scope: "all_funds",
      basisKey: "all-funds-net",
      basis:
        "Exhibit 2's total net expenditures of all funds: the gross total less internal service charges and transfers between funds (the book's 'Less Duplications Budgeted')",
      value: net,
    },
    totalOf(gfByAgency, GF_USES_BASIS),
    totalOf(
      gfRevenue,
      "General Fund financial resources: taxes, intergovernmental revenue, general government revenue (licenses, fines, fees, charges, interest) and transfers in, as Schedule 100 prints them; the budget's estimate, not collections",
    ),
  ];
  const notes: string[] = [
    `Figures are the Mayor's proposal as printed in the ${b.draft} of the ${b.fiscalYear} budget book, before City Council adopted the budget. Exhibits 1 and 2 and Schedule 100 print thousands of dollars.`,
    "Revenue is the budget's revenue estimate, not money collected.",
  ];
  if (t.govRevenue && t.govSpending) {
    const govRevenue = bookTable(ctx, t.govRevenue);
    const govSpending = bookTable(ctx, t.govSpending);
    tables.push(govSpending, govRevenue);
    const govBasis =
      "All appropriated governmental funds (the General Fund, appropriated special revenue funds, debt service funds and appropriated capital funds), as Exhibit 1 totals them; enterprise and internal service funds are not included";
    totals.push(totalOf(govSpending, govBasis), totalOf(govRevenue, govBasis));
  }
  if (t.fteGf && t.fteAll) {
    const fteGf = bookTable(ctx, t.fteGf);
    const fteAll = bookTable(ctx, t.fteAll);
    tables.push(fteGf, fteAll);
    const other = bookFigure(
      ctx,
      { ...t.fteAll, rows: { ...t.fteAll.rows, keep: /^Total Other Funds$/ } },
      /^Total Other Funds$/,
    );
    totals.push(
      totalOf(
        fteGf,
        "Budgeted full-time equivalents in the General Fund (permanent and temporary)",
      ),
      totalOf(fteAll, "Budgeted full-time equivalents in all funds (permanent and temporary)"),
      {
        measure: "positions",
        scope: "non_general_fund",
        basisKey: "fte",
        basis: "Budgeted full-time equivalents in funds other than the General Fund",
        value: other,
      },
    );
    if (b.fiscalYear === 2027)
      notes.push(
        "Beginning in 2027 the City no longer counts on-call employees as FTE (the book: a decrease of 621 FTEs citywide, 490 in the General Fund); compare FTE with earlier years with that in mind.",
      );
  } else {
    notes.push(
      "Positions and Exhibit 1 (governmental funds) are not recorded for this book: on those pages the PDF's text layer prints every word twice, offset, so no figure can be read once.",
    );
  }
  return {
    id: b.id,
    fiscalYear: b.fiscalYear,
    stage: "proposed",
    stageLabel: `Mayor's Proposed Budget (${b.draft})`,
    role: "budget_year",
    columnLabel: `${b.fiscalYear} Proposed`,
    totals,
    tables,
    notes,
  };
}

// ---- events ----

const FY_QUOTE = "Denver’s fiscal year is January 1 – December 31.";

function events2027(ctx: PlaceContext): BudgetEvent[] {
  const sept = itemAt(BOOKS, 0);
  const oct = itemAt(BOOKS, 1);
  return [
    quotedEvent(ctx, {
      kind: "proposed_released",
      date: "2026-09-10",
      label: "Mayor submits the proposed 2027 budget (September Draft)",
      status: "held",
      receipt: {
        doc: sept.id,
        page: 17,
        pageLabel: "printed page 17",
        table: "Mayor's Budget Message",
        row: null,
        column: null,
        quote:
          "September 10, 2026 Dear Denver City Council, city team members, and residents of Denver, Today, I am submitting our proposed 2027 city budget.",
      },
    }),
    quotedEvent(ctx, {
      kind: "proposed_released",
      date: "2026-10-16",
      label:
        "Mayor answers City Council's budget recommendations; the revised proposal is the October Draft",
      status: "held",
      receipt: {
        doc: oct.id,
        page: 27,
        pageLabel: "printed page 27",
        table: "Mayor and City Council Letters",
        row: null,
        column: null,
        quote: "October 16, 2026 Denver City Council",
      },
    }),
    quotedEvent(ctx, {
      kind: "adopted",
      date: "2026-11-09",
      label: "City Council adoption of the 2027 budget (scheduled)",
      status: "scheduled",
      receipt: {
        doc: NEWS_2027,
        page: null,
        pageLabel: "news release of April 28, 2026",
        table: "Denver Begins Budget Planning for 2027",
        row: null,
        column: null,
        quote:
          "Denver City Council will have an opportunity to amend and refine the budget before its adoption on November 9.",
      },
    }),
    quotedEvent(ctx, {
      kind: "fiscal_year_start",
      date: "2027-01-01",
      label: "Fiscal year 2027 begins",
      status: "scheduled",
      receipt: {
        doc: NEWS_2027,
        page: null,
        pageLabel: "news release of April 28, 2026",
        table: "Denver Begins Budget Planning for 2027",
        row: null,
        column: null,
        quote: FY_QUOTE,
      },
    }),
  ];
}

function events2026(ctx: PlaceContext): BudgetEvent[] {
  const book = itemAt(BOOKS, 2);
  return [
    quotedEvent(ctx, {
      kind: "proposed_released",
      date: "2025-09-15",
      label: "Mayor's budget message on the proposed 2026 budget",
      status: "held",
      receipt: {
        doc: book.id,
        page: 17,
        pageLabel: "printed page 17",
        table: "Mayor's Budget Message",
        row: null,
        column: null,
        quote:
          "September 15, 2025 Dear Denver City Council, city team members, and residents of Denver:",
      },
    }),
    quotedEvent(ctx, {
      kind: "proposed_released",
      date: "2025-10-20",
      label:
        "Mayor shares the revised 2026 budget proposal in answer to City Council (the October Draft)",
      status: "held",
      receipt: {
        doc: NEWS_2026,
        page: null,
        pageLabel: "news release of October 20, 2025",
        table: "Mayor Mike Johnston Shares Revised 2026 Budget Proposal",
        row: null,
        column: null,
        quote:
          "Published on October 20, 2025 Mayor Mike Johnston today responded to requests from Denver City Council for additions to the city’s 2026 budget.",
      },
    }),
    quotedEvent(ctx, {
      kind: "fiscal_year_start",
      date: "2026-01-01",
      label: "Fiscal year 2026 begins",
      status: "held",
      receipt: {
        doc: NEWS_2027,
        page: null,
        pageLabel: "news release of April 28, 2026",
        table: "Denver Begins Budget Planning for 2027",
        row: null,
        column: null,
        quote: FY_QUOTE,
      },
    }),
  ];
}

// ---- cycles ----

const NOT_ADOPTED_2027 =
  "No adopted 2027 budget is recorded. The adopted book is not yet posted (the October Draft says its tables will be updated for the Final Adopted 2027 Budget), and the annual appropriation ordinance is on denver.legistar.com, which refuses the workspace (an Akamai 403, robots.txt included). In a letter to City Council dated November 6, 2026, the Mayor wrote that he accepted all five amendments Council made on the Monday before; the amended figures are not printed in any document read.";

const ROBOTS =
  "Earlier books (proposed and adopted, 2021 onward) are linked only from the Budget Book and City Budget Archives pages under denvergov.org's Budget and Management Office, which the site's robots.txt disallows for all user agents; those pages were not requested.";

function cycle2027(ctx: PlaceContext): CycleDraft {
  return {
    cycle: "fy2027",
    cycleLabel: "Fiscal year 2027 (January 1 to December 31, 2027)",
    cadence: "annual",
    events: events2027(ctx),
    snapshots: [snapshotOf(ctx, itemAt(BOOKS, 0)), snapshotOf(ctx, itemAt(BOOKS, 1))],
    notes: [
      "Two versions of the Mayor's proposal: the September Draft submitted on September 10, 2026, and the October Draft posted after the Mayor's October 16 answer to City Council's budget recommendations. Both are proposals; neither is the adopted budget.",
      NOT_ADOPTED_2027,
      ROBOTS,
    ],
  };
}

function cycle2026(ctx: PlaceContext): CycleDraft {
  return {
    cycle: "fy2026",
    cycleLabel: "Fiscal year 2026 (January 1 to December 31, 2026)",
    cadence: "annual",
    events: events2026(ctx),
    snapshots: [snapshotOf(ctx, itemAt(BOOKS, 2))],
    notes: [
      "The Mayor's revised proposal (October Draft), as posted with the Mayor's October 20, 2025 answer to City Council. The September 2025 draft and the adopted 2026 book are linked only from pages denvergov.org's robots.txt disallows, so they are not recorded; the 2026 'Appropriated' columns of the 2027 books are the budget as revised during 2026, not the adopted budget.",
      "The file posted under this name is the fifth version of the document on denvergov.org (its PDF metadata gives November 14, 2025); every page read prints '2026 Proposed Budget - October Draft' and its cover says 'Mayor’s Proposed 2026 Budget October Draft', so it is recorded as the proposal.",
      ROBOTS,
    ],
  };
}

export const DENVER: PlaceBudgetSpec = {
  placeId: "0820000",
  placeName: "Denver",
  fiscalYearStartMonth: 1,
  documents: DOCUMENTS,
  cycles: (ctx) => [cycle2027(ctx), cycle2026(ctx)],
  census: {
    comparisons: [],
    unavailable:
      "Census's latest year for Denver is 2023, and no adopted 2023 budget could be read: the adopted books are linked only from denvergov.org pages that its robots.txt disallows, and the appropriation ordinances are on denver.legistar.com, which refuses the workspace (HTTP 403). The proposed books recorded here are not adopted budgets and are not compared with Census.",
  },
};
