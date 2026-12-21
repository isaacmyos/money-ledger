// State of Arkansas. Fiscal year July 1 to June 30, named for the year it ends. Arkansas budgets one
// year at a time: the General Assembly meets in regular session in odd years and in fiscal session
// in even years, and each session enacts the next fiscal year's appropriation acts and a Revenue
// Stabilization Act (RSA), which allocates the year's general revenue to fund accounts (agencies,
// institutions and local aid) in priority categories ("A", "B"...). The RSA is the closest thing
// Arkansas has to an enacted all-agency budget, and it is what is recorded here.
//
// Adopted: the Bureau of Legislative Research's (BLR) summary of each session's fiscal legislation,
// whose Revenue Stabilization Act table prints every fund account's allocation for the budget year
// and the grand total (FY 2022 to FY 2027). The stage comes from the edition: the summary of the
// legislation enacted. The appropriated position totals (a cap the appropriation acts set) are
// recorded where the summary prints a statewide total (FY 2023, 2025 to 2027).
//
// Proposed: the Department of Finance and Administration's (DFA) balanced budget packet, the
// Governor's executive recommendation of general revenue by fund account ("Base Level" plus
// "Executive Recommendation" = "Total"), with DFA's Official General Revenue Forecast, whose gross
// general revenue by source for the budget year is recorded as "Budgeted revenue estimate (...)"
// under the lead's revenue ruling. Readable packets: FY 2023 (January 11, 2022) and FY 2028
// (November 6, 2026, which also recommends FY 2029, recorded as a planned out-year). The FY 2025,
// FY 2026 and FY 2027 packets on arkleg.state.ar.us are scanned images (no text), and the FY 2022
// and FY 2024 packets were not found; those years have no proposal.
//
// Vetoes (the lead's clarification, from Nebraska): the recorded enacted figure leaves out sustained
// vetoes. The RSA allocations are recorded as enacted; each act's bill status history is read and
// the place stops if it mentions a veto or does not end in the act. DFA's and BLR's veto books
// (1973 to 2023) list no veto of a Revenue Stabilization Act; the line-item vetoes they list
// (2023: HB1176's $5,000,000 "Pandemic Related Expenses" appropriation for the Division of
// Correction) limit spending authority in appropriation acts, not the general revenue allocated.
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { printedFigure, quotedEvent, totalOf } from "../lib/build.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { DOCUMENTS } from "./documents.ts";
import {
  dollars,
  millions,
  readColumnTable,
  readForecast,
  type ColumnRow,
  type ColumnTableSpec,
} from "./readers.ts";
import { recordEntry } from "../../../shared/must.ts";

const SUBTOTAL = /^(TOTAL|Sub-?Total|Subtotal)\b|^PUBLIC SCHOOL FUND$/i;

const RSA_BASIS =
  "General revenue allocated to fund accounts (agencies, institutions of higher education and local aid) for the fiscal year: net general revenue available for distribution under the Revenue Stabilization Law; special revenues, federal funds, cash funds, trust funds and other funds, and the year's surplus, are outside it";
const RSA_BASIS_KEY = "rsa-general-revenue";
const REVENUE_BASIS =
  "Gross general revenues by source, as DFA's Official General Revenue Forecast estimates them for the budget year, before refunds, the State Central Services and Constitutional Officers deductions and the trust fund transfers taken off the top; in millions of dollars, to one decimal";
const POSITIONS_BASIS =
  "Positions authorized by the session's appropriation acts for state executive departments, independent agencies and constitutional offices, and institutions of higher education (a cap, not a count of filled positions)";

interface RsaTable {
  doc: string;
  pages: { page: number; pageLabel: string }[];
  title: string;
  /** The column header as printed. */
  header: string;
  spec: ColumnTableSpec;
}

/** Prefix a column header with the edition that names its stage. */
const editionColumn = (edition: string, header: string) => `${edition}: ${header}`;

/** Footnote markers printed against a label ("Education1", "Services2,4") are not part of the name. */
const withoutFootnote = (label: string) => label.replace(/([A-Za-z.)])\d(,\d)*$/, "$1");

function lineFor(
  meta: { doc: string; title: string; aliases?: Record<string, string> },
  row: ColumnRow & { pageLabel: string },
  qualified: string,
  amount: number,
  column: string,
): BudgetLine {
  const { name, key } = normalizeLabel(qualified, meta.aliases);
  const receipt: BudgetCite = {
    doc: meta.doc,
    page: row.page,
    pageLabel: row.pageLabel,
    table: meta.title,
    row: row.label,
    column,
  };
  return { key, name, original: row.label, amount, receipt };
}

/**
 * A general revenue table by fund account: every line that prints an amount in the wanted column.
 * A name printed twice (State Library in the Public School Fund and the General Education Fund) is
 * told apart by its fund heading; the receipt keeps the label as printed.
 */
function rsaTable(ctx: PlaceContext, t: RsaTable, id: string, column: string): BudgetTable {
  const label = new Map(t.pages.map((p) => [p.page, p.pageLabel]));
  const { rows, total } = readColumnTable(
    t.pages.map((p) => ({ page: p.page, text: ctx.pageText(t.doc, p.page) })),
    t.spec,
  );
  const kept = rows.filter((r) => r.figure !== null && (dollars(r.figure) ?? 0) !== 0);
  const count = new Map<string, number>();
  for (const r of kept) {
    const n = withoutFootnote(r.label);
    count.set(n, (count.get(n) ?? 0) + 1);
  }
  const lines = kept.map((r) => {
    const n = withoutFootnote(r.label);
    const heading = r.section.replace(/:$/, "").trim();
    const fund = /[a-z]/.test(heading)
      ? heading
      : heading.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
    const qualified = (count.get(n) ?? 0) > 1 ? `${n} (${fund})` : n;
    return lineFor(
      { doc: t.doc, title: t.title },
      { ...r, pageLabel: label.get(r.page) ?? "" },
      qualified,
      dollars(r.figure ?? "") ?? 0,
      column,
    );
  });
  const totalAmount = total.figure === null ? null : dollars(total.figure);
  if (totalAmount === null) throw new Error(`${id}: the grand total prints no figure`);
  return {
    id,
    measure: "spending",
    scope: "general_fund",
    dimension: "department",
    basisKey: RSA_BASIS_KEY,
    precision: 1,
    title: t.title,
    total: {
      amount: totalAmount,
      receipt: {
        doc: t.doc,
        page: total.page,
        pageLabel: label.get(total.page) ?? "",
        table: t.title,
        row: total.label,
        column,
      },
    },
    lines,
  };
}

interface Forecast {
  doc: string;
  page: number;
  pageLabel: string;
  title: string;
  /** The column header as printed. */
  header: string;
  columns: number;
  index: number;
  total: RegExp;
}

/** The forecast's gross general revenue by source, for the budget year. */
function forecastTable(ctx: PlaceContext, f: Forecast, id: string, column: string): BudgetTable {
  const { rows, total } = readForecast(ctx.pageText(f.doc, f.page), {
    first: /^Individual Income\b/,
    total: f.total,
    columns: f.columns,
    index: f.index,
  });
  const title = `Budgeted revenue estimate (${f.title})`;
  const cite = (row: string): BudgetCite => ({
    doc: f.doc,
    page: f.page,
    pageLabel: f.pageLabel,
    table: title,
    row,
    column,
  });
  return {
    id,
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: "gross-general-revenue",
    precision: 100_000,
    title,
    total: { amount: millions(total.figure), receipt: cite(total.label) },
    lines: rows.map((r) => {
      const { name, key } = normalizeLabel(r.label);
      return { key, name, original: r.label, amount: millions(r.figure), receipt: cite(r.label) };
    }),
  };
}

function positionsTotal(
  ctx: PlaceContext,
  p: { doc: string; page: number; pageLabel: string; row: RegExp; header: string; edition: string },
): BudgetTotal {
  const value = printedFigure(ctx, {
    doc: p.doc,
    page: p.page,
    pageLabel: p.pageLabel,
    table: "Appropriated Position Totals",
    row: "Total State Government Posititions Authorized",
    column: editionColumn(p.edition, p.header),
    match: p.row,
  });
  return {
    measure: "authorized_positions",
    scope: "all_funds",
    basisKey: "appropriated-positions",
    basis: POSITIONS_BASIS,
    value,
  };
}

// ---- Bill status histories: committee report, floor votes, the act ----

const ENTRY =
  /(Senate|House) (\d{1,2})\/(\d{1,2})\/(\d{4}) \d{1,2}:\d{2}:\d{2} [AP]M ((?:(?! (?:Senate|House) \d{1,2}\/\d{1,2}\/\d{4} ).)*)/g;

const iso = (m: string, d: string, y: string) => `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;

/**
 * The events of an RSA bill's history. Stops the place if the history mentions a veto, or does not
 * record the bill becoming the act the summary names.
 */
function billEvents(ctx: PlaceContext, doc: string, bill: string, act: number): BudgetEvent[] {
  const text = ctx.htmlText(doc);
  const at = text.indexOf("Bill Status History");
  if (at < 0) throw new Error(`${doc}: no bill status history`);
  const history = text.slice(at);
  if (/veto/i.test(history)) throw new Error(`${doc}: the history mentions a veto; read it`);
  const events: BudgetEvent[] = [];
  const cite = (quote: string) => ({
    doc,
    page: null,
    pageLabel: "Bill Status History",
    table: "Bill Status History",
    row: null,
    column: null,
    quote,
  });
  let isAct = false;
  for (const m of history.matchAll(ENTRY)) {
    const [whole, chamber, mo, d, y, action] = m;
    if (!whole || !chamber || !mo || !d || !y || action === undefined) continue;
    const date = iso(mo, d, y);
    const quote = whole.trim();
    const label = (s: string) => `${s} (${bill})`;
    if (new RegExp(`^Notification that ${bill} is now Act ${act}\\b`).test(action)) {
      isAct = true;
      events.push(
        quotedEvent(ctx, {
          kind: "adopted",
          date,
          label: label(`${bill} becomes Act ${act}, the Revenue Stabilization Act`),
          status: "held",
          receipt: cite(quote),
        }),
      );
    } else if (
      action.startsWith("Returned by the Committee with the recommendation that it Do Pass")
    )
      events.push(
        quotedEvent(ctx, {
          kind: "committee_report",
          date,
          label: label(`Joint Budget Committee recommends Do Pass (${chamber})`),
          status: "held",
          receipt: cite(quote),
        }),
      );
    else if (action.startsWith("Read the third time and passed"))
      events.push(
        quotedEvent(ctx, {
          kind: "floor_vote",
          date,
          label: label(`${chamber} passes the bill`),
          status: "held",
          receipt: cite(quote),
        }),
      );
  }
  if (!isAct) throw new Error(`${doc}: the history does not record ${bill} becoming Act ${act}`);
  const rank = (e: BudgetEvent) => (e.kind === "adopted" ? 1 : 0);
  return events.sort((a, b) => a.date.localeCompare(b.date) || rank(a) - rank(b));
}

// ---- Adopted years ----

interface AdoptedYear {
  fy: number;
  doc: string;
  billDoc: string;
  bill: string;
  act: number;
  actName: string;
  rsa: RsaTable;
  positions?: { page: number; pageLabel: string; header: string; row: RegExp };
  notes: string[];
}

const VETO_NOTE =
  "Vetoes: the Revenue Stabilization Act is recorded as enacted. Its bill status history records no veto (the place file checks), and DFA's and BLR's veto books list no veto of a Revenue Stabilization Act, so nothing is subtracted.";

const ADOPTED: AdoptedYear[] = [
  {
    fy: 2027,
    doc: "blr-2026f",
    billDoc: "bill-2026f",
    bill: "SB75",
    act: 144,
    actName: "Act 144 of 2026",
    rsa: {
      doc: "blr-2026f",
      pages: [
        { page: 18, pageLabel: "printed page 12" },
        { page: 19, pageLabel: "printed page 13" },
        { page: 20, pageLabel: "printed page 14" },
      ],
      title: "2026-2027 Revenue Stabilization Law Allocations",
      header: "2026-2027 Fiscal Year: TOTAL ALLOCATION",
      spec: {
        start: /FUND ACCOUNTS\s+Distribution/,
        ref: /^(TOTAL|Sub-Total)/i,
        refCount: 4,
        refIndex: 3,
        end: /^GRAND TOTAL$/,
        skip: SUBTOTAL,
      },
    },
    positions: {
      page: 23,
      pageLabel: "printed page 17",
      header: "FY2027 Appropriated Positions",
      row: /Total State Government Posititions Authorized/,
    },
    notes: [
      "Act 143 (HB1100) and Act 144 (SB75) of 2026 are identical Revenue Stabilization Acts; Act 144's bill history gives the dates.",
      "The BLR summary also lists six transfers totaling $518.7 million from set-asides and to the Quick Action Closing Fund; they are not general revenue allocations and are not recorded.",
    ],
  },
  {
    fy: 2026,
    doc: "blr-2025r",
    billDoc: "bill-2025r",
    bill: "SB637",
    act: 1018,
    actName: "Act 1018 of 2025",
    rsa: {
      doc: "blr-2025r",
      pages: [
        { page: 10, pageLabel: "printed page 4" },
        { page: 11, pageLabel: "printed page 5" },
        { page: 12, pageLabel: "printed page 6" },
      ],
      title: "Revenue Stabilization Act FY2026 General Revenue Allocations",
      header: 'FY2026 "A"',
      spec: {
        start: /General Revenue\s+FY2025\s+FY2026/,
        ref: /^Total /,
        refCount: 4,
        refIndex: 1,
        end: /^GENERAL REVENUE DISTRIBUTED TO/,
        skip: SUBTOTAL,
      },
    },
    positions: {
      page: 23,
      pageLabel: "printed page 17",
      header: "FY2026 Appropriated Positions",
      row: /Total State Government Posititions Authorized/,
    },
    notes: ['The FY 2026 allocations are all in category "A", the only column the act funds.'],
  },
  {
    fy: 2025,
    doc: "blr-2024f",
    billDoc: "bill-2024f",
    bill: "SB80",
    act: 175,
    actName: "Act 175 of 2024",
    rsa: {
      doc: "blr-2024f",
      pages: [
        { page: 14, pageLabel: "printed page 8" },
        { page: 15, pageLabel: "printed page 9" },
      ],
      title: "Revenue Stabilization Act 175 of 2023, Fiscal Year 2025 General Revenue Allocations",
      header: "2024-2025 Fiscal Year: TOTAL ALLOCATION",
      spec: {
        start: /^\s*ALLOCATION\s*$/,
        ref: /^(TOTAL|Sub-Total)/i,
        refCount: 5,
        refIndex: 2,
        end: /^GRAND TOTAL$/,
        skip: SUBTOTAL,
      },
    },
    positions: {
      page: 17,
      pageLabel: "printed page 11",
      header: "FY25 Appropriated Positions",
      row: /Total State Government Posititions Authorized/,
    },
    notes: [
      'The summary heads the table "Revenue Stabilization Act 175 of 2023"; the act is Act 175 of 2024 (SB80, 2024 Fiscal Session), as its bill history records. Act 156 (HB1097) is identical.',
    ],
  },
  {
    fy: 2024,
    doc: "blr-2023r",
    billDoc: "bill-2023r",
    bill: "SB569",
    act: 888,
    actName: "Act 888 of 2023",
    rsa: {
      doc: "blr-2023r",
      pages: [
        { page: 11, pageLabel: "printed page 5" },
        { page: 12, pageLabel: "printed page 6" },
        { page: 13, pageLabel: "printed page 7" },
      ],
      title: "FY2024 Revenue Stabilization Act",
      header: "FY2024 Revenue Stabilization Act: Total",
      spec: {
        start: /^\s*Change\s*$/,
        ref: /^Total /,
        refCount: 5,
        refIndex: 3,
        end: /^GENERAL REVENUE DISTRIBUTED TO/,
        skip: SUBTOTAL,
      },
    },
    notes: [
      "Act 853 (HB1833) and Act 888 (SB569) of 2023 are identical. The 2023 Regular Session's one line-item veto (HB1176, $5,000,000 of Division of Correction appropriation for pandemic related expenses) is in an appropriation act, not the Revenue Stabilization Act. No statewide position total is printed for FY 2024.",
    ],
  },
  {
    fy: 2023,
    doc: "blr-2022f",
    billDoc: "bill-2022f",
    bill: "HB1117",
    act: 226,
    actName: "Act 226 of 2022",
    rsa: {
      doc: "blr-2022f",
      pages: [
        { page: 12, pageLabel: "printed page 7" },
        { page: 13, pageLabel: "printed page 8" },
      ],
      title: "FY2023 Revenue Stabilization Allocations - Act 226 of 2022",
      header: "2022-2023 Fiscal Year: TOTAL ALLOCATION A+B+C+D",
      spec: {
        start: /A\+B\+C\+D\s+Previous Year/,
        ref: /^Total /,
        refCount: 6,
        refIndex: 3,
        end: /^TOTAL GENERAL REVENUE$/,
        skip: /^GENERAL REVENUE TO AGENCIES|^(TOTAL|Sub-?Total|Subtotal)\b/i,
      },
    },
    positions: {
      page: 17,
      pageLabel: "printed page 12",
      header: "FY23 Authorized Positions",
      row: /Total Posititions Authorized/,
    },
    notes: [
      "Act 225 (SB101) and Act 226 (HB1117) of 2022 are identical. BLR's printed subtotal for institutions of higher education ($775,677,074) is $1 more than its lines, so the lines add to $6,024,329,475 against the printed total of $6,024,329,476, within the book's rounding.",
    ],
  },
  {
    fy: 2022,
    doc: "blr-2021r",
    billDoc: "bill-2021r",
    bill: "HB1949",
    act: 1099,
    actName: "Act 1099 of 2021",
    rsa: {
      doc: "blr-2021r",
      pages: [
        { page: 13, pageLabel: "printed page 7" },
        { page: 14, pageLabel: "printed page 8" },
      ],
      title: "Fiscal Year 2022 (Act 1099 of 2021)",
      header: "TOTAL ALLOCATION",
      spec: {
        start: /^\s*Distribution\s*$/,
        ref: /^(TOTAL|Sub-Total)/i,
        refCount: 6,
        refIndex: 5,
        end: /^GRAND TOTAL RSA DISTRIBUTIONS$/,
        skip: SUBTOTAL,
        tolerance: 8,
      },
    },
    notes: [
      "Act 1011 (SB702) and Act 1099 (HB1949) of 2021 are identical. The 2021 Regular Session's vetoes (SB298, SB301, HB1570) are not appropriation acts. No statewide position total is printed for FY 2022.",
    ],
  },
];

function adoptedSnapshot(ctx: PlaceContext, y: AdoptedYear): BudgetSnapshot {
  const edition = `${y.actName} (Revenue Stabilization Act, as enacted)`;
  const column = editionColumn(edition, y.rsa.header);
  const table = rsaTable(ctx, y.rsa, `fy${y.fy}-adopted-rsa`, column);
  const totals: BudgetTotal[] = [totalOf(table, RSA_BASIS)];
  if (y.positions)
    totals.push(
      positionsTotal(ctx, {
        doc: y.doc,
        ...y.positions,
        edition: `${y.actName.replace(/^Act \d+ of /, "")} session appropriation acts, as enacted`,
      }),
    );
  return {
    id: `fy${y.fy}-adopted`,
    fiscalYear: y.fy,
    stage: "adopted",
    stageLabel: `Revenue Stabilization Act (${y.actName}), as enacted`,
    role: "budget_year",
    columnLabel: column,
    totals,
    tables: [table],
    notes: [
      "General revenue only: the Revenue Stabilization Act allocates the state's general revenue; agencies' special revenue, federal, cash and other funds are appropriated in their own acts and are not in these figures.",
      VETO_NOTE,
      ...(y.positions
        ? [
            "Authorized positions (cap): the appropriated position total the session's acts authorize, as BLR's summary prints it.",
          ]
        : []),
      ...y.notes,
    ],
  };
}

// ---- Proposals ----

const BBP_SPEC: ColumnTableSpec = {
  start: /Fund Accounts\s+Forecast/,
  ref: /^(TOTAL|Subtotal)/i,
  refCount: 9,
  refIndex: 3,
  end: /^TOTAL REQUEST$/,
  skip: SUBTOTAL,
  firstSection: "PUBLIC SCHOOL FUND",
};

const BBP_PAGES = [
  { page: 2, pageLabel: "printed page 1" },
  { page: 3, pageLabel: "printed page 2" },
  { page: 4, pageLabel: "printed page 3" },
];

const EXEC = "the Governor's executive recommendation";

function fy2028(ctx: PlaceContext): CycleDraft {
  const doc = "dfa-bbp-2027-2029";
  const edition = `2027 - 2029 Balanced Budget (${EXEC})`;
  const title = "State General Revenues, 2027 - 2029 Balanced Budget";
  const snap = (fy: 2028 | 2029, refIndex: number): BudgetSnapshot => {
    const column = editionColumn(edition, `Fiscal Year ${fy}: Total`);
    const table = rsaTable(
      ctx,
      { doc, pages: BBP_PAGES, title, header: "", spec: { ...BBP_SPEC, refIndex } },
      `fy${fy}-proposed-rsa`,
      column,
    );
    const tables = [table];
    const totals = [totalOf(table, RSA_BASIS)];
    if (fy === 2028) {
      const revenue = forecastTable(
        ctx,
        {
          doc,
          page: 14,
          pageLabel: "printed page 10",
          title: "General Revenue Forecast FY 2027 - 2029",
          header: "",
          columns: 10,
          index: 4,
          total: /^Gross General Revenues$/,
        },
        "fy2028-proposed-revenue",
        editionColumn(edition, "General Revenue Forecast FY 2027 - 2029: 11/06/26 FY 28 Estimate"),
      );
      tables.push(revenue);
      totals.push(totalOf(revenue, REVENUE_BASIS));
    }
    return {
      id: `fy${fy}-proposed`,
      fiscalYear: fy,
      stage: "proposed",
      stageLabel: "Governor's Balanced Budget (executive recommendation)",
      role: fy === 2028 ? "budget_year" : "planned_out_year",
      columnLabel: column,
      totals,
      tables,
      notes: [
        "General revenue only: the Governor recommends each fund account's general revenue (DFA's base level plus the executive recommendation); other funds are not in these figures.",
        ...(fy === 2029
          ? [
              "The packet recommends both fiscal years of the 2027-2029 biennium; Arkansas appropriates one year at a time, so FY 2029 is a planned out-year, to be decided in the 2028 fiscal session.",
            ]
          : [
              "The budgeted revenue estimate is DFA's Official General Revenue Forecast of November 6, 2026, printed in the packet; in millions of dollars, to one decimal.",
            ]),
      ],
    };
  };
  return {
    cycle: "fy2028",
    cycleLabel: "FY 2028 (July 1, 2027 to June 30, 2028)",
    cadence: "annual",
    events: [
      quotedEvent(ctx, {
        kind: "proposed_released",
        date: "2026-11-06",
        label: "Governor presents her balanced budget to the legislature",
        status: "held",
        receipt: {
          doc: "gov-release-2026-11-06",
          page: null,
          pageLabel: "press release",
          table: "Governor Sanders Delivers Her Balanced Budget",
          row: null,
          column: null,
          quote:
            "Nov 6, 2026 Governor Sanders Delivers Her Balanced Budget LITTLE ROCK, Ark. — Governor Sarah Huckabee Sanders today presented her balanced budget to the legislature",
        },
      }),
    ],
    snapshots: [snap(2028, 3), snap(2029, 7)],
    notes: [
      "The 2027 Regular Session convenes in January 2027; no enacted FY 2028 figures exist yet.",
    ],
  };
}

function fy2023Proposed(ctx: PlaceContext): {
  snapshot: BudgetSnapshot;
  event: BudgetEvent;
} {
  const doc = "dfa-bbp-2023";
  const edition = `2023 Balanced Budget (${EXEC})`;
  const column = editionColumn(edition, "Fiscal Year 2023: FY23 TOTAL");
  const table = rsaTable(
    ctx,
    {
      doc,
      pages: [
        { page: 16, pageLabel: "printed page 1 of the balanced budget" },
        { page: 17, pageLabel: "printed page 2 of the balanced budget" },
        { page: 18, pageLabel: "printed page 3 of the balanced budget" },
        { page: 19, pageLabel: "printed page 4 of the balanced budget" },
      ],
      title: "State General Revenue, 2023 Balanced Budget",
      header: "",
      spec: {
        start: /FUND ACCOUNTS\s+RSA/,
        ref: /^(TOTAL|Subtotal|PUBLIC SCHOOL FUND|Total Request)/i,
        refCount: 6,
        refIndex: 3,
        end: /^Total Request$/,
        skip: SUBTOTAL,
        firstSection: "PUBLIC SCHOOL FUND",
      },
    },
    "fy2023-proposed-rsa",
    column,
  );
  const revenue = forecastTable(
    ctx,
    {
      doc,
      page: 12,
      pageLabel: "printed page 11",
      title: "Official General Revenue Forecast FY 2022 - 2023",
      header: "",
      columns: 9,
      index: 6,
      total: /^Total Gross$/,
    },
    "fy2023-proposed-revenue",
    editionColumn(
      edition,
      "Official General Revenue Forecast FY 2022 - 2023: 12/16/21 FY 23 Estimate",
    ),
  );
  return {
    snapshot: {
      id: "fy2023-proposed",
      fiscalYear: 2023,
      stage: "proposed",
      stageLabel: "Governor's Balanced Budget (executive recommendation)",
      role: "budget_year",
      columnLabel: column,
      totals: [totalOf(table, RSA_BASIS), totalOf(revenue, REVENUE_BASIS)],
      tables: [table, revenue],
      notes: [
        "General revenue only: DFA's base level plus the Governor's executive recommendation for each fund account.",
        "DFA's printed subtotal for four-year institutions ($624,314,294) is $1 more than its lines, so the lines add to $6,043,886,846 against the printed Total Request of $6,043,886,847, within the book's rounding.",
        "The budgeted revenue estimate is DFA's revised Official General Revenue Forecast of December 16, 2021, printed in the packet; in millions of dollars, to one decimal.",
      ],
    },
    event: quotedEvent(ctx, {
      kind: "proposed_released",
      date: "2022-01-11",
      label: "DFA's Office of Budget issues the Governor's 2023 Balanced Budget",
      status: "held",
      receipt: {
        doc,
        page: 19,
        pageLabel: "printed page 4 of the balanced budget",
        table: "State General Revenue, 2023 Balanced Budget",
        row: null,
        column: null,
        quote: "PREPARED BY DFA-OFFICE OF BUDGET 1/11/2022",
      },
    }),
  };
}

const NO_PROPOSAL: Record<number, string> = {
  2027: "No proposed snapshot: the Governor's Executive Balanced Budget FY2027 (Joint Budget Committee, March 2026) is posted on arkleg.state.ar.us as scanned images with no text, and this pipeline does not do OCR.",
  2026: "No proposed snapshot: the Governor's Balanced Budget of November 21, 2024 is posted on arkleg.state.ar.us as scanned images with no text, and this pipeline does not do OCR.",
  2025: "No proposed snapshot: the Governor's Balanced Budget of March 6, 2024 is posted on arkleg.state.ar.us as scanned images with no text, and this pipeline does not do OCR.",
  2024: "No proposed snapshot: the Governor's balanced budget for FY 2024 was not found among the Joint Budget Committee's meeting documents read.",
  2022: "No proposed snapshot: the Governor's balanced budget for FY 2022 was not found among the Joint Budget Committee's meeting documents read.",
};

function adoptedCycle(ctx: PlaceContext, y: AdoptedYear): CycleDraft {
  const snapshots: BudgetSnapshot[] = [];
  const events: BudgetEvent[] = [];
  if (y.fy === 2023) {
    const p = fy2023Proposed(ctx);
    snapshots.push(p.snapshot);
    events.push(p.event);
  }
  snapshots.push(adoptedSnapshot(ctx, y));
  events.push(...billEvents(ctx, y.billDoc, y.bill, y.act));
  return {
    cycle: `fy${y.fy}`,
    cycleLabel: `FY ${y.fy} (July 1, ${y.fy - 1} to June 30, ${y.fy})`,
    cadence: "annual",
    events,
    snapshots,
    notes: NO_PROPOSAL[y.fy] ? [recordEntry(NO_PROPOSAL, y.fy)] : [],
  };
}

export const ARKANSAS: PlaceBudgetSpec = {
  placeId: "05",
  placeName: "Arkansas",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  cycles: (ctx) => [fy2028(ctx), ...ADOPTED.map((y) => adoptedCycle(ctx, y))],
  census: {
    comparisons: [],
    unavailable:
      "The Census cross-check needs an adopted all-funds total, and the Arkansas budgets recorded here are general revenue only: the Revenue Stabilization Act allocates general revenue, while special revenue, federal, cash and other funds are appropriated in some 200 separate acts with no statewide all-funds total in the session summaries. DFA's Funded Budget (all funds by agency) is posted for the current fiscal year only, not for FY 2024, Census's latest year.",
  },
};
