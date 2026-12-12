// South Carolina (state government). Fiscal year July 1 to June 30, named for the year it ends.
// South Carolina budgets one year at a time. The Governor submits the Executive Budget in January
// (with his own version of the appropriation bill, Parts IA and IB, and a Statement of Revenues);
// the House Ways and Means Committee then introduces the General Appropriations Bill, which the
// House passes, the Senate Finance Committee reports, the Senate amends and passes, and a
// conference committee settles. The General Assembly ratifies it, the Governor vetoes line items
// and provisos, and the General Assembly takes up the vetoes (overrides are common).
//
// What is read, all from the South Carolina Legislature's budget pages (www.scstatehouse.gov):
//
// - Proposed: the Governor's bill, Part IA ("Governor McMaster's Proposed Budget"), its
//   RECAPITULATION, columns (3) and (4), "GOVERNOR" TOTAL FUNDS and GENERAL FUNDS, by agency, with
//   its GRAND TOTAL, general funds total ("STATE OF SOUTH CAROLINA") and SOURCE OF FUNDS. The
//   Governor's Statement of Revenues, column "Governor's Estimate FY <yyyy-yy>", is recorded as
//   "Budgeted revenue estimate (...)" through the stage alias the lead approved on 2026-12-12
//   (./aliases.ts; GOV_REVENUE_READY).
// - Adopted: the act as ratified, Part IA, as printed in the Statutes at Large: its
//   RECAPITULATION (TOTAL FUNDS and GENERAL FUNDS by agency, totals, SOURCE OF FUNDS) and its
//   STATEMENT OF REVENUES (the estimate of General Fund revenue the act is built on: the Board of
//   Economic Advisors' forecast as the General Assembly adopted it), recorded as "Budgeted revenue
//   estimate (...)" under the lead's ruling.
//
// Vetoes (the lead's clarification from Nebraska): the act's Part IA prints each line as ratified,
// and its totals include the lines the Governor vetoed (in the Statutes at Large print a vetoed
// line is set in bold italics; one the General Assembly sustained is marked "*", one it overrode
// "**"). So the adopted figures subtract every Part IA line item whose veto stood, as derived
// figures citing the act's line and the act's note on vetoes, and keep every overridden line.
// FY 2023: two lines (ANNABELLE, PLASMA GAMES; vetoes sustained June 28, 2022). FY 2027: one line
// (Youth Challenge Program; vetoed August 17, 2026, no override recorded). In every other year
// the Governor's veto message vetoes Part IB provisos only, which `partIbOnly` confirms from the
// message's text; Part IB vetoes (including the one-time appropriations of Proviso 118) do not
// change Part IA. tests/budgets/sc-readers.test.ts confirms with pdfplumber that the vetoed lines
// declared here are exactly the bold-italic text of each act's Part IA.
//
// Part IA is South Carolina's recurring budget plus the one-time items it lists. The one-time
// appropriations of Part IB Proviso 118 (nonrecurring revenue) and the separate Capital Reserve
// Fund act are not in it, and neither is in these figures. Supplemental appropriations are later
// acts and are not recorded.
//
// Dates: the Governor's transmittal letter in the Executive Budget book, the Legislature's budget
// page for the bill (each version's date), and the act's title (the fiscal year it covers).
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { quotedEvent, totalOf } from "../lib/build.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { aliasStage } from "../lib/stage-aliases.ts";
import {
  readActRecap,
  readActRevenue,
  readGovRecap,
  readGovRevenue,
  type PrintedRow,
  type Recap,
  type RevenueStatement,
} from "./readers.ts";

const LSA = "South Carolina Legislative Services Agency (South Carolina Legislature Online)";
const GOV = "Office of the Governor of South Carolina, Executive Budget Office";
const TERMS = "Public record of the State of South Carolina.";
const SITE = "https://www.scstatehouse.gov";

// ---------------------------------------------------------------------------------------------
// Years

export interface Veto {
  /** PDF page of the act's Part IA where the vetoed line is printed. */
  page: number;
  /** The section heading printed on that page ("H630-DEPARTMENT OF EDUCATION"). */
  section: string;
  /** The recapitulation row's agency code. */
  code: string;
  row: string;
  total: number;
  general: number | null;
  /** "*": the act marks the veto sustained. */
  marker: "*" | null;
}

interface VetoRecord {
  vetoes: Veto[];
  /** The act's note on vetoes (end of Part IB): page and the sentences that must be on it. */
  legend: { page: number; quotes: string[] };
  /** Why the vetoes stood. */
  status: string;
  /** FY 2027: the bill's history must record no override. */
  history?: boolean;
}

interface YearSpec {
  fy: number;
  /** "126_2025-2026" */
  session: string;
  bill: string;
  act: string;
  ratification: string;
  govRecap: [number, number];
  actRecap: [number, number];
  /** The Executive Budget book's file name and the page of the Governor's letter. */
  book: { file: string; letterPage: number; date: string; quote: string };
  /** Text veto messages (vetoing Part IB only); null where the message is a scan. */
  vetoMessage: string | null;
  partIaVetoes: VetoRecord | null;
}

const YEARS: YearSpec[] = [
  {
    fy: 2027,
    session: "126_2025-2026",
    bill: "5126",
    act: "259",
    ratification: "276",
    govRecap: [259, 263],
    actRecap: [204, 206],
    book: { file: "gbud2026.pdf", letterPage: 3, date: "2026-01-12", quote: "January 12, 2026" },
    vetoMessage: null,
    partIaVetoes: {
      vetoes: [
        {
          page: 188,
          section: "E240-ADJUTANT GENERAL'S OFFICE",
          code: "E240",
          row: "YOUTH CHALLENGE PROGRAM",
          total: 800_000,
          general: 800_000,
          marker: null,
        },
      ],
      legend: {
        page: 502,
        quotes: [
          "Text printed in italic, boldface indicates sections vetoed by the Governor on August 17, 2026.",
          "Provisions not vetoed by the Governor took effect for the fiscal year beginning July 1, 2026.",
        ],
      },
      status:
        "The Governor vetoed it on August 17, 2026 (Veto 1 of his message: the Youth Challenge Academy closed in June 2026). The bill's history (read December 12, 2026) records the vetoes and no override, and a vetoed item is not law unless the General Assembly overrides it, so it is left out; an override would need a rerun.",
      history: true,
    },
  },
  {
    fy: 2026,
    session: "126_2025-2026",
    bill: "4025",
    act: "69",
    ratification: "97",
    govRecap: [260, 265],
    actRecap: [207, 209],
    book: { file: "gbud2025.pdf", letterPage: 3, date: "2025-01-13", quote: "January 13, 2025" },
    vetoMessage: "gmbvto25.pdf",
    partIaVetoes: null,
  },
  {
    fy: 2025,
    session: "125_2023-2024",
    bill: "5100",
    act: "226",
    ratification: "252",
    govRecap: [253, 258],
    actRecap: [207, 209],
    book: { file: "gbud2024.pdf", letterPage: 3, date: "2024-01-05", quote: "January 5, 2024" },
    vetoMessage: "gmbvto24.pdf",
    partIaVetoes: null,
  },
  {
    fy: 2024,
    session: "125_2023-2024",
    bill: "4300",
    act: "84",
    ratification: "102",
    govRecap: [254, 258],
    actRecap: [194, 196],
    book: { file: "gbud2023.pdf", letterPage: 3, date: "2023-01-06", quote: "January 6, 2023" },
    vetoMessage: "gmbvto23.pdf",
    partIaVetoes: null,
  },
  {
    fy: 2023,
    session: "124_2021-2022",
    bill: "5150",
    act: "239",
    ratification: "271",
    govRecap: [262, 267],
    actRecap: [207, 209],
    book: { file: "gbud2022.pdf", letterPage: 3, date: "2022-01-10", quote: "January 10, 2022" },
    vetoMessage: null,
    partIaVetoes: {
      vetoes: [
        {
          page: 8,
          section: "H630-DEPARTMENT OF EDUCATION",
          code: "H630",
          row: "ANNABELLE",
          total: 1_000_000,
          general: null,
          marker: "*",
        },
        {
          page: 8,
          section: "H630-DEPARTMENT OF EDUCATION",
          code: "H630",
          row: "PLASMA GAMES",
          total: 1_500_000,
          general: null,
          marker: "*",
        },
      ],
      legend: {
        page: 458,
        quotes: [
          "Text printed in italic, boldface indicates sections vetoed by the Govenor on June 22, 2022.",
          "*Indicates those vetoes sustained by the General Assembly on June 28, 2022.",
          "**Indicates those vetoes overridden by the General Assembly on June 28, 2022.",
        ],
      },
      status:
        'The act marks both "*", vetoes the General Assembly sustained on June 28, 2022; both are Education Improvement Act one-time items of Section 1, Department of Education (VIII.J, EIA NON-RECURRING), printed in TOTAL FUNDS only. No Part IA line is marked "**" (overridden).',
    },
  },
  {
    fy: 2022,
    session: "124_2021-2022",
    bill: "4100",
    act: "94",
    ratification: "116",
    govRecap: [262, 267],
    actRecap: [204, 206],
    book: { file: "gbud2022.pdf", letterPage: 3, date: "2021-01-08", quote: "January 8, 2021" },
    vetoMessage: "gmbvto21.pdf",
    partIaVetoes: null,
  },
];

/** The Part IA line items vetoed and left out, by fiscal year (tests/budgets/sc-readers.test.ts). */
export const PART_IA_VETOES: ReadonlyMap<number, { file: string; vetoes: readonly Veto[] }> =
  new Map(
    YEARS.map((y) => [
      y.fy,
      { file: `act-${y.fy}-part-ia.pdf`, vetoes: y.partIaVetoes?.vetoes ?? [] },
    ]),
  );

const sessionYear = (y: YearSpec) => y.fy - 1;
const fyLabel = (y: YearSpec) => `${sessionYear(y)}-${String(y.fy).slice(2)}`;
const fyLong = (y: YearSpec) => `${sessionYear(y)}-${y.fy}`;
const folder = (y: YearSpec) => `${SITE}/sess${y.session}/appropriations${sessionYear(y)}`;

const ids = (y: YearSpec) => ({
  govPartIa: `gov-${y.fy}-part-ia`,
  govRevenue: `gov-${y.fy}-revenue`,
  book: `gov-${y.fy}-executive-budget`,
  actPartIa: `act-${y.fy}-part-ia`,
  actPartIb: `act-${y.fy}-part-ib`,
  vetoMessage: `veto-${y.fy}`,
  billPage: `bill-${y.fy}`,
  history: `history-${y.fy}`,
});

const actName = (y: YearSpec) =>
  `Act No. ${y.act} of ${sessionYear(y)} (R. ${y.ratification}, H. ${y.bill})`;

function documentsOf(y: YearSpec): DocumentSpec[] {
  const id = ids(y);
  const base = folder(y);
  const doc = (
    d: Omit<DocumentSpec, "coversYear" | "terms" | "format"> & { format?: DocumentSpec["format"] },
  ): DocumentSpec => ({ format: "pdf", coversYear: y.fy, terms: TERMS, ...d });
  const docs: DocumentSpec[] = [
    doc({
      id: id.govPartIa,
      title: `Governor McMaster's Proposed Budget, Fiscal Year ${fyLong(y)}: Part IA (the Governor's bill)`,
      publisher: GOV,
      url: `${base}/GOVPartIA.pdf`,
      file: `gov-${y.fy}-part-ia.pdf`,
    }),
    doc({
      id: id.govRevenue,
      title: `Governor McMaster's Proposed Budget, Fiscal Year ${fyLong(y)}: Statement of Revenues`,
      publisher: GOV,
      url: `${base}/GOVRev.pdf`,
      file: `gov-${y.fy}-statement-of-revenues.pdf`,
    }),
    doc({
      id: id.book,
      title: `Executive Budget, State of South Carolina, Fiscal Year ${fyLabel(y)} (Governor Henry Dargan McMaster)`,
      publisher: GOV,
      url: `${base}/${y.book.file}`,
      file: `gov-${y.fy}-executive-budget.pdf`,
    }),
    doc({
      id: id.actPartIa,
      title: `${actName(y)}, the General Appropriations Act for Fiscal Year ${fyLabel(y)}, as ratified: Part IA (Statutes at Large)`,
      publisher: LSA,
      url: `${base}/tap1a.pdf`,
      file: `act-${y.fy}-part-ia.pdf`,
    }),
    doc({
      id: id.billPage,
      title: `General Appropriations Bill H. ${y.bill}, Fiscal Year ${fyLong(y)} (the Legislature's budget page)`,
      publisher: LSA,
      url: `${base}/gab${y.bill}`,
      format: "html",
      file: `bill-${y.fy}.html`,
    }),
  ];
  if (y.partIaVetoes)
    docs.push(
      doc({
        id: id.actPartIb,
        title: `${actName(y)}, the General Appropriations Act for Fiscal Year ${fyLabel(y)}, as ratified: Part IB (Statutes at Large)`,
        publisher: LSA,
        url: `${base}/tap1b.pdf`,
        file: `act-${y.fy}-part-ib.pdf`,
      }),
    );
  if (y.partIaVetoes?.history)
    docs.push(
      doc({
        id: id.history,
        title: `H. ${y.bill} (Act No. ${y.act} of ${sessionYear(y)}): bill history`,
        publisher: LSA,
        url: `${SITE}/billsearch?billnumbers=${y.bill}&session=${y.session.split("_")[0]}&summary=B`,
        format: "html",
        file: `history-${y.fy}.html`,
      }),
    );
  if (y.vetoMessage)
    docs.push(
      doc({
        id: id.vetoMessage,
        title: `Governor McMaster's veto message on H. ${y.bill}, the Fiscal Year ${fyLabel(y)} General Appropriations Act`,
        publisher: GOV,
        url: `${base}/${y.vetoMessage}`,
        file: `veto-${y.fy}.pdf`,
      }),
    );
  return docs;
}

// ---------------------------------------------------------------------------------------------
// Labels

/** The Governor's Statement of Revenues column, with its edition (read through ./aliases.ts). */
export const govRevenueColumn = (fyShort: string) =>
  `Governor McMaster's Proposed Budget, Statement of Revenues: Governor's Estimate FY ${fyShort}`;
const GOV_REVENUE_READY = (y: YearSpec) => aliasStage(govRevenueColumn(fyLabel(y))) === "proposed";

const govColumn = (y: YearSpec, header: "TOTAL FUNDS (3)" | "GENERAL FUNDS (4)") =>
  `Governor McMaster's Proposed Budget, Part IA Recapitulation: ${fyLong(y)} GOVERNOR ${header}`;
const actColumn = (y: YearSpec, header: string) =>
  `${actName(y)}, General Appropriations Act, ${header}`;

const dollars = (n: number) => `$${n.toLocaleString("en-US")}`;
const collapse = (s: string) => s.replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();

/** "printed page 259" where the page prints its number, otherwise the PDF page. */
function folio(ctx: PlaceContext, doc: string, page: number): string {
  const text = ctx.pageText(doc, page);
  const m =
    /^\s*(?:p\.|pg\.|PAGE)\s*(\d+)\s*$/m.exec(text) ??
    /OF SOUTH CAROLINA\s+(\d+)\s*$/m.exec(text) ??
    /^\s*(\d+)\s+STATUTES AT LARGE/m.exec(text);
  return m?.[1] ? `printed page ${m[1]}` : `PDF page ${page}`;
}

// ---------------------------------------------------------------------------------------------
// Vetoes

interface VetoCut {
  code: string;
  total: number;
  general: number;
  cites: BudgetCite[];
}

/** Confirm each declared Part IA veto on the act's page and the act's note, and return its cut. */
function vetoCuts(ctx: PlaceContext, y: YearSpec): VetoCut[] {
  const record = y.partIaVetoes;
  if (!record) return [];
  const id = ids(y);
  const legendText = collapse(ctx.pageText(id.actPartIb, record.legend.page));
  for (const q of record.legend.quotes)
    if (!legendText.includes(collapse(q)))
      throw new Error(`FY ${y.fy} vetoes: "${q}" not on ${id.actPartIb} p${record.legend.page}`);
  if (record.history) {
    const history = ctx.htmlText(id.history);
    if (!history.includes("Certain items vetoed by Governor"))
      throw new Error(`FY ${y.fy}: the bill history records no vetoes`);
    if (/Veto (overrid|sustain)/i.test(history))
      throw new Error(`FY ${y.fy}: the bill history now records veto actions; review the vetoes`);
  }
  const legendCite: BudgetCite = {
    doc: id.actPartIb,
    page: record.legend.page,
    pageLabel: folio(ctx, id.actPartIb, record.legend.page),
    table: "PLEASE NOTE (the act's note on the Governor's vetoes)",
    row: null,
    column: null,
  };
  return record.vetoes.map((v) => {
    const lines = ctx.pageText(id.actPartIa, v.page).split("\n");
    if (!lines.some((l) => collapse(l) === v.section))
      throw new Error(`FY ${y.fy} veto ${v.row}: p${v.page} is not in ${v.section}`);
    const fig = (n: number) => n.toLocaleString("en-US");
    const want = [v.row, fig(v.total), ...(v.general === null ? [] : [fig(v.general)])].join(" ");
    const at = lines.flatMap((l, i) => (collapse(l) === want ? [i] : []));
    const i = at[0];
    if (at.length !== 1 || i === undefined)
      throw new Error(`FY ${y.fy} veto: ${at.length} lines "${want}" on act p${v.page}`);
    if (v.marker) {
      const before = lines
        .slice(0, i)
        .reverse()
        .find((l) => l.trim() !== "");
      if (before?.trim() !== v.marker)
        throw new Error(`FY ${y.fy} veto ${v.row}: not marked "${v.marker}" in the act`);
    }
    const cite = (column: string): BudgetCite => ({
      doc: id.actPartIa,
      page: v.page,
      pageLabel: folio(ctx, id.actPartIa, v.page),
      table: `Part IA, ${v.section} (vetoed line, set in bold italics)`,
      row: v.row,
      column,
    });
    return {
      code: v.code,
      total: v.total,
      general: v.general ?? 0,
      cites: [
        cite(actColumn(y, "TOTAL FUNDS")),
        ...(v.general === null ? [] : [cite(actColumn(y, "GENERAL FUNDS"))]),
        legendCite,
      ],
    };
  });
}

/** A printed figure less the vetoes that strike it, as a derived adopted figure. */
function lessVetoes(
  value: BudgetValue,
  cuts: VetoCut[],
  amount: (c: VetoCut) => number,
  what: string,
): BudgetValue {
  const hits = cuts.filter((c) => amount(c) !== 0);
  if (hits.length === 0) return value;
  const cut = hits.reduce((s, c) => s + amount(c), 0);
  return {
    amount: value.amount - cut,
    receipt: {
      ...value.receipt,
      derived: {
        method: `adopted ${what} = the act's printed figure less ${dollars(cut)} of Part IA line items the Governor vetoed (${hits.length}) whose veto stood`,
        inputs: [value.receipt, ...hits.flatMap((c) => c.cites)],
      },
    },
  };
}

/** Every heading of a text veto message vetoes a Part IB proviso (so Part IA is untouched). */
function partIbOnly(ctx: PlaceContext, y: YearSpec): string {
  const id = ids(y).vetoMessage;
  const pages = ctx.doc(id).document.pages ?? 0;
  const text = Array.from({ length: pages }, (_, i) => ctx.pageText(id, i + 1)).join("\n");
  const heads = [...text.matchAll(/^\s*Veto (\d+)\b/gm)];
  if (heads.length === 0) throw new Error(`FY ${y.fy}: no veto headings in ${id}`);
  heads.forEach((m, i) => {
    if (Number(m[1]) !== i + 1) throw new Error(`FY ${y.fy}: veto headings out of order in ${id}`);
    const seg = collapse(text.slice(m.index + m[0].length, m.index + m[0].length + 250));
    const part = /Part ?[I1](A|B)\b/.exec(seg);
    if (part?.[1] !== "B")
      throw new Error(
        `FY ${y.fy}: Veto ${m[1]} in ${id} is not a Part IB veto ("${seg.slice(0, 80)}")`,
      );
  });
  return `Vetoes: the Governor's veto message on H. ${y.bill} (${heads.length} vetoes) strikes Part IB provisos only, none a Part IA line item, so Part IA is as ratified and nothing is subtracted. Overrides or sustained vetoes of those provisos (including one-time appropriations in Proviso 118) do not change Part IA.`;
}

// ---------------------------------------------------------------------------------------------
// Recapitulation tables

interface RecapRead {
  doc: string;
  title: string;
  recap: Recap;
  totalCol: number;
  generalCol: number;
  totalColumn: string;
  generalColumn: string;
}

function rowLabel(r: PrintedRow): string {
  return r.code ? `${r.code} ${r.label}` : r.label;
}

function recapSnapshot(
  ctx: PlaceContext,
  read: RecapRead,
  cuts: VetoCut[],
  basis: { key: string; all: string; general: string; byFund: string | null },
): { tables: BudgetTable[]; totals: BudgetTotal[] } {
  const { doc, recap } = read;
  const cite = (r: PrintedRow, column: string): BudgetCite => ({
    doc,
    page: r.page,
    pageLabel: folio(ctx, doc, r.page),
    table: read.title,
    row: rowLabel(r),
    column,
  });
  const value = (r: PrintedRow, col: number, column: string): BudgetValue => {
    const amount = r.figures.get(col);
    if (amount === undefined)
      throw new Error(`${doc}: ${rowLabel(r)} prints no figure in ${column}`);
    return { amount, receipt: cite(r, column) };
  };
  const lines = (col: number, column: string, cutOf: (c: VetoCut) => number): BudgetLine[] =>
    recap.agencies.flatMap((r) => {
      if (!r.figures.has(col)) return [];
      const mine = cuts.filter((c) => c.code === r.code);
      if (
        cuts.some((c) => c.code === r.code) &&
        recap.agencies.filter((a) => a.code === r.code).length !== 1
      )
        throw new Error(`${doc}: agency code ${r.code} is not unique`);
      const v = lessVetoes(value(r, col, column), mine, cutOf, `${r.label} (${column})`);
      if (v.amount === 0) return [];
      const { name, key } = normalizeLabel(r.label);
      return [{ key, name, original: r.label, amount: v.amount, receipt: v.receipt }];
    });
  for (const c of cuts)
    if (!recap.agencies.some((a) => a.code === c.code))
      throw new Error(
        `${doc}: a veto strikes agency ${c.code}, which the recapitulation does not print`,
      );
  const base = {
    measure: "spending" as const,
    precision: 1,
    title: read.title,
    basisKey: basis.key,
  };
  const allTotal = lessVetoes(
    value(recap.grandTotal, read.totalCol, read.totalColumn),
    cuts,
    (c) => c.total,
    "all funds total",
  );
  const generalTotal = lessVetoes(
    value(recap.generalTotal, read.generalCol, read.generalColumn),
    cuts,
    (c) => c.general,
    "general funds total",
  );
  const all: BudgetTable = {
    ...base,
    id: "all-funds-by-agency",
    scope: "all_funds",
    dimension: "department",
    total: allTotal,
    lines: lines(read.totalCol, read.totalColumn, (c) => c.total),
  };
  const general: BudgetTable = {
    ...base,
    id: "general-funds-by-agency",
    scope: "general_fund",
    dimension: "department",
    total: generalTotal,
    lines: lines(read.generalCol, read.generalColumn, (c) => c.general),
  };
  const tables = [all, general];
  // Source of funds: printed in the total funds column. The general funds line must equal the
  // general funds total, and the block's GRAND TOTAL the recapitulation's.
  const sourcesTotal = value(recap.sourcesTotal, read.totalCol, read.totalColumn);
  const grand = value(recap.grandTotal, read.totalCol, read.totalColumn);
  const generalSource = recap.sources.find((s) => s.label === "APPROP GENERAL FUNDS");
  const printedGeneral = value(recap.generalTotal, read.generalCol, read.generalColumn);
  if (sourcesTotal.amount !== grand.amount)
    throw new Error(`${doc}: SOURCE OF FUNDS GRAND TOTAL differs from the recapitulation's`);
  if (generalSource?.figures.get(read.totalCol) !== printedGeneral.amount)
    throw new Error(`${doc}: APPROP GENERAL FUNDS differs from the general funds total`);
  if (basis.byFund) {
    const fundLines: BudgetLine[] = recap.sources.map((s) => {
      const v = lessVetoes(
        value(s, read.totalCol, read.totalColumn),
        s === generalSource ? cuts : [],
        (c) => c.general,
        `${s.label}`,
      );
      const { name, key } = normalizeLabel(s.label);
      return { key, name, original: s.label, amount: v.amount, receipt: v.receipt };
    });
    tables.push({
      ...base,
      id: "all-funds-by-source-of-funds",
      scope: "all_funds",
      dimension: "fund",
      title: `${read.title}: SOURCE OF FUNDS`,
      total: lessVetoes(
        {
          amount: sourcesTotal.amount,
          receipt: { ...sourcesTotal.receipt, table: `${read.title}: SOURCE OF FUNDS` },
        },
        cuts,
        (c) => c.total,
        "all funds total (source of funds)",
      ),
      lines: fundLines.map((l) => ({
        ...l,
        receipt: { ...l.receipt, table: `${read.title}: SOURCE OF FUNDS` },
      })),
    });
  }
  return {
    tables,
    totals: [totalOf(all, basis.all), totalOf(general, basis.general)],
  };
}

// ---------------------------------------------------------------------------------------------
// Revenue

function revenueTable(
  ctx: PlaceContext,
  doc: string,
  statement: RevenueStatement,
  col: number,
  column: string,
  printedTitle: string,
  basisKey: string,
): BudgetTable {
  const cite = (r: PrintedRow): BudgetCite => ({
    doc,
    page: r.page,
    pageLabel: folio(ctx, doc, r.page),
    table: printedTitle,
    row: r.label,
    column,
  });
  const lines: BudgetLine[] = statement.rows.flatMap((r) => {
    const amount = r.figures.get(col);
    if (amount === undefined || amount === 0) return [];
    const { name, key } = normalizeLabel(r.label);
    return [{ key, name, original: r.label, amount, receipt: cite(r) }];
  });
  const total = statement.total.figures.get(col);
  if (total === undefined) throw new Error(`${doc}: the revenue total prints no figure`);
  return {
    id: "general-fund-revenue-by-source",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey,
    precision: 1,
    title: `Budgeted revenue estimate (${printedTitle})`,
    total: { amount: total, receipt: cite(statement.total) },
    lines,
  };
}

const REVENUE_BASIS = (who: string) =>
  `Budgeted revenue estimate: General Fund revenue by source for the year, ${who}, before the transfer to the Tax Relief Trust Fund (§11-11-150) and other adjustments that give the net General Fund revenue available for appropriation. An estimate, not actual collections; Education Improvement Act, transportation and lottery revenues are not included.`;

// ---------------------------------------------------------------------------------------------
// Snapshots

const PROPOSED_BASIS =
  "Part IA of the Governor's proposed appropriation bill, all sources (general, federal and other funds), by agency as its Recapitulation prints it (the GOVERNOR column). Not included: the one-time appropriations the Governor proposed in Part IB Proviso 118 (nonrecurring revenue) and his Capital Reserve Fund bill.";
const PROPOSED_GF_BASIS =
  "General funds appropriated in Part IA of the Governor's proposed bill (the Recapitulation's GOVERNOR GENERAL FUNDS column, totaled as STATE OF SOUTH CAROLINA).";
const ADOPTED_BASIS =
  "Part IA of the General Appropriations Act as ratified, all sources (general, federal and other funds), by agency as the act's Recapitulation prints it, less the Part IA line items the Governor vetoed whose veto stood (overridden items stay in). Not included: the one-time appropriations of Part IB Proviso 118 (nonrecurring revenue), the separate Capital Reserve Fund act, and supplemental appropriations made later.";
const ADOPTED_GF_BASIS =
  "General funds appropriated in Part IA of the act as ratified (the Recapitulation's GENERAL FUNDS column, totaled as STATE OF SOUTH CAROLINA), less the general funds of Part IA line items whose veto stood.";

function proposedSnapshot(ctx: PlaceContext, y: YearSpec): BudgetSnapshot {
  const id = ids(y);
  const recap = readGovRecap((p) => ctx.pageText(id.govPartIa, p), ...y.govRecap);
  const header = ctx.pageText(id.govPartIa, y.govRecap[0]);
  if (!new RegExp(`${fyLong(y)}\\s+${fyLong(y)}`).test(header) || !/GOVERNOR/.test(header))
    throw new Error(`${id.govPartIa} p${y.govRecap[0]}: column (3) is not "${fyLong(y)} GOVERNOR"`);
  const totalColumn = govColumn(y, "TOTAL FUNDS (3)");
  const generalColumn = govColumn(y, "GENERAL FUNDS (4)");
  const read = recapSnapshot(
    ctx,
    {
      doc: id.govPartIa,
      title: "Part IA, RECAPITULATION",
      recap,
      totalCol: 2,
      generalCol: 3,
      totalColumn,
      generalColumn,
    },
    [],
    { key: "sc-part-ia", all: PROPOSED_BASIS, general: PROPOSED_GF_BASIS, byFund: "yes" },
  );
  // Columns (5) and (6) (Ways and Means) are blank in the Governor's edition.
  if (recap.agencies.some((r) => r.figures.has(4) || r.figures.has(5)))
    throw new Error(`${id.govPartIa}: the WAYS & MEANS columns are not blank`);
  const notes = [
    `The Governor's bill, Part IA, RECAPITULATION (PDF pages ${y.govRecap[0]} to ${y.govRecap[1]}), columns (3) and (4), "${fyLong(y)} GOVERNOR". Columns (1) and (2) are the current year's appropriations; columns (5) and (6), for the Ways and Means Committee, are blank in this edition. The stage is the edition: the Legislature's budget page lists it under "Governor McMaster's Proposed Budget".`,
  ];
  const statement = readGovRevenue((p) => ctx.pageText(id.govRevenue, p));
  const govNet = statement.net.figures.get(2);
  const govGf = read.totals.find((t) => t.scope === "general_fund")?.value.amount;
  if (govNet === undefined || govGf === undefined)
    throw new Error(`${id.govRevenue}: no net General Fund revenue or general funds total`);
  const netNote =
    govNet === govGf
      ? `His Total General Fund Revenues after the transfer to the Tax Relief Trust Fund, ${dollars(govNet)}, equals the general funds his bill appropriates.`
      : `His Total General Fund Revenues after the transfer to the Tax Relief Trust Fund is ${dollars(govNet)}; his bill appropriates ${dollars(govGf)} of general funds in Part IA.`;
  if (GOV_REVENUE_READY(y)) {
    const rev = revenueTable(
      ctx,
      id.govRevenue,
      statement,
      2,
      govRevenueColumn(fyLabel(y)),
      `Statement of Revenues: Estimate of General, School, Transportation, Education Improvement Act and Education Lottery Revenues, Fiscal Year ${fyLabel(y)}`,
      "sc-gf-revenue-gross",
    );
    read.tables.push(rev);
    read.totals.push(
      totalOf(
        rev,
        REVENUE_BASIS(
          "as the Governor estimated it for his budget (the Board of Economic Advisors' forecast adjusted for his proposals)",
        ),
      ),
    );
    notes.push(
      `Revenue: the Governor's Statement of Revenues, column "Governor's Estimate FY ${fyLabel(y)}", General Fund revenues to the Subtotal. ${netNote}`,
    );
  } else {
    notes.push(
      `Revenue is not recorded yet: the Governor's Statement of Revenues heads his column "Governor's Estimate FY ${fyLabel(y)}" (beside the Board of Economic Advisors' estimate), which the stage check reads as an estimate; it is recorded as a budgeted revenue estimate once its stage alias is approved (docs/budgets-requests.md, South Carolina). ${netNote}`,
    );
  }
  return {
    id: `fy${y.fy}-proposed`,
    fiscalYear: y.fy,
    stage: "proposed",
    stageLabel: "Governor's Executive Budget (the Governor's proposed bill)",
    role: "budget_year",
    columnLabel: totalColumn,
    totals: read.totals,
    tables: read.tables,
    notes,
  };
}

function adoptedSnapshot(ctx: PlaceContext, y: YearSpec): BudgetSnapshot {
  const id = ids(y);
  const pageText = (p: number) => ctx.pageText(id.actPartIa, p);
  const recap = readActRecap(pageText, ...y.actRecap);
  const cuts = vetoCuts(ctx, y);
  const notes: string[] = [
    `${actName(y)}, Part IA as printed in the Statutes at Large, RECAPITULATION (PDF pages ${y.actRecap[0]} to ${y.actRecap[1]}): TOTAL FUNDS and GENERAL FUNDS by agency. The act's Part IA prints each line as ratified, and its totals include the lines the Governor vetoed.`,
  ];
  if (y.partIaVetoes) {
    const total = cuts.reduce((s, c) => s + c.total, 0);
    const general = cuts.reduce((s, c) => s + c.general, 0);
    notes.push(
      `Reflects ${dollars(total)} of Part IA line-item vetoes (${general > 0 ? `${dollars(general)} of it general funds` : "none of it general funds"}): ${y.partIaVetoes.vetoes.map((v) => `${v.row} (${v.section}, ${dollars(v.total)})`).join("; ")}. ${y.partIaVetoes.status} Each changed figure is derived, citing the act's line and its note on vetoes.`,
    );
  } else {
    if (!y.vetoMessage) throw new Error(`FY ${y.fy}: no veto record`);
    notes.push(partIbOnly(ctx, y));
  }
  // The source-of-funds table can carry a veto only where the vetoed line's fund is printed:
  // general funds. A veto printed in TOTAL FUNDS only (FY 2023) cannot be placed between federal
  // and other funds from the act, so that year's table by source is left out.
  const unplaced = cuts.some((c) => c.total !== c.general);
  const read = recapSnapshot(
    ctx,
    {
      doc: id.actPartIa,
      title: "Part IA, RECAPITULATION",
      recap,
      totalCol: 0,
      generalCol: 1,
      totalColumn: actColumn(y, "TOTAL FUNDS"),
      generalColumn: actColumn(y, "GENERAL FUNDS"),
    },
    cuts,
    {
      key: "sc-part-ia",
      all: ADOPTED_BASIS,
      general: ADOPTED_GF_BASIS,
      byFund: unplaced ? null : "yes",
    },
  );
  if (unplaced)
    notes.push(
      "The act's SOURCE OF FUNDS (general, federal and other funds) is not recorded this year: the vetoed lines are printed in TOTAL FUNDS only, and the act does not say whether they were federal or other funds.",
    );
  const statement = readActRevenue(pageText, y.actRecap[1]);
  const fyLine = `FISCAL YEAR ${fyLabel(y)}`;
  if (!collapse(pageText(y.actRecap[1])).includes(fyLine))
    throw new Error(
      `${id.actPartIa} p${y.actRecap[1]}: the statement of revenues is not for ${fyLine}`,
    );
  const rev = revenueTable(
    ctx,
    id.actPartIa,
    statement,
    0,
    actColumn(y, `Statement of Revenues: ${fyLine}`),
    `Statement of Revenues: Estimate of General, School, Transportation, Education Improvement Act and Education Lottery Revenues, Fiscal Year ${fyLabel(y)}`,
    "sc-gf-revenue-gross",
  );
  read.tables.push(rev);
  read.totals.push(
    totalOf(
      rev,
      REVENUE_BASIS(
        "as the act estimates it (the Board of Economic Advisors' forecast as the General Assembly adopted it, with the session's revenue changes)",
      ),
    ),
  );
  notes.push(
    `Revenue: the act's STATEMENT OF REVENUES, the General Fund rows to "Total General Fund Revenues"; the statement prints one column, for ${fyLine}. Its Net General Fund Revenues, after the transfer to the Tax Relief Trust Fund, is ${dollars(statement.net.figures.get(0) ?? 0)}.`,
  );
  return {
    id: `fy${y.fy}-adopted`,
    fiscalYear: y.fy,
    stage: "adopted",
    stageLabel: "General Appropriations Act as ratified, after line-item vetoes",
    role: "budget_year",
    columnLabel: actColumn(y, "TOTAL FUNDS"),
    totals: read.totals,
    tables: read.tables,
    notes,
  };
}

// ---------------------------------------------------------------------------------------------
// Events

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
const DATE =
  "((?:January|February|March|April|May|June|July|August|September|October|November|December) \\d{1,2}, \\d{4})";
function isoDate(text: string): string {
  const m = /^(\w+) (\d{1,2}), (\d{4})$/.exec(text);
  const month = m ? MONTHS.indexOf(m[1] ?? "") + 1 : 0;
  if (!m || month === 0) throw new Error(`not a date: ${text}`);
  return `${m[3]}-${String(month).padStart(2, "0")}-${String(m[2]).padStart(2, "0")}`;
}

function events(ctx: PlaceContext, y: YearSpec): BudgetEvent[] {
  const id = ids(y);
  const out: BudgetEvent[] = [
    quotedEvent(ctx, {
      kind: "proposed_released",
      date: y.book.date,
      label: `Governor McMaster submits his Executive Budget for Fiscal Year ${fyLabel(y)}`,
      status: "held",
      receipt: {
        doc: id.book,
        page: y.book.letterPage,
        pageLabel: `PDF page ${y.book.letterPage} (the Governor's letter)`,
        table: "The Governor's letter to the people of South Carolina and the General Assembly",
        row: null,
        column: null,
        quote: y.book.quote,
      },
    }),
  ];
  const page = ctx.htmlText(id.billPage);
  const steps: {
    kind: BudgetEvent["kind"];
    pattern: string;
    label: string;
    optional?: boolean;
  }[] = [
    {
      kind: "committee_report",
      pattern: `As Introduced by the House Ways and Means Committee on ${DATE}`,
      label: `The House Ways and Means Committee introduces the budget bill, H. ${y.bill}`,
    },
    {
      kind: "floor_vote",
      pattern: `As Passed by the House of Representatives on ${DATE}`,
      label: `The House passes H. ${y.bill}`,
    },
    {
      kind: "committee_report",
      pattern: `As Reported by the Senate Finance Committee on ${DATE}`,
      label: `The Senate Finance Committee reports H. ${y.bill}`,
    },
    {
      kind: "floor_vote",
      pattern: `As Passed by the Senate on ${DATE}`,
      label: `The Senate passes H. ${y.bill} with amendments`,
    },
    {
      kind: "floor_vote",
      pattern: `As Amended by the House of Representatives on ${DATE}`,
      label: `The House amends the Senate's version of H. ${y.bill}`,
    },
    {
      kind: "committee_report",
      pattern: `As Reported by the Conference Committee on ${DATE}`,
      label: `The conference committee reports H. ${y.bill}`,
      optional: true,
    },
    {
      kind: "floor_vote",
      pattern: `Adopted by the General Assembly on ${DATE}`,
      label: `The General Assembly adopts the conference report on H. ${y.bill}`,
      optional: true,
    },
    {
      kind: "adopted",
      pattern: `As Ratified by the General Assembly on ${DATE}`,
      label: `The General Assembly ratifies H. ${y.bill} (R. ${y.ratification}), the General Appropriations Act`,
    },
  ];
  for (const s of steps) {
    const found = [...page.matchAll(new RegExp(s.pattern, "g"))];
    if (found.length === 0 && s.optional) continue;
    const m = found[0];
    if (found.length !== 1 || !m?.[1])
      throw new Error(`${id.billPage}: ${found.length} matches for "${s.pattern}"`);
    out.push(
      quotedEvent(ctx, {
        kind: s.kind,
        date: isoDate(m[1]),
        label: s.label,
        status: "held",
        receipt: {
          doc: id.billPage,
          page: null,
          pageLabel: `The Legislature's budget page for H. ${y.bill}`,
          table: `H. ${y.bill}, General Appropriations Bill, Fiscal Year ${fyLong(y)}`,
          row: null,
          column: null,
          quote: m[0],
        },
      }),
    );
  }
  out.push(
    quotedEvent(ctx, {
      kind: "fiscal_year_start",
      date: `${sessionYear(y)}-07-01`,
      label: `Fiscal year ${fyLabel(y)} begins`,
      status: "held",
      receipt: {
        doc: id.actPartIa,
        page: 1,
        pageLabel: "printed page 1 (the act's title)",
        table: "Title of the act",
        row: null,
        column: null,
        quote: `FOR THE FISCAL YEAR BEGINNING JULY 1, ${sessionYear(y)}`,
      },
    }),
  );
  return out;
}

function vetoDateNote(ctx: PlaceContext, y: YearSpec): string {
  const page = ctx.htmlText(ids(y).billPage);
  const m = new RegExp(`Governor's Veto Message - ${DATE}`).exec(page);
  if (!m?.[1]) throw new Error(`${ids(y).billPage}: no veto message date`);
  return `The Governor's veto message on H. ${y.bill} is dated ${m[1]} (the Legislature's budget page). Vetoes are not a stage of the timeline; the adopted figures account for them (see the adopted snapshot's notes).`;
}

function cycle(ctx: PlaceContext, y: YearSpec): CycleDraft {
  return {
    cycle: `fy${y.fy}`,
    cycleLabel: `Fiscal year ${fyLabel(y)} (July 1, ${sessionYear(y)} to June 30, ${y.fy})`,
    cadence: "annual",
    events: events(ctx, y),
    snapshots: [proposedSnapshot(ctx, y), adoptedSnapshot(ctx, y)],
    notes: [
      "South Carolina budgets one fiscal year at a time. Proposed: the Governor's bill (Part IA) from his Executive Budget; adopted: the General Appropriations Act as ratified (Part IA), after the Governor's line-item vetoes that stood. Both are Part IA only: the one-time appropriations of Part IB Proviso 118 and the Capital Reserve Fund act are outside these figures.",
      "Authorized FTE positions are printed program by program and agency by agency in Part IA, with no statewide total, so positions are not recorded.",
      "Agency names are printed in full in the Governor's bill and abbreviated in the act's Recapitulation (\"DEPT OF HEALTH & HUMAN SERVICES\"), so some agencies carry different names at the two stages.",
      vetoDateNote(ctx, y),
    ],
  };
}

export const SOUTH_CAROLINA: PlaceBudgetSpec = {
  placeId: "45",
  placeName: "South Carolina",
  fiscalYearStartMonth: 7,
  documents: YEARS.flatMap(documentsOf),
  cycles: (ctx) => YEARS.map((y) => cycle(ctx, y)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "The figure is Part IA of the General Appropriations Act as ratified (no Part IA line item was vetoed that year): the one-time appropriations of Part IB Proviso 118 (nonrecurring revenue), the Capital Reserve Fund act and supplemental appropriations are not in it, and Census counts what was spent from them.",
          "Part IA counts appropriations, including transfers between the State's own funds and payments between agencies (such as the Capital Reserve Fund and employee benefit appropriations), which Census counts once.",
          "Federal and other funds in Part IA are spending authorizations, which agencies may not spend in full; Census counts actual spending.",
          "Capital spent from bonds or from appropriations of earlier years is in Census's spending and not in the year's Part IA.",
          "Census general expenditure leaves out utilities (Santee Cooper, the Public Service Authority, is not appropriated in Part IA either), liquor stores and insurance trusts (the retirement systems' benefits and unemployment compensation), some of which Part IA appropriates.",
          "Colleges and universities appropriate their tuition and other own revenue in Part IA as other funds; Census counts higher education's spending on its own basis.",
        ],
      },
    ],
    unavailable: null,
  },
};
