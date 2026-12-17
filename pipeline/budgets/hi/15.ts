// Hawaii (state government). Fiscal year July 1 to June 30, named for the year it ends. The budget
// is biennial: in December of an even-numbered year the Governor submits the Executive Biennium
// Budget for the two fiscal years that start the next July (the Department of Budget and Finance,
// B&F, publishes its Budget in Brief); the Legislature passes the General Appropriations Act (the
// House budget bill, after conference drafts) in the spring; the Governor signs it, and may reduce
// or strike items (line-item vetoes). In the even-year session a supplemental act amends the second
// year. Each fiscal year of a biennium is its own snapshot, from its own column; the two years are
// never added.
//
// Proposed: the Budget in Brief of each Executive Biennium Budget (budget.hawaii.gov), its statewide
// operating budget tables "Statewide Totals By Department - All Funds" and "- General Funds" (each
// department's permanent and temporary position ceilings are printed with its dollars), and the
// Council on Revenues' general fund tax revenue forecast by type of tax that the Executive Budget
// prints as the basis of its revenue estimates ("Tables Indicating the Basis for Revenue
// Estimates", table 5A), recorded as a budgeted revenue estimate. The Governor's columns are headed
// only "FY 2026", "FY 2027"; the book calls them the Executive Budget Request, which names the stage.
//
// Adopted: the General Appropriations Act as printed in the Session Laws of Hawaii
// (data.capitol.hawaii.gov/slh/), part II, section 3 (program appropriations): every program's
// operating appropriation by means of financing (MOF) and its position ceilings, for each fiscal
// year. The act prints no totals, so totals are the sum of the printed items (derived, citing each).
// Line-item vetoes: the Session Laws print the act as it became law, the passed amount struck
// through and the Governor's reduced amount beside or under it with note 1 ("Item vetoed, replaced,
// and initialed"). The reduced amounts are the figures read, so sustained vetoes are already left
// out and nothing is subtracted (the lead's veto clarification in docs/budgets-requests.md); each
// adopted snapshot lists the vetoes with both amounts. The reader counts the vetoes it applied
// against the number of note marks in section 3 (counted with pdfplumber when this file was written).
// For FB 2023-25 and FB 2025-27 the place file also requires the derived totals by MOF and the
// position ceiling totals to equal, to the dollar and the hundredth, B&F's own "Act 164/2023" and
// "Act 250/2025" columns in the next Supplemental Budget in Brief; that checks the reading of every
// item and of every veto. (For FB 2019-21 and 2021-23 B&F's column adds other acts of the session,
// "Act 5 + Other Acts/2019", so there is no like-for-like figure to compare.)
//
// Dates: the Budget in Brief's cover (the Executive Budget's date), the act's approval ("(Approved
// June 30, 2025.)") and the biennium's start (section 3).
//
// Not recorded, and why:
// - FB 2017-19: both the Budget in Brief and Act 49, SLH 2017 are scanned page images with a machine
//   text layer (the 2017 act reads "BED 105" for BED105 and totals a third of the real figures), and
//   this pipeline does not do OCR.
// - The legislative steps (committee reports, floor votes, conference drafts): www.capitol.hawaii.gov
//   answers HTTP 403 (a Cloudflare block page) to the workspace, so the bill status pages could not
//   be read. Conference drafts are the Legislature's versions, neither the proposal nor the act.
// - Supplemental budgets (the Governor's supplemental requests and the even-year acts, such as Act
//   230, SLH 2024) amend the adopted budget and are not recorded as adopted.
// - Capital: the act's "investment capital" lines (capital improvement appropriations, mostly bond
//   funds) and part IV grants-in-aid are left out; the operating budget is read, the basis of B&F's
//   operating tables.
// - Revenue adopted: the act prints no revenue.
// - The open data portal's 2020-vintage budget datasets: opendata.hawaii.gov's robots.txt disallows
//   /api/ for all agents, and the data are older than the books read here.
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { layoutTable, lineOf, quotedEvent, totalOf, type TableMeta } from "../lib/build.ts";
import { cellValue, parseLayoutTable } from "../lib/layout.ts";
import { tidyName } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { actFolio, readActSection3, vetoesOf, type ActItem, type VetoLayout } from "./act.ts";
import { bibValue, readBibBlocks, type BibBlock } from "./bib.ts";

const BF = "State of Hawaii, Department of Budget and Finance";
const SLH = "Hawaii State Legislature (Session Laws of Hawaii)";
const TERMS =
  "Public record of the State of Hawaii; no license stated, reused as a public record with attribution";
const BF_UP = "https://budget.hawaii.gov/wp-content/uploads";
const SLH_YEARS = "https://data.capitol.hawaii.gov/slh/Years";

const pdf = (
  id: string,
  title: string,
  publisher: string,
  url: string,
  coversYear: number,
): DocumentSpec => ({
  id,
  title,
  publisher,
  url,
  format: "pdf",
  file: `${id}.pdf`,
  coversYear,
  terms: TERMS,
});

const bib = (fb: string, date: string, path: string, y1: number) =>
  pdf(
    `hi-bib-fb${fb}`,
    `The FB ${fb} Executive Biennium Budget, Budget in Brief (${date}): the Governor's Executive Budget Request`,
    BF,
    `${BF_UP}/${path}`,
    y1,
  );

const revenue = (period: string, fb: string, path: string, y1: number) =>
  pdf(
    `hi-revenue-fb${fb}`,
    `The Multi-Year Program and Financial Plan and Executive Budget for the Period ${period} (Budget Period: ${fb.replace("-", "-20")}): Tables Indicating the Basis for Revenue Estimates and State Receipt and Revenue Plans (the Governor's Executive Budget Request)`,
    BF,
    `${BF_UP}/${path}`,
    y1,
  );

const act = (year: number, no: number, bill: string, y1: number) =>
  pdf(
    `hi-slh${year}-act${no}`,
    `Act ${no}, Session Laws of Hawaii ${year} (${bill}): the General Appropriations Act of ${year}, as enacted with the Governor's line-item vetoes`,
    SLH,
    `${SLH_YEARS}/SLH${year}/SLH${year}_Act${no}.pdf`,
    y1,
  );

const supp = (fy: number, date: string, path: string) =>
  pdf(
    `hi-bib-supp-fy${fy}`,
    `The FY ${fy} Executive Supplemental Budget, Budget in Brief (${date})`,
    BF,
    `${BF_UP}/${path}`,
    fy,
  );

// ---- documents ----

const BIB_2025 = bib("2025-27", "December 16, 2024", "2024/12/FB-25-27-BIB-12-13-24.7Lt.pdf", 2026);
const BIB_2023 = bib(
  "2023-25",
  "December 19, 2022",
  "2022/12/FB-23-25-BIB-12-16-22.Lk0_.pdf",
  2024,
);
const BIB_2021 = bib("2021-23", "December 21, 2020", "2020/12/FB-21-23-BIB-12-19-20.8ag.pdf", 2022);
const BIB_2019 = bib(
  "2019-21",
  "December 17, 2018",
  "2018/12/FB-19-21-BIB-FINAL-12.13.18.pdf",
  2020,
);
const REV_2025 = revenue(
  "2025-2031",
  "2025-27",
  "2024/12/05.-State-Receipt-and-Revenue-Plans-FB25-27-PFP7Lt.pdf",
  2026,
);
const REV_2023 = revenue(
  "2023-2029",
  "2023-25",
  "2021/03/05.-Tables-Indicating-Basis-of-Revenue-Estimates-and-State-Receipt-and-Revenue-Plans-FB23-25-PFP.Lk2_-1.pdf",
  2024,
);
const REV_2021 = revenue(
  "2021-2027",
  "2021-23",
  "2020/12/05.-Tables-Indicating-Basis-of-Revenue-Estimates-and-State-Receipt-and-Revenue-Plans.8ag.pdf",
  2022,
);
const REV_2019 = revenue(
  "2019-2025",
  "2019-21",
  "2018/12/05.-Tables-Indicating-Basis-for-Revenue-Estimates-and-State-Receipt-and-Revenue-Plans-FB-19-21-PFP.ef3_.pdf",
  2020,
);
const ACT_2025 = act(2025, 250, "H.B. No. 300", 2026);
const ACT_2023 = act(2023, 164, "H.B. No. 300", 2024);
const ACT_2021 = act(2021, 88, "H.B. No. 200", 2022);
const ACT_2019 = act(2019, 5, "H.B. No. 2", 2020);
const SUPP_2027 = supp(2027, "December 22, 2025", "2025/12/Budget-in-Brief-FY-27-BIB.xApH_.pdf");
const SUPP_2025 = supp(2025, "December 18, 2023", "2023/12/Budget-in-Brief-FY-25-BIB.7H0.pdf");

// ---- names ----

/** One department printed two ways, or abbreviated, in the Budget in Brief. */
const DEPARTMENT_ALIASES: Readonly<Record<string, string>> = {
  "Accounting and General Svcs": "Accounting and General Services",
  "Business, Econ. Dev. and Tourism": "Business, Economic Development and Tourism",
  "Corrections and Rehabilitation **": "Corrections and Rehabilitation",
  "Corrections and Rehabilitation**": "Corrections and Rehabilitation",
  HHSC: "Hawaii Health Systems Corporation",
};

const REVENUE_ALIASES: Readonly<Record<string, string>> = {
  "Miscellaneous Taxes*": "Miscellaneous Taxes",
};

/** The act prints program names in capitals; keep the program ID in capitals when title-casing. */
function programAliases(items: ActItem[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of items) {
    const rest = i.label.slice(i.program.length).replace(/^\s*-\s*/, "");
    out[tidyName(i.label)] = `${i.program} - ${tidyName(rest)}`;
  }
  return out;
}

/** The act's MOF letters (section 2), named as B&F's statewide tables name them. */
const MOF_NAMES: Record<string, string> = {
  A: "General Funds",
  B: "Special Funds",
  N: "Federal Funds",
  P: "Other Federal Funds",
  R: "Private Contributions",
  S: "County Funds",
  T: "Trust Funds",
  U: "Interdepartmental Transfers",
  V: "American Rescue Plan Funds",
  W: "Revolving Funds",
  X: "Other Funds",
};
/** The same funds as B&F's Supplemental Budget in Brief prints them. */
const SUPP_MOF_LABELS: Record<string, string> = {
  ...MOF_NAMES,
  V: "Am Rescue Plan Funds",
};

// ---- bienniums ----

interface Biennium {
  /** The cycle's first fiscal year (the year it ends). */
  y1: number;
  /** "2025-27" */
  fb: string;
  bib: DocumentSpec;
  /** PDF pages of "Statewide Totals By Department - All Funds" and "- General Funds". */
  allPages: [number, number];
  gfPages: [number, number];
  /** The cover's date, which the Executive Budget is dated. */
  released: { date: string; quote: string };
  revenue: DocumentSpec;
  revenuePage: number;
  act: DocumentSpec;
  actNo: number;
  /** PDF pages from "SECTION 3. APPROPRIATIONS" to the start of part III. */
  section3: [number, number];
  vetoLayout: VetoLayout;
  /** Note marks "1" in section 3, counted with pdfplumber (characters under 5.5 pt). */
  noteMarks: number;
  /** The act's last page: its approval. */
  approved: { page: number; date: string; quote: string };
  /** The page of section 3's opening, which states the biennium. */
  bienniumQuote: string;
  /** B&F's restatement of the act in the next Supplemental Budget in Brief, for the cross-check. */
  check?: { doc: DocumentSpec; page: number; column: string };
}

const BIENNIA: Biennium[] = [
  {
    y1: 2026,
    fb: "2025-27",
    bib: BIB_2025,
    allPages: [33, 34],
    gfPages: [37, 38],
    released: { date: "2024-12-16", quote: "December 16, 2024" },
    revenue: REV_2025,
    revenuePage: 2,
    act: ACT_2025,
    actNo: 250,
    section3: [2, 34],
    vetoLayout: "replacement-line",
    noteMarks: 12,
    approved: { page: 116, date: "2025-06-30", quote: "(Approved June 30, 2025.)" },
    bienniumQuote: "biennium beginning July 1, 2025, and ending June 30, 2027",
    check: { doc: SUPP_2027, page: 24, column: "Act 250/2025" },
  },
  {
    y1: 2024,
    fb: "2023-25",
    bib: BIB_2023,
    allPages: [30, 31],
    gfPages: [34, 35],
    released: { date: "2022-12-19", quote: "December 19, 2022" },
    revenue: REV_2023,
    revenuePage: 2,
    act: ACT_2023,
    actNo: 164,
    section3: [3, 33],
    vetoLayout: "replacement-line",
    noteMarks: 17,
    approved: { page: 136, date: "2023-06-30", quote: "(Approved June 30, 2023.)" },
    bienniumQuote: "biennium beginning July 1, 2023, and ending June 30, 2025",
    check: { doc: SUPP_2025, page: 31, column: "Act 164/2023" },
  },
  {
    y1: 2022,
    fb: "2021-23",
    bib: BIB_2021,
    allPages: [29, 30],
    gfPages: [33, 34],
    released: { date: "2020-12-21", quote: "December 21, 2020" },
    revenue: REV_2021,
    revenuePage: 2,
    act: ACT_2021,
    actNo: 88,
    section3: [3, 33],
    vetoLayout: "same-line",
    noteMarks: 6,
    approved: { page: 115, date: "2021-06-24", quote: "(Approved June 24, 2021.)" },
    bienniumQuote: "biennium beginning July 1, 2021, and ending June 30, 2023",
  },
  {
    y1: 2020,
    fb: "2019-21",
    bib: BIB_2019,
    allPages: [30, 31],
    gfPages: [34, 35],
    released: { date: "2018-12-17", quote: "December 17, 2018" },
    revenue: REV_2019,
    revenuePage: 2,
    act: ACT_2019,
    actNo: 5,
    section3: [2, 29],
    vetoLayout: "none",
    noteMarks: 0,
    approved: { page: 36, date: "2019-04-12", quote: "(Approved April 12, 2019.)" },
    bienniumQuote: "biennium beginning July 1, 2019, and ending June 30, 2021",
  },
];

// ---- helpers ----

const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const round2 = (n: number) => Math.round(n * 100) / 100;

/** "printed page 6", from a Budget in Brief or Executive Budget page's "- 6 -". */
function bfFolio(ctx: PlaceContext, doc: string, page: number): string {
  const folio = ctx
    .pageText(doc, page)
    .split("\n")
    .map((l) => /^-\s*(\d{1,3})\s*-$/.exec(l.trim())?.[1])
    .filter((x) => x !== undefined)
    .at(-1);
  return folio ? `printed page ${folio}` : `PDF page ${page}`;
}

/** The printed headers of the four year columns of a Budget in Brief statewide table. */
function bibYearHeaders(text: string): string[] {
  const line = text.split("\n").find((l) => BIB_START.test(l)) ?? "";
  const years = line.match(/FY ?20\d\d/g) ?? [];
  if (years.length !== 4) throw new Error(`expected four year headers, read "${line.trim()}"`);
  return years;
}

const BIB_START = /FY ?20\d\d\s+Total\s+FY ?20\d\d\s+Total/;

interface PlacedBlock extends BibBlock {
  page: number;
  pageLabel: string;
}

function bibBlocks(ctx: PlaceContext, doc: string, pages: [number, number]): PlacedBlock[] {
  return pages.flatMap((page, i) =>
    readBibBlocks(ctx.pageText(doc, page), { start: BIB_START, continues: i === 0 }).map((b) => ({
      ...b,
      page,
      pageLabel: bfFolio(ctx, doc, page),
    })),
  );
}

/** A table from Budget in Brief blocks: `pick` chooses the dollar or position figure. */
function bibTable(
  meta: Omit<TableMeta, "page" | "pageLabel"> & { column: string },
  blocks: PlacedBlock[],
  pick: (b: BibBlock) => string | undefined,
  rowOf: (label: string) => string,
): BudgetTable {
  const total = blocks.at(-1);
  if (!total || total.label !== "TOTAL REQUIREMENTS") throw new Error(`${meta.id}: no total row`);
  const at = (b: PlacedBlock) => ({ ...meta, page: b.page, pageLabel: b.pageLabel });
  const value = (b: PlacedBlock) => {
    const printed = pick(b);
    if (printed === undefined) throw new Error(`${meta.id}: "${b.label}" has no such column`);
    return bibValue(printed);
  };
  const lines: BudgetLine[] = [];
  for (const b of blocks.slice(0, -1)) {
    const v = value(b);
    if (v === null || v === 0) continue;
    const line = lineOf(at(b), b.label, v, meta.column);
    lines.push({ ...line, receipt: { ...line.receipt, row: rowOf(b.label) } });
  }
  const t = value(total);
  if (t === null) throw new Error(`${meta.id}: the total prints a dash`);
  const totalLine = lineOf(at(total), total.label, t, meta.column);
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: { amount: t, receipt: { ...totalLine.receipt, row: rowOf(total.label) } },
    lines,
  };
}

const BASIS = {
  proposedAll:
    "The Governor's operating budget request, all means of financing (general, special, federal, other federal, private, county, trust, interdepartmental transfer, revolving and other funds), executive branch departments; interdepartmental transfers and revolving funds count some dollars twice; capital improvements, the Judiciary, the Legislature and the Office of Hawaiian Affairs are outside it",
  proposedGeneral:
    "The Governor's operating budget request from general funds, executive branch departments",
  proposedPerm:
    "Position ceilings the Governor requests: permanent full-time equivalent positions, all means of financing (a legal maximum, not a count of filled positions)",
  proposedTemp:
    "Position ceilings the Governor requests: temporary full-time equivalent positions, all means of financing (a legal maximum, not a count of filled positions)",
  revenue:
    "Budgeted revenue estimate: general fund tax revenue by type of tax, the Council on Revenues' forecast that the Executive Budget uses as the basis of its revenue estimates; general fund non-tax revenue is not in this table. An estimate, not actual collections.",
  adoptedAll:
    "Operating appropriations of the General Appropriations Act, part II, section 3, all means of financing, executive branch programs, as enacted after the Governor's line-item vetoes; interdepartmental transfers and revolving funds count some dollars twice; investment capital (capital improvement) lines, part IV grants-in-aid, other acts of the session and later supplemental acts are outside it",
  adoptedGeneral:
    "General fund (MOF A) operating appropriations of the General Appropriations Act, part II, section 3, executive branch programs, as enacted after the Governor's line-item vetoes",
  adoptedPerm:
    "Position ceilings the act authorizes: permanent full-time equivalent positions of section 3's programs, all means of financing (a legal maximum, not a count of filled positions)",
  adoptedTemp:
    "Position ceilings the act authorizes: temporary full-time equivalent positions of section 3's programs, all means of financing (a legal maximum, not a count of filled positions)",
};

// ---- proposed ----

function proposedSnapshot(ctx: PlaceContext, b: Biennium, y: 0 | 1): BudgetSnapshot {
  const fy = b.y1 + y;
  const doc = b.bib.id;
  const all = bibBlocks(ctx, doc, b.allPages);
  const gf = bibBlocks(ctx, doc, b.gfPages);
  const allHeaders = bibYearHeaders(ctx.pageText(doc, b.allPages[0]));
  const gfHeaders = bibYearHeaders(ctx.pageText(doc, b.gfPages[0]));
  const column = allHeaders[2 + y] ?? "";
  if (column.replace(/\s/g, "") !== `FY${fy}` || gfHeaders[2 + y] !== column)
    throw new Error(`${doc}: the request column for FY ${fy} is headed "${column}"`);
  const fbShort = b.fb.replace(/^20/, "");
  const common = {
    doc,
    column,
    dimension: "department" as const,
    aliases: DEPARTMENT_ALIASES,
  };
  const allTitle = `FB ${fbShort} Operating Budget: Statewide Totals By Department - All Funds`;
  const allFunds = bibTable(
    {
      ...common,
      id: "all-funds-by-department",
      measure: "spending",
      scope: "all_funds",
      basisKey: "operating-all-mof",
      precision: 1,
      title: allTitle,
    },
    all,
    (blk) => blk.dollars[4 + 2 * y],
    (l) => l,
  );
  const general = bibTable(
    {
      ...common,
      id: "general-funds-by-department",
      measure: "spending",
      scope: "general_fund",
      basisKey: "operating-general-funds",
      precision: 1,
      title: `FB ${fbShort} Operating Budget: Statewide Totals By Department - General Funds`,
    },
    gf,
    (blk) => blk.dollars[4 + 2 * y],
    (l) => l,
  );
  const perm = bibTable(
    {
      ...common,
      id: "permanent-position-ceilings-by-department",
      measure: "authorized_positions",
      scope: "all_funds",
      basisKey: "permanent-positions",
      precision: 0.01,
      title: allTitle,
    },
    all,
    (blk) => blk.perm[2 + y],
    (l) => `${l}: perm`,
  );
  const temp = bibTable(
    {
      ...common,
      id: "temporary-position-ceilings-by-department",
      measure: "authorized_positions",
      scope: "all_funds",
      basisKey: "temporary-positions",
      precision: 0.01,
      title: allTitle,
    },
    all,
    (blk) => blk.temp[2 + y],
    (l) => `${l}: temp`,
  );

  // Table 5A: the Council on Revenues' forecast by type of tax, in thousands.
  const revText = ctx.pageText(b.revenue.id, b.revenuePage);
  const revHeader = revText.split("\n").find((l) => /^TYPE OF TAX\s+FY/.test(l)) ?? "";
  const revYears = revHeader.match(/FY ?20\d\d/g) ?? [];
  const revIndex = revYears.findIndex((h) => h.replace(/\s/g, "") === `FY${fy}`);
  if (revYears.length !== 9 || revIndex < 3)
    throw new Error(`${b.revenue.id}: FY ${fy} is not a forecast column of table 5A`);
  const revTitleLine =
    revText
      .split("\n")
      .map((l) => l.trim())
      .find((l) => l.startsWith("ESTIMATES OF GENERAL FUND TAX REVENUE")) ?? "";
  if (!revTitleLine) throw new Error(`${b.revenue.id}: table 5A's title not found`);
  const revenueTable = layoutTable(ctx, {
    id: "general-fund-tax-revenue-by-type",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: "general-fund-tax-revenue",
    precision: 1000,
    doc: b.revenue.id,
    page: b.revenuePage,
    pageLabel: bfFolio(ctx, b.revenue.id, b.revenuePage),
    title: `Budgeted revenue estimate (Table 5A, ${revTitleLine})`,
    aliases: REVENUE_ALIASES,
    layout: { start: /^TYPE OF TAX\s+FY/, end: /^GENERAL FUND TOTAL$/, columns: 9 },
    column: revIndex,
    columnLabel: revYears[revIndex] ?? "",
    scale: 1000,
  });

  return {
    id: `fy${fy}-proposed`,
    fiscalYear: fy,
    stage: "proposed",
    stageLabel: `Executive Budget Request, FB ${b.fb} Executive Biennium Budget (Governor's recommendation, ${b.released.quote})`,
    role: "biennium_year",
    columnLabel: `FB ${b.fb} Executive Budget Request: ${column}`,
    totals: [
      totalOf(allFunds, BASIS.proposedAll),
      totalOf(general, BASIS.proposedGeneral),
      totalOf(perm, BASIS.proposedPerm),
      totalOf(temp, BASIS.proposedTemp),
      totalOf(revenueTable, BASIS.revenue),
    ],
    tables: [allFunds, general, perm, temp, revenueTable],
    notes: [
      `The Governor's request columns of the Budget in Brief's statewide tables are headed only "${column}" (the two columns to their left are the "Budget Base"); the book calls the request the Executive Budget Request, which is the stage recorded here.`,
      "Position ceilings are recorded as authorized positions (a cap): the Budget in Brief prints each department's permanent and temporary position ceilings above its dollars.",
      `Revenue: table 5A of the Executive Budget's "Tables Indicating the Basis for Revenue Estimates", the Council on Revenues' general fund tax revenue forecast by type of tax (thousands of dollars), column ${revYears[revIndex]} under the printed heading "ESTIMATED". It is the budget's revenue basis, recorded as a budgeted revenue estimate (the lead's ruling); it covers general fund tax revenue only.`,
    ],
  };
}

// ---- adopted ----

interface ActReading {
  items: ActItem[];
  pageLabels: Map<number, string>;
}

function readAct(ctx: PlaceContext, b: Biennium): ActReading {
  const pages: { page: number; text: string }[] = [];
  const pageLabels = new Map<number, string>();
  let previous: number | null = null;
  for (let page = b.section3[0]; page <= b.section3[1]; page++) {
    const text = ctx.pageText(b.act.id, page);
    const folio = actFolio(text);
    if (folio === null) throw new Error(`${b.act.id} p${page}: no printed page number`);
    if (previous !== null && Number(folio) !== previous + 1)
      throw new Error(`${b.act.id} p${page}: printed page ${folio} does not follow ${previous}`);
    previous = Number(folio);
    pageLabels.set(page, `Session Laws page ${folio}`);
    pages.push({ page, text });
  }
  const items = readActSection3(pages, b.vetoLayout);
  const applied = vetoesOf(items).length;
  if (applied !== b.noteMarks)
    throw new Error(
      `${b.act.id}: ${applied} vetoes read, but section 3 prints ${b.noteMarks} veto note marks`,
    );
  const programs = items.map((i) => i.program);
  if (new Set(programs).size !== programs.length)
    throw new Error(`${b.act.id}: a program is listed twice in section 3`);
  return { items, pageLabels };
}

const SECTION3 = "Part II, Section 3. Program Appropriations";

function actColumn(b: Biennium, y: 0 | 1): string {
  const start = b.y1 - 1 + y;
  return `FISCAL YEAR ${start}-${start + 1}`;
}

function sumValue(
  b: Biennium,
  y: 0 | 1,
  title: string,
  method: string,
  inputs: BudgetCite[],
  amount: number,
): BudgetValue {
  const first = inputs[0];
  const last = inputs.at(-1);
  if (!first || !last) throw new Error(`${title}: nothing to add`);
  return {
    amount,
    receipt: {
      doc: b.act.id,
      page: first.page,
      pageLabel: `sum of figures printed from ${first.pageLabel} to ${last.pageLabel}`,
      table: title,
      row: null,
      column: actColumn(b, y),
      derived: { method, inputs },
    },
  };
}

function adoptedSnapshot(
  ctx: PlaceContext,
  b: Biennium,
  y: 0 | 1,
  reading: ActReading,
): BudgetSnapshot {
  const fy = b.y1 + y;
  const { items, pageLabels } = reading;
  const column = actColumn(b, y);
  const doc = b.act.id;
  const label = (page: number) => pageLabels.get(page) ?? `PDF page ${page}`;
  const aliases = programAliases(items);
  const actName = `the General Appropriations Act of ${b.y1 - 1} (Act ${b.actNo})`;

  // General funds by program: each program's printed MOF A operating amount.
  const gfTitle = `${SECTION3}: general fund (MOF A) operating appropriations by program`;
  const gfLines: BudgetLine[] = [];
  for (const item of items) {
    const a = item.amounts.filter((x) => x.kind === "OPERATING" && x.mof[y] === "A");
    if (a.length > 1) throw new Error(`${doc}: ${item.program} has two general fund lines`);
    const amount = a[0]?.amount[y] ?? null;
    if (!a[0] || amount === null || amount === 0) continue;
    gfLines.push(
      lineOf(
        {
          id: "general-funds-by-program",
          measure: "spending",
          scope: "general_fund",
          dimension: "department",
          basisKey: "operating-general-funds",
          precision: 1,
          doc,
          page: a[0].page,
          pageLabel: label(a[0].page),
          title: gfTitle,
          aliases,
        },
        item.label,
        amount,
        column,
      ),
    );
  }
  const gfTotal = sumValue(
    b,
    y,
    gfTitle,
    `adopted general fund operating appropriations for fiscal year ${fy} = the sum of the ${gfLines.length} programs' general fund (MOF A) operating amounts that section 3 of ${actName} prints for the year, as enacted after line-item vetoes; the act prints no total`,
    gfLines.map((l) => l.receipt),
    gfLines.reduce((s, l) => s + l.amount, 0),
  );
  const general: BudgetTable = {
    id: "general-funds-by-program",
    measure: "spending",
    scope: "general_fund",
    dimension: "department",
    basisKey: "operating-general-funds",
    precision: 1,
    title: gfTitle,
    total: gfTotal,
    lines: gfLines,
  };

  // All funds by program: each program's printed operating amounts for the year, all means of
  // financing (a single amount is printed as is; several are added, citing each).
  const allTitle = `${SECTION3}: operating appropriations by program, all means of financing`;
  const byFund = new Map<string, number>();
  const allLines: BudgetLine[] = [];
  for (const item of items) {
    const printed = item.amounts.filter(
      (a) => a.kind === "OPERATING" && a.amount[y] !== null && a.amount[y] !== 0,
    );
    for (const a of printed) {
      const mof = a.mof[y];
      if (!MOF_NAMES[mof]) throw new Error(`${doc}: unknown means of financing ${mof}`);
      byFund.set(mof, (byFund.get(mof) ?? 0) + (a.amount[y] ?? 0));
    }
    const first = printed[0];
    if (!first) continue;
    const amount = printed.reduce((sum, a) => sum + (a.amount[y] ?? 0), 0);
    const line = lineOf(
      {
        id: "all-funds-by-program",
        measure: "spending",
        scope: "all_funds",
        dimension: "department",
        basisKey: "operating-all-mof",
        precision: 1,
        doc,
        page: first.page,
        pageLabel: label(first.page),
        title: allTitle,
        aliases,
      },
      item.label,
      amount,
      column,
    );
    if (printed.length === 1) {
      allLines.push({
        ...line,
        receipt: {
          ...line.receipt,
          row: `${item.label}: OPERATING, ${first.agency}, ${first.mof[y]}`,
        },
      });
      continue;
    }
    allLines.push({
      ...line,
      receipt: {
        ...line.receipt,
        derived: {
          method: `adopted all-funds operating appropriation of ${item.program} for fiscal year ${fy} = the sum of the ${printed.length} operating amounts (one per means of financing) that section 3 of ${actName} prints for the program, as enacted after line-item vetoes`,
          inputs: printed.map((a) => ({
            doc,
            page: a.page,
            pageLabel: label(a.page),
            table: SECTION3,
            row: `${item.label}: OPERATING, ${a.agency}, ${a.mof[y]}`,
            column,
          })),
        },
      },
    });
  }
  const allFunds: BudgetTable = {
    id: "all-funds-by-program",
    measure: "spending",
    scope: "all_funds",
    dimension: "department",
    basisKey: "operating-all-mof",
    precision: 1,
    title: allTitle,
    total: sumValue(
      b,
      y,
      allTitle,
      `adopted operating appropriations, all means of financing, for fiscal year ${fy} = the sum of the ${allLines.length} programs' operating amounts that section 3 of ${actName} prints for the year (each program's amounts for every means of financing), as enacted after line-item vetoes; the act prints no total`,
      allLines.map(({ receipt: { derived: _d, ...at } }) => at),
      allLines.reduce((sum, l) => sum + l.amount, 0),
    ),
    lines: allLines,
  };

  // Position ceilings by program: the item's "*" (permanent) or "#" (temporary) figures for the year.
  const positionTable = (mark: "*" | "#"): BudgetTable => {
    const kind = mark === "*" ? "permanent" : "temporary";
    const id = `${kind}-position-ceilings-by-program`;
    const title = `${SECTION3}: ${kind} position ceilings ("${mark}") by program`;
    const lines: BudgetLine[] = [];
    for (const item of items) {
      const printed = item.positions.filter((p) => p.mark === mark && p.value[y] !== null);
      const amount = round2(printed.reduce((s, p) => s + (p.value[y] ?? 0), 0));
      const first = printed[0];
      if (!first || amount === 0) continue;
      const meta: TableMeta = {
        id,
        measure: "authorized_positions",
        scope: "all_funds",
        dimension: "department",
        basisKey: `${kind}-positions`,
        precision: 0.01,
        doc,
        page: first.page,
        pageLabel: label(first.page),
        title,
        aliases,
      };
      const line = lineOf(meta, item.label, amount, column);
      if (printed.length === 1) {
        lines.push({ ...line, receipt: { ...line.receipt, row: `${item.label}: ${mark}` } });
        continue;
      }
      lines.push({
        ...line,
        receipt: {
          ...line.receipt,
          row: `${item.label}: ${mark}`,
          derived: {
            method: `adopted ${kind} position ceiling of ${item.program} for fiscal year ${fy} = the sum of the ${printed.length} "${mark}" figures section 3 of ${actName} prints for the program (one per means of financing)`,
            inputs: printed.map((p) => ({
              doc,
              page: p.page,
              pageLabel: label(p.page),
              table: SECTION3,
              row: `${item.label}: ${mark}`,
              column,
            })),
          },
        },
      });
    }
    // Each program's line, where its figures are printed (a program's several figures are in its
    // line's own derived receipt).
    const inputs: BudgetCite[] = lines.map(({ receipt: { derived: _d, ...at } }) => at);
    return {
      id,
      measure: "authorized_positions",
      scope: "all_funds",
      dimension: "department",
      basisKey: `${kind}-positions`,
      precision: 0.01,
      title,
      total: sumValue(
        b,
        y,
        title,
        `adopted ${kind} position ceilings for fiscal year ${fy} = the sum of every "${mark}" figure section 3 of ${actName} prints for the year; the act prints no total`,
        inputs,
        round2(lines.reduce((s, l) => s + l.amount, 0)),
      ),
      lines,
    };
  };
  const perm = positionTable("*");
  const temp = positionTable("#");

  const notes: string[] = [];
  const vetoes = vetoesOf(items).filter((v) => v.veto.year === y);
  if (vetoes.length > 0) {
    const cut = vetoes.reduce((s, v) => s + v.veto.passed - v.veto.enacted, 0);
    notes.push(
      `Reflects ${vetoes.length} line-item veto${vetoes.length === 1 ? "" : "es"} in fiscal year ${fy} ($${fmt(cut)} in all). The Session Laws print each vetoed item's passed amount struck through and the amount the Governor initialed with note 1 ("Item vetoed, replaced, and initialed"); the figures here are the initialed amounts, so the vetoes are already left out and nothing is subtracted. No override is noted. ${vetoes
        .map(
          (v) =>
            `${v.item.label}, ${MOF_NAMES[v.amount.mof[y]]?.toLowerCase()} (${v.amount.mof[y]}): $${fmt(v.veto.passed)} passed, $${fmt(v.veto.enacted)} enacted (${label(v.amount.page)})`,
        )
        .join("; ")}.`,
    );
  } else
    notes.push(
      `No line-item vetoes in section 3 for fiscal year ${fy}: the Session Laws print no veto note there.`,
    );
  notes.push(
    "Totals are derived: the act prints every program's appropriation by means of financing and no totals, so each total is the sum of the printed amounts, citing each. Position ceilings are recorded as authorized positions (a cap) by program; a program's figure adds its lines for each means of financing.",
  );
  notes.push(
    "The lines are programs (the act's program IDs), not departments: the act appropriates by program and totals no department. A program's all-funds line adds its operating amounts for every means of financing.",
  );
  if (b.check) notes.push(crossCheck(ctx, b, y, byFund, perm, temp));
  else
    notes.push(
      `Not compared with B&F's restatement: the next Supplemental Budget in Brief's column for this act adds the session's other appropriation acts ("Act ${b.actNo} + Other Acts/${b.y1 - 1}"), so it is not the act alone.`,
    );

  return {
    id: `fy${fy}-adopted`,
    fiscalYear: fy,
    stage: "adopted",
    stageLabel: `General Appropriations Act of ${b.y1 - 1} (Act ${b.actNo}, SLH ${b.y1 - 1}), as enacted with line-item vetoes`,
    role: "biennium_year",
    columnLabel: `General Appropriations Act of ${b.y1 - 1} (Act ${b.actNo}): ${column}`,
    totals: [
      totalOf(allFunds, BASIS.adoptedAll),
      totalOf(general, BASIS.adoptedGeneral),
      totalOf(perm, BASIS.adoptedPerm),
      totalOf(temp, BASIS.adoptedTemp),
    ],
    tables: [general, allFunds, perm, temp],
    notes,
  };
}

/**
 * B&F's restatement of the act ("Act 250/2025 FY 2026") in the next Supplemental Budget in Brief,
 * by means of financing and with the position ceilings: every derived total must equal it.
 */
function crossCheck(
  ctx: PlaceContext,
  b: Biennium,
  y: 0 | 1,
  byFund: Map<string, number>,
  perm: BudgetTable,
  temp: BudgetTable,
): string {
  const check = b.check;
  if (!check) throw new Error("no cross-check");
  const text = ctx.pageText(check.doc.id, check.page);
  if (!text.includes(check.column))
    throw new Error(`${check.doc.id} p${check.page}: no "${check.column}" column`);
  const rows = parseLayoutTable(text, {
    start: /FY 20\d\d\s+Total\s+FY 20\d\d\s+Total\s+Adjustments?/,
    end: /^TOTAL REQUIREMENTS$/,
    columns: 10,
    skip: /^\s*(perm|temp)\b/,
  });
  const problems: string[] = [];
  const printed = new Map(rows.map((r) => [r.label, cellValue(r, 2 * y) ?? 0]));
  for (const [mof, name] of Object.entries(SUPP_MOF_LABELS)) {
    const mine = byFund.get(mof) ?? 0;
    const theirs = printed.get(name);
    if (theirs === undefined) {
      if (mine !== 0) problems.push(`${name} not printed`);
      continue;
    }
    if (theirs !== mine) problems.push(`${name}: act ${fmt(mine)}, B&F ${fmt(theirs)}`);
  }
  const all = [...byFund.values()].reduce((sum, v) => sum + v, 0);
  if (printed.get("TOTAL REQUIREMENTS") !== all)
    problems.push(`total: act ${fmt(all)}, B&F ${fmt(printed.get("TOTAL REQUIREMENTS") ?? 0)}`);
  // The position ceilings of the total row: the two lines just above "TOTAL REQUIREMENTS".
  const lines = text.split("\n");
  const at = lines.findIndex((l) => /^\s*TOTAL REQUIREMENTS\b/.test(l));
  const positions = (re: RegExp) => {
    const l =
      lines
        .slice(0, at)
        .reverse()
        .find((x) => re.test(x)) ?? "";
    return Number((l.trim().split(/\s+/)[1 + y] ?? "").replace(/,/g, ""));
  };
  const p = positions(/^\s*perm\s/);
  const t = positions(/^\s*temp\s/);
  if (round2(p) !== perm.total.amount)
    problems.push(`permanent positions: act ${perm.total.amount}, B&F ${p}`);
  if (round2(t) !== temp.total.amount)
    problems.push(`temporary positions: act ${temp.total.amount}, B&F ${t}`);
  if (problems.length > 0)
    throw new Error(
      `${b.act.id} FY ${b.y1 + y}: the derived totals differ from B&F's "${check.column}" column: ${problems.join("; ")}`,
    );
  return `Checked: every means of financing, the total ($${fmt(all)}) and the position ceilings (${fmt(perm.total.amount)} permanent, ${fmt(temp.total.amount)} temporary) equal B&F's own "${check.column}" column for FY ${b.y1 + y} in ${check.doc.title}, "Statewide Totals by Means of Financing" (PDF page ${check.page}), to the dollar and the hundredth; B&F's column is net of the same vetoes.`;
}

// ---- cycle ----

function events(ctx: PlaceContext, b: Biennium): BudgetEvent[] {
  return [
    quotedEvent(ctx, {
      kind: "proposed_released",
      date: b.released.date,
      label: `The Governor's Executive Biennium Budget for FB ${b.fb} (Budget in Brief dated ${b.released.quote})`,
      status: "held",
      receipt: {
        doc: b.bib.id,
        page: 1,
        pageLabel: "cover",
        table: "Cover",
        row: null,
        column: null,
        quote: b.released.quote,
      },
    }),
    quotedEvent(ctx, {
      kind: "adopted",
      date: b.approved.date,
      label: `The Governor approves the General Appropriations Act of ${b.y1 - 1} (Act ${b.actNo}), with any line-item vetoes`,
      status: "held",
      receipt: {
        doc: b.act.id,
        page: b.approved.page,
        pageLabel: `PDF page ${b.approved.page}`,
        table: "Effective date",
        row: null,
        column: null,
        quote: b.approved.quote,
      },
    }),
    quotedEvent(ctx, {
      kind: "fiscal_year_start",
      date: `${b.y1 - 1}-07-01`,
      label: `Fiscal biennium ${b.fb} begins (FY ${b.y1})`,
      status: "held",
      receipt: {
        doc: b.act.id,
        page: b.section3[0],
        pageLabel: `PDF page ${b.section3[0]}`,
        table: "Section 3. Appropriations",
        row: null,
        column: null,
        quote: b.bienniumQuote,
      },
    }),
  ];
}

function cycle(ctx: PlaceContext, b: Biennium): CycleDraft {
  const reading = readAct(ctx, b);
  const snapshots = [
    proposedSnapshot(ctx, b, 0),
    proposedSnapshot(ctx, b, 1),
    adoptedSnapshot(ctx, b, 0, reading),
    adoptedSnapshot(ctx, b, 1, reading),
  ];
  return {
    cycle: `fy${b.y1}-${b.y1 + 1}`,
    cycleLabel: `FB ${b.fb}: fiscal years ${b.y1} and ${b.y1 + 1} (July 1, ${b.y1 - 1} to June 30, ${b.y1 + 1})`,
    cadence: "biennial",
    events: events(ctx, b),
    snapshots,
    notes: [
      `Proposed: the Executive Biennium Budget for FB ${b.fb} (Budget in Brief, statewide operating budget tables by department; table 5A of the Executive Budget for revenue). Adopted: the General Appropriations Act of ${b.y1 - 1}, Act ${b.actNo}, Session Laws of Hawaii ${b.y1 - 1}, part II, section 3.`,
      "Proposed and adopted are on comparable bases (the executive branch's operating budget, all means of financing and general funds) but split differently: the Budget in Brief totals departments, the act lists programs and prints no totals.",
      "Not recorded: the legislative steps (www.capitol.hawaii.gov answered HTTP 403 to the workspace, so committee reports and floor votes could not be read); the conference drafts; the even-year supplemental budget, which amends the second year after adoption; capital improvement appropriations and grants-in-aid.",
    ],
  };
}

export const HAWAII: PlaceBudgetSpec = {
  placeId: "15",
  placeName: "Hawaii",
  fiscalYearStartMonth: 7,
  documents: [
    BIB_2025,
    REV_2025,
    ACT_2025,
    SUPP_2027,
    BIB_2023,
    REV_2023,
    ACT_2023,
    SUPP_2025,
    BIB_2021,
    REV_2021,
    ACT_2021,
    BIB_2019,
    REV_2019,
    ACT_2019,
  ],
  cycles: (ctx) => BIENNIA.map((b) => cycle(ctx, b)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024-2025",
        snapshot: "fy2024-adopted",
        differences: [
          "Plan versus spending: the appropriations were enacted in June 2023; Census counts what was spent in fiscal 2024 (July 2023 to June 2024).",
          "The act's operating appropriations cover the executive branch only; the Judiciary, the Legislature and the Office of Hawaiian Affairs are appropriated in their own acts and are in Census's figures.",
          "Capital: the act's investment capital (capital improvement) appropriations, mostly bond funds, are left out of this total; Census counts capital outlay as it is spent, including from appropriations of earlier years.",
          "Other appropriations: the session's other appropriation acts (collective bargaining, specific appropriations), the act's part IV grants-in-aid, the 2024 supplemental act and emergency spending (the August 2023 Maui wildfires) are outside section 3; Census counts the spending.",
          "Interdepartmental transfers and revolving funds are appropriated both where the money is paid and where it is spent; Census counts each dollar once.",
          "The State's employer contributions to the Employees' Retirement System and the Employer-Union Health Benefits Trust Fund are appropriated here; the retirement and unemployment insurance trust funds' own benefit payments are insurance trust spending, outside Census general expenditure.",
          "Appropriations are ceilings that are not all spent (lapses), and the Governor may restrict them.",
        ],
      },
    ],
    unavailable: null,
  },
};
