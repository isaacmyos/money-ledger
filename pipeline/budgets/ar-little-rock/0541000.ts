// City of Little Rock, Arkansas (0541000). The fiscal year is the calendar year. The City Manager
// presents the proposed operating budget to the Board of Directors in November or December, the
// Board holds budget workshops and adopts the budget ordinance in December, and the Department of
// Finance publishes the annual operating budget book after adoption.
//
// Sources (littlerock.gov, read with curl; robots.txt disallows only /wp-content/uploads/wpforms/):
// - Annual Operating Budget books, 2022, 2023, 2024 and 2026 (the adopted budgets): the budget
//   expenditures summary by department and fund (2022, 2023), expenditures by fund (2024, 2026),
//   General Fund expenditures by category (2024, 2026), operating revenues by source and fund, and
//   full-time personnel by department (2022 to 2024).
// - The FY26 Budget Presentation (November 25, 2025), the City Manager's proposed 2026 budget:
//   General Fund revenue forecast summary, General Fund expenditures by department and the summary
//   of all budgeted funds. Its "2025 Adopted" columns give the 2025 adopted General Fund, recorded
//   as a restatement because the 2025 book could not be read (below).
// - The City Manager's draft decks for 2023 ("2023 Draft Operating Budget Workshop", December 13,
//   2022) and 2024 ("2024 Draft Operating Budget", November 14, 2023), the proposals: the General
//   Fund revenue forecast summary and General Fund expenditures by department. Their budget-year
//   columns ("<year> DRAFT BUDGET", "<year> Budget") are read through the alias the budgets lead
//   approved (./aliases.ts), recorded as "<deck title>: <header>".
// Read with ./books.ts.
//
// The stage comes from each document's edition: the annual operating budget books are the adopted
// budgets (each book says the budget "was adopted on" its date, and its budget-year columns are
// headed "Adopted"); the budget presentation is the City Manager's proposal (its budget-year
// columns are headed "2026 Proposed Budget", its summary section "2026 Proposed Budget Summary").
//
// Not recorded, and why:
// - FY 2027: neither the City Manager's proposed 2027 budget nor the 2027 budget ordinance was
//   posted on littlerock.gov on 2026-12-12 (the draft budget workshop page lists 2023 to 2026; the
//   WordPress media library holds no 2027 budget document).
// - FY 2025 adopted book (FY-2025-Final-Budget-Packet-03-24-2025-compressed.pdf): on 2026-12-12 the
//   host answered the download with its bot check ("One moment, please...", an HTML page served in
//   place of the PDF). Under the bot-block rule the book is treated as blocked and was not
//   requested again. The 2025 adopted General Fund is recorded from the FY26 Budget Presentation's
//   "2025 Adopted" columns, labeled as a restatement.
// - FY 2025 proposed (reformattedfy25-budget-presentation.pdf): its tables are images; the text
//   layer holds no figures.
// - The draft decks' summaries of all funds (columns "Revenues" and "Expenditures", which name no
//   stage and are outside the approved alias): the 2023 and 2024 proposals record the General Fund.
// - Positions in the 2026 book: its "Full Time Personnel by Department" table heads the budget year
//   "2026 Proposed Budget" inside the adopted book, so it is neither stage's column cleanly.
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent, totalOf } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { bookRow, bookTable, type BookTableSpec } from "./books.ts";
import { recordEntry } from "../../../shared/must.ts";

const FINANCE = "City of Little Rock, Department of Finance";
const TERMS =
  "Public record published by the City of Little Rock on littlerock.gov; no license stated, reused as a public record with attribution";

const BOOK_2022 = "fy2022-adopted-book";
const BOOK_2023 = "fy2023-adopted-book";
const BOOK_2024 = "fy2024-adopted-book";
const BOOK_2026 = "fy2026-adopted-book";
const DECK_2026 = "fy2026-proposed-presentation";
const DRAFT_2023 = "fy2023-draft-deck";
const DRAFT_2024 = "fy2024-draft-deck";

const DOCUMENTS: DocumentSpec[] = [
  {
    id: BOOK_2022,
    title: "City of Little Rock 2022 Annual Operating Budget (adopted budget book)",
    publisher: FINANCE,
    url: "https://www.littlerock.gov/media/17054/2022-annual-operating-budget-city-of-little-rock-arkansas.pdf",
    format: "pdf",
    file: `${BOOK_2022}.pdf`,
    coversYear: 2022,
    terms: TERMS,
  },
  {
    id: BOOK_2023,
    title: "City of Little Rock 2023 Annual Operating Budget (adopted budget book)",
    publisher: FINANCE,
    url: "https://www.littlerock.gov/media/18771/2023-annual-operating-budget-city-of-little-rock-arkansas.pdf",
    format: "pdf",
    file: `${BOOK_2023}.pdf`,
    coversYear: 2023,
    terms: TERMS,
  },
  {
    id: BOOK_2024,
    title: "City of Little Rock 2024 Annual Operating Budget (adopted budget book)",
    publisher: FINANCE,
    url: "https://www.littlerock.gov/media/21796/2024-city-of-little-rock-budget-book_gfoa.pdf",
    format: "pdf",
    file: `${BOOK_2024}.pdf`,
    coversYear: 2024,
    terms: TERMS,
  },
  {
    id: BOOK_2026,
    title:
      "City of Little Rock 2026 Operating Budget (adopted budget book, corrected final, February 19, 2026)",
    publisher: FINANCE,
    url: "https://littlerock.gov/wp-content/uploads/2026-Budget-pdf-2-19-2026-Corrected-Final.pdf",
    format: "pdf",
    file: `${BOOK_2026}.pdf`,
    coversYear: 2026,
    terms: TERMS,
  },
  {
    id: DECK_2026,
    title:
      "FY26 Budget Presentation: the City Manager's 2026 Proposed Budget, presented to the Board of Directors on November 25, 2025",
    publisher: "City of Little Rock, City Manager and Department of Finance",
    url: "https://littlerock.gov/wp-content/uploads/FY26-Budget-Presentation-112525.pdf",
    format: "pdf",
    file: `${DECK_2026}.pdf`,
    coversYear: 2026,
    terms: TERMS,
  },
  {
    id: DRAFT_2023,
    title: "2023 Draft Operating Budget Workshop (December 13, 2022)",
    publisher: "City of Little Rock, City Manager and Department of Finance",
    url: "https://www.littlerock.gov/media/18201/2023-draft-budget-workshop-121322.pdf",
    format: "pdf",
    file: `${DRAFT_2023}.pdf`,
    coversYear: 2023,
    terms: TERMS,
  },
  {
    id: DRAFT_2024,
    title: "2024 Draft Operating Budget (November 14, 2023)",
    publisher: "City of Little Rock, City Manager and Department of Finance",
    url: "https://www.littlerock.gov/media/19951/2024-draft-11092023.pdf",
    format: "pdf",
    file: `${DRAFT_2024}.pdf`,
    coversYear: 2024,
    terms: TERMS,
  },
];

// ---- names ----

/** Renames, keyed by the tidied name: one department, fund or source printed two ways. */
const ALIASES: Readonly<Record<string, string>> = {
  "Zoo **": "Zoo",
  "Zoo ***": "Zoo",
  "Fire **": "Fire",
  "911 Emergency Communications ***": "911 Emergency Communications",
  "911 Emergency Communications ****": "911 Emergency Communications",
  "911 Operations": "911 Emergency Communications",
  "Emergency Communications": "911 Emergency Communications",
  "Property Taxes *": "Property Taxes",
  "Intergovernmental *": "Intergovernmental",
  "Planning Development": "Planning and Development",
  Planning: "Planning and Development",
  Rivermarket: "River Market",
  "District Crt-1st Div Criminal": "District Court First Division",
  "District Crt-2nd Div Traffic": "District Court Second Division",
  "District Crt-3rd Div Environ": "District Court Third Division",
  "Housing and Neighborhood Progs": "Housing and Neighborhood Programs",
  "Public Works General Fund": "Public Works",
  "Public Works - General": "Public Works",
  "Jim Dailey Fitness and Aquatics": "Jim Dailey Fitness and Aquatic Center",
  "Jim Dailey Fitness Center": "Jim Dailey Fitness and Aquatic Center",
  "Executive Administrative": "Executive Administration",
  "Transfers in": "Transfers In",
  "First District Court - Criminal": "District Court First Division",
  "Second District Court - Traffic": "District Court Second Division",
  "Third District Court - Environ.": "District Court Third Division",
  RiverMarket: "River Market",
  Fitness: "Jim Dailey Fitness and Aquatic Center",
  "Investment income": "Investment Income",
};

/** For tables by fund: the books and the presentation name the six operating funds differently. */
const FUND_ALIASES: Readonly<Record<string, string>> = {
  ...ALIASES,
  "Public Works Street Fund": "Street Fund",
  Street: "Street Fund",
  "Fleet Services": "Fleet Fund",
  "Vehicle Storage Facility": "Vehicle Storage Fund",
  "Pub Works-Waste Disposal Fund": "Waste Disposal Fund",
  "Waste Disposal": "Waste Disposal Fund",
  "Rivermarket Garage Fund": "Parking Garage Fund",
  "Parking Garages": "Parking Garage Fund",
};

// ---- bases ----

const SPENDING_ALL =
  "The Basic Operating Budget the Board adopts: the General Fund (with its transfers out) and the five other budgeted operating funds (Street, Fleet Services, Vehicle Storage Facility, Waste Disposal, Parking Garages). Transfers between these funds and Fleet Services' charges to the other funds are counted twice. Grant, capital project, debt service, special project and fiduciary funds, which the City does not budget annually, are outside it";
const SPENDING_GENERAL =
  "General Fund appropriations, including transfers out (special projects, the transfer to the Street Fund and the contingency) and net of the budgeted vacancy savings";
const SPENDING_OTHER =
  "The five budgeted operating funds other than the General Fund (Street, Fleet Services, Vehicle Storage Facility, Waste Disposal, Parking Garages)";
const REVENUE_ALL =
  "Budgeted revenue estimate of all budgeted operating funds (the General Fund and the five other operating funds), including transfers in; the budget's estimate, not collections";
const REVENUE_GENERAL =
  "Budgeted revenue estimate of the General Fund, including transfers in; the budget's estimate, not collections";
const REVENUE_OTHER =
  "Budgeted revenue estimate of the five budgeted operating funds other than the General Fund, including transfers in";
const POSITIONS_ALL =
  "Full-time positions authorized in the budget, all budgeted operating funds (the book counts each as one FTE; part-time positions are not included)";
const POSITIONS_GENERAL =
  "Full-time positions authorized in the budget in the General Fund, including special project and grant positions the book counts there";
const POSITIONS_OTHER =
  "Full-time positions authorized in the budget in the operating funds other than the General Fund";

const money = { precision: 1, aliases: ALIASES } as const;
const fte = { precision: 0.01, aliases: ALIASES } as const;
const funds = { precision: 1, aliases: FUND_ALIASES } as const;

// ---- the 2022 and 2023 books: one layout ----

interface ClassicBook {
  doc: string;
  year: number;
  /** "2023 OPERATING & OTHER BUDGET EXPENDITURES SUMMARY" */
  expenditures: number;
  /** "2023 OPERATING REVENUES" */
  revenues: number;
  /** "FULL TIME PERSONNEL BUDGET SUMMARY" */
  personnel: number;
  /** How many figures the personnel table prints per row. */
  personnelColumns: number;
  /** The book's printed page number (folio) of each PDF page read. */
  folios: Record<number, number>;
}

const CLASSIC: Record<number, ClassicBook> = {
  2022: {
    doc: BOOK_2022,
    year: 2022,
    expenditures: 111,
    revenues: 82,
    personnel: 120,
    personnelColumns: 4,
    folios: { 82: 76, 111: 104, 120: 113 },
  },
  2023: {
    doc: BOOK_2023,
    year: 2023,
    expenditures: 117,
    revenues: 87,
    personnel: 126,
    personnelColumns: 4,
    folios: { 87: 81, 117: 110, 126: 119 },
  },
};

const EXPENDITURES_HEADER =
  /^GENERAL FUND\s+ACTUAL\s+ADOPTED\s+AMENDED \*\s+ADOPTED\s+DIFF\s+CHANGE\s*$/;
const REVENUES_HEADER = /^REVENUES:\s+ACTUAL\s+ADOPTED\s+AMENDED\s+ADOPTED\s+DIFF\s+CHANGE\s*$/;

function classicSnapshot(ctx: PlaceContext, b: ClassicBook): BudgetSnapshot {
  const y = b.year;
  const folio = (p: number) => {
    const n = b.folios[p];
    if (n === undefined) throw new Error(`${b.doc}: no folio recorded for page ${p}`);
    return n;
  };
  const page = (p: number, start: RegExp) => [
    { page: p, pageLabel: `printed page ${folio(p)}`, start },
  ];
  const adopted = `${y} ADOPTED`;
  const expTitle = `${y} Operating & Other Budget Expenditures Summary`;
  const expBase = {
    ...money,
    doc: b.doc,
    page: b.expenditures,
    pageLabel: `printed page ${folio(b.expenditures)}`,
    pages: page(b.expenditures, EXPENDITURES_HEADER),
    columns: 6,
    column: 3,
    columnLabel: adopted,
    measure: "spending" as const,
    dimension: "department" as const,
  };
  const subtotals = /^\s*(Sub-total|TRANSFERS OUT\/OTHER EXPENSES)/;
  const gfSpec: BookTableSpec = {
    ...expBase,
    id: "spending-general-fund-by-department",
    scope: "general_fund",
    basisKey: "general-fund",
    title: `${expTitle} (General Fund)`,
    end: /^TOTAL GENERAL FUND$/,
    skip: subtotals,
  };
  const allSpec: BookTableSpec = {
    ...expBase,
    id: "spending-all-funds-by-department",
    scope: "all_funds",
    basisKey: "basic-operating",
    title: expTitle,
    end: /^TOTAL ALL FUNDS$/,
    skip: /^\s*(Sub-total|TRANSFERS OUT\/OTHER EXPENSES|TOTAL GENERAL FUND|OTHER FUNDS\s*$)/,
  };
  const gf = bookTable(ctx, gfSpec);
  const all = bookTable(ctx, allSpec);
  const otherSpending = bookRow(
    ctx,
    allSpec,
    /^Sub-total Other Operating Funds$/,
    /^\s*(TRANSFERS OUT\/OTHER EXPENSES|OTHER FUNDS\s*$)/,
  );

  const revTitle = `${y} Operating Revenues`;
  const revBase = {
    ...money,
    doc: b.doc,
    page: b.revenues,
    pageLabel: `printed page ${folio(b.revenues)}`,
    columns: 6,
    column: 3,
    columnLabel: adopted,
    measure: "revenue" as const,
    dimension: "source" as const,
  };
  const revGf = bookTable(ctx, {
    ...revBase,
    id: "revenue-general-fund-by-source",
    scope: "general_fund",
    basisKey: "general-fund-revenue",
    title: `Budgeted revenue estimate (${revTitle}, General Fund)`,
    pages: page(b.revenues, REVENUES_HEADER),
    end: /^Total General Fund$/,
  });
  const revOtherSpec: BookTableSpec = {
    ...revBase,
    ...funds,
    id: "revenue-other-funds-by-fund",
    scope: "non_general_fund",
    dimension: "fund",
    basisKey: "budgeted-funds-revenue",
    title: `Budgeted revenue estimate (${revTitle}, Other Budgeted Funds)`,
    pages: page(b.revenues, /^Other Budgeted Funds\s*$/),
    end: /^Total Other Budgeted Funds$/,
  };
  const revOther = bookTable(ctx, revOtherSpec);
  const revAll = bookRow(
    ctx,
    {
      ...revOtherSpec,
      title: `Budgeted revenue estimate (${revTitle})`,
      end: /^Total All Budgeted Funds$/,
    },
    /^Total All Budgeted Funds$/,
  );

  const posTitle = "Full Time Personnel Budget Summary";
  const posBase = {
    ...fte,
    doc: b.doc,
    page: b.personnel,
    pageLabel: `printed page ${folio(b.personnel)}`,
    pages: page(b.personnel, /^\s*General Fund\s*$/),
    columns: b.personnelColumns,
    column: b.personnelColumns - 1,
    columnLabel: `${y} Adopted Budget`,
    measure: "positions" as const,
    dimension: "department" as const,
  };
  const posGf = bookTable(ctx, {
    ...posBase,
    id: "positions-general-fund-by-department",
    scope: "general_fund",
    basisKey: "full-time-positions",
    title: `${posTitle} (General Fund)`,
    end: /^Subtotal General Fund$/,
  });
  const posAllSpec: BookTableSpec = {
    ...posBase,
    id: "positions-all-funds-by-department",
    scope: "all_funds",
    basisKey: "full-time-positions",
    title: posTitle,
    end: /^Total Personnel$/,
    skip: /^\s*(Subtotal (General|Other) Funds?|Other Funds\s*$)/,
  };
  const posAll = bookTable(ctx, posAllSpec);
  const posOther = bookRow(ctx, posAllSpec, /^Subtotal Other Funds$/, /^\s*Other Funds\s*$/);

  const tables: BudgetTable[] = [all, gf, revGf, revOther, posAll, posGf];
  const totals: BudgetTotal[] = [
    totalOf(all, SPENDING_ALL),
    totalOf(gf, SPENDING_GENERAL),
    {
      measure: "spending",
      scope: "non_general_fund",
      basisKey: "basic-operating",
      basis: SPENDING_OTHER,
      value: otherSpending,
    },
    totalOf(revGf, REVENUE_GENERAL),
    {
      measure: "revenue",
      scope: "all_funds",
      basisKey: "budgeted-funds-revenue",
      basis: REVENUE_ALL,
      value: revAll,
    },
    totalOf(revOther, REVENUE_OTHER),
    totalOf(posAll, POSITIONS_ALL),
    totalOf(posGf, POSITIONS_GENERAL),
    {
      measure: "positions",
      scope: "non_general_fund",
      basisKey: "full-time-positions",
      basis: POSITIONS_OTHER,
      value: posOther,
    },
  ];
  return {
    id: `fy${y}-adopted`,
    fiscalYear: y,
    stage: "adopted",
    stageLabel: "Adopted Budget",
    role: "budget_year",
    columnLabel: adopted,
    totals,
    tables,
    notes: [
      `Figures are the ${y} adopted budget as printed in the City's ${y} Annual Operating Budget book (columns headed "${y} ADOPTED" and "${y} Adopted Budget").`,
      "The all-funds table lists the General Fund's departments and transfers out, then the five other budgeted operating funds, each as one line; the book's 'Vacancy Savings' line is a negative appropriation (savings expected from vacant positions).",
      "Revenue is the budget's revenue estimate, not money collected. The General Fund's budgeted revenue equals its appropriations because the budget is balanced.",
    ],
  };
}

// ---- the 2024 book ----

function snapshot2024(ctx: PlaceContext): BudgetSnapshot {
  const doc = BOOK_2024;
  const at = (page: number, start: RegExp) => ({
    page,
    pageLabel: `printed page ${page}`,
    start,
  });
  const all = bookTable(ctx, {
    ...funds,
    doc,
    page: 58,
    pageLabel: "printed page 58",
    pages: [at(58, /^Name\s+FY2022 Actual\s+FY2023 Amended\s+FY2024 Adopted\s*$/)],
    id: "spending-all-funds-by-fund",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: "basic-operating",
    title: "Expenditures by Fund",
    end: /^Total:$/,
    columns: 3,
    column: 2,
    columnLabel: "FY2024 Adopted",
  });
  const gf = bookTable(ctx, {
    ...money,
    doc,
    page: 59,
    pageLabel: "printed page 59",
    pages: [at(59, /^\s*Expenditures\s*$/)],
    id: "spending-general-fund-by-category",
    measure: "spending",
    scope: "general_fund",
    dimension: "category",
    basisKey: "general-fund",
    title: "General Fund Fund Balance Summary (Expenditures)",
    end: /^Total Expenditures:$/,
    columns: 3,
    column: 2,
    columnLabel: "FY2024 Adopted",
  });
  const revBase = {
    ...money,
    doc,
    page: 73,
    pageLabel: "printed page 73",
    measure: "revenue" as const,
    columns: 6,
    column: 3,
    columnLabel: "2024 ADOPTED",
  };
  const revGf = bookTable(ctx, {
    ...revBase,
    pages: [at(73, REVENUES_HEADER)],
    id: "revenue-general-fund-by-source",
    scope: "general_fund",
    dimension: "source",
    basisKey: "general-fund-revenue",
    title: "Budgeted revenue estimate (Revenues by Source, General Fund)",
    end: /^Total General Fund$/,
    // The row prints no figure in any year, only "N/A" in the percent column.
    skip: /^\s*Carryover from Prior Year\s+(N\/A|-)\s*$/,
  });
  const revOtherSpec: BookTableSpec = {
    ...revBase,
    ...funds,
    pages: [at(73, /^Other Budgeted Funds\s*$/)],
    id: "revenue-other-funds-by-fund",
    scope: "non_general_fund",
    dimension: "fund",
    basisKey: "budgeted-funds-revenue",
    title: "Budgeted revenue estimate (Revenues by Source, Other Budgeted Funds)",
    end: /^Total Other Budgeted Funds$/,
  };
  const revOther = bookTable(ctx, revOtherSpec);
  const revAll = bookRow(
    ctx,
    {
      ...revOtherSpec,
      title: "Budgeted revenue estimate (Revenues by Source)",
      end: /^Total All Budgeted Funds$/,
    },
    /^Total All Budgeted Funds$/,
  );
  const posBase = {
    ...fte,
    doc,
    page: 139,
    pageLabel: "printed page 139",
    pages: [at(139, /^\s*General Fund\s*$/)],
    measure: "positions" as const,
    dimension: "department" as const,
    columns: 3,
    column: 2,
    columnLabel: "2024 Adopted Budget",
  };
  const posGf = bookTable(ctx, {
    ...posBase,
    id: "positions-general-fund-by-department",
    scope: "general_fund",
    basisKey: "full-time-positions",
    title: "Full Time Personnel by Department (General Fund)",
    end: /^Subtotal General Fund$/,
  });
  const posAllSpec: BookTableSpec = {
    ...posBase,
    id: "positions-all-funds-by-department",
    scope: "all_funds",
    basisKey: "full-time-positions",
    title: "Full Time Personnel by Department",
    end: /^Total Personnel$/,
    skip: /^\s*(Subtotal (General|Other) Funds?|Other Funds\s*$)/,
  };
  const posAll = bookTable(ctx, posAllSpec);
  const posOther = bookRow(ctx, posAllSpec, /^Subtotal Other Funds$/, /^\s*Other Funds\s*$/);
  return {
    id: "fy2024-adopted",
    fiscalYear: 2024,
    stage: "adopted",
    stageLabel: "Adopted Budget",
    role: "budget_year",
    columnLabel: "FY2024 Adopted",
    totals: [
      totalOf(all, SPENDING_ALL),
      totalOf(gf, SPENDING_GENERAL),
      totalOf(revGf, REVENUE_GENERAL),
      {
        measure: "revenue",
        scope: "all_funds",
        basisKey: "budgeted-funds-revenue",
        basis: REVENUE_ALL,
        value: revAll,
      },
      totalOf(revOther, REVENUE_OTHER),
      totalOf(posAll, POSITIONS_ALL),
      totalOf(posGf, POSITIONS_GENERAL),
      {
        measure: "positions",
        scope: "non_general_fund",
        basisKey: "full-time-positions",
        basis: POSITIONS_OTHER,
        value: posOther,
      },
    ],
    tables: [all, gf, revGf, revOther, posAll, posGf],
    notes: [
      "Figures are the 2024 adopted budget as printed in the City's 2024 Annual Operating Budget book. The 2024 book prints no single table of expenditures by department for all funds; spending is recorded by fund (the Vehicle Storage Facility, Waste Disposal and Parking Garage funds as one line, 'Enterprise Funds', as the book prints them) and the General Fund by category.",
      "Revenue is the budget's revenue estimate, not money collected.",
    ],
  };
}

// ---- the 2026 book ----

const FOOTER_2026 = /Operating Budget \| City of Little Rock/;

function snapshot2026Adopted(ctx: PlaceContext): BudgetSnapshot {
  const doc = BOOK_2026;
  const label = (p: number) => `printed page ${p - 1}`;
  const at = (page: number, start: RegExp) => ({ page, pageLabel: label(page), start });
  const BY_FUND_HEADER = /^Category\s+FY 2024 Actual\s+FY 2025 Amended\s+FY 2026 Adopted\s*$/;
  const SUMMARY_HEADER = /^Category\s+FY 2024 Actual\s+FY 2026 Adopt\s*$/;
  const all = bookTable(ctx, {
    ...funds,
    doc,
    page: 66,
    pageLabel: label(66),
    pages: [at(66, BY_FUND_HEADER)],
    id: "spending-all-funds-by-fund",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: "basic-operating",
    title: "Operating Fund Budget: Expenditures by Fund",
    end: /^Total Expenditures$/,
    columns: 3,
    column: 2,
    columnLabel: "FY 2026 Adopted",
  });
  const summaryBase = {
    ...money,
    measure: "spending" as const,
    dimension: "category" as const,
    end: /^Total Expenditures$/,
    columns: 3,
    column: 2,
    columnLabel: "FY 2026 Adopt",
    skip: new RegExp(`${FOOTER_2026.source}|^\\s+Amended\\s*$`),
  };
  const allByCategory = bookTable(ctx, {
    ...summaryBase,
    doc,
    page: 63,
    pageLabel: label(63),
    pages: [at(63, /^\s*Expenditures\s*$/), at(64, SUMMARY_HEADER)],
    id: "spending-all-funds-by-category",
    scope: "all_funds",
    basisKey: "basic-operating",
    title: "Operating Fund Budget: Comprehensive Fund Summary (Expenditures)",
  });
  const gf = bookTable(ctx, {
    ...summaryBase,
    doc,
    page: 67,
    pageLabel: label(67),
    pages: [at(67, /^\s*Expenditures\s*$/), at(68, SUMMARY_HEADER)],
    id: "spending-general-fund-by-category",
    scope: "general_fund",
    basisKey: "general-fund",
    title: "General Fund: Comprehensive Fund Summary (Expenditures)",
  });
  const revGf = bookTable(ctx, {
    ...money,
    doc,
    page: 69,
    pageLabel: label(69),
    pages: [
      at(69, /^Category\s+FY 2024 Actual\s+FY 2025 Amended\s+FY 2026 Adopted\s+vs\. FY 2026\s*$/),
    ],
    id: "revenue-general-fund-by-source",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: "general-fund-revenue",
    title: "Budgeted revenue estimate (General Fund: Revenues by Source)",
    end: /^Total Revenues$/,
    skip: /^\s+(Adopted \(%|Change\))\s*$/,
    columns: 4,
    column: 2,
    columnLabel: "FY 2026 Adopted",
  });
  const revAll = bookTable(ctx, {
    ...funds,
    doc,
    page: 64,
    pageLabel: label(64),
    pages: [at(64, BY_FUND_HEADER)],
    id: "revenue-all-funds-by-fund",
    measure: "revenue",
    scope: "all_funds",
    dimension: "fund",
    basisKey: "budgeted-funds-revenue",
    title: "Budgeted revenue estimate (Operating Fund Budget: Revenues by Fund)",
    end: /^Total Revenues$/,
    columns: 3,
    column: 2,
    columnLabel: "FY 2026 Adopted",
  });
  return {
    id: "fy2026-adopted",
    fiscalYear: 2026,
    stage: "adopted",
    stageLabel: "Adopted Budget",
    role: "budget_year",
    columnLabel: "FY 2026 Adopted",
    totals: [
      totalOf(all, SPENDING_ALL),
      totalOf(gf, SPENDING_GENERAL),
      totalOf(revGf, REVENUE_GENERAL),
      totalOf(revAll, REVENUE_ALL),
    ],
    tables: [all, allByCategory, gf, revGf, revAll],
    notes: [
      "Figures are the 2026 adopted budget as printed in the City's 2026 Operating Budget book (corrected final edition of February 19, 2026). Its comprehensive fund summaries head the budget year 'FY 2026 Adopt' (the header is cut short in the book); its other tables 'FY 2026 Adopted'.",
      "The 2026 book prints no table of expenditures by department with a total (only a chart), so spending is recorded by fund and by category.",
      "Positions are not recorded for 2026: the book's 'Full Time Personnel by Department' table heads the budget year '2026 Proposed Budget'. The book's text gives 2,265 full-time authorized personnel.",
      "Revenue is the budget's revenue estimate, not money collected.",
    ],
  };
}

// ---- the FY26 Budget Presentation ----

const DECK_HEADERS = {
  revenue: /^\s*Actual\s+Adopted\s+Forecast\s+Budget\s+2025 to 2026\s+Change\s*$/,
  departments: /^\s*Expenditures\s+Actual\s+Adopted\s+YTD\s+Budget\s+to 2026 Proposed\s+Change\s*$/,
  summary: /^\s*Revenues\s+Expenditures\s+Net Income\s*$/,
};

function deckTables(ctx: PlaceContext, column: number, columnLabel: string) {
  const doc = DECK_2026;
  const slide = (page: number, start: RegExp) => ({ page, pageLabel: `slide ${page}`, start });
  const gfByDepartment = bookTable(ctx, {
    ...money,
    doc,
    page: 53,
    pageLabel: "slide 53",
    pages: [slide(53, DECK_HEADERS.departments), slide(54, DECK_HEADERS.departments)],
    id: "spending-general-fund-by-department",
    measure: "spending",
    scope: "general_fund",
    dimension: "department",
    basisKey: "general-fund",
    title: "General Fund – Expenditures by Department, Fiscal Years 2024 - 2026",
    end: /^Total Expenditures$/,
    columns: 6,
    column,
    columnLabel,
    rowNumbers: true,
  });
  const gfRevenue = bookTable(ctx, {
    ...money,
    doc,
    page: 17,
    pageLabel: "slide 17",
    pages: [slide(17, DECK_HEADERS.revenue)],
    id: "revenue-general-fund-by-source",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: "general-fund-revenue",
    title: "Budgeted revenue estimate (General Fund Revenue Forecast Summary)",
    end: /^Total General Fund Revenues$/,
    columns: 6,
    column,
    columnLabel,
    rowNumbers: true,
  });
  return { gfByDepartment, gfRevenue };
}

function snapshot2026Proposed(ctx: PlaceContext): BudgetSnapshot {
  const { gfByDepartment, gfRevenue } = deckTables(ctx, 3, "2026 Proposed Budget");
  const summary = {
    ...funds,
    doc: DECK_2026,
    page: 71,
    pageLabel: "slide 71",
    pages: [{ page: 71, pageLabel: "slide 71", start: DECK_HEADERS.summary }],
    dimension: "fund" as const,
    scope: "all_funds" as const,
    title: "2026 Proposed Budget Summary: Summary – All Funds",
    end: /^Total - All Budgeted Funds$/,
    columns: 3,
    rowNumbers: true,
  };
  const all = bookTable(ctx, {
    ...summary,
    id: "spending-all-funds-by-fund",
    measure: "spending",
    basisKey: "basic-operating",
    column: 1,
    columnLabel: "Expenditures",
  });
  const allRevenue = bookTable(ctx, {
    ...summary,
    id: "revenue-all-funds-by-fund",
    measure: "revenue",
    basisKey: "budgeted-funds-revenue",
    title: `Budgeted revenue estimate (${summary.title})`,
    column: 0,
    columnLabel: "Revenues",
  });
  return {
    id: "fy2026-proposed",
    fiscalYear: 2026,
    stage: "proposed",
    stageLabel: "City Manager's Proposed Budget",
    role: "budget_year",
    columnLabel: "2026 Proposed Budget",
    totals: [
      totalOf(all, SPENDING_ALL),
      totalOf(gfByDepartment, SPENDING_GENERAL),
      totalOf(gfRevenue, REVENUE_GENERAL),
      totalOf(allRevenue, REVENUE_ALL),
    ],
    tables: [all, gfByDepartment, gfRevenue, allRevenue],
    notes: [
      "Figures are the City Manager's proposed 2026 budget as presented to the Board of Directors on November 25, 2025 (FY26 Budget Presentation). The summary of all budgeted funds (slide 71) heads its columns 'Revenues' and 'Expenditures' under the section '2026 Proposed Budget Summary'.",
      "The proposed totals equal the adopted ones: General Fund expenditures of $271,999,104 and expenditures of all budgeted funds of $348,698,992 in both.",
      "Revenue is the budget's revenue estimate, not money collected.",
    ],
  };
}

function snapshot2025Restated(ctx: PlaceContext): BudgetSnapshot {
  const { gfByDepartment, gfRevenue } = deckTables(ctx, 1, "2025 Adopted");
  return {
    id: "fy2025-adopted",
    fiscalYear: 2025,
    stage: "adopted",
    stageLabel: "Adopted 2025, as restated in the FY26 Budget Presentation",
    role: "prior_year_restated",
    columnLabel: "2025 Adopted",
    totals: [totalOf(gfByDepartment, SPENDING_GENERAL), totalOf(gfRevenue, REVENUE_GENERAL)],
    tables: [gfByDepartment, gfRevenue],
    notes: [
      "Adopted 2025, as restated in the FY26 Budget Presentation (November 25, 2025), its '2025 Adopted' columns. The City's own 2025 budget book (FY 2025 Final Budget Packet) could not be read: littlerock.gov answered the download with a bot check on 2026-12-12, and the book was not requested again.",
      "General Fund only: the presentation restates the 2025 adopted budget for the General Fund, not a total of all funds.",
      "Revenue is the budget's revenue estimate, not money collected.",
    ],
  };
}

// ---- the City Manager's draft decks (2023, 2024) ----

interface DraftDeck {
  doc: string;
  year: number;
  /** The deck's title as its cover prints it. */
  edition: string;
  date: string;
  revenueSlide: number;
  departmentSlides: [number, number];
}

const DRAFTS: Record<number, DraftDeck> = {
  2023: {
    doc: DRAFT_2023,
    year: 2023,
    edition: "2023 Draft Operating Budget Workshop",
    date: "December 13, 2022",
    revenueSlide: 8,
    departmentSlides: [47, 48],
  },
  2024: {
    doc: DRAFT_2024,
    year: 2024,
    edition: "2024 Draft Operating Budget",
    date: "November 14, 2023",
    revenueSlide: 8,
    departmentSlides: [46, 47],
  },
};

function draftSnapshot(ctx: PlaceContext, d: DraftDeck): BudgetSnapshot {
  const slide = (page: number, start: RegExp) => ({ page, pageLabel: `slide ${page}`, start });
  const revenueColumn = `${d.edition}: ${d.year} DRAFT BUDGET`;
  const departmentColumn = `${d.edition}: ${d.year} Budget`;
  const departmentHeader =
    /^\s*Actual\s+Original Budget\s+Amended\s+Budget\s+\d{4} to \d{4}\s+\d{4} Orig\.\s*$/;
  const [first, second] = d.departmentSlides;
  const gf = bookTable(ctx, {
    ...money,
    doc: d.doc,
    page: first,
    pageLabel: `slide ${first}`,
    pages: [slide(first, departmentHeader), slide(second, departmentHeader)],
    id: "spending-general-fund-by-department",
    measure: "spending",
    scope: "general_fund",
    dimension: "department",
    basisKey: "general-fund",
    title: `General Fund - Expenditures by Department, Fiscal Years ${d.year - 2} - ${d.year}`,
    end: /^Total Expenditures$/,
    columns: 6,
    column: 3,
    columnLabel: departmentColumn,
    rowNumbers: true,
    wrapAfter: true,
    // "15 Parks:" heads the parks departments and prints no figures; the slide number stands alone.
    skip: /^\s*(Parks:|\d{1,3})\s*$/,
  });
  const revenue = bookTable(ctx, {
    ...money,
    doc: d.doc,
    page: d.revenueSlide,
    pageLabel: `slide ${d.revenueSlide}`,
    pages: [
      slide(
        d.revenueSlide,
        /^\s*REVENUES\s+ACTUAL\s+ORIG BUDGET\s+AMENDED\s+BUDGET\s+CHANGE\s+CHANGE\s*$/,
      ),
    ],
    id: "revenue-general-fund-by-source",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: "general-fund-revenue",
    title: "Budgeted revenue estimate (General Fund Revenue Forecast Summary)",
    end: /^Total General Fund Revenues$/,
    columns: 6,
    column: 3,
    columnLabel: revenueColumn,
    rowNumbers: true,
  });
  return {
    id: `fy${d.year}-proposed`,
    fiscalYear: d.year,
    stage: "proposed",
    stageLabel: `City Manager's draft budget (${d.edition}, ${d.date})`,
    role: "budget_year",
    columnLabel: departmentColumn,
    totals: [totalOf(gf, SPENDING_GENERAL), totalOf(revenue, REVENUE_GENERAL)],
    tables: [gf, revenue],
    notes: [
      `Figures are the City Manager's draft ${d.year} budget as presented to the Board of Directors in the ${d.edition} deck (${d.date}), before the Board adopted the budget. The deck calls it a draft; it is the proposal the Board acts on.`,
      "General Fund only: the deck's summary of all budgeted funds heads its columns 'Revenues' and 'Expenditures', which name no stage, so it is not recorded.",
      "Revenue is the budget's revenue estimate, not money collected.",
    ],
  };
}

function draftReleased(ctx: PlaceContext, d: DraftDeck, iso: string): BudgetEvent {
  return quotedEvent(ctx, {
    kind: "proposed_released",
    date: iso,
    label: `The City Manager presents the ${d.edition} to the Board of Directors`,
    status: "held",
    receipt: {
      doc: d.doc,
      page: 1,
      pageLabel: "slide 1",
      table: "Cover",
      row: null,
      column: null,
      quote: `City of Little Rock ${d.edition} ${d.date}`,
    },
  });
}

// ---- events ----

function bookEvent(
  ctx: PlaceContext,
  doc: string,
  page: number,
  pageLabel: string,
  event: { kind: BudgetEvent["kind"]; date: string; label: string; quote: string; table: string },
): BudgetEvent {
  return quotedEvent(ctx, {
    kind: event.kind,
    date: event.date,
    label: event.label,
    status: "held",
    receipt: {
      doc,
      page,
      pageLabel,
      table: event.table,
      row: null,
      column: null,
      quote: event.quote,
    },
  });
}

const FY_QUOTE =
  "Each year, the City establishes a budget for operations in the coming fiscal year, January 1 to December 31.";

function fiscalYearStart(
  ctx: PlaceContext,
  doc: string,
  page: number,
  pageLabel: string,
  year: number,
) {
  return bookEvent(ctx, doc, page, pageLabel, {
    kind: "fiscal_year_start",
    date: `${year}-01-01`,
    label: `Fiscal year ${year} begins`,
    quote: FY_QUOTE,
    table: "How to Use the Budget Document",
  });
}

// ---- cycles ----

function cycle(
  year: number,
  events: BudgetEvent[],
  snapshots: BudgetSnapshot[],
  notes: string[] = [],
): CycleDraft {
  return {
    cycle: `fy${year}`,
    cycleLabel: `Fiscal year ${year} (January 1 to December 31, ${year})`,
    cadence: "annual",
    events,
    snapshots,
    notes,
  };
}

function cycle2022(ctx: PlaceContext): CycleDraft {
  const doc = BOOK_2022;
  return cycle(
    2022,
    [
      bookEvent(ctx, doc, 27, "printed page 25", {
        kind: "proposed_released",
        date: "2021-11-09",
        label: "The proposed 2022 operating budget is presented to the Board of Directors",
        quote:
          "The 2022 Annual Operating Budget was presented to the Board of Directors on November 9, 2021",
        table: "Budget Message",
      }),
      bookEvent(ctx, doc, 28, "printed page 26", {
        kind: "adopted",
        date: "2021-12-21",
        label: "The Board of Directors adopts the 2022 operating budget",
        quote:
          "The 2022 Annual Operating Budget was adopted on December 21, 2021, with expenditures totaling $287,541,393.",
        table: "Budget Message",
      }),
      fiscalYearStart(ctx, doc, 15, "printed page 13", 2022),
    ],
    [classicSnapshot(ctx, recordEntry(CLASSIC, 2022))],
    [
      "No proposed budget document for 2022 is posted. The book says staff presented an added salary adjustment to the Board on November 16, 2021, and that there were no other changes requested from the proposed to the adopted budget.",
    ],
  );
}

function cycle2023(ctx: PlaceContext): CycleDraft {
  const doc = BOOK_2023;
  return cycle(
    2023,
    [
      bookEvent(ctx, doc, 28, "printed page 26", {
        kind: "proposed_released",
        date: "2022-12-13",
        label: "The proposed 2023 operating budget is presented to the Board of Directors",
        quote:
          "The 2023 Annual Operating Budget was presented to the Board of Directors on December 13, 2022",
        table: "Budget Message",
      }),
      bookEvent(ctx, doc, 28, "printed page 26", {
        kind: "adopted",
        date: "2022-12-20",
        label: "The Board of Directors adopts the 2023 operating budget",
        quote:
          "The 2023 Annual Operating Budget was adopted on December 20, 2022, with expenditures totaling $313,031,049.",
        table: "Budget Message",
      }),
      fiscalYearStart(ctx, doc, 15, "printed page 13", 2023),
    ],
    [
      draftSnapshot(ctx, recordEntry(DRAFTS, 2023)),
      classicSnapshot(ctx, recordEntry(CLASSIC, 2023)),
    ],
    [
      "The proposal is the City Manager's 2023 Draft Operating Budget Workshop deck of December 13, 2022 (General Fund only). The book says the Board then raised Fire salary adjustments and, to balance, reduced the grant match and a special project allocation.",
    ],
  );
}

function cycle2024(ctx: PlaceContext): CycleDraft {
  const doc = BOOK_2024;
  return cycle(
    2024,
    [
      draftReleased(ctx, recordEntry(DRAFTS, 2024), "2023-11-14"),
      bookEvent(ctx, doc, 28, "printed page 28", {
        kind: "proposed_released",
        date: "2023-12-05",
        label: "The 2024 operating budget is presented to the Board of Directors",
        quote:
          "The 2024 Annual Operating Budget was presented to the Board of Directors on December 5, 2023.",
        table: "Budget Message",
      }),
      bookEvent(ctx, doc, 177, "printed page 177", {
        kind: "adopted",
        date: "2023-12-05",
        label: "The Board of Directors adopts the 2024 operating budget",
        quote: "2024 Budget adopted by the Board of Directors on December 5, 2023",
        table: "Finance",
      }),
      fiscalYearStart(ctx, doc, 15, "printed page 15", 2024),
    ],
    [draftSnapshot(ctx, recordEntry(DRAFTS, 2024)), snapshot2024(ctx)],
    [
      "The proposal is the City Manager's 2024 Draft Operating Budget deck of November 14, 2023 (General Fund only).",
    ],
  );
}

function cycle2025(ctx: PlaceContext): CycleDraft {
  return cycle(
    2025,
    [fiscalYearStart(ctx, BOOK_2026, 21, "printed page 20", 2025)],
    [snapshot2025Restated(ctx)],
    [
      "The 2025 adopted book could not be read (bot check on littlerock.gov, 2026-12-12); the 2025 adopted General Fund is the restatement in the next year's budget presentation.",
      "The City Manager's 2025 budget presentation prints its tables as images; no proposed 2025 figure can be read.",
    ],
  );
}

function cycle2026(ctx: PlaceContext): CycleDraft {
  return cycle(
    2026,
    [
      bookEvent(ctx, BOOK_2026, 12, "printed page 11", {
        kind: "proposed_released",
        date: "2025-11-25",
        label: "The proposed 2026 operating budget is presented to the Board of Directors",
        quote:
          "The 2026 Annual Operating Budget was presented to the Board of Directors on November 25, 2025.",
        table: "Letter of Transmittals",
      }),
      fiscalYearStart(ctx, BOOK_2026, 21, "printed page 20", 2026),
    ],
    [snapshot2026Proposed(ctx), snapshot2026Adopted(ctx)],
    [
      "The adoption date of the 2026 budget ordinance is not printed in the 2026 book (its calendar says only that the Board adopts the budget ordinance in December), so it is not on the timeline.",
    ],
  );
}

export const LITTLE_ROCK: PlaceBudgetSpec = {
  placeId: "0541000",
  placeName: "Little Rock",
  fiscalYearStartMonth: 1,
  documents: DOCUMENTS,
  cycles: (ctx) => [cycle2026(ctx), cycle2025(ctx), cycle2024(ctx), cycle2023(ctx), cycle2022(ctx)],
  census: {
    comparisons: [
      {
        fiscalYear: 2023,
        cycle: "fy2023",
        snapshot: "fy2023-adopted",
        differences: [
          "The budget is the Basic Operating Budget only (the General Fund and five other operating funds). The City does not adopt annual budgets for grant funds, capital project funds and their debt service, or fiduciary funds; Census counts their spending.",
          "Capital spending from the 3/8-cent capital improvement sales tax and the general obligation bonds voters approved on August 9, 2022 ($161,800,000 for streets, drainage and other projects) is in Census's spending and not in the operating budget.",
          "Special projects funded from earlier years' General Fund balances during the year (the 2022 amended budget's special projects were $26,736,927 against $11,667,650 adopted for 2023) appear in Census's spending as they are spent.",
          "The budget counts transfers between its funds (the General Fund's transfer to the Street Fund) and Fleet Services' charges to the other funds twice; Census counts each dollar once.",
          "The Waste Disposal Fund is inside the budget; Census general expenditure counts solid waste, so it is in both. The Little Rock Water Reclamation Authority and other component units with their own boards are outside the budget.",
          "The budget is a plan made before the year; Census records spending after it.",
        ],
      },
    ],
    unavailable: null,
  },
};
