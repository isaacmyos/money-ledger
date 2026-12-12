// The State of Utah (placeId 49): annual budgets, fiscal year July 1 to June 30.
//
// Proposed: the Governor's budget recommendations (Governor's Office of Planning and Budget, GOPB),
// released each December. Its appendix prints the "Recommended Operating and Capital Budget" by
// source of funds and by agency (the column "FY <year> Total" under the group heading "Governor's
// Recommendation"), the "Operating and Capital Budget by Agency and Source" (the General Fund by
// agency, rows "<year> Recommended"), the FTE by agency ("Recommended FY <year>") and the
// "Comparison of Sources and Uses", whose "Revenue Estimate" row is the consensus revenue estimate
// for the General Fund and Income Tax Fund the recommendation is built on.
//
// Adopted: the Office of the Legislative Fiscal Analyst's "Budget of the State of Utah and Related
// Appropriations" (LFA), its report on the session's appropriations: Table 2 (or 2a, 2b, 2c), the
// operating and capital budgets including expendable funds by source of finance, program and
// appropriations subcommittee; each subcommittee's "Operating and Capital Budget" table, whose
// Agencies block gives every agency's appropriation in whole dollars; Table 5, the General Fund by
// program or subcommittee; and Table 11, whose "Revenue Estimates (from Table 7)" row is the
// revenue estimate the enacted budget is balanced on. The budget year's column is "FY <year>
// Appropriated"; the "Supplemental" and "Revised" columns amend the current year and are not read.
//
// Vetoes (the lead's Nebraska clarification): LFA's tables already leave out the Governor's
// line-item vetoes. Its appropriation detail (Tables A3 and B3) prints each vetoed item as a
// "Vetoed" reversal, or at zero, and its Statewide Summary lists them; nothing is subtracted here.
// VETO_EVIDENCE below requires those rows on their pages, or the year is blocked.
//
// Everything is fetched with curl and the honest User-Agent (./prefetch.ts keeps the hosts'
// Crawl-delay of 10 seconds); nothing uses Chrome.
import type {
  BudgetDimension,
  BudgetEvent,
  BudgetLine,
  BudgetMeasure,
  BudgetScope,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { lineOf, quotedEvent, type TableMeta } from "../lib/build.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { DOCUMENTS } from "./documents.ts";
import {
  folio,
  readAgencyBlock,
  readColumnTable,
  type ColumnTableSpec,
  type ReadRow,
} from "./readers.ts";

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

// ---- shared table building ----

interface Meta {
  id: string;
  measure: BudgetMeasure;
  scope: BudgetScope;
  dimension: BudgetDimension;
  basisKey: string;
  /** Printed unit: 1000 for a table in thousands of dollars, 1 for whole dollars or FTE. */
  unit: number;
  doc: string;
  page: number;
  /** The table's title as printed. */
  title: string;
  /** The column read, as printed. */
  columnLabel: string;
}

function tableMeta(ctx: PlaceContext, m: Meta, page = m.page, title = m.title): TableMeta {
  return {
    id: m.id,
    measure: m.measure,
    scope: m.scope,
    dimension: m.dimension,
    basisKey: m.basisKey,
    precision: m.unit,
    doc: m.doc,
    page,
    pageLabel: folio(ctx.pageText(m.doc, page), page),
    title,
  };
}

/** Refuse a page that does not print the table's title (case and spacing aside). */
function requireTitle(ctx: PlaceContext, doc: string, page: number, title: RegExp): void {
  if (!title.test(collapse(ctx.pageText(doc, page))))
    throw new Error(`${doc} p${page}: the table ${title} is not on the page`);
}

/** A money table in thousands must say so on its page, and one in whole dollars must not. */
function requireUnit(ctx: PlaceContext, doc: string, page: number, unit: number): void {
  const thousands = /thousands of dollars/i.test(ctx.pageText(doc, page));
  if (thousands !== (unit === 1000))
    throw new Error(`${doc} p${page}: the page's unit does not match ${unit}`);
}

/** A table from rows read on one page: every row but the last is a line, the last is the total. */
function tableOf(
  ctx: PlaceContext,
  m: Meta,
  rows: ReadRow[],
  rename: (row: ReadRow, line: BudgetLine) => BudgetLine = (_r, l) => l,
): BudgetTable {
  const meta = tableMeta(ctx, m);
  if (m.measure !== "positions") requireUnit(ctx, m.doc, m.page, m.unit);
  const lines: BudgetLine[] = [];
  for (const r of rows.slice(0, -1)) {
    if (r.value === null || r.value === 0) continue;
    lines.push(rename(r, lineOf(meta, r.label, Math.round(r.value * m.unit), m.columnLabel)));
  }
  const total = rows.at(-1);
  if (!total || total.value === null) throw new Error(`${m.id}: the total row prints no figure`);
  return {
    id: m.id,
    measure: m.measure,
    scope: m.scope,
    dimension: m.dimension,
    basisKey: m.basisKey,
    precision: m.unit,
    title: m.title,
    total: {
      amount: Math.round(total.value * m.unit),
      receipt: {
        doc: m.doc,
        page: m.page,
        pageLabel: meta.pageLabel,
        table: m.title,
        row: total.label,
        column: m.columnLabel,
      },
    },
    lines,
  };
}

function totalOf(t: BudgetTable, basis: string): BudgetTotal {
  return { measure: t.measure, scope: t.scope, basisKey: t.basisKey, basis, value: t.total };
}

function sameAmount(a: BudgetTable, b: BudgetTable, what: string): void {
  if (Math.abs(a.total.amount - b.total.amount) > Math.max(a.precision, b.precision))
    throw new Error(
      `${what}: ${a.id} total ${a.total.amount} differs from ${b.id} ${b.total.amount}`,
    );
}

// ---- proposed: the Governor's budget recommendations ----

interface Proposed {
  fy: number;
  /** Printed unit of Table 5 and Table 3: 1 (FY 2023, whole dollars) or 1000. */
  unit: number;
  sources?: { page: number; title: string; titleOnPage: RegExp };
  uses: { page: number; title: string; titleOnPage: RegExp };
  revenue: { page: number; title: string; titleOnPage: RegExp };
  generalFund?: { pages: number[]; title: string };
  fte?: { page: number; title: string; titleOnPage: RegExp };
  notes: string[];
}

const GOPB_COLUMNS = /^(Actuals?|Authorized|Auth\.|Adjustments|Adj\.|Total|Base)$/;
const OPERATING_CAPITAL =
  /RECOMMENDED OPERATING AND CAPITAL BUDGET|Recommended Operating and Capital Budget/i;

const PROPOSED: Proposed[] = [
  {
    fy: 2028,
    unit: 1000,
    sources: {
      page: 60,
      title: "Table 5: Recommended Operating and Capital Budget",
      titleOnPage: OPERATING_CAPITAL,
    },
    uses: {
      page: 61,
      title: "Table 5: Recommended Operating and Capital Budget (Continued)",
      titleOnPage: OPERATING_CAPITAL,
    },
    revenue: {
      page: 58,
      title: "Table 3: Comparison of Sources and Uses",
      titleOnPage: /Comparison of Sources and Uses/i,
    },
    generalFund: {
      pages: [93, 94, 95],
      title: "Table 21: Operating and Capital Budget by Agency and Source",
    },
    fte: {
      page: 97,
      title: "Table 23: Estimated FTE by Agency",
      titleOnPage: /Table 23: Estimated FTE/i,
    },
    notes: [],
  },
  {
    fy: 2027,
    unit: 1000,
    sources: {
      page: 51,
      title: "Table 5: Recommended Operating and Capital Budget",
      titleOnPage: /Table 5: Recommended/i,
    },
    uses: {
      page: 52,
      title: "Table 5: Recommended Operating and Capital Budget (Continued)",
      titleOnPage: OPERATING_CAPITAL,
    },
    revenue: {
      page: 49,
      title: "Table 3: Comparison of Sources and Uses",
      titleOnPage: /Comparison of Sources and Uses/i,
    },
    generalFund: {
      pages: [82, 83, 84],
      title: "Table 21: Operating and Capital Budget by Agency and Source",
    },
    fte: {
      page: 86,
      title: "Table 23: Estimated FTE by Agency",
      titleOnPage: /Table 23: Estimated FTE/i,
    },
    notes: [],
  },
  {
    fy: 2026,
    unit: 1000,
    sources: {
      page: 71,
      title: "Table 5: Recommended Operating and Capital Budget",
      titleOnPage: OPERATING_CAPITAL,
    },
    uses: {
      page: 72,
      title: "Table 5: Recommended Operating and Capital Budget (Continued)",
      titleOnPage: OPERATING_CAPITAL,
    },
    revenue: {
      page: 68,
      title: "Table 3: Comparison of Sources and Uses",
      titleOnPage: /Comparison of Sources and Uses/i,
    },
    generalFund: {
      pages: [103, 104, 105],
      title: "Table 21: Operating and Capital Budget by Agency and Source",
    },
    fte: {
      page: 106,
      title: "Table 22: Estimated FTE by Agency",
      titleOnPage: /Table 22: Estimated FTE by Agency/i,
    },
    notes: [],
  },
  {
    fy: 2025,
    unit: 1000,
    uses: {
      page: 54,
      title: "Table 5: Recommended Operating and Capital Budget (Continued)",
      titleOnPage: OPERATING_CAPITAL,
    },
    revenue: {
      page: 50,
      title: "Table 3: Comparison of Sources and Uses",
      titleOnPage: /COMPARISON OF SOURCES AND USES/,
    },
    notes: [
      'The recommendation by source of funds (Table 5, PDF page 53) is not recorded: its Lapsing Balance row prints the FY 2025 Total as "-2, 122", a figure split in two that neither pdftotext nor pdfplumber reads whole. The table by agency (page 54) and its total are recorded.',
      "General Fund by agency is not recorded: on page 89 of Table 21 (Operating and Capital Budget by Agency and Source) the Natural Resources rows print without their agency's name, so the table cannot be read whole. The book prints no FTE table.",
    ],
  },
  {
    fy: 2024,
    unit: 1000,
    sources: {
      page: 69,
      title: "Table 5a: Recommended Operating and Capital Budget",
      titleOnPage: OPERATING_CAPITAL,
    },
    uses: {
      page: 70,
      title: "Table 5b: Recommended Operating and Capital Budget (Continued)",
      titleOnPage: OPERATING_CAPITAL,
    },
    revenue: {
      page: 66,
      title: "Table 3: Comparison of Sources and Uses",
      titleOnPage: /COMPARISON OF SOURCES AND USES/,
    },
    generalFund: {
      pages: [101, 102, 103, 104],
      title: "Table 21: Operating and Capital Budget by Agency and Source",
    },
    notes: ["The book prints no FTE table."],
  },
  {
    fy: 2023,
    unit: 1,
    sources: {
      page: 67,
      title: "Table 3a: Recommended Operating and Capital Budget",
      titleOnPage: OPERATING_CAPITAL,
    },
    uses: {
      page: 68,
      title: "Table 3b: Recommended Operating and Capital Budget (continued)",
      titleOnPage: OPERATING_CAPITAL,
    },
    revenue: {
      page: 65,
      title: "Table 1: Comparison of Sources and Uses",
      titleOnPage: /COMPARISON OF SOURCES AND USES/,
    },
    notes: [
      'This book prints its operating and capital budget in whole dollars, and lists capital budgets in their own section; an agency with both an operating and a capital line keeps both, the capital line marked "capital budget".',
      "The book prints no General Fund by agency table and no FTE table.",
    ],
  },
];

const PROPOSED_ALL_FUNDS_BASIS =
  "Operating and capital budgets from all sources of funding, including expendable special revenue funds and accounts (state taxes and fees, federal funds, mineral lease revenue, higher education tuition and part of local school property taxes), as the Governor recommends them; transfers to restricted, enterprise, internal service, fiduciary and capital project funds are not included";

function proposedSnapshot(ctx: PlaceContext, p: Proposed): BudgetSnapshot {
  const doc = `gopb-fy${p.fy}`;
  const fy = String(p.fy);
  const columnLabel = `Governor's Recommendation: FY ${p.fy} Total`;
  const basisKey = "gopb-operating-capital";
  const governors = (page: number) => {
    if (!/Governor.s Recommendation/.test(ctx.pageText(doc, page)))
      throw new Error(`${doc} p${page}: no "Governor's Recommendation" heading`);
  };
  const tables: BudgetTable[] = [];
  const totals: BudgetTotal[] = [];

  // All funds by agency (and by source of funds).
  requireTitle(ctx, doc, p.uses.page, p.uses.titleOnPage);
  governors(p.uses.page);
  const usesRows = readColumnTable(ctx.pageText(doc, p.uses.page), {
    header: /^\s*Uses\s+Actuals?\b/,
    columnWord: GOPB_COLUMNS,
    column: 6,
    above: fy,
    tolerance: 6,
    skip: /Subtotal/,
    end: /^(Grand )?Total$/,
  });
  const seen = new Map<string, number>();
  for (const r of usesRows) seen.set(r.label, (seen.get(r.label) ?? 0) + (r.value ? 1 : 0));
  const byAgency = tableOf(
    ctx,
    {
      id: "all-funds-by-agency",
      measure: "spending",
      scope: "all_funds",
      dimension: "department",
      basisKey,
      unit: p.unit,
      doc,
      page: p.uses.page,
      title: p.uses.title,
      columnLabel,
    },
    usesRows,
    (r, l) =>
      (seen.get(r.label) ?? 0) > 1 && r.section === "Capital Budget"
        ? { ...l, key: `${l.key}-capital-budget`, name: `${l.name} (capital budget)` }
        : l,
  );
  tables.push(byAgency);
  totals.push(totalOf(byAgency, PROPOSED_ALL_FUNDS_BASIS));
  if (p.sources) {
    requireTitle(ctx, doc, p.sources.page, p.sources.titleOnPage);
    governors(p.sources.page);
    const rows = readColumnTable(ctx.pageText(doc, p.sources.page), {
      header: /^\s*Sources\s+Actuals?\b/,
      columnWord: GOPB_COLUMNS,
      column: 6,
      above: fy,
      tolerance: 6,
      end: /^(Grand )?Total$/,
    });
    const bySource = tableOf(
      ctx,
      {
        id: "all-funds-by-source",
        measure: "spending",
        scope: "all_funds",
        dimension: "fund",
        basisKey,
        unit: p.unit,
        doc,
        page: p.sources.page,
        title: p.sources.title,
        columnLabel,
      },
      rows,
    );
    sameAmount(bySource, byAgency, `${doc} Table 5`);
    tables.push(bySource);
  }

  // General Fund by agency: the "<year> Recommended" rows of Table 21.
  if (p.generalFund) {
    const meta = { doc, title: p.generalFund.title };
    const lines: BudgetLine[] = [];
    let total: BudgetTable["total"] | null = null;
    let allFunds: number | null = null;
    const recommended = new RegExp(`^(FY )?${fy} Recommended$`);
    for (const page of p.generalFund.pages) {
      const text = ctx.pageText(doc, page);
      const spec: ColumnTableSpec = {
        header: /^\s*(Agency\s+)?Fund\s+(Tax )?Fund\s/,
        columnWord: /^(Fund|Funds|Credits|Total)$/,
        column: 0,
        above: "General",
        tolerance: 8,
        end: /^$/,
        continues: true,
      };
      const rows = readColumnTable(text, spec);
      const { above: _above, ...withoutAbove } = spec;
      const totalFunds = readColumnTable(text, { ...withoutAbove, column: 7 });
      const pageLabel = folio(text, page);
      rows.forEach((r, i) => {
        if (!recommended.test(r.label)) return;
        const column = `${r.label} / General Fund`;
        if (/^Total( Funds)?$/.test(r.section ?? "")) {
          if (r.value === null) throw new Error(`${doc} p${page}: no General Fund total`);
          total = {
            amount: r.value,
            receipt: { doc, page, pageLabel, table: meta.title, row: r.section, column },
          };
          allFunds = totalFunds[i]?.value ?? null;
          return;
        }
        if (r.value === null || r.value === 0) return;
        if (!r.section) throw new Error(`${doc} p${page}: a row with no agency`);
        lines.push({
          ...lineOf(
            {
              ...tableMeta(
                ctx,
                {
                  id: "general-fund-by-agency",
                  measure: "spending",
                  scope: "general_fund",
                  dimension: "department",
                  basisKey,
                  unit: 1,
                  doc,
                  page,
                  title: meta.title,
                  columnLabel: column,
                },
                page,
              ),
            },
            r.section,
            r.value,
            column,
          ),
        });
      });
    }
    if (!total) throw new Error(`${doc}: Table 21 has no Total row`);
    // Table 21's all-funds total is Table 5's: the two tables are on the same basis.
    if (allFunds === null || Math.abs(allFunds - byAgency.total.amount) > p.unit)
      throw new Error(
        `${doc}: Table 21's Total Funds ${allFunds} is not Table 5's ${byAgency.total.amount}`,
      );
    const gf: BudgetTable = {
      id: "general-fund-by-agency",
      measure: "spending",
      scope: "general_fund",
      dimension: "department",
      basisKey,
      precision: 1,
      title: meta.title,
      total,
      lines,
    };
    tables.push(gf);
    totals.push(
      totalOf(
        gf,
        "General Fund operating and capital budgets (ongoing and one-time), as the Governor recommends them; transfers to other funds and accounts are not included",
      ),
    );
  }

  // FTE by agency.
  if (p.fte) {
    requireTitle(ctx, doc, p.fte.page, p.fte.titleOnPage);
    const rows = readColumnTable(ctx.pageText(doc, p.fte.page), {
      header: /^\s*Agency\s+FY 20\d\d/,
      columnWord: /^(20\d\d|Change)$/,
      column: 4,
      above: "Recommended",
      end: /^Total$/,
    });
    const fte = tableOf(
      ctx,
      {
        id: "fte-by-agency",
        measure: "positions",
        scope: "all_funds",
        dimension: "department",
        basisKey: "gopb-fte-excluding-higher-education",
        unit: 1,
        doc,
        page: p.fte.page,
        title: p.fte.title,
        columnLabel: `Recommended FY ${p.fy}`,
      },
      rows,
    );
    tables.push(fte);
    totals.push(
      totalOf(
        fte,
        "Full-time-equivalent positions of state agencies, whole FTE as printed, as the Governor recommends them; higher education FTE are not included",
      ),
    );
  }

  // The consensus revenue estimate the recommendation is built on.
  requireTitle(ctx, doc, p.revenue.page, p.revenue.titleOnPage);
  governors(p.revenue.page);
  const revRows = readColumnTable(ctx.pageText(doc, p.revenue.page), {
    header: /^\s*Sources\s+Actuals?\b/,
    columnWord: GOPB_COLUMNS,
    column: 6,
    above: fy,
    tolerance: 6,
    end: /^Revenue Estimates?$/,
  });
  const rev = revRows.at(-1);
  if (!rev || rev.value === null) throw new Error(`${doc}: no Revenue Estimate`);
  // Every Comparison of Sources and Uses is printed in thousands, even FY 2023's.
  requireUnit(ctx, doc, p.revenue.page, 1000);
  totals.push({
    measure: "revenue",
    scope: "general_fund",
    basisKey: "gf-itf-revenue-estimate",
    basis: `Budgeted revenue estimate (${p.revenue.title}): the consensus revenue estimate for the General Fund and the Income Tax Fund (the unrestricted state funds, from which the Uniform School Fund is also appropriated) that GOPB and the Legislative Fiscal Analyst agreed in the autumn and the Governor's recommendation is built on. Not only the General Fund: Utah's income tax goes to the Income Tax Fund. An estimate, not actual collections.`,
    value: {
      amount: Math.round(rev.value * 1000),
      receipt: {
        doc,
        page: p.revenue.page,
        pageLabel: folio(ctx.pageText(doc, p.revenue.page), p.revenue.page),
        table: p.revenue.title,
        row: rev.label,
        column: columnLabel,
      },
    },
  });

  return {
    id: `fy${p.fy}-proposed`,
    fiscalYear: p.fy,
    stage: "proposed",
    stageLabel: "Governor's Budget Recommendations",
    role: "budget_year",
    columnLabel,
    totals,
    tables,
    notes: [
      "The revenue figure is the budgeted revenue estimate for the General Fund and Income Tax Fund together, recorded under the general-fund scope; it is wider than the General Fund spending figure.",
      ...p.notes,
    ],
  };
}

// ---- adopted: LFA's Budget of the State of Utah ----

interface VetoEvidence {
  page: number;
  /** Matched against each line of the page with its spacing collapsed. */
  line: RegExp;
  count: number;
  what: string;
}

interface Adopted {
  fy: number;
  sources: { page: number; title: string };
  programs?: { page: number; title: string };
  committees?: { page: number; title: string; layout: "table2c" | "table2" };
  generalFund: { page: number; title: string };
  comparison: { page: number; title: string };
  agencies: number[];
  vetoStatement: { page: number; quote: string };
  vetoes: VetoEvidence[];
  notes: string[];
}

const VETOED_ROW = /\bVetoed\b.*\(?[\d,]+\)?$/;

const ADOPTED: Adopted[] = [
  {
    fy: 2027,
    sources: { page: 28, title: "Table 2 - State Budget, FY 2026 - FY 2027" },
    committees: { page: 28, title: "Table 2 - State Budget, FY 2026 - FY 2027", layout: "table2" },
    generalFund: { page: 31, title: "Table 5 - General Fund Appropriations, FY 2026 - FY 2027" },
    comparison: { page: 38, title: "Table 11 - Comparison of Sources and Uses, FY 2026 - FY 2027" },
    agencies: [56, 118, 174, 247, 326, 398, 445, 485, 532],
    vetoStatement: { page: 25, quote: "LINE-ITEM VETOES" },
    vetoes: [
      {
        page: 218,
        line: /Commerce Commerce Gen Reg H\.B\. 3 253 Restricted 0$/,
        count: 1,
        what: "H.B. 164 (H.B. 3 item 253) at zero",
      },
      {
        page: 219,
        line: /^H\.B\. 438, Artificial Intelligence Amendments Commerce Commerce Gen Reg H\.B\. 3 258 .* 0$/,
        count: 3,
        what: "H.B. 438 (H.B. 3 item 258) at zero",
      },
      {
        page: 96,
        line: /^H\.B\. 438, Artificial Intelligence Amendments .* H\.B\. 3 516 Ded\. Credit 0$/,
        count: 1,
        what: "H.B. 438 (H.B. 3 item 516) at zero",
      },
      {
        page: 426,
        line: /^H\.B\. 462, School Bus Internet Access .* 0$/,
        count: 1,
        what: "H.B. 462, vetoed, at zero",
      },
    ],
    notes: [
      "Line-item vetoes are already out of these figures: LFA's Statewide Summary lists Governor Cox's vetoes of the 2026 General Session's appropriation items (H.B. 164's $3,300 and H.B. 438's items in H.B. 3, \"Appropriations Adjustments\"; H.B. 462 vetoed with its own appropriation), and its appropriation detail prints each of those items at zero. Nothing is subtracted.",
    ],
  },
  {
    fy: 2026,
    sources: {
      page: 30,
      title:
        "Table 2a - Operating and Capital Budgets Including Expendable Funds, FY 2025 - FY 2026",
    },
    programs: {
      page: 31,
      title:
        "Table 2b - Operating and Capital Budgets Including Expendable Funds, FY 2025 - FY 2026",
    },
    committees: {
      page: 31,
      title:
        "Table 2c - Operating and Capital Budgets Including Expendable Funds, FY 2025 - FY 2026",
      layout: "table2c",
    },
    generalFund: { page: 34, title: "Table 5 - General Fund Appropriations, FY 2025 - FY 2026" },
    comparison: { page: 41, title: "Table 11 - Comparison of Sources and Uses, FY 2025 - FY 2026" },
    agencies: [64, 117, 169, 235, 315, 391, 436, 478, 526],
    vetoStatement: { page: 27, quote: "Line-Item Vetoes" },
    vetoes: [
      { page: 148, line: VETOED_ROW, count: 2, what: "S.B. 106 items reversed as Vetoed" },
      {
        page: 537,
        line: VETOED_ROW,
        count: 2,
        what: "S.B. 106 (S.B. 3 items 201 and 209) reversed as Vetoed",
      },
      { page: 505, line: VETOED_ROW, count: 1, what: "H.B. 306 item 2 reversed as Vetoed" },
      {
        page: 210,
        line: /^H\.B\. 306, Precious Metals Payment System .* 0$/,
        count: 2,
        what: "H.B. 306 item 1 at zero",
      },
    ],
    notes: [
      "Line-item vetoes are already out of these figures: LFA's Statewide Summary lists Governor Cox's vetoes of the 2025 General Session's appropriation items (among them S.B. 106, H.B. 306 and the $842.1 million transfer of S.B. 3 item 454 for S.B. 37), and its appropriation detail reverses each vetoed item in a \"Vetoed\" row or prints it at zero. Nothing is subtracted.",
    ],
  },
  {
    fy: 2025,
    sources: {
      page: 28,
      title:
        "Table 2a - Operating and Capital Budgets Including Expendable Funds, FY 2024 - FY 2025",
    },
    programs: {
      page: 29,
      title:
        "Table 2b - Operating and Capital Budgets Including Expendable Funds, FY 2024 - FY 2025",
    },
    generalFund: { page: 32, title: "Table 5 - General Fund Appropriations, FY 2024 - FY 2025" },
    comparison: { page: 39, title: "Table 11 - Comparison of Sources and Uses, FY 2024 - FY 2025" },
    agencies: [66, 138, 207, 264, 330, 397, 452, 514],
    vetoStatement: {
      page: 26,
      quote: "Line-Item Vetoes",
    },
    vetoes: [
      {
        page: 106,
        line: VETOED_ROW,
        count: 2,
        what: "H.B. 152 (H.B. 3 item 185) reversed as Vetoed",
      },
      { page: 108, line: VETOED_ROW, count: 4, what: "S.B. 251 and S.B. 275 reversed as Vetoed" },
      { page: 121, line: VETOED_ROW, count: 1, what: "S.B. 275 reversed as Vetoed" },
      {
        page: 179,
        line: VETOED_ROW,
        count: 1,
        what: "H.B. 2 Contract Attorneys item reversed as Vetoed",
      },
      {
        page: 488,
        line: VETOED_ROW,
        count: 1,
        what: "S.B. 267 (H.B. 3 item 272) reversed as Vetoed",
      },
      {
        page: 528,
        line: VETOED_ROW,
        count: 2,
        what: "H.J.R. 30 (H.B. 3 items 336 and 342) reversed as Vetoed",
      },
    ],
    notes: [
      'Line-item vetoes are already out of these figures: LFA\'s Statewide Summary lists the Governor\'s line-item vetoes in H.B. 3, "Appropriations Adjustments", and H.B. 2, "New Fiscal Year Supplemental Appropriations Act", and its appropriation detail reverses each in a "Vetoed" row (11 rows). Nothing is subtracted.',
      "LFA revised this report in September 2024 for the 2024 Third Special Session; the May 2024 edition, the record of the general session, is the one read.",
    ],
  },
  {
    fy: 2024,
    sources: {
      page: 32,
      title:
        "Table 2a - Operating and Capital Budgets Including Expendable Funds, FY 2023 - FY 2024",
    },
    programs: {
      page: 33,
      title:
        "Table 2b - Operating and Capital Budgets Including Expendable Funds, FY 2023 - FY 2024",
    },
    generalFund: { page: 36, title: "Table 5 - General Fund Appropriations, FY 2023 - FY 2024" },
    comparison: { page: 43, title: "Table 11 - Comparison of Sources and Uses, FY 2023 - FY 2024" },
    agencies: [72, 148, 220, 285, 354, 428, 482, 545],
    vetoStatement: { page: 29, quote: "Line‐Item Vetoes" },
    vetoes: [
      {
        page: 192,
        line: VETOED_ROW,
        count: 2,
        what: "S.B. 105 and S.B. 178 (S.B. 3 items 174, 177) reversed as Vetoed",
      },
      {
        page: 193,
        line: VETOED_ROW,
        count: 1,
        what: "H.B. 223 (S.B. 3 item 514) reversed as Vetoed",
      },
      {
        page: 260,
        line: VETOED_ROW,
        count: 1,
        what: "S.B. 145 (S.B. 3 item 401) reversed as Vetoed",
      },
      {
        page: 321,
        line: VETOED_ROW,
        count: 1,
        what: "S.B. 105 (S.B. 3 item 255) reversed as Vetoed",
      },
      {
        page: 393,
        line: VETOED_ROW,
        count: 1,
        what: "H.B. 184 (S.B. 3 item 422) reversed as Vetoed",
      },
      {
        page: 454,
        line: VETOED_ROW,
        count: 1,
        what: "H.B. 138 (S.B. 3 item 465) reversed as Vetoed",
      },
    ],
    notes: [
      'Line-item vetoes are already out of these figures: LFA\'s Statewide Summary lists the Governor\'s vetoes of items in S.B. 3, "Appropriations Adjustments", and H.B. 8, and its appropriation detail reverses each in a "Vetoed" row. Nothing is subtracted.',
      "Includes appropriations made in later special sessions (the 2023 First and Second Special Sessions): LFA's report, revised October 2023, covers them.",
    ],
  },
  {
    fy: 2023,
    sources: {
      page: 30,
      title:
        "Table 2a - Operating and Capital Budgets Including Expendable Funds, FY 2022 - FY 2023",
    },
    programs: {
      page: 31,
      title:
        "Table 2b - Operating and Capital Budgets Including Expendable Funds, FY 2022 - FY 2023",
    },
    generalFund: { page: 34, title: "Table 5 - General Fund Appropriations, FY 2022 - FY 2023" },
    comparison: { page: 41, title: "Table 11 - Comparison of Sources and Uses, FY 2022 - FY 2023" },
    agencies: [69, 140, 213, 275, 338, 404, 454, 515],
    vetoStatement: {
      page: 28,
      quote: "Line‐Item Vetoes",
    },
    vetoes: [
      {
        page: 249,
        line: /^DTC Simmons Building Operations and Maintenan.* H\.B\. 3 271 Education 0$/,
        count: 1,
        what: "H.B. 3 item 271 (DTC Simmons Building), vetoed, at zero",
      },
    ],
    notes: [
      "Line-item vetoes are already out of these figures: LFA's Statewide Summary lists the Governor's vetoes of items in H.B. 3, \"Appropriations Adjustments\", and says the Legislature overrode no spending veto in the 2022 Veto Override Session; its appropriation detail prints the vetoed items at zero (for example item 271, $140,000 for Dixie Technical College's Simmons Building). Nothing is subtracted.",
      "Includes appropriations made in later special sessions (the 2022 Third Special Session's $500,000 one-time for the Attorney General): LFA's report covers it.",
    ],
  },
];

const LFA_ALL_FUNDS_BASIS =
  "Operating and capital budgets including expendable funds and accounts, from all sources of finance, as the Legislature appropriated them; appropriations to proprietary, fiduciary and capital project funds and transfers among funds and accounts are eliminated (LFA's state budget)";

const LFA_COLUMNS = /^(Appropriated|Supp'l|Supplemental|Revised|Change)$/;

function adoptedSnapshot(ctx: PlaceContext, a: Adopted): BudgetSnapshot {
  const doc = `lfa-fy${a.fy}`;
  const fy = String(a.fy);
  const columnLabel = `FY ${a.fy} Appropriated`;
  const basisKey = "lfa-operating-capital";
  const meta = (
    id: string,
    dimension: BudgetDimension,
    page: number,
    title: string,
    scope: BudgetScope = "all_funds",
  ): Meta => ({
    id,
    measure: "spending",
    scope,
    dimension,
    basisKey,
    unit: 1000,
    doc,
    page,
    title,
    columnLabel,
  });
  const titled = (page: number, title: string) => {
    if (!collapse(ctx.pageText(doc, page)).includes(collapse(title)))
      throw new Error(`${doc} p${page}: "${title}" is not on the page`);
  };
  const tables: BudgetTable[] = [];

  titled(a.sources.page, a.sources.title);
  const bySource = tableOf(
    ctx,
    meta("all-funds-by-source", "fund", a.sources.page, a.sources.title),
    readColumnTable(ctx.pageText(doc, a.sources.page), {
      header: /^\s*Sources of Finance\s+Appropriated/,
      columnWord: LFA_COLUMNS,
      column: 4,
      above: fy,
      tolerance: 10,
      end: /^Total$/,
    }),
  );
  tables.push(bySource);

  if (a.programs) {
    titled(a.programs.page, a.programs.title);
    const t = tableOf(
      ctx,
      { ...meta("all-funds-by-program", "category", a.programs.page, a.programs.title) },
      readColumnTable(ctx.pageText(doc, a.programs.page), {
        after: /Table 2b -/,
        header: /^\s*Programs\s+Estimated/,
        columnWord: /^(Estimated|Supp'l|Revised|Change|Appropriated)$/,
        column: 4,
        above: fy,
        tolerance: 10,
        end: /^Total$/,
      }),
    );
    sameAmount(t, bySource, doc);
    tables.push(t);
  }
  if (a.committees) {
    titled(a.committees.page, a.committees.title);
    const spec: ColumnTableSpec =
      a.committees.layout === "table2c"
        ? {
            after: /Table 2c -/,
            header: /^\s*Appropriations Committees\s+Estimated/,
            columnWord: /^(Estimated|Supp'l|Revised|Change|Appropriated)$/,
            column: 4,
            above: fy,
            tolerance: 10,
            end: /^Total$/,
          }
        : {
            header: /^\s*Sources of Finance\s+Appropriated/,
            columnWord: LFA_COLUMNS,
            column: 4,
            above: fy,
            tolerance: 10,
            rowsAfter: /^\s*Subcommittees\s*$/,
            end: /^Total$/,
          };
    const t = tableOf(
      ctx,
      meta("all-funds-by-subcommittee", "category", a.committees.page, a.committees.title),
      readColumnTable(ctx.pageText(doc, a.committees.page), spec),
    );
    sameAmount(t, bySource, doc);
    tables.push(t);
  }

  // Every agency's appropriation, from the Agencies block of each subcommittee's table; the
  // table's total is Table 2's (the blocks' totals, in whole dollars, round to it).
  const agencyLines: BudgetLine[] = [];
  let blocksTotal = 0;
  for (const page of a.agencies) {
    const block = readAgencyBlock(ctx.pageText(doc, page), a.fy);
    blocksTotal += block.total.value ?? 0;
    const m = tableMeta(
      ctx,
      meta("all-funds-by-agency", "department", page, block.title),
      page,
      block.title,
    );
    for (const r of block.rows) {
      if (r.value === null || r.value === 0) continue;
      agencyLines.push(lineOf(m, r.label, r.value, block.columnLabel));
    }
  }
  if (Math.abs(blocksTotal / 1000 - bySource.total.amount / 1000) > a.agencies.length * 0.5 + 0.5)
    throw new Error(
      `${doc}: the subcommittees' agencies add up to ${blocksTotal}, Table 2's total is ${bySource.total.amount}`,
    );
  tables.push({
    id: "all-funds-by-agency",
    measure: "spending",
    scope: "all_funds",
    dimension: "department",
    basisKey,
    precision: 1000,
    title:
      "Agencies (whole dollars), from each appropriations subcommittee's Operating and Capital Budget including Expendable Funds and Accounts; total from " +
      a.sources.title,
    total: bySource.total,
    lines: agencyLines,
  });

  titled(a.generalFund.page, a.generalFund.title);
  const gf = tableOf(
    ctx,
    meta(
      "general-fund-by-program",
      "category",
      a.generalFund.page,
      a.generalFund.title,
      "general_fund",
    ),
    readColumnTable(ctx.pageText(doc, a.generalFund.page), {
      header: /^\s*Sources\s+Appropriated/,
      columnWord: /^(Appropriated|Supp'l|Supplemental|Revised)$/,
      column: 3,
      above: fy,
      tolerance: 6,
      rowsAfter: /^\s*(Programs|Subcommittees)\s*$/,
      end: /^Subtotal, (Operating and Capital|State Budget)$/,
    }),
  );
  tables.push(gf);

  titled(a.comparison.page, a.comparison.title);
  const rows = readColumnTable(ctx.pageText(doc, a.comparison.page), {
    header: /^\s*Revised\s+Appropriated/,
    columnWord: /^(Revised|Appropriated|Change)$/,
    column: 1,
    above: fy,
    end: /^Revenue Estimates \(from Table 7\)$/,
  });
  const rev = rows.at(-1);
  if (!rev || rev.value === null) throw new Error(`${doc}: no revenue estimate`);
  requireUnit(ctx, doc, a.comparison.page, 1000);

  // The vetoes are already out of LFA's figures: require the rows that show it.
  for (const v of a.vetoes) {
    const found = ctx
      .pageText(doc, v.page)
      .split("\n")
      .map(collapse)
      .filter((l) => v.line.test(l)).length;
    if (found !== v.count)
      throw new Error(`${doc} p${v.page}: ${found} rows for ${v.what}, expected ${v.count}`);
  }
  if (!collapse(ctx.pageText(doc, a.vetoStatement.page)).includes(collapse(a.vetoStatement.quote)))
    throw new Error(`${doc} p${a.vetoStatement.page}: the veto statement is not on the page`);

  return {
    id: `fy${a.fy}-adopted`,
    fiscalYear: a.fy,
    stage: "adopted",
    stageLabel: "Appropriated (Legislature)",
    role: "budget_year",
    columnLabel,
    totals: [
      totalOf(bySource, LFA_ALL_FUNDS_BASIS),
      totalOf(
        gf,
        "General Fund (ongoing and one-time) appropriated to operating and capital budgets (LFA's subtotal before enterprise, internal service and transfer appropriations)",
      ),
      {
        measure: "revenue",
        scope: "general_fund",
        basisKey: "gf-itf-revenue-estimate",
        basis: `Budgeted revenue estimate (${a.comparison.title}): the revenue estimate for the General Fund and the Income Tax Fund (the unrestricted state funds, from which the Uniform School Fund is also appropriated) that the enacted budget is balanced on: the consensus estimate adjusted for the session's revenue legislation and net of set-asides (LFA's Table 7). Not only the General Fund: Utah's income tax goes to the Income Tax Fund. An estimate, not actual collections.`,
        value: {
          amount: Math.round(rev.value * 1000),
          receipt: {
            doc,
            page: a.comparison.page,
            pageLabel: folio(ctx.pageText(doc, a.comparison.page), a.comparison.page),
            table: a.comparison.title,
            row: rev.label,
            column: columnLabel,
          },
        },
      },
    ],
    tables,
    notes: [
      ...a.notes,
      `Vetoes checked in LFA's appropriation detail: ${a.vetoes.map((v) => `${v.what} (PDF page ${v.page})`).join("; ")}.`,
      'Supplemental appropriations for the year, made in the next session, are not included: the next report prints them in its "Supplemental" and "Revised" columns, which are not read.',
      "Positions are not recorded: LFA prints budgeted FTE only by subcommittee and agency, with no statewide total.",
      "The revenue figure is the budgeted revenue estimate for the General Fund and Income Tax Fund together, recorded under the general-fund scope; it is wider than the General Fund spending figure.",
    ],
  };
}

// ---- events ----

interface EventSpec {
  kind: BudgetEvent["kind"];
  date: string;
  label: string;
  doc: string;
  page: number | null;
  pageLabel: string;
  table: string;
  quote: string;
}

const EVENTS: Record<number, EventSpec[]> = {
  2028: [
    {
      kind: "proposed_released",
      date: "2026-12-02",
      label: "Governor Cox releases his fiscal year 2028 budget recommendations",
      doc: "release-fy2028-proposed",
      page: null,
      pageLabel: "news release",
      table: "News release",
      quote:
        "SALT LAKE CITY (Dec. 2, 2026) — Today, Gov. Spencer J. Cox unveiled his fiscal year 2028 budget recommendations",
    },
    {
      kind: "fiscal_year_start",
      date: "2027-07-01",
      label: "Fiscal year 2028 begins",
      doc: "gopb-fy2028",
      page: 196,
      pageLabel: "Budget Timeline",
      table: "Figure 18: State of Utah Budget Timeline",
      quote: "the fiscal year that goes from July 1, 2027 to June 30, 2028 is fiscal year 2028",
    },
  ],
  2027: [
    {
      kind: "proposed_released",
      date: "2025-12-03",
      label: "Governor Cox releases his fiscal year 2027 budget recommendations",
      doc: "release-fy2027-proposed",
      page: null,
      pageLabel: "news release",
      table: "News release",
      quote:
        "KEARNS, UT (Dec. 3, 2025) — Today, Gov. Spencer J. Cox released his recommended budget for Fiscal Year 2027",
    },
    {
      kind: "adopted",
      date: "2026-03-26",
      label:
        "Governor Cox signs H.B. 2, New Fiscal Year Supplemental Appropriations Act, the main fiscal year 2027 appropriations act of the 2026 General Session",
      doc: "release-fy2027-signed",
      page: null,
      pageLabel: "news release",
      table: "News release",
      quote:
        "SALT LAKE CITY (March 26, 2026) – Today, Gov. Cox announced that he has signed 54 bills in the 2026 General Legislative Session. Information on signed bills can be found below: H.B. 2 New Fiscal Year Supplemental Appropriations",
    },
    {
      kind: "fiscal_year_start",
      date: "2026-07-01",
      label: "Fiscal year 2027 begins (the state fiscal year runs from July 1 through June 30)",
      doc: "lfa-fy2027",
      page: 552,
      pageLabel: "Glossary",
      table: "Glossary",
      quote: "The state fiscal year (FY) runs from July 1 through June 30",
    },
  ],
  2026: [
    {
      kind: "proposed_released",
      date: "2024-12-05",
      label: "Governor Cox announces his fiscal year 2026 budget recommendations",
      doc: "release-fy2026-proposed",
      page: null,
      pageLabel: "news release",
      table: "News release",
      quote:
        "SALT LAKE CITY (Dec. 5, 2024) – Today, Gov. Cox announced his recommendations for the state’s fiscal year 2026 budget",
    },
    {
      kind: "adopted",
      date: "2025-03-25",
      label:
        "Governor Cox signs S.B. 2, New Fiscal Year Supplemental Appropriations Act, the main fiscal year 2026 appropriations act of the 2025 General Session",
      doc: "release-fy2026-signed",
      page: null,
      pageLabel: "news release",
      table: "News release",
      quote: "S.B. 2 New Fiscal Year Supplemental Appropriations Act",
    },
    {
      kind: "fiscal_year_start",
      date: "2025-07-01",
      label: "Fiscal year 2026 begins",
      doc: "gopb-fy2026",
      page: 186,
      pageLabel: "Budget Timeline",
      table: "Figure 20: State of Utah Budget Timeline",
      quote: "the fiscal year that goes from July 1, 2025 to June 30, 2026 is fiscal year 2026",
    },
  ],
  2025: [
    {
      kind: "proposed_released",
      date: "2023-12-05",
      label:
        "Governor Cox and Lt. Governor Henderson release their fiscal year 2025 budget recommendations",
      doc: "release-fy2025-proposed",
      page: null,
      pageLabel: "news release",
      table: "News release",
      quote:
        "WEST HAVEN (Dec. 5, 2023) – Today, Gov. Spencer J. Cox and Lt. Gov. Deidre Henderson unveiled their full budget recommendations and priorities for Fiscal Year 2025",
    },
    {
      kind: "adopted",
      date: "2024-03-21",
      label:
        "Governor Cox signs H.B. 2, New Fiscal Year Supplemental Appropriations Act (with line-item vetoes), the main fiscal year 2025 appropriations act of the 2024 General Session",
      doc: "release-fy2025-signed",
      page: null,
      pageLabel: "news release",
      table: "News release",
      quote: "HB 2 New Fiscal Year Supplemental Appropriations Act (line item veto)",
    },
    {
      kind: "fiscal_year_start",
      date: "2024-07-01",
      label: "Fiscal year 2025 begins (the state fiscal year runs from July 1 through June 30)",
      doc: "lfa-fy2025",
      page: 537,
      pageLabel: "Glossary",
      table: "Glossary",
      quote: "The state fiscal year (FY) runs from July 1 through June 30",
    },
  ],
  2024: [
    {
      kind: "proposed_released",
      date: "2022-12-09",
      label:
        "Governor Cox and Lt. Governor Henderson release their fiscal year 2024 budget recommendations",
      doc: "release-fy2024-proposed",
      page: null,
      pageLabel: "news release",
      table: "News release",
      quote:
        "SOUTH JORDAN (Dec. 9, 2022) – Today, Gov. Spencer J. Cox and Lt. Gov. Deidre Henderson unveiled their full budget recommendations and priorities for fiscal year 2024",
    },
    {
      kind: "fiscal_year_start",
      date: "2023-07-01",
      label: "Fiscal year 2024 begins (the state fiscal year runs from July 1 through June 30)",
      doc: "lfa-fy2024",
      page: 568,
      pageLabel: "Glossary",
      table: "Glossary",
      quote: "The state fiscal year (FY) runs from July 1 through June 30",
    },
  ],
  2023: [
    {
      kind: "proposed_released",
      date: "2021-12-07",
      label:
        "Governor Cox and Lt. Governor Henderson release their fiscal year 2023 budget recommendations",
      doc: "release-fy2023-proposed",
      page: null,
      pageLabel: "news release",
      table: "News release",
      quote:
        "SALT LAKE CITY (Dec. 7, 2021) – Today Gov. Spencer J. Cox and Lt. Gov. Deidre Henderson unveiled their budget recommendations and priorities for Fiscal Year 2023",
    },
    {
      kind: "adopted",
      date: "2022-03-23",
      label:
        "Governor Cox signs H.B. 2, New Fiscal Year Supplemental Appropriations Act, the main fiscal year 2023 appropriations act of the 2022 General Session",
      doc: "release-fy2023-signed",
      page: null,
      pageLabel: "news release",
      table: "News release",
      quote: "HB2 : New Fiscal Year Supplemental Appropriations Act",
    },
    {
      kind: "fiscal_year_start",
      date: "2022-07-01",
      label: "Fiscal year 2023 begins (the state fiscal year runs from July 1 through June 30)",
      doc: "lfa-fy2023",
      page: 536,
      pageLabel: "Glossary",
      table: "Glossary",
      quote: "The state fiscal year (FY) runs from July 1 through June 30",
    },
  ],
};

const CYCLE_NOTES: Record<number, string[]> = {
  2028: [
    "The 2027 General Session (January to March 2027) will act on this proposal; LFA's report of the enacted budget follows in May.",
  ],
  2024: [
    "No dated source for the Governor's signature of the 2023 General Session's appropriations acts was found on governor.utah.gov, so the cycle has no adoption date.",
  ],
};

function cycle(ctx: PlaceContext, fy: number): CycleDraft {
  const p = PROPOSED.find((x) => x.fy === fy);
  const a = ADOPTED.find((x) => x.fy === fy);
  const snapshots: BudgetSnapshot[] = [];
  if (p) snapshots.push(proposedSnapshot(ctx, p));
  if (a) snapshots.push(adoptedSnapshot(ctx, a));
  const events = (EVENTS[fy] ?? []).map((e) =>
    quotedEvent(ctx, {
      kind: e.kind,
      date: e.date,
      label: e.label,
      status: "held",
      receipt: {
        doc: e.doc,
        page: e.page,
        pageLabel: e.page === null ? e.pageLabel : folio(ctx.pageText(e.doc, e.page), e.page),
        table: e.table,
        row: null,
        column: null,
        quote: e.quote,
      },
    }),
  );
  if (fy === 2028)
    // Fiscal year 2028 has not begun: its start is scheduled, not held.
    for (const e of events) if (e.kind === "fiscal_year_start") e.status = "scheduled";
  return {
    cycle: `fy${fy}`,
    cycleLabel: `Fiscal year ${fy} (July 1, ${fy - 1} to June 30, ${fy})`,
    cadence: "annual",
    events,
    snapshots,
    notes: [
      "Utah budgets one year at a time. The proposal is the Governor's budget recommendations (Governor's Office of Planning and Budget); the adopted budget is the Legislature's appropriations for the year as the Office of the Legislative Fiscal Analyst reports them after the general session.",
      "The Governor's operating and capital budget and LFA's state budget are both operating and capital budgets including expendable funds from all sources, but they are separate books and are not compared figure by figure.",
      ...(CYCLE_NOTES[fy] ?? []),
    ],
  };
}

const YEARS = [2028, 2027, 2026, 2025, 2024, 2023];

export const UTAH: PlaceBudgetSpec = {
  placeId: "49",
  placeName: "Utah",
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
          "The budget is LFA's state budget as appropriated in the 2023 General Session (with the 2023 special sessions); supplemental appropriations made for FY 2024 in the 2024 General Session are not in it, and Census counts what was spent.",
          "LFA's state budget eliminates transfers between funds and appropriations to enterprise, internal service, fiduciary and capital project funds; capital spent from capital project funds, bonds or earlier years' appropriations is in Census's spending.",
          "The appropriations include beginning and closing nonlapsing balances and other financing sources as LFA nets them; Census counts spending in the year.",
          "Census general expenditure leaves out utilities, liquor stores (Utah's Alcoholic Beverage Services is in the budget) and insurance trusts.",
          "Higher education spending from revenue the Legislature does not appropriate (part of tuition, grants, auxiliary and hospital revenue) is in Census's spending and not in the appropriations; local education revenue the State appropriates is in both.",
        ],
      },
    ],
    unavailable: null,
  },
};
