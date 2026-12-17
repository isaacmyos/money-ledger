// City of Tucson, Arizona (0477000). The fiscal year runs July 1 to June 30 and is named for the
// year it ends: FY 2026/27 is fiscal 2027.
//
// Each spring the budget passes through three editions of Arizona's official budget forms
// (Schedules A to G), each read here as its own snapshot (./documents.ts says where each file is):
//
// 1. the City Manager's Recommended Budget (April): proposed, "City Manager's Recommended Budget";
// 2. the tentative budget the Mayor and Council adopt by resolution in May (A.R.S. § 42-17101),
//    which sets the most the final budget may spend: an intermediate legal stage, recorded as its
//    own proposed-side snapshot labeled "Tentative budget", never as adopted. Its stage rests on
//    an alias awaiting the budgets lead's review (./aliases.ts);
// 3. the final budget, adopted by resolution at the special meeting A.R.S. § 42-17105 requires
//    (June): adopted.
//
// The stage comes from the edition (the agenda item a file is attached to, the resolution number
// printed on every schedule), never from a column: every edition heads its budget-year column
// "BUDGETED EXPENDITURES/EXPENSES <year>". The forms also print columns headed "ADOPTED BUDGETED
// EXPENDITURES/EXPENSES" and "EXPENDITURE/EXPENSE ADJUSTMENTS APPROVED" for the current year;
// those are the prior year's budget and its mid-year changes and are never read.
//
// Read from each edition (./forms.ts): Schedule A line 13 (General Fund and all funds), Schedule E
// (fund-type totals; the General Fund by department), Schedule F (all funds by department),
// Schedule C (budgeted revenue estimates other than property taxes: fund-type totals and the General
// Fund by source) and Schedule G (FTE by fund type and the General Fund).
//
// Cycles: FY 2023 to FY 2027, the final and tentative budgets each year and the recommended budget
// for FY 2024, FY 2026 and FY 2027 (FY 2025's recommended memorandum is a scan, and FY 2023's was
// not found).
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { quotedEvent, totalOf } from "../lib/build.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  DOCUMENTS,
  EDITION_LABEL,
  EDITION_STAGE,
  formsFor,
  type Edition,
  type Forms,
} from "./documents.ts";
import {
  departmentTotals,
  fundTypeTable,
  generalFundDepartments,
  generalFundSources,
  positionsByFundType,
  scheduleATotals,
} from "./forms.ts";

const YEARS = [2027, 2026, 2025, 2024, 2023] as const;
const EDITIONS: readonly Edition[] = ["recommended", "tentative", "final"];

const BASIS = {
  allSpending:
    "Budgeted expenditures/expenses of every fund on Arizona's official budget forms (Schedule A line 13, Schedules E and F): the General Fund, special revenue funds (transit, highway user revenue, grants, housing), debt service, capital projects, enterprise funds (Tucson Water, environmental services, golf, public housing), internal service funds (health insurance, self-insurance) and fiduciary funds (the Tucson Supplemental Retirement System). Transfers between funds are not expenditures on these forms (Schedule D); spending through internal service funds is also budgeted in the departments that pay them. A spending limit for the year, not what was spent",
  generalSpending:
    "General Fund budgeted expenditures/expenses (Schedule A line 13, Schedule E), including the City's restricted, one-time and strategic-framework General Fund accounts; transfers out to other funds are not expenditures on these forms (Schedule D)",
  allRevenue:
    "Budgeted revenue estimate of every fund other than property taxes (Schedule C, Revenues Other Than Property Taxes): the property tax levies (Schedule B), other financing sources, transfers in (Schedule D) and fund balances are not included. An estimate, not actual collections",
  generalRevenue:
    "Budgeted revenue estimate of the General Fund other than property taxes (Schedule C): the primary property tax levy (Schedule B), transfers in (Schedule D) and fund balance are not included. An estimate, not actual collections",
  allPositions: "Full-time equivalent positions of every fund (Schedule G)",
  generalPositions: "Full-time equivalent positions of the General Fund (Schedule G)",
};

/**
 * Editions whose Schedule F does not agree with their own Schedules A and E, so it is left out
 * (its departments add up to its own total, but that total is not the budget's).
 */
const SCHEDULE_F_LEFT_OUT: Readonly<Record<string, string>> = {
  "fy2027-recommended":
    "Spending by department is left out: the recommended forms' Schedule F prints TOTAL ALL DEPARTMENTS of $2,466,147,440, $500,001 less than the all-funds total its Schedules A and E print ($2,466,647,441); its departments add up to its own total, so the difference is in the City's schedule, and no department can be corrected from the forms. The tentative and final budgets' Schedule F agree with their Schedule A.",
};

/** The snapshot's stage-naming column: the edition, then the header its forms print. */
const spendingColumn = (f: Forms) => `${f.prefix}: BUDGETED EXPENDITURES/EXPENSES ${f.fiscalYear}`;
/** Schedule C's budget-year column, named with its edition (./aliases.ts matches it). */
const revenueColumn = (f: Forms) => `${f.prefix}, Schedule C: ESTIMATED REVENUES ${f.fiscalYear}`;

function editionNotes(f: Forms): string[] {
  const notes: string[] = [];
  if (f.edition === "recommended")
    notes.push(
      "The City Manager's Recommended Budget, as the official budget forms attached to the recommendation print it: the proposal before the Mayor and Council act.",
    );
  if (f.edition === "tentative")
    notes.push(
      `Arizona's tentative budget (A.R.S. § 42-17101), adopted by Resolution No. ${f.resolution} of the Mayor and Council: an intermediate legal stage that sets the most the final budget may spend. Recorded as a proposed-side snapshot, never as the adopted budget; its stage rests on an alias awaiting the budgets lead's review (pipeline/budgets/az-tucson/aliases.ts).`,
    );
  if (f.edition === "final")
    notes.push(
      `The final budget, adopted by Resolution No. ${f.resolution} at the special meeting A.R.S. § 42-17105 requires; read from the schedules attached to the resolution on the Mayor and Council's agenda (the City's posted copy of the resolution is a scan with no text layer).`,
    );
  if (f.fiscalYear === 2027 && f.edition === "tentative")
    notes.push(
      'Schedule A of these tentative forms carries a leftover heading, "Exhibit 1 to Attachment A", from the recommendation; its figures are not the recommendation\'s (General Fund $767,557,297 against the recommended $766,711,577) and every schedule is the one attached to Resolution No. 24123.',
    );
  if (f.fiscalYear === 2026 && f.edition === "tentative")
    notes.push(
      'The Budget Division\'s page links this same file (state_forms__schedules_a_through_g.pdf) as "Adopted FY 2026 Budget Resolution and State Budget Forms", but every schedule in it is headed Resolution No. 23918, the tentative budget; it is recorded only as the tentative budget. The final budget is Resolution No. 23934.',
    );
  if (f.fiscalYear === 2024 && f.edition !== "recommended")
    notes.push(
      'The FY 2024 forms print no resolution number; the edition comes from the agenda item they are attached to (Attachment F, "FY 23/24 Tentative Budget State Forms", and "Schedules A-G to Resolution 23629" under "Final Budget Adoption for Fiscal Year 2023/24").',
    );
  if (f.fiscalYear === 2024 && f.edition === "recommended")
    notes.push(
      "The FY 2024 recommendation's forms include no Schedule A; its totals are Schedule E's.",
    );
  notes.push(
    "Positions are Schedule G's full-time equivalents; the forms print no positions by department.",
  );
  return notes;
}

function snapshot(ctx: PlaceContext, f: Forms): BudgetSnapshot {
  const fy = f.fiscalYear;
  const spending = spendingColumn(f);
  const printed = `BUDGETED EXPENDITURES/EXPENSES ${fy}`;
  const tables: BudgetTable[] = [];
  const totals: BudgetTotal[] = [];

  const byFundType = fundTypeTable(ctx, f, "E", {
    id: "spending-by-fund-type",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: "all-budgeted-funds",
    precision: 1,
    title: "Schedule E, Expenditures/Expenses by Fund: fund-type totals",
    column: printed,
  });
  const skipF = SCHEDULE_F_LEFT_OUT[f.id];
  const byDepartment = skipF
    ? null
    : departmentTotals(ctx, f, {
        id: "spending-by-department",
        measure: "spending",
        scope: "all_funds",
        dimension: "department",
        basisKey: "all-budgeted-funds",
        precision: 1,
        title: "Schedule F, Expenditures/Expenses by Department: department totals",
        column: printed,
      });
  const generalByDepartment = generalFundDepartments(ctx, f, {
    id: "general-fund-by-department",
    measure: "spending",
    scope: "general_fund",
    dimension: "department",
    basisKey: "general-fund",
    precision: 1,
    title: "Schedule E, Expenditures/Expenses by Fund: General Fund",
    column: printed,
  });
  tables.push(byFundType, ...(byDepartment ? [byDepartment] : []), generalByDepartment);

  const a = scheduleATotals(ctx, f, (fund) => fund);
  if (a) {
    totals.push(total("spending", "all_funds", "all-budgeted-funds", BASIS.allSpending, a.all));
    totals.push(
      total("spending", "general_fund", "general-fund", BASIS.generalSpending, a.general),
    );
  } else {
    totals.push(totalOf(byFundType, BASIS.allSpending));
    totals.push(totalOf(generalByDepartment, BASIS.generalSpending));
  }

  const revenue = revenueColumn(f);
  const revenueByFundType = fundTypeTable(ctx, f, "C", {
    id: "revenue-by-fund-type",
    measure: "revenue",
    scope: "all_funds",
    dimension: "fund",
    basisKey: "revenue-other-than-property-taxes",
    precision: 1,
    title:
      "Budgeted revenue estimate (Schedule C, Revenues Other Than Property Taxes: fund-type totals)",
    column: revenue,
  });
  const generalRevenue = generalFundSources(ctx, f, {
    id: "general-fund-revenue-by-source",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: "general-fund-revenue-other-than-property-taxes",
    precision: 1,
    title:
      "Budgeted revenue estimate (Schedule C, Revenues Other Than Property Taxes: General Fund)",
    column: revenue,
  });
  tables.push(revenueByFundType, generalRevenue);
  totals.push(totalOf(revenueByFundType, BASIS.allRevenue));
  totals.push(totalOf(generalRevenue, BASIS.generalRevenue));

  const fte = positionsByFundType(ctx, f, {
    id: "positions-by-fund-type",
    measure: "positions",
    scope: "all_funds",
    dimension: "fund",
    basisKey: "all-funds-fte",
    precision: 0.01,
    title: SCHEDULE_G,
    column: `Full-Time Equivalent (FTE) ${fy}`,
  });
  tables.push(fte);
  totals.push(totalOf(fte, BASIS.allPositions));
  const generalFte = fte.lines.find((l) => l.name === "General Fund");
  if (!generalFte) throw new Error(`${f.id}: no General Fund FTE`);
  totals.push(
    total("positions", "general_fund", "general-fund-fte", BASIS.generalPositions, {
      amount: generalFte.amount,
      receipt: generalFte.receipt,
    }),
  );

  const stage = EDITION_STAGE[f.edition];
  return {
    id: `fy${fy}-${f.edition === "final" ? "adopted" : f.edition}`,
    fiscalYear: fy,
    stage,
    stageLabel: EDITION_LABEL[f.edition],
    role: "budget_year",
    columnLabel: spending,
    totals,
    tables,
    notes: [...editionNotes(f), ...(skipF ? [skipF] : [])],
  };
}

function total(
  measure: BudgetTotal["measure"],
  scope: BudgetTotal["scope"],
  basisKey: string,
  basis: string,
  value: BudgetValue,
): BudgetTotal {
  return { measure, scope, basisKey, basis, value };
}

// ---- dates ----

const held = "held" as const;
const scheduled = "scheduled" as const;

function events(ctx: PlaceContext, fy: number): BudgetEvent[] {
  const e = (event: Parameters<typeof quotedEvent>[1]) => quotedEvent(ctx, event);
  const html = (doc: string, quote: string) => ({
    doc,
    page: null,
    pageLabel: "web page",
    table: "Page text",
    row: null,
    column: null,
    quote,
  });
  const agendaCite = (doc: string, quote: string) => ({
    ...html(doc, quote),
    pageLabel: "agenda",
    table: "Meeting contents",
  });
  const start: BudgetEvent = e({
    kind: "fiscal_year_start",
    date: `${fy - 1}-07-01`,
    label: `Fiscal year ${fy - 1}/${String(fy).slice(2)} begins`,
    status: held,
    receipt: html(
      "page-budget",
      "Both the City of Tucson's fiscal year and budget year run from July 1 through June 30.",
    ),
  });
  switch (fy) {
    case 2027:
      return [
        e({
          kind: "proposed_released",
          date: "2026-04-21",
          label: "City Manager presents the FY27 Recommended Budget",
          status: held,
          receipt: html(
            "page-fy2027-recommended",
            "On April 21, 2026, the City Manager presented to the Mayor and Council the FY27 Recommended Budget.",
          ),
        }),
        e({
          kind: "hearing",
          date: "2026-05-05",
          label: "Public hearing on the FY27 Recommended Budget",
          status: scheduled,
          receipt: html(
            "page-fy2027-hearing-recommended",
            "Public Hearing: FY27 Recommended Budget When Tuesday, May 05, 2026",
          ),
        }),
        e({
          kind: "floor_vote",
          date: "2026-05-19",
          label: "Mayor and Council approve the tentative budget (Resolution No. 24123)",
          status: held,
          receipt: html(
            "page-fy2027-tentative",
            "On May 19, the Mayor and Council approved the Tentative Budget and Tax Levy.",
          ),
        }),
        e({
          kind: "hearing",
          date: "2026-06-09",
          label: "Public hearing on the budget as tentatively adopted",
          status: scheduled,
          receipt: html(
            "page-fy2027-hearing-tentative",
            "Public Hearing: FY27 Budget as Tentatively Adopted on May 19, 2026 When Tuesday, June 09, 2026",
          ),
        }),
        e({
          kind: "adopted",
          date: "2026-06-09",
          label: "Mayor and Council adopt the FY27 final budget (Resolution No. 24129)",
          status: held,
          receipt: html(
            "page-fy2027-final",
            "On June 9, 2026, the Mayor and Council adopted the FY27 Budget.",
          ),
        }),
        start,
      ];
    case 2026:
      return [
        e({
          kind: "proposed_released",
          date: "2025-04-22",
          label: "City Manager submits the FY26 Recommended Budget",
          status: held,
          receipt: html(
            "page-fy2026-recommended",
            "The Recommended Budget for FY25-26 was submitted to the Mayor and Council on April 22, 2025.",
          ),
        }),
        e({
          kind: "floor_vote",
          date: "2025-05-20",
          label: "Mayor and Council approve the tentative budget (Resolution No. 23918)",
          status: held,
          receipt: html(
            "page-fy2026-tentative",
            "On May 20, 2025, with a roll call vote of 6-0, Resolution 23918 was passed.",
          ),
        }),
        e({
          kind: "adopted",
          date: "2025-06-03",
          label: "Mayor and Council adopt the FY26 final budget (Resolution No. 23934)",
          status: held,
          receipt: html(
            "page-fy2026-final",
            "On June 3, 2025 the Mayor and Council adopted the FY25/26 Budget.",
          ),
        }),
        start,
      ];
    case 2025:
      return [
        e({
          kind: "floor_vote",
          date: "2024-05-21",
          label:
            "Tentative budget on the Mayor and Council's agenda for May 21, 2024 (Resolution No. 23762)",
          status: scheduled,
          receipt: agendaCite(
            "agenda-fy2025-tentative",
            "Finance: Tentative Budget Adoption for Fiscal Year (FY) 2024/2025 (City Wide)",
          ),
        }),
        e({
          kind: "adopted",
          date: "2024-06-04",
          label:
            "Final budget on the special meeting's agenda for June 4, 2024 (Resolution No. 23773)",
          status: scheduled,
          receipt: agendaCite(
            "agenda-fy2025-final",
            "REGULAR SPECIAL MEETING 6/4/2024 5:30:00 PM Meeting Contents 1. ROLL CALL a. Roll Call 2. Special Meeting of the Mayor and Council Required by A.R.S. § 42-17105(A) - Adoption of Fiscal Year 2024/25 Budget",
          ),
        }),
        start,
      ];
    case 2024:
      return [
        e({
          kind: "proposed_released",
          date: "2023-04-18",
          label: "City Manager's memorandum presenting the FY 23/24 Recommended Budget",
          status: held,
          receipt: {
            doc: "fy2024-recommended",
            page: 1,
            pageLabel: "memorandum, page 1",
            table: "Memorandum heading",
            row: null,
            column: null,
            quote: "Date: April 18, 2023",
          },
        }),
        e({
          kind: "hearing",
          date: "2023-05-23",
          label:
            "Public hearing on the recommended and tentative budget, on the Mayor and Council's agenda for May 23, 2023",
          status: scheduled,
          receipt: agendaCite(
            "agenda-fy2024-tentative",
            "Public Hearing: Continuation on Public Comments Regarding the Presented City Manager's Recommended Budget and Upcoming Tentative Budget for Fiscal Year 2023/2024",
          ),
        }),
        e({
          kind: "floor_vote",
          date: "2023-05-23",
          label:
            "Tentative budget on the Mayor and Council's agenda for May 23, 2023 (Resolution No. 23601)",
          status: scheduled,
          receipt: agendaCite(
            "agenda-fy2024-tentative",
            "Finance: Tentative Adoption of the Fiscal Year 2023/24 Budget (City Wide)",
          ),
        }),
        e({
          kind: "adopted",
          date: "2023-06-06",
          label:
            "Final budget on the special meeting's agenda for June 6, 2023 (Resolution No. 23629)",
          status: scheduled,
          receipt: agendaCite(
            "agenda-fy2024-final",
            "REGULAR SPECIAL MEETING 6/6/2023 5:30:00 PM Meeting Contents 1. REGULAR SPECIAL MEETING 2. Finance: Final Budget Adoption for Fiscal Year 2023/24",
          ),
        }),
        start,
      ];
    case 2023:
      return [
        e({
          kind: "hearing",
          date: "2022-05-19",
          label:
            "Public hearing on the recommended budget, on the Mayor and Council's agenda for May 19, 2022",
          status: scheduled,
          receipt: agendaCite(
            "agenda-fy2023-tentative",
            "PUBLIC HEARING: City of Tucson Recommended Annual Budget for Fiscal Year 2023",
          ),
        }),
        e({
          kind: "floor_vote",
          date: "2022-05-19",
          label:
            'Tentative budget on the Mayor and Council\'s agenda for May 19, 2022 (Resolution No. 23456; the agenda misnames it "the Fiscal Year 2022 Budget")',
          status: scheduled,
          receipt: agendaCite(
            "agenda-fy2023-tentative",
            "Finance: Tentative Adoption of the Fiscal Year 2022 Budget",
          ),
        }),
        e({
          kind: "adopted",
          date: "2022-06-07",
          label:
            "Final budget on the special meeting's agenda for June 7, 2022 (Resolution No. 23457)",
          status: scheduled,
          receipt: agendaCite(
            "agenda-fy2023-final",
            "REGULAR SPECIAL MEETING 6/7/2022 5:30:00 PM Meeting Contents 1. REGULAR SPECIAL MEETING 2. Finance: Final Budget Adoption for Fiscal Year 2022/23",
          ),
        }),
        start,
      ];
    default:
      return [start];
  }
}

function cycle(ctx: PlaceContext, fy: number): CycleDraft {
  const snapshots: BudgetSnapshot[] = [];
  const missing: string[] = [];
  for (const edition of EDITIONS) {
    const f = formsFor(fy, edition);
    if (f) snapshots.push(snapshot(ctx, f));
    else missing.push(edition);
  }
  const notes = [
    "Read from Arizona's official budget forms (Schedules A to G) for each edition: the City Manager's Recommended Budget, the tentative budget and the final budget. The stage comes from the edition, never from a column heading.",
    "Spending is budgeted expenditures/expenses, an annual spending limit under the state's budget law; revenue is the budgeted estimate of revenues other than property taxes (Schedule C).",
  ];
  if (missing.includes("recommended"))
    notes.push(
      fy === 2025
        ? "No recommended snapshot: the FY 2025 recommended budget memorandum on the Mayor and Council's agenda (April 25, 2024) is a scan with no text layer."
        : "No recommended snapshot: the FY 2023 recommended budget's forms were not found on the City's site or its agenda system.",
    );
  if (fy <= 2025)
    notes.push(
      "Dates come from the Mayor and Council's agendas, so they are recorded as scheduled; the agendas do not say what happened at the meetings.",
    );
  return {
    cycle: `fy${fy}`,
    cycleLabel: `Fiscal year ${fy - 1}/${String(fy).slice(2)} (July 1, ${fy - 1} to June 30, ${fy})`,
    cadence: "annual",
    events: events(ctx, fy),
    snapshots,
    notes,
  };
}

/** Schedule G's title, as the positions table records it. */
const SCHEDULE_G =
  "Schedule G, Full-Time Employees and Personnel Compensation: Full-Time Equivalent (FTE)";

/**
 * Schedule G of the FY 2024 editions and the FY 2023 tentative budget: pdfplumber splits the first digit of some FTE totals from the
 * rest ("4 56.02" for 456.02, "8 85.25", "2 9.40"), so those rows are confirmed by the exact
 * pdftotext -raw re-read of the same row (lib/alternate-reading.ts).
 */
const ALTERNATES: PlaceBudgetSpec["secondReadingAlternates"] = [
  "fy2024-final",
  "fy2024-tentative",
  "fy2024-recommended",
  "fy2023-tentative",
].map((doc) => ({
  doc,
  table: SCHEDULE_G,
  method: "pdftotext-raw" as const,
  reason:
    'pdfplumber splits the first digit of some FTE totals from the rest ("4 56.02" for 456.02); pdftotext -raw prints the rows whole',
}));

export const TUCSON: PlaceBudgetSpec = {
  placeId: "0477000",
  placeName: "Tucson",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  secondReadingAlternates: ALTERNATES,
  cycles: (ctx) => YEARS.map((fy) => cycle(ctx, fy)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "The budget is a spending limit set before the year; Census counts what was spent. The City's own estimate of FY 2024 actual expenditures/expenses, all funds, is $1,976,088,823 (FY 2025 final budget forms, Schedule A line 2), against the $2,215,116,165 budgeted.",
          "Tucson Water and the City's other enterprise funds (environmental services, golf, public housing) are in the budget ($410,988,300 of enterprise funds in FY 2024); Census counts utility spending outside general expenditure.",
          "The Tucson Supplemental Retirement System is a fiduciary fund in the budget ($95,742,300); Census counts pension trusts as insurance trust spending, outside general expenditure.",
          "Internal service funds (health insurance and self-insurance, $119,495,790) are budgeted in full, and the departments that pay them budget the same money again; Census counts each dollar once.",
          "Capital projects funds ($164,485,140) are budgeted in full, including projects that span years and grants the City may not receive; Census counts the year's capital outlay.",
          "Transit (Sun Tran and Sun Link, in the Mass Transit funds) is in the budget; Census treats this City's transit spending as outside the general expenditure it reports here.",
        ],
      },
    ],
    unavailable: null,
  },
};
