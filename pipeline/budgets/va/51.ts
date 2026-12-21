// Virginia (state government). Fiscal year July 1 to June 30, named for the year it ends. The budget
// is biennial: in December before an even-numbered year's session the Governor submits the budget
// bill (House Document No. 1, introduced as House Bill 30), and the General Assembly enacts the
// Appropriation Act for the two years that begin the following July 1. In the odd-numbered year it
// amends that act, and in the next even-numbered year a "caboose" bill amends the biennium's last
// year once more. Each fiscal year is its own snapshot.
//
// What is read, and from where:
// - Proposed: the Governor's budget bill as introduced, as the Legislative Information System (LIS,
//   budget.lis.virginia.gov) prints it: § 3 (the general fund resources and nongeneral fund
//   revenues the appropriations are based on) and the "TOTAL FOR ..." lines of Part 1 (Operating
//   Expenses) for each department and secretarial area and for Part 1 as a whole, each with its
//   positions and fund sources (./act.ts). Each agency (each "§ 1-<n>." section of Part 1) at its
//   "Total for ..." line, or its "Grand Total for ..." where it groups several units, with its
//   positions and fund sources; the agencies of each area add up to the area's total. The 2018 act
//   prints no total line for two agencies, which are the sum of their items' fund sources.
//   The books are large (about 600 pages each are cited), so the place keeps a fingerprint of the
//   second reading (secondReadingFingerprint, docs/budgets-method.md). The Department of Planning and Budget (DPB,
//   dpb.virginia.gov) gives the date the Governor presented it.
// - Adopted: the Appropriation Act as enacted (Acts of Assembly chapter), the same sections, from
//   LIS's copy of the chapter. Dates come from the act (its approval and § 6, the biennium's first
//   day) and from LIS's bill histories (legacylis.virginia.gov, final passage, through 2024).
//
// A snapshot's stage comes from the document's edition, read from its first page (editionStage in
// ./act.ts): the Governor's budget bill ("THE BUDGET BILL ... COMMUNICATION FROM THE GOVERNOR ...
// A tentative bill") is the proposal; the chapter ("CHAPTER <n> ... Approved <date> ... An Act for
// all appropriations") is adopted. Column headers are recorded with their edition ("House Bill 30
// as Introduced, 2026 Session: Appropriations($) First Year FY2027"); ./aliases.ts maps the one
// form the general stage words read as both stages.
//
// Cycles: 2018-20 (2018 Special Session I, Chapter 2), 2020-22 (2020 Session, Chapter 1289),
// 2022-24 (2022 Special Session I, Chapter 2), 2024-26 (2024 Special Session I, Chapter 2) and
// 2026-28 (2026 Special Session I, Chapter 1).
//
// Not recorded, and why:
// - The later acts that amend a biennium (the odd-year amendments and the caboose bills): they are
//   later appropriations, named in each cycle's notes, and the adopted snapshots are the act as
//   first enacted (the lead's rulings on later appropriations, docs/budgets-requests.md).
// - Part 2 (Capital Project Expenses): capital is appropriated by project, partly from bonds, and
//   the method keeps it out of the operating all-funds total; it is named in the notes.
// - LIS's budget web service (BudgetPortalWebService): it answers in XML only, which is not a
//   document format the schema takes, its item listings carry no fund sources or positions, and it
//   has no data for the 2018 and 2024 special-session chapters. The PDFs it serves through the
//   budget site ("Full PDF") are the documents read here.
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetReceipt,
  BudgetSnapshot,
  BudgetStage,
  BudgetTable,
  BudgetTotal,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { quotedEvent } from "../lib/build.ts";
import { nameKey, tidyName } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  editionStage,
  partOneAgencies,
  partOneAreas,
  resources,
  totalBlocks,
  wholeDocumentPages,
  type Pair,
  type AgencyBlock,
  type Resources,
  type TotalBlock,
} from "./act.ts";
import { itemAt } from "../../../shared/must.ts";

const LIS =
  "Virginia General Assembly, Legislative Information System (Division of Legislative Automated Systems)";
const DPB = "Virginia Department of Planning and Budget";
const TERMS =
  "Public record of the Commonwealth of Virginia (Virginia Freedom of Information Act); no license stated, reused as a public record with attribution";

// ---- names ----

/**
 * The secretarial areas are printed "TOTAL FOR OFFICE OF EDUCATION"; the name drops "Total for".
 * The introduced bills of 2022 to 2026 print one area without "Office of".
 */
export const NAME_ALIASES: Readonly<Record<string, string>> = {
  "Natural and Historic Resources": "Office of Natural and Historic Resources",
};

/** The display name and key of a printed "TOTAL FOR ..." label or fund-source label. */
export function areaName(original: string): { name: string; key: string } {
  const tidy = tidyName(original)
    .replace(/^(Grand )?Total for /i, "")
    .replace(/^Fund Sources: /, "");
  const name = NAME_ALIASES[tidy] ?? tidy;
  return { name, key: nameKey(name) };
}

// ---- documents ----

interface BillSpec {
  id: string;
  url: string;
  /** "House Bill 30", as the bill is numbered. */
  bill: string;
  /** The regular session it was introduced in. */
  session: number;
  /** The PDF page with "TOTAL FOR PART 1: OPERATING EXPENSES" (checked when read). */
  part1Page: number;
}

interface ActSpec {
  id: string;
  url: string;
  bill: string;
  /** "2026 Special Session I" or "2020 Session". */
  session: string;
  chapter: number;
  /** The year in the act's short title, "2026 Appropriation Act". */
  year: number;
  part1Page: number;
}

interface HistorySpec {
  id: string;
  url: string;
  title: string;
  /** Final passage by the General Assembly, as LIS's history prints it. */
  passage: { date: string; quote: string; label: string };
}

interface Biennium {
  /** The two fiscal years, by the year each ends. */
  years: [number, number];
  bill: BillSpec;
  act: ActSpec;
  dpb: { id: string; url: string; date: string; quote: string; governor: string };
  history: HistorySpec | null;
  /** The act's approval, as printed on its first page. */
  approved: { date: string; quote: string };
  notes: string[];
}

const UA_FILE = (id: string, ext: string) => `${id}.${ext}`;

const BIENNIA: Biennium[] = [
  {
    years: [2027, 2028],
    bill: {
      id: "bill-2026",
      url: "https://budget.lis.virginia.gov/get/budget/5163/HB30/",
      bill: "House Bill 30",
      session: 2026,
      part1Page: 562,
    },
    act: {
      id: "act-2026",
      url: "https://budget.lis.virginia.gov/get/budget/5311/HB30/",
      bill: "House Bill 30",
      session: "2026 Special Session I",
      chapter: 1,
      year: 2026,
      part1Page: 615,
    },
    dpb: {
      id: "dpb-2026-2028",
      url: "https://dpb.virginia.gov/budget/budget.cfm?biennium=2026-2028",
      date: "2025-12-17",
      quote: "Governor Glenn Youngkin presented his proposed budget on December 17, 2025",
      governor: "Governor Glenn Youngkin",
    },
    history: null,
    approved: { date: "2026-06-29", quote: "Approved June 29, 2026" },
    notes: [
      "The proposal is the budget bill Governor Youngkin submitted on December 17, 2025. The act is House Bill 30 of 2026 Special Session I (Chapter 1), approved June 29, 2026; LIS lists the 2026 Session's House Bill 30 only as introduced.",
      "No later act amends this biennium yet. Amendments are expected from December 2026 for the 2027 Session; they and any act that follows are later appropriations and will not change these adopted snapshots.",
      "The final passage of the act by the General Assembly is not recorded: LIS's bill history for 2026 is a JavaScript application, and its legacy pages, used for earlier years, stop at 2024.",
    ],
  },
  {
    years: [2025, 2026],
    bill: {
      id: "bill-2024",
      url: "https://budget.lis.virginia.gov/get/budget/4851/HB30/",
      bill: "House Bill 30",
      session: 2024,
      part1Page: 536,
    },
    act: {
      id: "act-2024",
      url: "https://budget.lis.virginia.gov/get/budget/5012/HB6001/",
      bill: "House Bill 6001",
      session: "2024 Special Session I",
      chapter: 2,
      year: 2024,
      part1Page: 567,
    },
    dpb: {
      id: "dpb-2024-2026",
      url: "https://dpb.virginia.gov/budget/budget.cfm?biennium=2024-2026",
      date: "2023-12-20",
      quote: "Governor Glenn Youngkin presented his proposed budget on December 20, 2023",
      governor: "Governor Glenn Youngkin",
    },
    history: {
      id: "history-2024-hb6001",
      url: "https://legacylis.virginia.gov/cgi-bin/legp604.exe?242+sum+HB6001",
      title: "HB 6001, 2024 Special Session I: bill summary and history (LIS)",
      passage: {
        date: "2024-05-13",
        quote: "05/13/24 Senate: Passed Senate (39-Y 1-N)",
        label:
          "The General Assembly passes House Bill 6001 (Senate 39 to 1, after the House 94 to 6)",
      },
    },
    approved: { date: "2024-05-13", quote: "Approved May 13, 2024" },
    notes: [
      "The 2024 Session's House Bill 30 was enrolled but did not become a chapter of the Acts of Assembly (LIS); the act is House Bill 6001 of 2024 Special Session I (Chapter 2), passed and approved on May 13, 2024.",
      "Later appropriations, not recorded as adopted: the 2025 Session's amendments (House Bill 1600, Chapter 725), which DPB calls the Amended Budget, and the 2026 Session's caboose bill (House Bill 29, Chapter 7), which amends fiscal year 2026. The adopted snapshots are the act as first enacted.",
    ],
  },
  {
    years: [2023, 2024],
    bill: {
      id: "bill-2022",
      url: "https://budget.lis.virginia.gov/get/budget/4475/HB30/",
      bill: "House Bill 30",
      session: 2022,
      part1Page: 524,
    },
    act: {
      id: "act-2022",
      url: "https://budget.lis.virginia.gov/get/budget/4623/HB30/",
      bill: "House Bill 30",
      session: "2022 Special Session I",
      chapter: 2,
      year: 2022,
      part1Page: 560,
    },
    dpb: {
      id: "dpb-2022-2024",
      url: "https://dpb.virginia.gov/budget/budget.cfm?biennium=2022-2024",
      date: "2021-12-16",
      quote: "Governor Ralph Northam presented his proposed budget on December 16, 2021",
      governor: "Governor Ralph Northam",
    },
    history: {
      id: "history-2022-hb30",
      url: "https://legacylis.virginia.gov/cgi-bin/legp604.exe?222+sum+HB30",
      title: "HB 30, 2022 Special Session I: bill summary and history (LIS)",
      passage: {
        date: "2022-06-01",
        quote: "06/01/22 Senate: Conference report agreed to by Senate (32-Y 4-N)",
        label:
          "The General Assembly agrees to the conference report on House Bill 30 (Senate 32 to 4, after the House 88 to 7)",
      },
    },
    approved: { date: "2022-06-22", quote: "Approved June 22, 2022" },
    notes: [
      "The proposal is the budget bill Governor Northam submitted on December 16, 2021; the act is House Bill 30 as carried into 2022 Special Session I (Chapter 2), approved June 22, 2022.",
      "Later appropriations, not recorded as adopted: the 2023 amendments (House Bill 1400 of the 2023 Session, Chapter 769, and House Bill 6001 of 2023 Special Session I, Chapter 1), and the caboose bill of 2024 Special Session I (House Bill 6002, Chapter 1), which amends fiscal year 2024. The adopted snapshots are the act as first enacted.",
    ],
  },
  {
    years: [2021, 2022],
    bill: {
      id: "bill-2020",
      url: "https://budget.lis.virginia.gov/get/budget/3997/HB30/",
      bill: "House Bill 30",
      session: 2020,
      part1Page: 480,
    },
    act: {
      id: "act-2020",
      url: "https://budget.lis.virginia.gov/get/budget/4186/HB30/",
      bill: "House Bill 30",
      session: "2020 Session",
      chapter: 1289,
      year: 2020,
      part1Page: 566,
    },
    dpb: {
      id: "dpb-2020-2022",
      url: "https://dpb.virginia.gov/budget/budget.cfm?biennium=2020-2022",
      date: "2019-12-17",
      quote: "Governor Ralph Northam presented his proposed budget on December 17, 2019",
      governor: "Governor Ralph Northam",
    },
    history: {
      id: "history-2020-hb30",
      url: "https://legacylis.virginia.gov/cgi-bin/legp604.exe?201+sum+HB30",
      title: "HB 30, 2020 Session: bill summary and history (LIS)",
      passage: {
        date: "2020-03-12",
        quote: "03/12/20 Senate: Conference report agreed to by Senate (27-Y 11-N)",
        label:
          "The General Assembly agrees to the conference report on House Bill 30 (Senate 27 to 11, after the House 66 to 24)",
      },
    },
    approved: { date: "2020-05-21", quote: "Approved May 21, 2020" },
    notes: [
      "Chapter 1289 directs that the new general fund spending it lists in each agency's unallotment item be unallotted on enactment, and not spent until the General Assembly re-enacts it after a revenue forecast confirms the act's revenue estimates. The appropriations recorded are as the act prints them, the unallotted amounts included.",
      "Later appropriations, not recorded as adopted: the budget bill of 2020 Special Session I (House Bill 5005, Chapter 56), the 2021 amendments (House Bill 1800 of 2021 Special Session I, Chapter 552, and House Bill 7001 of 2021 Special Session II), and the caboose bill of 2022 Special Session I (House Bill 29, Chapter 1), which amends fiscal year 2022. The adopted snapshots are the act as first enacted.",
    ],
  },
  {
    years: [2019, 2020],
    bill: {
      id: "bill-2018",
      url: "https://budget.lis.virginia.gov/get/budget/3393/HB30/",
      bill: "House Bill 30",
      session: 2018,
      part1Page: 434,
    },
    act: {
      id: "act-2018",
      url: "https://budget.lis.virginia.gov/get/budget/3619/HB5002/",
      bill: "House Bill 5002",
      session: "2018 Special Session I",
      chapter: 2,
      year: 2018,
      part1Page: 475,
    },
    dpb: {
      id: "dpb-2018-2020",
      url: "https://dpb.virginia.gov/budget/budget.cfm?biennium=2018-2020",
      date: "2017-12-18",
      quote: "Governor Terry McAuliffe presented his proposed budget on December 18, 2017",
      governor: "Governor Terry McAuliffe",
    },
    history: {
      id: "history-2018-hb5002",
      url: "https://legacylis.virginia.gov/cgi-bin/legp604.exe?182+sum+HB5002",
      title: "HB 5002, 2018 Special Session I: bill summary and history (LIS)",
      passage: {
        date: "2018-05-30",
        quote: "05/30/18 House: Senate substitute agreed to by House (67-Y 31-N)",
        label:
          "The General Assembly passes House Bill 5002 (the House agrees to the Senate substitute, 67 to 31)",
      },
    },
    approved: { date: "2018-06-07", quote: "Approved June 7, 2018" },
    notes: [
      "The proposal is the budget bill Governor McAuliffe submitted on December 18, 2017; DPB notes that Governor Northam re-introduced it for the 2018 Special Session. The act is House Bill 5002 of 2018 Special Session I (Chapter 2), approved June 7, 2018.",
      "Later appropriations, not recorded as adopted: the 2019 Session's amendments (House Bill 1700, Chapter 854) and the 2020 Session's caboose bill (House Bill 29, Chapter 1283), which amends fiscal year 2020. The adopted snapshots are the act as first enacted.",
    ],
  },
];

function billTitle(b: BillSpec): string {
  return `The Budget Bill (House Document No. 1): a tentative bill submitted by the Governor, ${b.bill} as introduced, ${b.session} Session`;
}

function actTitle(a: ActSpec): string {
  return `${a.year} Appropriation Act (Acts of Assembly, ${a.session}, Chapter ${a.chapter}; ${a.bill})`;
}

/** The edition named in each column header. */
function billEdition(b: BillSpec): string {
  return `${b.bill} as Introduced, ${b.session} Session`;
}

function actEdition(a: ActSpec): string {
  return `${a.session}, Chapter ${a.chapter}`;
}

function documents(): DocumentSpec[] {
  return BIENNIA.flatMap((b) => {
    const docs: DocumentSpec[] = [
      {
        id: b.bill.id,
        title: billTitle(b.bill),
        publisher: LIS,
        url: b.bill.url,
        format: "pdf",
        file: UA_FILE(b.bill.id, "pdf"),
        coversYear: b.years[0],
        terms: TERMS,
      },
      {
        id: b.act.id,
        title: actTitle(b.act),
        publisher: LIS,
        url: b.act.url,
        format: "pdf",
        file: UA_FILE(b.act.id, "pdf"),
        coversYear: b.years[0],
        terms: TERMS,
      },
      {
        id: b.dpb.id,
        title: `Virginia's Budget, ${b.years[0] - 1}-${b.years[1]} Biennium`,
        publisher: DPB,
        url: b.dpb.url,
        format: "html",
        file: UA_FILE(b.dpb.id, "html"),
        coversYear: b.years[0],
        terms: TERMS,
      },
    ];
    if (b.history)
      docs.push({
        id: b.history.id,
        title: b.history.title,
        publisher: LIS,
        url: b.history.url,
        format: "html",
        file: UA_FILE(b.history.id, "html"),
        coversYear: b.years[0],
        terms: TERMS,
      });
    return docs;
  });
}

// ---- reading ----

interface Reading {
  stage: BudgetStage;
  edition: string;
  areas: TotalBlock[];
  /** Each agency of Part 1 (each § 1-<n> section), as its total line prints it. */
  agencies: AgencyBlock[];
  part: TotalBlock;
  resources: Resources;
  /** Printed page numbers by PDF page index. */
  folio: (page: number) => string;
}

const TOTAL_LINE = /^\s*(\d{1,2}\s+)?TOTAL FOR /m;

/** How a reader finds a page: the page number printed at its top, or the PDF page index. */
function folioOf(ctx: PlaceContext, doc: string, page: number): string {
  const first = ctx
    .pageText(doc, page)
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l !== "");
  return first && /^\d+$/.test(first) ? `printed page ${first}` : `PDF page ${page}`;
}

/**
 * Read one budget bill or act: its edition (first page), § 3 (first three pages) and the "TOTAL
 * FOR" blocks of Part 1 (every page up to the Part 1 total that prints such a line, and the page
 * after each). The pages are found in one pdftotext run of the whole book; the figures are read
 * from the shared page text.
 */
function read(ctx: PlaceContext, id: string, part1Page: number, edition: string): Reading {
  const lineNumbers = id.startsWith("bill-");
  const all = wholeDocumentPages(ctx.doc(id).absPath);
  const part1 = all.findIndex((p) => p.includes("TOTAL FOR PART 1: OPERATING EXPENSES")) + 1;
  if (part1 !== part1Page)
    throw new Error(`${id}: TOTAL FOR PART 1 is on page ${part1}, expected ${part1Page}`);
  const wanted = new Set<number>();
  all.forEach((text, k) => {
    if (k + 1 <= part1Page && TOTAL_LINE.test(text)) {
      wanted.add(k + 1);
      if (k + 2 <= all.length) wanted.add(k + 2);
    }
  });
  const pages = [...wanted]
    .sort((a, b) => a - b)
    .map((page) => ({ page, text: ctx.pageText(id, page) }));
  const { areas, part } = partOneAreas(totalBlocks(pages, lineNumbers));
  if (part.page !== part1Page) throw new Error(`${id}: the Part 1 total read on page ${part.page}`);
  // Every page of Part 1, from the same pdftotext run: a section the act closes with no total line
  // is read from all its pages.
  const agencies = partOneAgencies(
    all.slice(0, part1Page + 1).map((text, k) => ({ page: k + 1, text })),
    lineNumbers,
    areas,
  );
  const front = [1, 2, 3].map((page) => ({ page, text: ctx.pageText(id, page) }));
  const folio = (page: number) => folioOf(ctx, id, page);
  return {
    stage: editionStage(ctx.pageText(id, 1)),
    edition,
    areas,
    agencies,
    part,
    resources: resources(front, lineNumbers),
    folio,
  };
}

// ---- snapshots ----

const SPENDING_BASIS_KEY = "va-part1-operating";
const SPENDING_BASIS =
  "Part 1 (Operating Expenses) of the act: operating appropriations from every fund, general and nongeneral, as the act's TOTAL FOR PART 1 prints them; capital projects (Part 2) are not included";
const GENERAL_SPENDING_BASIS =
  "Part 1 (Operating Expenses) of the act: operating appropriations from the general fund (the act's Fund Sources: General line); capital projects (Part 2) are not included";
const POSITIONS_BASIS =
  "Position level (full-time equivalent positions) the act authorizes in Part 1 (Operating Expenses)";
const REVENUE_BASIS_KEY = "va-s3-resources";
const GENERAL_REVENUE_BASIS =
  "Budgeted revenue estimate (§ 3 of the act, general fund): the general fund resources the appropriations are based on: the official revenue estimates, transfers, additions to the balance and, in the first year, the unreserved beginning balance";
const NONGENERAL_REVENUE_BASIS =
  "Budgeted revenue estimate (§ 3 of the act, nongeneral funds): the nongeneral fund revenues the appropriations are based on: the official revenue estimates, Lottery Proceeds Fund, Internal Service Fund and bond proceeds and, in the first year, the balance carried in";
const ALL_REVENUE_BASIS =
  "Budgeted revenue estimate (§ 3 of the act, TOTAL PROJECTED REVENUES): the general fund resources and the nongeneral fund revenues the appropriations are based on, balances and bond proceeds included";

const AREAS_TABLE = "Part 1: Operating Expenses, TOTAL FOR each department and secretarial area";
const AREAS_GENERAL_TABLE =
  "Part 1: Operating Expenses, Fund Sources: General of each department and secretarial area";
const AREAS_POSITIONS_TABLE =
  "Part 1: Operating Expenses, Position Level of each department and secretarial area";
const FUNDS_TABLE = "Part 1: Operating Expenses, TOTAL FOR PART 1: Fund Sources";
const AGENCIES_TABLE = "Part 1: Operating Expenses, Total for each agency";
const AGENCIES_GENERAL_TABLE = "Part 1: Operating Expenses, Fund Sources: General of each agency";
const AGENCIES_POSITIONS_TABLE = "Part 1: Operating Expenses, Position Level of each agency";
const GENERAL_RESOURCES_TABLE = "§ 3: the general fund resources the appropriations are based on";
const NONGENERAL_RESOURCES_TABLE =
  "§ 3: the nongeneral fund revenues the appropriations are based on";

const YEAR_WORD = ["First Year", "Second Year"] as const;

interface Columns {
  /** The appropriations column: "<edition>: Appropriations($) First Year FY2027". */
  appropriations: string;
  /** The item-details column, where positions and fund sources are printed. */
  details: string;
  /** § 3's column: "<edition>: § 3, First Year". */
  resources: string;
}

function columns(edition: string, k: 0 | 1, fiscalYear: number): Columns {
  return {
    appropriations: `${edition}: Appropriations($) ${YEAR_WORD[k]} FY${fiscalYear}`,
    details: `${edition}: Item Details($) ${YEAR_WORD[k]} FY${fiscalYear}`,
    resources: `${edition}: § 3, ${YEAR_WORD[k]}`,
  };
}

function cite(
  r: Reading,
  doc: string,
  page: number,
  table: string,
  row: string,
  column: string,
): BudgetCite {
  return { doc, page, pageLabel: r.folio(page), table, row, column };
}

function value(amount: number, receipt: BudgetCite): BudgetValue {
  return { amount, receipt };
}

function line(original: string, amount: number, receipt: BudgetReceipt): BudgetLine {
  const { name, key } = areaName(original);
  return { key, name, original, amount, receipt };
}

function table(
  meta: Omit<BudgetTable, "lines" | "total">,
  total: BudgetValue,
  lines: BudgetLine[],
): BudgetTable {
  return { ...meta, total, lines };
}

function fundPair(b: TotalBlock, fund: string): Pair | undefined {
  return b.funds.find((f) => f.label.replace(/^Fund Sources: /, "") === fund);
}

function positionPair(b: TotalBlock, label: string): Pair | undefined {
  return b.positions.find((p) => p.label === label);
}

/**
 * The Part 1 total for one year. Where the act wraps the figure's last digit onto the next line
 * ("$102,511,360,89" over "5"), the second reading cannot confirm it on the page, so the figure is
 * recorded as the sum of the fund sources the act prints for Part 1, which the reader has checked
 * equals the wrapped figure, and the method says so.
 */
function partTotal(r: Reading, doc: string, k: 0 | 1, col: Columns, title: string): BudgetValue {
  const p = r.part;
  const receipt = cite(r, doc, p.page, title, p.label, col.appropriations);
  if (!p.wrapped) return value(p.values[k], receipt);
  const inputs = p.funds.map((f) => cite(r, doc, f.page, FUNDS_TABLE, f.label, col.details));
  return {
    amount: p.values[k],
    receipt: {
      ...receipt,
      derived: {
        method: `${r.stage} all funds = the sum of the ${p.funds.length} fund sources the act prints for Part 1; the act prints this total as "${p.wrapped[k]}" with its last digit wrapped to the next line, and the fund sources add up to the figure with that digit`,
        inputs,
      },
    },
  };
}

/** Part 1's general fund for one year (its Fund Sources: General line), cited in `table`. */
function generalTotalOf(
  r: Reading,
  doc: string,
  k: 0 | 1,
  col: Columns,
  table = AREAS_GENERAL_TABLE,
): BudgetValue {
  const general = fundPair(r.part, "General");
  if (!general) throw new Error(`${doc}: Part 1 prints no general fund`);
  return value(
    general.values[k],
    cite(r, doc, general.page, table, `${r.part.label}, ${general.label}`, col.details),
  );
}

/** "Fund Sources: General" -> "General". */
const fundName = (label: string) => label.replace(/^Fund Sources: /, "");

/**
 * The tables by agency: each § 1 section of Part 1, at its "Total for ..." line (or its "Grand
 * Total for ..." over several units), all funds; its "Fund Sources: General" line; and its
 * "Position Level". A section the act closes with no total line counts its items' fund-source lines
 * (derived). Positions by agency are left out, with a note, where the agencies' position levels do
 * not add up to Part 1's (an agency with no total line prints no positions).
 */
function agencyTables(
  r: Reading,
  doc: string,
  k: 0 | 1,
  col: Columns,
  allTotal: BudgetValue,
  generalTotal: BudgetValue,
  notes: string[],
): BudgetTable[] {
  // Names must be unique within a table: a name printed twice keeps its section number.
  const keys = new Map<string, number>();
  for (const a of r.agencies) {
    const key = areaName(a.label).key;
    keys.set(key, (keys.get(key) ?? 0) + 1);
  }
  const agencyLine = (a: AgencyBlock, amount: number, receipt: BudgetReceipt): BudgetLine => {
    const made = line(a.label, amount, receipt);
    if ((keys.get(made.key) ?? 0) < 2) return made;
    const name = `${made.name} (${/^§ 1-\d+/.exec(a.section)?.[0]})`;
    return { ...made, name, key: nameKey(name) };
  };
  const derivedFrom = (
    a: AgencyBlock,
    rows: Pair[],
    table: string,
    what: string,
  ): BudgetReceipt => {
    const inputs = rows.map((f) =>
      cite(r, doc, f.page, table, `${a.section}, ${f.label}`, col.details),
    );
    if (inputs.length === 1) return itemAt(inputs, 0);
    return {
      ...itemAt(inputs, 0),
      row: a.section,
      derived: {
        method: `${r.stage} ${what} of ${areaName(a.label).name} = the sum of the ${rows.length} fund-source lines its items print; the ${r.stage === "proposed" ? "bill" : "act"} prints no "Total for" line for this agency`,
        inputs,
      },
    };
  };
  const out: BudgetTable[] = [];

  const allLines = r.agencies
    .filter((a) => a.values[k] !== 0)
    .map((a) => {
      if (a.itemFunds)
        return agencyLine(a, a.values[k], derivedFrom(a, a.itemFunds, AGENCIES_TABLE, "all funds"));
      const receipt = cite(r, doc, a.page, AGENCIES_TABLE, a.label, col.appropriations);
      if (!a.wrapped) return agencyLine(a, a.values[k], receipt);
      return agencyLine(a, a.values[k], {
        ...receipt,
        derived: {
          method: `${r.stage} all funds of ${areaName(a.label).name} = the sum of the ${a.funds.length} fund sources the ${r.stage === "proposed" ? "bill" : "act"} prints for it; it prints this total as "${a.wrapped[k]}" with its last digits wrapped to the next line`,
          inputs: a.funds.map((f) =>
            cite(r, doc, f.page, AGENCIES_TABLE, `${a.label}, ${f.label}`, col.details),
          ),
        },
      });
    });
  out.push(
    table(
      {
        id: "spending-all-funds-by-agency",
        measure: "spending",
        scope: "all_funds",
        dimension: "department",
        basisKey: SPENDING_BASIS_KEY,
        precision: 1,
        title: AGENCIES_TABLE,
      },
      { ...allTotal, receipt: { ...allTotal.receipt, table: AGENCIES_TABLE } },
      allLines,
    ),
  );

  const generalLines = r.agencies.flatMap((a) => {
    if (a.itemFunds) {
      const rows = a.itemFunds.filter((f) => fundName(f.label) === "General");
      const amount = rows.reduce((acc, f) => acc + f.values[k], 0);
      if (amount === 0) return [];
      return [agencyLine(a, amount, derivedFrom(a, rows, AGENCIES_GENERAL_TABLE, "general fund"))];
    }
    const g = fundPair(a, "General");
    if (!g || g.values[k] === 0) return [];
    return [
      agencyLine(
        a,
        g.values[k],
        cite(r, doc, g.page, AGENCIES_GENERAL_TABLE, `${a.label}, ${g.label}`, col.details),
      ),
    ];
  });
  out.push(
    table(
      {
        id: "spending-general-fund-by-agency",
        measure: "spending",
        scope: "general_fund",
        dimension: "department",
        basisKey: SPENDING_BASIS_KEY,
        precision: 1,
        title: AGENCIES_GENERAL_TABLE,
      },
      { ...generalTotal, receipt: { ...generalTotal.receipt, table: AGENCIES_GENERAL_TABLE } },
      generalLines,
    ),
  );

  const level = positionPair(r.part, "Position Level");
  if (!level) throw new Error(`${doc}: Part 1 prints no position level`);
  const positionLines = r.agencies.flatMap((a) => {
    const p = positionPair(a, "Position Level");
    if (!p || p.values[k] === 0) return [];
    return [
      agencyLine(
        a,
        p.values[k],
        cite(r, doc, p.page, AGENCIES_POSITIONS_TABLE, `${a.label}, Position Level`, col.details),
      ),
    ];
  });
  const counted = positionLines.reduce((acc, l) => acc + l.amount, 0);
  if (Math.abs(counted - level.values[k]) <= 0.005)
    out.push(
      table(
        {
          id: "positions-by-agency",
          measure: "positions",
          scope: "all_funds",
          dimension: "department",
          basisKey: SPENDING_BASIS_KEY,
          precision: 0.01,
          title: AGENCIES_POSITIONS_TABLE,
        },
        value(
          level.values[k],
          cite(
            r,
            doc,
            level.page,
            AGENCIES_POSITIONS_TABLE,
            `${r.part.label}, Position Level`,
            col.details,
          ),
        ),
        positionLines,
      ),
    );
  else
    notes.push(
      `Positions by agency are not recorded for this year: the agencies' position levels add up to ${counted.toFixed(2)}, not Part 1's ${level.values[k].toFixed(2)}, because ${r.agencies
        .filter((a) => a.itemFunds)
        .map((a) => areaName(a.label).name)
        .join(
          " and ",
        )} ${r.agencies.filter((a) => a.itemFunds).length > 1 ? "have" : "has"} no "Total for" line and so no printed position level.`,
    );
  const itemized = r.agencies.filter((a) => a.itemFunds && a.values[k] !== 0);
  if (itemized.length > 0)
    notes.push(
      `The ${r.stage === "proposed" ? "bill" : "act"} prints no "Total for" line for ${itemized.map((a) => areaName(a.label).name).join(" or ")}; ${itemized.length > 1 ? "their" : "its"} figures by agency come from the fund-source lines of ${itemized.length > 1 ? "their" : "its"} items (added together where there are several), and the agencies of each secretarial area add up to its printed total.`,
    );
  return out;
}

function snapshot(
  r: Reading,
  doc: string,
  k: 0 | 1,
  fiscalYear: number,
  stageLabel: string,
): { snapshot: BudgetSnapshot; notes: string[] } {
  const col = columns(r.edition, k, fiscalYear);
  const id = `fy${fiscalYear}-${r.stage}`;
  const notes: string[] = [];
  const totals: BudgetTotal[] = [];
  const tables: BudgetTable[] = [];

  // Spending by department and secretarial area, all funds.
  const allTotal = partTotal(r, doc, k, col, AREAS_TABLE);
  const areaLines = r.areas
    .filter((a) => a.values[k] !== 0)
    .map((a) =>
      line(a.label, a.values[k], cite(r, doc, a.page, AREAS_TABLE, a.label, col.appropriations)),
    );
  tables.push(
    table(
      {
        id: "spending-all-funds-by-area",
        measure: "spending",
        scope: "all_funds",
        dimension: "department",
        basisKey: SPENDING_BASIS_KEY,
        precision: 1,
        title: AREAS_TABLE,
      },
      allTotal,
      areaLines,
    ),
  );
  totals.push({
    measure: "spending",
    scope: "all_funds",
    basisKey: SPENDING_BASIS_KEY,
    basis: SPENDING_BASIS,
    value: allTotal,
  });

  // Spending by agency, all funds and general fund, and positions by agency.
  tables.push(...agencyTables(r, doc, k, col, allTotal, generalTotalOf(r, doc, k, col), notes));

  // Spending by fund source, all funds.
  const fundsTotal = partTotal(r, doc, k, col, FUNDS_TABLE);
  tables.push(
    table(
      {
        id: "spending-all-funds-by-fund",
        measure: "spending",
        scope: "all_funds",
        dimension: "fund",
        basisKey: SPENDING_BASIS_KEY,
        precision: 1,
        title: FUNDS_TABLE,
      },
      fundsTotal,
      r.part.funds
        .filter((f) => f.values[k] !== 0)
        .map((f) =>
          line(f.label, f.values[k], cite(r, doc, f.page, FUNDS_TABLE, f.label, col.details)),
        ),
    ),
  );

  // General fund by department and secretarial area.
  const general = fundPair(r.part, "General");
  if (!general) throw new Error(`${doc}: Part 1 prints no general fund`);
  const generalTotal = generalTotalOf(r, doc, k, col);
  tables.push(
    table(
      {
        id: "spending-general-fund-by-area",
        measure: "spending",
        scope: "general_fund",
        dimension: "department",
        basisKey: SPENDING_BASIS_KEY,
        precision: 1,
        title: AREAS_GENERAL_TABLE,
      },
      generalTotal,
      r.areas.flatMap((a) => {
        const g = fundPair(a, "General");
        if (!g || g.values[k] === 0) return [];
        return [
          line(
            a.label,
            g.values[k],
            cite(r, doc, g.page, AREAS_GENERAL_TABLE, `${a.label}, ${g.label}`, col.details),
          ),
        ];
      }),
    ),
  );
  totals.push({
    measure: "spending",
    scope: "general_fund",
    basisKey: SPENDING_BASIS_KEY,
    basis: GENERAL_SPENDING_BASIS,
    value: {
      amount: general.values[k],
      receipt: cite(r, doc, general.page, FUNDS_TABLE, general.label, col.details),
    },
  });

  // Positions.
  const level = positionPair(r.part, "Position Level");
  if (!level) throw new Error(`${doc}: Part 1 prints no position level`);
  const levelTotal = value(
    level.values[k],
    cite(r, doc, level.page, AREAS_POSITIONS_TABLE, `${r.part.label}, Position Level`, col.details),
  );
  tables.push(
    table(
      {
        id: "positions-by-area",
        measure: "positions",
        scope: "all_funds",
        dimension: "department",
        basisKey: SPENDING_BASIS_KEY,
        precision: 0.01,
        title: AREAS_POSITIONS_TABLE,
      },
      levelTotal,
      r.areas.flatMap((a) => {
        const p = positionPair(a, "Position Level");
        if (!p || p.values[k] === 0) return [];
        return [
          line(
            a.label,
            p.values[k],
            cite(r, doc, p.page, AREAS_POSITIONS_TABLE, `${a.label}, Position Level`, col.details),
          ),
        ];
      }),
    ),
  );
  totals.push({
    measure: "positions",
    scope: "all_funds",
    basisKey: SPENDING_BASIS_KEY,
    basis: POSITIONS_BASIS,
    value: levelTotal,
  });
  for (const [label, scope] of [
    ["General Fund Positions", "general_fund"],
    ["Nongeneral Fund Positions", "non_general_fund"],
  ] as const) {
    const p = positionPair(r.part, label);
    if (!p) continue;
    totals.push({
      measure: "positions",
      scope,
      basisKey: SPENDING_BASIS_KEY,
      basis: `${POSITIONS_BASIS}: ${label.toLowerCase()}`,
      value: value(
        p.values[k],
        cite(
          r,
          doc,
          p.page,
          FUNDS_TABLE.replace(": Fund Sources", ""),
          `${r.part.label}, ${label}`,
          col.details,
        ),
      ),
    });
  }

  // § 3: revenue the appropriations are based on.
  const res = r.resources;
  const resourceTable = (
    t: Resources["general"],
    id: string,
    scope: "general_fund" | "non_general_fund",
    title: string,
    basis: string,
  ) => {
    const total = value(
      t.total.values[k],
      cite(r, doc, t.total.page, title, t.total.label, col.resources),
    );
    tables.push(
      table(
        {
          id,
          measure: "revenue",
          scope,
          dimension: "source",
          basisKey: REVENUE_BASIS_KEY,
          precision: 1,
          title,
        },
        total,
        t.rows
          .filter((row) => row.values[k] !== 0)
          .map((row) =>
            line(row.label, row.values[k], cite(r, doc, row.page, title, row.label, col.resources)),
          ),
      ),
    );
    totals.push({ measure: "revenue", scope, basisKey: REVENUE_BASIS_KEY, basis, value: total });
  };
  for (const [t, tid, scope, title, basis] of [
    [
      res.general,
      "revenue-general-fund-by-source",
      "general_fund",
      GENERAL_RESOURCES_TABLE,
      GENERAL_REVENUE_BASIS,
    ],
    [
      res.nongeneral,
      "revenue-nongeneral-funds-by-source",
      "non_general_fund",
      NONGENERAL_RESOURCES_TABLE,
      NONGENERAL_REVENUE_BASIS,
    ],
  ] as const) {
    if (t.adds[k]) {
      resourceTable(t, tid, scope, title, basis);
      continue;
    }
    const sum = t.rows.reduce((acc, row) => acc + row.values[k], 0);
    notes.push(
      `Revenue: § 3 prints "${t.total.label}" for the ${YEAR_WORD[k].toLowerCase()} as ${fmt(t.total.values[k])}, but its rows add up to ${fmt(sum)}; that table and its total are left out of this snapshot.`,
    );
  }
  totals.push({
    measure: "revenue",
    scope: "all_funds",
    basisKey: REVENUE_BASIS_KEY,
    basis: ALL_REVENUE_BASIS,
    value: value(
      res.total.values[k],
      cite(r, doc, res.total.page, "§ 3", res.total.label, col.resources),
    ),
  });

  if (r.part.wrapped)
    notes.push(
      `The act prints the Part 1 total for this year as "${r.part.wrapped[k]}", with the last digit on the next line; the all-funds total is recorded as the sum of the Part 1 fund sources, which equals it.`,
    );
  const book = r.stage === "proposed" ? "the budget bill" : "the act";
  notes.push(
    `Spending is Part 1 (Operating Expenses) of ${book}, by department and secretarial area, as its TOTAL FOR lines print it (the Executive Department subtotal is not a line), and by agency, as each section's "Total for" (or "Grand Total for") line prints it. The fund sources and position counts are printed in ${book}'s Item Details columns.`,
  );

  return {
    snapshot: {
      id,
      fiscalYear,
      stage: r.stage,
      stageLabel,
      role: "biennium_year",
      columnLabel: col.appropriations,
      totals,
      tables,
      notes: [],
    },
    notes,
  };
}

const fmt = (n: number) => `$${n.toLocaleString("en-US")}`;

// ---- events ----

function pageWith(ctx: PlaceContext, doc: string, pages: number[], quote: string): number {
  const collapse = (s: string) => s.replace(/\s+/g, " ");
  const found = pages.find((p) => collapse(ctx.pageText(doc, p)).includes(collapse(quote)));
  if (found === undefined)
    throw new Error(`${doc}: "${quote}" is not on pages ${pages.join(", ")}`);
  return found;
}

const NUMBER_WORDS: Record<number, string> = {
  2018: "eighteen",
  2020: "twenty",
  2022: "twenty-two",
  2024: "twenty-four",
  2026: "twenty-six",
};

function events(ctx: PlaceContext, b: Biennium): BudgetEvent[] {
  const out: BudgetEvent[] = [];
  out.push(
    quotedEvent(ctx, {
      kind: "proposed_released",
      date: b.dpb.date,
      label: `${b.dpb.governor} presents the proposed budget for ${b.years[0] - 1}-${b.years[1]} (the budget bill, ${b.bill.bill} of the ${b.bill.session} Session)`,
      status: "held",
      receipt: {
        doc: b.dpb.id,
        page: null,
        pageLabel: "Governor's Proposed Budget",
        table: "Governor's Proposed Budget",
        row: null,
        column: null,
        quote: b.dpb.quote,
      },
    }),
  );
  if (b.history)
    out.push(
      quotedEvent(ctx, {
        kind: "adopted",
        date: b.history.passage.date,
        label: b.history.passage.label,
        status: "held",
        receipt: {
          doc: b.history.id,
          page: null,
          pageLabel: "History",
          table: "History",
          row: null,
          column: null,
          quote: b.history.passage.quote,
        },
      }),
    );
  const approvedPage = pageWith(ctx, b.act.id, [1, 2], b.approved.quote);
  out.push(
    quotedEvent(ctx, {
      kind: "adopted",
      date: b.approved.date,
      label: `The Governor approves the ${b.act.year} Appropriation Act (${b.act.session}, Chapter ${b.act.chapter})`,
      status: "held",
      receipt: {
        doc: b.act.id,
        page: approvedPage,
        pageLabel: folioOf(ctx, b.act.id, approvedPage),
        table: `${b.act.session.toUpperCase()}, CHAPTER ${b.act.chapter}`,
        row: null,
        column: null,
        quote: b.approved.quote,
      },
    }),
  );
  const start = b.years[0] - 1;
  const quote = `"Current biennium" means the period from the first day of July two thousand ${NUMBER_WORDS[start]},`;
  const startPage = pageWith(ctx, b.act.id, [2, 3], quote);
  out.push(
    quotedEvent(ctx, {
      kind: "fiscal_year_start",
      date: `${start}-07-01`,
      label: `The biennium begins: fiscal year ${b.years[0]} starts on July 1, ${start}`,
      status: "held",
      receipt: {
        doc: b.act.id,
        page: startPage,
        pageLabel: folioOf(ctx, b.act.id, startPage),
        table: "§ 6",
        row: null,
        column: null,
        quote,
      },
    }),
  );
  return out;
}

// ---- cycles ----

function cycle(ctx: PlaceContext, b: Biennium): CycleDraft {
  const proposal = read(ctx, b.bill.id, b.bill.part1Page, billEdition(b.bill));
  const act = read(ctx, b.act.id, b.act.part1Page, actEdition(b.act));
  if (proposal.stage !== "proposed")
    throw new Error(`${b.bill.id} is not the Governor's budget bill`);
  if (act.stage !== "adopted") throw new Error(`${b.act.id} is not an enacted act`);
  const snapshots: BudgetSnapshot[] = [];
  const notes: string[] = [
    "Each fiscal year of the biennium is its own snapshot, read from its own column of the bill or act; the two years are never added together.",
    ...b.notes,
    "Capital projects (Part 2 of the bill and the act) are not in these figures.",
    "Revenue is § 3 of the bill or act, the resources the appropriations are based on. It is an estimate made with the budget, not collections, and it includes balances carried in, transfers and bond proceeds.",
  ];
  const stageLabels = {
    proposed: `Governor's budget bill as introduced (${b.bill.bill}, ${b.bill.session} Session)`,
    adopted: `${b.act.year} Appropriation Act as enacted (${b.act.session}, Chapter ${b.act.chapter})`,
  };
  for (const [r, doc] of [
    [proposal, b.bill.id],
    [act, b.act.id],
  ] as const) {
    for (const k of [0, 1] as const) {
      const made = snapshot(r, doc, k, b.years[k], stageLabels[r.stage]);
      made.snapshot.notes.push(...made.notes);
      snapshots.push(made.snapshot);
    }
    for (const m of r.resources.biennialMismatches)
      notes.push(
        `§ 3 of ${r.stage === "proposed" ? "the budget bill" : "the act"} prints a biennium total that is not the sum of its two years, ${m}; the biennium column is not recorded.`,
      );
  }
  return {
    cycle: `fy${b.years[0]}-${b.years[1]}`,
    cycleLabel: `Fiscal years ${b.years[0]} and ${b.years[1]} (July 1, ${b.years[0] - 1} to June 30, ${b.years[1]})`,
    cadence: "biennial",
    events: events(ctx, b),
    snapshots,
    notes,
  };
}

export const VIRGINIA: PlaceBudgetSpec = {
  placeId: "51",
  placeName: "Virginia",
  fiscalYearStartMonth: 7,
  // About 600 pages a book are cited; tests recheck the fingerprint of the confirmed figures.
  secondReadingFingerprint: true,
  documents: documents(),
  cycles: (ctx) => BIENNIA.map((b) => cycle(ctx, b)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2023-2024",
        snapshot: "fy2024-adopted",
        differences: [
          "Plan versus spending: the appropriations were set in 2022; Census counts what was spent in fiscal 2024.",
          "Later appropriations: the 2023 amendments and the 2024 caboose bill changed fiscal 2024's appropriations after the act recorded here; Census counts spending under the budget as amended.",
          "Capital: Part 2 (Capital Project Expenses) of the act is outside the budget figure, as are capital projects funded by bonds and appropriations of earlier years; Census counts capital outlay as spending.",
          "Internal service funds: Part 1 appropriates $2,413,968,065 of internal service funds for fiscal 2024 (Fund Sources: Internal Service, printed page 559 of Chapter 2), which agencies pay out of their own appropriations; the budget counts those dollars twice, Census once.",
          "Enterprise funds: Part 1 appropriates $2,596,356,385 of enterprise funds for fiscal 2024 (same page), which include the Virginia Alcoholic Beverage Control Authority (the State's liquor stores) and the Virginia Lottery; Census counts liquor stores outside general expenditure.",
          "Trust and agency funds ($2,750,987,321 for fiscal 2024, same page) include the Virginia Employment Commission's unemployment insurance services; Census counts unemployment compensation as insurance trust spending, outside general expenditure.",
        ],
      },
    ],
    unavailable: null,
  },
};
