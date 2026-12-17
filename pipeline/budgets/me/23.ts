// Maine (state government). Fiscal year July 1 to June 30, named for the year it ends. Maine
// budgets two fiscal years at a time: the Governor submits a unified biennial budget bill (the
// "Governor's bill") early in the first session of each Legislature, and the Legislature enacts it
// by June 30; since 2021 it has done so in two laws, a first biennial budget in March and a second
// in June or July. Every document is read from legislature.maine.gov (./documents.ts); the stage
// comes from each document's edition, never from a column heading. Each biennium is one cycle
// (`fy2026-2027`, cadence biennial) with one snapshot per fiscal year and stage (role
// biennium_year): the documents print every figure for each fiscal year, so nothing is two-year.
//
// - Proposed: Part A of the Governor's recommended budget (Bureau of the Budget), which prints a
//   "Department Summary" for each department: all funds, General Fund and positions (legislative
//   count), in the columns "Budgeted 2025-26" and "Budgeted 2026-27". Part A prints no statewide
//   total, so each total is the sum of the departments' printed figures (derived, citing each).
//   The budgeted revenue estimate is OFPR's General Fund Status with the Governor's proposal:
//   General Fund undedicated revenue, the Revenue Forecasting Committee's forecast plus the
//   proposal's revenue changes.
// - Adopted: OFPR's compilation of the appropriations enacted through the end of the session that
//   enacted the biennial budget. For 2020-2021 and 2026-2027 OFPR published that edition of its
//   all-funds compilation ("Total Appropriations & Allocations, All Funds"): all funds and General
//   Fund by department, and all funds by fund. For 2022-2023 and 2024-2025 it published only the
//   General Fund compilation ("General Fund Appropriations") as of that session (its all-funds
//   compilations for those bienniums were published after the next session's supplemental budget,
//   which is not the enacted budget): General Fund and positions by department. The budgeted
//   revenue estimate is OFPR's General Fund Status as of the same session, whose TOTAL
//   APPROPRIATIONS must equal the compilation's General Fund total.
// - Vetoes (the lead's clarification): OFPR's compilations list each appropriation by the public
//   law that made it, so a bill whose veto was sustained (which never became law) is not in them;
//   each budget law's bill page must read "Governor's Action: Signed", or the cycle stops. Nothing
//   is subtracted.
// - Dates: the day the Governor's bill was presented in the House (the printed bill), and each
//   budget law's enactment (its bill page).
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { quotedEvent } from "../lib/build.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { BIENNIUMS, DOCUMENTS, ids, type MeBiennium } from "./documents.ts";
import { DEPARTMENT_ALIASES, FUND_ALIASES } from "./names.ts";
import {
  readBillCover,
  readBillDisposition,
  readGfStatus,
  readPartA,
  readToc,
  type Cell,
  type GfStatus,
  type PartADepartment,
  type StatusRow,
  type Toc,
  type TocRow,
} from "./readers.ts";

const BASIS = {
  partA: {
    key: "me-governor-part-a",
    text: "The Governor's recommended budget, Part A: every department's Department Summary, all funds the department is budgeted in (General Fund, Highway Fund, federal funds, other special revenue, internal service and enterprise funds), added up. Internal service funds are budgeted where they are spent and again in the departments that pay them, so those dollars count twice. Departments budgeted only in the separate Highway Fund bill (the Department of Transportation in most years) are not in Part A",
    positions:
      'Positions in the Governor\'s recommended budget, Part A, as each Department Summary prints them ("Positions - LEGISLATIVE COUNT": authorized permanent positions, each counted as one), added up; seasonal and limited-period positions ("FTE COUNT") are not included',
  },
  enacted: {
    key: "me-ofpr-enacted",
    allFunds:
      "Every appropriation and allocation enacted for the year through the end of the session that enacted the biennial budget, all funds, as the Office of Fiscal and Program Review compiles them: the biennial budget laws, the Highway Fund budget and every other law of the session that appropriates. Internal service funds and transfers between funds count where each is appropriated, so some dollars count twice. Later supplemental budgets are not included",
    generalFund:
      "General Fund appropriations enacted for the year through the end of the session that enacted the biennial budget, as the Office of Fiscal and Program Review compiles them: the biennial budget laws and every other law of the session that appropriates. Later supplemental budgets are not included",
    positions:
      'General Fund positions enacted for the year (the compilation\'s "Positions - Leg. Count": authorized permanent positions, each counted as one), as the Office of Fiscal and Program Review compiles them; seasonal and limited-period positions ("FTE Count") are not included',
  },
  revenue: {
    key: "me-general-fund-undedicated-revenue",
    text: "Budgeted revenue estimate: General Fund undedicated revenue as the Office of Fiscal and Program Review's General Fund Status prints it, the Revenue Forecasting Committee's forecast plus the revenue changes of the budget (and, for the enacted budget, the committee's later revision and the session's other laws). An estimate, not collections",
  },
};

const STATUS_TABLE = "General Fund Status - Fund Balance Summary: Undedicated Revenue";
const REVENUE_TITLE = `Budgeted revenue estimate (${STATUS_TABLE})`;

const fyLabel = (fy: number) => `fiscal year ${fy - 1}-${String(fy).slice(2)}`;

function allPages(ctx: PlaceContext, doc: string, upTo?: number): string[] {
  const n = Math.min(ctx.doc(doc).document.pages ?? 0, upTo ?? Infinity);
  const out: string[] = [];
  for (let p = 1; p <= n; p++) out.push(ctx.pageText(doc, p));
  return out;
}

/** "printed page A - 106", from Part A's folio at the foot of the page. */
function partAPageLabel(text: string, page: number): string {
  const m = /^\s*(A - \d+)\s*$/m.exec(text.split("\n").slice(-8).join("\n"));
  return m ? `printed page ${m[1]}` : `PDF page ${page}`;
}

/** "table of contents, page 2 of 9", from the compilation's footer. */
function tocPageLabel(text: string, page: number): string {
  const m = /Table of Contents - (Page \d+ of \d+)/.exec(text);
  return m
    ? `table of contents, ${(m[1] ?? "").toLowerCase()}`
    : `table of contents (PDF page ${page})`;
}

function derivedSum(
  inputs: BudgetValue[],
  at: { doc: string; table: string; column: string },
  method: string,
  precision: number,
): BudgetValue {
  const first = inputs[0]?.receipt;
  const last = inputs.at(-1)?.receipt;
  if (!first || !last) throw new Error(`${at.table}: nothing to add`);
  const raw = inputs.reduce((sum, v) => sum + v.amount, 0);
  const amount = precision >= 1 ? raw : Number(raw.toFixed(3));
  return {
    amount,
    receipt: {
      doc: at.doc,
      page: first.page,
      pageLabel: `sum of figures printed from ${first.pageLabel} to ${last.pageLabel}`,
      table: at.table,
      row: null,
      column: at.column,
      derived: { method, inputs: inputs.map((v) => v.receipt as BudgetCite) },
    },
  };
}

function table(
  id: string,
  meta: Pick<BudgetTable, "measure" | "scope" | "dimension" | "basisKey" | "precision" | "title">,
  total: BudgetValue,
  lines: BudgetLine[],
): BudgetTable {
  return { id, ...meta, total, lines };
}

function totalOf(t: BudgetTable, basis: string): BudgetTotal {
  return { measure: t.measure, scope: t.scope, basisKey: t.basisKey, basis, value: t.total };
}

function line(original: string, name: { name: string; key: string }, v: BudgetValue): BudgetLine {
  return { key: name.key, name: name.name, original, amount: v.amount, receipt: v.receipt };
}

// ---------------------------------------------------------------------------------------------
// Proposed: the Governor's Part A

function proposedSnapshot(
  ctx: PlaceContext,
  b: MeBiennium,
  y: 0 | 1,
  depts: PartADepartment[],
  status: GfStatus,
): BudgetSnapshot {
  const fy = b.years[y];
  const id = ids(b);
  const k = y + 2;
  const column = depts[0]?.columns[k] ?? "";
  if (column !== `Budgeted ${fy - 1}-${String(fy).slice(2)}`)
    throw new Error(`${id.partA}: column ${k} is "${column}", not the budget year ${fy}`);
  const title = `${b.partA.title}: Department Summary`;
  const cite = (d: PartADepartment, row: string): BudgetCite => ({
    doc: id.partA,
    page: d.page,
    pageLabel: partAPageLabel(ctx.pageText(id.partA, d.page), d.page),
    table: `${title} (${d.name})`,
    row,
    column,
  });
  const value = (c: Cell, at: BudgetCite): BudgetValue => ({ amount: c.value, receipt: at });

  const build = (
    pick: (d: PartADepartment) => { cell: Cell | null | undefined; row: string } | null,
  ): BudgetLine[] =>
    depts.flatMap((d) => {
      const got = pick(d);
      if (!got?.cell || got.cell.value === 0) return [];
      const name = normalizeLabel(d.name, DEPARTMENT_ALIASES);
      return [line(d.name, name, value(got.cell, cite(d, got.row)))];
    });

  const allLines = build((d) => ({
    cell: d.allFunds.total[k],
    row: "Department Summary - All Funds: Total",
  }));
  const gfLines = build((d) =>
    d.generalFund
      ? { cell: d.generalFund.total[k], row: "Department Summary - GENERAL FUND: Total" }
      : null,
  );
  const posLines = build((d) => ({
    cell: d.allFunds.positions?.[k],
    row: "Department Summary - All Funds: Positions - LEGISLATIVE COUNT",
  }));
  const gfPosLines = build((d) =>
    d.generalFund
      ? {
          cell: d.generalFund.positions?.[k],
          row: "Department Summary - GENERAL FUND: Positions - LEGISLATIVE COUNT",
        }
      : null,
  );
  const sum = (lines: BudgetLine[], what: string, precision: number) =>
    derivedSum(
      lines.map((l) => ({ amount: l.amount, receipt: l.receipt })),
      { doc: id.partA, table: `${title}s: ${what}`, column },
      `proposed ${what} for ${fyLabel(fy)} = the sum of the ${lines.length} departments' Department Summary figures that the Governor's recommended Part A prints in the column "${column}"; Part A prints no statewide total`,
      precision,
    );
  const tAll = table(
    "appropriations-by-department",
    {
      measure: "spending",
      scope: "all_funds",
      dimension: "department",
      basisKey: BASIS.partA.key,
      precision: 1,
      title: `${title}s, All Funds: Total`,
    },
    sum(allLines, "all-funds appropriations and allocations", 1),
    allLines,
  );
  const tGf = table(
    "general-fund-by-department",
    {
      measure: "spending",
      scope: "general_fund",
      dimension: "department",
      basisKey: BASIS.partA.key,
      precision: 1,
      title: `${title}s, GENERAL FUND: Total`,
    },
    sum(gfLines, "General Fund appropriations", 1),
    gfLines,
  );
  const tPos = table(
    "positions-by-department",
    {
      measure: "positions",
      scope: "all_funds",
      dimension: "department",
      basisKey: BASIS.partA.key,
      precision: 0.001,
      title: `${title}s, All Funds: Positions - LEGISLATIVE COUNT`,
    },
    sum(posLines, "positions (legislative count), all funds", 0.001),
    posLines,
  );
  const tGfPos = table(
    "general-fund-positions-by-department",
    {
      measure: "positions",
      scope: "general_fund",
      dimension: "department",
      basisKey: BASIS.partA.key,
      precision: 0.001,
      title: `${title}s, GENERAL FUND: Positions - LEGISLATIVE COUNT`,
    },
    sum(gfPosLines, "positions (legislative count), General Fund", 0.001),
    gfPosLines,
  );
  const revenue = revenueTable(b, fy, id.proposedStatus, b.proposedStatus.title, status);
  const statusTotal = statusCell(status, status.totalAppropriations, fy, id.proposedStatus);
  const hasTransportation = depts.some((d) => /^Transportation, Department of$/.test(d.name));
  return {
    id: `fy${fy}-proposed`,
    fiscalYear: fy,
    stage: "proposed",
    stageLabel: `Governor's Recommended Biennial Budget ${b.label} (LD ${b.governorsBill.ld})`,
    role: "biennium_year",
    columnLabel: `${b.partA.title}: ${column}`,
    totals: [
      totalOf(tAll, BASIS.partA.text),
      totalOf(tGf, BASIS.partA.text),
      totalOf(tPos, BASIS.partA.positions),
      totalOf(tGfPos, BASIS.partA.positions),
      totalOf(revenue, BASIS.revenue.text),
    ],
    tables: [tAll, tGf, tPos, tGfPos, revenue],
    notes: [
      `The Governor's recommended budget for the ${b.label} biennium (LD ${b.governorsBill.ld}, the Governor's bill), Part A as the Bureau of the Budget prepared it: each department's Department Summary, column "${column}". Part A prints no statewide total, so each total here is the sum of the ${depts.length} departments' printed figures, derived and citing each.`,
      hasTransportation
        ? "This Part A prints a Department Summary for the Department of Transportation, Highway Fund included (the Highway Fund allocations are proposed in the separate Highway Fund bill), so it is included."
        : "The Department of Transportation is budgeted in the separate Highway Fund bill and has no Department Summary in this Part A, so it is not included; Highway Fund amounts of the departments in Part A are.",
      `General Fund: OFPR's General Fund Status with the Governor's proposal ("${status.edition}") prints TOTAL APPROPRIATIONS of $${statusTotal.printed.replace(/^\$/, "")} for ${fyLabel(fy)}; the Part A Department Summaries add up to $${tGf.total.amount.toLocaleString("en-US")}. The two are kept apart (only Part A's is recorded as a total): neither document explains the difference.`,
      'Positions are the legislative count, authorized permanent positions each counted as one, as Part A prints them ("Positions - LEGISLATIVE COUNT"); seasonal and limited-period positions (the "FTE COUNT") are not included.',
      `Revenue: "${REVENUE_TITLE}", General Fund undedicated revenue in OFPR's General Fund Status with the Governor's proposal, column "${statusColumn(fy)}": the Revenue Forecasting Committee's forecast plus the proposal's revenue changes, line by line as printed. Only the General Fund's revenue is recorded.`,
    ],
  };
}

// ---------------------------------------------------------------------------------------------
// Revenue: OFPR's General Fund Status

const statusColumn = (fy: number) => `FY ${String(fy).slice(2)}`;

function statusCell(status: GfStatus, row: StatusRow, fy: number, doc: string): Cell {
  const at = status.columns.indexOf(statusColumn(fy));
  const cell = row.cells[at];
  if (at < 0 || !cell) throw new Error(`${doc}: no ${statusColumn(fy)} column`);
  return cell;
}

function revenueTable(
  b: MeBiennium,
  fy: number,
  doc: string,
  docTitle: string,
  status: GfStatus,
): BudgetTable {
  const column = `${docTitle}: ${statusColumn(fy)}`;
  const cite = (row: string): BudgetCite => ({
    doc,
    page: 1,
    pageLabel: "page 1",
    table: STATUS_TABLE,
    row,
    column,
  });
  const lines: BudgetLine[] = status.revenue.flatMap((r) => {
    const c = statusCell(status, r, fy, doc);
    if (c.value === 0) return [];
    return [line(r.label, normalizeLabel(r.label), { amount: c.value, receipt: cite(r.label) })];
  });
  const sub = statusCell(status, status.revenueSubtotal, fy, doc);
  return table(
    "budgeted-revenue-estimate",
    {
      measure: "revenue",
      scope: "general_fund",
      dimension: "category",
      basisKey: BASIS.revenue.key,
      precision: 1,
      title: REVENUE_TITLE,
    },
    { amount: sub.value, receipt: cite("Subtotal - Undedicated Revenue") },
    lines,
  );
}

// ---------------------------------------------------------------------------------------------
// Adopted: OFPR's compilations

function tocColumn(toc: Toc, y: 0 | 1, fy: number, doc: string): string {
  const c = toc.columns[y];
  if (!c.startsWith(`${fy - 1}-`) || !`${fy}`.endsWith(c.split("-")[1] ?? "x"))
    throw new Error(`${doc}: column "${c}" is not ${fyLabel(fy)}`);
  return c;
}

function adoptedSnapshot(
  ctx: PlaceContext,
  b: MeBiennium,
  y: 0 | 1,
  toc: Toc,
  status: GfStatus,
): BudgetSnapshot {
  const fy = b.years[y];
  const id = ids(b);
  const doc = id.enacted;
  const column = tocColumn(toc, y, fy, doc);
  const allFunds = b.enacted.kind === "all_funds";
  const title = allFunds
    ? `Appropriations and Allocations by Department - ${b.label} Biennium, Table of Contents`
    : `General Fund Appropriations By Department - ${b.label} Biennium, Table of Contents`;
  const cite = (r: TocRow, row: string): BudgetCite => ({
    doc,
    page: r.page,
    pageLabel: tocPageLabel(ctx.pageText(doc, r.page), r.page),
    table: title,
    row,
    column,
  });
  const value = (r: TocRow, row: string): BudgetValue => ({
    amount: r.cells[y].value,
    receipt: cite(r, row),
  });
  const grand = toc.blocks.at(-1);
  if (!grand || grand.name !== "GRAND TOTALS - ALL DEPARTMENTS")
    throw new Error(`${doc}: the contents do not end with GRAND TOTALS - ALL DEPARTMENTS`);
  const depts = toc.blocks.slice(0, -1);
  const one = (rows: TocRow[], label: string, where: string): TocRow => {
    const found = rows.filter((r) => r.label === label);
    if (found.length !== 1 || !found[0])
      throw new Error(`${doc} ${where}: ${found.length} "${label}" rows, expected 1`);
    return found[0];
  };
  const optional = (rows: TocRow[], label: string, where: string): TocRow | null =>
    rows.some((r) => r.label === label) ? one(rows, label, where) : null;
  const deptLines = (label: string, need: boolean): BudgetLine[] =>
    depts.flatMap((d) => {
      const r = need ? one(d.rows, label, d.name) : optional(d.rows, label, d.name);
      if (!r || r.cells[y].value === 0) return [];
      return [
        line(d.name, normalizeLabel(d.name, DEPARTMENT_ALIASES), value(r, `${d.name}: ${label}`)),
      ];
    });

  const tables: BudgetTable[] = [];
  const totals: BudgetTotal[] = [];
  const meta = (
    measure: BudgetTable["measure"],
    scope: BudgetTable["scope"],
    dimension: BudgetTable["dimension"],
    precision: number,
    t: string,
  ) => ({ measure, scope, dimension, basisKey: BASIS.enacted.key, precision, title: t });
  let gfTotal: BudgetValue;
  if (allFunds) {
    const grandValue = value(toc.grandTotal, "GRAND TOTALS - ALL DEPARTMENTS");
    const gfRow = one(grand.rows, "GENERAL FUND", "GRAND TOTALS");
    gfTotal = value(gfRow, "GRAND TOTALS - ALL DEPARTMENTS: GENERAL FUND");
    const funds = grand.rows.filter(
      (r) => !r.label.startsWith("SUBTOTAL - ") && r.cells[y].value !== 0,
    );
    const tAll = table(
      "appropriations-by-department",
      meta("spending", "all_funds", "department", 1, `${title}: DEPARTMENT TOTAL`),
      grandValue,
      deptLines("DEPARTMENT TOTAL", true),
    );
    const tGf = table(
      "general-fund-by-department",
      meta("spending", "general_fund", "department", 1, `${title}: GENERAL FUND`),
      gfTotal,
      deptLines("GENERAL FUND", false),
    );
    const tFund = table(
      "appropriations-by-fund",
      meta("spending", "all_funds", "fund", 1, `${title}: GRAND TOTALS - ALL DEPARTMENTS`),
      grandValue,
      funds.map((r) =>
        line(
          r.label,
          normalizeLabel(r.label, FUND_ALIASES),
          value(r, `GRAND TOTALS - ALL DEPARTMENTS: ${r.label}`),
        ),
      ),
    );
    tables.push(tAll, tGf, tFund);
    totals.push(totalOf(tAll, BASIS.enacted.allFunds), totalOf(tGf, BASIS.enacted.generalFund));
  } else {
    gfTotal = value(toc.grandTotal, "GRAND TOTALS - ALL DEPARTMENTS: Grand Total");
    const posRow = one(grand.rows, "Positions - Leg. Count", "GRAND TOTALS");
    const tGf = table(
      "general-fund-by-department",
      meta("spending", "general_fund", "department", 1, `${title}: Department Total`),
      gfTotal,
      deptLines("Department Total", true),
    );
    const tPos = table(
      "general-fund-positions-by-department",
      meta("positions", "general_fund", "department", 0.001, `${title}: Positions - Leg. Count`),
      value(posRow, "GRAND TOTALS - ALL DEPARTMENTS: Positions - Leg. Count"),
      deptLines("Positions - Leg. Count", false),
    );
    tables.push(tGf, tPos);
    totals.push(totalOf(tGf, BASIS.enacted.generalFund), totalOf(tPos, BASIS.enacted.positions));
  }
  // OFPR's General Fund Status as of the same session must print the same General Fund total.
  const statusTotal = statusCell(status, status.totalAppropriations, fy, id.enactedStatus);
  if (statusTotal.value !== gfTotal.amount)
    throw new Error(
      `${id.enactedStatus}: TOTAL APPROPRIATIONS ${statusTotal.printed} for ${fyLabel(fy)} differs from the compilation's General Fund total ${gfTotal.amount}`,
    );
  const revenue = revenueTable(b, fy, id.enactedStatus, b.enactedStatus.title, status);
  tables.push(revenue);
  totals.push(totalOf(revenue, BASIS.revenue.text));

  const lawList = b.laws.map((l) => `LD ${l.ld}`).join(" and ");
  return {
    id: `fy${fy}-adopted`,
    fiscalYear: fy,
    stage: "adopted",
    stageLabel: `Enacted: appropriations through the ${b.legislature} Legislature's budget session (${b.enactedStatus.edition.replace(/^Through /, "through ")})`,
    role: "biennium_year",
    columnLabel: `${b.enacted.title}: ${column}`,
    totals,
    tables,
    notes: [
      `Enacted: OFPR's compilation "${b.enacted.title}", column "${column}": every appropriation enacted for ${fyLabel(fy)} through the session that enacted the biennial budget (${lawList}), including the session's other laws that appropriate. Supplemental budgets of the next session amend the enacted budget and are not included.`,
      allFunds
        ? 'All funds by department and General Fund by department are the "DEPARTMENT TOTAL" and "GENERAL FUND" rows of the compilation\'s table of contents, and all funds by fund its "GRAND TOTALS - ALL DEPARTMENTS" rows (subtotals left out); the department lines add up exactly to the printed grand totals. The first department, Administrative and Financial Services, "Includes Departments and Agencies - Statewide".'
        : `OFPR published no all-funds compilation as of this session (its all-funds compilations for ${b.label} were published after the next session's supplemental budget), so only the General Fund is recorded: the "Department Total" and "Positions - Leg. Count" rows of the General Fund compilation's table of contents, which add up exactly to its printed grand totals. Positions are authorized permanent positions paid from the General Fund, each counted as one; the "FTE Count" (seasonal and limited-period positions) is not included.`,
      `OFPR's General Fund Status as of the same session ("${status.edition}") prints TOTAL APPROPRIATIONS of ${statusTotal.printed} for ${fyLabel(fy)}, the same as the compilation's General Fund total (the place file requires it).`,
      `Vetoes (the lead's clarification): nothing to subtract. OFPR's compilations list each appropriation by the public law that made it, so a bill whose veto was sustained, which never became law, is not in them. The budget laws' bill pages record each as enacted and signed by the Governor (${lawList}); the place file requires that.`,
      `Revenue: "${REVENUE_TITLE}", General Fund undedicated revenue in OFPR's General Fund Status as of the same session, column "${statusColumn(fy)}": the Revenue Forecasting Committee's forecasts plus the enacted revenue changes, line by line as printed. Only the General Fund's revenue is recorded.`,
    ],
  };
}

// ---------------------------------------------------------------------------------------------
// Events and cycles

function events(ctx: PlaceContext, b: MeBiennium): BudgetEvent[] {
  const id = ids(b);
  const cover = readBillCover(ctx.pageText(id.governorsBill, 1), id.governorsBill);
  if (cover.ld !== String(b.governorsBill.ld))
    throw new Error(`${id.governorsBill}: the printed bill is LD ${cover.ld}`);
  const out: BudgetEvent[] = [
    quotedEvent(ctx, {
      kind: "proposed_filed",
      date: cover.date,
      label: `The Governor's biennial budget bill, LD ${cover.ld} (${cover.paper}), is presented in the House of Representatives`,
      status: "held",
      receipt: {
        doc: id.governorsBill,
        page: 1,
        pageLabel: "cover page",
        table: `Legislative Document No. ${cover.ld}`,
        row: null,
        column: null,
        quote: cover.quote,
      },
    }),
  ];
  for (const law of b.laws) {
    const doc = id.law(law);
    const d = readBillDisposition(ctx.htmlText(doc), doc);
    out.push(
      quotedEvent(ctx, {
        kind: "adopted",
        date: d.enacted,
        label: `${law.role} (LD ${law.ld}) enacted as Public Law ${d.enacted.slice(0, 4)}, chapter ${d.chapter}; signed by the Governor ${d.signed === d.enacted ? "the same day" : `on ${d.signed}`}`,
        status: "held",
        receipt: {
          doc,
          page: null,
          pageLabel: "bill page, Text and Disposition",
          table: "Final Disposition",
          row: null,
          column: null,
          quote: d.quote,
        },
      }),
    );
  }
  return out;
}

function cycleFor(ctx: PlaceContext, b: MeBiennium): CycleDraft {
  const id = ids(b);
  const depts = readPartA(allPages(ctx, id.partA), id.partA);
  const proposedStatus = readGfStatus(ctx.pageText(id.proposedStatus, 1), id.proposedStatus);
  const enactedStatus = readGfStatus(ctx.pageText(id.enactedStatus, 1), id.enactedStatus);
  for (const [s, want, doc] of [
    [proposedStatus, b.proposedStatus.edition, id.proposedStatus],
    [enactedStatus, b.enactedStatus.edition, id.enactedStatus],
  ] as const)
    if (s.edition !== want) throw new Error(`${doc}: edition "${s.edition}", expected "${want}"`);
  const toc = readToc(allPages(ctx, id.enacted, 15), id.enacted);
  const [y1, y2] = b.years;
  return {
    cycle: `fy${y1}-${y2}`,
    cycleLabel: `Fiscal years ${y1} and ${y2} (July 1, ${y1 - 1} to June 30, ${y2}), the ${b.label} biennium`,
    cadence: "biennial",
    events: events(ctx, b),
    snapshots: [
      proposedSnapshot(ctx, b, 0, depts, proposedStatus),
      proposedSnapshot(ctx, b, 1, depts, proposedStatus),
      adoptedSnapshot(ctx, b, 0, toc, enactedStatus),
      adoptedSnapshot(ctx, b, 1, toc, enactedStatus),
    ],
    notes: [
      `Maine budgets two fiscal years at a time; every figure here is printed for one fiscal year, so each year is its own snapshot and nothing is a two-year figure. Fiscal year ${y1} runs from July 1, ${y1 - 1} to June 30, ${y1}.`,
      "www.maine.gov, where the Bureau of the Budget posts its budget documents, answers this workspace with a CloudFront 403 bot block, so the Governor's documents are read from the copies on legislature.maine.gov that the Governor's bill points to.",
    ],
  };
}

export const MAINE: PlaceBudgetSpec = {
  placeId: "23",
  placeName: "Maine",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  secondReadingFingerprint: true,
  cycles: (ctx) => BIENNIUMS.map((b) => cycleFor(ctx, b)),
  census: {
    comparisons: [
      {
        fiscalYear: 2021,
        cycle: "fy2020-2021",
        snapshot: "fy2021-adopted",
        differences: [
          "The budget figure is every appropriation and allocation enacted for fiscal year 2021 through the 129th Legislature's first regular session (2019), all funds, as OFPR compiles them; Census counts what the state spent after the year. Fiscal year 2021 is the latest year with an enacted all-funds compilation: for fiscal years 2022 to 2025 OFPR's all-funds compilations include the next session's supplemental budgets.",
          "In the budget figure and not in Census, or counted twice: internal service funds (the Office of Information Services, the Real Property Lease and Central Motor Pool funds, Retiree Health Insurance and others, $295,471,011 in fiscal year 2021), which are billed to the departments that pay them from their own appropriations; the State Alcoholic Beverage Fund (the state's liquor business, outside Census general expenditure); and the Employment Security Trust Fund ($174,350,000, unemployment benefits, a Census insurance trust).",
          "In Census and not in the budget figure: federal grant spending that this compilation does not allocate (for example, federal pandemic relief received in 2020 and 2021, after the 2019 session the compilation covers), capital projects financed by general obligation bonds, and the spending of the University of Maine System, the Maine Community College System and similar bodies from their own revenue (the budget counts only the state's appropriations to them).",
        ],
      },
    ],
    unavailable: null,
  },
};
