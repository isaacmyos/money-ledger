// Burlington, Vermont (city government). Fiscal year July 1 to June 30, named for the year it ends.
// Under Section 157 of the City Charter the Mayor gives the City Council the budget by June 15; the
// Board of Finance reviews it and the Council adopts it by resolution ("Annual Appropriation and
// Budget") before July 1, adopting "the Mayor's Budget" with the changes the resolution lists.
//
// What is read: the General Fund "Budget Worksheet Report" the Clerk/Treasurer's Office posts with
// each year's budget (./worksheet.ts): the department total rows of its expense and revenue
// sections and the section totals. Each year's posted worksheet is the Mayor's budget as delivered
// to the Council in June (the Mayor's memo calls it the proposed budget), so it is the proposed
// snapshot; the City posts no adopted edition, except for fiscal year 2021 ("FY 21 GF approved by
// Council"), read as the adopted snapshot. Fiscal year 2027's city-wide budgeted FTE are read too.
//
// The stage comes from the edition, never from a column header: the worksheets head the budget year
// "2027 Mayors Recommended", "2026 Department Requested", "2023 Mayor's Budget" and so on, and the
// fiscal year 2021 Council edition still heads it "2021 Mayors Recommended" (see ./aliases.ts).
//
// Not read (see the notes): fiscal year 2024 (its worksheet prints cents), all funds (only the
// General Fund is posted as one report; the other funds are separate department files with no
// consolidated total after fiscal year 2022), and every year's adopted budget but 2021's.
import type { BudgetEvent, BudgetSnapshot, BudgetStage } from "../../../schema/budgets.ts";
import { printedFigure, quotedEvent, totalOf } from "../lib/build.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { DOCUMENTS, FTES_2027, memoFor, worksheetFor } from "./documents.ts";
import { worksheetTables, type WorksheetLayout, type WorksheetSpec } from "./worksheet.ts";

export { DOCUMENTS };

interface YearRead {
  fiscalYear: number;
  stage: BudgetStage;
  layout: WorksheetLayout;
  column: number;
  columnLabel: string;
  header: RegExp;
  editionMark?: RegExp;
  report: string;
  stageLabel: string;
  notes: string[];
}

const MUNIS = "Budget Worksheet Report";

const READS: YearRead[] = [
  {
    fiscalYear: 2027,
    stage: "proposed",
    layout: "munis",
    column: 0,
    columnLabel: "2027 Mayors Recommended",
    header:
      /2027 Mayors\s+2026 Amended\s*\n\s*Account\s+Account Description\s+Recommended\s+Budget/,
    report: `${MUNIS}, Budget Year 2027`,
    stageLabel: "Mayor's Recommended Budget (as presented to the City Council on June 15, 2026)",
    notes: [
      'The posted documents are the Mayor\'s final budget as presented to the City Council on June 15, 2026 (the Mayor\'s memo: "Proposed Fiscal Year 2027 Budget"; the City\'s page heads them "Budget Documents (DRAFT)"). The memo says changes negotiated with the Council\'s caucuses after the May 18 presentation "are incorporated into this final budget". The May 18, 2026 version presented to the Board of Finance is not posted.',
      'The memo gives the General Fund as "$112.6M"; the worksheet\'s expense and revenue totals are $112,708,523 each.',
    ],
  },
  {
    fiscalYear: 2026,
    stage: "proposed",
    layout: "munis",
    column: 0,
    columnLabel: "2026 Department Requested",
    header:
      /2026 Department\s+2025 Amended\s*\n\s*Account\s+Account Description\s+Requested\s+Budget/,
    report: `${MUNIS}, Budget Year 2026`,
    stageLabel: "Mayor's final proposed budget (as presented to the City Council on June 25, 2025)",
    notes: [
      'The worksheet heads its budget year "2026 Department Requested", the name of a version in the City\'s budget system, but the document is the one posted with the Mayor\'s memo of June 25, 2025 ("Proposed Fiscal Year 2026 Budget", "this final budget proposal for FY26") and was printed on June 24, 2025, before the Council\'s final action. The stage comes from that edition, not the header.',
    ],
  },
  {
    fiscalYear: 2025,
    stage: "proposed",
    layout: "munis",
    column: 0,
    columnLabel: "2025 Department Requested",
    header:
      /2025 Department\s+2024 Amended\s*\n\s*Account\s+Account Description\s+Requested\s+Budget/,
    report: `${MUNIS}, Budget Year 2025`,
    stageLabel: "Mayor's proposed budget (as presented to the City Council on June 24, 2024)",
    notes: [
      'The worksheet heads its budget year "2025 Department Requested", the name of a version in the City\'s budget system, but the document is the one posted with the Mayor\'s memo of June 24, 2024 ("Proposed Fiscal Year 2025 Budget") and was made on June 20, 2024. The stage comes from that edition, not the header.',
    ],
  },
  {
    fiscalYear: 2023,
    stage: "proposed",
    layout: "excel",
    column: 5,
    columnLabel: "Mayor's Proposed Budget for Fiscal Year 2023: 2023 Mayor's Budget",
    header: /2022 Amended Budget\s+2023 Mayor['’]s Budget\s+FY23 minus FY22/,
    report: "FY23 Budget Worksheet (GF)",
    stageLabel: "Mayor's proposed budget (as presented to the City Council on June 23, 2022)",
    notes: [
      'The worksheet is posted with the Mayor\'s memo of June 23, 2022 ("Herein is the Mayor\'s proposed budget for Fiscal Year 2023"). Its budget-year column, "2023 Mayor\'s Budget", names no stage; the stage comes from the edition, and the column is recorded with the edition in front ("Mayor\'s Proposed Budget for Fiscal Year 2023: 2023 Mayor\'s Budget").',
    ],
  },
  {
    fiscalYear: 2022,
    stage: "proposed",
    layout: "excel",
    column: 5,
    columnLabel: "2022 Mayors Recommended",
    header: /2022 Mayors\s*\n.*2021 Adopted Budget\s+Recommended\s+FY22 minus FY21/,
    report: MUNIS,
    stageLabel:
      "Mayor's proposed budget (presented to the City Council on June 11, 2021; worksheet version 2)",
    notes: [
      'The City posts the worksheet as "4. General Fund Budget -v2", made on June 25, 2021, two weeks after the Mayor\'s memo ("Fiscal Year 2022 Proposed Budget", June 11, 2021); it heads its budget year "2022 Mayors Recommended". It is recorded as the proposal; the Council\'s adopted edition is not posted.',
    ],
  },
  {
    fiscalYear: 2021,
    stage: "proposed",
    layout: "excel",
    column: 4,
    columnLabel: "2021 Mayors Recommended",
    header: /2021 Mayors\s*\n.*2020 Adopted Budget\s+Recommended\s+FY 21 minus FY 20/,
    editionMark: /Complete General Fund Budget/,
    report: MUNIS,
    stageLabel: "Mayor's Proposed Budget (as presented to the City Council on June 29, 2020)",
    notes: [
      'Every page of the worksheet is footed "Complete General Fund Budget" and dated June 26, 2020; the Mayor\'s memo of June 29, 2020 presents it ("Herein is the Mayor\'s Proposed Budget for Fiscal Year 2021").',
    ],
  },
  {
    fiscalYear: 2021,
    stage: "adopted",
    layout: "excel",
    column: 4,
    columnLabel: "Total GF as Approved by Council: 2021 Mayors Recommended",
    header: /2021 Mayors\s*\n.*2020 Adopted Budget\s+Recommended\s+FY 21 minus FY 20/,
    editionMark: /Approved by Council/,
    report: `${MUNIS} (Total GF as Approved by Council)`,
    stageLabel: "General Fund budget as approved by the City Council",
    notes: [
      'The City posts this edition as "FY 21 GF approved by Council"; every page is footed "Total GF as Approved by Council" and dated July 7, 2020. It kept the proposal\'s column header, "2021 Mayors Recommended", so the column is recorded with the edition in front ("Total GF as Approved by Council: 2021 Mayors Recommended") and read as adopted through an alias submitted for the budgets lead\'s review.',
      "It is not the proposal under another name: its expense totals $77,977,860, $9,000 less than the proposal's $77,986,860, all of it in Police ($17,057,451 against $17,066,451); every other department total is the same. Its revenue total stayed at the proposal's $77,986,860, so the approved General Fund prints $9,000 more revenue than expense.",
    ],
  },
];

const BASIS = {
  spending:
    "General Fund expense (the worksheet's EXPENSE section total), including transfers out to other funds, debt service and the General Fund's share of capital; the General Fund only",
  revenue:
    "General Fund revenue (the worksheet's REVENUE section total), including property taxes, transfers in from other funds and any use of fund balance the budget plans; the General Fund only",
};

const keyFor = (y: YearRead) => `general-fund-worksheet-${y.stage}`;

function snapshot(ctx: PlaceContext, y: YearRead): BudgetSnapshot {
  const doc = worksheetFor(y.fiscalYear, y.stage);
  const spec: WorksheetSpec = {
    doc: doc.id,
    layout: y.layout,
    column: y.column,
    columnLabel: y.columnLabel,
    header: y.header,
    ...(y.editionMark ? { editionMark: y.editionMark } : {}),
    basisKey: keyFor(y),
    report: y.report,
  };
  const { spending, revenue } = worksheetTables(ctx, spec);
  const totals = [totalOf(spending, BASIS.spending), totalOf(revenue, BASIS.revenue)];
  const notes = [
    ...y.notes,
    "General Fund only. The worksheet prints no summary table: the department lines are its department total rows, each cited on its page, and the totals are its EXPENSE and REVENUE section totals. Departments printing $0 for the year are left out.",
  ];
  if (y.fiscalYear === 2027 && y.stage === "proposed") {
    const cite = {
      doc: FTES_2027.id,
      page: 1,
      pageLabel: "PDF page 1",
      table: "City-Wide Full Time Equivalent (FTE) Budgeted Positions",
      column: "FY27",
    };
    totals.push(
      {
        measure: "positions",
        scope: "general_fund",
        basisKey: "budgeted-fte",
        basis: "General Fund budgeted full-time-equivalent positions",
        value: printedFigure(ctx, {
          ...cite,
          row: "General Fund - Grand Total",
          match: /^\s*General Fund - Grand Total\s+[\d.]+\s*$/,
        }),
      },
      {
        measure: "positions",
        scope: "all_funds",
        basisKey: "budgeted-fte",
        basis:
          "City-wide budgeted full-time-equivalent positions: the General Fund, the special revenue funds (Church Street Marketplace, Traffic, Parking Facilities, Community and Economic Development Office) and the enterprise funds (Burlington Electric Department, Burlington International Airport, Water Resources)",
        value: printedFigure(ctx, {
          ...cite,
          row: "CITY-WIDE GRAND TOTAL",
          match: /^\s*CITY-WIDE GRAND TOTAL\s+[\d.]+\s*$/,
        }),
      },
    );
    notes.push(
      'Positions are the city-wide FTE list posted with the budget ("5 - Budgeted FTEs City Wide"), column "FY27"; that header names no stage, and the stage comes from the edition. Only its General Fund and city-wide totals are recorded.',
    );
  }
  return {
    id: `fy${y.fiscalYear}-${y.stage}`,
    fiscalYear: y.fiscalYear,
    stage: y.stage,
    stageLabel: y.stageLabel,
    role: "budget_year",
    columnLabel: y.columnLabel,
    totals,
    tables: [spending, revenue],
    notes,
  };
}

const memoCite = (fiscalYear: number, page: number, quote: string) => ({
  doc: memoFor(fiscalYear).id,
  page,
  pageLabel: `PDF page ${page} of the Mayor's memo`,
  table: "Mayor's budget memo",
  row: null,
  column: null,
  quote,
});

const EVENTS: Record<number, (ctx: PlaceContext) => BudgetEvent[]> = {
  2027: (ctx) => [
    quotedEvent(ctx, {
      kind: "proposed_released",
      date: "2026-05-18",
      label:
        "Mayor and Chief Administrative Officer present the proposed FY27 budget to the Board of Finance",
      status: "held",
      receipt: memoCite(
        2027,
        2,
        "On May 18th, CAO Schad and I presented my proposed FY27 budget to the Board of Finance.",
      ),
    }),
    quotedEvent(ctx, {
      kind: "proposed_filed",
      date: "2026-06-15",
      label: "Mayor's final proposed FY27 budget delivered to the City Council",
      status: "held",
      receipt: memoCite(2027, 1, "Date: June 15, 2026 Re: Proposed Fiscal Year 2027 Budget"),
    }),
  ],
  2026: (ctx) => [
    quotedEvent(ctx, {
      kind: "proposed_released",
      date: "2025-06-02",
      label: "Mayor presents the FY26 budget to the Board of Finance and the City Council",
      status: "held",
      receipt: memoCite(
        2026,
        3,
        "on June 2, I presented my FY26 budget to Board of Finance and City Council",
      ),
    }),
    quotedEvent(ctx, {
      kind: "proposed_filed",
      date: "2025-06-25",
      label: "Mayor's final proposed FY26 budget delivered to the City Council",
      status: "held",
      receipt: memoCite(2026, 1, "Date: June 25, 2025 Re: Proposed Fiscal Year 2026 Budget"),
    }),
  ],
  2025: (ctx) => [
    quotedEvent(ctx, {
      kind: "proposed_released",
      date: "2024-06-10",
      label: "Mayor presents the FY25 budget, with updated figures, to the City Council",
      status: "held",
      receipt: memoCite(
        2025,
        2,
        "on June 10th, I presented the budget with updated information to the City Council",
      ),
    }),
    quotedEvent(ctx, {
      kind: "proposed_filed",
      date: "2024-06-24",
      label: "Mayor's proposed FY25 budget delivered to the City Council",
      status: "held",
      receipt: memoCite(2025, 1, "Date: June 24, 2024 Re: Proposed Fiscal Year 2025 Budget"),
    }),
  ],
  2023: (ctx) => [
    quotedEvent(ctx, {
      kind: "proposed_filed",
      date: "2022-06-23",
      label: "Mayor's proposed FY23 budget delivered to the City Council",
      status: "held",
      receipt: memoCite(2023, 1, "Date: June 23, 2022 Re: Fiscal Year 2023 Budget Memo"),
    }),
  ],
  2022: (ctx) => [
    quotedEvent(ctx, {
      kind: "proposed_filed",
      date: "2021-06-11",
      label: "Mayor's proposed FY22 budget delivered to the City Council",
      status: "held",
      receipt: memoCite(2022, 1, "Date: June 11, 2021 Re: Fiscal Year 2022 Proposed Budget"),
    }),
  ],
  2021: (ctx) => [
    quotedEvent(ctx, {
      kind: "proposed_filed",
      date: "2020-06-29",
      label: "Mayor's proposed FY21 budget delivered to the City Council",
      status: "held",
      receipt: memoCite(2021, 1, "DATE: June 29, 2020 RE: Fiscal Year 2021 Proposed Budget"),
    }),
  ],
};

/**
 * The lead's ruling on the alias: the Council-approved worksheet counts as adopted only because its
 * figures differ from the proposal's somewhere (and its footer says "Approved by Council", which
 * the reader requires on every page). A copy of the proposal under another name stops the place.
 */
function requireDistinctEdition(snapshots: BudgetSnapshot[]): void {
  const proposed = snapshots.find((s) => s.stage === "proposed");
  const adopted = snapshots.find((s) => s.stage === "adopted");
  if (!proposed || !adopted) throw new Error("the 2021 cycle needs both editions");
  const figures = (s: BudgetSnapshot) =>
    JSON.stringify(
      s.tables.map((t) => [t.id, t.total.amount, t.lines.map((l) => [l.key, l.amount])]),
    );
  if (figures(proposed) === figures(adopted))
    throw new Error(
      `${adopted.id}: the Council-approved worksheet prints the proposal's figures; it may be only the recommendation`,
    );
}

function monthWords(fiscalYear: number): string {
  return `Fiscal year ${fiscalYear} (July 1, ${fiscalYear - 1} to June 30, ${fiscalYear})`;
}

function cycle(ctx: PlaceContext, fiscalYear: number): CycleDraft {
  const reads = READS.filter((r) => r.fiscalYear === fiscalYear);
  const adopted = reads.some((r) => r.stage === "adopted");
  const notes = [
    adopted
      ? "The Council's adoption date is not recorded: neither the approved worksheet nor the Mayor's memo dates it, and the appropriation resolution for the year is not posted as text."
      : `The City Council's adopted budget for fiscal year ${fiscalYear} is not recorded. The Council adopts "the Mayor's Budget" by resolution with the changes the resolution lists, and the City posts no adopted worksheet or book for the year; the adopted figures are printed nowhere the pipeline can read, and they are not derived here.`,
    "Dates are from the Mayor's memo. The Council's vote on the appropriation resolution is not dated in any document read, so no adoption event is recorded.",
  ];
  if (fiscalYear === 2025)
    notes.push(
      'Fiscal year 2024 has no cycle: its General Fund worksheet ("2024 Department Requested") prints cents in its Public Works department totals and in both section totals ($101,075,483.73 of expense, $101,079,367.94 of revenue), and the checks take whole dollars only.',
    );
  const snapshots = reads.map((r) => snapshot(ctx, r));
  if (adopted) requireDistinctEdition(snapshots);
  return {
    cycle: `fy${fiscalYear}`,
    cycleLabel: monthWords(fiscalYear),
    cadence: "annual",
    events: EVENTS[fiscalYear]?.(ctx) ?? [],
    snapshots,
    notes,
  };
}

export const BURLINGTON: PlaceBudgetSpec = {
  placeId: "5010675",
  placeName: "Burlington",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  secondReadingFingerprint: true,
  cycles: (ctx) => [2027, 2026, 2025, 2023, 2022, 2021].map((fy) => cycle(ctx, fy)),
  census: {
    comparisons: [],
    unavailable:
      "Census's latest year for Burlington is fiscal year 2024, and no adopted all-funds budget for it can be read: the City posts the Mayor's proposed General Fund worksheet each year and no adopted edition (only fiscal year 2021 has one), its fiscal year 2024 worksheet prints cents, and the other funds (Burlington Electric Department, the Airport, Water Resources, Church Street Marketplace and others) are posted as separate department files with no consolidated total.",
  },
};
