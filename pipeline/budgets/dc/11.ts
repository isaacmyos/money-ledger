// The District of Columbia. Fiscal year October 1 to September 30, named for the year it ends.
// Each spring the Mayor submits the Proposed Budget and Financial Plan (prepared by the OCFO's
// Office of Budget and Planning) with a Local Budget Act and a Federal Portion Budget Request Act;
// the Council adopts them on two readings (May to July), the Mayor signs, and the Local Budget Act
// takes effect after 30 days of congressional review. The OCFO then publishes the Approved Budget
// and Financial Plan volumes.
//
// Adopted: the Local Budget Act as enacted (D.C. Law Library, ./documents.ts): Sec. 2's operating
// total and its funds ("shall not exceed ... or $T (of which $L shall be from local funds, ...)"),
// every appropriation title and every agency's appropriation, all funds and from local funds.
// Revenue: Table 3-1 of the Approved Budget and Financial Plan's Revenue chapter, the budget year's
// "Original" column (./revenue.ts), labeled "Budgeted revenue estimate (...)".
// Dates: the Mayor's budget page (FY 2027, 2026, 2021; the other years' pages give no date), and
// the law's legislative history (first and second readings).
//
// Not recorded:
// - The Mayor's proposed budget, every year. The proposed and approved budget books are shared from
//   app.box.com, whose robots.txt disallows the download paths for all agents, and the Mayor's
//   bills as introduced are on lims.dccouncil.gov, which disallows "/" for all agents. The Mayor's
//   budget pages and slides print only rounded narrative figures.
// - FY 2023: the act's operating total ($20,018,896,595; $10,853,426,907 from local funds) is
//   $29,418,287 more than its eight titles add to ($19,989,478,308), and its local funds
//   $94,998,487 more than the titles' local funds, so its tables cannot agree with its total.
// - FY 2020 and earlier: FY 2020's Economic Development and Regulation title does not add to its
//   stated amount even after its one misprinted figure.
// - FY 2026 revenue: ORA posts the Revenue chapter of the FY 2026 Proposed Budget and Financial Plan
//   only, which is not the adopted budget's revenue.
// - Positions (the act appropriates none), capital outlay (appropriated separately in the act),
//   and the revised budget adjustment acts passed later in each year.
import { readFileSync } from "node:fs";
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
import { readLocalBudgetAct, type ActAgency, type LocalBudgetAct } from "./act.ts";
import { DOCUMENTS, YEARS, actTitle, docId, revenueTitle, type DcYear } from "./documents.ts";
import { revenueTable } from "./revenue.ts";
import { capture } from "../../../shared/must.ts";

const ALL_KEY = "local-budget-act-operating";
const ALL_BASIS =
  'The operating appropriations of the year\'s Local Budget Act (Sec. 2), all funds: local funds, dedicated taxes, federal grants, Medicaid, special purpose ("other") funds, private funds, the federal payments the Federal Portion Budget Request Act asks Congress to appropriate, and the enterprise and other funds of the independent agencies (DC Water, the Washington Convention and Sports Authority, the University of the District of Columbia, the Unemployment Insurance Trust Fund, the Universal Paid Leave Fund and others). Transfers the act appropriates (to the Pay-As-You-Go Capital Fund, the Highway Transportation Fund) are counted where appropriated. Capital outlay, the reserve accounts and contingent appropriations of additional revenue are outside it, and later revised budget adjustment acts are not reflected.';
const LOCAL_KEY = "local-funds";
const LOCAL_BASIS =
  "Local funds only: the unrestricted part of the District's General Fund, as the Local Budget Act appropriates it by agency. Dedicated taxes and special purpose revenue, which the General Fund also holds, are not included.";
const REVENUE_KEY = "general-fund-revenue-estimate";

/**
 * Figures the act misprints, read from the funds the same paragraph lists. Each is a judgment,
 * recorded here and checked: the parts must add to the corrected amount and the title must then add
 * up to its stated amount.
 */
const ERRATA: { fy: number; title: string; n: number; printed: string; why: string }[] = [
  {
    fy: 2021,
    title: "Enterprise and Other",
    n: 7,
    printed: "$100,000,00",
    why: 'The act prints the Housing Production Trust Fund\'s amount as "$100,000,00", a figure with a digit missing; the funds it lists ($26,538,000 and $73,462,000) add to $100,000,000, and with that amount the Enterprise and Other title adds up to its stated $3,051,427,000.',
  },
];

/** Years whose Table 3-1 prints a total its parts do not add to: read, checked, and left out. */
const REVENUE_MISADDED = new Set([2022]);

const money = (n: number) => `$${n.toLocaleString("en-US")}`;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** FY 2021 and earlier acts print every figure rounded to the thousand. */
const precisionOf = (y: DcYear) => (y.fy <= 2021 ? 1000 : 1);

const ACTS = new Map<number, LocalBudgetAct>();
function actOf(ctx: PlaceContext, y: DcYear): LocalBudgetAct {
  let act = ACTS.get(y.fy);
  if (!act) {
    act = readLocalBudgetAct(readFileSync(ctx.doc(docId.law(y)).absPath, "utf8"));
    ACTS.set(y.fy, act);
  }
  return act;
}

const budgetTable = (y: DcYear) =>
  `Sec. 2, District of Columbia budget for the fiscal year ending September 30, ${y.fy}`;
const allColumn = (y: DcYear) => `${actTitle(y)}, Sec. 2: amount appropriated`;
const localColumn = (y: DcYear) => `${actTitle(y)}, Sec. 2: amount appropriated from local funds`;

function cite(
  y: DcYear,
  pageLabel: string,
  table: string,
  row: string,
  column: string,
): BudgetCite {
  return { doc: docId.law(y), page: null, pageLabel, table, row, column };
}

/** The fund names of the total clause, shortened where they cite the Federal Portion act. */
function fundName(printed: string): string {
  if (
    /federal payments pursuant to the Fiscal Year \d{4} Federal Portion Budget Request Act/.test(
      printed,
    )
  )
    return printed.includes("COVID relief")
      ? "Federal payment funds requested from Congress (Federal Portion Budget Request Act) and federal payment funds for COVID relief"
      : "Federal payment funds requested from Congress (Federal Portion Budget Request Act)";
  return printed.charAt(0).toUpperCase() + printed.slice(1);
}

function line(
  original: string,
  amount: number,
  receipt: BudgetLine["receipt"],
  alias?: string,
): BudgetLine {
  const { key, name } = normalizeLabel(original, alias ? { [original]: alias } : {});
  return { key, name, original, amount, receipt };
}

function agencyLine(y: DcYear, a: ActAgency, column: string, local: boolean): BudgetLine | null {
  const pageLabel = `Sec. 2, ${a.title}, paragraph (${a.n})`;
  const table = `${budgetTable(y)}: ${a.title}`;
  const receipt = cite(y, pageLabel, table, a.name, column);
  if (local) return a.local > 0 ? line(a.name, a.local, receipt) : null;
  if (a.amount === 0 && a.wellFormed) return null;
  if (a.wellFormed) return line(a.name, a.amount, receipt);
  const fix = ERRATA.find((e) => e.fy === y.fy && e.title === a.title && e.n === a.n);
  if (!fix || fix.printed !== a.printed || a.parts.length === 0)
    throw new Error(`FY ${y.fy} ${a.title} (${a.n}) ${a.name}: misprinted amount ${a.printed}`);
  const amount = sum(a.parts);
  return line(a.name, amount, {
    ...receipt,
    derived: {
      method: `adopted appropriation = the sum of the funds the act lists for it (${a.parts.map(money).join(" + ")}); the act prints the amount as "${a.printed}"`,
      inputs: [{ ...receipt, column: `${actTitle(y)}, Sec. 2: funds listed ("including ...")` }],
    },
  });
}

/** The act's own arithmetic, within its printed rounding: titles add up and agree with the total. */
function checkAct(y: DcYear, act: LocalBudgetAct, agencies: BudgetLine[]): void {
  const p = precisionOf(y);
  const near = (a: number, b: number, n: number) => Math.abs(a - b) <= (p * (n + 1)) / 2;
  for (const t of act.titles) {
    const lines = agencies.filter((l) => l.receipt.table === `${budgetTable(y)}: ${t.name}`);
    if (!near(sum(lines.map((l) => l.amount)), t.amount, lines.length))
      throw new Error(`FY ${y.fy}: ${t.name}'s agencies do not add to ${money(t.amount)}`);
  }
  if (!near(sum(act.titles.map((t) => t.amount)), act.total, act.titles.length))
    throw new Error(`FY ${y.fy}: the titles do not add to the operating total ${money(act.total)}`);
  if (!near(sum(act.funds.map((f) => f.amount)), act.total, act.funds.length))
    throw new Error(`FY ${y.fy}: the funds do not add to the operating total ${money(act.total)}`);
  if (p > 1 && ![act.total, ...act.funds.map((f) => f.amount)].every((v) => v % p === 0))
    throw new Error(`FY ${y.fy}: a figure is not in whole thousands`);
}

function adoptedSnapshot(ctx: PlaceContext, y: DcYear): BudgetSnapshot {
  const act = actOf(ctx, y);
  const precision = precisionOf(y);
  const local = act.funds.find((f) => f.name === "local funds");
  if (!local) throw new Error(`FY ${y.fy}: the total clause names no local funds`);
  const clauseLabel = "Sec. 2, paragraph (1)";
  const totalValue: BudgetValue = {
    amount: act.total,
    receipt: cite(
      y,
      clauseLabel,
      budgetTable(y),
      'Total operating appropriations ("shall not exceed ... or")',
      allColumn(y),
    ),
  };
  const localValue: BudgetValue = {
    amount: local.amount,
    receipt: cite(
      y,
      clauseLabel,
      budgetTable(y),
      "of which shall be from local funds",
      localColumn(y),
    ),
  };
  const agencies = act.titles
    .flatMap((t) => t.agencies)
    .map((a) => agencyLine(y, a, allColumn(y), false))
    .filter((l): l is BudgetLine => l !== null);
  checkAct(y, act, agencies);
  const localLines = act.titles
    .flatMap((t) => t.agencies)
    .map((a) => agencyLine(y, a, localColumn(y), true))
    .filter((l): l is BudgetLine => l !== null);
  const table = (
    id: string,
    dimension: BudgetTable["dimension"],
    title: string,
    lines: BudgetLine[],
    scope: "all_funds" | "general_fund" = "all_funds",
  ): BudgetTable => ({
    id,
    measure: "spending",
    scope,
    dimension,
    basisKey: scope === "all_funds" ? ALL_KEY : LOCAL_KEY,
    precision,
    title,
    total: scope === "all_funds" ? totalValue : localValue,
    lines,
  });
  const tables: BudgetTable[] = [
    table(
      "agencies-all-funds",
      "department",
      `${budgetTable(y)}: appropriations by agency, all funds`,
      agencies,
    ),
    table(
      "titles-all-funds",
      "category",
      `${budgetTable(y)}: appropriations by title, all funds`,
      act.titles.map((t) =>
        line(
          t.name,
          t.amount,
          cite(y, `Sec. 2, ${t.name}`, `${budgetTable(y)}: ${t.name}`, t.name, allColumn(y)),
        ),
      ),
    ),
    table(
      "funds-all-funds",
      "fund",
      `${budgetTable(y)}: operating appropriations by fund`,
      act.funds.map((f) =>
        line(
          f.name,
          f.amount,
          cite(y, clauseLabel, budgetTable(y), f.name, allColumn(y)),
          fundName(f.name),
        ),
      ),
    ),
    table(
      "agencies-local-funds",
      "department",
      `${budgetTable(y)}: appropriations by agency, local funds`,
      localLines,
      "general_fund",
    ),
  ];
  const totals: BudgetTotal[] = [
    {
      measure: "spending",
      scope: "all_funds",
      basisKey: ALL_KEY,
      basis: ALL_BASIS,
      value: totalValue,
    },
    {
      measure: "spending",
      scope: "general_fund",
      basisKey: LOCAL_KEY,
      basis: LOCAL_BASIS,
      value: localValue,
    },
  ];
  const notes = [
    `Spending figures are from ${actTitle(y)} as the D.C. Law Library prints it: the operating total and its funds from Sec. 2's first paragraph, each appropriation title's amount and each agency's paragraph.`,
    "The act prints each figure rounded on its own, so an agency's funds, or a title's agencies, can differ from the stated amount by a few dollars; the checks allow that rounding.",
  ];
  if (precision > 1)
    notes.push(
      `The FY ${y.fy} act prints every figure rounded to the thousand dollars; the tables' precision is $1,000.`,
    );
  for (const e of ERRATA.filter((x) => x.fy === y.fy)) notes.push(e.why);
  if (y.revenue) {
    const revenue = revenueTable(
      ctx,
      { doc: docId.revenue(y), fy: y.fy, edition: `FY ${y.fy} Approved Budget and Financial Plan` },
      REVENUE_KEY,
    );
    const added = sum(revenue.lines.map((l) => l.amount));
    const slack = (revenue.precision * (revenue.lines.length + 1)) / 2;
    if (Math.abs(added - revenue.total.amount) > slack) {
      if (!REVENUE_MISADDED.has(y.fy))
        throw new Error(
          `FY ${y.fy}: Table 3-1's lines add to ${money(added)}, its total is ${money(revenue.total.amount)}`,
        );
      notes.push(
        `No revenue is recorded: in ${revenue.title.replace(/^Budgeted revenue estimate \((.*)\)$/, "$1")} of the ${revenueTitle(y)}, the FY ${y.fy} "Original" column's parts add to ${money(added)}, but the table prints Total Revenue with Proposals as ${money(revenue.total.amount)} (${money(revenue.total.amount - added)} more), so the table does not add up.`,
      );
      return finish();
    }
    tables.push(revenue);
    totals.push({
      measure: "revenue",
      scope: "general_fund",
      basisKey: REVENUE_KEY,
      basis: `${revenue.title}: the General Fund revenue the approved FY ${y.fy} budget rests on, as the Office of Revenue Analysis estimated it (local fund taxes, non-tax revenue and the lottery transfer, dedicated taxes and special purpose revenue), plus the revenue effect of the policy proposals adopted with the budget. An estimate made before the year, not collections. Its General Fund is wider than the local funds recorded as general fund spending.`,
      value: revenue.total,
    });
    notes.push(
      `Revenue is Table 3-1 of the Office of Revenue Analysis's Revenue chapter of the ${revenueTitle(y).replace(/^Revenue Chapter \((.*)\)$/, "$1")}, column "FY ${y.fy} Original", in thousands: a budgeted revenue estimate.`,
    );
  } else {
    notes.push(
      `No revenue is recorded: the Revenue chapter the Office of Revenue Analysis posts for FY ${y.fy} is the Proposed Budget and Financial Plan's, not the approved budget's.`,
    );
  }
  return finish();

  function finish(): BudgetSnapshot {
    return {
      id: `fy${y.fy}-adopted`,
      fiscalYear: y.fy,
      stage: "adopted",
      stageLabel: `Fiscal Year ${y.fy} Local Budget Act (adopted by the Council)`,
      role: "budget_year",
      columnLabel: allColumn(y),
      totals,
      tables,
      notes,
    };
  }
}

const MONTHS: Record<string, string> = {
  Jan: "01",
  Feb: "02",
  Mar: "03",
  Apr: "04",
  May: "05",
  Jun: "06",
  Jul: "07",
  Aug: "08",
  Sep: "09",
  Oct: "10",
  Nov: "11",
  Dec: "12",
};
/** "June 9, 2026", "Sept. 15, 2026" -> "2026-06-09". */
function isoDate(text: string): string {
  const m = /^([A-Z][a-z]+)\.? (\d{1,2}), (\d{4})$/.exec(text.trim());
  const month = m ? MONTHS[capture(m, 1).slice(0, 3)] : undefined;
  if (!m || !month) throw new Error(`not a date: ${text}`);
  return `${m[3]}-${month}-${capture(m, 2).padStart(2, "0")}`;
}

const DATE = "([A-Z][a-z]+\\.? \\d{1,2}, \\d{4})";

interface History {
  events: BudgetEvent[];
  notes: string[];
}

/** First and second readings from the law's legislative history; the Act number and effective date for notes. */
function history(ctx: PlaceContext, y: DcYear): History {
  const doc = docId.law(y);
  const text = ctx.htmlText(doc);
  const readings = new RegExp(
    `The bill was adopted on first and second readings on ${DATE}, and ${DATE}, respectively\\.`,
  ).exec(text);
  if (!readings) throw new Error(`${doc}: no first and second readings in the legislative history`);
  const later = new RegExp(
    `After mayoral review, it was assigned Act No\\. ([\\d-]+) on ${DATE}, and transmitted to Congress for its review\\. D\\.C\\. Law ${y.law} became effective ${DATE}\\.`,
  ).exec(text);
  if (!later)
    throw new Error(`${doc}: no Act number and effective date in the legislative history`);
  const receipt = {
    doc,
    page: null,
    pageLabel: "Law Information: Legislative History",
    table: "Legislative History",
    row: null,
    column: null,
    quote: readings[0],
  };
  const name = `the Fiscal Year ${y.fy} Local Budget Act of ${y.actYear}`;
  return {
    events: [
      quotedEvent(ctx, {
        kind: "floor_vote",
        date: isoDate(capture(readings, 1)),
        label: `The Council approves ${name} on first reading`,
        status: "held",
        receipt,
      }),
      quotedEvent(ctx, {
        kind: "adopted",
        date: isoDate(capture(readings, 2)),
        label: `The Council adopts ${name} on second reading`,
        status: "held",
        receipt,
      }),
    ],
    notes: [
      `After the Mayor's review the act became D.C. Act ${later[1]} (${later[2]}) and went to Congress for its review; it took effect as D.C. Law ${y.law} on ${later[3]}.`,
    ],
  };
}

/** The Mayor's page dates the proposal for these years only. */
const PROPOSALS: Record<
  number,
  { kind: BudgetEvent["kind"]; date: string; quote: string; label: string }
> = {
  2027: {
    kind: "proposed_released",
    date: "2026-04-10",
    quote: "On April 10, 2026, Mayor Muriel Bowser presented her Fiscal Year 2027 Budget",
    label: "Mayor Bowser presents her Fiscal Year 2027 budget",
  },
  2026: {
    kind: "proposed_released",
    date: "2025-05-27",
    quote:
      "Today, May 27, 2025, Mayor Muriel Bowser shared Grow DC, her Fiscal Year 2026 (FY26) Budget.",
    label: "Mayor Bowser presents her Fiscal Year 2026 budget",
  },
  2021: {
    kind: "proposed_filed",
    date: "2020-05-18",
    quote:
      "On May 18, Mayor Muriel Bowser introduced her Fiscal Year 2021 (FY21) Budget and Financial Plan to the Council of the District of Columbia",
    label:
      "Mayor Bowser introduces her Fiscal Year 2021 budget to the Council (the page gives May 18 without the year; the FY 2021 budget was introduced in 2020)",
  },
};

function proposalEvent(ctx: PlaceContext, y: DcYear): BudgetEvent[] {
  const p = PROPOSALS[y.fy];
  if (!p) return [];
  if (!y.mayorPage) throw new Error(`FY ${y.fy}: a proposal date needs the Mayor's page`);
  return [
    quotedEvent(ctx, {
      kind: p.kind,
      date: p.date,
      label: p.label,
      status: "held",
      receipt: {
        doc: docId.mayor(y),
        page: null,
        pageLabel: "mayor.dc.gov budget page",
        table: "Mayor's budget page",
        row: null,
        column: null,
        quote: p.quote,
      },
    }),
  ];
}

function fiscalYearStart(ctx: PlaceContext, y: DcYear): BudgetEvent {
  return quotedEvent(ctx, {
    kind: "fiscal_year_start",
    date: `${y.fy - 1}-10-01`,
    label: `Fiscal year ${y.fy} begins`,
    status: "held",
    receipt: {
      doc: docId.law(y),
      page: null,
      pageLabel: "Sec. 2",
      table: budgetTable(y),
      row: null,
      column: null,
      quote: `for the fiscal year ending September 30, ${y.fy}`,
    },
  });
}

function cycle(ctx: PlaceContext, y: DcYear): CycleDraft {
  const h = history(ctx, y);
  return {
    cycle: `fy${y.fy}`,
    cycleLabel: `Fiscal year ${y.fy} (October 1, ${y.fy - 1} to September 30, ${y.fy})`,
    cadence: "annual",
    events: [...proposalEvent(ctx, y), ...h.events, fiscalYearStart(ctx, y)],
    snapshots: [adoptedSnapshot(ctx, y)],
    notes: [
      "Adopted only. The Mayor's proposed budget is not recorded: the OCFO shares the proposed (and approved) budget books from app.box.com, whose robots.txt disallows downloading them for all agents, and the Mayor's bills as introduced are on lims.dccouncil.gov, which disallows all agents.",
      ...h.notes,
      "The Local Budget Act includes the federal payments that the Federal Portion Budget Request Act asks Congress to appropriate; Congress's appropriation of them is not recorded.",
    ],
  };
}

export const DISTRICT_OF_COLUMBIA: PlaceBudgetSpec = {
  placeId: "11",
  placeName: "District of Columbia",
  fiscalYearStartMonth: 10,
  documents: DOCUMENTS,
  cycles: (ctx) => YEARS.map((y) => cycle(ctx, y)),
  census: {
    comparisons: [],
    unavailable:
      "Census's latest year for the District is FY 2024, which has an adopted budget here (the FY 2024 Local Budget Act's operating total). The District's Census general expenditure is kept on its state_and_local record ($20,444,048,000 for FY 2024); its state_government record for the year is not_applicable, and the shared cross-check reads the first census_general record for the year, so the comparison waits on a shared change (requested in docs/budgets-requests.md).",
  },
};
