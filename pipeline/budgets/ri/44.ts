// Rhode Island (state government). Fiscal year July 1 to June 30, named for the year it ends.
// Rhode Island budgets one year at a time. The Governor's budget is introduced in the House as the
// annual appropriations bill (2026-H 7127 for FY 2027) in January, "the day it was due by law"; the
// House Finance Committee reports a substitute, each chamber passes it, and the Governor signs it
// or lets it become law without signature. Article 1 of the act appropriates by agency from
// general revenues, federal funds, restricted receipts and other funds, and caps each agency's
// full-time equivalent (FTE) positions.
//
// Sources, all on the General Assembly's site (rilegislature.gov), fetched with curl:
// - Adopted, FY 2022 to 2027: the Senate Fiscal Office's (SFO) Budget as Enacted, its summary
//   tables "All Funds Expenditures", "General Revenue Expenditures" and "Personnel" by agency
//   (column "FY<year> Enacted"), and its General Revenue Surplus Statement's revenues for the year.
// - Proposed, FY 2022 to 2027: SFO's Governor's Budget Analysis, the same tables in the column
//   "FY<year> Governor", read through the stage alias the lead approved on 2026-12-12
//   (./aliases.ts; `SFO_GOV_READY`), since the Governor's own documents are blocked.
// - The House Fiscal Advisory Staff's (HFAS) Budget as Enacted, FY 2025 to 2027: its statement of
//   each year's dates (introduction, House Finance Committee, both chambers, the Governor) and,
//   where its page reads cleanly, its General Revenues table by source.
// Each snapshot's stage comes from the book's edition, read from its cover (`editionStage`): the
// analysis of the Governor's budget is proposed; the Budget as Enacted is adopted.
//
// Not read: the Governor's own budget documents on omb.ri.gov, which answers the workspace with a
// Cloudflare challenge (HTTP 403, "cf-mitigated: challenge"): recorded as blocked. The
// legislature's committee documents under /Special/comdoc/ and /senators/SenateComDocs/, which its
// robots.txt disallows: nothing there was requested. HFAS's Budget Analysis and most of its Budget
// as Enacted summary pages print every glyph a hair off upright (a text matrix skewed by about
// 3e-8), which the second reading (pdfplumber) cannot read, so their spending tables are not used;
// SFO's pages print the same enacted figures and read cleanly.
//
// Vetoes (the lead's clarification from Nebraska): the Governor of Rhode Island has no item veto;
// a budget act is signed, vetoed whole, or becomes law without signature. Every enacted year here
// became law, so there are no sustained vetoes to leave out and nothing is subtracted.
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { printedFigure, quotedEvent, totalOf } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { aliasStage } from "../lib/stage-aliases.ts";
import {
  editionStage,
  HFAS_SUBTOTALS,
  printedFolio,
  requireHfasColumn,
  printedTitle,
  SFO_SUBTOTALS,
  summaryTable,
  type SummaryTableSpec,
} from "./readers.ts";

const HFAS = "Rhode Island House Fiscal Advisory Staff (House Committee on Finance)";
const SFO = "Rhode Island Senate Fiscal Office (Senate Committee on Finance)";
const GA = "State of Rhode Island General Assembly";
const TERMS = "Public record of the Rhode Island General Assembly.";
const HFAS_URL = "https://rilegislature.gov/housefiscalreport/2020";
const SFO_URL = "https://rilegislature.gov/sfiscal/Budget%20Analyses";

// ---------------------------------------------------------------------------------------------
// Names: SFO prints some agencies under different names from year to year ("Administration",
// "Department of Administration"). Each is mapped to one name.

export const AGENCY_ALIASES: Readonly<Record<string, string>> = {
  Administration: "Department of Administration",
  "Atomic Energy Commission": "Rhode Island Atomic Energy Commission",
  "Attorney General": "Office of the Attorney General",
  "Office of Attorney General": "Office of the Attorney General",
  Bhddh: "Behavioral Healthcare, Developmental Disabilities and Hospitals",
  "Business Regulation": "Department of Business Regulation",
  "Children, Youth, and Families": "Department of Children, Youth, and Families",
  "Coastal Resources Management": "Coastal Resources Management Council",
  "Commission for Human Rights": "Rhode Island Commission for Human Rights",
  "Commission on Disabilities": "Governor's Commission on Disabilities",
  "Deaf and Hard of Hearing": "Commission on the Deaf and Hard of Hearing",
  "Governor's Commission on the Deaf": "Commission on the Deaf and Hard of Hearing",
  Corrections: "Department of Corrections",
  "Council on the Arts": "Rhode Island Council on the Arts",
  "Emergency Management": "Rhode Island Emergency Management Agency",
  "Emergency Management Agency": "Rhode Island Emergency Management Agency",
  "Environmental Management": "Department of Environmental Management",
  "Ethics Commission": "Rhode Island Ethics Commission",
  "Office of Health and Human Services": "Executive Office of Health and Human Services",
  // The Department of Housing (FY 2024 on) is printed as the Executive Office of Housing from
  // FY 2027; one agency, one name.
  Housing: "Executive Office of Housing",
  "Department of Housing": "Executive Office of Housing",
  Health: "Department of Health",
  "Human Services": "Department of Human Services",
  "Labor and Training": "Department of Labor and Training",
  "Public Safety": "Department of Public Safety",
  Revenue: "Department of Revenue",
  Transportation: "Department of Transportation",
  Legislature: "General Assembly",
  "Lieutenant Governor": "Office of Lieutenant Governor",
  "General Treasurer": "Office of the General Treasurer",
  "Public Defender": "Office of Public Defender",
  "Historical Preservation": "Historical Preservation and Heritage Commission",
  "Historical Preservation and Heritage Comm.": "Historical Preservation and Heritage Commission",
  "Office of the Inspector General": "Office of Inspector General",
  "RI Cannabis Control Commission": "Rhode Island Cannabis Control Commission",
  // Personnel tables: positions supported by sponsored research, listed apart from the agencies.
  "Office of Higher Education": "Office of Higher Education (sponsored research)",
  Ccri: "Community College of Rhode Island (sponsored research)",
  Ric: "Rhode Island College (sponsored research)",
  Uri: "University of Rhode Island (sponsored research)",
};

// ---------------------------------------------------------------------------------------------
// The proposed column. SFO's Governor's Budget Analysis heads it "FY<year> Governor"; the place
// records it as "<the edition's title from its cover>, <the table's title>: <header>", which the
// alias the lead approved on 2026-12-12 (./aliases.ts) reads as proposed. No column of the Budget
// as Enacted is recorded that way.

export const govColumn = (fy: number, table: string) =>
  `Governor's FY${fy} and FY${fy - 1} Supplemental Budget, ${table}: FY${fy} Governor`;
export const SFO_GOV_READY = (fy: number) =>
  aliasStage(govColumn(fy, "ALL FUNDS EXPENDITURES")) === "proposed";

// ---------------------------------------------------------------------------------------------
// Years

interface EditionPages {
  surplus: number;
  all: number;
  general: number;
  /** The personnel table's pages; null where the book prints no grand total for it. */
  fte: number[] | null;
}

interface Year {
  fy: number;
  bill: string;
  /** The enacted act as the SFO cover names it. */
  act: string;
  bae: EditionPages;
  gov: EditionPages;
  /** For FY 2026: the next year's SFO book's all-funds page, which restates FY 2026 enacted. */
  restatedIn?: { page: number };
  /** HFAS Budget as Enacted: its dates page, and its General Revenues page where it reads cleanly. */
  hfas?: { dates: number; revenue: number | null; becameLaw: string };
  events: { kind: BudgetEvent["kind"]; date: string; label: string; quote: string }[];
  /** An HTML page holding the events, when HFAS's statement is not posted. */
  html?: { id: string; url: string; title: string };
  extraNotes?: string[];
}

const YEARS: Year[] = [
  {
    fy: 2027,
    bill: "2026-H 7127",
    act: "2026-H-7127 Substitute A as Amended",
    bae: { surplus: 573, all: 574, general: 575, fte: [576] },
    gov: { surplus: 577, all: 578, general: 579, fte: [580] },
    hfas: { dates: 41, revenue: 952, becameLaw: "the Governor signed it on June 12, 2026" },
    events: [
      {
        kind: "proposed_filed",
        date: "2026-01-15",
        label: "Governor's budget introduced in the House (2026-H 7127)",
        quote: "contained in 2026-H 7127, introduced on January 15, 2026",
      },
      {
        kind: "committee_report",
        date: "2026-05-29",
        label: "House Finance Committee recommends passage of Substitute A",
        quote:
          "The House Finance Committee recommended passage of 2026-H 7127, Substitute A, on May 29",
      },
      {
        kind: "floor_vote",
        date: "2026-06-05",
        label: "House passes the budget",
        quote: "House passed 2026-H 7127, Substitute A, as amended, on June 5",
      },
      {
        kind: "floor_vote",
        date: "2026-06-09",
        label: "Senate passes the budget",
        quote: "The Senate passed it on June 9",
      },
      {
        kind: "adopted",
        date: "2026-06-12",
        label: "Governor signs the budget",
        quote: "Governor signed it on June 12, 2026",
      },
    ],
  },
  {
    fy: 2026,
    bill: "2025-H 5076",
    act: "2025-H-5076 Substitute A",
    bae: { surplus: 537, all: 538, general: 539, fte: [540] },
    restatedIn: { page: 574 },
    gov: { surplus: 543, all: 544, general: 545, fte: [546] },
    hfas: {
      dates: 35,
      revenue: null,
      becameLaw: "it became effective without the Governor's signature on June 30, 2025",
    },
    events: [
      {
        kind: "proposed_filed",
        date: "2025-01-16",
        label: "Governor's budget introduced in the House (2025-H 5076)",
        quote: "contained in 2025-H 5076, introduced on January 16, 2025",
      },
      {
        kind: "committee_report",
        date: "2025-06-10",
        label: "House Finance Committee recommends passage of Substitute A",
        quote:
          "The House Finance Committee recommended passage of 2025-H 5076, Substitute A on June 10",
      },
      {
        kind: "floor_vote",
        date: "2025-06-17",
        label: "House passes the budget",
        quote: "House passed 2025-H 5076, Substitute A, as amended, on June 17",
      },
      {
        kind: "floor_vote",
        date: "2025-06-20",
        label: "Senate passes the budget",
        quote: "The Senate passed it on June 20",
      },
      {
        kind: "adopted",
        date: "2025-06-30",
        label: "Budget becomes law without the Governor's signature",
        quote: "became effective without the Governor’s signature on June 30, 2025",
      },
    ],
  },
  {
    fy: 2025,
    bill: "2024-H 7225",
    act: "2024-H-7225 Substitute A as Amended",
    bae: { surplus: 533, all: 534, general: 535, fte: [536] },
    // The FY 2025 Governor's analysis prints its personnel table over two pages with no grand total.
    gov: { surplus: 529, all: 530, general: 531, fte: null },
    hfas: { dates: 43, revenue: 914, becameLaw: "the Governor signed it on June 17, 2024" },
    extraNotes: [
      'HFAS: "Separate legislation contained in 2024-H 7927, Substitute A, that affected total available resources passed both chambers on June 13 and was signed into law on June 24. All revenues noted in this report incorporate both laws." The budgeted revenue estimate includes that act\'s revenue changes, made in the same session.',
    ],
    events: [
      {
        kind: "proposed_filed",
        date: "2024-01-18",
        label: "Governor's budget introduced in the House (2024-H 7225)",
        quote: "contained in 2024-H 7225, introduced on January 18, 2024",
      },
      {
        kind: "committee_report",
        date: "2024-05-31",
        label: "House Finance Committee recommends passage of Substitute A",
        quote:
          "The House Finance Committee recommended passage of 2024-H 7225, Substitute A on May 31",
      },
      {
        kind: "floor_vote",
        date: "2024-06-07",
        label: "House passes the budget",
        quote: "House passed 2024-H 7225, Substitute A, as amended, on June 7",
      },
      {
        kind: "floor_vote",
        date: "2024-06-13",
        label: "Senate passes the budget",
        quote: "The Senate passed it on June 13",
      },
      {
        kind: "adopted",
        date: "2024-06-17",
        label: "Governor signs the budget",
        quote: "Governor signed it on June 17",
      },
    ],
  },
  {
    fy: 2024,
    bill: "2023-H 5200",
    act: "2023-H-5200 Substitute A as Amended",
    bae: { surplus: 511, all: 512, general: 513, fte: [514] },
    gov: { surplus: 505, all: 506, general: 507, fte: [509] },
    html: {
      id: "ga-fy2024-budget-page",
      url: "https://www.rilegislature.gov/Budget/SitePages/FY24.aspx",
      title: "FY 2024 Budget (Rhode Island General Assembly budget page)",
    },
    events: [
      {
        kind: "proposed_released",
        date: "2023-01-19",
        label: "Governor's budget proposed",
        quote: "Budget as Proposed: Jan. 19, 2023",
      },
    ],
  },
  {
    fy: 2023,
    bill: "2022-H 7123",
    act: "2022-H-7123 Sub A as Amended",
    bae: { surplus: 479, all: 480, general: 481, fte: [482] },
    gov: { surplus: 553, all: 554, general: 555, fte: [556] },
    events: [],
  },
  {
    fy: 2022,
    bill: "2021-H 6122",
    act: "2021-H-6122 Sub A as Amended",
    bae: { surplus: 457, all: 458, general: 459, fte: [460] },
    gov: { surplus: 515, all: 516, general: 517, fte: [518] },
    events: [],
  },
];

// ---------------------------------------------------------------------------------------------
// Documents

const sfoBae = (fy: number) => `sfo-budget-as-enacted-fy${fy}`;
const sfoGov = (fy: number) => `sfo-governors-budget-analysis-fy${fy}`;
const hfasBae = (fy: number) => `hfas-budget-as-enacted-fy${fy}`;

const DOCUMENTS: DocumentSpec[] = YEARS.flatMap((y): DocumentSpec[] => [
  {
    id: sfoBae(y.fy),
    title: `Senate Fiscal Office Report, FY${y.fy} Budget as Enacted, ${y.act}`,
    publisher: SFO,
    url: `${SFO_URL}/FY${y.fy}%20SFO%20Budget%20as%20Enacted.pdf`,
    format: "pdf",
    file: `sfo-fy${y.fy}-budget-as-enacted.pdf`,
    coversYear: y.fy,
    terms: TERMS,
  },
  ...(SFO_GOV_READY(y.fy)
    ? [
        {
          id: sfoGov(y.fy),
          title: `Senate Fiscal Office Report, Governor's FY${y.fy} and FY${y.fy - 1} Supplemental Budget, Budget Analysis`,
          publisher: SFO,
          url: `${SFO_URL}/FY${y.fy}%20SFO%20Governor%27s%20Budget%20Analysis.pdf`,
          format: "pdf" as const,
          file: `sfo-fy${y.fy}-governors-budget-analysis.pdf`,
          coversYear: y.fy,
          terms: TERMS,
        },
      ]
    : []),
  ...(y.hfas
    ? [
        {
          id: hfasBae(y.fy),
          title: `House Fiscal Advisory Staff, Budget as Enacted, Fiscal Year ${y.fy}`,
          publisher: HFAS,
          url: `${HFAS_URL}/FY%20${y.fy}%20Budget%20as%20Enacted.pdf`,
          format: "pdf" as const,
          file: `hfas-fy${y.fy}-budget-as-enacted.pdf`,
          coversYear: y.fy,
          terms: TERMS,
        },
      ]
    : []),
  ...(y.html
    ? [
        {
          id: y.html.id,
          title: y.html.title,
          publisher: GA,
          url: y.html.url,
          format: "html" as const,
          file: `ga-fy${y.fy}-budget-page.html`,
          coversYear: y.fy,
          terms: TERMS,
        },
      ]
    : []),
]);

// ---------------------------------------------------------------------------------------------
// Bases

const ALL_BASIS =
  "Expenditures from all funds as the Senate Fiscal Office's summary table prints them: general revenues, federal funds, restricted receipts and other funds (including Rhode Island Capital Plan funds, the employment security and temporary disability insurance trust funds, the public higher education institutions' own funds and transportation funds), by agency, as appropriated in Article 1 of the budget act.";
const FY2026_ALL_BASIS =
  "Expenditures from all funds as the Senate Fiscal Office's FY2026 Budget as Enacted prints them, by agency. This table counts more other funds than the office's other years and the House Fiscal Advisory Staff do (see the snapshot's notes), so it is kept on its own basis.";
const GR_BASIS =
  "Expenditures from general revenues (Rhode Island's general fund) by agency, as the Senate Fiscal Office's summary table prints them.";
const FTE_BASIS =
  "Full-time equivalent positions by agency as the Senate Fiscal Office's personnel table prints them: the caps Article 1 of the budget act sets, not filled positions; including the public higher education institutions' positions supported by sponsored research.";
const REV_BASIS =
  "Budgeted revenue estimate: total general revenues for the year on which the budget is built, the Revenue Estimating Conference's consensus estimate with the revenue changes in the budget (the Governor's proposals in the Governor's budget; those the Assembly enacted in the enacted budget). An estimate, not actual collections.";

// ---------------------------------------------------------------------------------------------
// Snapshots

function requireEdition(ctx: PlaceContext, doc: string, stage: "proposed" | "adopted"): void {
  const found = editionStage(ctx.pageText(doc, 1));
  if (found !== stage)
    throw new Error(`${doc}: the cover names the ${found} edition, not ${stage}`);
}

const TITLES = {
  all: /ALL FUNDS? EXPENDITURES/,
  general: /GENERAL REVENUE EXPENDITURES/,
  fte: /PERSONNEL|FTE POSITIONS/,
};

function sfoSnapshot(ctx: PlaceContext, y: Year, stage: "proposed" | "adopted"): BudgetSnapshot {
  const proposed = stage === "proposed";
  const doc = proposed ? sfoGov(y.fy) : sfoBae(y.fy);
  requireEdition(ctx, doc, stage);
  const pages = proposed ? y.gov : y.bae;
  const word = proposed ? "Governor" : "Enacted";
  const label = (page: number, title: RegExp) =>
    proposed ? govColumn(y.fy, printedTitle(ctx.pageText(doc, page), title)) : `FY${y.fy} Enacted`;
  const columnLabel = label(pages.all, TITLES.all);
  const spec = (
    id: string,
    pageList: number[],
    title: RegExp,
    measure: SummaryTableSpec["measure"],
    scope: SummaryTableSpec["scope"],
    basisKey: string,
  ): SummaryTableSpec => {
    // The budget year's column is headed "FY<year> <word>", or "FY<year>" over "<word>".
    for (const page of pageList) {
      const text = ctx.pageText(doc, page);
      const twoLine = new RegExp(`FY${y.fy}\\b[^\\n]*\\n[^\\n]*\\b${word}\\b`);
      if (!text.includes(`FY${y.fy} ${word}`) && !twoLine.test(text))
        throw new Error(`${doc} p${page}: no "FY${y.fy} ${word}" column`);
    }
    return {
      id,
      doc,
      pages: pageList,
      title,
      start: /^\s*(General Government|Public Safety)\s{2,}\S/,
      end: /^Grand Total$/,
      columns: 6,
      column: 4,
      columnLabel: label(pageList[0] ?? 0, title),
      // Each row's budget-year figure less its prior enacted figure is the printed change.
      changeCheck: { priorEnacted: 1, change: 5 },
      subtotals: SFO_SUBTOTALS,
      measure,
      scope,
      basisKey,
      precision: measure === "authorized_positions" ? 0.1 : 1,
      aliases: AGENCY_ALIASES,
    };
  };
  const otherBasis = !proposed && y.fy === 2026;
  const all = summaryTable(
    ctx,
    spec(
      "all-funds-by-agency",
      [pages.all],
      TITLES.all,
      "spending",
      "all_funds",
      otherBasis ? "ri-budget-sfo-fy2026" : "ri-budget",
    ),
  );
  const general = summaryTable(
    ctx,
    spec(
      "general-revenue-by-agency",
      [pages.general],
      TITLES.general,
      "spending",
      "general_fund",
      "ri-budget",
    ),
  );
  const tables: BudgetTable[] = [all, general];
  const totals: BudgetTotal[] = [
    totalOf(all, otherBasis ? FY2026_ALL_BASIS : ALL_BASIS),
    totalOf(general, GR_BASIS),
  ];
  const notes: string[] = [];
  if (otherBasis) {
    // The next year's book restates FY 2026 enacted on the usual basis: say how far apart they are.
    const nextDoc = sfoBae(y.fy + 1);
    const page = y.restatedIn?.page ?? 0;
    if (!ctx.pageText(nextDoc, page).includes(`FY${y.fy} Enacted`))
      throw new Error(`${nextDoc} p${page}: no "FY${y.fy} Enacted" column`);
    const restated = summaryTable(ctx, {
      id: "restated",
      doc: nextDoc,
      pages: [page],
      title: TITLES.all,
      start: /^\s*General Government\s{2,}\S/,
      end: /^Grand Total$/,
      columns: 6,
      column: 1,
      columnLabel: `FY${y.fy} Enacted`,
      subtotals: SFO_SUBTOTALS,
      measure: "spending",
      scope: "all_funds",
      basisKey: "ri-budget",
      precision: 1,
    }).total.amount;
    const fmt = (n: number) => `$${n.toLocaleString("en-US")}`;
    notes.push(
      `The Senate Fiscal Office's FY2026 all-funds table totals ${fmt(all.total.amount)}, ${fmt(all.total.amount - restated)} more than the FY2026 enacted total its FY2027 Budget as Enacted restates (${fmt(restated)}, the House Fiscal Advisory Staff's figure too); the difference is in other funds (the Department of Administration, Office of Energy Resources, Department of Corrections, Secretary of State and Department of Public Safety), and the book's executive summary calls the budget "the $14.3 billion spending plan". The table is recorded as printed, on its own basis, and is not comparable with other years' all-funds totals; general revenue spending is on the usual basis.`,
    );
  }
  // The Governor's FY 2027 budget proposed removing URI from the FTE cap; SFO's table prints URI at
  // the enacted level "for both the FY2026 revised budget and for FY2027", so its total is not the
  // Governor's cap.
  const adjusted =
    pages.fte !== null &&
    pages.fte.some((p) =>
      ctx.pageText(doc, p).replace(/\s+/g, " ").includes("elimination of the FTE cap"),
    );
  if (adjusted) {
    notes.push(
      "FTE positions are not recorded: the Governor recommended eliminating the University of Rhode Island's FTE cap, and the personnel table prints URI at the enacted level instead (its footnote says so), so the printed total is not the Governor's cap.",
    );
  } else if (pages.fte) {
    const fte = summaryTable(
      ctx,
      spec(
        "fte-positions-by-agency",
        pages.fte,
        TITLES.fte,
        "authorized_positions",
        "all_funds",
        "ri-fte-cap",
      ),
    );
    tables.push(fte);
    totals.push(totalOf(fte, FTE_BASIS));
    notes.push(
      'FTE positions are the caps the budget act sets ("Authorized positions (cap)"), not filled positions; the table includes the public higher education institutions\' positions supported by sponsored research.',
    );
  } else {
    notes.push(
      "FTE positions are not recorded: the book's personnel table prints no grand total, so its lines cannot be checked against one.",
    );
  }

  // Revenue: the surplus statement's revenues for the year (its last column).
  const sText = ctx.pageText(doc, pages.surplus);
  const header = sText
    .split("\n")
    .find((l) => new RegExp(`FY${y.fy}( Budget| Enacted| Governor)?\\s*$`).test(l));
  const surplusTitle = (sText.split("\n").find((l) => l.includes("SURPLUS")) ?? "").trim();
  if (!surplusTitle || !header)
    throw new Error(`${doc} p${pages.surplus}: no surplus statement ending in a FY${y.fy} column`);
  const printedHeader = (/FY\d{4}( Budget| Enacted| Governor)?\s*$/.exec(header)?.[0] ?? "").trim();
  const revColumn = proposed ? govColumn(y.fy, surplusTitle) : printedHeader;
  if (proposed && printedHeader !== `FY${y.fy} Governor`)
    throw new Error(`${doc} p${pages.surplus}: the last column is "${printedHeader}"`);
  const revRow = /^\s*((Total )?Revenues)\s+\$?[\d(]/m.exec(sText)?.[1] ?? "";
  const revenue = printedFigure(ctx, {
    doc,
    page: pages.surplus,
    pageLabel: printedFolio(sText),
    table: surplusTitle,
    row: revRow,
    column: revColumn,
    match: /^\s*(Total )?Revenues\s+\$?[\d(]/,
  });

  if (!proposed && y.hfas?.revenue) {
    // HFAS's General Revenues table by source, "FY <year> Enacted" (whole dollars).
    const hdoc = hfasBae(y.fy);
    requireEdition(ctx, hdoc, "adopted");
    const start = /^\s*(Audited|Draft)\s+Final\s+Governor\s+Consensus\s+Enacted\s*$/;
    requireHfasColumn(ctx, hdoc, y.hfas.revenue, start, 4, y.fy, "Enacted");
    const rev = summaryTable(ctx, {
      id: "general-revenues-by-source",
      doc: hdoc,
      pages: [y.hfas.revenue],
      title: /^General Revenues$/,
      start,
      end: /^Total General Revenues$/,
      columns: 5,
      column: 4,
      columnLabel: `FY ${y.fy} Enacted`,
      subtotals: HFAS_SUBTOTALS,
      skip: /^\s*(General Business Taxes|Sales and Use Taxes|Other Taxes)\s*$|^\s*Total Taxes\s/,
      measure: "revenue",
      scope: "general_fund",
      basisKey: "ri-general-revenues",
      precision: 1,
    });
    rev.title = "Budgeted revenue estimate (General Revenues)";
    if (rev.total.amount !== revenue.amount)
      throw new Error(
        `FY ${y.fy}: HFAS total general revenues ${rev.total.amount} is not SFO's ${revenue.amount}`,
      );
    tables.push(rev);
    totals.push(totalOf(rev, REV_BASIS));
    notes.push(
      `Budgeted revenue estimate by source: the House Fiscal Advisory Staff's General Revenues table, column "FY ${y.fy} Enacted" (the May Revenue Estimating Conference's consensus, printed beside it as "FY ${y.fy} Consensus" and not recorded, with the Assembly's revenue changes); its total equals the revenues in the Senate Fiscal Office's surplus statement.`,
    );
  } else {
    totals.push({
      measure: "revenue",
      scope: "general_fund",
      basisKey: "ri-general-revenues",
      basis: REV_BASIS,
      value: revenue,
    });
    const why = proposed
      ? "The Senate Fiscal Office prints the Governor's revenue by source only in millions."
      : y.hfas
        ? "The House Fiscal Advisory Staff's General Revenues table for this year prints its glyphs off upright, so the second reading cannot confirm it, and the Senate Fiscal Office prints revenue by source only in millions."
        : "The Senate Fiscal Office prints revenue by source only in millions, and the House Fiscal Advisory Staff's Budget as Enacted for this year is not posted.";
    notes.push(
      `Budgeted revenue estimate: the revenues for the year in the ${surplusTitle} (column "${printedHeader}"), total only. ${why}`,
    );
  }

  if (proposed) {
    notes.unshift(
      `The Governor's budget as introduced (${y.bill}), as the Senate Fiscal Office's analysis of the Governor's budget prints it (summary tables, column "FY${y.fy} Governor"; the reader requires each row's figure less its prior enacted figure to equal the printed change). The Governor's own budget documents (omb.ri.gov) refuse automated requests (HTTP 403, a Cloudflare challenge). Amendments the Governor requested later in the session (Governor's Budget Amendments) are not included.`,
    );
  } else {
    notes.unshift(
      `The budget as enacted (${y.bill}, Substitute A${y.act.includes("Amended") ? ", as amended" : ""}), as the Senate Fiscal Office's Budget as Enacted prints it (summary tables, column "FY${y.fy} Enacted"; the reader requires each row's figure less its prior enacted figure to equal the printed change).`,
      y.hfas
        ? `Vetoes: the Governor of Rhode Island has no item veto, and the House Fiscal Advisory Staff reports that ${y.hfas.becameLaw}; there are no sustained vetoes, so nothing is subtracted.`
        : "Vetoes: the Governor of Rhode Island has no item veto, so an enacted budget act carries no sustained item vetoes; nothing is subtracted.",
      ...(y.extraNotes ?? []),
    );
  }
  return {
    id: `fy${y.fy}-${stage}`,
    fiscalYear: y.fy,
    stage,
    stageLabel: proposed
      ? "Governor's proposal, as presented in the Senate Fiscal Office's Governor's Budget Analysis"
      : "Enacted budget",
    role: "budget_year",
    columnLabel,
    totals,
    tables,
    notes,
  };
}

/** Personnel tables whose figures the second reading confirms by the pdftotext -raw re-read. */
const PERSONNEL_ALTERNATES: { doc: string; table: string }[] = [
  { doc: sfoBae(2027), table: "PERSONNEL" },
  { doc: sfoBae(2024), table: "PERSONNEL" },
  { doc: sfoBae(2023), table: "PERSONNEL" },
];

/** The same for single figures and tables of the Governor's analyses (built once the alias lands). */
const GOV_ALTERNATES: { doc: string; table: string; reason: string }[] = [
  {
    doc: sfoGov(2026),
    table: "GENERAL REVENUE SURPLUS",
    reason:
      "pdfplumber reads this page's characters as not upright (each glyph's text matrix is a hair off) and splits every word; pdftotext -raw prints the row whole.",
  },
];

// ---------------------------------------------------------------------------------------------
// Cycles

const cycleLabel = (fy: number) => `Fiscal year ${fy} (July 1, ${fy - 1} to June 30, ${fy})`;

function cycle(ctx: PlaceContext, y: Year): CycleDraft {
  const events = y.events.map(({ quote, ...e }) => {
    if (y.hfas) {
      const doc = hfasBae(y.fy);
      return quotedEvent(ctx, {
        ...e,
        status: "held",
        receipt: {
          doc,
          page: y.hfas.dates,
          pageLabel: printedFolio(ctx.pageText(doc, y.hfas.dates)),
          table: "Statewide Overview",
          row: null,
          column: null,
          quote,
        },
      });
    }
    if (!y.html) throw new Error(`FY ${y.fy}: an event with no source`);
    return quotedEvent(ctx, {
      ...e,
      status: "held",
      receipt: {
        doc: y.html.id,
        page: null,
        pageLabel: "General Assembly budget page",
        table: "Budget",
        row: null,
        column: null,
        quote,
      },
    });
  });
  const gov = SFO_GOV_READY(y.fy);
  const dates = y.hfas
    ? "Dates: the House Fiscal Advisory Staff's Budget as Enacted states the bill's introduction, the House Finance Committee's recommendation, both chambers' passage and the Governor's action."
    : y.html
      ? "Dates: the General Assembly's budget page gives the date of the Governor's proposal; no dated source for the legislative steps and the signing was read (the House Fiscal Advisory Staff's statement of dates is in its Budget as Enacted, not posted for this year)."
      : "Dates: none recorded; no dated source for this year's proposal, legislative steps or signing was read (the House Fiscal Advisory Staff's statement of dates is in its Budget as Enacted, not posted for this year).";
  return {
    cycle: `fy${y.fy}`,
    cycleLabel: cycleLabel(y.fy),
    cadence: "annual",
    events,
    snapshots: [...(gov ? [sfoSnapshot(ctx, y, "proposed")] : []), sfoSnapshot(ctx, y, "adopted")],
    notes: [
      "Rhode Island enacts one annual budget. Each snapshot's stage comes from the book's edition (its cover): the Senate Fiscal Office's analysis of the Governor's budget is the proposal, its Budget as Enacted the adopted budget.",
      ...(gov
        ? []
        : [
            `The Governor's proposal is printed in the Senate Fiscal Office's analysis of the Governor's budget under the column "FY${y.fy} Governor", which names no stage; it is recorded once the stage alias requested in docs/budgets-requests.md (Rhode Island) is approved. The Governor's own documents (omb.ri.gov) refuse automated requests.`,
          ]),
      dates,
    ],
  };
}

export const RHODE_ISLAND: PlaceBudgetSpec = {
  placeId: "44",
  placeName: "Rhode Island",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  // pdfplumber sets the first digit of some FTE figures apart where a column follows ("6 57.6" for
  // 657.6); those personnel tables are confirmed by the exact pdftotext -raw re-read of each row.
  secondReadingAlternates: [
    ...PERSONNEL_ALTERNATES.map(({ doc, table }) => ({
      doc,
      table,
      reason:
        'pdfplumber sets the first digit of some FTE figures apart from the rest ("6 57.6" for 657.6); pdftotext -raw prints each row whole.',
    })),
    ...GOV_ALTERNATES.filter((a) => SFO_GOV_READY(Number(a.doc.slice(-4)))),
  ].map((a) => ({ ...a, method: "pdftotext-raw" as const })),
  cycles: (ctx) => YEARS.map((y) => cycle(ctx, y)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "The budget counts benefit payments from the employment security (unemployment insurance) and temporary disability insurance trust funds, in the Department of Labor and Training's other funds; Census counts insurance trust spending outside general expenditure.",
          "The budget is the enacted plan for the year; Census counts what was spent, including federal funds (State Fiscal Recovery and other pandemic-era grants) spent in the year from earlier years' appropriations and reappropriations.",
          "Capital projects financed from general obligation bond proceeds are largely outside the budget's appropriations; Census counts capital outlay in the year spent.",
          "Internal service funds billed to agencies are budgeted in the paying agencies; Census counts each dollar once.",
        ],
      },
    ],
    unavailable: null,
  },
};
