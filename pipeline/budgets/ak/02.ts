// Alaska (state government). Fiscal year July 1 to June 30, named for the year it ends. The budget
// is annual: the Governor submits the operating, capital and mental health budget bills in December
// (amended in February), the Legislature passes them in its spring session, and the Governor may
// veto items before the fiscal year begins on July 1.
//
// Source: the Legislature's Legislative Finance Division (LFD, www.legfin.akleg.gov), whose Fiscal
// Summaries page (FisSum/DisplayReports.php) lists for each fiscal year a "Governor's Request" and a
// "Legislature Budget" edition of its Fiscal Summary (FisSum/FY27-GovReq.pdf, FisSum/FY27-Budget.pdf).
// The Office of Management and Budget's site (omb.alaska.gov) does not complete a TLS handshake from
// the workspace, and www.akleg.gov's robots.txt disallows every path for ClaudeBot, so neither is
// read. www.legfin.akleg.gov's robots.txt is "User-agent: * / Allow: / Disallow:" with no
// Claude-named group (checked December 14, 2026).
//
// What is read, from the Detailed Fiscal Summary (Part 1), in millions with one decimal:
// - the FISCAL YEAR SUMMARY block: the year's unduplicated appropriations after transfers, by
//   category (agency operations, statewide items, Permanent Fund appropriations, capital,
//   transfers) and by fund group (unrestricted general funds, designated general funds, other state
//   funds, federal receipts), its total in the All Funds column;
// - the REVENUE block: the revenue LFD sets against the budget, by source and by fund group, labeled
//   "Budgeted revenue estimate (...)" under the lead's revenue ruling.
// The general-fund scope is unrestricted general funds (UGF), the measure LFD's summaries lead with;
// designated general funds (restricted to a purpose by statute or program) are a fund group of the
// all-funds total.
//
// Stage, from the document edition: the "Governor's Request" edition is proposed (its column is
// "FY27 Governor"); the "Legislature Budget" edition is adopted where its column is "FY27 Enacted".
// The enacted column is net of the Governor's vetoes: LFD prints the vetoes on their own lines,
// "Vetoes (non-additive)", which no total counts, so nothing is subtracted. Each column is recorded
// as "LFD Fiscal Summary, <edition>: <year heading>, <fund group>".
//
// Not recorded, and why:
// - Fiscal 2015 to 2017: the PDFs' fonts carry no character map, so pdftotext and pdfplumber read
//   only symbols; the pipeline does not do OCR.
// - The enacted budget of fiscal 2018: LFD heads its column "FY18 Budget", which names no stage,
//   and the summary prints no veto line, so it cannot be told to be after vetoes; the lead declined
//   an alias for it. Fiscal 2019 and 2020 head theirs "FY19 Budget" and "FY20 Budget" too, but
//   print "Vetoes (non-additive)" lines; the alias in ak/aliases.ts, approved by the lead for those
//   two years, reads them as adopted.
// - The Governor's request for fiscal 2020: the only edition LFD lists is the Governor's amended
//   budget, headed "FY20 Gov Amend (February 13)", laid out differently from the other years and on
//   a different basis (an amended request); the lead declined an alias for it. Fiscal 2020 has only
//   its enacted budget.
// - Agencies: the Fiscal Summary groups the budget by category and fund group, not by agency. LFD's
//   Summary of Appropriations prints the operating budget by agency; it is not read here.
// - Positions: the Fiscal Summary prints none.
// - Supplemental appropriations made later for a year amend the enacted budget and are not in it.
// - Events: the Fiscal Summaries print no dates of the budget's steps (only the date LFD prepared
//   each summary), and the bill histories are on www.akleg.gov, which is not read (see above).
import type {
  BudgetCite,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  assertHeadings,
  assertYearHeader,
  pageTitle,
  readBlock,
  type SummaryRow,
} from "./readers.ts";

const LFD = "Alaska State Legislature, Legislative Finance Division";
const BASE = "https://www.legfin.akleg.gov/FisSum";
const TERMS =
  "Public record of the State of Alaska (Legislative Finance Division); no license stated, reused as a public record with attribution";

/** Figures are printed in millions with one decimal. */
const UNIT = 1_000_000;
const PRECISION = 100_000;

const BASIS_KEY = "ak-lfd-fiscal-year-summary";
const REVENUE_KEY = "ak-lfd-fiscal-summary-revenue";

type Stage = "proposed" | "adopted";

interface Edition {
  /** The edition's name in LFD's list of Fiscal Summaries. */
  name: "Governor's Request" | "Legislature Budget";
  /** The file name's edition: FY27-GovReq.pdf, FY27-Budget.pdf. */
  file: "GovReq" | "Budget";
  stage: Stage;
  /** The budget year's column heading as printed ("FY27 Governor", "FY27 Enacted"). */
  heading: string;
  /** PDF pages of the REVENUE and FISCAL YEAR SUMMARY blocks. */
  revenuePage: number;
  summaryPage: number;
  /** The date LFD printed on the FISCAL YEAR SUMMARY page, in words, or null to leave it out. */
  dated: string | null;
  /** Whether the REVENUE block's All Funds column adds up to its total (see `notes`). */
  revenueAllBySource: boolean;
  notes: string[];
}

interface Year {
  fy: number;
  /** Fund-group columns per year: 6 through fiscal 2020 (with Total General Funds), then 5. */
  funds: 5 | 6;
  editions: Edition[];
  notes: string[];
}

const yy = (fy: number) => String(fy).slice(2);

const GOVERNOR_DATED: Record<number, string | null> = {
  2018: "January 19, 2017",
  2019: "January 6, 2018",
  2021: "January 15, 2020",
  // The FY22 Governor's Request page prints "January 15, 2020", the year before's date.
  2022: null,
  2023: "January 7, 2022",
  2024: "January 13, 2023",
  2025: "January 9, 2024",
  2026: "January 10, 2025",
  2027: "January 12, 2026",
};

const ENACTED_DATED: Record<number, string> = {
  2019: "August 14, 2018",
  2020: "September 19, 2019",
  2021: "September 15, 2020",
  2022: "October 1, 2021",
  2023: "October 3, 2022",
  2024: "August 30, 2023",
  2025: "September 24, 2024",
  2026: "November 17, 2025",
  2027: "September 9, 2026",
};

function governor(fy: number, pages: [number, number], extra: Partial<Edition> = {}): Edition {
  return {
    name: "Governor's Request",
    file: "GovReq",
    stage: "proposed",
    heading: `FY${yy(fy)} Governor`,
    revenuePage: pages[0],
    summaryPage: pages[1],
    dated: GOVERNOR_DATED[fy] ?? null,
    revenueAllBySource: true,
    notes: [],
    ...extra,
  };
}

/**
 * The "Legislature Budget" edition. Through fiscal 2020 LFD heads the column "FY20 Budget" (read as
 * adopted through the alias in ak/aliases.ts) and prints REVENUE on page 1 and the FISCAL YEAR
 * SUMMARY on page 2; from fiscal 2021 on, "FY21 Enacted", pages 2 and 3.
 */
function enacted(fy: number): Edition {
  const dated = ENACTED_DATED[fy];
  if (!dated) throw new Error(`no date for the FY${yy(fy)} enacted summary`);
  const early = fy <= 2020;
  return {
    name: "Legislature Budget",
    file: "Budget",
    stage: "adopted",
    heading: `FY${yy(fy)} ${early ? "Budget" : "Enacted"}`,
    revenuePage: early ? 1 : 2,
    summaryPage: early ? 2 : 3,
    dated,
    revenueAllBySource: true,
    notes: [],
  };
}

const HELD_ENACTED_2018 =
  "Not recorded: the enacted budget. LFD's Fiscal Summary of the budget the Legislature passed for fiscal 2018 (FisSum/FY18-Budget.pdf) heads its column \"FY18 Budget\", which names no stage, and prints no veto line, so it cannot be told to be the budget after the Governor's vetoes; the budgets lead declined an alias for it. Only the Governor's request is recorded for fiscal 2018.";

export const YEARS: Year[] = [
  {
    fy: 2018,
    funds: 6,
    editions: [
      governor(2018, [1, 2], {
        revenueAllBySource: false,
        notes: [
          'Revenue by source is recorded for unrestricted general funds only: in the All Funds column the REVENUE block prints no figure for "Transfer from ERA for Amerada Hess Settlement" and a dash for the dividend draw, so its rows do not add up to the block\'s total of $9,308.1 million. Revenue by fund group is recorded.',
        ],
      }),
    ],
    notes: [HELD_ENACTED_2018],
  },
  {
    fy: 2019,
    funds: 6,
    editions: [governor(2019, [1, 2]), enacted(2019)],
    notes: [],
  },
  {
    fy: 2020,
    funds: 6,
    editions: [enacted(2020)],
    notes: [
      "Not recorded: the Governor's request. The only edition LFD lists for fiscal 2020 is the Governor's amended budget, headed \"FY20 Gov Amend (February 13)\", which is laid out differently from the other years and is an amended request, not the December request the other years record; the budgets lead declined an alias for it.",
    ],
  },
  ...[2021, 2022, 2023, 2024, 2025, 2026, 2027].map((fy): Year => ({
    fy,
    funds: 5,
    editions: [
      governor(
        fy,
        [2, 3],
        fy === 2021
          ? {
              revenueAllBySource: false,
              notes: [
                'Revenue by source is recorded for unrestricted general funds only: the All Funds column of the REVENUE block prints $10,845.9 million, but its rows add up to $10,778.0 million (the row "Royalties Beyond 25% Constitutional Dedication" prints $67.9 million under designated general funds and a dash under All Funds). Revenue by fund group is recorded.',
              ],
            }
          : {},
      ),
      enacted(fy),
    ],
    notes: [],
  })),
];

/** The fund-group columns as their headings print them, one year's worth. */
function fundColumns(funds: 5 | 6): string[] {
  return funds === 6
    ? [
        "Unrestricted General Funds",
        "Designated General Funds",
        "Total General Funds",
        "Other State Funds",
        "Federal Receipts",
        "All Funds",
      ]
    : [
        "Unrestricted General Funds",
        "Designated General Funds",
        "Other State Funds",
        "Federal Receipts",
        "All Funds",
      ];
}

/** The fund groups that add up to All Funds (Total General Funds is their subtotal). */
const FUND_GROUPS = [
  "Unrestricted General Funds",
  "Designated General Funds",
  "Other State Funds",
  "Federal Receipts",
];

const docId = (y: Year, e: Edition) =>
  `fiscal-summary-fy${y.fy}-${e.stage === "proposed" ? "governor" : "enacted"}`;

function documents(y: Year): DocumentSpec[] {
  return y.editions.map((e) => ({
    id: docId(y, e),
    title: `Fiscal Summary, FY${y.fy}: ${e.name} (State of Alaska Detailed Fiscal Summary, FY${yy(y.fy - 1)} and FY${yy(y.fy)})`,
    publisher: LFD,
    url: `${BASE}/FY${yy(y.fy)}-${e.file}.pdf`,
    format: "pdf",
    file: `FY${yy(y.fy)}-${e.file}.pdf`,
    coversYear: y.fy,
    terms: TERMS,
  }));
}

const dollars = (millions: number) => Math.round(millions * UNIT);

/**
 * Names that line up across years: a footnote marker after a label ("Restricted Revenue (4)") is
 * dropped from the name, and the forecast row, which names the forecast it uses ("Unrestricted
 * General Fund Revenue (Spring 2026 Forecast)", "(Spr. 18 Forecast)", "(Fall 2016)"), is named for
 * what it is. The printed label stays in `original`.
 */
function rowAliases(rows: SummaryRow[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of rows) {
    let name = r.label.replace(/\s*\(\d{1,2}\)$/, "");
    if (name.startsWith("Unrestricted General Fund Revenue ("))
      name = "Unrestricted General Fund Revenue (Department of Revenue forecast)";
    if (name !== r.label) out[r.label.replace(/\s+/g, " ").trim()] = name;
  }
  return out;
}

interface Read {
  doc: string;
  page: number;
  title: string;
  rows: SummaryRow[];
}

function snapshot(ctx: PlaceContext, y: Year, e: Edition): BudgetSnapshot {
  const doc = docId(y, e);
  const columns = fundColumns(y.funds);
  const n = columns.length;
  const ugf = n; // the budget year's first column
  const all = 2 * n - 1;
  const edition = `LFD Fiscal Summary, ${e.name}`;
  const columnLabel = `${edition}: ${e.heading}`;
  const column = (k: number) => `${columnLabel}, ${columns[k - n]}`;

  const read = (page: number, block: "REVENUE" | "FISCAL YEAR SUMMARY"): Read => {
    const text = ctx.pageText(doc, page);
    assertYearHeader(text, e.heading);
    assertHeadings(text, ["Unrestricted", "Designated", "Other State", "Federal", "All Funds"]);
    const rows =
      block === "REVENUE"
        ? readBlock(text, { first: /^REVENUE$/, stop: /^\s*APPROPRIATIONS\s*$/, columns: 2 * n })
        : readBlock(text, { first: /^FISCAL YEAR SUMMARY$/, last: /^Transfers$/, columns: 2 * n });
    return { doc, page, title: `${pageTitle(text)}: ${block}`, rows };
  };
  const summary = read(e.summaryPage, "FISCAL YEAR SUMMARY");
  const revenue = read(e.revenuePage, "REVENUE");
  if (
    e.stage === "adopted" &&
    ![1, 2].some((p) => ctx.pageText(doc, p).includes("Vetoes (non-additive)"))
  )
    throw new Error(`${doc}: no "Vetoes (non-additive)" line on pages 1 and 2`);
  if (e.dated && !ctx.pageText(doc, e.summaryPage).includes(e.dated))
    throw new Error(`${doc}: the summary page is not dated ${e.dated}`);

  const cite = (r: Read, row: string, k: number): BudgetCite => ({
    doc,
    page: r.page,
    pageLabel: `page ${r.page}`,
    table: r.title,
    row,
    column: column(k),
  });
  const cell = (r: Read, row: SummaryRow, k: number) => {
    const v = row.values[k];
    if (v === null || v === undefined)
      throw new Error(`${doc} p${r.page}: "${row.label}" prints no figure in ${column(k)}`);
    return { amount: dollars(v), receipt: cite(r, row.printedLabel, k) };
  };
  const head = (r: Read) => {
    const row = r.rows[0];
    if (!row) throw new Error(`${doc} p${r.page}: empty block`);
    return row;
  };

  /** The block's rows, read down column k; the opening row is the total. */
  const byRow = (
    r: Read,
    k: number,
    meta: Omit<BudgetTable, "total" | "lines" | "precision" | "title">,
    skip?: RegExp,
  ): BudgetTable => {
    const aliases = rowAliases(r.rows);
    const lines: BudgetLine[] = [];
    for (const row of r.rows.slice(1)) {
      if (skip?.test(row.label)) continue;
      const v = row.values[k];
      if (v === null || v === undefined || v === 0) continue;
      const { name, key } = normalizeLabel(row.label, aliases);
      lines.push({
        key,
        name,
        original: row.label,
        amount: dollars(v),
        receipt: cite(r, row.printedLabel, k),
      });
    }
    return { ...meta, precision: PRECISION, title: r.title, total: cell(r, head(r), k), lines };
  };

  /** The opening row, read across the fund groups; its All Funds figure is the total. */
  const byFund = (
    r: Read,
    meta: Omit<BudgetTable, "total" | "lines" | "precision" | "title">,
  ): BudgetTable => {
    const row = head(r);
    const lines: BudgetLine[] = [];
    for (const fund of FUND_GROUPS) {
      const k = n + columns.indexOf(fund);
      const v = row.values[k];
      if (v === null || v === undefined || v === 0) continue;
      const { name, key } = normalizeLabel(fund);
      lines.push({
        key,
        name,
        original: fund,
        amount: dollars(v),
        receipt: cite(r, row.printedLabel, k),
      });
    }
    return { ...meta, precision: PRECISION, title: r.title, total: cell(r, row, all), lines };
  };

  const spend = { measure: "spending" as const, basisKey: BASIS_KEY };
  const rev = { measure: "revenue" as const, basisKey: REVENUE_KEY };
  const subtotal = /^Total Operating$/;
  const tables: BudgetTable[] = [
    byRow(
      summary,
      all,
      { id: "spending-by-category", scope: "all_funds", dimension: "category", ...spend },
      subtotal,
    ),
    byRow(
      summary,
      ugf,
      { id: "spending-by-category-ugf", scope: "general_fund", dimension: "category", ...spend },
      subtotal,
    ),
    byFund(summary, {
      id: "spending-by-fund-group",
      scope: "all_funds",
      dimension: "fund",
      ...spend,
    }),
    ...(e.revenueAllBySource
      ? [
          byRow(revenue, all, {
            id: "revenue-by-source",
            scope: "all_funds",
            dimension: "source",
            ...rev,
          }),
        ]
      : []),
    byRow(revenue, ugf, {
      id: "revenue-by-source-ugf",
      scope: "general_fund",
      dimension: "source",
      ...rev,
    }),
    byFund(revenue, { id: "revenue-by-fund-group", scope: "all_funds", dimension: "fund", ...rev }),
  ];

  const as =
    e.stage === "adopted"
      ? "as enacted, after the Governor's vetoes"
      : "as the Governor requested them";
  const parts =
    "agency operations, statewide items (debt service, fund capitalizations, State payments to the retirement systems and other items), Permanent Fund appropriations (the dividend), the capital budget and fund transfers (deposits to reserves and other funds count; withdrawals print as negative figures)";
  const revenueBasis = (scope: string) =>
    `Budgeted revenue estimate (${revenue.title}): ${scope}, as LFD sets it against the ${e.stage === "adopted" ? "enacted budget" : "Governor's request"}: the Department of Revenue's forecast of unrestricted general fund revenue (the forecast named in the row), the Permanent Fund's percent-of-market-value draw, adjustments (carryforward, repeals and reappropriations) and restricted revenue, which LFD counts as equal to the spending from designated general, other state and federal funds. An estimate, not actual collections.`;
  const totals: BudgetTotal[] = [
    {
      ...spend,
      scope: "all_funds",
      basis: `Every appropriation for the fiscal year, all fund groups (unrestricted general, designated general, other state funds and federal receipts), ${as}: LFD's "FISCAL YEAR SUMMARY", the unduplicated authorization after transfers: ${parts}. Duplicated authorization (one agency paying another, money passing through holding accounts, spending of bond proceeds) is not included, nor are supplemental appropriations made later for the year.`,
      value: cell(summary, head(summary), all),
    },
    {
      ...spend,
      scope: "general_fund",
      basis: `Unrestricted general funds (UGF) only, ${as}: the part of LFD's "FISCAL YEAR SUMMARY" paid from the State's unrestricted general revenue (oil and other unrestricted revenue and the Permanent Fund draw), in the same categories. Designated general funds (general funds restricted to a purpose by statute or program), other state funds and federal receipts are not included.`,
      value: cell(summary, head(summary), ugf),
    },
    {
      ...rev,
      scope: "all_funds",
      basis: revenueBasis("all fund groups"),
      value: cell(revenue, head(revenue), all),
    },
    {
      ...rev,
      scope: "general_fund",
      basis: revenueBasis("unrestricted general funds only"),
      value: cell(revenue, head(revenue), ugf),
    },
  ];

  const notes: string[] = [];
  if (e.stage === "adopted")
    notes.push(
      `Enacted, after the Governor's line-item vetoes: LFD's summary of the budget the Legislature passed prints the vetoes on lines marked "Vetoes (non-additive)", which no total counts, so the "${e.heading}" figures are already net of them and nothing is subtracted.${e.dated ? ` LFD dated the summary ${e.dated}.` : ""}`,
    );
  else
    notes.push(
      `The Governor's request as LFD's Fiscal Summary prints it (the "${e.heading}" column of LFD's "Governor's Request" edition)${e.dated ? `, dated ${e.dated}` : ""}.`,
    );
  notes.push(
    "General fund means unrestricted general funds (UGF) here, the measure LFD's summaries lead with. Designated general funds are general funds too, but restricted to a purpose; they are in the all-funds figures and the fund-group table, not in the general-fund figure.",
    ...e.notes,
  );

  return {
    id: `fy${y.fy}-${e.stage}`,
    fiscalYear: y.fy,
    stage: e.stage,
    stageLabel:
      e.stage === "adopted"
        ? "Enacted budget, after the Governor's vetoes (LFD Fiscal Summary)"
        : "Governor's request (LFD Fiscal Summary)",
    role: "budget_year",
    columnLabel,
    totals,
    tables,
    notes,
  };
}

function cycle(ctx: PlaceContext, y: Year): CycleDraft {
  return {
    cycle: `fy${y.fy}`,
    cycleLabel: `Fiscal year ${y.fy} (July 1, ${y.fy - 1} to June 30, ${y.fy})`,
    cadence: "annual",
    events: [],
    snapshots: y.editions.map((e) => snapshot(ctx, y, e)),
    notes: [
      "Alaska budgets one year at a time. Both stages are read from the Legislative Finance Division's Fiscal Summary, which sets the operating budget, the capital budget, Permanent Fund dividends and fund transfers side by side for the whole State: the Governor's request (proposed) and the budget the Legislature enacted, after the Governor's vetoes (adopted).",
      "The figures are in millions as LFD prints them (one decimal), recorded in dollars.",
      "Supplemental appropriations made later for this fiscal year amend the budget and are not in these figures; LFD's summary for the next year prints the year's final budget with them, which is not used here.",
      "Agencies are not recorded: the Fiscal Summary groups the budget by category and fund group. Dates of the budget's steps are not recorded: the summaries print none.",
      ...y.notes,
    ],
  };
}

export const ALASKA: PlaceBudgetSpec = {
  placeId: "02",
  placeName: "Alaska",
  fiscalYearStartMonth: 7,
  documents: YEARS.flatMap(documents),
  secondReadingAlternates: [
    {
      doc: "fiscal-summary-fy2023-enacted",
      table: "State of Alaska Detailed Fiscal Summary--FY22 and FY23 (Part 1): FISCAL YEAR SUMMARY",
      method: "pdftotext-raw",
      reason:
        'pdfplumber sets the first digit of two figures in the row "86 Capital" apart ("4 94.2", "7 35.8"), so it cannot confirm the enacted unrestricted general funds figure, 735.8 ($ millions); the pdftotext -raw re-read of the row prints it whole.',
    },
    {
      doc: "fiscal-summary-fy2026-enacted",
      table:
        "State of Alaska Detailed Fiscal Summary - FY25 and FY26 (Part 1): FISCAL YEAR SUMMARY",
      method: "pdftotext-raw",
      reason:
        'pdfplumber sets the first digit of the enacted unrestricted general funds figure apart in the rows "67 Statewide Items" ("4 10.3") and "70 Capital" ("1 59.1"), so it cannot confirm 410.3 and 159.1 ($ millions); the pdftotext -raw re-read of each row prints them whole.',
    },
  ],
  cycles: (ctx) => YEARS.map((y) => cycle(ctx, y)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "The budget is the plan enacted for fiscal 2024 (LFD's FISCAL YEAR SUMMARY, after the Governor's vetoes); supplemental appropriations made for the year in the 2024 session are not in it, and Census counts what was spent.",
          "The budget counts capital appropriations when they are made ($2,643.3 million in fiscal 2024, most of it federal receipts); Census counts capital outlay as it is spent, from this and earlier years' appropriations.",
          "The budget counts fund transfers, deposits to reserves and other funds ($25.7 million net in fiscal 2024); Census does not count transfers between the State's own funds.",
          "Federal receipts and other state funds in the budget are authority to spend money the State expects to receive; Census counts what was received and spent.",
          "Duplicated authorization (one agency paying another, money passing through holding accounts, spending of bond proceeds) is outside the budget figure, as it is outside Census's.",
          "Census general expenditure leaves out utilities, liquor stores and insurance trusts.",
        ],
      },
    ],
    unavailable: null,
  },
};
