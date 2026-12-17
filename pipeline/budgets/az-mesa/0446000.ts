// City of Mesa, Arizona (0446000): budgets from the Office of Management and Budget's documents
// on www.mesaaz.gov (./documents.ts lists the URLs, the robots.txt reading and what could not be
// read). Fiscal year July 1 to June 30; "FY 2027" is July 1, 2026 to June 30, 2027.
//
// Arizona's budget law gives a city three versions of each budget: the City Manager's proposal
// (presented to the City Council in April or May), the tentative budget the Council adopts in May
// (a legal ceiling for the final budget), and the final budget adopted in June after a public
// hearing. Here:
// - Proposed side: the tentative budget, recorded as its own snapshot labeled "Tentative budget"
//   (stage proposed, never adopted), read from the Auditor General schedules the City files with
//   it (every page prints "Fiscal Year <yyyy/yy> - Tentative"; columns "FY <yyyy/yy> Proposed
//   Budget"). Its column labels carry the edition, and ./aliases.ts declares them as proposed (not
//   yet approved by the budgets lead). The City Manager's proposal itself is only on
//   mesa.legistar.com, which answers with an Akamai 403, so it is not recorded.
// - Adopted: the Auditor General schedules of the adopted or final budget ("- Adopted" or
//   "- Final", columns "FY <yyyy/yy> Adopted Budget") for FY 2022, 2024 and 2025; the Executive
//   Budget Plan's financial schedules ("Fiscal Year <yyyy/yy> - Adopted", columns "FY <yyyy/yy>
//   Adopted Budget") for FY 2026 and 2027, whose forms are not posted or not usable; and, for FY
//   2023, whose own adopted documents cannot be used (see CYCLE_NOTES), the "FY 2022/23 Adopted
//   Budget" column of the FY 2023/24 adopted schedules (role prior_year_restated).
// The stage always comes from the document's edition. Every reader checks the edition printed on
// the page and requires the column header to name the same stage; an "adopted" file whose columns
// still say "Proposed" is not read as adopted.
//
// Revenue tables are budgeted revenue estimates, labeled "Budgeted revenue estimate (<table>)" per
// the lead's ruling (docs/budgets-requests.md).
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { layoutTable, printedFigure, quotedEvent, totalOf, type TableMeta } from "../lib/build.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { DOCS, DOCUMENTS, fyShort, type ScheduleDoc } from "./documents.ts";
import {
  colZeroTable,
  columnHeaders,
  pageRange,
  requireColumn,
  requireEdition,
  splitRow,
} from "./schedules.ts";

const REVENUE = (table: string) => `Budgeted revenue estimate (${table})`;

const BASIS = {
  allSpending:
    "Total budgeted expenditures of every City fund, as Arizona's all-inclusive budget prints them: the General Fund (with the Capital - General Fund), the enterprise funds (the Utility Fund for electric, gas, water, wastewater and solid waste, and Falcon Field Airport), restricted, internal service, impact fee, grant, trust, debt service, and bond and obligation (capital) funds, plus the contingency appropriation. Interfund transfers are listed separately in the schedules and are not counted; debt principal and capital projects are.",
  allSpendingNoContingency:
    "The same total budgeted expenditures of every City fund, as the schedules by fund and department print them for this year, with no contingency appropriation in them (Schedule A prints the contingency separately and counts it in its total).",
  gfSpending:
    'The General Fund (the operating sub-fund) by department, as the first section of the Summary of Expenditures by Fund and Department prints it, including Centralized Appropriations (negative where central costs are charged out to other funds). The Capital - General Fund, which the City counts with it in the "General Fund" fund type, is not included.',
  allRevenue:
    'Budgeted revenue estimate of every City fund ("Total City Revenues", the same figure as the Summary of Resources by Source\'s "Operating Resources Subtotal"): taxes (the secondary property tax included), intergovernmental revenue, charges for services (utility revenue included), licenses, fees and permits, fines, self-insurance contributions and other revenue. Bond and obligation proceeds, interfund transfers and fund balance are not included.',
  gfRevenue:
    "Budgeted revenue estimate of the General Fund (the operating sub-fund) by source, as the first section of the Summary of Revenues by Fund and Source prints it. The Capital - General Fund's revenue is not included.",
  positions:
    "Budgeted full-time equivalent positions of every fund, as the Full-Time Employees and Personnel Compensation schedule (Schedule G) prints them by fund type, rounded to the nearest tenth.",
  gfPositions:
    'Budgeted full-time equivalent positions of the "General Fund" fund type (the General Fund and the Capital - General Fund), as Schedule G prints them, rounded to the nearest tenth. Central administration positions are counted here though their costs are spread among other funds.',
};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

/**
 * "Schedule F, page 32 of 44": the Auditor General schedules print the schedule's letter in each
 * footer (checked) and, in most years, "<n> of <N>"; the FY 2023/24 adopted set prints no page
 * numbers, so its pages are "Schedule F, PDF page 27".
 */
function formsLabel(ctx: PlaceContext, doc: string, schedule: string, page: number): string {
  const foot = ctx.pageText(doc, page).split("\n").slice(-12).join(" ");
  if (!new RegExp(`Schedule ${schedule}\\b`).test(foot))
    throw new Error(`${doc} p${page}: the footer does not say Schedule ${schedule}`);
  const of = /(?:Page )?(\d+) of (\d+)/.exec(foot);
  if (!of) return `Schedule ${schedule}, PDF page ${page}`;
  if (Number(of[1]) !== page) throw new Error(`${doc} p${page}: the footer says page ${of[1]}`);
  return `Schedule ${schedule}, page ${of[1]} of ${of[2]}`;
}

/**
 * "printed page 393": the folio at the foot of an Executive Budget Plan page; a page that prints
 * none (the landscape Schedule A) is "PDF page <n>".
 */
function folioLabel(ctx: PlaceContext, doc: string, page: number): string {
  const last = ctx
    .pageText(doc, page)
    .split("\n")
    .filter((l) => l.trim() !== "")
    .at(-1);
  const folio = /^\s*(?:.*Budget Book\s+)?(\d+)\s*$/.exec(last ?? "");
  return folio ? `printed page ${folio[1]}` : `PDF page ${page}`;
}

/** The stage word the column of the budget year must print, for each edition. */
const COLUMN_WORD = { Tentative: "Proposed", Final: "Adopted", Adopted: "Adopted" } as const;

// ---------------------------------------------------------------------------------------------
// Auditor General schedules (tentative, final and adopted editions)
// ---------------------------------------------------------------------------------------------

/** PDF pages of each schedule in one set of forms. */
interface FormsLayout {
  a: number;
  c: [number, number];
  e: number;
  f: [number, number];
  g: number;
}

const FORMS_2023_2024: FormsLayout = { a: 1, c: [3, 15], e: 18, f: [27, 36], g: 37 };
const FORMS_2025: FormsLayout = { a: 1, c: [3, 15], e: 18, f: [27, 37], g: 38 };
const FORMS_2027: FormsLayout = { a: 1, c: [3, 17], e: 20, f: [32, 43], g: 44 };

/**
 * One edition of the Auditor General schedules, read in its budget year's column (the last), or,
 * with `restated`, the prior year's "Adopted Budget" column (the first) of an adopted edition.
 */
function formsSnapshot(
  ctx: PlaceContext,
  d: ScheduleDoc,
  L: FormsLayout,
  opts: { id: string; stageLabel: string; notes: string[]; restated?: boolean },
): BudgetSnapshot {
  const restated = opts.restated === true;
  if (restated && d.edition === "Tentative")
    throw new Error(`${d.id}: restated from a tentative edition`);
  const fy = restated ? d.fiscalYear - 1 : d.fiscalYear;
  const stage = d.edition === "Tentative" ? "proposed" : "adopted";
  const text = (p: number) => ctx.pageText(d.id, p);
  const edition = requireEdition(text(L.a), d.fiscalYear, d.edition);
  const header = `FY ${fyShort(fy)} ${restated ? "Adopted" : COLUMN_WORD[d.edition]} Budget`;
  const columnLabel = `City of Mesa, ${edition}: ${header}`;
  /** The column read on a page of `columns` columns. */
  const col = (columns: number) => (restated ? 0 : columns - 1);
  const checkPage = (p: number, columns: number) => {
    try {
      requireEdition(text(p), d.fiscalYear, d.edition);
      requireColumn(text(p), col(columns), header);
    } catch (error) {
      throw new Error(`${d.id} p${p}: ${error instanceof Error ? error.message : String(error)}`, {
        cause: error,
      });
    }
  };

  // Schedule A: the year's "Budget Expenditures" row (the prior year's "Adopted Budgeted
  // Expenditures"), by fund type, to Total All Funds.
  const aRowLabel = `${fyShort(fy)} ${restated ? "Adopted Budgeted Expenditures" : "Budget Expenditures"}`;
  const aRow = new RegExp(
    `^\\s*${escape(fyShort(fy))}\\s+${restated ? "Adopted Budgeted" : "Budget"} Expenditures\\s`,
  );
  if (!text(L.a).includes("Total All") || !text(L.a).includes("Contingency"))
    throw new Error(
      `${d.id}: Schedule A does not print its Contingency and Total All Funds columns`,
    );
  const aLabel = formsLabel(ctx, d.id, "A", L.a);
  const scheduleA = printedFigure(ctx, {
    doc: d.id,
    page: L.a,
    pageLabel: aLabel,
    table: "Summary of Estimated Revenues and Expenditures (Schedule A)",
    row: aRowLabel,
    column: `City of Mesa, ${edition}: Total All Funds`,
    match: aRow,
  });
  const aFigures = splitRow(
    text(L.a)
      .split("\n")
      .find((l) => aRow.test(l)) ?? "",
  ).figures;
  // Nine fund types, the contingency and Total All Funds: 11 figures.
  if (aFigures.length !== 11)
    throw new Error(`${d.id}: Schedule A's row has ${aFigures.length} figures`);
  const contingency = Number((aFigures[9] ?? "").replace(/[$,]/g, "")) || 0;

  const meta = (
    id: string,
    measure: TableMeta["measure"],
    scope: TableMeta["scope"],
    dimension: TableMeta["dimension"],
    basisKey: string,
    title: string,
    page: number,
    pageLabel: string,
    precision = 1,
  ): TableMeta => ({
    id,
    measure,
    scope,
    dimension,
    basisKey,
    precision,
    doc: d.id,
    page,
    pageLabel,
    title,
  });

  // Schedule F: each department's total, all funds.
  const fPages = pageRange(L.f[0], L.f[1], (p) => formsLabel(ctx, d.id, "F", p));
  for (const p of fPages) checkPage(p.page, 4);
  const byDeptProbe = colZeroTable(ctx, {
    ...meta(
      "all-by-department",
      "spending",
      "all_funds",
      "department",
      "budgeted-expenditures",
      "Summary of Expenditures by Department and Fund (Schedule F), department totals",
      L.f[0],
      fPages[0]?.pageLabel ?? "",
    ),
    pages: fPages,
    columns: 4,
    column: col(4),
    columnLabel,
    include: () => true,
    end: /^Total Expenditures$/,
  });
  let deptBasis = { key: "budgeted-expenditures", text: BASIS.allSpending };
  if (byDeptProbe.total.amount !== scheduleA.amount) {
    if (byDeptProbe.total.amount + contingency !== scheduleA.amount)
      throw new Error(
        `${d.id}: Schedule F's total ${byDeptProbe.total.amount} differs from Schedule A's ${scheduleA.amount} by more than the contingency ${contingency}`,
      );
    deptBasis = {
      key: "budgeted-expenditures-no-contingency",
      text: BASIS.allSpendingNoContingency,
    };
  }
  const byDept: BudgetTable = { ...byDeptProbe, basisKey: deptBasis.key };

  // Schedule E: the General Fund sub-fund by department.
  checkPage(L.e, 4);
  const gfByDept = layoutTable(ctx, {
    ...meta(
      "general-fund-by-department",
      "spending",
      "general_fund",
      "department",
      "general-fund-operating",
      "Summary of Expenditures by Fund and Department (Schedule E), General Fund",
      L.e,
      formsLabel(ctx, d.id, "E", L.e),
    ),
    layout: {
      start: /^\s*Fund\/Department\s+Budget\s+Adjustments\s+Expenditures\s+Budget\s*$/,
      end: /^Total General Fund$/,
      columns: 4,
      skip: /^\s*General Fund\s*$/,
    },
    column: col(4),
    columnLabel,
  });

  // Schedule C: revenue by fund type (all funds) and the General Fund sub-fund by source.
  const cPages = pageRange(L.c[0], L.c[1], (p) => formsLabel(ctx, d.id, "C", p));
  for (const p of cPages) checkPage(p.page, 3);
  const revTitle = "Summary of Revenues by Fund and Source (Schedule C)";
  const revByFund = colZeroTable(ctx, {
    ...meta(
      "revenue-by-fund-type",
      "revenue",
      "all_funds",
      "fund",
      "operating-resources",
      REVENUE(`${revTitle}, fund type totals`),
      L.c[0],
      "",
    ),
    pages: cPages,
    columns: 3,
    column: col(3),
    columnLabel,
    include: (l) => l.startsWith("Total "),
    end: /^Total City Revenues$/,
  });
  const gfRevenue = layoutTable(ctx, {
    ...meta(
      "general-fund-revenue-by-source",
      "revenue",
      "general_fund",
      "source",
      "general-fund-operating",
      REVENUE(`${revTitle}, General Fund`),
      L.c[0],
      cPages[0]?.pageLabel ?? "",
    ),
    layout: {
      start: /^\s*Source\s+Budget\s+Revenues\s+Budget\s*$/,
      end: /^Total General Fund$/,
      columns: 3,
      skip: /^[^0-9]*$|^\s*Total (?!General Fund\s)/,
    },
    column: col(3),
    columnLabel,
  });

  // Schedule G: FTE by fund type (the budget year only; it prints no prior year).
  const g = restated
    ? null
    : gTable(ctx, d, [{ page: L.g, pageLabel: formsLabel(ctx, d.id, "G", L.g) }], edition);

  const totals: BudgetTotal[] = [
    {
      measure: "spending",
      scope: "all_funds",
      basisKey: "budgeted-expenditures",
      basis: BASIS.allSpending,
      value: scheduleA,
    },
    ...(deptBasis.key === "budgeted-expenditures" ? [] : [totalOf(byDept, deptBasis.text)]),
    totalOf(gfByDept, BASIS.gfSpending),
    totalOf(revByFund, BASIS.allRevenue),
    totalOf(gfRevenue, BASIS.gfRevenue),
    ...(g?.totals ?? []),
  ];
  return {
    id: opts.id,
    fiscalYear: fy,
    stage,
    stageLabel: opts.stageLabel,
    role: restated ? "prior_year_restated" : "budget_year",
    columnLabel,
    totals,
    tables: [byDept, gfByDept, revByFund, gfRevenue, ...(g ? [g.table] : [])],
    notes: opts.notes,
  };
}

/** Schedule G's FTE by fund type, and the General Fund type's FTE as its own total. */
function gTable(
  ctx: PlaceContext,
  d: ScheduleDoc,
  pages: { page: number; pageLabel: string }[],
  edition: string,
): { table: BudgetTable; totals: BudgetTotal[] } {
  for (const p of pages) {
    const t = ctx.pageText(d.id, p.page);
    requireEdition(t, d.fiscalYear, d.edition);
    if (!t.includes("Full-Time Employees and Personnel Compensation") || !t.includes("(FTE)"))
      throw new Error(`${d.id} p${p.page}: not Schedule G with an FTE column`);
  }
  const columnLabel = `City of Mesa, ${edition}: Full-Time Equivalent (FTE)`;
  const table = colZeroTable(ctx, {
    id: "positions-by-fund-type",
    measure: "positions",
    scope: "all_funds",
    dimension: "fund",
    basisKey: "fte-all-funds",
    precision: 0.1,
    doc: d.id,
    page: pages[0]?.page ?? null,
    pageLabel: pages[0]?.pageLabel ?? "",
    title: "Full-Time Employees and Personnel Compensation (Schedule G), fund type totals",
    pages,
    columns: 7,
    column: 0,
    columnLabel,
    include: (l) => l.startsWith("Total "),
    end: /^Total All Funds$/,
  });
  const gf = table.lines.find((l) => l.original === "Total General Fund");
  if (!gf) throw new Error(`${d.id}: Schedule G has no Total General Fund row`);
  return {
    table,
    totals: [
      totalOf(table, BASIS.positions),
      {
        measure: "positions",
        scope: "general_fund",
        basisKey: "general-fund-type",
        basis: BASIS.gfPositions,
        value: { amount: gf.amount, receipt: gf.receipt },
      },
    ],
  };
}

// ---------------------------------------------------------------------------------------------
// Executive Budget Plan (the adopted budget's financial schedules)
// ---------------------------------------------------------------------------------------------

interface PlanLayout {
  /** Summary of Estimated Revenues and Expenditures (Schedule A), where the book prints it. */
  a?: number;
  resources: number;
  revenue: [number, number];
  department: number[];
  generalFund: number;
  /** Full-Time Employees and Personnel Compensation, where the book prints it as Adopted. */
  g?: [number, number];
}

const PLAN_2027: PlanLayout = {
  resources: 373,
  revenue: [377, 392],
  department: [393],
  generalFund: 396,
};
const PLAN_2026: PlanLayout = {
  a: 361,
  resources: 363,
  revenue: [366, 379],
  department: [380],
  generalFund: 383,
  g: [416, 417],
};

/** The adopted budget from the Executive Budget Plan `d`, read in its budget year's column (the last). */
function planSnapshot(
  ctx: PlaceContext,
  d: ScheduleDoc,
  L: PlanLayout,
  opts: { stageLabel: string; notes: string[] },
): BudgetSnapshot {
  const fy = d.fiscalYear;
  const text = (p: number) => ctx.pageText(d.id, p);
  const edition = requireEdition(text(L.resources), d.fiscalYear, "Adopted");
  const at = (p: number) => folioLabel(ctx, d.id, p);
  /** The column's header as the page prints it; it must be the year's "Adopted Budget". */
  const column = (p: number, index: number): string => {
    let h: string;
    try {
      requireEdition(text(p), d.fiscalYear, "Adopted");
      h = columnHeaders(text(p))[index] ?? "";
    } catch (error) {
      throw new Error(`${d.id} p${p}: ${error instanceof Error ? error.message : String(error)}`, {
        cause: error,
      });
    }
    const want = [`FY ${fyShort(fy)} Adopted Budget`, `FY ${fy - 1}/${fy} Adopted Budget`];
    if (!want.includes(h))
      throw new Error(`${d.id} p${p}: column ${index} is "${h}", expected ${want.join(" or ")}`);
    return `City of Mesa, ${edition}: ${h}`;
  };
  const four = 3;
  const five = 4;
  const meta = (
    id: string,
    measure: TableMeta["measure"],
    scope: TableMeta["scope"],
    dimension: TableMeta["dimension"],
    basisKey: string,
    title: string,
    page: number,
  ): TableMeta => ({
    id,
    measure,
    scope,
    dimension,
    basisKey,
    precision: 1,
    doc: d.id,
    page,
    pageLabel: at(page),
    title,
  });

  // The department summary is read as the flush-left rows of its page(s); a continued page (the
  // FY 2023/24 book's) repeats the title and edition but not the column headers.
  const [deptFirst, ...deptMore] = L.department;
  if (deptFirst === undefined) throw new Error(`${d.id}: no department page`);
  for (const p of deptMore) requireEdition(text(p), d.fiscalYear, "Adopted");
  const deptColumn = column(deptFirst, four);
  const byDept = colZeroTable(ctx, {
    ...meta(
      "all-by-department",
      "spending",
      "all_funds",
      "department",
      "budgeted-expenditures",
      "Summary of Expenditures by Department",
      deptFirst,
    ),
    pages: L.department.map((p) => ({ page: p, pageLabel: at(p) })),
    columns: 4,
    column: four,
    columnLabel: deptColumn,
    include: () => true,
    end: /^Total Expenditures$/,
  });

  const gfColumn = column(L.generalFund, five);
  const gfByDept = layoutTable(ctx, {
    ...meta(
      "general-fund-by-department",
      "spending",
      "general_fund",
      "department",
      "general-fund-operating",
      "Summary of Expenditures by Fund and Department, General Fund",
      L.generalFund,
    ),
    layout: {
      start:
        /^\s*Department\/Fund\s+Expenditures\s+Budget\s+Adjustments\s+Expenditures\s+Budget\s*$/,
      end: /^Total General Fund$/,
      columns: 5,
      skip: /^\s*General Fund\s*$/,
    },
    column: five,
    columnLabel: gfColumn,
  });

  const resColumn = column(L.resources, four);
  const bySource = layoutTable(ctx, {
    ...meta(
      "revenue-by-source",
      "revenue",
      "all_funds",
      "source",
      "operating-resources",
      REVENUE("Summary of Resources by Source"),
      L.resources,
    ),
    layout: {
      start: /^\s*Source\s+Resources\s+Budget\s+Resources\s+Budget\s*$/,
      end: /^Operating Resources Subtotal$/,
      columns: 4,
      skip: /^[^0-9]*$|^\s*Total /,
    },
    column: four,
    columnLabel: resColumn,
  });

  const revPages = pageRange(L.revenue[0], L.revenue[1], at);
  let revColumn = "";
  for (const p of revPages) revColumn = column(p.page, four);
  const revTitle = "Summary of Revenues by Fund and Source";
  const revByFund = colZeroTable(ctx, {
    ...meta(
      "revenue-by-fund-type",
      "revenue",
      "all_funds",
      "fund",
      "operating-resources",
      REVENUE(`${revTitle}, fund type totals`),
      L.revenue[0],
    ),
    pages: revPages,
    columns: 4,
    column: four,
    columnLabel: revColumn,
    include: (l) => l.startsWith("Total "),
    end: /^Total City Revenues$/,
  });
  const gfRevenue = layoutTable(ctx, {
    ...meta(
      "general-fund-revenue-by-source",
      "revenue",
      "general_fund",
      "source",
      "general-fund-operating",
      REVENUE(`${revTitle}, General Fund`),
      L.revenue[0],
    ),
    layout: {
      start: /^\s*Source\s+Revenues\s+Budget\s+Revenues\s+Budget\s*$/,
      end: /^Total General Fund$/,
      columns: 4,
      skip: /^[^0-9]*$|^\s*Total (?!General Fund\s)/,
    },
    column: four,
    columnLabel: revColumn,
  });

  const totals: BudgetTotal[] = [
    totalOf(byDept, BASIS.allSpending),
    totalOf(gfByDept, BASIS.gfSpending),
    totalOf(bySource, BASIS.allRevenue),
    totalOf(gfRevenue, BASIS.gfRevenue),
  ];
  const tables: BudgetTable[] = [byDept, gfByDept, bySource, revByFund, gfRevenue];

  if (L.a !== undefined) {
    const label = "Budget Expenditures";
    requireEdition(text(L.a), d.fiscalYear, "Adopted");
    totals.push({
      measure: "spending",
      scope: "all_funds",
      basisKey: "budgeted-expenditures",
      basis: BASIS.allSpending,
      value: printedFigure(ctx, {
        doc: d.id,
        page: L.a,
        pageLabel: at(L.a),
        table: "Summary of Estimated Revenues and Expenditures",
        row: `${fyShort(fy)} ${label}`,
        column: `City of Mesa, ${edition}: Total All Funds`,
        match: new RegExp(`^\\s*${escape(fyShort(fy))}\\s+${label}\\s`),
      }),
    });
  }
  if (L.g !== undefined) {
    const g = gTable(ctx, d, pageRange(L.g[0], L.g[1], at), edition);
    tables.push(g.table);
    totals.push(...g.totals);
  }
  return {
    id: `fy${fy}-adopted`,
    fiscalYear: fy,
    stage: "adopted",
    stageLabel: opts.stageLabel,
    role: "budget_year",
    columnLabel: deptColumn,
    totals,
    tables,
    notes: opts.notes,
  };
}

// ---------------------------------------------------------------------------------------------
// Dates: the Executive Budget Plan's "Summary of Major Steps and Legal Deadlines" and its "Final
// Budget" paragraph.
// ---------------------------------------------------------------------------------------------

interface Dates {
  doc: ScheduleDoc;
  deadlinesPage: number;
  finalPage: number;
  tentative: { date: string; quote: string };
  hearing: { date: string; quote: string };
  adopted: { date: string; quote: string };
}

const DATES: Record<number, Dates> = {
  2027: {
    doc: DOCS.ebp2027,
    deadlinesPage: 83,
    finalPage: 37,
    tentative: {
      date: "2026-05-18",
      quote:
        "City Council adopts tentative budget None On or before the third Monday in May 18, 2026",
    },
    hearing: {
      date: "2026-06-01",
      quote:
        "City Council holds public hearing and None On or before the 14th day before a adopts final budget June 1, 2026",
    },
    adopted: {
      date: "2026-06-01",
      quote:
        "On June 1st, 2026, the City Council passed and adopted the City of Mesa budget for the fiscal year ending June",
    },
  },
  2026: {
    doc: DOCS.ebp2026,
    deadlinesPage: 85,
    finalPage: 39,
    tentative: {
      date: "2025-05-19",
      quote:
        "City Council adopts tentative budget None On or before the third Monday in May 19, 2025",
    },
    hearing: {
      date: "2025-06-02",
      quote:
        "City Council holds public hearing and None On or before the 14th day before a June 2, 2025",
    },
    adopted: {
      date: "2025-06-02",
      quote:
        "On June 2nd, 2025, the City Council passed and adopted the City of Mesa budget for the fiscal year ending June",
    },
  },
  2024: {
    doc: DOCS.ebp2024,
    deadlinesPage: 80,
    finalPage: 33,
    tentative: {
      date: "2023-05-15",
      quote:
        "City Council adopts tentative budget None On or before the third Monday in May 15, 2023",
    },
    hearing: {
      date: "2023-06-05",
      quote:
        "City Council holds public hearing and None On or before the 14th day before a June 5, 2023",
    },
    adopted: {
      date: "2023-06-05",
      quote:
        "On June 5th, 2023, the City Council passed and adopted the City of Mesa budget for the fiscal year ending June",
    },
  },
};

function events(ctx: PlaceContext, fy: number): BudgetEvent[] {
  const d = DATES[fy];
  if (!d) return [];
  const table = `Summary of Major Steps and Legal Deadlines in the FY ${fyShort(fy)} Budget Process`;
  const deadlines = (quote: string) => ({
    doc: d.doc.id,
    page: d.deadlinesPage,
    pageLabel: folioLabel(ctx, d.doc.id, d.deadlinesPage),
    table,
    row: null,
    column: "Date Completed",
    quote,
  });
  return [
    quotedEvent(ctx, {
      kind: "floor_vote",
      date: d.tentative.date,
      label:
        "City Council adopts the tentative budget (under Arizona law, the legal ceiling for the final budget)",
      status: "held",
      receipt: deadlines(d.tentative.quote),
    }),
    quotedEvent(ctx, {
      kind: "hearing",
      date: d.hearing.date,
      label: "City Council holds the public hearing on the budget",
      status: "held",
      receipt: deadlines(d.hearing.quote),
    }),
    quotedEvent(ctx, {
      kind: "adopted",
      date: d.adopted.date,
      label: "City Council adopts the final budget",
      status: "held",
      receipt: {
        doc: d.doc.id,
        page: d.finalPage,
        pageLabel: folioLabel(ctx, d.doc.id, d.finalPage),
        table: "Final Budget",
        row: null,
        column: null,
        quote: d.adopted.quote,
      },
    }),
  ];
}

// ---------------------------------------------------------------------------------------------
// Cycles
// ---------------------------------------------------------------------------------------------

const TENTATIVE = "Tentative budget";

const TENTATIVE_NOTE =
  "The tentative budget is the budget the City Council tentatively adopts in May under Arizona law; it sets the legal ceiling for the final budget. It is recorded on the proposed side (stage proposed), from the Auditor General schedules the City files with it, never as an adopted budget. The City Manager's proposal that precedes it is posted only on mesa.legistar.com, which refuses this workspace (an Akamai 403 on its robots.txt), so it is not recorded.";

const COMMON_NOTES = [
  "Mesa adopts one all-inclusive annual budget for every City fund, as Arizona's constitution and statutes require: the General Fund, the City-owned utilities (electric, gas, water, wastewater and solid waste, in the Utility Fund), restricted, grant, trust, debt service and capital (bond and obligation) funds and a contingency. Arizona's budget law sets the total as a ceiling on the year's expenditures.",
  "Each year's tentative budget (May) and final budget (June) are recorded as separate snapshots; the stage comes from each document's edition, never from a column header alone.",
  "Revenue tables are the budget's revenue estimates, recorded under the lead's ruling and labeled \"Budgeted revenue estimate (...)\"; they are not collections.",
  "The summary of the tentative budget and the notice of the public hearing are published twice after the tentative adoption (for FY 2027, May 23 and May 30, 2026); they are not recorded as events, because the shared timeline places a notice before the Council's votes.",
];

const CYCLE_NOTES: Record<number, string[]> = {
  2027: [
    'The final budget\'s Auditor General schedules posted for FY 2026/27 (fy2627-final-auditor-general.pdf, "Fiscal Year 2026/27 - Final") print the same figures as the tentative schedules on every page and still head the budget year\'s columns "FY 2026/27 Proposed" and say "As of the date the proposed budget was prepared"; they are not read as the adopted budget. The adopted snapshot comes from the Executive Budget Plan, whose schedules print "Fiscal Year 2026/27 - Adopted" and "FY 2026/27 Adopted Budget", and whose figures equal the tentative budget\'s in every table read here (total $2,870,000,000).',
    "The FY 2026/27 Executive Budget Plan prints no Schedule A or Schedule G among its financial schedules; its FTE table (Figure 26, \"Budgeted FY 2026/27\") names no stage, so adopted positions are not recorded for FY 2027 (the tentative schedules' 4,816.8 FTE equals that table's total).",
  ],
  2026: [
    "The FY 2025/26 tentative and adopted Auditor General schedules linked from the Budget Documents page answer HTTP 404, so there is no tentative snapshot; the adopted snapshot comes from the Executive Budget Plan.",
  ],
  2025: [
    'The FY 2024/25 Executive Budget Plan link answers HTTP 404. The adopted snapshot comes from the final budget\'s Auditor General schedules ("Fiscal Year 2024/25 - Final"), whose budget-year columns are headed "FY 2024/25 Adopted Budget" and whose narrative says "the Adopted budget"; its figures equal the tentative budget\'s in every table read here.',
  ],
  2024: [
    'The adopted snapshot comes from the adopted Auditor General schedules ("Fiscal Year 2023/24 - Adopted", columns "FY 2023/24 Adopted Budget"); they differ from the tentative schedules in the General Fund by department (Schedule E: $516,367,045 adopted, $516,337,091 tentative) and in transfers, with the same total ($2,560,000,000). The FY 2023/24 Executive Budget Plan, read here only for the dates, prints a different adopted revenue estimate ($1,519,035,000 against the schedules\' $1,558,611,389: $35,596,437 less in grant funds and $3,979,952 less in restricted funds) and heads its Schedule G "Fiscal Year 2023/24 - Tentative"; the schedules the City filed as adopted are used.',
  ],
  2023: [
    'The FY 2022/23 Executive Budget Plan link answers HTTP 404, and the Auditor General schedules posted as "Adopted" for FY 2022/23 (fy22-23-adopted-auditor-general.pdf) head every budget-year column "FY 2022/23 Proposed" and print the tentative schedules\' figures, so they are not read as the adopted budget. The adopted snapshot is the "FY 2022/23 Adopted Budget" column of the FY 2023/24 adopted schedules (prior_year_restated): that set restates the prior year, and its department lines may follow the FY 2023/24 organization. Its Schedule F counts the $80,859,836 contingency in the department total ($2,300,000,000).',
    "The tentative budget's schedules by fund and department print no contingency for FY 2022/23 (Schedule A prints $80,859,836), so their department table totals $2,219,140,164 on a basis without the contingency, beside Schedule A's $2,300,000,000.",
  ],
  2022: [
    'The FY 2021/22 tentative Auditor General schedules head the budget year\'s columns "FY 2021/22 Adopted" (a tentative edition with an "adopted" column header), so they are not read; the Executive Budget Plan link answers HTTP 404. The adopted snapshot comes from the adopted schedules ("Fiscal Year 2021/22 - Adopted", columns "FY 2021/22 Adopted Budget"), which differ from the tentative file in their prior-year and fund-balance figures.',
  ],
};

function tentative(ctx: PlaceContext, d: ScheduleDoc, L: FormsLayout): BudgetSnapshot {
  return formsSnapshot(ctx, d, L, {
    id: `fy${d.fiscalYear}-tentative`,
    stageLabel: TENTATIVE,
    notes: [TENTATIVE_NOTE],
  });
}

function snapshots(ctx: PlaceContext, fy: number): BudgetSnapshot[] {
  const plan = (d: ScheduleDoc, L: PlanLayout) =>
    planSnapshot(ctx, d, L, {
      stageLabel: "Adopted budget (Executive Budget Plan)",
      notes: [],
    });
  switch (fy) {
    case 2027:
      return [tentative(ctx, DOCS.t2027, FORMS_2027), plan(DOCS.ebp2027, PLAN_2027)];
    case 2026:
      return [plan(DOCS.ebp2026, PLAN_2026)];
    case 2025:
      return [
        tentative(ctx, DOCS.t2025, FORMS_2025),
        formsSnapshot(ctx, DOCS.f2025, FORMS_2025, {
          id: "fy2025-adopted",
          stageLabel: "Final budget (Auditor General schedules)",
          notes: [],
        }),
      ];
    case 2024:
      return [
        tentative(ctx, DOCS.t2024, FORMS_2023_2024),
        formsSnapshot(ctx, DOCS.a2024, FORMS_2023_2024, {
          id: "fy2024-adopted",
          stageLabel: "Adopted budget (Auditor General schedules)",
          notes: [],
        }),
      ];
    case 2023:
      return [
        tentative(ctx, DOCS.t2023, FORMS_2023_2024),
        formsSnapshot(ctx, DOCS.a2024, FORMS_2023_2024, {
          id: "fy2023-adopted",
          restated: true,
          stageLabel:
            'Adopted budget, as restated in the FY 2023/24 adopted schedules\' "FY 2022/23 Adopted Budget" column',
          notes: [
            "Read from the next year's adopted Auditor General schedules because this year's own adopted documents cannot be used (see the cycle notes). Positions are not restated there, so none are recorded.",
          ],
        }),
      ];
    case 2022:
      return [
        formsSnapshot(ctx, DOCS.a2022, FORMS_2023_2024, {
          id: "fy2022-adopted",
          stageLabel: "Adopted budget (Auditor General schedules)",
          notes: [],
        }),
      ];
    default:
      throw new Error(`No cycle for FY ${fy}`);
  }
}

const YEARS = [2027, 2026, 2025, 2024, 2023, 2022];

function cycle(ctx: PlaceContext, fy: number): CycleDraft {
  return {
    cycle: `fy${fy}`,
    cycleLabel: `Fiscal year ${fyShort(fy)} (July 1, ${fy - 1} to June 30, ${fy})`,
    cadence: "annual",
    events: events(ctx, fy),
    snapshots: snapshots(ctx, fy),
    notes: [...COMMON_NOTES, ...(CYCLE_NOTES[fy] ?? [])],
  };
}

export const MESA: PlaceBudgetSpec = {
  placeId: "0446000",
  placeName: "Mesa",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  secondReadingFingerprint: true,
  cycles: (ctx) => YEARS.map((fy) => cycle(ctx, fy)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "The budget is a plan adopted before the year and, under Arizona law, a ceiling on spending; Census counts what was spent. Mesa's spending runs well below the budget: the FY 2023/24 adopted Schedule A prints FY 2022/23 projected expenditures of $1,549,334,582 against that year's $2,300,000,000 adopted budget.",
          "Capital projects are budgeted in full in the bond and obligation funds and the capital funds, whether or not the work is done in the year; Census counts the year's capital outlay.",
          "The City-owned utilities (electric, gas, water, wastewater) are in the budget's Utility Fund and outside Census general expenditure.",
          "The contingency appropriation (FY 2023/24: $87,210,986) is budgeted but not spent unless the Council moves it.",
          "Debt service: principal payments are in the budget; Census counts interest as expenditure and principal outside it.",
          "Internal service and self-insurance trust funds (fleet, warehouse, employee benefits, liability, workers' compensation) budget costs that the paying departments budget again; Census counts each dollar once.",
        ],
      },
    ],
    unavailable: null,
  },
};
