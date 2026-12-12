// Washington (state government). Fiscal year July 1 to June 30, named for the year it ends. The
// operating budget is biennial: in December before an odd-numbered year's session the Governor
// proposes a budget for the next biennium, which is introduced in January as a bill "by request of
// Office of Financial Management"; the Legislature passes an omnibus operating appropriations act
// by the end of April (or in special session), and the Governor signs it with partial vetoes. Each
// fiscal year of the biennium is its own snapshot (role biennium_year). Supplemental budgets passed
// in later sessions amend the enacted budget and are not recorded (see each cycle's notes).
//
// Figures come from the bills themselves, read by ./bill.ts, as the Legislature publishes them at
// lawfilesext.leg.wa.gov:
// - Proposed: the Governor's budget bill as introduced (SB 5167 in 2025, SB 5187 in 2023, SB 5092
//   in 2021, HB 1109 in 2019, HB 1067 in 2017). The stage comes from the edition: the bill as
//   introduced by request of the Office of Financial Management (in 2021, of the Office of the
//   Governor) is the Governor's proposal. Its header needs the alias in ./aliases.ts.
// - Adopted: the enacted session law (ESSB 5167, Chapter 424, Laws of 2025, and so on), with the
//   Governor's vetoes marked. Sections vetoed in full are left out; sections vetoed in part keep
//   their appropriations (those vetoes strike provisos).
//
// What a fiscal year can hold. Washington's operating acts appropriate only the General
// Fund—State by fiscal year ("General Fund—State Appropriation (FY 2026)"). Every other account
// (General Fund—Federal, General Fund—Private/Local, Education Legacy Trust, Opportunity
// Pathways, and about 300 others) is appropriated for the biennium as a whole, and each section's
// TOTAL APPROPRIATION is a two-year figure. A two-year figure is not a fiscal-year figure
// (docs/budgets-adding-a-place.md), so each snapshot holds the General Fund—State appropriations
// by section, and nothing on an all-funds basis. The acts print no total across sections; each
// snapshot's total is the sum of the lines the act prints, recorded as a derived figure citing
// every line (as Connecticut's all-funds totals are).
//
// The reader checks itself against each bill: every appropriation block's account lines add to its
// printed TOTAL APPROPRIATION, except the blocks listed in `mismatches` below, where the bill's own
// printed figures do not add (typographical errors in the bills, each confirmed by pdfplumber); and
// every General Fund—State line for the biennium's two years printed anywhere in the bill is read.
//
// Not recorded, and why:
// - All funds, by agency or in total, for a fiscal year: not appropriated by fiscal year (above).
//   The Legislature's LEAP summaries on fiscal.wa.gov (Statewide Summary, Agency Detail, 3-Way
//   Comparison) print "Funds Subject to Outlook" and "Total Budgeted" for the biennium only.
// - Revenue and positions: the operating act appropriates; it does not adopt revenue or print FTEs.
//   The four-year balance sheets (the Legislature's outlook prepared for the conference budget, the
//   Office of Financial Management's balance sheets, the Economic and Revenue Forecast Council's
//   budget outlooks) print revenue by fiscal year only for the near general fund as a whole, and
//   ofm.wa.gov and erfc.wa.gov answer HTTP 403 to the workspace, so the Governor's own budget
//   documents (highlights, recommendation summaries, balance sheets) cannot be downloaded with a
//   receipt.
// - The date each Governor released the proposal (December, on ofm.wa.gov and governor.wa.gov, both
//   HTTP 403); the proposal's events start with its prefiling.
// - The 2027-29 biennium: on 2026-12-12 OFM's 2027-29 budget page (read in a browser) listed only
//   agency requests and instructions, no Governor's proposal, so 2025-27 is the current cycle.
import { execFileSync } from "node:child_process";
import type {
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { quotedEvent } from "../lib/build.ts";
import { nameKey, tidyName } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  blockMismatches,
  countGeneralFundStateLines,
  generalFundState,
  readBill,
  type BillReading,
  type BillSection,
  type BlockMismatch,
} from "./bill.ts";

const LEGISLATURE = "Washington State Legislature";
const TERMS =
  "Public record of the State of Washington, published by the Washington State Legislature; no license stated, reused as a public record with attribution";
const LAWFILES = "https://lawfilesext.leg.wa.gov/biennium";

type Stage = BudgetSnapshot["stage"];

interface Edition {
  doc: DocumentSpec;
  /** The edition as the column header names it: "SB 5167 as introduced, by request of Office of Financial Management". */
  edition: string;
  /** The snapshot's stage label. */
  stageLabel: string;
  /** Blocks whose printed lines do not add to their printed total (the bill's own errors). */
  mismatches: BlockMismatch[];
}

interface Quote {
  date: string;
  quote: string;
}

interface Biennium {
  cycle: string;
  years: [number, number];
  proposed: Edition;
  adopted: Edition;
  /** The bill status page of the Governor's bill (app.leg.wa.gov). */
  status: DocumentSpec;
  /** The Governor's bill: "SB 5167". */
  bill: string;
  /** The enacted bill: "ESSB 5167". */
  act: string;
  prefiled: Quote;
  hearing: Quote & { committee: string };
  passed: { date: string; quotes: [string, string] };
  approved: Quote;
  notes: string[];
}

function billPdf(
  biennium: string,
  chamber: "House" | "Senate",
  number: string,
  coversYear: number,
  title: string,
): DocumentSpec {
  return {
    id: `wa-${chamber === "House" ? "hb" : "sb"}${number}-${coversYear - 1}-introduced`,
    title,
    publisher: LEGISLATURE,
    url: `${LAWFILES}/${biennium}/Pdf/Bills/${chamber}%20Bills/${number}.pdf`,
    format: "pdf",
    file: `${chamber === "House" ? "hb" : "sb"}${number}-${coversYear - 1}-introduced.pdf`,
    coversYear,
    terms: TERMS,
  };
}

function sessionLaw(
  biennium: string,
  chamber: "House" | "Senate",
  number: string,
  coversYear: number,
  title: string,
): DocumentSpec {
  return {
    id: `wa-${number}-session-law-${coversYear - 1}`,
    title,
    publisher: LEGISLATURE,
    url: `${LAWFILES}/${biennium}/Pdf/Bills/Session%20Laws/${chamber}/${number}-S.SL.pdf`,
    format: "pdf",
    file: `${number}-S.SL-${coversYear - 1}.pdf`,
    coversYear,
    terms: TERMS,
  };
}

function statusPage(number: string, year: number, bill: string): DocumentSpec {
  return {
    id: `wa-bill-status-${number}-${year}`,
    title: `Washington State Legislature: Bill Summary, ${bill} (${year} session)`,
    publisher: LEGISLATURE,
    url: `https://app.leg.wa.gov/billsummary?BillNumber=${number}&Year=${year}`,
    format: "html",
    file: `bill-status-${number}-${year}.html`,
    coversYear: year + 1,
    terms: TERMS,
  };
}

const OFM_REQUEST = "by request of Office of Financial Management";
const GOVERNOR_REQUEST = "by request of Office of the Governor";

// ---- the five bienniums ----

const BIENNIUMS: Biennium[] = [
  {
    cycle: "fy2026-2027",
    years: [2026, 2027],
    bill: "SB 5167",
    act: "ESSB 5167",
    proposed: {
      doc: billPdf(
        "2025-26",
        "Senate",
        "5167",
        2026,
        "Senate Bill 5167 (2025 Regular Session), as introduced by request of Office of Financial Management: the Governor's proposed 2025-2027 operating budget",
      ),
      edition: `SB 5167 as introduced, ${OFM_REQUEST}`,
      stageLabel: "Governor's proposed budget (SB 5167 as introduced)",
      mismatches: [],
    },
    adopted: {
      doc: sessionLaw(
        "2025-26",
        "Senate",
        "5167",
        2026,
        "Engrossed Substitute Senate Bill 5167, Chapter 424, Laws of 2025 (partial veto): the enacted 2025-2027 operating budget",
      ),
      edition: "ESSB 5167, Chapter 424, Laws of 2025",
      stageLabel: "Enacted budget (ESSB 5167, Chapter 424, Laws of 2025)",
      mismatches: [],
    },
    status: statusPage("5167", 2025, "SB 5167"),
    prefiled: { date: "2025-01-08", quote: "Jan 8 Prefiled for introduction." },
    hearing: {
      date: "2025-01-14",
      quote: "Jan 14 Public hearing in the Senate Committee on Ways & Means",
      committee: "the Senate Ways & Means Committee",
    },
    passed: {
      date: "2025-04-27",
      quotes: ["Passed by the Senate April 27, 2025", "Passed by the House April 27, 2025"],
    },
    approved: { date: "2025-05-20", quote: "Approved May 20, 2025" },
    notes: [
      "The 2026 supplemental operating budget (ESSB 5998, 2026 session) amended these appropriations; supplemental budgets amend the adopted budget and are not recorded here.",
      "The Governor's bill was prefiled in January 2025 by request of the Office of Financial Management under the outgoing Governor, Jay Inslee; the enacted act was approved by Governor Bob Ferguson (session law cover).",
    ],
  },
  {
    cycle: "fy2024-2025",
    years: [2024, 2025],
    bill: "SB 5187",
    act: "ESSB 5187",
    proposed: {
      doc: billPdf(
        "2023-24",
        "Senate",
        "5187",
        2024,
        "Senate Bill 5187 (2023 Regular Session), as introduced by request of Office of Financial Management: the Governor's proposed 2023-2025 operating budget",
      ),
      edition: `SB 5187 as introduced, ${OFM_REQUEST}`,
      stageLabel: "Governor's proposed budget (SB 5187 as introduced)",
      mismatches: [],
    },
    adopted: {
      doc: sessionLaw(
        "2023-24",
        "Senate",
        "5187",
        2024,
        "Engrossed Substitute Senate Bill 5187, Chapter 475, Laws of 2023 (partial veto): the enacted 2023-2025 operating budget",
      ),
      edition: "ESSB 5187, Chapter 475, Laws of 2023",
      stageLabel: "Enacted budget (ESSB 5187, Chapter 475, Laws of 2023)",
      mismatches: [],
    },
    status: statusPage("5187", 2023, "SB 5187"),
    prefiled: { date: "2023-01-06", quote: "Jan 6 Prefiled for introduction." },
    hearing: {
      date: "2023-01-10",
      quote: "Jan 10 Public hearing in the Senate Committee on Ways & Means",
      committee: "the Senate Ways & Means Committee",
    },
    passed: {
      date: "2023-04-23",
      quotes: ["Passed by the Senate April 23, 2023", "Passed by the House April 23, 2023"],
    },
    approved: { date: "2023-05-16", quote: "Approved May 16, 2023" },
    notes: [
      "The 2024 supplemental operating budget (ESSB 5950) and the 2025 supplemental appropriations in ESSB 5167 amended these appropriations; supplemental budgets amend the adopted budget and are not recorded here.",
    ],
  },
  {
    cycle: "fy2022-2023",
    years: [2022, 2023],
    bill: "SB 5092",
    act: "ESSB 5092",
    proposed: {
      doc: billPdf(
        "2021-22",
        "Senate",
        "5092",
        2022,
        "Senate Bill 5092 (2021 Regular Session), as introduced by request of Office of the Governor: the Governor's proposed 2021-2023 operating budget",
      ),
      edition: `SB 5092 as introduced, ${GOVERNOR_REQUEST}`,
      stageLabel: "Governor's proposed budget (SB 5092 as introduced)",
      // Sec. 211 (Health Care Authority—Medical Assistance): the account lines add to
      // $18,264,239,000; the bill prints a total of $18,259,239,000.
      mismatches: [{ section: 211, block: 0, lines: 18264239000, total: 18259239000 }],
    },
    adopted: {
      doc: sessionLaw(
        "2021-22",
        "Senate",
        "5092",
        2022,
        "Engrossed Substitute Senate Bill 5092, Chapter 334, Laws of 2021 (partial veto): the enacted 2021-2023 operating budget",
      ),
      edition: "ESSB 5092, Chapter 334, Laws of 2021",
      stageLabel: "Enacted budget (ESSB 5092, Chapter 334, Laws of 2021)",
      mismatches: [],
    },
    status: statusPage("5092", 2021, "SB 5092"),
    prefiled: { date: "2021-01-06", quote: "Jan 6 Prefiled for introduction." },
    hearing: {
      date: "2021-01-12",
      quote: "Jan 12 Public hearing in the Senate Committee on Ways & Means",
      committee: "the Senate Ways & Means Committee",
    },
    passed: {
      date: "2021-04-25",
      quotes: ["Passed by the Senate April 25, 2021", "Passed by the House April 25, 2021"],
    },
    approved: { date: "2021-05-18", quote: "Approved May 18, 2021" },
    notes: [
      "The 2022 supplemental operating budget (ESSB 5693) and the 2023 supplemental appropriations in ESSB 5187 amended these appropriations; supplemental budgets amend the adopted budget and are not recorded here.",
    ],
  },
  {
    cycle: "fy2020-2021",
    years: [2020, 2021],
    bill: "HB 1109",
    act: "ESHB 1109",
    proposed: {
      doc: billPdf(
        "2019-20",
        "House",
        "1109",
        2020,
        "House Bill 1109 (2019 Regular Session), as introduced by request of Office of Financial Management: the Governor's proposed 2019-2021 operating budget",
      ),
      edition: `HB 1109 as introduced, ${OFM_REQUEST}`,
      stageLabel: "Governor's proposed budget (HB 1109 as introduced)",
      // The bill's own sums: Sec. 216 (Department of Health), Sec. 218 (Department of Services for
      // the Blind), Sec. 607 (Washington State University, printed total $527,827,000 against lines
      // adding to $572,827,000) and Sec. 721 subsection (2) (law enforcement officers' and
      // firefighters' retirement system contributions).
      mismatches: [
        { section: 216, block: 0, lines: 1160508000, total: 1160510000 },
        { section: 218, block: 0, lines: 35236000, total: 35245000 },
        { section: 607, block: 0, lines: 572827000, total: 527827000 },
        { section: 721, block: 0, lines: 197640000, total: 198000000 },
      ],
    },
    adopted: {
      doc: sessionLaw(
        "2019-20",
        "House",
        "1109",
        2020,
        "Engrossed Substitute House Bill 1109, Chapter 415, Laws of 2019 (partial veto): the enacted 2019-2021 operating budget",
      ),
      edition: "ESHB 1109, Chapter 415, Laws of 2019",
      stageLabel: "Enacted budget (ESHB 1109, Chapter 415, Laws of 2019)",
      mismatches: [],
    },
    status: statusPage("1109", 2019, "HB 1109"),
    prefiled: { date: "2019-01-10", quote: "Jan 10 Prefiled for introduction." },
    hearing: {
      date: "2019-01-14",
      quote:
        "Jan 14 First reading, referred to Appropriations. (View original bill) Public hearing in the House Committee on Appropriations",
      committee: "the House Appropriations Committee",
    },
    passed: {
      date: "2019-04-28",
      quotes: ["Passed by the House April 28, 2019", "Passed by the Senate April 28, 2019"],
    },
    approved: { date: "2019-05-21", quote: "Approved May 21, 2019" },
    notes: [
      "The 2020 supplemental operating budget (ESSB 6168) and the 2021 supplemental appropriations in ESSB 5092 amended these appropriations; supplemental budgets amend the adopted budget and are not recorded here.",
    ],
  },
  {
    cycle: "fy2018-2019",
    years: [2018, 2019],
    bill: "HB 1067",
    act: "SSB 5883",
    proposed: {
      doc: billPdf(
        "2017-18",
        "House",
        "1067",
        2018,
        "House Bill 1067 (2017 Regular Session), as introduced by request of Office of Financial Management: the Governor's proposed 2017-2019 operating budget",
      ),
      edition: `HB 1067 as introduced, ${OFM_REQUEST}`,
      stageLabel: "Governor's proposed budget (HB 1067 as introduced)",
      // Sec. 220 (Department of Services for the Blind) prints its federal appropriation as
      // "$25,420,00"; Sec. 606 (University of Washington) lines add to $10,000 more than its total.
      mismatches: [
        { section: 220, block: 0, lines: 10887000, total: 33765000 },
        { section: 606, block: 0, lines: 771058000, total: 771048000 },
      ],
    },
    adopted: {
      doc: sessionLaw(
        "2017-18",
        "Senate",
        "5883",
        2018,
        "Substitute Senate Bill 5883, Chapter 1, Laws of 2017, 3rd Special Session (partial veto): the enacted 2017-2019 operating budget",
      ),
      edition: "SSB 5883, Chapter 1, Laws of 2017, 3rd Special Session",
      stageLabel: "Enacted budget (SSB 5883, Chapter 1, Laws of 2017, 3rd Special Session)",
      // Sec. 221 (Department of Services for the Blind) prints its federal appropriation as
      // "$25,276,00".
      mismatches: [{ section: 221, block: 0, lines: 7590600, total: 30339000 }],
    },
    status: statusPage("1067", 2017, "HB 1067"),
    prefiled: { date: "2017-01-06", quote: "Jan 6 Prefiled for introduction." },
    hearing: {
      date: "2017-01-09",
      quote:
        "Jan 9 First reading, referred to Appropriations (Not Officially read and referred until adoption of Introduction report). (View original bill) Public hearing in the House Committee on Appropriations",
      committee: "the House Appropriations Committee",
    },
    passed: {
      date: "2017-06-30",
      quotes: ["Passed by the Senate June 30, 2017", "Passed by the House June 30, 2017"],
    },
    approved: { date: "2017-06-30", quote: "Approved June 30, 2017" },
    notes: [
      "The Governor's bill (HB 1067, with its Senate companion SB 5048) was not the bill enacted: the Legislature passed the operating budget as SSB 5883 in its third special session, on the last day of the 2015-17 biennium.",
      "The 2018 supplemental operating budget (ESSB 6032) and the 2019 supplemental appropriations in ESHB 1109 amended these appropriations; supplemental budgets amend the adopted budget and are not recorded here.",
    ],
  },
];

// ---- reading ----

const readings = new Map<string, { pages: string[]; reading: BillReading }>();

/** The bill's pages (pdftotext -layout, as ctx.pageText gives them) and its sections. */
function bill(ctx: PlaceContext, docId: string): { pages: string[]; reading: BillReading } {
  const cached = readings.get(docId);
  if (cached) return cached;
  const { absPath, document } = ctx.doc(docId);
  const text = execFileSync("pdftotext", ["-layout", absPath, "-"], {
    encoding: "utf8",
    maxBuffer: 1024 * 1024 * 1024,
    stdio: ["ignore", "pipe", "ignore"],
  });
  const pages = text.split("\f");
  if (pages.at(-1)?.trim() === "") pages.pop();
  if (pages.length !== document.pages)
    throw new Error(`${docId}: ${pages.length} pages of text for ${document.pages} PDF pages`);
  const out = { pages, reading: readBill(pages) };
  readings.set(docId, out);
  return out;
}

function pageLabel(reading: BillReading, page: number): string {
  const folio = reading.folios[page - 1];
  return folio ? `printed page ${folio}` : `PDF page ${page} (unnumbered)`;
}

/** A dollar amount as the bill prints it: "$1,369,000", or "($839,000)" for a reduction. */
function dollars(amount: number): string {
  const text = `$${Math.abs(amount).toLocaleString("en-US")}`;
  return amount < 0 ? `(${text})` : text;
}

/**
 * Renames that need judgment: HB 1109 (2019) heads its mental health section "FOR THE DEPARTMENT
 * OF SOCIAL AND HEALTH SERVICES—MENTAL HEALTH PROGRAM—INSTITUTIONAL SERVICES" above the same two
 * program blocks the other bills print under "—MENTAL HEALTH PROGRAM".
 */
const NAME_ALIASES: Readonly<Record<string, string>> = {
  "Department of Social and Health Services—Mental Health Program—Institutional Services: Institutional Services":
    "Department of Social and Health Services—Mental Health Program: Institutional Services",
  "Department of Social and Health Services—Mental Health Program—Institutional Services: Program Support":
    "Department of Social and Health Services—Mental Health Program: Program Support",
};

/** "FOR THE DEPARTMENT OF SOCIAL AND HEALTH SERVICES—MENTAL HEALTH PROGRAM" -> "Department of Social and Health Services—Mental Health Program". */
export function sectionName(heading: string): string {
  return heading
    .replace(/^FOR (THE )?/, "")
    .split("—")
    .map((part) => tidyName(part))
    .join("—");
}

/** "(2) INSTITUTIONAL SERVICES" -> "Institutional Services"; "(3) There is appropriated for contributions to the judicial retirement system:" -> "judicial retirement system". */
export function programName(program: string): string {
  const text = program
    .replace(/^\(\w{1,4}\) /, "")
    .replace(/^There is appropriated for (state )?contributions to (the )?/, "")
    .replace(/:$/, "");
  return tidyName(text);
}

interface Row {
  original: string;
  name: string;
  amount: number;
  page: number;
}

/** The General Fund—State lines a bill appropriates for `fy`, one row per printed line. */
function rows(sections: BillSection[], fy: number): Row[] {
  const out: Row[] = [];
  for (const s of sections) {
    const lines = s.blocks.flatMap((b) =>
      b.entries
        .filter((e) => e.label === `General Fund—State Appropriation (FY ${fy})`)
        .map((e) => ({ program: b.program, entry: e })),
    );
    const programs = new Set(lines.map((l) => l.program));
    if (programs.size !== lines.length)
      throw new Error(`Sec. ${s.number}: two FY ${fy} General Fund—State lines under one heading`);
    for (const { program, entry } of lines) {
      const withProgram = lines.length > 1 && program !== null;
      const name = `${sectionName(s.heading)}${withProgram ? `: ${programName(program as string)}` : ""}`;
      out.push({
        original: `Sec. ${s.number}. ${s.heading}${withProgram ? ` ${program}` : ""}`,
        name: NAME_ALIASES[name] ?? name,
        amount: entry.amount,
        page: entry.page,
      });
    }
  }
  // A heading printed twice in one bill (two OFM sections of the same name) keeps its section number.
  const count = new Map<string, number>();
  for (const r of out) count.set(nameKey(r.name), (count.get(nameKey(r.name)) ?? 0) + 1);
  return out
    .filter((r) => r.amount !== 0)
    .map((r) => {
      if ((count.get(nameKey(r.name)) ?? 0) < 2) return r;
      const sec = /^Sec\. (\d+)\./.exec(r.original)?.[1];
      return { ...r, name: `${r.name} (Sec. ${sec})` };
    });
}

const BASIS_KEY = "gf-state-fiscal-year";
const basis = (fy: number) =>
  `General Fund—State appropriations the bill makes for fiscal year ${fy}, every appropriation section added (the bill prints no total). Other accounts, which the bill appropriates for the biennium and not by fiscal year, are not included, nor are the biennial General Fund appropriations for revenue distributions to local governments (Part VIII) or transfers between accounts; sections the Governor vetoed in full are left out.`;

function snapshot(ctx: PlaceContext, b: Biennium, stage: Stage, fy: number): BudgetSnapshot {
  const ed = stage === "proposed" ? b.proposed : b.adopted;
  const { pages, reading } = bill(ctx, ed.doc.id);
  const [fy1, fy2] = b.years;
  const sections = reading.sections.filter((s) =>
    [...generalFundState(s).keys()].some((y) => y === fy1 || y === fy2),
  );
  // The reader's own checks, against the bill.
  const mismatches = blockMismatches(sections);
  if (JSON.stringify(mismatches) !== JSON.stringify(ed.mismatches))
    throw new Error(
      `${ed.doc.id}: appropriation blocks that do not add to their printed totals changed: ${JSON.stringify(mismatches)}`,
    );
  const read = sections.flatMap((s) => generalFundState(s).get(fy) ?? []).length;
  const printed = countGeneralFundStateLines(pages, fy);
  if (read !== printed)
    throw new Error(
      `${ed.doc.id}: read ${read} FY ${fy} General Fund—State lines, the bill prints ${printed}`,
    );
  const vetoed = sections.filter((s) => s.veto === "full");
  const kept = sections.filter((s) => s.veto !== "full");

  const column = `${ed.edition}: General Fund—State Appropriation (FY ${fy})`;
  const title = `${ed.edition}: General Fund—State appropriations for fiscal year ${fy}, by appropriation section`;
  const lines: BudgetLine[] = rows(kept, fy).map((r) => ({
    key: nameKey(r.name),
    name: r.name,
    original: r.original,
    amount: r.amount,
    receipt: {
      doc: ed.doc.id,
      page: r.page,
      pageLabel: pageLabel(reading, r.page),
      table: title,
      row: r.original,
      column,
    },
  }));
  const first = lines[0];
  const last = lines.at(-1);
  if (!first || !last) throw new Error(`${ed.doc.id}: no FY ${fy} General Fund—State lines`);
  const total: BudgetValue = {
    amount: lines.reduce((sum, l) => sum + l.amount, 0),
    receipt: {
      doc: ed.doc.id,
      page: first.receipt.page,
      pageLabel: `sum of the lines printed from ${first.receipt.pageLabel} to ${last.receipt.pageLabel}`,
      table: title,
      row: null,
      column,
      derived: {
        method: `${stage} General Fund—State total for fiscal year ${fy} = the sum of the ${lines.length} "General Fund—State Appropriation (FY ${fy})" lines the bill prints in its appropriation sections; the bill prints no total across sections`,
        inputs: lines.map((l) => ({
          doc: l.receipt.doc,
          page: l.receipt.page,
          pageLabel: l.receipt.pageLabel,
          table: l.receipt.table,
          row: l.receipt.row,
          column: l.receipt.column,
        })),
      },
    },
  };
  const table: BudgetTable = {
    id: "general-fund-state-by-section",
    measure: "spending",
    scope: "general_fund",
    dimension: "department",
    basisKey: BASIS_KEY,
    precision: 1,
    title,
    total,
    lines,
  };
  const notes = [
    "Washington appropriates only the General Fund—State by fiscal year; every other account is appropriated for the two-year biennium, so this fiscal year has no all-funds figure. Each line is one appropriation section of the bill (an agency, or one of its programs).",
  ];
  if (vetoed.length > 0) {
    const gone = vetoed
      .map((s) => ({ s, e: generalFundState(s).get(fy) ?? [] }))
      .filter((x) => x.e.length > 0);
    if (gone.length > 0)
      notes.push(
        `Left out because the Governor vetoed the whole section: ${gone
          .map(
            (x) =>
              `Sec. ${x.s.number} (${sectionName(x.s.heading)}, ${x.e
                .map((e) => dollars(e.amount))
                .join(", ")})`,
          )
          .join("; ")}.`,
      );
  }
  if (ed.mismatches.length > 0)
    notes.push(
      `The bill's own arithmetic: in ${ed.mismatches.map((m) => `Sec. ${m.section}`).join(", ")} the printed account lines do not add to the printed TOTAL APPROPRIATION (a typographical error in the bill). The General Fund—State lines recorded here are printed figures and are not affected.`,
    );
  return {
    id: `fy${fy}-${stage}`,
    fiscalYear: fy,
    stage,
    stageLabel: ed.stageLabel,
    role: "biennium_year",
    columnLabel: column,
    totals: [
      {
        measure: "spending",
        scope: "general_fund",
        basisKey: BASIS_KEY,
        basis: basis(fy),
        value: total,
      },
    ],
    tables: [table],
    notes,
  };
}

/** The page of a document whose text holds `quote` (whitespace collapsed). */
function pageOf(ctx: PlaceContext, docId: string, quote: string): number {
  const { pages } = bill(ctx, docId);
  const want = quote.replace(/\s+/g, " ");
  const found = pages.findIndex((p) => p.replace(/\s+/g, " ").includes(want));
  if (found < 0) throw new Error(`${docId}: "${quote}" is on no page`);
  return found + 1;
}

function pdfQuote(ctx: PlaceContext, docId: string, table: string, quote: string) {
  const { reading } = bill(ctx, docId);
  const page = pageOf(ctx, docId, quote);
  return {
    doc: docId,
    page,
    pageLabel: pageLabel(reading, page),
    table,
    row: null,
    column: null,
    quote,
  };
}

function events(ctx: PlaceContext, b: Biennium): BudgetEvent[] {
  const status = (quote: string) => ({
    doc: b.status.id,
    page: null,
    pageLabel: "Bill history",
    table: `Bill Summary, ${b.bill}: bill history`,
    row: null,
    column: null,
    quote,
  });
  const act = b.adopted.doc.id;
  const [start] = b.years;
  return [
    quotedEvent(ctx, {
      kind: "proposed_filed",
      date: b.prefiled.date,
      label: `The Governor's budget is prefiled as ${b.bill}, ${b.proposed.edition.split(", ")[1]}`,
      status: "held",
      receipt: status(b.prefiled.quote),
    }),
    quotedEvent(ctx, {
      kind: "hearing",
      date: b.hearing.date,
      label: `Public hearing on the Governor's budget (${b.bill}) in ${b.hearing.committee}`,
      status: "held",
      receipt: status(b.hearing.quote),
    }),
    quotedEvent(ctx, {
      kind: "adopted",
      date: b.passed.date,
      label: `The Senate and the House pass the operating budget (${b.act}) on final passage`,
      status: "held",
      receipt: pdfQuote(ctx, act, "Certificate of enrollment", b.passed.quotes[0]),
    }),
    quotedEvent(ctx, {
      kind: "adopted",
      date: b.approved.date,
      label: `The Governor signs the operating budget (${b.act}), with partial vetoes`,
      status: "held",
      receipt: pdfQuote(ctx, act, "Certificate of enrollment", b.approved.quote),
    }),
    quotedEvent(ctx, {
      kind: "fiscal_year_start",
      date: `${start - 1}-07-01`,
      label: `The ${start - 1}-${start + 1} biennium, and fiscal year ${start}, begin`,
      status: "held",
      receipt: pdfQuote(
        ctx,
        act,
        "Sec. 1",
        `beginning July 1, ${start - 1}, and ending June 30, ${start + 1}`,
      ),
    }),
  ];
}

function cycle(ctx: PlaceContext, b: Biennium): CycleDraft {
  const [fy1, fy2] = b.years;
  return {
    cycle: b.cycle,
    cycleLabel: `Fiscal years ${fy1} and ${fy2}, the ${fy1 - 1}-${fy2} biennium (July 1, ${fy1 - 1} to June 30, ${fy2})`,
    cadence: "biennial",
    events: events(ctx, b),
    snapshots: [
      snapshot(ctx, b, "proposed", fy1),
      snapshot(ctx, b, "proposed", fy2),
      snapshot(ctx, b, "adopted", fy1),
      snapshot(ctx, b, "adopted", fy2),
    ],
    notes: [
      `Proposed: the Governor's budget bill as introduced (${b.bill}). Adopted: the enacted session law (${b.adopted.edition}). Both are read from the Legislature's own copies at lawfilesext.leg.wa.gov.`,
      "Only the General Fund—State is appropriated by fiscal year. The bill's other accounts, and each section's TOTAL APPROPRIATION, are two-year figures and are not recorded as a fiscal year's budget.",
      ...b.notes,
    ],
  };
}

export const WASHINGTON: PlaceBudgetSpec = {
  placeId: "53",
  placeName: "Washington",
  fiscalYearStartMonth: 7,
  documents: BIENNIUMS.flatMap((b) => [b.proposed.doc, b.adopted.doc, b.status]),
  cycles: (ctx) => BIENNIUMS.map((b) => cycle(ctx, b)),
  census: {
    comparisons: [],
    unavailable:
      "Washington's enacted operating budget appropriates only the General Fund—State by fiscal year; every other account is appropriated for the two-year biennium, so there is no adopted all-funds budget for fiscal year 2024 (Census's latest year) to set against Census general expenditure ($79,618,453,000 for fiscal year 2024). A General Fund—State figure is not compared with Census's all-funds spending.",
  },
};
