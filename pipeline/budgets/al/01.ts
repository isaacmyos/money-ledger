// Alabama (state government). Fiscal year October 1 to September 30, named for the year it ends.
// The budget is annual and in two parts: the State General Fund budget and the Education Trust
// Fund budget, each its own appropriation bill. The Governor's Executive Budget is presented at
// the start of the regular session (January, or February or March in the years a new Legislature
// meets), the two budget bills move through the Legislature (one starts in each house), and each
// becomes law as an act.
//
// Proposed: the State of Alabama Executive Budget for the year (the Governor's recommended budget,
// from the Executive Budget Office, budget.alabama.gov), its Fiscal Data section:
// - "State General Fund and Earmarked Funds Budget Summary" and "Education Trust Fund and
//   Earmarked Funds Budget Summary": each agency's Governor's recommendation from the fund itself
//   (the "GENERAL FUND" and "ETF" columns under "FY <year> GOVERNOR'S RECOMMENDATION"), with the
//   printed total ("Total Appropriations", "TOTAL ETF APPROPRIATIONS");
// - "State General Fund Net Receipts" and "Education Trust Fund Net Receipts": receipts by source
//   for the budget year, printed under "ESTIMATED". These are the revenue estimates the budget is
//   built on, recorded as "Budgeted revenue estimate (<table>)" under the lead's ruling.
// The earmarked funds columns (federal, local and other earmarked funds the same agencies spend)
// are not recorded: the enacted side has no matching figures.
//
// Adopted: the Legislative Services Agency (LSA) Fiscal Division's comparison sheets of the enacted
// acts (alaleg.gov), the enacted column of each: the State General Fund by agency and the
// Education Trust Fund by agency, with the sheet's grand total (./lsa.ts reads them). Vetoes: the
// Governor may veto items of an appropriation bill (Constitution of Alabama 2022, Section 126).
// LSA prints the act as enacted ("PASSED/ENACTED": the bill as finally passed is the act), so a
// sustained item veto would already be out of the figures; none is shown in any year read, and
// nothing is subtracted (the lead's clarification, docs/budgets-requests.md). Supplemental
// appropriations made later in the year amend the budget and are not recorded.
//
// Stage comes from each document's edition (`editionStage`), never from a column: the Executive
// Budget's cover ("STATE OF ALABAMA EXECUTIVE BUDGET FISCAL YEAR <year>") is the proposal; an LSA
// sheet titled with its act number ("(ACT 2026-383)") is the enacted budget.
//
// Scopes: the State General Fund is the general fund. The Education Trust Fund is Alabama's second
// budget; it is recorded under "non_general_fund" with a basis that says it is the Education Trust
// Fund only (not every fund other than the General Fund). No document read here totals all funds,
// so there is no all-funds figure and no Census cross-check.
//
// Dates (fiscal 2024 to 2027) come from the enrolled budget bills on alaleg.gov: first reading,
// each house's passage, final passage (the concurrence or the conference report that sends the
// bill to the Governor) and the act's October 1 effective date. The Governor's signature date is
// kept on the Secretary of State's act pages (arc-sos.state.al.us), whose robots.txt disallows
// every path, so it is not recorded. The 2021 and 2022 sessions' enrolled bills are not at the
// path alaleg.gov uses for later sessions (HTTP 404), so fiscal 2022 and 2023 have no dates.
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetStage,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { lineOf, quotedEvent, type TableMeta } from "../lib/build.ts";
import { collapse, tidyName } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { readEbdTable, type EbdRow } from "./ebd.ts";
import { readLsaSheet, type LsaRow } from "./lsa.ts";
import { figureValue, pdfPageWords, wordLines } from "./words.ts";
import { itemAt } from "../../../shared/must.ts";

const EBO = "Alabama Executive Budget Office (Department of Finance)";
const LSA = "Alabama Legislative Services Agency, Fiscal Division";
const LEGISLATURE = "Alabama Legislature";
const TERMS =
  "Public record published by the State of Alabama; no license stated, reused as a public record with attribution";

const SGF_BASIS =
  "State General Fund appropriations as the budget totals them: the General Fund appropriation act's appropriations from the State General Fund to agencies and other functions of government, the additional transfers and departmental receipts the budget adds, and the separate General Fund bills for non-state agencies. Earmarked, federal and local funds the act also appropriates to the same agencies are not included";
const ETF_BASIS =
  "Education Trust Fund appropriations as the budget totals them: the Education Trust Fund appropriation act plus the separate Education Trust Fund bills for private and state-related schools. This is the Education Trust Fund only, Alabama's second budget beside the State General Fund, not every fund other than the General Fund: earmarked, federal and local funds and universities' own revenue are not included";
const SGF_RECEIPTS_BASIS =
  "Budgeted revenue estimate of State General Fund net receipts by source for the budget year, with transfers and reversions, as the Executive Budget's State General Fund Net Receipts table prints them under ESTIMATED; the beginning balance and tobacco transfers are not included";
const ETF_RECEIPTS_BASIS =
  "Budgeted revenue estimate of Education Trust Fund net receipts by source for the budget year, with miscellaneous transfers and reversions, as the Executive Budget's Education Trust Fund Net Receipts table prints them under ESTIMATED (TOTALS, before extraordinary items such as transfers from the Budget Stabilization Fund). Education Trust Fund only";

// ---- the years ----

interface Sheet {
  fund: "sgf" | "etf";
  bill: string;
  act: string;
  url: string;
  /** The enacted column's header as printed. */
  header: string;
}

interface BillEvent {
  kind: BudgetEvent["kind"];
  date: string;
  page: number;
  quote: string;
  label: string;
}

interface Enrolled {
  fund: "sgf" | "etf";
  session: string;
  bill: string;
  pages: string;
  events: BillEvent[];
}

interface Year {
  fy: number;
  ebd: { url: string; sgf: number[]; etf: number[]; sgfReceipts: number; etfReceipts: number };
  sheets: [Sheet, Sheet];
  enrolled: Enrolled[];
}

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const EBO_UPLOADS = "https://budget.alabama.gov/wp-content/uploads";
const LSA_FILES = "https://alaleg.gov/files/pdf/lsa/Fiscal";
const BILLS = "https://alaleg.gov/files/pdf/SearchableInstruments";

const FUND_NAME = { sgf: "General Fund", etf: "Education Trust Fund" } as const;

/** The events of an enrolled bill: first reading, each house's passage, final passage. */
const billEvents = (
  fund: "sgf" | "etf",
  bill: string,
  act: string,
  steps: [kind: BudgetEvent["kind"], date: string, page: number, quote: string, what: string][],
): BillEvent[] =>
  steps.map(([kind, date, page, quote, what]) => ({
    kind,
    date,
    page,
    quote,
    label:
      kind === "proposed_filed"
        ? `The ${FUND_NAME[fund]} budget bill (${bill}) is introduced (first reading)`
        : kind === "adopted"
          ? `Final passage of the ${FUND_NAME[fund]} budget (${bill}), which becomes Act ${act}`
          : kind === "fiscal_year_start"
            ? "The fiscal year begins; the General Fund act takes effect October 1"
            : `${what} passes the ${FUND_NAME[fund]} budget bill (${bill})`,
  }));

const YEARS: Year[] = [
  {
    fy: 2027,
    ebd: {
      url: `${EBO_UPLOADS}/2026/01/State-of-Alabama-Budget-Report-2027-FINAL-2.pdf`,
      sgf: range(99, 110),
      etf: range(113, 116),
      sgfReceipts: 98,
      etfReceipts: 112,
    },
    sheets: [
      {
        fund: "sgf",
        bill: "SB146",
        act: "2026-383",
        url: `${LSA_FILES}/FY2027/SGF/SGF-FY27-ENACTED.pdf`,
        header: "FY 2027 HOUSE PASSED/ENACTED",
      },
      {
        fund: "etf",
        bill: "HB238",
        act: "2026-380",
        url: `${LSA_FILES}/FY2027/ETF/ETF-FY27-ENACTED.pdf`,
        header: "FY 2027 SENATE PASSED/ENACTED",
      },
    ],
    enrolled: [
      {
        fund: "sgf",
        session: "2026RS",
        bill: "SB146",
        pages: "139",
        events: billEvents("sgf", "SB146", "2026-383", [
          ["proposed_filed", "2026-01-14", 1, "First Read: 14-Jan-26", ""],
          ["floor_vote", "2026-03-11", 139, "Senate 11-Mar-26", "The Senate"],
          ["floor_vote", "2026-04-01", 139, "Amended and passed: 01-Apr-26", "The House"],
          ["adopted", "2026-04-08", 139, "Senate concurred in House amendment 08-Apr-26", ""],
          [
            "fiscal_year_start",
            "2026-10-01",
            138,
            "This act shall become effective October 1,",
            "",
          ],
        ]),
      },
      {
        fund: "etf",
        session: "2026RS",
        bill: "HB238",
        pages: "123",
        events: billEvents("etf", "HB238", "2026-380", [
          ["proposed_filed", "2026-01-14", 1, "First Read: 14-Jan-26", ""],
          ["floor_vote", "2026-03-12", 123, "was passed by the House 12-Mar-26", "The House"],
          ["floor_vote", "2026-04-02", 123, "Senate 02-Apr-26 Amended and Passed", "The Senate"],
          ["adopted", "2026-04-07", 123, "House 07-Apr-26 Concurred in Senate", ""],
        ]),
      },
    ],
  },
  {
    fy: 2026,
    ebd: {
      url: `${EBO_UPLOADS}/2025/03/State-of-Alabama-Budget-Report-2026-FULL-BOOK-3.19.25.pdf`,
      sgf: range(95, 101),
      etf: range(104, 107),
      sgfReceipts: 94,
      etfReceipts: 103,
    },
    sheets: [
      {
        fund: "sgf",
        bill: "HB186",
        act: "2025-251",
        url: `${LSA_FILES}/FY2026/SGF/SGF-FY2026-ENACTED.pdf`,
        header: "FY 2026 SENATE PASSED (ENACTED)",
      },
      {
        fund: "etf",
        bill: "SB112",
        act: "2025-270",
        url: `${LSA_FILES}/FY2026/ETF/ETF-FY2026-ENACTED.pdf`,
        header: "FY 2026 HOUSE PASSED (ENACTED)",
      },
    ],
    enrolled: [
      {
        fund: "sgf",
        session: "2025RS",
        bill: "HB186",
        pages: "137",
        events: billEvents("sgf", "HB186", "2025-251", [
          ["proposed_filed", "2025-02-05", 1, "First Read: 05-Feb-25", ""],
          ["floor_vote", "2025-04-03", 137, "was passed by the House 03-Apr-25", "The House"],
          ["floor_vote", "2025-04-29", 137, "Senate 29-Apr-25 Amended and Passed", "The Senate"],
          ["adopted", "2025-04-29", 137, "House 29-Apr-25 Concurred in Senate", ""],
          [
            "fiscal_year_start",
            "2025-10-01",
            136,
            "This act shall become effective October 1,",
            "",
          ],
        ]),
      },
      {
        fund: "etf",
        session: "2025RS",
        bill: "SB112",
        pages: "116",
        events: billEvents("etf", "SB112", "2025-270", [
          ["proposed_filed", "2025-02-05", 1, "First Read: 05-Feb-25", ""],
          ["floor_vote", "2025-04-10", 116, "Senate 10-Apr-25", "The Senate"],
          ["floor_vote", "2025-04-24", 116, "Amended and passed: 24-Apr-25", "The House"],
          ["adopted", "2025-04-29", 116, "Senate concurred in House amendment 29-Apr-25", ""],
        ]),
      },
    ],
  },
  {
    fy: 2025,
    ebd: {
      url: `${EBO_UPLOADS}/2024/02/State-of-Alabama-Budget-Report-2025-FINAL-v2.pdf`,
      sgf: range(96, 102),
      etf: range(105, 107),
      sgfReceipts: 95,
      etfReceipts: 104,
    },
    sheets: [
      {
        fund: "sgf",
        bill: "SB67",
        act: "2024-355",
        url: `${LSA_FILES}/FY2025/SGF/SGF_FY_2025_ENACTED.pdf`,
        header: "FY 2025 HOUSE PASSED/ENACTED",
      },
      {
        fund: "etf",
        bill: "HB145",
        act: "2024-351",
        url: `${LSA_FILES}/FY2025/ETF/ETF_FY_2025_ENACTED.pdf`,
        header: "FY 2025 CONFERENCE COMMITTEE",
      },
    ],
    enrolled: [
      {
        fund: "sgf",
        session: "2024RS",
        bill: "SB67",
        pages: "128",
        events: billEvents("sgf", "SB67", "2024-355", [
          ["proposed_filed", "2024-02-07", 1, "First Read: 07-Feb-24", ""],
          ["floor_vote", "2024-04-11", 128, "Senate 11-Apr-24", "The Senate"],
          ["floor_vote", "2024-05-02", 128, "Amended and passed: 02-May-24", "The House"],
          ["adopted", "2024-05-07", 128, "Senate concurred in House amendment 07-May-24", ""],
          [
            "fiscal_year_start",
            "2024-10-01",
            127,
            "This act shall become effective October 1,",
            "",
          ],
        ]),
      },
      {
        fund: "etf",
        session: "2024RS",
        bill: "HB145",
        pages: "102",
        events: billEvents("etf", "HB145", "2024-351", [
          ["proposed_filed", "2024-02-07", 1, "First Read: 07-Feb-24", ""],
          ["floor_vote", "2024-04-16", 102, "was passed by the House 16-Apr-24", "The House"],
          ["floor_vote", "2024-05-02", 102, "Senate 02-May-24 Amended and Passed", "The Senate"],
          ["adopted", "2024-05-09", 102, "Senate 09-May-24 Passed, as amended by", ""],
        ]),
      },
    ],
  },
  {
    fy: 2024,
    ebd: {
      url: `${EBO_UPLOADS}/2023/03/State-of-Alabama-Budget-Report-2024-FINAL-Updated.pdf`,
      sgf: range(75, 81),
      etf: range(84, 86),
      sgfReceipts: 74,
      etfReceipts: 83,
    },
    sheets: [
      {
        fund: "sgf",
        bill: "HB124",
        act: "2023-382",
        url: `${LSA_FILES}/FY2024/SGF/SGF-FY24-ENACTED.pdf`,
        header: "FY 2024 ENACTED",
      },
      {
        fund: "etf",
        bill: "SB88",
        act: "2023-379",
        url: `${LSA_FILES}/FY2024/ETF/ETF-FY24-ENACTED.pdf`,
        header: "FY 2024 ENACTED",
      },
    ],
    enrolled: [
      {
        fund: "sgf",
        session: "2023RS",
        bill: "HB124",
        pages: "109",
        events: billEvents("sgf", "HB124", "2023-382", [
          ["proposed_filed", "2023-03-21", 1, "First Read: 21-Mar-23", ""],
          ["floor_vote", "2023-04-25", 109, "was passed by the House 25-Apr-23", "The House"],
          ["floor_vote", "2023-05-04", 109, "Senate 04-May-23 Amended and Passed", "The Senate"],
          ["adopted", "2023-05-25", 109, "Senate 25-May-23 Passed as amended by", ""],
          [
            "fiscal_year_start",
            "2023-10-01",
            108,
            "This act shall become effective October 1, 2023.",
            "",
          ],
        ]),
      },
      {
        fund: "etf",
        session: "2023RS",
        bill: "SB88",
        pages: "90",
        events: billEvents("etf", "SB88", "2023-379", [
          ["proposed_filed", "2023-03-21", 1, "First Read: 21-Mar-23", ""],
          ["floor_vote", "2023-05-04", 90, "Senate 04-May-23", "The Senate"],
          ["floor_vote", "2023-05-25", 90, "Amended and passed: 25-May-23", "The House"],
          [
            "adopted",
            "2023-05-25",
            90,
            "Passed 25-May-23, as amended by Conference Committee Report.",
            "",
          ],
        ]),
      },
    ],
  },
  {
    fy: 2023,
    ebd: {
      url: `${EBO_UPLOADS}/2022/01/FINAL-FOR-WEBSITE.pdf`,
      sgf: range(67, 73),
      etf: range(76, 78),
      sgfReceipts: 66,
      etfReceipts: 75,
    },
    sheets: [
      {
        fund: "sgf",
        bill: "SB106",
        act: "2022-270",
        url: `${LSA_FILES}/FY2023/SGF/SGF-FY23-enacted.pdf`,
        header: "FY 2023 ENACTED",
      },
      {
        fund: "etf",
        bill: "HB135",
        act: "2022-393",
        url: `${LSA_FILES}/FY2023/ETF/ETF-FY23-enacted.pdf`,
        header: "FY 2023 SENATE PASSED/ENACTED",
      },
    ],
    enrolled: [],
  },
  {
    fy: 2022,
    ebd: {
      url: `${EBO_UPLOADS}/2021/03/FINAL-State-of-Alabama-Budget-Document-FY22.pdf`,
      sgf: range(63, 69),
      etf: range(72, 74),
      sgfReceipts: 62,
      etfReceipts: 71,
    },
    sheets: [
      {
        fund: "sgf",
        bill: "HB309",
        act: "2021-479",
        url: `${LSA_FILES}/FY2022/SGF/SGF-FY-2022-ENACTED.pdf`,
        header: "FY 2022 CONFERENCE COMMITTEE/ ENACTED",
      },
      {
        fund: "etf",
        bill: "SB189",
        act: "2021-342",
        url: `${LSA_FILES}/FY2022/ETF/ETF-FY-2022-ENACTED.pdf`,
        header: "FY 2022 HOUSE PASSED/ENACTED",
      },
    ],
    enrolled: [],
  },
];

// ---- documents ----

const ebdId = (fy: number) => `ebd-fy${fy}`;
const sheetId = (fy: number, fund: "sgf" | "etf") => `lsa-${fund}-fy${fy}`;
const billId = (e: Enrolled) => `enrolled-${e.bill.toLowerCase()}-${e.session.toLowerCase()}`;

const SHEET_TITLE = {
  sgf: "State General Fund Appropriations Comparison Sheet",
  etf: "Education Trust Fund Comparison Sheet",
} as const;

function documentsOf(y: Year): DocumentSpec[] {
  return [
    {
      id: ebdId(y.fy),
      title: `State of Alabama Executive Budget, Fiscal Year ${y.fy} (the Governor's recommended budget)`,
      publisher: EBO,
      url: y.ebd.url,
      format: "pdf",
      file: `ebd-fy${y.fy}.pdf`,
      coversYear: y.fy,
      terms: TERMS,
    },
    ...y.sheets.map((s): DocumentSpec => ({
      id: sheetId(y.fy, s.fund),
      title: `${SHEET_TITLE[s.fund]} for FY ${y.fy}, ${s.bill} (Act ${s.act}): the enacted act`,
      publisher: LSA,
      url: s.url,
      format: "pdf",
      file: `lsa-${s.fund}-fy${y.fy}.pdf`,
      coversYear: y.fy,
      terms: TERMS,
    })),
    ...y.enrolled.map((e): DocumentSpec => ({
      id: billId(e),
      title: `${e.bill} Enrolled, ${e.session.slice(0, 4)} Regular Session: the ${FUND_NAME[e.fund]} appropriation bill as finally passed`,
      publisher: LEGISLATURE,
      url: `${BILLS}/${e.session}/${e.bill}-enr.pdf`,
      format: "pdf",
      file: `${e.bill.toLowerCase()}-${e.session.toLowerCase()}-enr.pdf`,
      coversYear: y.fy,
      terms: TERMS,
    })),
  ];
}

// ---- editions ----

/**
 * A document's stage, from its own edition: the Executive Budget's cover is the Governor's
 * proposal; an LSA comparison sheet titled with its act number is the enacted budget. Anything
 * else is refused.
 */
export function editionStage(ctx: PlaceContext, docId: string, fy: number): BudgetStage {
  const first = collapse(ctx.pageText(docId, 1));
  const cover = /STATE OF ALABAMA EXECUTIVE BUDGET FISCAL YEAR (\d{4})/.exec(first);
  if (cover) {
    if (Number(cover[1]) !== fy) throw new Error(`${docId}: the cover is for fiscal ${cover[1]}`);
    return "proposed";
  }
  const sheet = /COMPARISON SHEET FOR FY (\d{4}) - .*\(ACT (\d{4})-(\d+)\)/i.exec(first);
  if (sheet) {
    if (Number(sheet[1]) !== fy) throw new Error(`${docId}: the sheet is for fiscal ${sheet[1]}`);
    return "adopted";
  }
  throw new Error(`${docId}: not an Executive Budget or an LSA sheet of an enacted act`);
}

// ---- tables ----

/** "printed page C-12" from the folio at the foot of an Executive Budget page. */
function ebdPageLabel(ctx: PlaceContext, docId: string, page: number): string {
  const folio = ctx
    .pageText(docId, page)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => /^[A-C]-\d+$/.test(l))
    .at(-1);
  return folio ? `printed page ${folio}` : `PDF page ${page}`;
}

/**
 * A display name for a printed label (the label itself is kept as printed): LSA's notes "(includes
 * earmarking below)" dropped, a name printed in capitals title-cased up to its first parenthesis
 * (the note in it is kept as printed), "A&M" kept, no space before a comma.
 */
export function cleanName(original: string): string {
  const s = original
    .replace(/\s*\(includes earmarkings? below\)\s*:?/gi, "")
    .replace(/\s+,/g, ",")
    .replace(/\s+/g, " ")
    .trim();
  const cut = s.indexOf("(");
  const head = (cut < 0 ? s : s.slice(0, cut)).trim();
  const tail = cut < 0 ? "" : s.slice(cut);
  const name = /\p{Ll}/u.test(head)
    ? head.replace(/\s*&\s*/g, " and ")
    : tidyName(head.replace(/A&M/g, "AXXM")).replace(/Axxm/g, "A&M");
  return [name, tail].filter((x) => x !== "").join(" ");
}

interface PrintedRow {
  original: string;
  amount: number;
  page: number;
  pageLabel: string;
}

function tableFrom(
  meta: Omit<TableMeta, "page" | "pageLabel">,
  column: string,
  lines: PrintedRow[],
  total: PrintedRow,
): BudgetTable {
  const aliases = Object.fromEntries(
    lines.map((l) => [tidyName(l.original), cleanName(l.original)]),
  );
  const at = (r: PrintedRow): TableMeta => ({
    ...meta,
    page: r.page,
    pageLabel: r.pageLabel,
    aliases,
  });
  const out: BudgetLine[] = lines
    .filter((l) => l.amount !== 0)
    .map((l) => lineOf(at(l), l.original, l.amount, column));
  const cite: BudgetCite = {
    doc: meta.doc,
    page: total.page,
    pageLabel: total.pageLabel,
    table: meta.title,
    row: total.original,
    column,
  };
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: { amount: total.amount, receipt: cite },
    lines: out,
  };
}

const totalOf = (t: BudgetTable, basis: string): BudgetTotal => ({
  measure: t.measure,
  scope: t.scope,
  basisKey: t.basisKey,
  basis,
  value: t.total,
});

/** The Executive Budget's printed title of a table: the first line of its first page. */
function ebdTitle(ctx: PlaceContext, docId: string, page: number, lines = 1): string {
  return ctx
    .pageText(docId, page)
    .split("\n")
    .map((l) => collapse(l))
    .filter((l) => l !== "")
    .slice(0, lines)
    .join(", ");
}

function ebdSnapshot(ctx: PlaceContext, y: Year): BudgetSnapshot {
  const doc = ebdId(y.fy);
  if (editionStage(ctx, doc, y.fy) !== "proposed") throw new Error(`${doc} is not a proposal`);
  const path = ctx.doc(doc).absPath;
  const words = (p: number) => pdfPageWords(path, p);
  const recommendation = `FY ${y.fy} GOVERNOR'S RECOMMENDATION`;

  const spending = (fund: "sgf" | "etf"): BudgetTable => {
    const pages = fund === "sgf" ? y.ebd.sgf : y.ebd.etf;
    const t = readEbdTable(words, pages, {
      header: fund === "sgf" ? /^FUND FUNDS FUND FUNDS/ : /^ETF FUNDS ETF FUNDS/,
      columns: 8,
      end: fund === "sgf" ? /^Total Appropriations$/ : /^TOTAL ETF APPROPRIATIONS$/,
    });
    // The recommendation is the last pair of columns; the fund's own column is the first of them.
    for (const p of new Set(t.rows.map((r) => r.page))) {
      const text = collapse(ctx.pageText(doc, p));
      if (!text.includes(`FY ${y.fy}`) || !/GOVERNOR'S\b.*\bRECOMMENDATION/.test(text))
        throw new Error(`${doc} p${p}: no "${recommendation}" header`);
    }
    const column = `${recommendation} ${fund === "sgf" ? "GENERAL FUND" : "ETF"}`;
    const title = ebdTitle(ctx, doc, itemAt(pages, 0));
    const printed = (r: EbdRow): PrintedRow => ({
      original: r.label,
      amount: r.cells[6] ? figureValue(r.cells[6]) : 0,
      page: r.page,
      pageLabel: ebdPageLabel(ctx, doc, r.page),
    });
    return tableFrom(
      {
        id: `${fund}-by-agency`,
        measure: "spending",
        scope: fund === "sgf" ? "general_fund" : "non_general_fund",
        dimension: "department",
        basisKey: fund === "sgf" ? "sgf-appropriations" : "etf-appropriations",
        precision: 1,
        doc,
        title,
      },
      column,
      t.lines.map(printed),
      printed(t.total),
    );
  };

  const receipts = (fund: "sgf" | "etf"): BudgetTable => {
    const page = fund === "sgf" ? y.ebd.sgfReceipts : y.ebd.etfReceipts;
    const t = readEbdTable(words, [page], {
      header: new RegExp(`^REVENUES FY ${y.fy - 5} FY`),
      columns: 6,
      end: /^TOTALS$/,
      footnotes: true,
    });
    const text = collapse(ctx.pageText(doc, page));
    if (!text.includes("NET RECEIPTS") || !text.includes(`FY ${y.fy}`))
      throw new Error(`${doc} p${page}: not the net receipts table for fiscal ${y.fy}`);
    const printedTitle = ebdTitle(ctx, doc, page, 3);
    const name =
      fund === "sgf" ? "State General Fund Net Receipts" : "Education Trust Fund Net Receipts";
    const pageLabel = ebdPageLabel(ctx, doc, page);
    const printed = (r: EbdRow): PrintedRow => ({
      original: r.label,
      amount: r.cells[5] ? figureValue(r.cells[5]) : 0,
      page: r.page,
      pageLabel,
    });
    const table = tableFrom(
      {
        id: `${fund}-receipts-by-source`,
        measure: "revenue",
        scope: fund === "sgf" ? "general_fund" : "non_general_fund",
        dimension: "source",
        basisKey: fund === "sgf" ? "sgf-net-receipts" : "etf-net-receipts",
        precision: 1,
        doc,
        title: printedTitle,
      },
      `FY ${y.fy}`,
      t.lines.map(printed),
      printed(t.total),
    );
    return { ...table, title: `Budgeted revenue estimate (${name})` };
  };

  const sgf = spending("sgf");
  const etf = spending("etf");
  const sgfRev = receipts("sgf");
  const etfRev = receipts("etf");
  return {
    id: `fy${y.fy}-proposed`,
    fiscalYear: y.fy,
    stage: "proposed",
    stageLabel: "Governor's recommended budget (Executive Budget)",
    role: "budget_year",
    columnLabel: recommendation,
    totals: [
      totalOf(sgf, SGF_BASIS),
      totalOf(etf, ETF_BASIS),
      totalOf(sgfRev, SGF_RECEIPTS_BASIS),
      totalOf(etfRev, ETF_RECEIPTS_BASIS),
    ],
    tables: [sgf, etf, sgfRev, etfRev],
    notes: [
      `The Governor's recommendation, from the Executive Budget's State General Fund and Education Trust Fund budget summaries (the "GENERAL FUND" and "ETF" columns under "${recommendation}"). The earmarked funds the same agencies spend (federal, local and other earmarked funds), printed beside them, are not recorded.`,
      `Revenue is the Executive Budget's net receipts by source for fiscal ${y.fy}, a column the book prints under "ESTIMATED": the revenue estimate the Governor's budget is built on, not collections.`,
      `The State General Fund total ("Total Appropriations") leaves out the conditional appropriations the summary lists below it (Conditional Appropriations Released and Not Released) and the agency transfers to the General Fund.`,
    ],
  };
}

function lsaTable(ctx: PlaceContext, y: Year, s: Sheet): { table: BudgetTable; act: string } {
  const doc = sheetId(y.fy, s.fund);
  if (editionStage(ctx, doc, y.fy) !== "adopted") throw new Error(`${doc} is not an enacted sheet`);
  const loaded = ctx.doc(doc);
  const pages = range(1, loaded.document.pages ?? 0);
  const sheet = readLsaSheet((p) => pdfPageWords(loaded.absPath, p), pages, {
    columnHeader: s.header,
    end:
      s.fund === "sgf"
        ? /^GRAND TOTAL SGF( APPROPRIATIONS)?$/
        : /^TOTAL K12, HIGHER ED, and OTHER$/,
    ...(s.fund === "sgf" ? { anyCaseAfter: /^SUB-TOTAL GENERAL FUND$/ } : {}),
  });
  const title = (wordLines(pdfPageWords(loaded.absPath, 1), 5)[0]?.words ?? [])
    .map((w) => w.text)
    .join(" ");
  if (!title.toUpperCase().includes(`(ACT ${s.act})`))
    throw new Error(`${doc}: the title does not name Act ${s.act}`);
  const printed = (r: LsaRow): PrintedRow => ({
    original: r.label,
    amount: r.amount ?? 0,
    page: r.page,
    pageLabel: `sheet page ${r.page}`,
  });
  const table = tableFrom(
    {
      id: `${s.fund}-by-agency`,
      measure: "spending",
      scope: s.fund === "sgf" ? "general_fund" : "non_general_fund",
      dimension: "department",
      basisKey: s.fund === "sgf" ? "sgf-appropriations" : "etf-appropriations",
      precision: 1,
      doc,
      title,
    },
    s.header,
    sheet.lines.map(printed),
    printed(sheet.total),
  );
  return { table, act: s.act };
}

function lsaSnapshot(ctx: PlaceContext, y: Year): BudgetSnapshot {
  const [sgfSheet, etfSheet] = y.sheets;
  const sgf = lsaTable(ctx, y, sgfSheet);
  const etf = lsaTable(ctx, y, etfSheet);
  const notes = [
    `Enacted appropriations, from the Legislative Services Agency Fiscal Division's comparison sheets of Act ${sgf.act} (State General Fund, column "${sgfSheet.header}") and Act ${etf.act} (Education Trust Fund, column "${etfSheet.header}"). Each line is an agency as the sheet prints it; the earmarkings and programs listed under an agency are part of its figure and are not listed again.`,
    `Vetoes: the Governor may veto items of an appropriation bill (Constitution of Alabama 2022, Section 126). LSA prints each act as enacted, and its sheets show no item veto for fiscal ${y.fy}, so nothing is subtracted.`,
    "Earmarked, federal and local funds the acts also appropriate are not on LSA's sheets and are not recorded. Supplemental appropriations made later in the year amend the budget and are not included.",
  ];
  for (const l of sgf.table.lines.filter((x) => /IF CONDITIONS/i.test(x.original)))
    notes.push(
      `The State General Fund total includes $${l.amount.toLocaleString("en-US")} appropriated on conditions ("${l.original}"). The Executive Budget lists the Governor's conditional recommendations outside its total.`,
    );
  if (!etfSheet.header.includes("ENACTED"))
    notes.push(
      `LSA heads the Education Trust Fund sheet's enacted column "${etfSheet.header}": the conference committee's version is the bill both houses passed and the act as enacted (the sheet is titled with Act ${etf.act}).`,
    );
  return {
    id: `fy${y.fy}-adopted`,
    fiscalYear: y.fy,
    stage: "adopted",
    stageLabel: "Enacted (appropriation acts)",
    role: "budget_year",
    columnLabel: `${sgfSheet.header}; ${etfSheet.header}`,
    totals: [totalOf(sgf.table, SGF_BASIS), totalOf(etf.table, ETF_BASIS)],
    tables: [sgf.table, etf.table],
    notes,
  };
}

function eventsOf(ctx: PlaceContext, y: Year): BudgetEvent[] {
  return y.enrolled.flatMap((e) => {
    const doc = billId(e);
    const pages = ctx.doc(doc).document.pages;
    if (String(pages) !== e.pages)
      throw new Error(`${doc} has ${pages} pages, expected ${e.pages}`);
    return e.events.map((ev) =>
      quotedEvent(ctx, {
        kind: ev.kind,
        date: ev.date,
        label: ev.label,
        status: "held",
        receipt: {
          doc,
          page: ev.page,
          pageLabel:
            ev.page === 1 ? "first page" : `PDF page ${ev.page} (the certificate of passage)`,
          table: `${e.bill} Enrolled`,
          row: null,
          column: null,
          quote: ev.quote,
        },
      }),
    );
  });
}

function cycleOf(ctx: PlaceContext, y: Year): CycleDraft {
  const notes = [
    "Alabama budgets one year at a time in two parts, the State General Fund and the Education Trust Fund, each enacted as its own act. Proposed figures are the Governor's Executive Budget; adopted figures are the Legislative Services Agency's sheets of the enacted acts.",
    "No document read here totals all funds: the budgets' earmarked, federal and local funds are left out on both sides.",
  ];
  if (y.enrolled.length === 0)
    notes.push(
      `No dates for fiscal ${y.fy}: the ${y.fy - 1} session's enrolled budget bills are not at the path alaleg.gov uses for later sessions (HTTP 404), and the Secretary of State's act pages are closed to robots.`,
    );
  else
    notes.push(
      "Dates are from the enrolled bills. The Governor's signature dates are on the Secretary of State's act pages (arc-sos.state.al.us), whose robots.txt disallows every path, so they are not recorded.",
    );
  return {
    cycle: `fy${y.fy}`,
    cycleLabel: `Fiscal year ${y.fy} (October 1, ${y.fy - 1} to September 30, ${y.fy})`,
    cadence: "annual",
    events: eventsOf(ctx, y),
    snapshots: [ebdSnapshot(ctx, y), lsaSnapshot(ctx, y)],
    notes,
  };
}

export const ALABAMA: PlaceBudgetSpec = {
  placeId: "01",
  placeName: "Alabama",
  fiscalYearStartMonth: 10,
  documents: YEARS.flatMap(documentsOf),
  cycles: (ctx) => YEARS.map((y) => cycleOf(ctx, y)),
  census: {
    comparisons: [],
    unavailable:
      "Alabama's enacted budgets are the State General Fund and Education Trust Fund appropriation acts. The Legislative Services Agency's sheets of the enacted acts total those two funds only, without the earmarked, federal and local funds the acts also appropriate, and no enacted document read here totals all funds. So there is no adopted all-funds budget for fiscal 2024 (Census's latest year) to set against Census general expenditure of the state government ($43,712,664,000 for fiscal 2024), which counts spending from every fund.",
  },
};
