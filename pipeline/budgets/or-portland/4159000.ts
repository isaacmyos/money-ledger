// City of Portland, Oregon (4159000). The fiscal year runs July 1 to June 30 and is named for the
// year it ends: FY 2026-27 is fiscal 2027. Under Oregon Local Budget Law (ORS chapter 294) the
// Mayor's Proposed Budget (from FY 2025-26, prepared with the City Administrator) goes in the
// spring to the City Council sitting as the Budget Committee, which hears testimony, amends it and
// approves it in May (the Approved Budget); the Multnomah County Tax Supervising and Conservation
// Commission (TSCC) holds a hearing on the Approved Budget in June, and the Council adopts the
// budget by ordinance before July 1.
//
// What is read, from the City Budget Office's books on portland.gov (./documents.ts): the Mayor's
// Proposed Budget (proposed) and Volume One of the Adopted Budget (adopted), FY 2021-22 to
// FY 2026-27. The stage of every figure comes from the book's edition (its cover and running
// head: "Proposed Budget" or "Adopted Budget"), never from a column heading, and each table's
// budget-year column is required to name the same stage and year. From each book's Financial
// Summaries:
// - Table 2, the Appropriation Schedule (legally required; the adopting ordinance appropriates by
//   it): every bureau's appropriation, all funds, column "Total Appropriation" (FY 2022 to 2026)
//   or "Grand Total" (FY 2027), and the schedule's total. Every bureau's fund rows must add up to
//   the bureau's row in every column, and the bureaus to the total; the total must equal Table 1's
//   total requirements less the debt service reserves and the unappropriated ending fund balance.
// - Table 1, Total City Budget: total requirements (the "total budget" the City reports, which
//   adds debt service reserves and unappropriated balances to the appropriations), and external
//   revenues by source, recorded as "Budgeted revenue estimate (...)" under the lead's revenue
//   ruling.
// - Table 8, Summary of Authorized Positions: FTE by bureau. The adopting ordinance limits each
//   bureau's authorized positions to the number in Table 8, so it is recorded as
//   `authorized_positions` (for the lead's review: see docs/budgets-requests.md).
// - Table 9, General Fund Resources and Requirements: General Fund requirements by bureau and
//   fund-level requirement (contingency, debt service, transfers), with their printed total.
//
// The Approved Budget (the Budget Committee's, in May) is not recorded as a snapshot: no document
// on portland.gov prints its figures. The CBO's approval reports print the total "as filed",
// before the Budget Committee's amendments; the amendment books print each amendment's change but
// no resulting budget; the Adopted Budget books print no Approved column. The Budget Committee's
// action is recorded as an event. See docs/budgets-requests.md.
//
// Not read, and why:
// - FY 2021-22 proposed and FY 2021-22 adopted, FY 2025-26 proposed: Table 9. The FY 2022
//   proposed book prints Table 9 with no column header in its text, and the other two print the
//   requirements as two "Sum:" rows with no total.
// - Volume Two (funds, capital) and Volume Three (program offers): only the summary tables are read.
// - efiles.portlandoregon.gov (the Council's official records, with the ordinances' attachments):
//   its robots.txt, headed "EXCLUDING AI SCRAPERS", disallows every path for named AI agents,
//   Claude's among them; it was not used.
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { lineOf, quotedEvent, totalOf, type TableMeta } from "../lib/build.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  amountOf,
  appropriationSchedule,
  centeredRows,
  checkTwoLevels,
  flatRows,
  lastColumnFigure,
  levelsOf,
  singleIndentPages,
  splitLine,
  type LeveledRow,
  type TextRow,
} from "./books.ts";
import { DOCUMENTS, bookFor, type Book } from "./documents.ts";

const YEARS = [2027, 2026, 2025, 2024, 2023, 2022] as const;

/** "FY 2023-24" for fiscal 2024. */
const fyLabel = (fy: number) => `FY ${fy - 1}-${String(fy).slice(2)}`;

/** Where each table is, by book. Pages are PDF page indexes. */
interface FrameLayout {
  layout: "frame";
  /** Table 1: the page with External Revenues, and the page with the requirements' total. */
  t1: { revenue: number; requirements: number };
  t2: number[];
  /** Table 8's pages, or why it is not read. */
  t8: number[] | { skip: string };
  /** Table 9's two pages, or why it is not read. */
  t9: [number, number] | { skip: string };
}

interface WebLayout {
  layout: "web";
  t1: number;
  t1Requirements: number;
  t2: number[];
  /** Label lines carried over a page break in Table 2 (see `centeredRows`). */
  t2Carry: Readonly<Record<number, number>>;
  t8: number[];
  t9: number[];
}

const LAYOUTS: Record<string, FrameLayout | WebLayout> = {
  "fy2027-adopted": {
    layout: "web",
    t1: 64,
    t1Requirements: 65,
    t2: [66, 67, 68, 69, 70, 71, 72, 73],
    t2Carry: { 71: 1 },
    t8: [113, 114],
    t9: [115, 116, 117],
  },
  "fy2027-proposed": {
    layout: "web",
    t1: 33,
    t1Requirements: 34,
    t2: [35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45],
    t2Carry: { 39: 1, 40: 1, 44: 1 },
    t8: [84, 85],
    t9: [86, 87, 88],
  },
  "fy2026-adopted": {
    layout: "frame",
    t1: { revenue: 116, requirements: 117 },
    t2: [118, 119, 120, 121, 122, 123],
    t8: [146, 147],
    t9: [148, 149],
  },
  "fy2026-proposed": {
    layout: "frame",
    t1: { revenue: 34, requirements: 35 },
    t2: [36, 37, 38, 39, 40, 41],
    t8: [64, 65],
    t9: {
      skip: 'Table 9 prints the General Fund requirements as two "Sum:" rows (bureaus; contingency, debt service and transfers) and no total, so it is not recorded.',
    },
  },
  "fy2025-adopted": {
    layout: "frame",
    t1: { revenue: 106, requirements: 106 },
    t2: [107, 108, 109, 110, 111, 112],
    t8: [134, 135],
    t9: [136, 137],
  },
  "fy2025-proposed": {
    layout: "frame",
    t1: { revenue: 38, requirements: 39 },
    t2: [40, 41, 42, 43, 44, 45],
    t8: [68, 69],
    t9: [70, 71],
  },
  "fy2024-adopted": {
    layout: "frame",
    t1: { revenue: 100, requirements: 100 },
    t2: [101, 102, 103, 104, 105],
    t8: [124],
    t9: [125, 126],
  },
  "fy2024-proposed": {
    layout: "frame",
    t1: { revenue: 32, requirements: 32 },
    t2: [33, 34, 35, 36, 37],
    t8: [56],
    t9: [57, 58],
  },
  "fy2023-adopted": {
    layout: "frame",
    t1: { revenue: 109, requirements: 109 },
    t2: [110, 111, 112, 113, 114],
    t8: [133],
    t9: {
      skip: 'Table 9 (General Fund requirements) is not recorded: this adopted book heads its budget-year column "Proposed FY 2022-23". Its total ($927,444,765) differs from the proposed book\'s ($925,035,333), so the column likely holds the adopted figures, but a column that names the other stage is not used.',
    },
  },
  "fy2023-proposed": {
    layout: "frame",
    t1: { revenue: 42, requirements: 43 },
    t2: [44, 45, 46, 47, 48],
    t8: {
      skip: 'Table 8 (positions) is not recorded: its column headers are misprinted ("Actuals FY 2018-19, Actuals FY 2019-20, Revised FY 2021-22, Proposed FY 2021-22"), so its last column does not name the year it proposes.',
    },
    t9: [68, 69],
  },
  "fy2022-adopted": {
    layout: "frame",
    t1: { revenue: 123, requirements: 123 },
    t2: [124, 125, 126, 127, 128],
    t8: [147],
    t9: {
      skip: 'Table 9 prints the General Fund requirements as two "Sum:" rows (bureaus; contingency, debt service and transfers) and no total, so it is not recorded.',
    },
  },
  "fy2022-proposed": {
    layout: "frame",
    t1: { revenue: 39, requirements: 39 },
    t2: [40, 41, 42, 43, 44],
    t8: [63],
    t9: {
      skip: "Table 9's text prints no column header (the two columns are unlabeled in the PDF's text), so which column is the proposed budget cannot be confirmed from the page, and it is not recorded.",
    },
  },
};

/** One department printed two ways across the books. */
const ALIASES: Readonly<Record<string, string>> = {};

const BASIS = {
  appropriation:
    "Appropriation Schedule (Table 2): every City fund's appropriations by bureau (bureau program expenses, contingency, interfund cash transfers and debt service), the amounts the adopting ordinance appropriates; transfers between funds and internal service charges are counted in both the paying and the receiving fund; leaves out debt service reserves and the unappropriated ending fund balance; Prosper Portland's own budget is not included (the City's General Fund grant to it is)",
  totalBudget:
    "Total City Budget (Table 1, total requirements): the appropriations plus debt service reserves and the unappropriated ending fund balance; the figure the City reports as its total budget, which counts transfers between funds twice",
  externalRevenue:
    "Budgeted revenue estimate, all funds (Table 1, external revenues): taxes, licenses and permits, charges for services, intergovernmental revenue, bond and note proceeds and miscellaneous revenue, as the budget estimates them; leaves out internal revenues (transfers between funds, interagency charges) and the beginning fund balance. An estimate, not actual collections",
  positions:
    "Summary of Authorized Positions (Table 8): full-time equivalent positions authorized in each bureau, regular full-time, part-time and limited-term, not temporary part-time; the adopting ordinance limits each bureau's authorized positions to these numbers",
  generalFund:
    "General Fund requirements (Table 9): bureau expenses in the General Fund plus its contingency, debt service and transfers to other funds; the General Fund's share of the appropriations",
} as const;

const FURNITURE_FOLIO =
  /City of Portland, Oregon\s*[-–]\s*FY 20\d\d-\d\d (Proposed|Adopted) Budget\s+(\d{1,4})\s*$|^\s*(\d{1,4})\s+City of Portland, Oregon|^\s*(\d{1,4})\s*$/m;

/** How a reader finds the page: its printed folio where the page prints one. */
function pageLabelOf(ctx: PlaceContext, doc: string, page: number): string {
  const lines = ctx
    .pageText(doc, page)
    .split("\n")
    .filter((l) => l.trim() !== "");
  for (const l of [...lines.slice(-3), ...lines.slice(0, 3)]) {
    const m = FURNITURE_FOLIO.exec(l);
    const folio = m?.[2] ?? m?.[3] ?? m?.[4];
    if (folio) return `printed page ${folio}`;
  }
  return `PDF page ${page}`;
}

interface Read {
  tables: BudgetTable[];
  totals: BudgetTotal[];
  notes: string[];
  columnLabel: string;
}

function metaFor(
  ctx: PlaceContext,
  b: Book,
  id: string,
  page: number,
  rest: Omit<TableMeta, "id" | "doc" | "page" | "pageLabel" | "aliases">,
): TableMeta {
  return {
    id,
    doc: b.id,
    page,
    pageLabel: pageLabelOf(ctx, b.id, page),
    aliases: ALIASES,
    ...rest,
  };
}

function cite(meta: TableMeta, row: string, column: string): BudgetCite {
  return {
    doc: meta.doc,
    page: meta.page,
    pageLabel: meta.pageLabel,
    table: meta.title,
    row,
    column,
  };
}

/** A table from rows already read: zero rows are left out, as in the shared reader. */
function tableOf(
  ctx: PlaceContext,
  b: Book,
  base: Omit<TableMeta, "doc" | "page" | "pageLabel" | "aliases">,
  rows: { label: string; amount: number; page: number }[],
  total: { label: string; amount: number; page: number },
  column: string,
): BudgetTable {
  const lines: BudgetLine[] = rows
    .filter((r) => r.amount !== 0)
    .map((r) => lineOf(metaFor(ctx, b, base.id, r.page, base), r.label, r.amount, column));
  const totalMeta = metaFor(ctx, b, base.id, total.page, base);
  return {
    id: base.id,
    measure: base.measure,
    scope: base.scope,
    dimension: base.dimension,
    basisKey: base.basisKey,
    precision: base.precision,
    title: base.title,
    total: { amount: total.amount, receipt: cite(totalMeta, total.label, column) },
    lines,
  };
}

/** The stage word and year must be the last column of the table's header. */
function assertHeader(text: string, word: string, fy: number, what: string): void {
  const lines = text.split("\n");
  const words = lines.find(
    (l) => (l.match(/\b(Actuals|Revised|Proposed|Adopted)\b/g) ?? []).length >= 2,
  );
  const years = lines.find((l) => (l.match(/FY 20\d\d-\d\d/g) ?? []).length >= 2);
  const lastWord = words?.match(/\b(Actuals|Revised|Proposed|Adopted)\b/g)?.at(-1);
  const lastYear = years?.match(/FY 20\d\d-\d\d/g)?.at(-1);
  if (lastWord !== word || lastYear !== fyLabel(fy))
    throw new Error(
      `${what}: the last column is "${lastWord} ${lastYear}", expected "${word} ${fyLabel(fy)}"`,
    );
}

function readFrame(ctx: PlaceContext, b: Book, l: FrameLayout): Read {
  const fy = b.fiscalYear;
  const word = b.stage === "proposed" ? "Proposed" : "Adopted";
  const columnLabel = `${word} ${fyLabel(fy)}`;
  const text = (p: number) => ctx.pageText(b.id, p);
  const notes: string[] = [];
  const t1Columns = b.stage === "proposed" ? 4 : 5;

  // Table 2, the Appropriation Schedule.
  const schedule = appropriationSchedule(
    l.t2.map((p) => ({ page: p, text: text(p) })),
    { start: /Expenses\s+Contingency/, columns: 5 },
  );
  const value = (r: TextRow) => amountOf(r.figures.at(-1)?.text ?? "");
  const t2Title = `Table 2, Appropriation Schedule - ${fyLabel(fy)}`;
  const appropriation = tableOf(
    ctx,
    b,
    {
      id: "appropriation-by-bureau",
      measure: "spending",
      scope: "all_funds",
      dimension: "department",
      basisKey: "appropriation-schedule",
      precision: 1,
      title: t2Title,
    },
    schedule.bureaus.map((r) => ({
      label: r.label,
      amount: value(r),
      page: r.page ?? l.t2[0] ?? 0,
    })),
    { label: "Total", amount: value(schedule.total), page: l.t2.at(-1) ?? 0 },
    // The column prints "Total Appropriation" in both editions; it is recorded with the edition and
    // year (see ./aliases.ts), so the proposed book's column names its stage.
    `${word} Budget Appropriation Schedule, ${fyLabel(fy)}: Total Appropriation`,
  );

  // Table 1: requirements (for the total budget and the appropriation check) and external revenues.
  assertHeader(text(l.t1.revenue), word, fy, `${b.id} Table 1`);
  const t1Pages = [...new Set([l.t1.revenue, l.t1.requirements])];
  const t1Row = (label: string): { amount: number; page: number } => {
    const found = t1Pages.flatMap((p) =>
      text(p)
        .split("\n")
        .map((t, i) => splitLine(t, i + 1))
        .filter((r) => r.label === label)
        .map((r) => ({ r, page: p })),
    );
    const one = found[0];
    if (found.length !== 1 || !one)
      throw new Error(`${b.id} Table 1: ${found.length} "${label}" rows`);
    if (one.r.figures.length !== t1Columns)
      throw new Error(
        `${b.id} Table 1: "${label}" has ${one.r.figures.length} figures, expected ${t1Columns}`,
      );
    return { amount: amountOf(one.r.figures.at(-1)?.text ?? ""), page: one.page };
  };
  const totalRequirements = t1Row("Total Requirements");
  const endingBalance = t1Row("Ending Fund Balance").amount;
  const dsReserves = t1Row("Debt Service Reserves").amount;
  if (totalRequirements.amount - endingBalance - dsReserves !== appropriation.total.amount)
    throw new Error(
      `${b.id}: Table 2's total ${appropriation.total.amount} is not Table 1's requirements ${totalRequirements.amount} less the ending fund balance ${endingBalance} and debt service reserves ${dsReserves}`,
    );
  const t1Title = "Table 1, Total City Budget – Resources and Requirements";
  const t1Meta = metaFor(ctx, b, "total-budget", totalRequirements.page, {
    measure: "spending",
    scope: "all_funds",
    dimension: "category",
    basisKey: "total-budget",
    precision: 1,
    title: t1Title,
  });
  const totalBudget: BudgetTotal = {
    measure: "spending",
    scope: "all_funds",
    basisKey: "total-budget",
    basis: BASIS.totalBudget,
    value: {
      amount: totalRequirements.amount,
      receipt: cite(t1Meta, "Total Requirements", columnLabel),
    },
  };

  const revRows = flatRows(text(l.t1.revenue), {
    start: /^\s*External Revenues\s*$/,
    end: /^Total External Revenues$/,
    columns: t1Columns,
  });
  const revTotal = revRows.at(-1);
  if (!revTotal) throw new Error(`${b.id}: no external revenues`);
  const revenue = tableOf(
    ctx,
    b,
    {
      id: "revenue-by-source",
      measure: "revenue",
      scope: "all_funds",
      dimension: "source",
      basisKey: "external-revenues",
      precision: 1,
      title: `Budgeted revenue estimate (${t1Title}: External Revenues)`,
    },
    revRows.slice(0, -1).map((r) => ({ label: r.label, amount: value(r), page: l.t1.revenue })),
    { label: revTotal.label, amount: value(revTotal), page: l.t1.revenue },
    columnLabel,
  );

  const tables = [appropriation, revenue];
  const totals = [
    totalOf(appropriation, BASIS.appropriation),
    totalBudget,
    totalOf(revenue, BASIS.externalRevenue),
  ];

  // Table 8, positions: the budget year is the fourth of five columns (the fifth is the change).
  if (Array.isArray(l.t8)) {
    const t8Rows: (TextRow & { page: number })[] = [];
    for (const [i, p] of l.t8.entries()) {
      const t = text(p);
      assertHeader(t, word, fy, `${b.id} Table 8 p${p}`);
      t8Rows.push(
        ...flatRows(t, {
          start: /^\s*Bureau( FTE)?\s+FY 20\d\d-\d\d/,
          end: i === l.t8.length - 1 ? /^Total$/ : undefined,
          columns: 5,
        }).map((r) => ({ ...r, page: p })),
      );
    }
    const t8Total = t8Rows.at(-1);
    if (!t8Total) throw new Error(`${b.id}: no Table 8`);
    const fte = (r: TextRow) => amountOf(r.figures[3]?.text ?? "");
    const positions = tableOf(
      ctx,
      b,
      {
        id: "authorized-positions-by-bureau",
        measure: "authorized_positions",
        scope: "all_funds",
        dimension: "department",
        basisKey: "table-8-fte",
        precision: 0.01,
        title: "Table 8, Summary of Authorized Positions",
      },
      t8Rows.slice(0, -1).map((r) => ({ label: r.label, amount: fte(r), page: r.page })),
      { label: "Total", amount: fte(t8Total), page: t8Total.page },
      columnLabel,
    );
    tables.push(positions);
    totals.push(totalOf(positions, BASIS.positions));
  } else notes.push(l.t8.skip);

  // Table 9, General Fund requirements.
  if (Array.isArray(l.t9)) {
    const [p1, p2] = l.t9;
    const skip =
      /^\s*(Total Budget|Revised\s+(Proposed|Adopted)|FY 20\d\d-\d\d\s+FY 20\d\d-\d\d|Table 9)\s*$/;
    assertHeader(text(p1), word, fy, `${b.id} Table 9`);
    const rows = [
      ...flatRows(text(p1), { start: /^\s*Requirements\s*$/, skip, columns: 2 }).map((r) => ({
        ...r,
        page: p1,
      })),
      ...flatRows(text(p2), {
        start: /Financial Summaries/,
        skip,
        end: /^General Fund Requirements$/,
        columns: 2,
      }).map((r) => ({ ...r, page: p2 })),
    ];
    const total = rows.at(-1);
    if (!total) throw new Error(`${b.id}: no Table 9`);
    const gf = (r: TextRow) => amountOf(r.figures[1]?.text ?? "");
    const subtotal = /^(Bure ?au Expenditures|Total Bureau Expenses)$/;
    const bureausEnd = rows.findIndex((r) => subtotal.test(r.label));
    const bureauSum = rows.slice(0, bureausEnd).reduce((a, r) => a + gf(r), 0);
    for (const r of rows.filter((x) => subtotal.test(x.label)))
      if (gf(r) !== bureauSum)
        throw new Error(
          `${b.id} Table 9: "${r.label}" prints ${gf(r)}, the bureaus add up to ${bureauSum}`,
        );
    const general = tableOf(
      ctx,
      b,
      {
        id: "general-fund-requirements",
        measure: "spending",
        scope: "general_fund",
        dimension: "department",
        basisKey: "general-fund-requirements",
        precision: 1,
        title: "Table 9, General Fund Resources and Requirements: Requirements",
      },
      rows
        .slice(0, -1)
        .filter((r) => !subtotal.test(r.label))
        .map((r) => ({ label: r.label, amount: gf(r), page: r.page })),
      { label: total.label, amount: gf(total), page: total.page },
      columnLabel,
    );
    tables.push(general);
    totals.push(totalOf(general, BASIS.generalFund));
  } else notes.push(l.t9.skip);

  return { tables, totals, notes, columnLabel };
}

function readWeb(ctx: PlaceContext, b: Book, l: WebLayout): Read {
  const fy = b.fiscalYear;
  const columnLabel = `${fyLabel(fy)} ${b.stage === "proposed" ? "Proposed" : "Adopted"} Budget`;
  const text = (p: number) => ctx.pageText(b.id, p);
  const pagesOf = (ps: number[]) => ps.map((p) => ({ page: p, text: text(p) }));
  const notes: string[] = [];
  const header = new RegExp(
    `${fyLabel(fy)} ${b.stage === "proposed" ? "Proposed" : "Adopted"}\\s*$`,
  );
  const headerCheck = (p: number, what: string) => {
    if (
      !text(p)
        .split("\n")
        .some((x) => header.test(x))
    )
      throw new Error(`${b.id} ${what}: the last column is not "${fyLabel(fy)} ${b.stage}"`);
  };

  /**
   * Rows with their level and their figure in the right-most column, the total row last, checked
   * level against level (`checkTwoLevels`). A page whose rows share one indentation could be
   * either level: the one reading that adds up is taken, and two readings that add up stop the place.
   */
  const leveled = (rows: TextRow[], precision: number, what: string): LeveledRow[] => {
    const edge = new Map<number | undefined, number>();
    for (const r of rows)
      edge.set(r.page, Math.max(edge.get(r.page) ?? 0, r.figures.at(-1)?.end ?? 0));
    const body = rows.slice(0, -1);
    const single = singleIndentPages(body);
    const readings: LeveledRow[][] = [];
    const problems: string[] = [];
    for (let mask = 0; mask < 2 ** single.length; mask++) {
      const levels = levelsOf(body, new Map(single.map((p, k) => [p, (mask >> k) & 1])));
      const out = rows.map((r, k) => {
        const f = lastColumnFigure(r, edge.get(r.page) ?? 0);
        return {
          label: r.label,
          amount: amountOf(f.text),
          figure: f.text,
          level: k < body.length ? (levels[k] ?? -1) : 0,
          page: r.page ?? 0,
        };
      });
      const total = out.at(-1);
      try {
        checkTwoLevels(out.slice(0, -1), total?.amount ?? NaN, precision, what);
        readings.push(out);
      } catch (error) {
        problems.push(error instanceof Error ? error.message : String(error));
      }
    }
    if (readings.length !== 1)
      throw new Error(
        `${what}: ${readings.length} readings of the table's levels add up${problems[0] ? ` (${problems[0]})` : ""}`,
      );
    return readings[0] ?? [];
  };

  // Table 2, the Appropriation Schedule: bureaus (level 0) and their funds (level 1).
  const t2Rows = leveled(
    centeredRows(pagesOf(l.t2), {
      start: /^\s+Expenses\s+Transfers\s*$/,
      end: /^Grand Total$/,
      carry: l.t2Carry,
    }),
    1,
    `${b.id} Table 2`,
  );
  const t2Total = t2Rows.at(-1);
  if (!t2Total) throw new Error(`${b.id}: no Table 2`);
  const t2Body = t2Rows.slice(0, -1);
  const title2 = `Table 2, ${fyLabel(fy)} ${b.stage === "proposed" ? "Proposed" : "Adopted"} Budget Appropriation Schedule`;
  const appropriation = tableOf(
    ctx,
    b,
    {
      id: "appropriation-by-bureau",
      measure: "spending",
      scope: "all_funds",
      dimension: "department",
      basisKey: "appropriation-schedule",
      precision: 1,
      title: title2,
    },
    t2Body.filter((r) => r.level === 0),
    t2Total,
    "Grand Total",
  );

  // Table 1: resources (external revenues) and requirements.
  headerCheck(l.t1, "Table 1");
  const resources = leveled(
    centeredRows(pagesOf([l.t1]), {
      start: /^\s+Budget\s+Budget\s+Budget\s+Budget\s*$/,
      end: /^Grand Total$/,
    }),
    1,
    `${b.id} Table 1 resources`,
  );
  const resTotal = resources.at(-1);
  if (!resTotal) throw new Error(`${b.id}: no Table 1`);
  const extAt = resources.findIndex((r) => r.level === 0 && r.label === "External Revenues");
  const external = resources[extAt];
  if (!external) throw new Error(`${b.id}: Table 1 has no External Revenues row`);
  const extRows: LeveledRow[] = [];
  for (const r of resources.slice(extAt + 1)) {
    if (r.level !== 1) break;
    extRows.push(r);
  }
  const t1Title = "Table 1, Resources and Requirements - Total City Budget";
  const revenue = tableOf(
    ctx,
    b,
    {
      id: "revenue-by-source",
      measure: "revenue",
      scope: "all_funds",
      dimension: "source",
      basisKey: "external-revenues",
      precision: 1,
      title: `Budgeted revenue estimate (${t1Title}: External Revenues)`,
    },
    extRows,
    external,
    columnLabel,
  );

  const requirements = leveled(
    centeredRows(pagesOf([l.t1Requirements]), {
      start: /^\s+Budget\s+Budget\s+Budget\s+Budget\s*$/,
      end: /^Grand Total$/,
    }),
    1,
    `${b.id} Table 1 requirements`,
  );
  const reqTotal = requirements.at(-1);
  if (!reqTotal) throw new Error(`${b.id}: no Table 1 requirements`);
  const req = (label: string) => {
    const found = requirements.filter((r) => r.label === label);
    if (found.length !== 1 || !found[0])
      throw new Error(`${b.id}: ${found.length} "${label}" rows in Table 1`);
    return found[0].amount;
  };
  // The appropriations are the bureau and fund expenses less the debt service reserves (the
  // unappropriated balances and reserves for future expenditure are printed in their own groups).
  const bureauExpense = req("Bureau Expense");
  const fundExpense = req("Fund Expense");
  const dsReserves = req("Debt Service Reserves");
  if (bureauExpense + fundExpense - dsReserves !== appropriation.total.amount)
    throw new Error(
      `${b.id}: Table 2's total ${appropriation.total.amount} is not Table 1's bureau expense ${bureauExpense} plus fund expense ${fundExpense} less debt service reserves ${dsReserves}`,
    );
  const t1Meta = metaFor(ctx, b, "total-budget", l.t1Requirements, {
    measure: "spending",
    scope: "all_funds",
    dimension: "category",
    basisKey: "total-budget",
    precision: 1,
    title: `${t1Title}: Requirements`,
  });
  const totalBudget: BudgetTotal = {
    measure: "spending",
    scope: "all_funds",
    basisKey: "total-budget",
    basis: BASIS.totalBudget,
    value: { amount: reqTotal.amount, receipt: cite(t1Meta, "Grand Total", columnLabel) },
  };

  // Table 8, positions: service areas (level 0) and bureaus (level 1).
  headerCheck(l.t8[0] ?? 0, "Table 8");
  const t8Rows = leveled(
    centeredRows(pagesOf(l.t8), {
      start: new RegExp(`${fyLabel(fy)} (Proposed|Adopted)\\s*$`),
      end: /^Grand Total$/,
    }),
    0.1,
    `${b.id} Table 8`,
  );
  const t8Total = t8Rows.at(-1);
  if (!t8Total) throw new Error(`${b.id}: no Table 8`);
  const positions = tableOf(
    ctx,
    b,
    {
      id: "authorized-positions-by-bureau",
      measure: "authorized_positions",
      scope: "all_funds",
      dimension: "department",
      basisKey: "table-8-fte",
      precision: 0.1,
      title: "Table 8, Summary of Authorized Positions",
    },
    t8Rows.slice(0, -1).filter((r) => r.level === 1),
    t8Total,
    columnLabel,
  );

  // Table 9, General Fund requirements: service areas (level 0) and bureaus (level 1).
  headerCheck(l.t9[0] ?? 0, "Table 9");
  const t9Rows = leveled(
    centeredRows(pagesOf(l.t9), {
      start: /^\s+Budget\s+Budget\s+Budget\s+Budget\s*$/,
      after: /^\s*Requirements\s*$/,
      end: /^Grand Total$/,
    }),
    1,
    `${b.id} Table 9`,
  );
  const t9Total = t9Rows.at(-1);
  if (!t9Total) throw new Error(`${b.id}: no Table 9`);
  const general = tableOf(
    ctx,
    b,
    {
      id: "general-fund-requirements",
      measure: "spending",
      scope: "general_fund",
      dimension: "department",
      basisKey: "general-fund-requirements",
      precision: 1,
      title: "Table 9, Resources and Requirements - General Fund: Requirements",
    },
    t9Rows.slice(0, -1).filter((r) => r.level === 1),
    t9Total,
    columnLabel,
  );

  return {
    tables: [appropriation, revenue, positions, general],
    totals: [
      totalOf(appropriation, BASIS.appropriation),
      totalBudget,
      totalOf(revenue, BASIS.externalRevenue),
      totalOf(positions, BASIS.positions),
      totalOf(general, BASIS.generalFund),
    ],
    notes,
    columnLabel,
  };
}

function snapshot(ctx: PlaceContext, fy: number, stage: "proposed" | "adopted"): BudgetSnapshot {
  const b = bookFor(fy, stage);
  const l = LAYOUTS[b.id];
  if (!l) throw new Error(`No layout for ${b.id}`);
  const read = l.layout === "frame" ? readFrame(ctx, b, l) : readWeb(ctx, b, l);
  const notes = [
    `Read from the ${b.edition} (${b.title}); the stage is the book's edition.`,
    ...read.notes,
    ...(NOTES[b.id] ?? []),
  ];
  return {
    id: `fy${fy}-${stage}`,
    fiscalYear: fy,
    stage,
    stageLabel: b.edition,
    role: "budget_year",
    columnLabel: read.columnLabel,
    totals: read.totals,
    tables: read.tables,
    notes,
  };
}

const NOTES: Record<string, string[]> = {
  "fy2025-proposed": [
    "Table 2's running head in this book reads \"Appropriation Schedule - FY 2023-24\", a misprint: its total equals Table 1's FY 2024-25 proposed requirements less the ending fund balance and debt service reserves, which the place file requires.",
  ],
  "fy2026-adopted": [
    "Table 1 prints total resources of $8,641,149,893 against total requirements of $8,641,210,277 (a $60,384 difference the book does not explain); the requirements are recorded. The adopting ordinance (192070) states a total budget of $8,638,585,121.",
  ],
  "fy2027-adopted": [
    "The adopting ordinance (192195) states a total budget of $8,537,051,372, as filed before the Council's amendments at adoption; the book's Table 1 prints $8,546,060,062, which is recorded.",
  ],
};

/** Events quoted from an adopted book's budget-process paragraph (FY 2022 to FY 2026). */
function bookEvents(
  ctx: PlaceContext,
  fy: number,
  page: number,
  dates: {
    proposedHearing: [string, string];
    approvedHearing: [string, string];
    tscc: [string, string];
    adoptedHearing: [string, string];
  },
): BudgetEvent[] {
  const b = bookFor(fy, "adopted");
  const at = (quote: string): BudgetCite & { quote: string } => ({
    doc: b.id,
    page,
    pageLabel: pageLabelOf(ctx, b.id, page),
    table: "Budget process: public involvement and testimony",
    row: null,
    column: null,
    quote,
  });
  return [
    quotedEvent(ctx, {
      kind: "hearing",
      date: dates.proposedHearing[0],
      label: "Public hearing on the Mayor's Proposed Budget",
      status: "held",
      receipt: at(`public hearing on the Mayor’s Proposed Budget on ${dates.proposedHearing[1]}`),
    }),
    quotedEvent(ctx, {
      kind: "hearing",
      date: dates.approvedHearing[0],
      label:
        "Budget Committee hearing on the Approved Budget (City Council sitting as the Budget Committee)",
      status: "held",
      receipt: at(
        `Budget Committee Hearing for the Approved Budget on ${dates.approvedHearing[1]}`,
      ),
    }),
    quotedEvent(ctx, {
      kind: "hearing",
      date: dates.tscc[0],
      label: "Tax Supervising and Conservation Commission hearing on the Approved Budget",
      status: "held",
      receipt: at(`Tax Supervising Conservation Commission on ${dates.tscc[1]}`),
    }),
    quotedEvent(ctx, {
      kind: "hearing",
      date: dates.adoptedHearing[0],
      label: "City Council hearing on the Adopted Budget",
      status: "held",
      receipt: at(`during the Adopted Budget on ${dates.adoptedHearing[1]}`),
    }),
  ];
}

function htmlEvent(
  ctx: PlaceContext,
  doc: string,
  kind: BudgetEvent["kind"],
  date: string,
  label: string,
  quote: string,
  section: string,
): BudgetEvent {
  return quotedEvent(ctx, {
    kind,
    date,
    label,
    status: "held",
    receipt: {
      doc,
      page: null,
      pageLabel: "web page",
      table: section,
      row: null,
      column: null,
      quote,
    },
  });
}

function distributed(ctx: PlaceContext, fy: number, date: string, printed: string): BudgetEvent {
  return htmlEvent(
    ctx,
    `fy${fy}-approval-report`,
    "proposed_released",
    date,
    "Mayor's Proposed Budget distributed",
    `${fyLabel(fy)} Proposed Budget, as distributed on ${printed}`,
    "Impact statement: financial and budgetary impacts",
  );
}

function approval(ctx: PlaceContext, fy: number, date: string, quote: string): BudgetEvent {
  return htmlEvent(
    ctx,
    `fy${fy}-approval-report`,
    "committee_report",
    date,
    "City Council, sitting as the Budget Committee, acts on the report approving the budget (the Approved Budget), placed on file",
    quote,
    "Document history: Council action",
  );
}

function fiscalYearStart(
  ctx: PlaceContext,
  fy: number,
  doc: string,
  page: number | null,
): BudgetEvent {
  const quote = page === null ? `fiscal year beginning July 1, ${fy - 1}` : `July 1, ${fy - 1}`;
  return quotedEvent(ctx, {
    kind: "fiscal_year_start",
    date: `${fy - 1}-07-01`,
    label: `Fiscal year ${fyLabel(fy)} begins`,
    status: "held",
    receipt: {
      doc,
      page,
      pageLabel: page === null ? "web page" : pageLabelOf(ctx, doc, page),
      table: "Ordinance title",
      row: null,
      column: null,
      quote,
    },
  });
}

function events(ctx: PlaceContext, fy: number): BudgetEvent[] {
  switch (fy) {
    case 2027:
      return [
        distributed(ctx, 2027, "2026-04-20", "April 20, 2026"),
        htmlEvent(
          ctx,
          "fy2027-proposed-page",
          "hearing",
          "2026-04-21",
          "Public hearing on the Mayor's Proposed Budget (City Council sitting as the Budget Committee)",
          "The Proposed Budget Hearing was held April 21, 2026",
          "April 21 Hearing",
        ),
        approval(
          ctx,
          2027,
          "2026-05-20",
          "May 20, 2026 Regular agenda City Council Placed on file as amended",
        ),
        htmlEvent(
          ctx,
          "fy2027-ordinance",
          "hearing",
          "2026-06-09",
          "Tax Supervising and Conservation Commission hearing on the Approved Budget",
          "held its public hearing on the City's FY 2026-27 Approved Budget on June 9, 2026",
          "Section 1: the Council finds",
        ),
        htmlEvent(
          ctx,
          "fy2027-ordinance",
          "adopted",
          "2026-06-17",
          "City Council passes the budget ordinance (192195), as amended",
          "Passed as amended by Council June 17, 2026",
          "Ordinance status",
        ),
        fiscalYearStart(ctx, 2027, "fy2027-ordinance", null),
      ];
    case 2026:
      return [
        distributed(ctx, 2026, "2025-05-05", "May 5, 2025"),
        ...bookEvents(ctx, 2026, 54, {
          proposedHearing: ["2025-05-07", "May 7, 2025"],
          approvedHearing: ["2025-05-21", "May 21, 2025"],
          tscc: ["2025-06-10", "June 10, 2025"],
          adoptedHearing: ["2025-06-10", "June 10, 2025"],
        }),
        approval(ctx, 2026, "2025-05-21", "May 21, 2025 Time certain City Council Placed on file"),
        htmlEvent(
          ctx,
          "fy2026-ordinance",
          "adopted",
          "2025-06-18",
          "City Council passes the budget ordinance (192070), as amended",
          "Passed as amended by Council June 18, 2025",
          "Ordinance status",
        ),
        fiscalYearStart(ctx, 2026, "fy2026-ordinance", null),
      ];
    case 2025:
      return [
        distributed(ctx, 2025, "2024-05-03", "May 3, 2024"),
        ...bookEvents(ctx, 2025, 56, {
          proposedHearing: ["2024-05-09", "May 9, 2024"],
          approvedHearing: ["2024-05-15", "May 15, 2024"],
          tscc: ["2024-06-11", "June 11, 2024"],
          adoptedHearing: ["2024-06-12", "June 12, 2024"],
        }),
        approval(
          ctx,
          2025,
          "2024-05-15",
          "May 15, 2024 Time certain City Council Placed on file as amended",
        ),
      ];
    case 2024:
      return [
        distributed(ctx, 2024, "2023-05-04", "May 4, 2023"),
        ...bookEvents(ctx, 2024, 52, {
          proposedHearing: ["2023-05-11", "May 11, 2023"],
          approvedHearing: ["2023-05-17", "May 17, 2023"],
          tscc: ["2023-06-13", "June 13, 2023"],
          adoptedHearing: ["2023-06-14", "June 14, 2023"],
        }),
        approval(
          ctx,
          2024,
          "2023-05-17",
          "May 17, 2023 Time certain City Council Placed on file as amended",
        ),
      ];
    case 2023:
      return bookEvents(ctx, 2023, 55, {
        proposedHearing: ["2022-05-05", "May 5, 2022"],
        approvedHearing: ["2022-05-11", "May 11, 2022"],
        tscc: ["2022-06-07", "June 7, 2022"],
        adoptedHearing: ["2022-06-08", "June 8, 2022"],
      });
    case 2022:
      return bookEvents(ctx, 2022, 63, {
        proposedHearing: ["2021-05-05", "May 5, 2021"],
        approvedHearing: ["2021-05-13", "May 13, 2021"],
        tscc: ["2021-06-08", "June 8, 2021"],
        adoptedHearing: ["2021-06-09", "June 9, 2021"],
      });
    default:
      throw new Error(`No events for FY ${fy}`);
  }
}

const CYCLE_NOTES = [
  "The Approved Budget (the City Council's, sitting as the Budget Committee, in May) is not recorded as a snapshot: no City document prints its figures. The City Budget Office's approval report prints the total as filed, before the Budget Committee's amendments; the amendment books print each amendment's change but no resulting budget; the Adopted Budget books print no Approved column. The Budget Committee's hearing and action are recorded as events.",
  "Department lines are bureaus as each book names them; bureaus were reorganized into service areas under the City's new charter government (from FY 2025-26), so lines differ between years.",
];

function cycle(ctx: PlaceContext, fy: number): CycleDraft {
  return {
    cycle: `fy${fy}`,
    cycleLabel: `${fyLabel(fy)} (July 1, ${fy - 1} to June 30, ${fy})`,
    cadence: "annual",
    events: events(ctx, fy).sort((a, b) => a.date.localeCompare(b.date)),
    snapshots: [snapshot(ctx, fy, "proposed"), snapshot(ctx, fy, "adopted")],
    notes: CYCLE_NOTES,
  };
}

export const PORTLAND: PlaceBudgetSpec = {
  placeId: "4159000",
  placeName: "Portland",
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
          "The ratio is about 3: most of the gap is the items below, which the appropriations count and Census does not (transfers, contingency and internal charges alone are $3.1 billion of the $7.0 billion).",
          "The Appropriation Schedule counts transfers between the City's funds twice (once in the fund that pays, once in the fund that spends): $1,232,986,310 of interfund cash transfers in the FY 2023-24 adopted schedule. Census counts each dollar once.",
          "The appropriations include $1,531,498,200 of contingency (FY 2023-24 adopted), budget authority that is mostly not spent in the year; Census counts spending.",
          "Internal service funds (fleet, facilities, technology, health insurance, printing) are budgeted in full and again as interagency charges in the paying bureaus ($371,581,055 of internal materials and services in FY 2023-24); Census counts the spending once.",
          "The water and sewer utilities are in the budget (FY 2023-24 adopted appropriations: Portland Water Bureau $1,139,652,493, Bureau of Environmental Services $1,617,294,393); Census reports water utility spending outside general expenditure.",
          "Debt service includes refunding and principal on bonds, and bond proceeds fund capital spent over several years; Census counts interest and the year's capital outlay.",
          "Prosper Portland (the City's urban renewal and economic development agency) budgets separately; the Appropriation Schedule carries only the City's grant to it, while Census may count its spending with the City's.",
        ],
      },
    ],
    unavailable: null,
  },
};
