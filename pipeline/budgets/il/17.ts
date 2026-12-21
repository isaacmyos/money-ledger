// Illinois (state government). Fiscal year July 1 to June 30, named for the year it ends. The
// budget is annual. Each February the Governor delivers the budget address and the Governor's Office
// of Management and Budget (GOMB) releases the proposed Operating Budget book; the General Assembly
// passes the appropriations bill (usually by May 31), and the Governor signs it, often with item
// and reduction vetoes.
//
// Proposed: the Governor's Operating Budget book (PDF), Table I-A "Operating Appropriations by
// Agency", column "FY 2027 Recommended Appropriation" (thousands of dollars): all funds by agency,
// general funds by agency, and all funds by fund group (General Funds, Other State Funds, Federal
// Funds). Authorized headcount by agency group comes from the book's Financial Summary where it is
// printed as text (FY 2022, 2023 and 2027; the FY 2024 to 2026 books print it as a chart or with
// broken figures).
//
// Adopted: GOMB's enacted Table I-A workbook (Excel, "FY26 Final and FY27 Enacted Table I-A
// Operating and Capital"), column "FY27 Enacted Operations Budget": the same three tables, from the
// workbook's stored values (thousands of dollars to three decimals, so whole dollars exactly). The
// workbook's "Final" columns add the year's supplemental appropriations; they are not read. General
// funds revenue by source comes from GOMB's enacted General Funds Financial Walkdown (PDF, millions).
//
// The proposed and enacted Table I-A count the same thing: operating appropriations from every
// appropriated fund, with the revolving funds' appropriations subtracted on their own line (GOMB:
// "to avoid double counting"), and capital appropriations left out (the workbook prints them in
// separate columns; the Governor proposes them in a separate Capital Budget book).
//
// Revenue is recorded for the adopted budget only: the Governor's book prints its revenue tables
// (Table II-A, II-B and the general funds walkdown) in columns headed "Projected", which the method
// does not accept as a budget; see docs/budgets-requests.md.
//
// Dates: the proposed book's release notice; the Governor's signature, from the Financial Summary of
// a later Governor's book (FY 2022 to 2025) or the General Assembly's bill-status page (FY 2026 and
// 2027, which also give final passage and the July 1 effective date); the start of the fiscal year
// from a later book's statement that the year's expenditures ran from July 1. www.ilga.gov sends
// its certificate without the Sectigo intermediate: download with CURL_CA_BUNDLE set to the proxy
// bundle plus "Sectigo Public Server Authentication CA OV R40" (see docs/budgets-requests.md).
//
// Pages are PDF indexes; the books' folios equal them.
import type {
  BudgetDocument,
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
} from "../../../schema/budgets.ts";
import { layoutTable, quotedEvent, totalOf } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  allFundsByAgency,
  allFundsByFundGroup,
  generalFundsByAgency,
  readSheet,
  readTableIAPages,
  readTableIASheet,
  type Entity,
  type TableIAMeta,
} from "./gomb.ts";
import { firstOf, must } from "../../../shared/must.ts";

const GOMB = "Illinois Governor's Office of Management and Budget";
const ILGA = "Illinois General Assembly";
const TERMS =
  "Public record published by the State of Illinois; no license stated, reused as a public record with attribution";
const BOOKS = "https://budget.illinois.gov/content/dam/soi/en/web/budget/documents/budget-book";

// GOMB's enacted Table I-A workbooks are .xlsx in some years and the older binary .xls in others.
const XLSX: BudgetDocument["format"] = "xlsx";
const XLS: BudgetDocument["format"] = "xls";

const BASIS = {
  all: "Operating appropriations from all appropriated funds (general funds, other state funds and federal funds), as GOMB's Table I-A totals them: the revolving funds' appropriations are subtracted on their own line to avoid double counting, and capital appropriations are not included",
  general:
    "Operating appropriations from the general funds (the General Revenue Fund and the other funds GOMB groups as general funds), as Table I-A prints them",
  revenue:
    "General funds resources as GOMB's General Funds Financial Walkdown totals them: state-source revenues, transfers in and federal sources",
  headcount:
    "Authorized headcount (employees, not full-time equivalents) of the agencies under the Governor's budget, as the Operating Budget book's Financial Summary totals it by agency group",
} as const;

const KEY = {
  all: "gomb-operating-appropriations",
  general: "gomb-operating-general-funds",
  revenue: "gomb-general-funds-resources",
  headcount: "authorized-headcount",
} as const;

/**
 * One name per agency. The enacted workbook abbreviates agency names ("Commerce And Econ Opp");
 * each maps to the name the Governor's book prints. Renamed agencies take their latest name.
 * The workbook prints the Department of Central Management Services as one line, while the books
 * print its group insurance on a separate line, so the workbook's line has its own name.
 */
const AGENCY_NAMES: Record<string, string> = {
  Aging: "Department On Aging",
  Agriculture: "Department Of Agriculture",
  "Appellate Defender": "Office Of The State Appellate Defender",
  "Architect Of The Capitol": "Office Of The Architect Of The Capitol",
  "Attorney General": "Office Of The Attorney General",
  "Attorneys Appellate Prosecutor": "Office Of The State's Attorneys Appellate Prosecutor",
  "Auditor General": "Office Of The Auditor General",
  "Board Of Higher Education": "Illinois Board Of Higher Education",
  "Central Management Serv": "Department Of Central Management Services, Including Group Insurance",
  "Children And Family Serv": "Department Of Children And Family Services",
  "Commerce And Econ Opp": "Department Of Commerce And Economic Opportunity",
  "Commerce Commission": "Illinois Commerce Commission",
  "Community College Board": "Illinois Community College Board",
  Corrections: "Department Of Corrections",
  "Council On Dev Disabilities": "Illinois Council On Developmental Disabilities",
  "Courts Commission": "Illinois Courts Commission",
  "Criminal Justice Info Auth": "Illinois Criminal Justice Information Authority",
  "Deaf And Hard Of Hearing": "Illinois Deaf And Hard Of Hearing Commission",
  "Early Childhood": "Department Of Early Childhood",
  "EdLabor Relations Board": "Illinois Educational Labor Relations Board",
  "Emergency Mgt Agency": "Illinois Emergency Management Agency and Office of Homeland Security",
  "Illinois Emergency Management Agency":
    "Illinois Emergency Management Agency and Office of Homeland Security",
  "Employment Security": "Department Of Employment Security",
  "Environmental Protection": "Illinois Environmental Protection Agency",
  "Equity and Inclusion": "Commission On Equity And Inclusion",
  "Executive Ethics Comm.": "Executive Ethics Commission",
  "Financial And Prof Reg": "Department Of Financial And Professional Regulation",
  "Forecasting and Accountability": "Commission On Government Forecasting And Accountability",
  "GA Retirement System": "General Assembly Retirement System",
  "Gaming Board": "Illinois Gaming Board",
  Governor: "Office Of The Governor",
  "Guardianship And Advocacy": "Illinois Guardianship And Advocacy Commission",
  "Guardianship and Advocacy": "Illinois Guardianship And Advocacy Commission",
  "Healthcare And Family Serv": "Department Of Healthcare And Family Services",
  "Human Rights": "Department Of Human Rights",
  "Human Services": "Department Of Human Services",
  "Illinois Power": "Illinois Power Agency",
  "Independent Tax Tribunal": "Illinois Independent Tax Tribunal",
  "Innovation And Technology": "Department Of Innovation And Technology",
  "Inspector General": "Office Of Executive Inspector General",
  Insurance: "Department Of Insurance",
  // Printed "JCAR"; labels printed in capitals are title-cased before the alias is looked up.
  Jcar: "Joint Committee On Administrative Rules",
  "Juvenile Justice": "Department Of Juvenile Justice",
  "Labor Relations Board": "Illinois Labor Relations Board",
  Labor: "Department Of Labor",
  "Law Enforcement Training": "Illinois Law Enforcement Training Standards Board",
  "Legislative Information Sys": "Legislative Information System",
  "Lieutenant Governor": "Office Of The Lieutenant Governor",
  "Lincoln Library And Museum": "Abraham Lincoln Presidential Library And Museum",
  "Liquor Control": "Illinois Liquor Control Commission",
  "Liquor Control Commission": "Illinois Liquor Control Commission",
  Lottery: "Department Of The Lottery",
  "Management And Budget": "Governor's Office Of Management And Budget",
  "Math And Science Academy": "Illinois Mathematics And Science Academy",
  "Met Pier And Exposition": "Metropolitan Pier And Exposition Authority",
  "Military Affairs": "Department Of Military Affairs",
  "Natural Resources": "Department Of Natural Resources",
  "Pretrial Services": "Office Of Statewide Pretrial Services",
  "Public Health": "Department Of Public Health",
  "Racing Board": "Illinois Racing Board",
  Revenue: "Department Of Revenue",
  "Secretary Of State": "Office Of The Secretary Of State",
  "Southwestern Illinois Dev": "Southwestern Illinois Development Authority",
  "Sports Facilities Auth": "Illinois Sports Facilities Authority",
  "State Comptroller": "Office Of The State Comptroller",
  "State Employees' Retirement": "State Employees' Retirement System",
  "State Fire Marshal": "Office Of The State Fire Marshal",
  "State Police Merit Board": "Illinois State Police Merit Board",
  "State Police": "Illinois State Police",
  "State Treasurer": "Office Of The State Treasurer",
  "State Universities Retirement": "State Universities Retirement System",
  "Student Assistance Comm": "Illinois Student Assistance Commission",
  "Supreme Court Historic Prsv": "Supreme Court Historic Preservation Commission",
  "Teachers' Retirement": "Teachers' Retirement System",
  Transportation: "Department Of Transportation",
  "Universities Civil Service Sys": "State Universities Civil Service System",
  "University, Chicago State": "Chicago State University",
  "University, Eastern Il": "Eastern Illinois University",
  "University, Governors State": "Governors State University",
  "University, Illinois State": "Illinois State University",
  "University, Northeastern Il": "Northeastern Illinois University",
  "University, Northern Il": "Northern Illinois University",
  "University, Southern Il": "Southern Illinois University",
  "University, Western Il": "Western Illinois University",
  "Veterans' Affairs": "Department Of Veterans' Affairs",
  "Veterans Affairs": "Department Of Veterans' Affairs",
  "Workers' Compensation": "Workers' Compensation Commission",
};

// ---- documents ----

interface Book {
  fiscalYear: number;
  url: string;
  /** Table I-A's first and last page. */
  tableIA: [number, number];
  /** The page with the release notice and its text. */
  release: { page: number; quote: string; date: string };
  /** Authorized headcount by agency group, where printed as text. */
  headcount: { page: number; start: RegExp } | null;
}

const BOOK: Record<number, Book> = {
  2022: {
    fiscalYear: 2022,
    url: `${BOOKS}/fy2022-budget-book/fiscal-year-2022-operating-budget.pdf`,
    tableIA: [78, 86],
    release: {
      page: 5,
      quote: "For Release at 12:00 Noon, Wednesday, February 17, 2021",
      date: "2021-02-17",
    },
    headcount: { page: 71, start: /^\s*Onboard\s+Aut ?horized\s+Aut ?horized\s*$/ },
  },
  2023: {
    fiscalYear: 2023,
    url: `${BOOKS}/fy2023-budget-book/fiscal-year-2023-operating-budget.pdf`,
    tableIA: [83, 91],
    release: {
      page: 5,
      quote: "For Release at 12:00 p.m., Wednesday, February 2, 2022",
      date: "2022-02-02",
    },
    headcount: { page: 75, start: /^\s*Onboard\s+Aut ?horized\s+Aut ?horized\s*$/ },
  },
  2024: {
    fiscalYear: 2024,
    url: `${BOOKS}/fy2024-budget-book/Fiscal-Year-2024-Operating-Budget.pdf`,
    tableIA: [91, 98],
    release: {
      page: 3,
      quote: "For Release at 12:00 p.m., Wednesday, February 15, 2023",
      date: "2023-02-15",
    },
    headcount: null,
  },
  2025: {
    fiscalYear: 2025,
    url: `${BOOKS}/fy2025-budget/Fiscal-Year-2025-Operating-Budget.pdf`,
    tableIA: [99, 107],
    release: {
      page: 3,
      quote: "For Release at 12:00 p.m., Wednesday, February 21, 2024",
      date: "2024-02-21",
    },
    headcount: null,
  },
  2026: {
    fiscalYear: 2026,
    url: `${BOOKS}/fy2026-budget/Fiscal-Year-2026-Operating-Budget.pdf`,
    tableIA: [105, 113],
    release: {
      page: 3,
      quote: "For Release at 12:00 p.m., Wednesday, February 19, 2025",
      date: "2025-02-19",
    },
    headcount: null,
  },
  2027: {
    fiscalYear: 2027,
    url: `${BOOKS}/fy2027-budget/Fiscal-Year-2027-Operating-Budget.pdf`,
    tableIA: [109, 117],
    release: {
      page: 3,
      quote: "For Release at 12:00 p.m., Wednesday, February 18, 2026",
      date: "2026-02-18",
    },
    headcount: { page: 101, start: /^\s*Agency Group\s+FY2025 Actual\s+FY2026 Authorized/ },
  },
};

interface Enacted {
  fiscalYear: number;
  /** The workbook's title as GOMB's budget books page links it. */
  title: string;
  url: string;
  file: string;
  format: BudgetDocument["format"];
  /** The enacted operating column's header, as printed. */
  column: string;
  /** The workbook's own "as of" date, where it prints one. */
  asOf: string | null;
  walkdown: { title: string; url: string; column: string };
}

const ENACTED: Record<number, Enacted> = {
  2022: {
    fiscalYear: 2022,
    title: "Fiscal Year 2022 Enacted Budget: Table I-A Operating and Capital",
    url: `${BOOKS}/fy2022-budget-book/fy22-table-IA-operating-and-capital.xls`,
    file: "fy22-table-ia-operating-and-capital.xls",
    format: XLS,
    column: "FY22 Enacted",
    asOf: null,
    walkdown: {
      title: "FY22 Enacted Budget General Funds Walkdown",
      url: `${BOOKS}/fy2022-budget-book/fy22-enacted-budget-general-funds-walkdown-6-21-21.pdf`,
      column: "FY 2022 Enacted (Est. May 2021)",
    },
  },
  2023: {
    fiscalYear: 2023,
    title: "FY22 Final and FY23 Enacted Table I-A Operating and Capital",
    url: `${BOOKS}/fy2023-budget-book/FY22-Final-and-FY23-Enacted-Table-I-A-Operating-and-Capital.xls`,
    file: "fy22-final-and-fy23-enacted-table-ia.xls",
    format: XLS,
    column: "FY23 Enacted Operations",
    asOf: null,
    walkdown: {
      title: "FY23 Enacted Budget Walkdown",
      url: `${BOOKS}/fy2023-budget-book/fy-23-enacted-walkdown-4-19-22.pdf`,
      column: "FY 2023 Enacted",
    },
  },
  2024: {
    fiscalYear: 2024,
    title: "FY23 Final and FY24 Enacted Table I-A Operating and Capital",
    url: `${BOOKS}/fy2024-budget-book/FY23%20Final%20and%20FY24%20Enacted%20Table%20I-A%20Operating%20and%20Capital.xls`,
    file: "fy23-final-and-fy24-enacted-table-ia.xls",
    format: XLS,
    column: "FY24 Enacted Operations",
    asOf: null,
    walkdown: {
      title: "Fiscal Year 2024 Enacted General Funds Budget Walkdown",
      url: `${BOOKS}/fy2024-budget-book/FY24%20Enacted%20General%20Funds%20Budget%20Walkdown.pdf`,
      column: "Enacted FY2024",
    },
  },
  2025: {
    fiscalYear: 2025,
    title: "FY24 Final and FY25 Enacted Table I-A Operating and Capital",
    url: `${BOOKS}/fy2025-budget/FY24%20Final%20and%20FY25%20Enacted%20Table%20I-A%20Operating%20and%20Capital.xlsx`,
    file: "fy24-final-and-fy25-enacted-table-ia.xlsx",
    format: XLSX,
    column: "FY25 Enacted Operations Budget",
    asOf: null,
    walkdown: {
      title: "FY25 Enacted Budget Financial Walkdown",
      url: `${BOOKS}/fy2025-budget/FY25_Enacted_Budget_Financial_Walkdown.pdf`,
      column: "Enacted FY2025",
    },
  },
  2026: {
    fiscalYear: 2026,
    title: "FY25 Final and FY26 Enacted Table I-A Operating and Capital",
    url: `${BOOKS}/fy2026-budget/FY25%20Final%20and%20FY26%20Enacted%20Table%20I-A%20Operating%20and%20Capital.xls`,
    file: "fy25-final-and-fy26-enacted-table-ia.xls",
    format: XLS,
    column: "FY26 Enacted Operations Budget",
    asOf: "as of 7/23/25",
    walkdown: {
      title: "FY26 Enacted Budget Financial Walkdown",
      url: `${BOOKS}/fy2026-budget/FY26_Enacted_Budget_Financial_Walkdown.pdf`,
      column: "Enacted FY 2026",
    },
  },
  2027: {
    fiscalYear: 2027,
    title: "FY26 Final and FY27 Enacted Table I-A Operating and Capital",
    url: `${BOOKS}/fy2027-budget/FY26%20Final%20and%20FY27%20Enacted%20Table%20I-A%20Operating%20and%20Capital.xlsx`,
    file: "fy26-final-and-fy27-enacted-table-ia.xlsx",
    format: XLSX,
    column: "FY27 Enacted Operations Budget",
    asOf: "as of 8/12/26",
    walkdown: {
      title: "FY27 Enacted Budget Financial Walkdown",
      url: `${BOOKS}/fy2027-budget/FY27%20Enacted%20Budget%20Financial%20Walkdown%206.15.pdf`,
      column: "Enacted FY 2027",
    },
  },
};

/** The General Assembly's bill-status pages for the appropriations bills of FY 2026 and 2027. */
const BILLS: Record<number, { id: string; bill: string; url: string }> = {
  2026: {
    id: "ilga-sb2510-104",
    bill: "Senate Bill 2510",
    url: "https://www.ilga.gov/Legislation/BillStatus?DocNum=2510&GAID=18&DocTypeID=SB&SessionID=114",
  },
  2027: {
    id: "ilga-hb111-104",
    bill: "House Bill 111",
    url: "https://www.ilga.gov/Legislation/BillStatus?DocNum=111&GAID=18&DocTypeID=HB&SessionID=114",
  },
};

const govId = (y: number) => `governor-fy${y}`;
const iaId = (y: number) => `enacted-table-ia-fy${y}`;
const walkId = (y: number) => `enacted-walkdown-fy${y}`;

const govTitle = (y: number) =>
  `Illinois State Budget, Fiscal Year ${y}: Proposed Budget, Operating Budget (Governor's recommendation)`;

const documents: DocumentSpec[] = [
  ...Object.values(BOOK).map((b): DocumentSpec => ({
    id: govId(b.fiscalYear),
    title: govTitle(b.fiscalYear),
    publisher: GOMB,
    url: b.url,
    format: "pdf",
    file: `fy${b.fiscalYear}-operating-budget.pdf`,
    coversYear: b.fiscalYear,
    terms: TERMS,
  })),
  ...Object.values(ENACTED).flatMap((e): DocumentSpec[] => [
    {
      id: iaId(e.fiscalYear),
      title: e.title,
      publisher: GOMB,
      url: e.url,
      format: e.format,
      file: e.file,
      coversYear: e.fiscalYear,
      terms: TERMS,
    },
    {
      id: walkId(e.fiscalYear),
      title: e.walkdown.title,
      publisher: GOMB,
      url: e.walkdown.url,
      format: "pdf",
      file: `fy${e.fiscalYear}-enacted-walkdown.pdf`,
      coversYear: e.fiscalYear,
      terms: TERMS,
    },
  ]),
  ...Object.entries(BILLS).map(([y, b]): DocumentSpec => ({
    id: b.id,
    title: `Bill Status of ${b.bill}, 104th General Assembly (the fiscal year ${y} appropriations bill)`,
    publisher: ILGA,
    url: b.url,
    format: "html",
    file: `${b.id}.html`,
    coversYear: Number(y),
    terms: TERMS,
  })),
];

// ---- tables ----

const TITLE_IA = "Table I-A - Operating Appropriations by Agency";

function proposedTables(
  ctx: PlaceContext,
  b: Book,
): { tables: BudgetTable[]; columnLabel: string } {
  const doc = govId(b.fiscalYear);
  const pages = [];
  for (let p = b.tableIA[0]; p <= b.tableIA[1]; p++)
    pages.push({ page: p, pageLabel: `printed page ${p}`, text: ctx.pageText(doc, p) });
  const entities = readTableIAPages(pages, 5);
  const columnLabel = `FY ${b.fiscalYear} Recommended Appropriation`;
  const header = firstOf(pages).text;
  if (!new RegExp(`FY ${b.fiscalYear}\\s*\\n`).test(header) || !/Recommended\s*\n/.test(header))
    throw new Error(`${doc}: Table I-A's last column is not headed FY ${b.fiscalYear} Recommended`);
  return { tables: tableIA(entities, doc, TITLE_IA, 4, columnLabel, 1000), columnLabel };
}

function tableIA(
  entities: Entity[],
  doc: string,
  title: string,
  column: number,
  columnLabel: string,
  precision: number,
): BudgetTable[] {
  const meta: TableIAMeta = {
    doc,
    title,
    column,
    columnLabel,
    precision,
    basisKey: KEY.all,
    aliases: AGENCY_NAMES,
  };
  return [
    allFundsByAgency(entities, meta, "all-funds-by-agency"),
    generalFundsByAgency(entities, meta, "general-funds-by-agency", KEY.general),
    allFundsByFundGroup(entities, meta, "all-funds-by-fund-group"),
  ];
}

function enactedTables(ctx: PlaceContext, e: Enacted): BudgetTable[] {
  const doc = iaId(e.fiscalYear);
  const { entities } = readTableIASheet(readSheet(ctx.doc(doc).absPath), [e.column]);
  return tableIA(entities, doc, e.title, 0, e.column, 1);
}

function walkdownRevenue(ctx: PlaceContext, e: Enacted): BudgetTable {
  return layoutTable(ctx, {
    id: "general-funds-revenue-by-source",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: KEY.revenue,
    precision: 1_000_000,
    scale: 1_000_000,
    doc: walkId(e.fiscalYear),
    page: 1,
    pageLabel: "page 1",
    title: "State of Illinois General Funds Financial Walk Down: Resources",
    layout: {
      start: /\(\$ in millions\)/,
      end: /^TOTAL RESOURCES$/,
      columns: 1,
      skip: /^\s*(RESOURCES|State Sources: Revenues|State Sources: Transfers In)\s*$|^\s*(Total State Sources|TOTAL BASE RESOURCES)\b/,
    },
    column: 0,
    columnLabel: e.walkdown.column,
  });
}

function headcountTable(ctx: PlaceContext, b: Book): BudgetTable | null {
  if (!b.headcount) return null;
  return layoutTable(ctx, {
    id: "authorized-headcount-by-agency-group",
    measure: "positions",
    scope: "all_funds",
    dimension: "category",
    basisKey: KEY.headcount,
    precision: 1,
    doc: govId(b.fiscalYear),
    page: b.headcount.page,
    pageLabel: `printed page ${b.headcount.page}`,
    title: `Fiscal Year ${b.fiscalYear} Authorized Headcount by Agency Group: Employee Total`,
    layout: { start: b.headcount.start, end: /^Tot ?al$/, columns: 3 },
    column: 2,
    columnLabel: `FY${b.fiscalYear} Authorized`,
  });
}

// ---- snapshots ----

function snapshotTotals(tables: BudgetTable[]): BudgetSnapshot["totals"] {
  const basis: Record<string, string> = {
    [KEY.all]: BASIS.all,
    [KEY.general]: BASIS.general,
    [KEY.revenue]: BASIS.revenue,
    [KEY.headcount]: BASIS.headcount,
  };
  const seen = new Set<string>();
  const totals = [];
  for (const t of tables) {
    const key = `${t.measure}|${t.scope}|${t.basisKey}`;
    if (seen.has(key)) continue;
    seen.add(key);
    totals.push(totalOf(t, must(basis[t.basisKey], `basis[${t.basisKey}]`)));
  }
  return totals;
}

function proposedSnapshot(ctx: PlaceContext, y: number): BudgetSnapshot {
  const b = must(BOOK[y], `BOOK[${y}]`);
  const { tables, columnLabel } = proposedTables(ctx, b);
  const headcount = headcountTable(ctx, b);
  const all = [...tables, ...(headcount ? [headcount] : [])];
  return {
    id: `fy${y}-proposed`,
    fiscalYear: y,
    stage: "proposed",
    stageLabel: "Governor's Proposed Budget",
    role: "budget_year",
    columnLabel,
    totals: snapshotTotals(all),
    tables: all,
    notes: [
      `The Governor's recommended operating appropriations for fiscal year ${y}, from Table I-A of the proposed Operating Budget book, printed in thousands of dollars. Capital appropriations are proposed in a separate Capital Budget book and are not included.`,
      headcount
        ? "Positions are authorized headcount (employees), not full-time equivalents, for the agency groups the book's Financial Summary prints."
        : `Positions are not recorded: the fiscal year ${y} book prints authorized headcount only as a chart or with figures pdftotext cannot read whole.`,
      `Revenue is not recorded for the proposal: the book's revenue tables head fiscal year ${y} "Projected".`,
    ],
  };
}

function adoptedSnapshot(ctx: PlaceContext, y: number): BudgetSnapshot {
  const e = must(ENACTED[y], `ENACTED[${y}]`);
  const tables = [...enactedTables(ctx, e), walkdownRevenue(ctx, e)];
  const notes = [
    `Enacted operating appropriations for fiscal year ${y}, from GOMB's enacted Table I-A workbook (column "${e.column}"${e.asOf ? `, ${e.asOf}` : ""}), whose values are stored in thousands of dollars to three decimals and are recorded in whole dollars. The workbook's "Final" columns, which add later supplemental appropriations, are not used. Capital appropriations are in separate columns and are not included.`,
    "The workbook abbreviates agency names; each is recorded under the name the Governor's book prints. The workbook prints the Department of Central Management Services as one line, including the group insurance the books print separately.",
    `General funds revenue is GOMB's enacted General Funds Financial Walkdown (column "${e.walkdown.column}"), printed in millions of dollars: the revenue the enacted budget plans on.`,
  ];
  if (y === 2027)
    notes.push(
      'The workbook notes that "appropriations for the operations of the State Public Defender and the Distressed Hospital Loan Program at the Department of Healthcare and Family Services are not effective until 1/1/27".',
    );
  return {
    id: `fy${y}-adopted`,
    fiscalYear: y,
    stage: "adopted",
    stageLabel: "Enacted",
    role: "budget_year",
    columnLabel: e.column,
    totals: snapshotTotals(tables),
    tables,
    notes,
  };
}

// ---- events ----

interface Signing {
  date: string;
  doc: string;
  page: number | null;
  quote: string;
  table: string;
}

/** The Governor's signature, as a later Governor's book (or the bill-status page) states it. */
const SIGNED: Record<number, Signing> = {
  2022: {
    date: "2021-06-17",
    doc: govId(2023),
    page: 66,
    quote: "On June 17, 2021, the Governor signed the State’s fiscal year 2022 budget",
    table: "Financial Summary",
  },
  2023: {
    date: "2022-04-19",
    doc: govId(2024),
    page: 74,
    quote: "On April 19, 2022, the Governor signed into law the State’s fiscal year 2023 budget",
    table: "Financial Summary: Fiscal Year 2023 Budget Update",
  },
  2024: {
    date: "2023-06-07",
    doc: govId(2026),
    page: 89,
    quote: "On June 7, 2023, the Governor signed into law the State’s fiscal year 2024 budget",
    table: "Financial Summary",
  },
  2025: {
    date: "2024-06-05",
    doc: govId(2026),
    page: 90,
    quote: "On June 5, 2024, the Governor signed into law the State’s fiscal year 2025 budget",
    table: "Financial Summary",
  },
  2026: {
    date: "2025-06-16",
    doc: must(BILLS[2026], "BILLS[2026]").id,
    page: null,
    quote: "6/16/2025 Senate Governor Item/Reduction Veto PA 104-0003",
    table: "Actions",
  },
  2027: {
    date: "2026-06-16",
    doc: must(BILLS[2027], "BILLS[2027]").id,
    page: null,
    quote: "6/16/2026 House Governor Item/Reduction Veto PA 104-0464",
    table: "Actions",
  },
};

/** Final passage, from the bill-status page (FY 2026 and 2027). */
const PASSED: Record<number, { date: string; quote: string }> = {
  2026: { date: "2025-05-31", quote: "5/31/2025 Senate Passed Both Houses" },
  2027: { date: "2026-06-01", quote: "6/01/2026 House Passed Both Houses" },
};

/** The start of the fiscal year: a later book's statement that its expenditures ran from July 1. */
const STARTED: Record<number, { doc: string; page: number | null; quote: string; table: string }> =
  {
    2022: {
      doc: govId(2024),
      page: 20,
      quote:
        "Fiscal year 2022 actual expenditures include those incurred from July 1, 2021 through June 30, 2022",
      table: "Reader's Guide",
    },
    2023: {
      doc: govId(2025),
      page: 20,
      quote:
        "Fiscal year 2023 actual expenditures include those incurred from July 1, 2022, through June 30, 2023",
      table: "Reader's Guide",
    },
    2024: {
      doc: govId(2026),
      page: 20,
      quote:
        "Fiscal year 2024 actual expenditures include those incurred from July 1, 2023, through June 30, 2024",
      table: "Reader's Guide",
    },
    2025: {
      doc: govId(2027),
      page: 20,
      quote:
        "Fiscal year 2025 actual expenditures include those incurred from July 1, 2024, through June 30, 2025",
      table: "Reader's Guide",
    },
    2026: {
      doc: must(BILLS[2026], "BILLS[2026]").id,
      page: null,
      quote: "6/16/2025 Senate Effective Date July 1, 2025",
      table: "Actions",
    },
    2027: {
      doc: must(BILLS[2027], "BILLS[2027]").id,
      page: null,
      quote: "6/16/2026 House Effective Date July 1, 2026",
      table: "Actions",
    },
  };

function events(ctx: PlaceContext, y: number): BudgetEvent[] {
  const b = must(BOOK[y], `BOOK[${y}]`);
  const out: BudgetEvent[] = [
    quotedEvent(ctx, {
      kind: "proposed_released",
      date: b.release.date,
      label: "The Governor's proposed budget is released with the budget address",
      status: "held",
      receipt: {
        doc: govId(y),
        page: b.release.page,
        pageLabel: `printed page ${b.release.page}`,
        table: "Notice",
        row: null,
        column: null,
        quote: b.release.quote,
      },
    }),
  ];
  const passed = PASSED[y];
  if (passed)
    out.push(
      quotedEvent(ctx, {
        kind: "adopted",
        date: passed.date,
        label: `The General Assembly passes the appropriations bill (${must(BILLS[y], `BILLS[${y}]`).bill})`,
        status: "held",
        receipt: {
          doc: must(BILLS[y], `BILLS[${y}]`).id,
          page: null,
          pageLabel: "bill status, Actions",
          table: "Actions",
          row: null,
          column: null,
          quote: passed.quote,
        },
      }),
    );
  const s = must(SIGNED[y], `SIGNED[${y}]`);
  out.push(
    quotedEvent(ctx, {
      kind: "adopted",
      date: s.date,
      label:
        s.page === null
          ? "The Governor signs the budget, with item and reduction vetoes"
          : "The Governor signs the budget",
      status: "held",
      receipt: {
        doc: s.doc,
        page: s.page,
        pageLabel: s.page === null ? "bill status, Actions" : `printed page ${s.page}`,
        table: s.table,
        row: null,
        column: null,
        quote: s.quote,
      },
    }),
  );
  const f = must(STARTED[y], `STARTED[${y}]`);
  out.push(
    quotedEvent(ctx, {
      kind: "fiscal_year_start",
      date: `${y - 1}-07-01`,
      label: `Fiscal year ${y} begins`,
      status: "held",
      receipt: {
        doc: f.doc,
        page: f.page,
        pageLabel: f.page === null ? "bill status, Actions" : `printed page ${f.page}`,
        table: f.table,
        row: null,
        column: null,
        quote: f.quote,
      },
    }),
  );
  return out;
}

// ---- cycles ----

function cycle(ctx: PlaceContext, y: number): CycleDraft {
  return {
    cycle: `fy${y}`,
    cycleLabel: `Fiscal year ${y} (July 1, ${y - 1} to June 30, ${y})`,
    cadence: "annual",
    events: events(ctx, y),
    snapshots: [proposedSnapshot(ctx, y), adoptedSnapshot(ctx, y)],
    notes: [
      "Proposed figures are the Governor's recommendation in the Operating Budget book; adopted figures are GOMB's enacted Table I-A workbook. Both count operating appropriations from all appropriated funds, net of revolving funds, without capital.",
      "Appropriations are spending authority, not spending: federal and other state fund appropriations in particular run well above what agencies spend.",
    ],
  };
}

const YEARS = [2027, 2026, 2025, 2024, 2023, 2022];

export const ILLINOIS: PlaceBudgetSpec = {
  placeId: "17",
  placeName: "Illinois",
  fiscalYearStartMonth: 7,
  documents,
  cycles: (ctx) => YEARS.map((y) => cycle(ctx, y)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "Plan versus spending: the appropriations were enacted in June 2023; Census counts what was spent in fiscal 2024.",
          "Appropriations are ceilings, not forecasts: unspent authority lapses, and federal and other state fund appropriations run well above what agencies spend.",
          "Capital: Table I-A's operating appropriations leave out capital appropriations (printed in the same workbook's capital columns, mostly reappropriations of earlier years), while Census general expenditure includes the capital outlay spent in the year.",
          "Funds outside the appropriation process, such as the public universities' locally held funds, are in Census's spending of state agencies and institutions but not in Table I-A.",
          "Transfers between funds: GOMB subtracts the revolving funds' appropriations to avoid double counting, but other appropriations that move money between the State's own funds are counted, while Census counts each dollar once.",
        ],
      },
    ],
    unavailable: null,
  },
};
