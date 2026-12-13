// Vermont (state government). Fiscal year July 1 to June 30, named for the year it ends. Vermont
// budgets one year at a time: the Governor presents a recommended budget to the General Assembly
// in January, and the Assembly passes the appropriations act (the "Big Bill") in May or June. The
// Governor may sign it, let it become law, or veto the whole bill (Vermont has no line-item veto);
// a vetoed bill becomes law only if both chambers override, and otherwise a replacement bill is
// passed. In December or January the Governor proposes a Budget Adjustment of the year's act.
//
// What each snapshot reads (documents in ./documents.ts, readers in ./afdeta.ts and ./summary.ts);
// the stage comes from the document's edition, never from a column heading:
// - Proposed: the Governor's recommended AFDETA, the appropriations bill by section with each
//   section's sources of funds, read from the "Governor's Recommend" column: every section's
//   Total and General fund line (by section), the function totals (by function), and the
//   "TOTALS - ALL APPROPRIATIONS" block (by fund, and the totals). The General Fund Summary of the
//   Governor's budget summary gives the budgeted revenue estimate: the consensus revenue forecast
//   (Emergency Board) the recommendation rests on, and the General Fund's sources.
// - Adopted: the same tables from the AFDETA of the Governor's Budget Adjustment for that year,
//   first figure column, "Conference Committee As Passed": the appropriations act as passed, before
//   the adjustment. The act itself (legislature.vermont.gov) and the Joint Fiscal Office's
//   summaries (ljfo.vermont.gov) could not be read from the workspace, so these snapshots are the
//   act as DFM restates it, labeled so (role prior_year_restated, per the lead's ruling on
//   restated figures). The Budget Adjustment worksheet's heading names the act ("2025 Act. 27").
// - Vetoes (the lead's clarification): Finance's "As Passed" column restates the act the worksheet
//   names, so a bill whose veto was sustained (and never became an act) is not in it, and an act
//   passed over a veto is. Nothing is subtracted.
// - Dates: the date the Governor presented the recommendation, from the budget summary's
//   "Total Appropriations History" notes. The act's passage and signature are on
//   legislature.vermont.gov, which could not be read, so they are not recorded.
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
import { readAfdeta, type Afdeta, type AfdetaLine, type AfdetaRow } from "./afdeta.ts";
import { DOCUMENTS, YEARS, ids, type VtYear } from "./documents.ts";
import {
  readGeneralFundSources,
  readPresentedDate,
  readWorksheetAct,
  type SummaryFigure,
} from "./summary.ts";

type Stage = BudgetSnapshot["stage"];

const BASIS = {
  act: {
    key: "vt-appropriations-act",
    text: 'Every appropriation in the appropriations act (the Big Bill), all sources of funds: the base sections by function and the one-time and other sections, as the AFDETA\'s "TOTALS - ALL APPROPRIATIONS" adds them. Internal service funds, interdepartmental transfers and the Global Commitment fund (Medicaid, paid to the Agency of Human Services from other appropriations) are counted where each is appropriated, so they appear twice. Appropriations in other acts of the session (the AFDETA\'s "Other Bills") and capital appropriations (the Capital Bill) are not included',
  },
  base: {
    key: "vt-appropriations-act-base-sections",
    text: "The appropriations act's base sections, by function (the AFDETA's \"TOTALS APPROPRIATIONS SECTIONS\"), without its one-time and other sections; all sources of funds, with internal service funds, interdepartmental transfers and the Global Commitment fund counted where each is appropriated",
  },
  revenue: {
    key: "vt-consensus-general-fund-revenue",
    text: "Budgeted revenue estimate: General Fund revenue under current law as forecast by the Emergency Board (the consensus forecast of the administration's and the Joint Fiscal Office's economists) that the Governor's recommendation rests on, as the General Fund Summary prints it ($ millions to two decimals). An estimate, not collections",
  },
  sources: {
    key: "vt-general-fund-sources",
    text: "Budgeted revenue estimate: every General Fund source the Governor's recommendation counts on, as the General Fund Summary lists it: the consensus revenue forecast, direct applications, reversions, recommended revenue changes, property transfer tax and the balance carried forward from the year before ($ millions to two decimals). An estimate, not collections",
  },
};

const proposedColumn = (fy: number) => `${fy} Governor's Recommend`;
const adoptedColumn = (fy: number) =>
  `Fiscal Year ${fy} Budget Adjustment AFDETA: Conference Committee As Passed`;

interface Edition {
  doc: string;
  stage: Stage;
  column: string;
}

/** A section's title without the codes some rows print in front of it. */
const cleanTitle = (title: string) =>
  title
    .replace(/^.*\b\d{10}\s+/, "")
    .replace(/\s+/g, " ")
    .trim();

function readEdition(ctx: PlaceContext, doc: string): Afdeta {
  const pages = ctx.doc(doc).document.pages ?? 0;
  const texts: string[] = [];
  for (let p = 1; p <= pages; p++) texts.push(ctx.pageText(doc, p));
  return readAfdeta(texts, 0, doc);
}

function afdetaSnapshot(
  ctx: PlaceContext,
  fy: number,
  ed: Edition,
  a: Afdeta,
): { totals: BudgetTotal[]; tables: BudgetTable[] } {
  const billTable = `${fy} APPROPRIATIONS BILL`;
  const cite = (row: AfdetaRow): BudgetCite => ({
    doc: ed.doc,
    page: row.page,
    pageLabel: `PDF page ${row.page}`,
    table: billTable,
    row: `${row.section ? `${row.section} ` : ""}${cleanTitle(row.title)}: ${row.label}`,
    column: ed.column,
  });
  const value = (row: AfdetaRow | null, what: string): BudgetValue => {
    const f = row?.cells[0];
    if (!row || !f) throw new Error(`${ed.doc}: ${what} prints no figure`);
    return { amount: f.value, receipt: cite(row) };
  };
  const total = (
    scope: BudgetTotal["scope"],
    basis: { key: string; text: string },
    v: BudgetValue,
  ): BudgetTotal => ({
    measure: "spending",
    scope,
    basisKey: basis.key,
    basis: basis.text,
    value: v,
  });

  const actAll = value(a.totals.total, "TOTALS - ALL APPROPRIATIONS: Total");
  const actGf = value(a.totals.generalFund, "TOTALS - ALL APPROPRIATIONS: General fund");
  const baseAll = value(a.baseTotals.total, "TOTALS APPROPRIATIONS SECTIONS: Total");
  const baseGf = value(a.baseTotals.generalFund, "TOTALS APPROPRIATIONS SECTIONS: General fund");

  // Lines named by section title; a title printed for two sections takes its section number.
  const named = (ls: { title: string; section: string | null; row: AfdetaRow }[]): BudgetLine[] => {
    const count = new Map<string, number>();
    for (const l of ls) {
      const k = normalizeLabel(cleanTitle(l.title)).key;
      count.set(k, (count.get(k) ?? 0) + 1);
    }
    return ls.flatMap((l) => {
      const f = l.row.cells[0];
      if (!f || f.value === 0) return [];
      const title = cleanTitle(l.title);
      const n = normalizeLabel(title);
      const unique = (count.get(n.key) ?? 0) === 1;
      const name = unique ? n : normalizeLabel(`${title} (Sec. ${l.section ?? "n/a"})`);
      return [
        { key: name.key, name: name.name, original: title, amount: f.value, receipt: cite(l.row) },
      ];
    });
  };
  const sectionLines = (pick: (s: AfdetaLine) => AfdetaRow | null) =>
    named(
      a.sections.flatMap((s) => {
        const row = pick(s);
        return row ? [{ title: s.total.title, section: s.total.section, row }] : [];
      }),
    );
  const functionLines = (pick: (s: AfdetaLine) => AfdetaRow | null): BudgetLine[] =>
    a.functions.flatMap((fn) => {
      const row = pick(fn);
      const f = row?.cells[0];
      if (!row || !f || f.value === 0) return [];
      const printed = fn.total.title;
      const n = normalizeLabel(printed.replace(/^Total\s+/i, ""));
      return [{ key: n.key, name: n.name, original: printed, amount: f.value, receipt: cite(row) }];
    });
  const fundLines: BudgetLine[] = a.totals.sources.flatMap((r) => {
    const f = r.cells[0];
    if (!f || f.value === 0) return [];
    return [{ ...normalizeLabel(r.label), original: r.label, amount: f.value, receipt: cite(r) }];
  });

  const table = (
    id: string,
    scope: BudgetTable["scope"],
    dimension: BudgetTable["dimension"],
    basis: { key: string },
    title: string,
    tot: BudgetValue,
    lines: BudgetLine[],
  ): BudgetTable => ({
    id,
    measure: "spending",
    scope,
    dimension,
    basisKey: basis.key,
    precision: 1,
    title,
    total: tot,
    lines,
  });
  return {
    totals: [
      total("all_funds", BASIS.act, actAll),
      total("general_fund", BASIS.act, actGf),
      total("all_funds", BASIS.base, baseAll),
      total("general_fund", BASIS.base, baseGf),
    ],
    tables: [
      table(
        "appropriations-by-section",
        "all_funds",
        "department",
        BASIS.act,
        `${billTable}: each section's Total, all funds (AFDETA)`,
        actAll,
        sectionLines((s) => s.total),
      ),
      table(
        "general-fund-by-section",
        "general_fund",
        "department",
        BASIS.act,
        `${billTable}: each section's General fund (AFDETA)`,
        actGf,
        sectionLines((s) => s.generalFund),
      ),
      table(
        "appropriations-by-fund",
        "all_funds",
        "fund",
        BASIS.act,
        `${billTable}: TOTALS - ALL APPROPRIATIONS, source of funds (AFDETA)`,
        actAll,
        fundLines,
      ),
      table(
        "appropriations-by-function",
        "all_funds",
        "category",
        BASIS.base,
        `${billTable}: function totals, all funds (AFDETA)`,
        baseAll,
        functionLines((s) => s.total),
      ),
      table(
        "general-fund-by-function",
        "general_fund",
        "category",
        BASIS.base,
        `${billTable}: function totals, General fund (AFDETA)`,
        baseGf,
        functionLines((s) => s.generalFund),
      ),
    ],
  };
}

function findPage(ctx: PlaceContext, doc: string, test: (text: string) => boolean): number {
  const pages = ctx.doc(doc).document.pages ?? 0;
  for (let p = 1; p <= pages; p++) if (test(ctx.pageText(doc, p))) return p;
  throw new Error(`${doc}: no page found`);
}

/** "printed page 21", from the "Page 21" folio at the foot of a budget summary page. */
function summaryPageLabel(ctx: PlaceContext, doc: string, page: number): string {
  const m = /^\s*Page (\d{1,3})\s*$/m.exec(
    ctx.pageText(doc, page).split("\n").slice(-6).join("\n"),
  );
  return m ? `printed page ${m[1]}` : `PDF page ${page}`;
}

const millions = (v: number) => Math.round(v * 1_000_000);

/** Years whose General Fund sources by line the second reading cannot confirm (see the note). */
const SOURCES_UNREAD = new Set([2023]);

function proposedRevenue(
  ctx: PlaceContext,
  y: VtYear,
): { totals: BudgetTotal[]; tables: BudgetTable[]; note: string } {
  const doc = ids(y.fy).summary;
  const page = findPage(ctx, doc, (t) =>
    /^\s*General Fund Summary/.test(t.split("\n").slice(0, 3).join("\n")),
  );
  const gf = readGeneralFundSources(ctx.pageText(doc, page), y.fy);
  const pageLabel = summaryPageLabel(ctx, doc, page);
  const title = "General Fund Summary ($ millions): Sources";
  const column = `General Fund Summary: ${gf.column}`;
  const cite = (f: SummaryFigure): BudgetCite => ({
    doc,
    page,
    pageLabel,
    table: title,
    row: f.label,
    column,
  });
  const v = (f: SummaryFigure): BudgetValue => ({ amount: millions(f.value), receipt: cite(f) });
  const totalSources = v(gf.total);
  return {
    totals: [
      {
        measure: "revenue",
        scope: "general_fund",
        basisKey: BASIS.revenue.key,
        basis: BASIS.revenue.text,
        value: v(gf.revenue),
      },
      {
        measure: "revenue",
        scope: "general_fund",
        basisKey: BASIS.sources.key,
        basis: BASIS.sources.text,
        value: totalSources,
      },
    ],
    tables: SOURCES_UNREAD.has(y.fy)
      ? []
      : [
          {
            id: "general-fund-sources",
            measure: "revenue",
            scope: "general_fund",
            dimension: "source",
            basisKey: BASIS.sources.key,
            precision: 10_000,
            title: "Budgeted revenue estimate (General Fund Summary: Sources)",
            total: totalSources,
            lines: gf.sources.map((f) => ({
              ...normalizeLabel(f.label),
              original: f.label,
              amount: millions(f.value),
              receipt: cite(f),
            })),
          },
        ],
    note: `${SOURCES_UNREAD.has(y.fy) ? 'The General Fund sources by line are left out for this year: pdfplumber, the second reading, splits the first digit from three of the page\'s figures ("7 5.07" for 75.07), so they cannot be confirmed; the revenue forecast and the total of sources are confirmed and recorded. ' : ""}Revenue: "${gf.revenue.label}" in the General Fund Summary ($${gf.revenue.printed} million) is the consensus forecast of the Emergency Board that the Governor's recommendation rests on, recorded as "Budgeted revenue estimate (General Fund Summary)"; the summary's General Fund sources, which add direct applications, reversions, recommended revenue changes and the balance carried forward ($${gf.total.printed} million in all), are recorded on their own basis. The Transportation and Education Funds' revenue is not recorded.`,
  };
}

function presentedEvent(ctx: PlaceContext, y: VtYear): BudgetEvent {
  const doc = ids(y.fy).summary;
  const page = findPage(ctx, doc, (t) => readPresentedDate(t) !== null);
  const d = readPresentedDate(ctx.pageText(doc, page));
  if (!d) throw new Error(`${doc}: no presentation date`);
  return quotedEvent(ctx, {
    kind: "proposed_released",
    date: d.iso,
    label: `The Governor presents the Fiscal Year ${y.fy} recommended budget to the General Assembly`,
    status: "held",
    receipt: {
      doc,
      page,
      pageLabel: summaryPageLabel(ctx, doc, page),
      table: "Total Appropriations History (All Funds): notes",
      row: "(b)",
      column: null,
      quote: d.quote,
    },
  });
}

function cycleFor(ctx: PlaceContext, y: VtYear): CycleDraft {
  const id = ids(y.fy);
  const gov = readEdition(ctx, id.govRec);
  const govEd: Edition = { doc: id.govRec, stage: "proposed", column: proposedColumn(y.fy) };
  const proposed = afdetaSnapshot(ctx, y.fy, govEd, gov);
  const revenue = proposedRevenue(ctx, y);
  const otherBills =
    "Not included: appropriations the AFDETA lists after the act as \"Other Bills\" (other acts of the session, such as pay acts), the Capital Bill, and the Transportation Fund's and Education Fund's revenue.";
  const tablesNote =
    "Read from the AFDETA (DFM's line-by-line report of the appropriations bill): each section's Total and General fund lines, the function totals and the \"TOTALS - ALL APPROPRIATIONS\" block. The sections add up to the function totals and to the TOTALS rows exactly, all funds and General Fund. All funds count internal service funds, interdepartmental transfers and the Global Commitment fund where each is appropriated, so those dollars appear twice; each is a line of the table by fund.";
  const snapshots: BudgetSnapshot[] = [
    {
      id: `fy${y.fy}-proposed`,
      fiscalYear: y.fy,
      stage: "proposed",
      stageLabel: "Governor's Recommended Budget",
      role: "budget_year",
      columnLabel: govEd.column,
      totals: [...proposed.totals, ...revenue.totals],
      tables: [...proposed.tables, ...revenue.tables],
      notes: [
        `The Governor's recommended appropriations bill, as the Department of Finance and Management's AFDETA prints it (column "${govEd.column}").`,
        tablesNote,
        revenue.note,
        otherBills,
        "Positions (FTE) are not recorded: the AFDETA and the budget summary print none.",
      ],
    },
  ];
  const cycleNotes = [
    `Fiscal year ${y.fy} runs from July 1, ${y.fy - 1} to June 30, ${y.fy}. Vermont budgets one year at a time.`,
  ];
  if (y.adjustment) {
    const ws = readWorksheetAct(ctx.pageText(id.worksheet, 1));
    if (ws.year !== y.fy - 1)
      throw new Error(`${id.worksheet}: names ${ws.act}, not an act of the ${y.fy - 1} session`);
    const act = `Act ${ws.number} of ${ws.year}`;
    const baa = readEdition(ctx, id.adjustment);
    const baaEd: Edition = { doc: id.adjustment, stage: "adopted", column: adoptedColumn(y.fy) };
    const adopted = afdetaSnapshot(ctx, y.fy, baaEd, baa);
    const worksheetUrl = ctx.doc(id.worksheet).spec.url;
    snapshots.push({
      id: `fy${y.fy}-adopted`,
      fiscalYear: y.fy,
      stage: "adopted",
      stageLabel: `Appropriations act as passed (${act}), as restated in the Governor's Fiscal Year ${y.fy} Budget Adjustment`,
      role: "prior_year_restated",
      columnLabel: baaEd.column,
      totals: adopted.totals,
      tables: adopted.tables,
      notes: [
        `Enacted, as restated in the Governor's Budget Adjustment: the "Conference Committee As Passed" column of the AFDETA of the Fiscal Year ${y.fy} Budget Adjustment, the appropriations act as passed before the Governor's adjustment. The Budget Adjustment worksheet (${worksheetUrl}) heads its "As Passed" row "${ws.act}" (${ws.title}). The act itself is on legislature.vermont.gov, which reset the connection from this workspace, and the Joint Fiscal Office's "as passed" summaries are on ljfo.vermont.gov, which sends an incomplete certificate chain (curl: "unable to get local issuer certificate"); neither could be read, so the act is recorded as the Department of Finance and Management restates it.`,
        `Vetoes: nothing to subtract. Vermont's Governor can veto only a whole bill; a bill whose veto is sustained never becomes an act, and an act passed over a veto is law. The As Passed column restates ${act}, the act in force, so a sustained veto is not in it. The bill's history (signature, veto or override) is on legislature.vermont.gov and is not checked here.`,
        tablesNote,
        `Supplemental appropriations are not included: the Governor's adjustment and the Budget Adjustment Act that follows amend the act and are in later columns of the same report.`,
        otherBills,
        "Revenue is not recorded for the enacted budget: the consensus forecast the act rests on (the Emergency Board's May forecast) is published by the Joint Fiscal Office, which could not be read. Positions (FTE) are not recorded.",
      ],
    });
  } else if (y.noAdopted) cycleNotes.push(y.noAdopted);
  return {
    cycle: `fy${y.fy}`,
    cycleLabel: `Fiscal year ${y.fy} (July 1, ${y.fy - 1} to June 30, ${y.fy})`,
    cadence: "annual",
    events: [presentedEvent(ctx, y)],
    snapshots,
    notes: cycleNotes,
  };
}

export const VERMONT: PlaceBudgetSpec = {
  placeId: "50",
  placeName: "Vermont",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  secondReadingFingerprint: true,
  cycles: (ctx) => YEARS.map((y) => cycleFor(ctx, y)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "The budget figure is every appropriation in the Fiscal Year 2024 appropriations act (2023 Act 78) as the Governor's Budget Adjustment restates it, all sources of funds; Census counts what the state spent after the year.",
          "Counted twice in the budget figure, once in Census: the Global Commitment fund (Medicaid paid from the Agency of Human Services' Global Commitment appropriation to the departments that run the programs, funded from General Fund, federal and other appropriations), internal service funds (fleet, information technology, insurance, billed to the departments that pay for them from their own appropriations) and interdepartmental transfers. The act's table by fund gives each.",
          "Not in the budget figure: appropriations in other acts of the session (pay acts and other bills), capital construction (the Capital Bill, financed by general obligation bonds), the Budget Adjustment Act's supplemental appropriations, and spending carried forward from earlier years; Census counts that spending.",
          "Census general expenditure leaves out utilities, liquor stores and insurance trusts; the act's pension trust and enterprise fund appropriations are partly of that kind.",
        ],
      },
    ],
    unavailable: null,
  },
};
