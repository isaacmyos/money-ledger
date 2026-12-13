// Delaware (state government). Fiscal year July 1 to June 30, named for the year it ends. Delaware
// budgets one year at a time: in late January the Governor's Recommended Budget is introduced as
// the operating budget bill the Office of Management and Budget (OMB) prepares; the Joint Finance
// Committee marks it up and introduces its own Budget Bill in June, which the General Assembly
// passes and the Governor signs by July 1. Each year also has a Bond and Capital Improvements Act,
// a Grants-in-Aid Act and a one-time supplemental appropriations act; they are separate acts and
// are named in each cycle's notes, not added (no source prints a total across the enacted acts).
// The Governor's proposal does print one, for the General Fund: OMB's Fiscal Overview, recorded
// on each proposed snapshot on its own basis.
//
// What each snapshot reads (documents in ./documents.ts, readers in ./act.ts, ./summary.ts and
// ./status.ts); the stage comes from the document's edition, never from a column heading:
// - Section 1 of the operating budget bill (proposed: the Governor's bill as introduced; adopted:
//   the act as the Laws of Delaware print it): General Fund appropriations by department, the
//   appropriated special funds (ASF) and Transportation Trust Fund operations (TFO) by department,
//   appropriations by fund, and the authorized positions by department (General Fund) and by fund,
//   all from the departments' TOTAL rows and the TOTALS page's GRAND TOTAL ($ thousands, one
//   decimal; positions to one decimal). Section 1 prints no total across funds, so the all-funds
//   and other-funds totals are the sums of the GRAND TOTAL's fund figures (derived, each input
//   cited). Non-appropriated special funds (NSF: federal and other funds) have positions but no
//   appropriation in Section 1.
// - Revenue, a budgeted revenue estimate under the lead's ruling: proposed, OMB's Financial
//   Summary "General Fund Revenue" table (DEFAC's December estimate by source, refunds, NET
//   REVENUE, and the Governor's recommended revenue changes where printed); adopted, the joint
//   resolution adopting the official General Fund revenue estimate (DEFAC's June estimate).
// - Dates: the Governor's bill's introduction and the Budget Bill's signature (bill detail pages).
// - Vetoes (the lead's clarification): the Governor may veto items of an appropriation bill. The
//   bill detail page prints a line-item veto next to the signature (as it does for the FY 2027
//   Bond Bill); the reader requires each operating budget act's status to be "Signed <date>" with
//   no veto, so the act's figures are the enacted figures and nothing is subtracted. Any veto
//   stops the place.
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
import { normalizeLabel, tidyName } from "../lib/normalize.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  FUNDS,
  readSection1,
  type Fund,
  type PlacedFigure,
  type Section1,
  type Section1Row,
} from "./act.ts";
import { DOCUMENTS, YEARS, ids, type DeYear } from "./documents.ts";
import { readBillStatus, readRevenueResolution, type BillStatus } from "./status.ts";
import { readFiscalOverview, readRevenueTable, type SummaryFigure } from "./summary.ts";

type Stage = BudgetSnapshot["stage"];

const FUND_NAMES: Record<Fund, string> = {
  GF: "General Fund",
  ASF: "Appropriated Special Funds",
  NSF: "Non-appropriated Special Funds",
  TFO: "Trust Fund Operations (Transportation Trust Fund)",
  TFC: "Trust Fund Capital (Transportation Trust Fund)",
};
/** Keyed by the tidied label (normalize.ts title-cases a label printed in capitals: "TFO" is "Tfo"). */
const FUND_ALIASES: Record<string, string> = Object.fromEntries(
  FUNDS.map((f) => [tidyName(f), FUND_NAMES[f]]),
);

/**
 * OMB's revenue rows renamed over the years; each name maps to the Financial Summary's FY 2027
 * label for the same row (same position, same source). "Abandoned Property" is the escheat revenue
 * OMB prints as "Unclaimed Property" from the FY 2024 summary on.
 */
const REVENUE_ALIASES: Record<string, string> = {
  "Personal Income Taxes": "Personal Income Tax",
  "Corporation Income Taxes": "Corporation Income Tax",
  "Franchise Taxes": "Franchise Tax",
  "Hospital Board and Treatment Sales": "Hospital Board and Treatment",
  "Public Utility Taxes": "Public Utility Tax",
  "Realty Transfer Taxes": "Realty Transfer Tax",
  "Insurance Taxes": "Insurance Taxes and Fees",
  "Abandoned Property": "Unclaimed Property",
  "Bank Franchise Taxes": "Bank Franchise Tax",
  "Lottery Sales": "Lottery",
  "LESS: Revenue Refunds": "Revenue Refunds (subtracted)",
};

const BASIS = {
  gf: {
    key: "budget-act-general-fund",
    text: "General Fund appropriations in Section 1 of the operating budget act (the Budget Bill), including the contingencies and one-time items Section 1 holds; the Grants-in-Aid, Bond and one-time supplemental acts are separate",
  },
  all: {
    key: "budget-act-appropriated-funds",
    text: "All funds Section 1 of the operating budget act appropriates: the General Fund, Appropriated Special Funds (ASF) and Transportation Trust Fund operations (TFO). Non-appropriated special funds (federal and other) are not appropriated there, and capital (the Bond and Capital Improvements Act) and Grants-in-Aid are separate acts",
  },
  other: {
    key: "budget-act-special-and-trust-funds",
    text: "Appropriated Special Funds (ASF) and Transportation Trust Fund operations (TFO) in Section 1 of the operating budget act",
  },
  positionsGf: {
    key: "budget-act-positions-general-fund",
    text: "Positions Section 1 of the operating budget act authorizes, paid from the General Fund (FTE, as printed to one decimal)",
  },
  positionsAll: {
    key: "budget-act-positions-all-funds",
    text: "All positions Section 1 of the operating budget act authorizes: General Fund, Appropriated Special Funds, Non-appropriated Special Funds and Transportation Trust Fund operations and capital (FTE, as printed to one decimal)",
  },
  revenue: {
    key: "defac-net-general-fund-revenue",
    text: "Budgeted revenue estimate: net General Fund revenue (gross revenue less refunds) as estimated by the Delaware Economic and Financial Advisory Council (DEFAC) for the budget year. An estimate, not collections",
  },
  revenueAdjusted: {
    key: "defac-revenue-with-recommended-changes",
    text: "Budgeted revenue estimate: DEFAC's net General Fund revenue estimate plus the revenue changes the Governor recommends (the table's ADJUSTMENTS). An estimate, not collections",
  },
  allActs: {
    key: "general-fund-all-appropriation-acts",
    text: "General Fund appropriations the Governor recommends across all of the year's acts (OMB's Fiscal Overview): the operating budget, Grants-in-Aid, the one-time supplemental act and General Funds to capital (and, where printed, to OPEB); General Fund only",
  },
};

const fmtMillions = (n: number) =>
  `$${n.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} million`;

/** "printed page 63", from the folio on the page's last line; the PDF index where there is none. */
function pageLabel(ctx: PlaceContext, doc: string, page: number): string {
  const last = ctx
    .pageText(doc, page)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "")
    .at(-1);
  return last && /^\d{1,3}$/.test(last) ? `printed page ${last}` : `PDF page ${page}`;
}

const thousands = (f: PlacedFigure) => Math.round(f.value * 1000);
const millions = (v: number) => Math.round(v * 1_000_000);

interface Bill {
  doc: string;
  stage: Stage;
  /** Names the snapshot's column with its edition. */
  columnPrefix: string;
  stageLabel: string;
}

function section1Snapshot(
  ctx: PlaceContext,
  y: DeYear,
  bill: Bill,
  s1: Section1,
): { totals: BudgetTotal[]; tables: BudgetTable[] } {
  const tableTitle = `Section 1, Year ending June 30, ${y.fy}`;
  const labels = new Map<number, string>();
  const label = (page: number) => {
    if (!labels.has(page)) labels.set(page, pageLabel(ctx, bill.doc, page));
    return labels.get(page) as string;
  };
  const cite = (row: Section1Row, column: string, title: string): BudgetCite => ({
    doc: bill.doc,
    page: row.page,
    pageLabel: label(row.page),
    table: title,
    row: row.label,
    column,
  });
  const gt = s1.grandTotal;
  const totalsTitle = `${tableTitle}: TOTALS`;
  const need = (row: Section1Row, kind: "dollars" | "positions", fund: Fund) => {
    const f = row[kind][fund];
    if (!f) throw new Error(`${bill.doc}: ${row.label} prints no ${kind} ${fund}`);
    return f;
  };
  const printed = (
    row: Section1Row,
    kind: "dollars" | "positions",
    fund: Fund,
    title = totalsTitle,
  ): BudgetValue => {
    const f = need(row, kind, fund);
    return {
      amount: kind === "dollars" ? thousands(f) : f.value,
      receipt: cite(row, kind === "dollars" ? `$ ${fund}` : `Personnel ${fund}`, title),
    };
  };
  const derivedSum = (kind: "dollars" | "positions", funds: Fund[], what: string): BudgetValue => {
    const inputs = funds.filter((f) => gt[kind][f]).map((f) => printed(gt, kind, f));
    const amount = inputs.reduce((a, v) => a + v.amount, 0);
    const shown = kind === "dollars" ? amount : Math.round(amount * 10) / 10;
    return {
      amount: shown,
      receipt: {
        ...(inputs[0]?.receipt as BudgetCite),
        column: funds.filter((f) => gt[kind][f]).join(" + "),
        derived: {
          method: `${bill.stage} ${what} = the sum of the GRAND TOTAL row's ${funds.filter((f) => gt[kind][f]).join(", ")} figures (Section 1 prints no total across these funds)`,
          inputs: inputs.map((v) => v.receipt),
        },
      },
    };
  };
  const lineFrom = (
    original: string,
    amount: number,
    receipt: BudgetCite,
    aliases?: Record<string, string>,
  ): BudgetLine => ({ ...normalizeLabel(original, aliases), original, amount, receipt });

  const deptTitle = (what: string) => `${tableTitle}: departments, ${what}`;
  // General Fund by department.
  const gfTitle = deptTitle("$ GF");
  const gfLines = s1.departments
    .filter((d) => d.dollars.GF && d.dollars.GF.value !== 0)
    .map((d) =>
      lineFrom(d.name, thousands(d.dollars.GF as PlacedFigure), cite(d, "$ GF", gfTitle)),
    );
  const gfTotal = printed(gt, "dollars", "GF");
  // Appropriated special funds and trust fund operations by department.
  const otherTitle = deptTitle("$ ASF and $ TFO");
  const otherLines: BudgetLine[] = [];
  for (const d of s1.departments) {
    const both = d.dollars.ASF && d.dollars.TFO;
    for (const fund of ["ASF", "TFO"] as const) {
      const f = d.dollars[fund];
      if (!f || f.value === 0) continue;
      otherLines.push(
        lineFrom(
          both ? `${d.name} (${fund})` : d.name,
          thousands(f),
          cite(d, `$ ${fund}`, otherTitle),
        ),
      );
    }
  }
  const otherTotal = derivedSum("dollars", ["ASF", "TFO"], "appropriated special and trust funds");
  const allTotal = derivedSum("dollars", ["TFO", "ASF", "GF"], "all appropriated funds");
  const fundLines = (["TFO", "ASF", "GF"] as const)
    .filter((f) => gt.dollars[f])
    .map((f) => {
      const v = printed(gt, "dollars", f);
      return lineFrom(f, v.amount, v.receipt, FUND_ALIASES);
    });
  // Authorized positions.
  const posTitle = deptTitle("Personnel GF");
  const posLines = s1.departments
    .filter((d) => d.positions.GF && d.positions.GF.value !== 0)
    .map((d) =>
      lineFrom(d.name, (d.positions.GF as PlacedFigure).value, cite(d, "Personnel GF", posTitle)),
    );
  const posGf = printed(gt, "positions", "GF");
  const posAll = derivedSum("positions", [...FUNDS], "authorized positions, all funds");
  const posFundLines = FUNDS.filter((f) => gt.positions[f]).map((f) => {
    const v = printed(gt, "positions", f);
    return lineFrom(f, v.amount, v.receipt, FUND_ALIASES);
  });

  const total = (
    measure: BudgetTotal["measure"],
    scope: BudgetTotal["scope"],
    basis: { key: string; text: string },
    value: BudgetValue,
  ): BudgetTotal => ({ measure, scope, basisKey: basis.key, basis: basis.text, value });
  const table = (
    id: string,
    measure: BudgetTable["measure"],
    scope: BudgetTable["scope"],
    dimension: BudgetTable["dimension"],
    basis: { key: string },
    precision: number,
    title: string,
    tot: BudgetValue,
    lines: BudgetLine[],
  ): BudgetTable => ({
    id,
    measure,
    scope,
    dimension,
    basisKey: basis.key,
    precision,
    title,
    total: tot,
    lines,
  });
  return {
    totals: [
      total("spending", "general_fund", BASIS.gf, gfTotal),
      total("spending", "non_general_fund", BASIS.other, otherTotal),
      total("spending", "all_funds", BASIS.all, allTotal),
      total("authorized_positions", "general_fund", BASIS.positionsGf, posGf),
      total("authorized_positions", "all_funds", BASIS.positionsAll, posAll),
    ],
    tables: [
      table(
        "general-fund-by-department",
        "spending",
        "general_fund",
        "department",
        BASIS.gf,
        100,
        gfTitle,
        gfTotal,
        gfLines,
      ),
      table(
        "special-and-trust-funds-by-department",
        "spending",
        "non_general_fund",
        "department",
        BASIS.other,
        100,
        otherTitle,
        otherTotal,
        otherLines,
      ),
      table(
        "appropriations-by-fund",
        "spending",
        "all_funds",
        "fund",
        BASIS.all,
        100,
        `${totalsTitle}: GRAND TOTAL by fund ($)`,
        allTotal,
        fundLines,
      ),
      table(
        "positions-general-fund-by-department",
        "authorized_positions",
        "general_fund",
        "department",
        BASIS.positionsGf,
        0.1,
        posTitle,
        posGf,
        posLines,
      ),
      table(
        "positions-by-fund",
        "authorized_positions",
        "all_funds",
        "fund",
        BASIS.positionsAll,
        0.1,
        `${totalsTitle}: GRAND TOTAL by fund (Personnel)`,
        posAll,
        posFundLines,
      ),
    ],
  };
}

/** The bill's or act's status, read from its bill detail page. */
function status(ctx: PlaceContext, doc: string): BillStatus {
  return readBillStatus(ctx.htmlText(doc));
}

function findPage(ctx: PlaceContext, doc: string, pattern: RegExp): number {
  const pages = ctx.doc(doc).document.pages ?? 0;
  for (let p = 1; p <= pages; p++) if (pattern.test(ctx.pageText(doc, p))) return p;
  throw new Error(`${doc}: no page matches ${pattern}`);
}

function proposedRevenueAndOverview(
  ctx: PlaceContext,
  y: DeYear,
  billGf: BudgetValue,
): { totals: BudgetTotal[]; tables: BudgetTable[]; notes: string[] } {
  const doc = ids(y.fy).summary;
  const title = ctx.doc(doc).spec.title;
  const notes: string[] = [];
  // Revenue.
  const revPage = findPage(ctx, doc, /GENERAL FUND REVENUE/);
  const rev = readRevenueTable(ctx.pageText(doc, revPage), y.fy);
  const revLabel = pageLabel(ctx, doc, revPage);
  const revColumn = `${title}: General Fund Revenue: ${rev.column}`;
  const revTitle = "Budgeted revenue estimate (General Fund Revenue, $ Millions)";
  const revCite = (f: SummaryFigure): BudgetCite => ({
    doc,
    page: revPage,
    pageLabel: revLabel,
    table: revTitle,
    row: f.label,
    column: revColumn,
  });
  const revLine = (f: SummaryFigure): BudgetLine => ({
    ...normalizeLabel(f.label, REVENUE_ALIASES),
    original: f.label,
    amount: millions(f.value),
    receipt: revCite(f),
  });
  const net: BudgetValue = { amount: millions(rev.net.value), receipt: revCite(rev.net) };
  const totals: BudgetTotal[] = [
    {
      measure: "revenue",
      scope: "general_fund",
      basisKey: BASIS.revenue.key,
      basis: BASIS.revenue.text,
      value: net,
    },
  ];
  const tables: BudgetTable[] = [
    {
      id: "general-fund-revenue-by-source",
      measure: "revenue",
      scope: "general_fund",
      dimension: "source",
      basisKey: BASIS.revenue.key,
      precision: 100_000,
      title: revTitle,
      total: net,
      lines: [...rev.sources, rev.refunds].map(revLine),
    },
  ];
  if (rev.adjustedTotal) {
    // Derived from the parts the table prints, and required to equal its printed TOTAL: pdfplumber
    // cannot read the FY 2024 TOTAL, whose characters overlap the adjustment printed above it.
    const parts = [rev.net, ...rev.adjustments];
    const amount = parts.reduce((a, f) => a + millions(f.value), 0);
    if (amount !== millions(rev.adjustedTotal.value))
      throw new Error(`${doc}: NET REVENUE plus the adjustments is not the printed TOTAL`);
    totals.push({
      measure: "revenue",
      scope: "general_fund",
      basisKey: BASIS.revenueAdjusted.key,
      basis: BASIS.revenueAdjusted.text,
      value: {
        amount,
        receipt: {
          ...revCite(rev.adjustedTotal),
          derived: {
            method: `proposed revenue with the Governor's recommended changes = NET REVENUE plus the ADJUSTMENTS (${rev.adjustments.map((a) => a.label).join(", ")}), equal to the TOTAL the table prints (${rev.adjustedTotal.printed})`,
            inputs: parts.map(revCite),
          },
        },
      },
    });
    notes.push(
      `Revenue: DEFAC's December estimate of net General Fund revenue is ${fmtMillions(rev.net.value)}; with the revenue changes the Governor recommends (${rev.adjustments.map((a) => `${a.label} ${a.printed}`).join("; ")}) the Financial Summary's TOTAL is ${fmtMillions(rev.adjustedTotal.value)}. Both are recorded, on their own bases.`,
    );
  }
  // General Fund appropriations across the year's acts.
  const ovPage = findPage(ctx, doc, /FISCAL OVERVIEW/);
  const ov = readFiscalOverview(ctx.pageText(doc, ovPage), y.fy);
  const ovLabel = pageLabel(ctx, doc, ovPage);
  const ovTitle = "Fiscal Overview: Appropriations ($ Millions)";
  const ovCite = (f: SummaryFigure): BudgetCite => ({
    doc,
    page: ovPage,
    pageLabel: ovLabel,
    table: ovTitle,
    row: f.label,
    column: `${title}: Fiscal Overview: ${ov.column}`,
  });
  const ovTotal: BudgetValue = { amount: millions(ov.total.value), receipt: ovCite(ov.total) };
  totals.push({
    measure: "spending",
    scope: "general_fund",
    basisKey: BASIS.allActs.key,
    basis: BASIS.allActs.text,
    value: ovTotal,
  });
  tables.push({
    id: "general-fund-appropriations-by-act",
    measure: "spending",
    scope: "general_fund",
    dimension: "category",
    basisKey: BASIS.allActs.key,
    precision: 100_000,
    title: ovTitle,
    total: ovTotal,
    lines: ov.appropriations.map((f) => ({
      ...normalizeLabel(f.label),
      original: f.label,
      amount: millions(f.value),
      receipt: ovCite(f),
    })),
  });
  // The Fiscal Overview's operating budget must be the bill's General Fund GRAND TOTAL (to the
  // printed $0.1 million), or that plus its Supplemental line where the Governor's bill carries
  // the one-time items in Section 1.
  const operating = ov.appropriations.find((a) => a.label === "Operating Budget");
  const supplemental = ov.appropriations.find((a) => a.label === "Supplemental");
  if (!operating) throw new Error(`${doc}: Fiscal Overview has no Operating Budget line`);
  const billMillions = billGf.amount / 1_000_000;
  if (Math.abs(operating.value - billMillions) <= 0.05) {
    // as printed
  } else if (supplemental && Math.abs(operating.value + supplemental.value - billMillions) <= 0.1)
    notes.push(
      `Section 1 of the Governor's bill (General Fund ${fmtMillions(Math.round(billMillions * 10) / 10)}) includes the ${fmtMillions(supplemental.value)} of one-time items that OMB's Fiscal Overview lists as Supplemental beside an Operating Budget of ${fmtMillions(operating.value)}.`,
    );
  else
    throw new Error(
      `${doc}: the Fiscal Overview's Operating Budget (${operating.value}) is not the bill's General Fund (${billMillions})`,
    );
  notes.push(
    `OMB's Fiscal Overview prints the General Fund the Governor recommends across all of the year's acts (operating budget, Grants-in-Aid, one-time supplemental, General Funds to capital): ${fmtMillions(ov.total.value)}, recorded on its own basis ("${BASIS.allActs.key}"). The Bond and Capital Improvements Act's bond-funded and Transportation Trust Fund capital is not in it.`,
  );
  return { totals, tables, notes };
}

function adoptedRevenue(ctx: PlaceContext, y: DeYear): { total: BudgetTotal; note: string } {
  const id = ids(y.fy);
  const st = status(ctx, id.revenueStatus);
  if (!st.signed || st.veto)
    throw new Error(`${id.revenueStatus}: the revenue resolution's status is "${st.status}"`);
  const res = readRevenueResolution(ctx.pageText(id.revenue, 1), y.fy);
  const heading = res.heading
    .toLowerCase()
    .replace(/\b(house|senate|joint|resolution|no)\b/g, (w) => w[0]?.toUpperCase() + w.slice(1));
  const column = `${heading}: estimated net State general fund revenue for Fiscal Year ${y.fy}`;
  return {
    total: {
      measure: "revenue",
      scope: "general_fund",
      basisKey: BASIS.revenue.key,
      basis: `${BASIS.revenue.text}. Adopted by joint resolution of the General Assembly with the Governor's approval (DEFAC's June estimate), as Article VIII, Section 6(b) of the Delaware Constitution requires for the appropriation limit`,
      value: {
        amount: millions(res.net.value),
        receipt: {
          doc: id.revenue,
          page: 1,
          pageLabel: "page 1 of 1",
          table: `Budgeted revenue estimate (${heading}, resolving clause)`,
          row: "estimated net State general fund revenue",
          column,
        },
      },
    },
    note: `Revenue: ${heading} (signed ${st.signed}) adopts gross General Fund revenue of ${fmtMillions(res.gross.value)}, refunds of ${fmtMillions(res.refunds.value)} and net revenue of ${fmtMillions(res.net.value)} for Fiscal Year ${y.fy}; the net is recorded. The resolution prints no revenue by source.`,
  };
}

function cycleFor(ctx: PlaceContext, y: DeYear): CycleDraft {
  const id = ids(y.fy);
  const pagesOf = (doc: string) => ctx.doc(doc).document.pages ?? 0;
  const govS1 = readSection1((p) => ctx.pageText(id.govBill, p), pagesOf(id.govBill));
  const actS1 = readSection1((p) => ctx.pageText(id.act, p), pagesOf(id.act));
  const govSt = status(ctx, id.govBillStatus);
  const actSt = status(ctx, id.actStatus);
  const bondSt = status(ctx, id.bondStatus);
  const grantsSt = status(ctx, id.grantsStatus);

  // Vetoes: the act must have been signed with no veto, or its figures are not the enacted ones.
  if (!actSt.signed || actSt.veto)
    throw new Error(
      `${id.actStatus}: the Budget Bill's status is "${actSt.status}"; a veto must be accounted for`,
    );
  if (actSt.chapter !== `${y.act.volume}:${y.act.chapter}`)
    throw new Error(
      `${id.actStatus}: chapter ${actSt.chapter}, expected ${y.act.volume}:${y.act.chapter}`,
    );

  const govBill: Bill = {
    doc: id.govBill,
    stage: "proposed",
    columnPrefix: `${y.govBill.name} as introduced (the Governor's Recommended Budget)`,
    stageLabel: "Governor's Recommended Budget",
  };
  const act: Bill = {
    doc: id.act,
    stage: "adopted",
    columnPrefix: `Laws of Delaware, Volume ${y.act.volume}, Chapter ${y.act.chapter} (the Budget Act as enacted)`,
    stageLabel: "Operating Budget Act (enacted)",
  };
  const proposed = section1Snapshot(ctx, y, govBill, govS1);
  const extra = proposedRevenueAndOverview(
    ctx,
    y,
    proposed.totals.find((t) => t.scope === "general_fund" && t.measure === "spending")
      ?.value as BudgetValue,
  );
  const adopted = section1Snapshot(ctx, y, act, actS1);
  const revenue = adoptedRevenue(ctx, y);

  const s1Note =
    'Section 1 appropriates the General Fund (GF), Appropriated Special Funds (ASF) and Transportation Trust Fund operations (TFO), in thousands of dollars by department; it authorizes positions in every fund, including Non-appropriated Special Funds (NSF, federal and other funds), whose dollars it does not appropriate. Positions are recorded as authorized positions: Section 7 of the act calls them the act\'s "authorized positions" and Section 14 the agencies\' "authorized complement".';
  const otherActs = (stage: Stage) =>
    stage === "proposed"
      ? `Not included: the Governor's recommended Bond and Capital Improvements Act and one-time supplemental appropriations, which are separate bills (their General Fund share is in OMB's Fiscal Overview total, recorded on its own basis).`
      : `Not included: the year's other appropriation acts, which are separate from the Budget Act and print no combined total with it: the Bond and Capital Improvements Act (${bondSt.bill}, ${bondSt.chapter ? `Laws of Delaware ${bondSt.chapter}, ` : ""}status "${bondSt.status}"), the Grants-in-Aid Act (${grantsSt.bill}, ${grantsSt.chapter ? `Laws of Delaware ${grantsSt.chapter}, ` : ""}status "${grantsSt.status}") and the one-time supplemental appropriations act (${y.supplemental}).`;

  const snapshots: BudgetSnapshot[] = [
    {
      id: `fy${y.fy}-proposed`,
      fiscalYear: y.fy,
      stage: "proposed",
      stageLabel: govBill.stageLabel,
      role: "budget_year",
      columnLabel: `${govBill.columnPrefix}, Section 1: Year ending June 30, ${y.fy}`,
      totals: [...proposed.totals, ...extra.totals],
      tables: [...proposed.tables, ...extra.tables],
      notes: [
        `The Governor's Recommended Budget as introduced: ${govSt.bill} (introduced ${govSt.introduced}), prepared by the Office of Management and Budget.`,
        s1Note,
        ...extra.notes,
        otherActs("proposed"),
      ],
    },
    {
      id: `fy${y.fy}-adopted`,
      fiscalYear: y.fy,
      stage: "adopted",
      stageLabel: act.stageLabel,
      role: "budget_year",
      columnLabel: `${act.columnPrefix}, Section 1: Year ending June 30, ${y.fy}`,
      totals: [...adopted.totals, revenue.total],
      tables: adopted.tables,
      notes: [
        `The Budget Act as the Laws of Delaware print it: Volume ${y.act.volume}, Chapter ${y.act.chapter} (formerly ${y.act.name}).`,
        `Vetoes: none to subtract. The Governor may veto items of an appropriation bill, and the General Assembly's bill page prints any line-item veto beside the signature; for ${actSt.bill} it reads "${actSt.status}", with no veto, so the act's figures are the enacted figures.`,
        s1Note,
        revenue.note,
        otherActs("adopted"),
      ],
    },
  ];

  const events: BudgetEvent[] = [
    quotedEvent(ctx, {
      kind: "proposed_filed",
      date: govSt.introduced,
      label: `The Governor's Recommended Budget Bill (${govSt.bill}) is introduced`,
      status: "held",
      receipt: {
        doc: id.govBillStatus,
        page: null,
        pageLabel: "bill detail page",
        table: "Details",
        row: "Introduced on",
        column: null,
        quote: govSt.introducedQuote,
      },
    }),
    quotedEvent(ctx, {
      kind: "adopted",
      date: actSt.signed,
      label: `The Governor signs the Fiscal Year ${y.fy} Budget Bill (${actSt.bill}), Laws of Delaware ${actSt.chapter}`,
      status: "held",
      receipt: {
        doc: id.actStatus,
        page: null,
        pageLabel: "bill detail page",
        table: "Progress Status",
        row: null,
        column: null,
        quote: actSt.signedQuote as string,
      },
    }),
  ];

  const notes = [
    `Fiscal year ${y.fy} runs from July 1, ${y.fy - 1} to June 30, ${y.fy}. Delaware budgets one year at a time.`,
  ];
  // The session law prints the Governor's approval; say so where it differs from the bill page.
  const approval = approvalDate(ctx, id.act, pagesOf(id.act));
  if (approval && approval.iso !== actSt.signed)
    notes.push(
      `The session law prints "${approval.printed}" (PDF page ${approval.page}), while the bill's page gives "${actSt.status}"; the signature date recorded is the bill page's.`,
    );
  if (y.fy === 2026)
    notes.push(
      'The Fiscal Year 2026 proposal is Governor Carney\'s Recommended Budget (House Bill 100, introduced January 15, 2025). Governor Meyer, who took office on January 21, 2025, presented a "Budget Reset" in April 2025; it was not introduced as a bill and is not recorded.',
    );
  return {
    cycle: `fy${y.fy}`,
    cycleLabel: `Fiscal year ${y.fy} (July 1, ${y.fy - 1} to June 30, ${y.fy})`,
    cadence: "annual",
    events,
    snapshots,
    notes,
  };
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "Approved June 24, 2026", printed on the session law's first or last page. */
function approvalDate(
  ctx: PlaceContext,
  doc: string,
  pages: number,
): { printed: string; iso: string; page: number } | null {
  for (const page of [1, pages - 1, pages]) {
    if (page < 1) continue;
    const m = /^\s*(Approved (\w+) (\d{1,2}), (20\d\d))\s*$/m.exec(ctx.pageText(doc, page));
    if (!m) continue;
    const month = MONTHS.indexOf(m[2] as string) + 1;
    if (month === 0) continue;
    return {
      printed: m[1] as string,
      iso: `${m[4]}-${String(month).padStart(2, "0")}-${(m[3] as string).padStart(2, "0")}`,
      page,
    };
  }
  return null;
}

export const DELAWARE: PlaceBudgetSpec = {
  placeId: "10",
  placeName: "Delaware",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  secondReadingFingerprint: true,
  cycles: (ctx) => YEARS.map((y) => cycleFor(ctx, y)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "The budget figure is the Budget Act's Section 1 appropriations of the General Fund, Appropriated Special Funds and Transportation Trust Fund operations; Census counts what the state spent from every fund.",
          "Federal funds and other non-appropriated special funds (NSF) are spent without an appropriation in the Budget Act (Section 1 authorizes their positions only); Census counts that spending, including the federal share of Medicaid.",
          "Capital is appropriated in the Bond and Capital Improvements Act (general obligation bonds, General Funds to capital and Transportation Trust Fund capital), not in the Budget Act; Census counts capital outlay in general expenditure.",
          "The Grants-in-Aid Act and the one-time supplemental appropriations act are separate acts, outside the budget figure.",
          "Higher education: the Budget Act appropriates the State's operating support to the University of Delaware, Delaware State University and Delaware Technical Community College, not their spending from tuition and other own revenue, which Census counts for the institutions it classifies as state government.",
          "Census general expenditure leaves out utilities, liquor stores and insurance trusts (unemployment compensation, employee retirement), and counts each dollar once after the year; the budget is a plan set before the year.",
        ],
      },
    ],
    unavailable: null,
  },
};
