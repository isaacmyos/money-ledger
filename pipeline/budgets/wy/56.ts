// Wyoming (state government). Fiscal year July 1 to June 30, named for the year it ends. The
// budget is biennial and appropriated for the biennium as a whole: the Budget Session in an
// even-numbered year passes the general appropriations act ("budget bill") for the two fiscal years
// that begin the following July 1 (2026 SF0001 for fiscal 2027 and 2028); the General Session in the
// odd-numbered year between may pass a supplemental budget that amends it. The Governor's
// recommendation (the State Budget Department's budget book) goes to the Joint Appropriations
// Committee in November or December; the Governor may veto items of the act, and the Legislature
// may override.
//
// Every figure is a two-year figure: the act appropriates each agency and fund for the biennium,
// never by fiscal year, so each cycle's figures go in its `biennium` table (label "2026-28" for
// fiscal 2027-2028) and none is split, halved or assigned to a fiscal year.
//
// Adopted: the Legislative Service Office's bill summary of each general appropriations act
// ("Summary/Major Elements"), which states the act's total appropriations by source of funds:
// General Fund, federal funds, the School Foundation Program Account and other funds. Where the
// Governor's line-item vetoes changed a total, LSO prints the figure as passed struck through with a
// bracketed note ("[Reduced by Governor's Veto]", "[Increased by Governor's veto; not
// overridden.]") and the figure in force under it; the figure in force is read (readers.ts), so
// sustained vetoes are already out and nothing is subtracted again (the lead's veto clarification
// in docs/budgets-requests.md). Each adopted snapshot quotes LSO's notes and gives the figures as
// passed.
//
// Proposed: LSO's Fiscal Profile ("Goldenrod" report) of the Governor's recommendation, prepared
// for the Joint Appropriations Committee's budget hearings in January of the Budget Session. Its
// General Fund page prints the General Fund appropriations the Governor and the courts recommend
// ("<year> Gov.'s and Courts' Rec.") and the General Fund revenue estimate they rest on (the
// Consensus Revenue Estimating Group's October forecast for the biennium, CREG), in the column
// "BY <yy-yy> Gov.'s Rec. Oct. CREG Status". The Governor's own budget books are posted only on
// Google Drive, whose robots.txt disallows the download paths (drive.google.com/uc and every path of
// drive.usercontent.google.com) for all agents, so they are not read.
//
// Dates come from the bill digest (each chamber's third reading, the adoption of the conference
// committee's report in each chamber, the Governor's signature) and the act's title (the biennium's
// first day).
//
// Not recorded, and why:
// - Fiscal-year snapshots: there are no fiscal-year figures (see above). Each cycle is
//   biennium-only (`snapshots` empty, every figure in `biennium`), which the schema allows for a
//   biennial cycle whose biennium has a spending total; the Census cross-check is unavailable.
// - (The proposed snapshots read the profile's "Gov.'s Rec." columns through the alias in
//   wy/aliases.ts, approved by the lead: LSO's shorthand, which the general stage words do not read.)
// - All-funds and agency figures for the proposal: the Governor's book is not readable (Google
//   Drive), and LSO's Budget Bill Status Report (2026 only) prints agencies but no statewide total.
// - The enacted budgeted revenue estimate: LSO's later Fiscal Profiles head the enacted budget's
//   column "BY 27-28 2026 Session Status", which names no stage (asked for in the same request).
// - Authorized positions: LSO's summary prints them, but a two-year table records money only.
// - Supplemental budgets (2023 HB0001; 2025 SF0001 was postponed indefinitely) amend the adopted
//   budget and are not recorded as adopted; each cycle says so in a visible note.
// - The 2020 act (fiscal 2021-2022): its vetoes were not checked against the totals.
import type { BudgetBienniumSnapshot, BudgetCite, BudgetEvent } from "../../../schema/budgets.ts";
import { lineOf, quotedEvent } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { digestAction, readFundSummary, readProfileFigure } from "./readers.ts";

/** The lead approved the alias for LSO's "Gov.'s Rec." columns (wy/aliases.ts; docs/budgets-requests.md). */
export const GOV_REC_ALIAS_APPROVED = true;

const TERMS =
  "Public record of the State of Wyoming (Legislative Service Office); no license stated, reused as a public record with attribution";
const LSO = "Wyoming Legislative Service Office";
const WYOLEG = "https://wyoleg.gov";

const SUMMARY_TABLE = "Summary/Major Elements";
const PROFILE_TABLE = "Fiscal Profile of Traditional Funding Sources: General Fund (GF)";

/** Stable names for the summary's rows by source of funds, keyed by the tidied printed label. */
const FUND_ALIASES: Readonly<Record<string, string>> = {
  "General Fund (GF) Appropriations and Transfers": "General Fund (appropriations and transfers)",
  "General Fund (GF)": "General Fund",
  "Federal Fund (FF) Appropriations": "Federal Funds",
  "Federal Funds (FF)": "Federal Funds",
  "School Foundation Program Account (SFP) Appr.": "School Foundation Program Account",
  "School Foundation Program Account (SFP) Appr": "School Foundation Program Account",
  "Public School Foundation Prog.(SFP)": "School Foundation Program Account",
  "Other Fund Appropriations": "Other Funds",
  "Other Fund (OF) Appropriations": "Other Funds",
  "Other Funds (OF)": "Other Funds",
};

interface Session {
  /** The Budget Session's year: the act appropriates for fiscal years year+1 and year+2. */
  year: number;
  bill: string;
  act: string;
  chapter: number;
  /** The summary's heading over the appropriations by source of funds, as printed. */
  summaryHeading: string;
  /** Whether the summary's General Fund row includes transfers ("Appropriations and Transfers"). */
  gfIncludesTransfers: boolean;
  profile: {
    file: string;
    title: string;
    page: number;
    header: [string, string, string];
    govRecRow: RegExp;
  };
  notes: string[];
}

const SESSIONS: Session[] = [
  {
    year: 2026,
    bill: "SF0001",
    act: "Senate Enrolled Act No. 27",
    chapter: 44,
    summaryHeading:
      "This act contains the following appropriations, including appropriations contingent upon the enactment of other legislation",
    gfIncludesTransfers: false,
    profile: {
      file: "InterimCommittee/2026/02-20260105201-CREG-FiscalProfile20260109GovsRecJanCREGFinal.pdf",
      title:
        "Fiscal Profile for 2025-26 (2027-28): January 2026 CREG revenue forecast; BFY 2027-2028 Governor's Recommendations",
      page: 2,
      header: ["BY 27-28", "Gov's Rec", "Oct. CREG Status"],
      govRecRow: /2026 Gov's and Courts' \(JAC\) Rec\./,
    },
    notes: [
      "Supplemental budget: the Governor's supplemental budget requests for fiscal 2027-2028 go to the 2027 General Session (January to March 2027); any supplemental act will amend these appropriations and is not part of the adopted figures here.",
    ],
  },
  {
    year: 2024,
    bill: "HB0001",
    act: "House Enrolled Act No. 50",
    chapter: 118,
    summaryHeading: "This bill contains the following appropriations",
    gfIncludesTransfers: true,
    profile: {
      file: "InterimCommittee/2024/02-20240108201-LSO-194-CREGGoldenrod011224.pdf",
      title: "Fiscal Profile for 2023-24 and 2025-26: January 2024 CREG revenue forecast",
      page: 2,
      header: ["BY 25-26", "Gov.'s Rec.", "Oct. CREG Status"],
      govRecRow: /2024 Gov\.'s and Courts' Rec\./,
    },
    notes: [
      'Supplemental budget: the 2025 General Session passed no supplemental budget (2025 SF0001 was postponed indefinitely in the Senate, as the Legislature\'s State Budgeting page says: "During the 2025 General Session, the Legislature did not adopt a supplemental budget."). Other 2025 acts with appropriations are not part of these figures.',
      'LSO\'s summary notes that its totals "reflect the final appropriations in the Budget Bill, including a reduction of $12,290,328 GF related to Section 2, Section 048, footnote 12 and the enactment of 2024 Senate File 0019".',
    ],
  },
  {
    year: 2022,
    bill: "SF0001",
    act: "Senate Enrolled Act No. 12",
    chapter: 51,
    summaryHeading: "This bill contains the following appropriations",
    gfIncludesTransfers: true,
    profile: {
      file: "InterimCommittee/2021/02-20220111profile20220114JanCREG.pdf",
      title: "Fiscal Profile for 2021-22 and 2023-24: January 2022 CREG revenue forecast",
      page: 2,
      header: ["BY 23-24", "Gov.'s Rec.", "Oct. CREG Status"],
      govRecRow: /2022 Gov\.'s and Courts' Rec\./,
    },
    notes: [
      "Supplemental budget: the 2023 General Session's supplemental budget (2023 HB0001, Chapter 94) revised these appropriations. LSO's summary of it (https://wyoleg.gov/2023/Summaries/HB0001.pdf) states net increases of about $380 million General Fund (including the Governor's vetoes), $102 million federal funds, $58 million School Foundation Program Account, $129 million School Capital Construction Account and $10 million other funds. They are not included in the adopted figures here, which are the 2022 act's.",
      'Vetoes: LSO\'s summary lists the Governor\'s vetoes of the 2022 act (footnotes in Sections 004, 020 and 048 and Sections 318, 323 and 326 not overridden; four others overridden) and prints no change to its totals. The chaptered law with the final veto actions (https://wyoleg.gov/2022/Veto/Ch51.pdf) shows that none of the vetoed language that stood is an appropriation amount: the struck footnote text directs how or when part of an appropriation is used ("Of this general fund appropriation, up to ... shall be expended for ...", "This appropriation is effective immediately.") or directs an agency, and the struck sections amend statutes or require studies. So the act\'s totals stand and nothing is subtracted.',
    ],
  },
];

const label = (s: Session) => `${s.year}-${String(s.year + 2).slice(2)}`;
const docId = (kind: string, s: Session) => `${kind}-${s.year}`;

function documents(s: Session): DocumentSpec[] {
  const coversYear = s.year + 1;
  return [
    {
      id: docId("summary", s),
      title: `${s.year} ${s.bill}, General government appropriations (${s.act}, Chapter ${s.chapter}): bill summary`,
      publisher: LSO,
      url: `${WYOLEG}/${s.year}/Summaries/${s.bill}.pdf`,
      format: "pdf",
      file: `${s.year}-${s.bill}-summary.pdf`,
      coversYear,
      terms: TERMS,
    },
    {
      id: docId("profile", s),
      title: s.profile.title,
      publisher: LSO,
      url: `${WYOLEG}/${s.profile.file}`,
      format: "pdf",
      file: `${s.year}-fiscal-profile-governors-rec.pdf`,
      coversYear,
      terms: TERMS,
    },
    {
      id: docId("digest", s),
      title: `${s.year} ${s.bill}, General government appropriations: bill digest`,
      publisher: LSO,
      url: `${WYOLEG}/${s.year}/Digest/${s.bill}.pdf`,
      format: "pdf",
      file: `${s.year}-${s.bill}-digest.pdf`,
      coversYear,
      terms: TERMS,
    },
  ];
}

function adoptedBiennium(ctx: PlaceContext, s: Session): BudgetBienniumSnapshot {
  const doc = docId("summary", s);
  const page = 1;
  const summary = readFundSummary(ctx.pageText(doc, page));
  const column = s.summaryHeading;
  const meta = {
    id: "by-fund",
    measure: "spending" as const,
    scope: "all_funds" as const,
    dimension: "fund" as const,
    basisKey: s.gfIncludesTransfers
      ? "wy-act-appropriations-gf-transfers"
      : "wy-act-appropriations",
    precision: 1,
    doc,
    page,
    pageLabel: "page 1",
    title: SUMMARY_TABLE,
    aliases: FUND_ALIASES,
  };
  const cite = (row: string): BudgetCite => ({
    doc,
    page,
    pageLabel: "page 1",
    table: SUMMARY_TABLE,
    row,
    column,
  });
  const lines = summary.rows.map((r) => lineOf(meta, r.label, r.amount, column));
  const general = summary.rows.find((r) => r.label.startsWith("General Fund"));
  if (!general) throw new Error(`${s.year} summary: no General Fund row`);
  const basis = s.gfIncludesTransfers
    ? "Every appropriation and General Fund transfer in the general appropriations act for the biennium, all sources of funds (General Fund, federal funds, the School Foundation Program Account and other funds), as the Legislative Service Office totals them, after the Governor's line-item vetoes that stood"
    : "Every appropriation in the general appropriations act for the biennium, all sources of funds (General Fund, federal funds, the School Foundation Program Account and other funds), including appropriations contingent on other acts that became law, as the Legislative Service Office totals them, after the Governor's line-item vetoes that stood; transfers between accounts are listed apart and not included";
  const changed = [...summary.rows, summary.total].filter((r) => r.asPassed);
  const vetoNote =
    changed.length > 0
      ? `Line-item vetoes: LSO's summary prints the figures as passed struck through, with its notes (${summary.vetoNotes.map((n) => `"${n}"`).join("; ")}), and the figures in force under them; the figures in force are recorded, so sustained vetoes are out and nothing is subtracted again. As passed: ${changed.map((r) => `${r.label} $${r.asPassed?.amount.toLocaleString("en-US")}`).join("; ")}.`
      : "Line-item vetoes: the act's totals are as LSO's summary states them; no veto changed an appropriation amount (see the cycle's notes).";
  return {
    id: `biennium-${label(s)}-adopted`,
    stage: "adopted",
    stageLabel: `Enacted: ${s.year} ${s.bill} (${s.act}, Chapter ${s.chapter}), as LSO's bill summary states it`,
    columnLabel: column,
    totals: [
      {
        measure: "spending",
        scope: "all_funds",
        basisKey: meta.basisKey,
        basis,
        value: { amount: summary.total.amount, receipt: cite(summary.total.label) },
      },
      {
        measure: "spending",
        scope: "general_fund",
        basisKey: meta.basisKey,
        basis: s.gfIncludesTransfers
          ? "General Fund appropriations and transfers in the act for the biennium, after the line-item vetoes that stood"
          : "General Fund appropriations in the act for the biennium, after the line-item vetoes that stood; transfers listed apart",
        value: { amount: general.amount, receipt: cite(general.label) },
      },
    ],
    tables: [
      {
        id: meta.id,
        measure: meta.measure,
        scope: meta.scope,
        dimension: meta.dimension,
        basisKey: meta.basisKey,
        precision: meta.precision,
        title: SUMMARY_TABLE,
        total: { amount: summary.total.amount, receipt: cite(summary.total.label) },
        lines,
      },
    ],
    notes: [
      "A two-year figure: Wyoming appropriates for the biennium as a whole. It is not a fiscal-year figure and is never split between the two years.",
      vetoNote,
    ],
  };
}

function proposedBiennium(ctx: PlaceContext, s: Session): BudgetBienniumSnapshot {
  const doc = docId("profile", s);
  const { page, header } = s.profile;
  const text = ctx.pageText(doc, page);
  const column = header.join(" ");
  const spending = readProfileFigure(text, s.profile.govRecRow, { header });
  const revenue = readProfileFigure(
    text,
    /^\s*\d+\s+\d{4}-\d{2} \(\d{4}-\d{2}\) Estimated Revenue\s/,
    {
      header,
    },
  );
  if (spending.printed >= 0)
    throw new Error(`${s.year} profile: the recommendation is not printed as a deduction`);
  const cite = (row: string): BudgetCite => ({
    doc,
    page,
    pageLabel: `page ${page}`,
    table: PROFILE_TABLE,
    row,
    column,
  });
  const revenueTitle = `${PROFILE_TABLE}, ${revenue.label}`;
  return {
    id: `biennium-${label(s)}-proposed`,
    stage: "proposed",
    stageLabel: "Governor's and courts' recommendation, as LSO's Fiscal Profile prints it",
    columnLabel: column,
    totals: [
      {
        measure: "spending",
        scope: "general_fund",
        basisKey: "wy-profile-gov-courts-rec-gf",
        basis:
          "General Fund appropriations the Governor and the courts recommend for the biennium, as LSO's Fiscal Profile lists them among the General Fund's appropriations and transfers (printed in parentheses, as a deduction from revenue). Not included: the recommended transfers to savings and to local governments and other bills, which the profile lists on their own lines",
        value: { amount: -spending.printed, receipt: cite(spending.label) },
      },
      {
        measure: "revenue",
        scope: "general_fund",
        basisKey: "wy-creg-gf-revenue",
        basis: `Budgeted revenue estimate (${revenueTitle}): the General Fund revenue for the biennium in the Consensus Revenue Estimating Group's October forecast, on which the Governor's recommendation rests. Transfers in from reserve accounts are not included. An estimate, not actual collections.`,
        value: { amount: revenue.printed, receipt: cite(revenue.label) },
      },
    ],
    tables: [],
    notes: [
      "A two-year figure: Wyoming appropriates for the biennium as a whole. It is not a fiscal-year figure and is never split between the two years.",
      "The General Fund only: the Governor's budget books, which give all funds by agency, are posted on Google Drive, whose robots.txt disallows the download paths, so the proposal is read from LSO's restatement in its Fiscal Profile.",
    ],
  };
}

function events(ctx: PlaceContext, s: Session): BudgetEvent[] {
  const doc = docId("digest", s);
  const pages = ctx.doc(doc).document.pages ?? 0;
  const find = (action: RegExp) => {
    for (let p = 1; p <= pages; p++) {
      const hit = digestAction(ctx.pageText(doc, p), action);
      if (hit) return { ...hit, page: p };
    }
    return null;
  };
  const out: BudgetEvent[] = [];
  const add = (
    kind: BudgetEvent["kind"],
    action: RegExp,
    eventLabel: string,
    required: boolean,
  ) => {
    const hit = find(action);
    if (!hit) {
      if (required) throw new Error(`${s.year} digest: no action ${action}`);
      return;
    }
    out.push(
      quotedEvent(ctx, {
        kind,
        date: hit.date,
        label: eventLabel,
        status: "held",
        receipt: {
          doc,
          page: hit.page,
          pageLabel: `digest page ${hit.page}`,
          table: "Bill history",
          row: null,
          column: null,
          quote: hit.quote,
        },
      }),
    );
  };
  add(
    "floor_vote",
    /^S 3rd Reading:Passed/,
    "Senate passes the budget bill on third reading",
    false,
  );
  add(
    "floor_vote",
    /^H 3rd Reading:Passed/,
    "House passes the budget bill on third reading",
    false,
  );
  add(
    "floor_vote",
    new RegExp(`^H Adopted ${s.bill}JC\\d+:`),
    "House adopts the conference committee's report",
    true,
  );
  add(
    "floor_vote",
    new RegExp(`^S Adopted ${s.bill}JC\\d+:`),
    "Senate adopts the conference committee's report",
    true,
  );
  add("adopted", /^Governor Signed/, "The Governor signs the act", false);
  const start = `July 1, ${s.year}`;
  out.push(
    quotedEvent(ctx, {
      kind: "fiscal_year_start",
      date: `${s.year}-07-01`,
      label: `The biennium begins (fiscal year ${s.year + 1})`,
      status: "held",
      receipt: {
        doc,
        page: 1,
        pageLabel: "digest page 1",
        table: "Bill title",
        row: null,
        column: null,
        quote: `appropriations for the fiscal biennium commencing ${start}`,
      },
    }),
  );
  return out;
}

function cycle(ctx: PlaceContext, s: Session): CycleDraft {
  const first = s.year + 1;
  const second = s.year + 2;
  const snapshots = [
    ...(GOV_REC_ALIAS_APPROVED ? [proposedBiennium(ctx, s)] : []),
    adoptedBiennium(ctx, s),
  ];
  return {
    cycle: `fy${first}-${second}`,
    cycleLabel: `Fiscal years ${first} and ${second} (biennium July 1, ${s.year} to June 30, ${second})`,
    cadence: "biennial",
    events: events(ctx, s),
    snapshots: [],
    biennium: { label: label(s), snapshots },
    notes: [
      "Wyoming appropriates for the biennium as a whole, not by fiscal year, so every figure here is a two-year total for the biennium; no figure is given for a single fiscal year, and none is split between the two years.",
      "Proposed figures are the General Fund only (LSO's Fiscal Profile of the Governor's recommendation); adopted figures are the whole act by source of funds (LSO's bill summary). The two General Fund figures are on different bases (the profile's recommendation line leaves out transfers and other bills; the act's General Fund total is the act's own), so their difference is not the Legislature's change.",
      ...s.notes,
    ],
  };
}

export const WYOMING: PlaceBudgetSpec = {
  placeId: "56",
  placeName: "Wyoming",
  fiscalYearStartMonth: 7,
  documents: SESSIONS.flatMap(documents),
  cycles: (ctx) => SESSIONS.map((s) => cycle(ctx, s)),
  census: {
    comparisons: [],
    unavailable:
      "Wyoming appropriates for the two-year biennium as a whole, so there is no adopted figure for one fiscal year to set beside Census's fiscal-year general expenditure; a halved or two-year comparison is not approved.",
  },
};
