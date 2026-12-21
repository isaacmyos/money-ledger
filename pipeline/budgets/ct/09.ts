// Connecticut (state government). Fiscal year July 1 to June 30, named for the year it ends. The
// budget is biennial: in February of an odd-numbered year the Governor proposes appropriations for
// both years of the next biennium, the General Assembly passes a budget act by June, and the
// Governor signs it. In even-numbered years a midterm act revises the second year; that is an
// amendment of the adopted budget and is not recorded here (see each cycle's notes).
//
// Figures come from the two documents that carry the appropriations themselves, read by
// ./appropriations.ts:
// - Proposed: Section C ("Proposed Appropriations") of the Governor's budget book, published by the
//   Office of Policy and Management (portal.ct.gov/opm). It is the Governor's appropriations bill.
// - Adopted: the budget act as passed and signed (Public Act 25-168, Public Act 23-204, Special Act
//   21-15), published by the General Assembly (cga.ct.gov). Its sections 1 to 12 appropriate each
//   fund; its closing sections adopt the revenue estimates that support them.
// - Proposed revenue: the Governor's "GENERAL FUND REVENUES" schedule in Section A of the same book
//   (./governor-revenue.ts), column "Net Projected Revenue" of each budget year, in millions: the
//   revenue the proposal is built on, recorded as the budgeted revenue estimate.
// Both print each fund's agencies with an AGENCY TOTAL, the fund's total, its lapses and its net
// appropriation, in two columns, one per fiscal year ("2025-2026", "2026-2027"); each year is its
// own snapshot. Pages are PDF indexes; pageLabel gives the printed folio.
//
// Neither document prints a total across funds. The all-funds figures are the sum of the fund
// totals the document prints, recorded as derived figures that cite each fund's total.
//
// Not used, and why:
// - The Comptroller's "State of CT Expense Data 2012 - Present" (data.ct.gov 43fc-9893), named in
//   the inventory: its "Recommended Amount" is the Core-CT budget ledger's available amount for the
//   year (it includes capital project and special revenue authority carried from earlier years,
//   $15.4 billion of capital projects for FY 2027), not the Governor's recommendation, and the
//   dataset has no enacted-budget column.
// - The Office of Fiscal Analysis budget book ("Connecticut State Budget FY 26 - FY 27"): it restates
//   the enacted budget as of the end of the session, including later acts (its FY 26 General Fund is
//   $169,000 above Public Act 25-168), and neither its title nor its columns ("FY 26 $",
//   "Legislative FY 26") name the adopted stage.
// - The Governor's Special Transportation Fund revenue schedule: the proposal prints revenue for
//   the General Fund and that fund only, not for every appropriated fund, so only the General Fund
//   schedule is recorded (./governor-revenue.ts). Positions are not printed in the budget acts and
//   are not recorded at either stage.
//
// www.cga.ct.gov serves its certificate without the GoDaddy intermediate ("Go Daddy Secure
// Certificate Authority - G2"), so curl cannot verify it with the default trust store. It verifies
// with the intermediate added (CURL_CA_BUNDLE pointing at the system bundle plus gdig2.crt from
// certs.godaddy.com); TLS verification stays on. See docs/budgets-requests.md (Connecticut).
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
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  readFundSections,
  readRevenueSections,
  type BillFigureRow,
  type BillPages,
  type FundSection,
  type RevenueSection,
} from "./appropriations.ts";
import { readGovernorRevenue, REVENUE_SUBTOTAL, REVENUE_TOTAL } from "./governor-revenue.ts";
import { itemAt } from "../../../shared/must.ts";

const OPM = "Connecticut Office of Policy and Management";
const CGA = "Connecticut General Assembly";
const TERMS =
  "Public record published by the State of Connecticut; no license stated, reused as a public record with attribution";

type Stage = BudgetSnapshot["stage"];
type Column = 0 | 1;

/** One budget bill as printed: where its fund sections and revenue sections are. */
interface Bill {
  doc: DocumentSpec;
  stage: Stage;
  /** PDF pages holding the fund sections (reading stops at the first other section). */
  funds: [number, number];
  /** PDF pages holding the revenue-estimate sections, when the bill has them. */
  revenue: [number, number] | null;
  /** The Governor's book: the PDF page of its GENERAL FUND REVENUES schedule (the next page continues it). */
  revenueSchedule: number | null;
  /** Running heads and footers. */
  noise: RegExp[];
  /** The printed folio of a PDF page. */
  pageLabel: (ctx: PlaceContext, page: number) => string;
  /** A short name for receipts: "Public Act No. 25-168". */
  short: string;
  /** Names the snapshot's column with its document: "Public Act No. 25-168", "Governor's Budget, Section C". */
  columnPrefix: string;
  stageLabel: string;
}

interface Biennium {
  cycle: string;
  /** The two fiscal years, as named here (the year each ends). */
  years: [number, number];
  /** The two column headers as printed. */
  columns: [string, string];
  proposed: Bill;
  adopted: Bill;
  billStatus: DocumentSpec;
  events: (ctx: PlaceContext) => BudgetEvent[];
  notes: string[];
}

const ACT_NOISE = [
  /^(House|Senate) Bill No\. \d+$/,
  /^(Public|Special) Act No\. \d+-\d+(\s+\d+ of \d+)?$/,
];
const BOOK_NOISE = [/^[A-F]\s?-\s?\d+$/, /^P?r?o?posed Appropriations$/i];

/** "page 20 of 745", from the act's own footer on that page. */
function actPageLabel(ctx: PlaceContext, doc: string, page: number): string {
  const m = /\b(\d+) of (\d+)\s*$/m.exec(ctx.pageText(doc, page).trimEnd());
  if (!m || Number(m[1]) !== page)
    throw new Error(`${doc} p${page}: footer does not give page ${page}`);
  return `page ${m[1]} of ${m[2]}`;
}

/** "printed page C-15", from the Governor's book's folio on that page. */
function bookPageLabel(ctx: PlaceContext, doc: string, page: number): string {
  const m = /^\s*([A-F])\s?-\s?(\d+)\s*$/m.exec(ctx.pageText(doc, page));
  if (!m) throw new Error(`${doc} p${page}: no folio`);
  return `printed page ${m[1]}-${m[2]}`;
}

const opmBook = (id: string, title: string, path: string, coversYear: number): DocumentSpec => ({
  id,
  title,
  publisher: OPM,
  url: `https://portal.ct.gov/opm/-/media/opm/budget/${path}`,
  format: "pdf",
  file: `${id}.pdf`,
  coversYear,
  terms: TERMS,
});

const act = (id: string, title: string, path: string, coversYear: number): DocumentSpec => ({
  id,
  title,
  publisher: CGA,
  url: `https://www.cga.ct.gov/${path}`,
  format: "pdf",
  file: `${id}.pdf`,
  coversYear,
  terms: TERMS,
});

const billStatus = (
  year: number,
  bill: number,
  label: string,
  coversYear: number,
): DocumentSpec => ({
  id: `bill-status-hb${bill}-${year}`,
  title: `Connecticut General Assembly bill status: ${label} (${year} session), bill history`,
  publisher: CGA,
  url: `https://www.cga.ct.gov/asp/cgabillstatus/cgabillstatus.asp?selBillType=Bill&which_year=${year}&bill_num=${bill}`,
  format: "html",
  file: `bill-status-hb${bill}-${year}.html`,
  coversYear,
  terms: TERMS,
});

function proposedBill(
  doc: DocumentSpec,
  funds: [number, number],
  revenueSchedule: number,
  short: string,
): Bill {
  return {
    doc,
    stage: "proposed",
    funds,
    revenue: null,
    revenueSchedule,
    noise: BOOK_NOISE,
    pageLabel: (ctx, page) => bookPageLabel(ctx, doc.id, page),
    short,
    columnPrefix: "Governor's Budget, Section C",
    stageLabel: "Governor's Budget Proposal",
  };
}

function adoptedBill(
  doc: DocumentSpec,
  funds: [number, number],
  revenue: [number, number],
  short: string,
): Bill {
  return {
    doc,
    stage: "adopted",
    funds,
    revenue,
    revenueSchedule: null,
    noise: ACT_NOISE,
    pageLabel: (ctx, page) => actPageLabel(ctx, doc.id, page),
    short,
    columnPrefix: short,
    stageLabel: `Enacted budget (${short})`,
  };
}

// ---- documents ----

const GOV_2627 = opmBook(
  "governors-budget-fy2026-2027",
  "Governor Lamont's February 5, 2025 Budget Proposal For the FY 2026 - FY 2027 Biennium",
  "2026_2027_biennial_budget/governors_budget_2627_webversion_final_final.pdf",
  2026,
);
const GOV_2425 = opmBook(
  "governors-budget-fy2024-2025",
  "Governor Lamont's February 8, 2023, Budget Proposal For the FY 2024 - FY 2025 Biennium",
  "2024_2025_biennial_budget/budget_webpage/govbudget_2024-25_final-web-version.pdf",
  2024,
);
const GOV_2223 = opmBook(
  "governors-budget-fy2022-2023",
  "FY 2022 - 2023 Governor's Budget: Governor Lamont's February 2021 Budget Proposal",
  "2022_2023_biennial_budget/bud_webpage/govbud_2022-23_final_web_update.pdf",
  2022,
);
const PA_25_168 = act(
  "public-act-25-168",
  "Public Act No. 25-168: An Act Concerning the State Budget for the Biennium Ending June 30, 2027, and Making Appropriations Therefor, and Provisions Related to Revenue and Other Items Implementing the State Budget",
  "2025/ACT/PA/PDF/2025PA-00168-R00HB-07287-PA.PDF",
  2026,
);
const PA_23_204 = act(
  "public-act-23-204",
  "Public Act No. 23-204: An Act Concerning the State Budget for the Biennium Ending June 30, 2025, and Making Appropriations Therefor, and Provisions Related to Revenue and Other Items Implementing the State Budget",
  "2023/ACT/PA/PDF/2023PA-00204-R00HB-06941-PA.PDF",
  2024,
);
const SA_21_15 = act(
  "special-act-21-15",
  "Special Act No. 21-15: An Act Concerning the State Budget for the Biennium Ending June Thirtieth, 2023, and Making Appropriations Therefor, and Making Deficiency and Additional Appropriations for the Fiscal Year Ending June Thirtieth, 2021",
  "2021/ACT/SA/PDF/2021SA-00015-R00HB-06689-SA.PDF",
  2022,
);
const HB_7287 = billStatus(2025, 7287, "HB 7287, the FY 2026 - FY 2027 budget", 2026);
const HB_6941 = billStatus(2023, 6941, "HB 6941, the FY 2024 - FY 2025 budget", 2024);
const HB_6689 = billStatus(2021, 6689, "HB 6689, the FY 2022 - FY 2023 budget", 2022);

// ---- events ----

const pdfQuote = (doc: string, page: number, pageLabel: string, table: string, quote: string) => ({
  doc,
  page,
  pageLabel,
  table,
  row: null,
  column: null,
  quote,
});

const historyQuote = (doc: string, quote: string) => ({
  doc,
  page: null,
  pageLabel: "bill status page, Bill History",
  table: "Bill History",
  row: null,
  column: null,
  quote,
});

interface EventSpec {
  gov: { doc: string; page: number; date: string; quote: string };
  bill: string;
  status: string;
  passed: { date: string; quote: string };
  signed: { date: string; quote: string };
  act: { doc: string; short: string; date: string; quote: string };
}

function events(ctx: PlaceContext, e: EventSpec): BudgetEvent[] {
  return [
    quotedEvent(ctx, {
      kind: "proposed_released",
      date: e.gov.date,
      label: "The Governor proposes the biennial budget",
      status: "held",
      receipt: pdfQuote(e.gov.doc, e.gov.page, "printed page 1", "Introduction", e.gov.quote),
    }),
    quotedEvent(ctx, {
      kind: "adopted",
      date: e.passed.date,
      label: `The General Assembly passes the budget (${e.bill}): final passage in the Senate`,
      status: "held",
      receipt: historyQuote(e.status, e.passed.quote),
    }),
    quotedEvent(ctx, {
      kind: "adopted",
      date: e.signed.date,
      label: `The Governor signs the budget (${e.bill}, ${e.act.short})`,
      status: "held",
      receipt: historyQuote(e.status, e.signed.quote),
    }),
    quotedEvent(ctx, {
      kind: "fiscal_year_start",
      date: e.act.date,
      label: "The biennium's first fiscal year begins; the act's appropriations take effect",
      status: "held",
      receipt: pdfQuote(e.act.doc, 1, "page 1", e.act.short, e.act.quote),
    }),
  ];
}

// ---- bienniums ----

const MIDTERM_NOTE = (year: number, act: string) =>
  `The second year was revised in ${year - 1} (${act}). That revision amends the adopted budget and is not recorded here; the FY ${year} adopted snapshot is the biennial act as first enacted.`;

const BIENNIA: Biennium[] = [
  {
    cycle: "fy2026-2027",
    years: [2026, 2027],
    columns: ["2025-2026", "2026-2027"],
    proposed: proposedBill(GOV_2627, [185, 209], 48, "Governor's Budget, Section C"),
    adopted: adoptedBill(PA_25_168, [1, 40], [738, 744], "Public Act No. 25-168"),
    billStatus: HB_7287,
    events: (ctx) =>
      events(ctx, {
        gov: {
          doc: GOV_2627.id,
          page: 9,
          date: "2025-02-05",
          quote:
            "Governor Lamont's February 5, 2025 Budget Proposal For the FY 2026 - FY 2027 Biennium",
        },
        bill: "HB 7287",
        status: HB_7287.id,
        passed: {
          date: "2025-06-03",
          quote: "6/3/2025 Senate Passed as Amended by House Amendment Schedule A",
        },
        signed: { date: "2025-06-30", quote: "6/30/2025 Signed by the Governor" },
        act: {
          doc: PA_25_168.id,
          short: "Public Act No. 25-168",
          date: "2025-07-01",
          quote: "Section 1. (Effective July 1, 2025) The following sums are appropriated",
        },
      }),
    notes: [MIDTERM_NOTE(2027, "the FY 2027 budget revisions of the 2026 session")],
  },
  {
    cycle: "fy2024-2025",
    years: [2024, 2025],
    columns: ["2023-2024", "2024-2025"],
    proposed: proposedBill(GOV_2425, [221, 243], 78, "Governor's Budget, Section C"),
    adopted: adoptedBill(PA_23_204, [1, 40], [813, 819], "Public Act No. 23-204"),
    billStatus: HB_6941,
    events: (ctx) =>
      events(ctx, {
        gov: {
          doc: GOV_2425.id,
          page: 9,
          date: "2023-02-08",
          quote:
            "Governor Lamont’s February 8, 2023, Budget Proposal For the FY 2024 – FY 2025 Biennium",
        },
        bill: "HB 6941",
        status: HB_6941.id,
        passed: {
          date: "2023-06-06",
          quote: "6/6/2023 Senate Passed as Amended by House Amendment Schedule A,B",
        },
        signed: { date: "2023-06-12", quote: "6/12/2023 Signed by Governor in Original" },
        act: {
          doc: PA_23_204.id,
          short: "Public Act No. 23-204",
          date: "2023-07-01",
          quote: "Section 1. (Effective July 1, 2023) The following sums are appropriated",
        },
      }),
    notes: [MIDTERM_NOTE(2025, "the FY 2025 budget adjustments of the 2024 session")],
  },
  {
    cycle: "fy2022-2023",
    years: [2022, 2023],
    columns: ["2021-2022", "2022-2023"],
    proposed: proposedBill(GOV_2223, [179, 200], 42, "Governor's Budget, Section C"),
    adopted: adoptedBill(SA_21_15, [1, 35], [71, 76], "Special Act No. 21-15"),
    billStatus: HB_6689,
    events: (ctx) =>
      events(ctx, {
        gov: {
          doc: GOV_2223.id,
          page: 7,
          date: "2021-02",
          quote: "Governor Lamont’s February 2021 Budget Proposal",
        },
        bill: "HB 6689",
        status: HB_6689.id,
        passed: {
          date: "2021-06-09",
          quote: "6/9/2021 Senate Passed as Amended by House Amendment Schedule A",
        },
        signed: { date: "2021-06-23", quote: "6/23/2021 Signed by the Governor" },
        act: {
          doc: SA_21_15.id,
          short: "Special Act No. 21-15",
          date: "2021-07-01",
          quote: "Section 1. (Effective July 1, 2021) The following sums are appropriated",
        },
      }),
    notes: [
      MIDTERM_NOTE(2023, "the FY 2023 budget adjustments of the 2022 session"),
      "The FY 2022 - FY 2023 budget was passed as a special act (Special Act 21-15); its appropriations and revenue estimates are printed in the same form as a public act's.",
    ],
  },
];

// ---- tables ----

const SPENDING_BASIS = "ct-gross-appropriations";
const NET_BASIS = "ct-net-appropriations";
const REVENUE_BASIS = "ct-revenue-estimates";
const GOVERNOR_REVENUE_BASIS = "ct-governor-net-projected-revenue";

const BASIS_TEXT = {
  gross: (scope: string) =>
    `Gross appropriations from ${scope}: the sums the budget bill appropriates to each agency, before the lapses the bill subtracts (unallocated lapses, targeted savings). Appropriated funds only: federal grants and other restricted funds that the state does not appropriate, and capital projects authorized by bond acts, are outside them.`,
  net: (scope: string) =>
    `Net appropriations from ${scope}: gross appropriations less the lapses the budget bill subtracts (each fund's "NET" row, or its total where it has no lapses). Appropriated funds only.`,
  revenue: (scope: string) =>
    `Revenue estimates the budget act adopts in support of the appropriations from ${scope}, net of the refunds, credits and transfers the act subtracts.`,
};

/** A receipt for one row of a bill. */
function rowCite(
  ctx: PlaceContext,
  bill: Bill,
  table: string,
  row: BillFigureRow,
  column: string,
  rowLabel = row.label,
): BudgetCite {
  return {
    doc: bill.doc.id,
    page: row.page,
    pageLabel: bill.pageLabel(ctx, row.page),
    table,
    row: rowLabel,
    column,
  };
}

function sectionTitle(bill: Bill, s: FundSection): string {
  return `${bill.short}, Section ${s.section}: sums appropriated from the ${s.fund}`;
}

/** The fund's gross figure: its TOTAL row, or its one row when it prints no total. */
function fundGross(s: FundSection): { row: BillFigureRow; label: string } {
  if (s.total) return { row: s.total, label: s.total.label };
  const only = s.agencies[0];
  if (!only || s.agencies.length !== 1) throw new Error(`${s.fund}: no total`);
  return { row: only.row, label: `${only.agency}: ${only.row.label}` };
}

/** The fund's net figure: its NET row, or its gross figure when it has no lapses. */
function fundNet(s: FundSection): { row: BillFigureRow; label: string } {
  if (s.net) return { row: s.net, label: s.net.label };
  return fundGross(s);
}

function amountOf(row: BillFigureRow, column: Column): number | null {
  const v = row.values[column];
  return v === null || v === 0 ? null : v;
}

function lineFrom(original: string, name: string, amount: number, receipt: BudgetCite): BudgetLine {
  const key = normalizeLabel(name).key;
  return { key, name, original, amount, receipt };
}

/** A table whose total is the sum of the lines the bill prints (no printed total). */
function derivedTotal(stage: Stage, what: string, lines: BudgetLine[]): BudgetValue {
  const amount = lines.reduce((sum, l) => sum + l.amount, 0);
  const first = lines[0];
  const last = lines.at(-1);
  if (!first || !last) throw new Error(`${what}: no lines`);
  return {
    amount,
    receipt: {
      doc: first.receipt.doc,
      page: first.receipt.page,
      pageLabel: `sum of the fund totals printed from ${first.receipt.pageLabel} to ${last.receipt.pageLabel}`,
      table: what,
      row: null,
      column: first.receipt.column,
      derived: {
        method: `${stage} all funds = the sum of the ${lines.length} fund totals the bill prints; the bill prints no total across funds`,
        inputs: lines.map((l) => ({
          doc: l.receipt.doc,
          page: l.receipt.page,
          pageLabel: l.receipt.pageLabel,
          table: l.receipt.table,
          row: l.receipt.row,
          column: l.receipt.column,
        })),
      },
    },
  };
}

function spendingTables(
  ctx: PlaceContext,
  bill: Bill,
  sections: FundSection[],
  column: Column,
  columnLabel: string,
): { tables: BudgetTable[]; totals: BudgetTotal[]; notes: string[] } {
  const general = sections.find((s) => s.fund === "GENERAL FUND");
  if (!general?.total || !general.net) throw new Error(`${bill.doc.id}: no General Fund total`);
  const gfTitle = sectionTitle(bill, general);
  const gfLines = general.agencies.flatMap((a) => {
    const amount = amountOf(a.row, column);
    if (amount === null) return [];
    const { name } = normalizeLabel(a.agency);
    return [
      lineFrom(
        a.agency,
        name,
        amount,
        rowCite(ctx, bill, gfTitle, a.row, columnLabel, `${a.agency}: ${a.row.label}`),
      ),
    ];
  });
  const gfTotal = amountOf(general.total, column);
  if (gfTotal === null) throw new Error(`${bill.doc.id}: General Fund total is blank`);
  const gfTable: BudgetTable = {
    id: "spending-general-fund-by-agency",
    measure: "spending",
    scope: "general_fund",
    dimension: "department",
    basisKey: SPENDING_BASIS,
    precision: 1,
    title: gfTitle,
    total: { amount: gfTotal, receipt: rowCite(ctx, bill, gfTitle, general.total, columnLabel) },
    lines: gfLines,
  };

  const fundTitle = `${bill.short}, Sections ${sections[0]?.section} to ${sections.at(-1)?.section}: total appropriated from each fund`;
  const fundLines = (pick: (s: FundSection) => { row: BillFigureRow; label: string }) =>
    sections.flatMap((s) => {
      const { row, label } = pick(s);
      const amount = amountOf(row, column);
      if (amount === null) return [];
      return [
        lineFrom(
          label,
          tidyName(s.fund),
          amount,
          rowCite(ctx, bill, sectionTitle(bill, s), row, columnLabel, label),
        ),
      ];
    });
  const grossLines = fundLines(fundGross);
  const fundTable: BudgetTable = {
    id: "spending-all-funds-by-fund",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: SPENDING_BASIS,
    precision: 1,
    title: fundTitle,
    total: derivedTotal(bill.stage, fundTitle, grossLines),
    lines: grossLines,
  };
  const netLines = fundLines(fundNet);
  const gfNet = amountOf(general.net, column);
  if (gfNet === null) throw new Error(`${bill.doc.id}: General Fund net is blank`);

  const notes: string[] = [];
  for (const s of sections)
    for (const row of s.unattached) {
      const amount = row.values[column];
      if (amount !== null && amount !== 0)
        notes.push(
          `${sectionTitle(bill, s)} prints a row "${row.label}" of ${amount.toLocaleString("en-US")} under no agency, just above the fund's total, which does not include it (${bill.pageLabel(ctx, row.page)}). It is not a line of any table.`,
        );
    }
  const lapses = general.lapses.flatMap((l) => {
    const v = l.values[column];
    return v === null ? [] : [`${l.label} (${v.toLocaleString("en-US")})`];
  });
  if (lapses.length > 0)
    notes.push(
      `General Fund lapses subtracted from gross to net appropriations: ${lapses.join("; ")}.`,
    );

  return {
    tables: [gfTable, fundTable],
    totals: [
      {
        measure: "spending",
        scope: "all_funds",
        basisKey: NET_BASIS,
        basis: BASIS_TEXT.net("all appropriated funds"),
        value: derivedTotal(bill.stage, `${bill.short}: net appropriations of each fund`, netLines),
      },
      {
        measure: "spending",
        scope: "general_fund",
        basisKey: NET_BASIS,
        basis: BASIS_TEXT.net("the General Fund"),
        value: { amount: gfNet, receipt: rowCite(ctx, bill, gfTitle, general.net, columnLabel) },
      },
      {
        measure: "spending",
        scope: "all_funds",
        basisKey: SPENDING_BASIS,
        basis: BASIS_TEXT.gross("all appropriated funds"),
        value: fundTable.total,
      },
      {
        measure: "spending",
        scope: "general_fund",
        basisKey: SPENDING_BASIS,
        basis: BASIS_TEXT.gross("the General Fund"),
        value: gfTable.total,
      },
    ],
    notes,
  };
}

function revenueTables(
  ctx: PlaceContext,
  bill: Bill,
  sections: RevenueSection[],
  column: Column,
  columnLabel: string,
): { tables: BudgetTable[]; totals: BudgetTotal[] } {
  const general = sections.find((s) => s.fund === "GENERAL FUND");
  if (!general) throw new Error(`${bill.doc.id}: no General Fund revenue section`);
  const title = (s: RevenueSection) =>
    `${bill.short}, Section ${s.section}: ${s.fund} revenue estimates supporting the appropriations`;
  const gfTitle = title(general);
  const named = general.lines.map((l) => ({
    l,
    name: tidyName(l.subheading ? `${l.subheading} - ${l.label}` : l.label),
  }));
  const counts = new Map<string, number>();
  for (const { name } of named) counts.set(name, (counts.get(name) ?? 0) + 1);
  const gfLines = named.flatMap(({ l, name }) => {
    const amount = amountOf(l.row, column);
    if (amount === null) return [];
    const unique = (counts.get(name) ?? 0) > 1 && l.group ? `${name} (${tidyName(l.group)})` : name;
    return [lineFrom(l.label, unique, amount, rowCite(ctx, bill, gfTitle, l.row, columnLabel))];
  });
  const gfTotal = amountOf(general.total, column);
  if (gfTotal === null) throw new Error(`${bill.doc.id}: General Fund revenue total is blank`);
  const gfTable: BudgetTable = {
    id: "revenue-general-fund-by-source",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: REVENUE_BASIS,
    precision: 1,
    title: gfTitle,
    total: { amount: gfTotal, receipt: rowCite(ctx, bill, gfTitle, general.total, columnLabel) },
    lines: gfLines,
  };
  const fundTitle = `${bill.short}, Sections ${sections[0]?.section} to ${sections.at(-1)?.section}: total revenue estimates of each fund`;
  const fundLines = sections.flatMap((s) => {
    const amount = amountOf(s.total, column);
    if (amount === null) return [];
    return [
      lineFrom(
        s.total.label,
        tidyName(s.fund),
        amount,
        rowCite(ctx, bill, title(s), s.total, columnLabel),
      ),
    ];
  });
  const fundTable: BudgetTable = {
    id: "revenue-all-funds-by-fund",
    measure: "revenue",
    scope: "all_funds",
    dimension: "fund",
    basisKey: REVENUE_BASIS,
    precision: 1,
    title: fundTitle,
    total: derivedTotal(bill.stage, fundTitle, fundLines),
    lines: fundLines,
  };
  return {
    tables: [gfTable, fundTable],
    totals: [
      {
        measure: "revenue",
        scope: "all_funds",
        basisKey: REVENUE_BASIS,
        basis: `${BASIS_TEXT.revenue("every appropriated fund")} Transfers between funds (the General Fund's transfer to the Mashantucket Pequot and Mohegan Fund, for one) are counted in both funds.`,
        value: fundTable.total,
      },
      {
        measure: "revenue",
        scope: "general_fund",
        basisKey: REVENUE_BASIS,
        basis: BASIS_TEXT.revenue("the General Fund"),
        value: gfTable.total,
      },
    ],
  };
}

/**
 * The Governor's General Fund revenue by source for one budget year: the schedule's "Net Projected
 * Revenue" column (current-rate revenue plus the proposed changes), in millions, recorded as the
 * budgeted revenue estimate. Subtotal rows are not lines; "Total - General Fund Revenues" is the
 * total; the revenue cap deduction printed below it is not part of it.
 */
function governorRevenueTables(
  ctx: PlaceContext,
  b: Biennium,
  bill: Bill,
  column: Column,
): { tables: BudgetTable[]; totals: BudgetTotal[] } {
  if (bill.revenueSchedule === null) return { tables: [], totals: [] };
  const first = bill.revenueSchedule;
  const schedule = readGovernorRevenue(
    ctx.pageText(bill.doc.id, first),
    ctx.pageText(bill.doc.id, first + 1),
    b.years,
  );
  const year = b.years[column];
  // The first year's net column is printed on the schedule's first page, the second year's on the next.
  const page = first + column;
  const header = `Governor's Budget, General Fund Revenues: Net Projected Revenue FY ${year}`;
  const title = `Budgeted revenue estimate (Governor's Budget, Section A, GENERAL FUND REVENUES, in millions): Net Projected Revenue FY ${year}`;
  const cite = (row: string): BudgetCite => ({
    doc: bill.doc.id,
    page,
    pageLabel: bill.pageLabel(ctx, page),
    table: title,
    row,
    column: header,
  });
  const dollars = (millions: number) => Math.round(millions * 10) * 100_000;
  const end = schedule.rows.findIndex((r) => r.label === REVENUE_TOTAL);
  if (end < 0) throw new Error(`${bill.doc.id}: no "${REVENUE_TOTAL}" row`);
  const lines = schedule.rows.slice(0, end).flatMap((r) => {
    if (REVENUE_SUBTOTAL.test(r.label)) return [];
    const amount = dollars(r.net[column]);
    return amount === 0
      ? []
      : [lineFrom(r.label, normalizeLabel(r.label).name, amount, cite(r.label))];
  });
  const total = itemAt(schedule.rows, end);
  const table: BudgetTable = {
    id: "revenue-general-fund-by-source",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: GOVERNOR_REVENUE_BASIS,
    precision: 100_000,
    title,
    total: { amount: dollars(total.net[column]), receipt: cite(total.label) },
    lines,
  };
  return {
    tables: [table],
    totals: [
      {
        measure: "revenue",
        scope: "general_fund",
        basisKey: GOVERNOR_REVENUE_BASIS,
        basis:
          "Budgeted revenue estimate of the Governor's proposal: net projected General Fund revenue (revenue at current rates plus the proposed revenue changes), by source, net of the refunds, credits and transfers the schedule subtracts (the transfer to the Budget Reserve Fund among them), before the revenue cap deduction. Printed in millions of dollars to one decimal.",
        value: table.total,
      },
    ],
  };
}

const COMMON_NOTES: Record<Stage, string[]> = {
  proposed: [
    "Read from Section C of the Governor's budget book, the Governor's proposed appropriations bill. By law the Governor's bill carries the Legislative and Judicial branches' requested amounts, and subtracts the Governor's recommended reductions to them as lapses (\"Reduce Legislative Branch Funding\", \"Adjust Requested Funding\"), so those agencies' lines are their requests and the net total is the Governor's.",
    'Revenue is the Governor\'s General Fund revenue schedule in Section A of the same book ("GENERAL FUND REVENUES", in millions), column "Net Projected Revenue": revenue at current rates plus the Governor\'s proposed changes, the revenue the proposal is built on. It is recorded as the budgeted revenue estimate. The book prints revenue only for the General Fund and the Special Transportation Fund, so no all-funds revenue is recorded for the proposal.',
    "Positions are not printed in the Governor's bill and are not recorded.",
  ],
  adopted: [
    "Read from the budget act as signed. Agencies with a single account and no AGENCY TOTAL row are recorded at that account.",
    "Positions are not printed in the act and are not recorded.",
  ],
};

function snapshot(ctx: PlaceContext, b: Biennium, bill: Bill, column: Column): BudgetSnapshot {
  const year = b.years[column];
  const columnLabel = b.columns[column];
  const funds = readFundSections({
    pageText: (p) => ctx.pageText(bill.doc.id, p),
    first: bill.funds[0],
    last: bill.funds[1],
    noise: bill.noise,
  } satisfies BillPages);
  const spending = spendingTables(ctx, bill, funds, column, columnLabel);
  const revenue =
    bill.revenueSchedule !== null
      ? governorRevenueTables(ctx, b, bill, column)
      : bill.revenue
        ? revenueTables(
            ctx,
            bill,
            readRevenueSections({
              pageText: (p) => ctx.pageText(bill.doc.id, p),
              first: bill.revenue[0],
              last: bill.revenue[1],
              noise: bill.noise,
            }),
            column,
            columnLabel,
          )
        : { tables: [], totals: [] };
  return {
    id: `fy${year}-${bill.stage}`,
    fiscalYear: year,
    stage: bill.stage,
    stageLabel: bill.stageLabel,
    role: "biennium_year",
    // The bill's own column header ("2025-2026") names no stage; the snapshot's column is named
    // with the bill it is in, as California's schedules are ("<document>: <column header>").
    columnLabel: `${bill.columnPrefix}: ${columnLabel}`,
    totals: [...spending.totals, ...revenue.totals],
    tables: [...spending.tables, ...revenue.tables],
    notes: [...spending.notes, ...COMMON_NOTES[bill.stage]],
  };
}

function cycle(ctx: PlaceContext, b: Biennium): CycleDraft {
  const [first, second] = b.years;
  return {
    cycle: b.cycle,
    cycleLabel: `Fiscal years ${first} and ${second} (July 1, ${first - 1} to June 30, ${second})`,
    cadence: "biennial",
    events: b.events(ctx),
    snapshots: [
      snapshot(ctx, b, b.proposed, 0),
      snapshot(ctx, b, b.adopted, 0),
      snapshot(ctx, b, b.proposed, 1),
      snapshot(ctx, b, b.adopted, 1),
    ],
    notes: [
      "Each fiscal year of the biennium is its own snapshot, read from its own column of the bill; the two years are never added together.",
      "All-funds figures are derived: each bill prints every fund's total but no total across funds, so the all-funds total is the sum of the printed fund totals, and each derived figure cites them.",
      ...b.notes,
    ],
  };
}

export const CONNECTICUT: PlaceBudgetSpec = {
  placeId: "09",
  placeName: "Connecticut",
  fiscalYearStartMonth: 7,
  documents: BIENNIA.flatMap((b) => [b.proposed.doc, b.adopted.doc, b.billStatus]),
  cycles: (ctx) => BIENNIA.map((b) => cycle(ctx, b)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024-2025",
        snapshot: "fy2024-adopted",
        differences: [
          "Appropriated funds only: the budget act appropriates the General Fund, the Special Transportation Fund and ten smaller funds. Federal grants received outside the General Fund, restricted accounts, the University of Connecticut's and the state universities' own operating funds and other non-appropriated funds are not in it; Census counts their spending.",
          "Capital: capital projects are authorized by bond acts, outside the budget act; Census counts capital outlay. Debt service on the bonds is in the budget.",
          "Plan versus spending: appropriations are set before the year and later revised (the FY 2025 midterm adjustments, deficiency appropriations); Census counts what was spent.",
          "Transfers: the budget counts the General Fund's transfer to the Mashantucket Pequot and Mohegan Fund as revenue of that fund, and fringe benefits of employees paid from other funds are budgeted centrally; Census counts each dollar once.",
          "Insurance trusts (pension and unemployment benefit payments) are outside Census general expenditure; the budget's pension contributions are payments into those trusts and are inside it.",
        ],
      },
    ],
    unavailable: null,
  },
};
