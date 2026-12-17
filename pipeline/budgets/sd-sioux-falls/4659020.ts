// City of Sioux Falls, South Dakota (4659020): budgets from the City's budget books on
// www.siouxfalls.gov and the City Council's minutes (see ./documents.ts for the URLs and the
// robots.txt reading). The fiscal year is the calendar year.
//
// Each year the Mayor presents a recommended (proposed) budget at a special Council meeting in
// late July; departments present it at budget hearings in August; the Council holds a public
// hearing on the budget resolution in early September and adopts it, with any amendments, a week
// later, together with the appropriation ordinance's second reading.
//
// Stage comes from each book's edition, never from a column heading: the books head the budget
// year's column "2025 Budget", "FY 2026 Budget" or "FY 2027 Budgeted", which names no stage. Every
// book read is the edition the City posts after adoption (see ./documents.ts and the notes below);
// it is read as the adopted budget. The Mayor's proposed books are not posted. For 2027 the
// proposal's totals are derived from the adopted book and the amendments the Council made on
// September 8, 2026, as its minutes print them (all funds and the General Fund only).
//
// Revenue tables are budgeted revenue estimates, labeled "Budgeted revenue estimate (<table>)" per
// the lead's ruling (docs/budgets-requests.md).
import type {
  BudgetCite,
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { figureValue } from "../lib/layout.ts";
import { quotedEvent, totalOf } from "../lib/build.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { DOCUMENTS, MINUTES, bookFor, type Minutes } from "./documents.ts";
import { bookTable, type ReadSpec } from "./readers.ts";

const REVENUE = (table: string) => `Budgeted revenue estimate (${table})`;

const BASIS = {
  allSpending:
    "Every City fund in the budget book's total, as the All Funds Breakdown by Category's Total Expenditures prints it: the General Fund, the Sales/Use Tax (capital) Fund, the Entertainment Tax, Housing, Transit, Storm Drainage, 911 Dispatch, TIF and memorial funds, the enterprise funds (power and distribution, parking, landfill, water, water reclamation), the internal service funds (facilities, fleet, health benefits, workers' compensation, technology, risk management) and the pension and trust funds (benefit payments). Transfers between funds are counted in the paying fund and again where the money is spent, and charges between funds (internal service) twice; capital is the budget year's part of the capital program.",
  allRevenue:
    'Budgeted revenue estimate of every City fund, as the All Funds Breakdown by Category totals it: taxes, licenses and permits, intergovernmental revenue, charges, fines, investment income, contributions, miscellaneous, other financing (bond and State Revolving Fund note proceeds) and transfers in. It does not include fund balance used; the book\'s "Use of Fund Balance" (or "Total Revenues Less Expenditures") is the difference from spending.',
  gfSpending:
    "The General Fund's expenditures by department, including its transfers out (to Housing, Transit, Centralized Facilities and others; \"General\" in the 2026 and 2027 books), as the General Fund expenditures by department table's Total Expenditures prints it. Lease and subscription (right-to-use) amounts the 2024 and 2025 books print below that total are not in it.",
  gfRevenue:
    "Budgeted revenue estimate of the General Fund by category (taxes, licenses and permits, intergovernmental, charges, fines, investment income, contributions, miscellaneous, other financing and transfers in), not including the fund balance it uses.",
  positions:
    "Budgeted full-time positions by department, all funds, as the Full-Time Positions by Department table's Total prints it: a count of full-time positions (not FTE; part-time and seasonal positions are not counted). Department groups' subtotals are not lines.",
};

const BASIS_OF: Record<string, string> = {
  "sf-all-funds": BASIS.allSpending,
  "sf-all-funds-revenue": BASIS.allRevenue,
  "sf-general-fund": BASIS.gfSpending,
  "sf-general-fund-revenue": BASIS.gfRevenue,
  "sf-positions": BASIS.positions,
};

/** Where each book prints each table (PDF page index and printed page). */
interface BookLayout {
  kind: "indesign" | "cleargov";
  breakdown: [number, string];
  gfDepartments: [number, string][];
  gfRevenue: [number, string] | null;
  positions: [number, string];
}

const LAYOUT: Record<number, BookLayout> = {
  2027: {
    kind: "cleargov",
    breakdown: [196, "page 196"],
    gfDepartments: [[200, "page 200"]],
    gfRevenue: [199, "page 199"],
    positions: [249, "page 249"],
  },
  2026: {
    kind: "cleargov",
    breakdown: [178, "page 178"],
    gfDepartments: [
      [184, "page 184"],
      [185, "page 185"],
    ],
    gfRevenue: null,
    positions: [235, "page 235"],
  },
  2025: {
    kind: "indesign",
    breakdown: [97, "printed page 97"],
    gfDepartments: [[99, "printed page 99"]],
    gfRevenue: [97, "printed page 97"],
    positions: [167, "printed page 167"],
  },
  2024: {
    kind: "indesign",
    breakdown: [95, "printed page 95"],
    gfDepartments: [[97, "printed page 97"]],
    gfRevenue: [95, "printed page 95"],
    positions: [175, "printed page 175"],
  },
  2023: {
    kind: "indesign",
    breakdown: [89, "printed page 89"],
    gfDepartments: [[91, "printed page 91"]],
    gfRevenue: [89, "printed page 89"],
    positions: [167, "printed page 167"],
  },
  2022: {
    kind: "indesign",
    breakdown: [83, "printed page 83"],
    gfDepartments: [[85, "printed page 85"]],
    gfRevenue: [83, "printed page 83"],
    positions: [159, "printed page 159"],
  },
};

/**
 * The General Fund tables list its transfers out as rows: under a "Transfers Out" heading by the
 * receiving fund in the 2022 to 2025 books, as one row "GENERAL" in the 2026 and 2027 books (equal
 * to the "TRANSFERS" category of the same book's General Fund Expenditures by Category). Named so
 * they are not read as departments; the printed label stays in each line's `original`.
 */
const INDESIGN_TRANSFERS: Readonly<Record<string, string>> = {
  Housing: "Transfer to Housing Fund",
  Transit: "Transfer to Transit Fund",
  "Centralized Facilities": "Transfer to Centralized Facilities Fund",
  "Technology Revolving": "Transfer to Technology Revolving Fund",
};
const CLEARGOV_TRANSFERS: Readonly<Record<string, string>> = {
  General: "General (transfers out)",
};

/** A department group's subtotal row ("Total General Government"), not the table's total. */
const SUBTOTAL = /^Total [A-Za-z]/;
const SUBTOTAL_NOT = (total: string) => new RegExp(`^Total (?!${total}\\b)[A-Za-z]`);

function tables(ctx: PlaceContext, fy: number): BudgetTable[] {
  const book = bookFor(fy);
  const doc = book.id;
  const l = LAYOUT[fy];
  if (!l) throw new Error(`No layout for ${fy}`);
  const span = ([page, pageLabel]: [number, string], start: RegExp) => ({ page, pageLabel, start });
  const out: BudgetTable[] = [];

  if (l.kind === "cleargov") {
    const header = fy === 2027 ? "FY 2027 Budgeted" : `FY ${fy} Budget`;
    const title =
      fy === 2027
        ? "All Funds Revenues and Expense Breakdown by Category"
        : "All Funds Breakdown by Category";
    const start =
      fy === 2027 ? /^Category\s+FY 2027 Budgeted\s+FY 2026 Budget/ : /^Budget\s+Budget$/;
    const common = { counts: [4], pick: 0, wrapped: true } satisfies Partial<ReadSpec>;
    out.push(
      bookTable(
        ctx,
        {
          id: "spending-by-category",
          doc,
          title: `All Funds Summary: ${title} (expenditures)`,
          measure: "spending",
          scope: "all_funds",
          dimension: "category",
          basisKey: "sf-all-funds",
          precision: 1,
          columnLabel: header,
        },
        { ...common, spans: [span(l.breakdown, /^Expenditures$/)], end: /^Total Expenditures$/ },
      ),
      bookTable(
        ctx,
        {
          id: "revenue-by-source",
          doc,
          title: REVENUE(`All Funds Summary: ${title}, revenues`),
          measure: "revenue",
          scope: "all_funds",
          dimension: "source",
          basisKey: "sf-all-funds-revenue",
          precision: 1,
          columnLabel: header,
        },
        {
          ...common,
          spans: [span(l.breakdown, start)],
          end: /^Total Revenues$/,
          skip: /^Revenues$/,
        },
      ),
    );
    const gfStart = fy === 2027 ? /^Budget\s+Budgeted$/ : /^Budget\s+Budget$/;
    out.push(
      bookTable(
        ctx,
        {
          id: "general-fund-by-department",
          doc,
          title: "General Fund Summary: Expenditures by Department",
          measure: "spending",
          scope: "general_fund",
          dimension: "department",
          basisKey: "sf-general-fund",
          precision: 1,
          columnLabel: header,
          aliases: CLEARGOV_TRANSFERS,
        },
        {
          spans: l.gfDepartments.map((p) => span(p, gfStart)),
          end: /^Total Expenditures$/,
          counts: [6],
          pick: 3,
          wrapped: true,
        },
      ),
    );
    if (l.gfRevenue)
      out.push(
        bookTable(
          ctx,
          {
            id: "general-fund-revenue-by-source",
            doc,
            title: REVENUE("General Fund Summary: General Fund Revenues by Category"),
            measure: "revenue",
            scope: "general_fund",
            dimension: "source",
            basisKey: "sf-general-fund-revenue",
            precision: 1,
            columnLabel: header,
          },
          {
            spans: [span(l.gfRevenue, gfStart)],
            end: /^Total Revenues$/,
            counts: [6],
            pick: 3,
            wrapped: true,
          },
        ),
      );
    out.push(
      bookTable(
        ctx,
        {
          id: "positions-by-department",
          doc,
          title: `Full-Time Positions ${fy}: Full-Time Positions by Department`,
          measure: "positions",
          scope: "all_funds",
          dimension: "department",
          basisKey: "sf-positions",
          precision: 0.01,
          columnLabel: `${fy} Budget`,
        },
        {
          spans: [
            span(
              l.positions,
              fy === 2027
                ? /^Positions\s+Positions\s+Positions\s+Positions\*\s+Positions\s+Budget$/
                : /^Full-Time Positions by Department\b/,
            ),
          ],
          end: /^Total$/,
          counts: [1, 2, 3, 4, 5, 6, 7],
          pick: "last",
          skip: SUBTOTAL,
          wrapped: false,
        },
      ),
    );
    return out;
  }

  // InDesign books, 2022 to 2025.
  const common = { counts: [6], wrapped: false } satisfies Partial<ReadSpec>;
  const breakdown = `${fy} All Funds Breakdown by Category`;
  out.push(
    bookTable(
      ctx,
      {
        id: "spending-by-category",
        doc,
        title: `${breakdown} (expenditures)`,
        measure: "spending",
        scope: "all_funds",
        dimension: "category",
        basisKey: "sf-all-funds",
        precision: 1,
        columnLabel: "Total Expenditures",
      },
      {
        ...common,
        pick: 5,
        spans: [span(l.breakdown, /^Expenditures\s+General\b/)],
        end: /^Total Expenditures all Funds$/,
      },
    ),
    bookTable(
      ctx,
      {
        id: "revenue-by-source",
        doc,
        title: REVENUE(`${breakdown}, revenues`),
        measure: "revenue",
        scope: "all_funds",
        dimension: "source",
        basisKey: "sf-all-funds-revenue",
        precision: 1,
        columnLabel: "Total Revenue",
      },
      {
        ...common,
        pick: 5,
        spans: [span(l.breakdown, /^Revenues\s+General\b/)],
        end: /^Total Revenue all Funds$/,
      },
    ),
  );
  if (l.gfRevenue)
    out.push(
      bookTable(
        ctx,
        {
          id: "general-fund-revenue-by-source",
          doc,
          title: REVENUE(`${breakdown}, revenues, General Fund column`),
          measure: "revenue",
          scope: "general_fund",
          dimension: "source",
          basisKey: "sf-general-fund-revenue",
          precision: 1,
          columnLabel: "General",
        },
        {
          ...common,
          pick: 0,
          spans: [span(l.gfRevenue, /^Revenues\s+General\b/)],
          end: /^Total Revenue all Funds$/,
        },
      ),
    );
  out.push(
    bookTable(
      ctx,
      {
        id: "general-fund-by-department",
        doc,
        title: "General Fund (Expenditures by Department Comparison)",
        measure: "spending",
        scope: "general_fund",
        dimension: "department",
        basisKey: "sf-general-fund",
        precision: 1,
        columnLabel: `${fy} Budget`,
        aliases: INDESIGN_TRANSFERS,
      },
      {
        spans: l.gfDepartments.map((p) =>
          span(p, /^Actual\s+Actual\s+Original Budget\s+Budget\s+\$\s+%$/),
        ),
        end: /^Total Expenditures$/,
        counts: [5, 6],
        pick: 3,
        skip: SUBTOTAL_NOT("Expenditures"),
        wrapped: false,
      },
    ),
    bookTable(
      ctx,
      {
        id: "positions-by-department",
        doc,
        title: "Fulltime Positions by Department",
        measure: "positions",
        scope: "all_funds",
        dimension: "department",
        basisKey: "sf-positions",
        precision: 0.01,
        columnLabel: `${fy} Budget`,
      },
      {
        spans: [span(l.positions, /^Fulltime Positions by Department\b/)],
        end: /^Total$/,
        counts: [1, 2, 3, 4, 5, 6, 7],
        pick: "last",
        skip: SUBTOTAL,
        wrapped: false,
      },
    ),
  );
  return out;
}

function adoptedSnapshot(ctx: PlaceContext, fy: number): BudgetSnapshot {
  const book = bookFor(fy);
  const ts = tables(ctx, fy);
  const totals: BudgetTotal[] = [];
  for (const t of ts)
    if (
      !totals.some(
        (x) => x.measure === t.measure && x.scope === t.scope && x.basisKey === t.basisKey,
      )
    ) {
      const basis = BASIS_OF[t.basisKey];
      if (!basis) throw new Error(`No basis for ${t.basisKey}`);
      totals.push(totalOf(t, basis));
    }
  const column =
    LAYOUT[fy]?.kind === "cleargov"
      ? fy === 2027
        ? "FY 2027 Budgeted"
        : `FY ${fy} Budget`
      : `${fy} Budget`;
  return {
    id: `fy${fy}-adopted`,
    fiscalYear: fy,
    stage: "adopted",
    stageLabel: `${fy} Budget as adopted by the City Council`,
    role: "budget_year",
    columnLabel: `${book.title}: ${column}`,
    totals,
    tables: ts,
    notes: [
      `Read from ${book.title}. The book's cover says only "${fy} Budget"; it is the edition the City posts after the Council's adoption (the PDF was made ${book.made}), and the stage is that edition's (see the cycle notes). ${
        LAYOUT[fy]?.kind === "cleargov"
          ? `Every table's budget-year column is headed "${column}" (the positions table's "${fy} Budget").`
          : `The All Funds Breakdown by Category is read in its "Total Expenditures" and "Total Revenue" columns (the sum of the fund groups) and its "General" column; the General Fund and positions tables in "${fy} Budget".`
      }`,
      "The book prints no all-funds table by department: the General Fund is shown by department, and all funds by category. Positions are full-time positions as the book counts them, not FTE.",
    ],
  };
}

/** A dollar amount the minutes print, read from the page text by a pattern with one group. */
function minutesAmount(ctx: PlaceContext, m: Minutes, page: number, pattern: RegExp): number {
  const text = ctx.pageText(m.id, page).replace(/\s+/g, " ");
  const found = [...text.matchAll(new RegExp(pattern.source, "g"))];
  if (found.length !== 1 || !found[0]?.[1])
    throw new Error(`${m.id} p${page}: ${found.length} matches of ${pattern}`);
  const value = figureValue(found[0][1]);
  if (value === null) throw new Error(`${m.id} p${page}: ${pattern} prints a dash`);
  return value;
}

/**
 * The Mayor's 2027 proposal: the adopted figure less the Council's amendments of September 8, 2026
 * (minutes p7): +$3,800,000 to the Highways and Streets sales tax budget (Benson Road, outside
 * contributions), +$175,000 to the General Fund Health Department, -$950,000 to the Entertainment
 * Tax Fund (Sioux Falls Stadium). A fourth motion (-$120,000, Police) failed.
 */
function proposed2027(ctx: PlaceContext, adopted: BudgetSnapshot): BudgetSnapshot {
  const m = MINUTES.adopted2027;
  const page = 7;
  const cite = (row: string): BudgetCite => ({
    doc: m.id,
    page,
    pageLabel: "minutes page 7, item 20",
    table:
      "A Resolution Adopting the Budget for the Fiscal Year Ending December 31, 2027: amendments",
    row,
    column: null,
  });
  const streets = minutesAmount(
    ctx,
    m,
    page,
    /Highways and Streets sales tax budget for the contributions totaling \$([\d,]+)\./,
  );
  const health = minutesAmount(
    ctx,
    m,
    page,
    /2027 General Fund Health Department operating budget by increasing the budget \$([\d,]+) /,
  );
  const stadium = minutesAmount(
    ctx,
    m,
    page,
    /Sioux Falls Stadium Improvements by \$([\d,]+) in 2027 within the Entertainment Tax Fund/,
  );
  const failed = "Flocks Cameras. Roll call vote to amend. 2 Yes: Pankonin, Okuwe; 6 No:";
  const p7to8 = `${ctx.pageText(m.id, 7)} ${ctx.pageText(m.id, 8)}`.replace(/\s+/g, " ");
  if (!p7to8.includes(failed))
    throw new Error("the Police amendment's failed vote is not where expected");
  const find = (scope: "all_funds" | "general_fund") => {
    const t = adopted.totals.find((x) => x.measure === "spending" && x.scope === scope);
    if (!t) throw new Error(`no adopted ${scope} spending total`);
    return t;
  };
  const all = find("all_funds");
  const gf = find("general_fund");
  const amendments = {
    streets: cite(
      "Highways and Streets sales tax budget increased for contributions totaling $3,800,000 (Benson Road, project 11132)",
    ),
    health: cite("2027 General Fund Health Department operating budget increased by $175,000"),
    stadium: cite(
      "Entertainment Tax Fund: project 13013 Sioux Falls Stadium Improvements decreased by $950,000 in 2027",
    ),
  };
  const derivedValue = (
    base: BudgetValue,
    amount: number,
    method: string,
    inputs: BudgetCite[],
  ): BudgetValue => ({
    amount,
    receipt: {
      doc: base.receipt.doc,
      page: base.receipt.page,
      pageLabel: base.receipt.pageLabel,
      table: base.receipt.table,
      row: base.receipt.row,
      column: "Mayor's proposed 2027 budget (derived)",
      derived: { method, inputs: [base.receipt, ...inputs] },
    },
  });
  const allAmount = all.value.amount - streets - health + stadium;
  const gfAmount = gf.value.amount - health;
  return {
    id: "fy2027-proposed",
    fiscalYear: 2027,
    stage: "proposed",
    stageLabel: "Mayor's Recommended 2027 Budget (presented July 30, 2026)",
    role: "budget_year",
    columnLabel:
      "Mayor's proposed 2027 budget (derived from the book's FY 2027 Budgeted column and the Council's changes)",
    totals: [
      {
        measure: "spending",
        scope: "all_funds",
        basisKey: all.basisKey,
        basis: all.basis,
        value: derivedValue(
          all.value,
          allAmount,
          `proposed = the book's FY 2027 total expenditures less the Council's September 8, 2026 amendments: minus $${streets.toLocaleString("en-US")} (Highways and Streets sales tax budget), minus $${health.toLocaleString("en-US")} (General Fund, Health), plus $${stadium.toLocaleString("en-US")} (Entertainment Tax Fund, stadium)`,
          [amendments.streets, amendments.health, amendments.stadium],
        ),
      },
      {
        measure: "spending",
        scope: "general_fund",
        basisKey: gf.basisKey,
        basis: gf.basis,
        value: derivedValue(
          gf.value,
          gfAmount,
          `proposed = the book's FY 2027 General Fund total expenditures less the Council's September 8, 2026 amendment adding $${health.toLocaleString("en-US")} to the Health Department`,
          [amendments.health],
        ),
      },
    ],
    tables: [],
    notes: [
      "The Mayor's recommended book is not posted, so the proposal's totals are derived: the adopted book's total less the amendments the Council adopted on September 8, 2026 (minutes, page 7). Only those three amendments changed the 2027 budget's amounts: a fourth (-$120,000, Police) failed, the zoo motion attached conditions to $4,000,000 already in the budget, and the appropriation ordinance was amended to include the same changes.",
      'The City\'s July 30, 2026 release says "The proposed 2027 budget totals $794 million" and that the total "carries a below-inflation increase of 2.4%" over 2026; the derived total agrees with both (2026 adopted: $775,452,538).',
      "Department, revenue and position figures of the proposal are not recorded: the proposed book is not available.",
    ],
  };
}

function ev(
  ctx: PlaceContext,
  m: Minutes,
  page: number,
  e: Pick<BudgetEvent, "kind" | "date" | "label">,
  quote: string,
): BudgetEvent {
  return quotedEvent(ctx, {
    ...e,
    status: "held",
    receipt: {
      doc: m.id,
      page,
      pageLabel: `minutes page ${page}`,
      table: m.title.replace(/^City of Sioux Falls, /, ""),
      row: null,
      column: null,
      quote,
    },
  });
}

interface CycleDates {
  address: [Minutes, string, string];
  hearing: [Minutes, number, string, string];
  adopted: [Minutes, number, string, string, string];
}

const DATES: Record<number, CycleDates> = {
  2027: {
    address: [
      MINUTES.address2027,
      "2026-07-30",
      "presented the recommended 2027 budget and the 2027-2031 Capital Program",
    ],
    hearing: [
      MINUTES.hearing2027,
      8,
      "2026-09-01",
      "PUBLIC HEARING FOR A RESOLUTION ADOPTING THE BUDGET FOR THE FISCAL YEAR ENDING DECEMBER 31, 2027",
    ],
    adopted: [
      MINUTES.adopted2027,
      8,
      "2026-09-08",
      "Resolution No. 101-26, as amended",
      "is hereby approved. Date adopted: 09/08/26",
    ],
  },
  2026: {
    address: [
      MINUTES.address2026,
      "2025-07-24",
      "presented the recommended 2026 budget and the 2026-2030 Capital Program",
    ],
    hearing: [
      MINUTES.hearing2026,
      15,
      "2025-09-02",
      "PUBLIC HEARING FOR A RESOLUTION ADOPTING THE BUDGET FOR THE FISCAL YEAR ENDING DECEMBER 31, 2026",
    ],
    adopted: [
      MINUTES.adopted2026,
      6,
      "2025-09-09",
      "Resolution No. 76-25, as amended",
      "is hereby approved. Date adopted: 09/09/25",
    ],
  },
  2025: {
    address: [
      MINUTES.address2025,
      "2024-07-25",
      "presented the recommended 2025 budget and the 2025-2029 Capital Program",
    ],
    hearing: [
      MINUTES.hearing2025,
      8,
      "2024-09-03",
      "PUBLIC HEARING FOR A RESOLUTION ADOPTING THE BUDGET FOR THE FISCAL YEAR ENDING DECEMBER 31, 2025",
    ],
    adopted: [
      MINUTES.adopted2025,
      4,
      "2024-09-10",
      "Resolution No. 96-24, as amended",
      "is hereby approved. Date adopted: 09/10/24",
    ],
  },
  2024: {
    address: [
      MINUTES.address2024,
      "2023-07-20",
      "Mayor's 2024 Recommended Budget and 2024-2028 Capital Program Presentation",
    ],
    hearing: [
      MINUTES.hearing2024,
      8,
      "2023-09-05",
      "PUBLIC HEARING FOR A RESOLUTION ADOPTING THE BUDGET FOR THE FISCAL YEAR ENDING DECEMBER 31, 2024",
    ],
    adopted: [
      MINUTES.adopted2024,
      8,
      "2023-09-12",
      "Resolution No. 92-23, as amended",
      "is hereby approved. Date adopted: 09/12/23",
    ],
  },
  2023: {
    address: [
      MINUTES.address2023,
      "2022-07-21",
      "MAYOR'S 2023 RECOMMENDED BUDGET AND 2023-2027 CAPITAL PROGRAM",
    ],
    hearing: [
      MINUTES.hearing2023,
      9,
      "2022-09-06",
      "PUBLIC HEARING FOR A RESOLUTION ADOPTING THE BUDGET FOR THE FISCAL YEAR ENDING DECEMBER 31, 2023",
    ],
    adopted: [
      MINUTES.adopted2023,
      17,
      "2022-09-13",
      "Resolution No. 117-22, as amended",
      "as amended by the City Council is hereby approved. Date adopted: 09/13/22",
    ],
  },
  2022: {
    address: [
      MINUTES.address2022,
      "2021-07-22",
      "MAYOR'S 2022 RECOMMENDED BUDGET AND 2022-2026 CAPITAL PROGRAM",
    ],
    hearing: [
      MINUTES.hearing2022,
      11,
      "2021-09-07",
      "PUBLIC HEARING FOR A PROPOSED RESOLUTION ADOPTING THE BUDGET FOR THE FISCAL YEAR ENDING DECEMBER 31, 2022",
    ],
    adopted: [
      MINUTES.adopted2022,
      6,
      "2021-09-14",
      "Resolution No. 104-21, as amended",
      "That the 2022 Recommended Budget and 2022-2026 Capital Program as amended by the City Council is hereby approved.",
    ],
  },
};

function events(ctx: PlaceContext, fy: number): BudgetEvent[] {
  const d = DATES[fy];
  if (!d) return [];
  const [am, adate, aquote] = d.address;
  const [hm, hpage, hdate, hquote] = d.hearing;
  const [dm, dpage, ddate, res, dquote] = d.adopted;
  return [
    ev(
      ctx,
      am,
      1,
      {
        kind: "proposed_released",
        date: adate,
        label: `The Mayor presents the recommended ${fy} budget and capital program to the City Council (budget address)`,
      },
      aquote,
    ),
    ev(
      ctx,
      hm,
      hpage,
      {
        kind: "hearing",
        date: hdate,
        label: `City Council public hearing on the resolution adopting the ${fy} budget`,
      },
      hquote,
    ),
    ev(
      ctx,
      dm,
      dpage,
      {
        kind: "adopted",
        date: ddate,
        label: `City Council adopts the ${fy} budget and capital program (${res}); the appropriation ordinance passes its second reading the same evening`,
      },
      dquote,
    ),
  ];
}

const COMMON_NOTES = [
  "Sioux Falls budgets every City fund in one book: the General Fund, the Sales/Use Tax (capital) Fund and other governmental funds, the enterprise (utility) funds, the internal service funds and the pension trust funds. The book's total counts transfers between funds and internal service charges twice.",
  'Stage: the books\' covers and columns name no stage ("2025 Budget", "FY 2027 Budgeted"). Each book read is the edition the City posts on its budget page, which says "Approved budgets are official City records", and each PDF was made after the Council adopted the budget. Where a Council amendment can be traced, the book follows it: the 2027 book\'s total, $797,259,815, is the July 30, 2026 proposal ("$794 million") plus the September 8, 2026 amendments; the 2025 book has no $8,100,000 land acquisition, which the Council struck on September 10, 2024; the 2022 book lists the $5,000,000 "Low Head Dam and 3rd Phase (Amendment)" the Council added on September 14, 2021. The Mayor\'s letter in each book still calls the budget "proposed": it is the transmittal letter, reprinted.',
  "Revenue tables are the books' budgeted revenue estimates, recorded under the lead's ruling and labeled \"Budgeted revenue estimate (...)\". They are not collections.",
  "Dates come from the City Council's minutes (OnBase Agenda Online): the Mayor's budget address, the public hearing on the budget resolution and the adoption of the resolution. The departments' budget hearings in August are not recorded.",
];

const CYCLE_NOTES: Record<number, string[]> = {
  2027: [
    "The proposal's all-funds and General Fund totals are derived (see the proposed snapshot's notes); the Mayor's recommended book is not posted.",
  ],
  2026: [
    "The Council's September 9, 2025 amendments cut the General Fund's transfer to the Housing Fund and the Housing Fund's spending by $500,000 each and added $270,000 (Libraries) and $300,000 (Planning and Development); no proposal total is recorded because the release or book giving it was not found. The book prints no General Fund revenue table by category with a total, so General Fund revenue is not recorded.",
  ],
  2025: [
    "The Council's September 10, 2024 amendments added $150,000 each to Planning and Development and Communications and struck an $8,100,000 land acquisition from the Entertainment Tax Fund. The proposal's total is not recorded.",
  ],
  2024: [
    "The General Fund table's Total Expenditures ($235,138,718) leaves out the $250,000 lease (right-to-use) line the book prints below it; the All Funds Breakdown's General Fund column includes it.",
  ],
  2023: [],
  2022: [],
};

function cycle(ctx: PlaceContext, fy: number): CycleDraft {
  const adopted = adoptedSnapshot(ctx, fy);
  const snapshots = fy === 2027 ? [proposed2027(ctx, adopted), adopted] : [adopted];
  return {
    cycle: `fy${fy}`,
    cycleLabel: `${fy} (January 1 to December 31, ${fy})`,
    cadence: "annual",
    events: events(ctx, fy),
    snapshots,
    notes: [...COMMON_NOTES, ...(CYCLE_NOTES[fy] ?? [])],
  };
}

export const SIOUX_FALLS: PlaceBudgetSpec = {
  placeId: "4659020",
  placeName: "Sioux Falls",
  fiscalYearStartMonth: 1,
  documents: DOCUMENTS,
  secondReadingFingerprint: true,
  cycles: (ctx) =>
    Object.keys(LAYOUT)
      .map(Number)
      .sort((a, b) => b - a)
      .map((fy) => cycle(ctx, fy)),
  census: {
    comparisons: [
      {
        fiscalYear: 2023,
        cycle: "fy2023",
        snapshot: "fy2023-adopted",
        differences: [
          "The budget is a plan adopted before the year; Census counts what was spent.",
          "Transfers between funds ($12,283,599 of transfers out in the 2023 book) are counted twice in the budget's total; Census counts each dollar once.",
          "Internal service funds (facilities, fleet, health benefits, workers' compensation, technology, risk management: $66,051,883 of 2023 budgeted expenditures) are charged to the departments and budgeted again in their own funds; Census does not count them separately.",
          "Pension trust funds (the Employees' Retirement System and Firefighters' Pension, $48,716,147 in 2023, mostly benefit payments) are in the book and outside Census general expenditure.",
          "Utilities (water, water reclamation, power and distribution: $126,690,425 of 2023 budgeted expenditures) are in the book; Census reports water and electric utilities outside general expenditure (sewerage and solid waste are inside it).",
          "Capital: the book carries the budget year's part of the capital program; Census counts the year's capital outlay, including projects budgeted in earlier years and bond-funded work.",
          "Debt service: the book counts principal and interest; Census counts interest as expenditure and principal outside it.",
        ],
      },
    ],
    unavailable: null,
  },
};
