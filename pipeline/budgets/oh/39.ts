// Ohio (state government). Fiscal year July 1 to June 30, named for the year it ends. The budget is
// biennial: in an odd-numbered year the Governor's executive budget is introduced in the House as
// the main operating budget bill (H.B. 96 in 2025), the General Assembly passes it by the end of
// June, and the Governor signs it with line-item vetoes. Each fiscal year of the biennium is its
// own snapshot.
//
// Figures come from the Legislative Service Commission's "Appropriation Spreadsheet" for the main
// operating budget bill (www.lsc.ohio.gov, Budget Central), read by ./spreadsheet.ts. LSC publishes
// one per edition of the bill; this file reads two:
// - Proposed: "As Introduced", the bill as introduced with the Governor's executive budget
//   recommendations (LSC's FY 2026-27 spreadsheet calls it "The Executive proposal, as introduced").
// - Adopted: "As Enacted", the bill as it became law.
// A snapshot's stage comes from the edition printed on the spreadsheet's cover (editionStage),
// never from a column header; the column the figures come from must name the same stage.
// Each spreadsheet prints, by agency, the General Revenue Fund (pages 2-4) and all fund groups
// (pages 5-8) for the two budget years, in whole dollars. Pages are PDF indexes; pageLabel gives
// the folio in the page footer (one behind the PDF page).
//
// Not recorded, and why:
// - Revenue. The bill appropriates; it does not adopt revenue. LSC's Budget in Brief prints GRF
//   revenue by source headed "(Forecast)", and the Office of Budget and Management's executive
//   budget (the Blue Book) prints "Actual and Estimated Revenues"; the method accepts neither.
// - Positions. The bill does not appropriate positions, and neither LSC's spreadsheet nor OBM's
//   Blue Book prints a statewide count of budgeted positions.
// - Spending by fund group. The spreadsheet prints fund group subtotals only inside each agency's
//   detail; it prints no statewide table by fund group, and none is built here by adding.
// - The Blue Book's own summary tables (OBM, archives.obm.ohio.gov): its tables of recommendations
//   by agency and fund group are images, and its all-funds figures cover every operating bill, not
//   the main operating bill LSC's spreadsheets cover.
//
// www.legislature.ohio.gov (the bill status pages) serves its certificate without the "Sectigo
// Public Server Authentication CA OV R36" intermediate (it sends a different Sectigo intermediate),
// so curl cannot verify it with the default trust store. It verifies with that intermediate added
// (from http://crt.sectigo.com/SectigoPublicServerAuthenticationCAOVR36.crt, chaining to Sectigo
// Public Server Authentication Root R46 in the system store): CURL_CA_BUNDLE pointing at the
// bundle plus the intermediate. TLS verification stays on. See docs/budgets-requests.md (Ohio).
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  coverEdition,
  editionStage,
  readStateShare,
  readSummary,
  type SheetRow,
  type Summary,
  type SummaryKind,
} from "./spreadsheet.ts";

const LSC = "Ohio Legislative Service Commission";
const LEGISLATURE = "The Ohio Legislature (Ohio General Assembly)";
const TERMS =
  "Public record of the State of Ohio, published by the Ohio General Assembly and its Legislative Service Commission; no license stated, reused as a public record with attribution";
const LSC_ASSETS = "https://www.lsc.ohio.gov/assets/legislation";

type Stage = BudgetSnapshot["stage"];
type Edition = "As Introduced" | "As Enacted";

/** Pages of the two summaries in every spreadsheet read here. */
const PAGES: Record<SummaryKind, [number, number]> = { grf: [2, 4], afg: [5, 8] };

interface Sheet {
  doc: DocumentSpec;
  edition: Edition;
  /** The printed header of the budget years' columns, as on the page: "Appropriation FY 2026". */
  headerWord: string;
}

interface Biennium {
  cycle: string;
  /** "H.B. 96", as LSC prints it. */
  bill: string;
  years: [number, number];
  /** Index of each budget year's column among the row's eight figures. */
  columns: [number, number];
  introduced: Sheet;
  enacted: Sheet;
  status: DocumentSpec;
  events: (ctx: PlaceContext) => BudgetEvent[];
  notes: { cycle: string[]; proposed: string[]; adopted: string[] };
}

const ordinal = (ga: number) => `${ga}${ga === 133 ? "rd" : "th"}`;

function spreadsheet(
  ga: number,
  bill: string,
  folder: string,
  file: string,
  edition: Edition,
  years: [number, number],
): DocumentSpec {
  const number = bill.replace(/\D/g, "");
  return {
    id: `lsc-appropriation-spreadsheet-hb${number}-${edition === "As Introduced" ? "introduced" : "enacted"}`,
    title: `Appropriation Spreadsheet: House Bill ${number} — ${ordinal(ga)} General Assembly, Main Operating Budget Bill (FY ${years[0]}-FY ${years[1]}), ${edition}`,
    publisher: LSC,
    url: `${LSC_ASSETS}/${ga}/hb${number}/${folder}/files/${file}`,
    format: "pdf",
    file: `hb${number}-appropriation-spreadsheet-${edition === "As Introduced" ? "introduced" : "enacted"}.pdf`,
    coversYear: years[0],
    terms: TERMS,
  };
}

function statusPage(ga: number, bill: string, coversYear: number): DocumentSpec {
  const number = bill.replace(/\D/g, "");
  return {
    id: `status-hb${number}-${ga}`,
    title: `The Ohio Legislature: House Bill ${number} Status, ${ordinal(ga)} General Assembly`,
    publisher: LEGISLATURE,
    url: `https://www.legislature.ohio.gov/legislation/${ga}/hb${number}/status`,
    format: "html",
    file: `status-hb${number}-${ga}.html`,
    coversYear,
    terms: TERMS,
  };
}

// ---- documents ----

const HB96_IN = spreadsheet(
  136,
  "H.B. 96",
  "in",
  "hb96-appropriation-spreadsheet-as-introduced-136th-general-assembly.pdf",
  "As Introduced",
  [2026, 2027],
);
const HB96_EN = spreadsheet(
  136,
  "H.B. 96",
  "en0",
  "hb96-appropriation-spreadsheet-as-enacted-136th-general-assembly.pdf",
  "As Enacted",
  [2026, 2027],
);
const HB33_IN = spreadsheet(
  135,
  "H.B. 33",
  "in",
  "hb33-appropriation-spreadsheet-as-introduced-135th-general-assembly.pdf",
  "As Introduced",
  [2024, 2025],
);
const HB33_EN = spreadsheet(
  135,
  "H.B. 33",
  "en0",
  "hb33-appropriation-spreadsheet-as-enacted-135th-general-assembly.pdf",
  "As Enacted",
  [2024, 2025],
);
const HB110_IN = spreadsheet(
  134,
  "H.B. 110",
  "in",
  "hb110-appropriation-spreadsheet-as-introduced-134th-general-assembly.pdf",
  "As Introduced",
  [2022, 2023],
);
const HB110_EN = spreadsheet(
  134,
  "H.B. 110",
  "en",
  "hb110-appropriation-spreadsheet-as-enrolled-134th-general-assembly.pdf",
  "As Enacted",
  [2022, 2023],
);
const HB166_IN = spreadsheet(
  133,
  "H.B. 166",
  "in",
  "hb166-appropriation-spreadsheet-as-introduced-133rd-general-assembly.pdf",
  "As Introduced",
  [2020, 2021],
);
const HB166_EN = spreadsheet(
  133,
  "H.B. 166",
  "en",
  "hb166-appropriation-spreadsheet-as-enrolled-133rd-general-assembly.pdf",
  "As Enacted",
  [2020, 2021],
);
const HB110_ANALYSIS: DocumentSpec = {
  id: "lsc-final-analysis-hb110",
  title: "H.B. 110, 134th General Assembly: Final Analysis (As Passed by the General Assembly)",
  publisher: LSC,
  url: `${LSC_ASSETS}/134/hb110/en/files/hb110-bill-analysis-as-enrolled-134th-general-assembly.pdf`,
  format: "pdf",
  file: "hb110-final-analysis.pdf",
  coversYear: 2022,
  terms: TERMS,
};
const STATUS_96 = statusPage(136, "H.B. 96", 2026);
const STATUS_33 = statusPage(135, "H.B. 33", 2024);
const STATUS_110 = statusPage(134, "H.B. 110", 2022);
const STATUS_166 = statusPage(133, "H.B. 166", 2020);

// ---- events ----

const statusCite = (doc: string, quote: string) => ({
  doc,
  page: null,
  pageLabel: "bill status page, Status table",
  table: "Status",
  row: null,
  column: null,
  quote,
});

interface EventSpec {
  bill: string;
  status: string;
  introduced: { date: string; quote: string };
  houseFinance: { date: string; quote: string };
  senateFinance: { date: string; quote: string };
  conference: { date: string; quote: string };
  signed: { date: string; quote: string } | null;
  effective: { date: string; label: string; receipt: BudgetCite & { quote: string } };
}

function events(ctx: PlaceContext, e: EventSpec): BudgetEvent[] {
  const out: BudgetEvent[] = [
    quotedEvent(ctx, {
      kind: "proposed_filed",
      date: e.introduced.date,
      label: `The Governor's executive budget is introduced in the House as ${e.bill}, the main operating budget bill`,
      status: "held",
      receipt: statusCite(e.status, e.introduced.quote),
    }),
    quotedEvent(ctx, {
      kind: "hearing",
      date: e.houseFinance.date,
      label: `The House Finance Committee reports ${e.bill} as a substitute bill`,
      status: "held",
      receipt: statusCite(e.status, e.houseFinance.quote),
    }),
    quotedEvent(ctx, {
      kind: "hearing",
      date: e.senateFinance.date,
      label: `The Senate Finance Committee reports ${e.bill} as a substitute bill`,
      status: "held",
      receipt: statusCite(e.status, e.senateFinance.quote),
    }),
    quotedEvent(ctx, {
      kind: "adopted",
      date: e.conference.date,
      label: `The House and Senate agree to the conference committee report on ${e.bill} (final passage)`,
      status: "held",
      receipt: statusCite(e.status, e.conference.quote),
    }),
  ];
  if (e.signed)
    out.push(
      quotedEvent(ctx, {
        kind: "adopted",
        date: e.signed.date,
        label: `The Governor signs ${e.bill}, with line-item vetoes`,
        status: "held",
        receipt: statusCite(e.status, e.signed.quote),
      }),
    );
  out.push(
    quotedEvent(ctx, {
      kind: "fiscal_year_start",
      date: e.effective.date,
      label: e.effective.label,
      status: "held",
      receipt: e.effective.receipt,
    }),
  );
  return out;
}

// ---- bienniums ----

const LATER_OVERRIDES = (spreadsheetDate: string, dates: string) =>
  `The General Assembly later voted to override some of the Governor's line-item vetoes (${dates}, per the bill status page). LSC's as-enacted spreadsheet is dated ${spreadsheetDate}, before those votes; whether any override restored an appropriation is not checked here, and the adopted snapshots are the spreadsheet's figures.`;

const BIENNIA: Biennium[] = [
  {
    cycle: "fy2026-2027",
    bill: "H.B. 96",
    years: [2026, 2027],
    columns: [2, 3],
    introduced: { doc: HB96_IN, edition: "As Introduced", headerWord: "Introduced" },
    enacted: { doc: HB96_EN, edition: "As Enacted", headerWord: "Appropriation" },
    status: STATUS_96,
    events: (ctx) =>
      events(ctx, {
        bill: "H.B. 96",
        status: STATUS_96.id,
        introduced: { date: "2025-02-11", quote: "2-11-2025 House Introduced" },
        houseFinance: { date: "2025-04-08", quote: "4-8-2025 House Reported - Substitute Finance" },
        senateFinance: {
          date: "2025-06-10",
          quote: "6-10-2025 Senate Reported - Substitute Finance",
        },
        conference: {
          date: "2025-06-25",
          quote:
            "6-25-2025 House Conference report agreed to 6-25-2025 Senate Conference report agreed to",
        },
        signed: { date: "2025-06-30", quote: "6-30-2025 Signed By The Governor" },
        effective: {
          date: "2025-06-30",
          label:
            "The act's operating appropriations take effect; fiscal year 2026 begins on July 1, 2025",
          receipt: statusCite(
            STATUS_96.id,
            "6-30-2025 Effective Operating appropriations effective June 30, 2025.",
          ),
        },
      }),
    notes: {
      cycle: [LATER_OVERRIDES("July 1, 2025", "House July 21, 2025; Senate October 1, 2025")],
      proposed: [
        "The bill as introduced carried some line items that the House moved to the transportation budget bill (H.B. 54) from its substitute version onward; LSC lists them at the end of the as-enacted spreadsheet. They are in the introduced all-funds figures and not in the enacted ones, so part of the difference between the two is a move between bills, not a cut.",
      ],
      adopted: [],
    },
  },
  {
    cycle: "fy2024-2025",
    bill: "H.B. 33",
    years: [2024, 2025],
    columns: [2, 5],
    introduced: { doc: HB33_IN, edition: "As Introduced", headerWord: "Introduced" },
    enacted: { doc: HB33_EN, edition: "As Enacted", headerWord: "Appropriations" },
    status: STATUS_33,
    events: (ctx) =>
      events(ctx, {
        bill: "H.B. 33",
        status: STATUS_33.id,
        introduced: { date: "2023-02-15", quote: "2-15-2023 House Introduced" },
        houseFinance: {
          date: "2023-04-26",
          quote: "4-26-2023 House Reported - Substitute Finance",
        },
        senateFinance: {
          date: "2023-06-14",
          quote: "6-14-2023 Senate Reported - Substitute Finance",
        },
        conference: {
          date: "2023-06-30",
          quote:
            "6-30-2023 Senate Conference report agreed to Conference Committee on H.B. 33 6-30-2023 House Conference report agreed to",
        },
        signed: { date: "2023-07-04", quote: "7-4-2023 Signed By The Governor" },
        effective: {
          date: "2023-07-04",
          label:
            "The act's operating appropriations take effect, after fiscal year 2024 began on July 1, 2023",
          receipt: statusCite(
            STATUS_33.id,
            "7-4-2023 Effective Operating appropriations effective July 4, 2023.",
          ),
        },
      }),
    notes: {
      cycle: [
        "The Governor signed the bill on July 4, 2023, after fiscal year 2024 began on July 1 (bill status page).",
        LATER_OVERRIDES("July 13, 2023", "House December 13, 2023; Senate January 24, 2024"),
      ],
      proposed: [],
      adopted: [],
    },
  },
  {
    cycle: "fy2022-2023",
    bill: "H.B. 110",
    years: [2022, 2023],
    columns: [2, 5],
    introduced: { doc: HB110_IN, edition: "As Introduced", headerWord: "Introduced" },
    enacted: { doc: HB110_EN, edition: "As Enacted", headerWord: "Appropriations" },
    status: STATUS_110,
    events: (ctx) =>
      events(ctx, {
        bill: "H.B. 110",
        status: STATUS_110.id,
        introduced: { date: "2021-02-16", quote: "2-16-2021 House Introduced" },
        houseFinance: {
          date: "2021-04-21",
          quote: "4-21-2021 House Reported - Substitute Finance",
        },
        senateFinance: {
          date: "2021-06-09",
          quote: "6-9-2021 Senate Reported - Substitute Finance",
        },
        conference: {
          date: "2021-06-28",
          quote:
            "6-28-2021 House Conference report agreed to 6-28-2021 Senate Conference report agreed to",
        },
        signed: null,
        effective: {
          date: "2021-06-30",
          label:
            "The act's operating appropriations take effect; fiscal year 2022 begins on July 1, 2021",
          receipt: {
            doc: HB110_ANALYSIS.id,
            page: 1,
            pageLabel: "page 1",
            table: "Final Analysis",
            row: null,
            column: null,
            quote: "Effective date: Operating appropriations effective June 30, 2021.",
          },
        },
      }),
    notes: {
      cycle: [
        "The bill status page does not list the Governor's signature; it lists the line-item veto message as received by the House on July 1, 2021, and LSC's final analysis gives the operating appropriations' effective date, June 30, 2021. No signing event is recorded.",
      ],
      proposed: [
        "LSC's cover note: the Governor's proposed economic recovery appropriations for FY 2022 and FY 2023, detailed in the executive budget (the Blue Book), were not included in H.B. 110 and are not in these figures.",
      ],
      adopted: [],
    },
  },
  {
    cycle: "fy2020-2021",
    bill: "H.B. 166",
    years: [2020, 2021],
    columns: [2, 5],
    introduced: { doc: HB166_IN, edition: "As Introduced", headerWord: "Introduced" },
    enacted: { doc: HB166_EN, edition: "As Enacted", headerWord: "Appropriations" },
    status: STATUS_166,
    events: (ctx) =>
      events(ctx, {
        bill: "H.B. 166",
        status: STATUS_166.id,
        introduced: { date: "2019-03-25", quote: "3-25-2019 House Introduced" },
        houseFinance: { date: "2019-05-09", quote: "5-9-2019 House Reported - Substitute Finance" },
        senateFinance: {
          date: "2019-06-20",
          quote: "6-20-2019 Senate Reported - Substitute Finance",
        },
        conference: {
          date: "2019-07-17",
          quote:
            "7-17-2019 Senate Conference report agreed to 7-17-2019 House Conference report agreed to",
        },
        signed: { date: "2019-07-18", quote: "7-18-2019 Signed By The Governor" },
        effective: {
          date: "2019-07-18",
          label:
            "The act's operating appropriations take effect, after fiscal year 2020 began on July 1, 2019",
          receipt: statusCite(
            STATUS_166.id,
            "7-18-2019 Effective Operating appropriations and tax levy generally effective July 18, 2019.",
          ),
        },
      }),
    notes: {
      cycle: [
        "The General Assembly passed the bill on July 17, 2019 and the Governor signed it on July 18, after fiscal year 2020 began on July 1 (bill status page). LSC's as-enacted spreadsheet is headed \"As Enacted after Governor's vetoes\".",
      ],
      proposed: [],
      adopted: [],
    },
  },
];

// ---- tables ----

const BASIS_KEY = { main: "oh-main-operating-bill", state: "oh-grf-state-share" };

const BASIS = {
  all: `Appropriations from every fund group in the main operating budget bill, as LSC's appropriation spreadsheet totals them ("All Fund Groups"). The transportation budget, the Bureau of Workers' Compensation and Industrial Commission budgets and capital appropriations are made in separate bills and are outside it. Money one fund pays another (transfers, internal service charges) can be appropriated in both funds.`,
  general: `General Revenue Fund appropriations in the main operating budget bill, state and federal shares together: the federal share of Medicaid is deposited in the General Revenue Fund and appropriated from it ("GRF - Federal").`,
  state: `General Revenue Fund appropriations in the main operating budget bill, state share only ("GRF - State"): the fund's appropriations less its federal share.`,
};

const TABLE_TITLE: Record<SummaryKind, string> = {
  grf: "General Revenue Fund: appropriations by agency",
  afg: "All Fund Groups: appropriations by agency",
};

/** "printed page 1", from the footer of the page. */
function pageLabel(ctx: PlaceContext, doc: string, page: number): string {
  const m = /Legislative Budget Office of the Legislative Service Commission\s+(\d+)\s*$/m.exec(
    ctx.pageText(doc, page),
  );
  if (!m?.[1]) throw new Error(`${doc} p${page}: no folio in the footer`);
  return `printed page ${m[1]}`;
}

/**
 * The column header for budget year `year` on the summary's first page: the stage word printed
 * above the year ("Introduced", "Appropriation", "Appropriations") and the year. Throws when the
 * page prints a different header, or a header that names the other stage.
 */
function columnHeader(ctx: PlaceContext, sheet: Sheet, year: number): string {
  const lines = ctx.pageText(sheet.doc.id, PAGES.grf[0]).split("\n");
  const header = lines.findIndex((l) => /^\s*(Agency|Totals by Agency)\s+FY \d{4}/.test(l));
  // The upper line of the two-line header: the nearest non-blank line above the years.
  const above =
    lines
      .slice(0, Math.max(0, header))
      .filter((l) => l.trim() !== "")
      .at(-1) ?? "";
  const words = [...above.matchAll(/\b(Introduced|Appropriations?)\b/g)].map((m) => m[1]);
  if (words.length !== 2 || words.some((w) => w !== sheet.headerWord))
    throw new Error(
      `${sheet.doc.id}: budget-year columns are headed ${JSON.stringify(words)}, expected "${sheet.headerWord}"`,
    );
  if (!new RegExp(`\\bFY ${year}\\b`).test(lines[header] ?? ""))
    throw new Error(`${sheet.doc.id}: no FY ${year} column`);
  return `${sheet.headerWord} FY ${year}`;
}

function cite(
  ctx: PlaceContext,
  doc: string,
  table: string,
  row: SheetRow,
  column: string,
): BudgetCite {
  return {
    doc,
    page: row.page,
    pageLabel: pageLabel(ctx, doc, row.page),
    table,
    row: row.label,
    column,
  };
}

function amountOf(row: SheetRow, column: number): number | null {
  const figure = row.figures[column];
  if (figure === undefined) throw new Error(`"${row.label}" has no column ${column}`);
  const value = figureValue(figure);
  return value === 0 ? null : value;
}

function agencyTable(
  ctx: PlaceContext,
  doc: string,
  summary: Summary,
  column: number,
  columnLabel: string,
): BudgetTable {
  const title = TABLE_TITLE[summary.kind];
  const lines: BudgetLine[] = [];
  for (const a of summary.agencies) {
    const amount = amountOf(a.row, column);
    if (amount === null) continue;
    const { name, key } = normalizeLabel(a.agency);
    lines.push({
      key,
      name,
      original: a.row.label,
      amount,
      receipt: cite(ctx, doc, title, a.row, columnLabel),
    });
  }
  const total = amountOf(summary.total, column);
  if (total === null) throw new Error(`${doc} ${summary.kind}: the total is blank`);
  return {
    id: summary.kind === "grf" ? "spending-general-fund-by-agency" : "spending-all-funds-by-agency",
    measure: "spending",
    scope: summary.kind === "grf" ? "general_fund" : "all_funds",
    dimension: "department",
    basisKey: BASIS_KEY.main,
    precision: 1,
    title,
    total: { amount: total, receipt: cite(ctx, doc, title, summary.total, columnLabel) },
    lines,
  };
}

const COMMON_NOTES = (b: Biennium, sheet: Sheet): string[] => [
  `Read from the Legislative Service Commission's appropriation spreadsheet for ${b.bill}, the main operating budget bill, ${sheet.edition.toLowerCase()}: its General Revenue Fund and All Fund Groups summaries by agency, the budget year's column.`,
  "The General Revenue Fund figures include the federal share of Medicaid, which Ohio deposits in the General Revenue Fund; the state share alone is a separate total on its own basis, where the spreadsheet prints it.",
  "Not recorded: revenue (the bill appropriates but does not adopt revenue; LSC prints GRF revenue as a forecast and the Office of Budget and Management as estimates), positions (not appropriated or printed statewide), and spending by fund group (the spreadsheet prints fund group subtotals only within each agency).",
];

function snapshot(ctx: PlaceContext, b: Biennium, sheet: Sheet, i: 0 | 1): BudgetSnapshot {
  const doc = sheet.doc.id;
  const pageText = (p: number) => ctx.pageText(doc, p);
  const edition = coverEdition(pageText(1));
  if (edition !== sheet.edition)
    throw new Error(`${doc}: the cover says ${edition}, expected ${sheet.edition}`);
  const stage: Stage = editionStage(edition);
  const year = b.years[i];
  const column = b.columns[i];
  const header = columnHeader(ctx, sheet, year);
  // The column is named with the bill and its edition, which decides the stage.
  const columnLabel = `${b.bill}, ${edition}: ${header}`;

  const grf = agencyTable(ctx, doc, readSummary(pageText, "grf", PAGES.grf), column, columnLabel);
  const afg = agencyTable(ctx, doc, readSummary(pageText, "afg", PAGES.afg), column, columnLabel);
  const totals: BudgetTotal[] = [
    {
      measure: "spending",
      scope: "all_funds",
      basisKey: BASIS_KEY.main,
      basis: BASIS.all,
      value: afg.total,
    },
    {
      measure: "spending",
      scope: "general_fund",
      basisKey: BASIS_KEY.main,
      basis: BASIS.general,
      value: grf.total,
    },
  ];
  const share = readStateShare(pageText, PAGES.grf[1]);
  const notes = [
    ...COMMON_NOTES(b, sheet),
    ...(stage === "proposed" ? b.notes.proposed : b.notes.adopted),
  ];
  if (share) {
    const amount = amountOf(share, column);
    if (amount === null) throw new Error(`${doc}: GRF - State is blank`);
    totals.push({
      measure: "spending",
      scope: "general_fund",
      basisKey: BASIS_KEY.state,
      basis: BASIS.state,
      value: { amount, receipt: cite(ctx, doc, TABLE_TITLE.grf, share, columnLabel) },
    });
  } else
    notes.push(
      "This spreadsheet prints no state-share row for the General Revenue Fund, so the state share is not recorded.",
    );
  return {
    id: `fy${year}-${stage}`,
    fiscalYear: year,
    stage,
    stageLabel:
      stage === "proposed"
        ? `Executive budget as introduced (${b.bill}, As Introduced)`
        : `Enacted budget (${b.bill}, As Enacted)`,
    role: "biennium_year",
    columnLabel,
    totals,
    tables: [afg, grf],
    notes,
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
      snapshot(ctx, b, b.introduced, 0),
      snapshot(ctx, b, b.enacted, 0),
      snapshot(ctx, b, b.introduced, 1),
      snapshot(ctx, b, b.enacted, 1),
    ],
    notes: [
      "Each fiscal year of the biennium is its own snapshot, read from its own column of the spreadsheet; the two years are never added together.",
      "The main operating budget bill is one of several operating appropriation bills: the transportation budget, the Bureau of Workers' Compensation and Industrial Commission budgets, and capital appropriations are separate bills and are not in these figures.",
      ...b.notes.cycle,
    ],
  };
}

export const OHIO: PlaceBudgetSpec = {
  placeId: "39",
  placeName: "Ohio",
  fiscalYearStartMonth: 7,
  documents: [
    ...BIENNIA.flatMap((b) => [b.introduced.doc, b.enacted.doc, b.status]),
    HB110_ANALYSIS,
  ],
  cycles: (ctx) => BIENNIA.map((b) => cycle(ctx, b)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024-2025",
        snapshot: "fy2024-adopted",
        differences: [
          "Plan versus spending: the appropriations were set in 2023; Census counts what was spent in fiscal 2024.",
          "The main operating budget bill only: the transportation budget (the Department of Transportation's highway funds), the Bureau of Workers' Compensation and Industrial Commission budgets and capital appropriations are separate bills, outside the budget figure; Census counts the general spending they pay for (workers' compensation benefits are an insurance trust, outside Census general expenditure).",
          "The state universities: the budget appropriates the State's subsidy to them; Census counts the universities' own spending, from tuition and their other income, as state government spending.",
          "Appropriations can change after enactment, through later acts and Controlling Board actions, and not every appropriation is spent; Census counts what was actually spent.",
          "Transfers between funds and internal service charges can be appropriated in both funds; Census counts each dollar once.",
        ],
      },
    ],
    unavailable: null,
  },
};
