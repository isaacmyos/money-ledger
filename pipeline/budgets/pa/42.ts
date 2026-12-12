// Pennsylvania (state government). Fiscal year July 1 to June 30, named for the year it ends. The
// General Assembly appropriates one year at a time in the General Appropriation Act; the
// state-related universities are funded by separate non-preferred appropriation acts.
//
// Proposed: the Governor's Executive Budget, the book the Office of the Budget publishes on the day
// of the budget address (pa.gov/agencies/budget), with its General Fund tracking run (the proposed
// General Fund appropriations, line by line). From the book (pipeline/budgets/pa/books.ts reads it):
//
// - all-funds operating spending by Commonwealth program, and all-funds revenue by source: the
//   "Summary of Revenues and Expenditures for the Operating Program" (page B3);
// - all-funds spending by fund: the Department Funding Summary's "Commonwealth Totals" row (E2),
//   whose seven fund columns add to the B3 total (the 2021-22 book has no such summary);
// - General Fund revenue by source: the General Fund Revenue Summary (C1);
// - authorized salaried complement (FTE) by agency (Section I);
// - General Fund state appropriations by department: the tracking run's department totals (the
//   Department Funding Summary's General Fund column for 2023-24, whose run is not published).
//
// Adopted: the Office of the Budget's enacted General Fund tracking run, published after the
// General Appropriation Act is signed: General Fund state appropriations by department. The
// Commonwealth publishes no statement of the enacted budget across all funds, no enacted revenue
// estimate and no enacted complement, and the act itself prints no totals, so the adopted
// snapshots hold the General Fund only (each says so). Dates come from the Governor's letter in the
// book and from the act's bill history on palegis.us.
//
// Every figure is printed in thousands of dollars (complement in whole FTE). Pages are PDF indexes;
// pageLabel gives the book's printed folio ("printed page B3").
import type {
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent, type TableMeta } from "../lib/build.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  bookTable,
  readBookRows,
  trackingRunDepartments,
  trackingRunTable,
  type BookTableSpec,
  type TrackingRun,
  type TrackingRunSpec,
} from "./books.ts";

const OB = "Pennsylvania Office of the Budget";
const LEGIS = "Pennsylvania General Assembly (palegis.us)";
const TERMS =
  "Public record of the Commonwealth of Pennsylvania (Right-to-Know Law); no license stated, reused as a public record with attribution";
const BUDGET_DOCS =
  "https://www.pa.gov/content/dam/copapwp-pagov/en/budget/documents/publications-and-reports/commonwealthbudget";
const PAST = `${BUDGET_DOCS}/past-budgets-to-2021-22`;
const PALEGIS = "https://www.palegis.us/legislation/bills";

/** "2026-27" for the fiscal year ending 2027. */
const fyLabel = (fy: number) => `${fy - 1}-${String(fy).slice(2)}`;

const KEY = {
  operating: "operating-budget",
  revenue: "operating-revenue",
  gfRevenue: "general-fund-revenue",
  gf: "general-fund-state",
  complement: "authorized-complement",
};

const BASIS = {
  operating:
    "The Commonwealth's operating budget across all funds, as the Governor's Executive Budget totals it (Total Program Expenditures): the General Fund, Motor License Fund and Lottery Fund, federal funds, and other funds (augmentations, restricted receipts and other special funds), before lapses of prior-year appropriations. The capital budget (bond-funded projects) is not included",
  revenue:
    "Revenues of the operating budget across all funds as the Governor's Executive Budget estimates them for the budget year: General Fund revenue net of refunds, Motor License Fund, Lottery Fund, federal funds and other funds; beginning balances are not included",
  gfRevenue:
    "General Fund revenue available for general appropriation as the Governor's Executive Budget estimates it for the budget year, before refunds; special restricted receipts, receipts augmenting appropriations and federal funds are not included",
  gf: "General Fund state appropriations as the Office of the Budget totals them: the General Appropriation Act's General Fund appropriations, executive authorizations, and the separate non-preferred appropriations to the state-related universities; federal funds and augmentations are not included",
  complement:
    "Authorized salaried complement of the agencies the book lists, in full-time equivalents, all funds",
};

const TITLE = {
  b3: "Summary of Revenues and Expenditures for the Operating Program",
  e2: "Department Funding Summary",
  c1: "General Fund Revenue Summary",
  i2: "Authorized Salaried Complement by Agency",
  run: "General Fund Tracking Run",
};

/** Names the books print two ways, keyed by the tidied printed name. */
const DEPARTMENT_ALIASES: Record<string, string> = {
  "State Ethics Commission": "Ethics Commission",
  "Lieutenant Governor's Office": "Lieutenant Governor",
  // The Milk Marketing Board was renamed the Milk Board.
  "Milk Marketing Board": "Milk Board",
};

/** General Fund revenue lines printed two ways. */
const GF_REVENUE_ALIASES: Record<string, string> = {
  "Insurance Premium Tax": "Insurance Premiums Tax",
  // Until 2024-25 the books print fines, penalties and interest as a heading over one row, "Other".
  "Fines, Penalties and Interest: Other": "Fines, Penalties, and Interest",
  "Fines, Penalties, and Interest: Other": "Fines, Penalties, and Interest",
};

const REVENUE_ALIASES: Record<string, string> = Object.fromEntries(
  [
    "Corporation Taxes",
    "Corporate Net Income Tax",
    "Personal Income Tax",
    "Sales and Use Tax",
    "All Other Revenues/Taxes",
    "Less Refunds",
  ].map((n) => [n, `General Fund: ${n}`]),
);

const FUND_COLUMNS = [
  "General Fund",
  "Motor License Fund",
  "Lottery Fund",
  "Federal Funds",
  "Augmentations",
  "Restricted",
  "Other Funds",
];

// ---- the documents of each year ----

interface Doc {
  id: string;
  title: string;
  url: string;
  file: string;
}

interface Run extends Doc {
  /** The budget year's column header as printed. */
  header: string;
  spec: Omit<TrackingRunSpec, "pages">;
  notes: string[];
}

interface Year {
  fy: number;
  book: Doc & {
    /** PDF pages: the operating program summary, the Department Funding Summary, General Fund revenue, complement. */
    pages: { b3: number; e2: number | null; c1: number; i2: number };
    /** The Governor's letter (page 2): its date. */
    letter: { date: string; quote: string };
  };
  /** The proposed General Fund tracking run, where the Office of the Budget publishes it. */
  proposedRun: Run | null;
  enactedRun: Run;
  act: Doc & {
    bill: string;
    passed: { date: string; quote: string; label: string };
    approved: { date: string; quote: string; veto: boolean };
  };
  /**
   * Where the enacted run marks appropriations with a star after their figures (2023-24: "*Requires
   * enactment of non-preferred legislation."), the footnote as printed: those appropriations were
   * not enacted by the General Appropriation Act and are taken out of the adopted figures. The run
   * may not mark any row unless this is set.
   */
  notEnacted?: { footnote: string; footnotePage: number };
  /** Later acts that appropriated money for the fiscal year: each item is added as its own line. */
  later?: LaterAct[];
  notes: string[];
}

interface LaterAct {
  /** The act's text as passed (bill PDF) and its bill page (for the approval date). */
  text: Doc;
  page: Doc;
  bill: string;
  act: string;
  name: string;
  approved: { date: string; quote: string };
  /** The act's appropriations for the fiscal year: the item's heading, read after `after`. */
  after: RegExp;
  items: { name: string; row: string; heading: RegExp; page: number }[];
}

const FOUR_COLUMNS = { columns: 4, column: 1, change: { from: 0, to: 1, change: 2 } };
const GRAND_TOTAL = /^(TOTAL|GENERAL FUND TOTAL|GENERAL FUND STATE APPROPRIATIONS TOTAL)$/;

const run = (
  fy: number,
  doc: Omit<Doc, "file">,
  stage: "proposed" | "enacted",
  header: string,
  headerLine: RegExp,
  notes: string[] = [],
  spec: Partial<Omit<TrackingRunSpec, "pages">> = {},
): Run => ({
  ...doc,
  file: `${stage}-gf-run-fy${fy}.pdf`,
  header,
  spec: { ...FOUR_COLUMNS, header: headerLine, total: GRAND_TOTAL, ...spec },
  notes,
});

const billPage = (
  session: number,
  bill: string,
  year: number,
  name = `General Appropriation Act of ${year}`,
): Doc => {
  const [kind, number] = bill.split(" ") as [string, string];
  const chamber = kind === "SB" ? "Senate Bill" : "House Bill";
  const prefix = name.startsWith("General Appropriation Act") ? "gaa" : "act";
  return {
    id: `${prefix}-${year}-${kind.toLowerCase()}${number}`,
    title: `${chamber} ${number} (${session}-${session + 1} session): ${name}, bill information and actions`,
    url: `${PALEGIS}/${session}/${kind.toLowerCase()}${number}`,
    file: `${prefix}-${year}-${kind.toLowerCase()}${number}.html`,
  };
};

const book = (
  fy: number,
  url: string,
  pages: Year["book"]["pages"],
  date: string,
  printed: string,
): Year["book"] => ({
  id: `executive-budget-fy${fy}`,
  title: `${fyLabel(fy)} Governor's Executive Budget`,
  url,
  file: `executive-budget-fy${fy}.pdf`,
  pages,
  letter: { date, quote: `${printed} To the People of` },
});

const PROPOSED_HEADER = /Supplementals\s+Budget\s+\$ Change/;

const YEARS: Year[] = [
  {
    fy: 2027,
    book: book(
      2027,
      `${BUDGET_DOCS}/2026-27-budget-documents/2026-27%20budget%20document.web.v.3.pdf`,
      { b3: 71, e2: 182, c1: 98, i2: 762 },
      "2026-02-03",
      "February 3, 2026",
    ),
    proposedRun: run(
      2027,
      {
        id: "proposed-gf-run-fy2027",
        title:
          "2026-27 Proposed Budget General Fund Appropriation (2026-27 General Fund Tracking Run)",
        url: `${BUDGET_DOCS}/2026-27-budget-documents/2026-27%20executive%20budget%20-%20general%20fund%20tracking%20run%20-%20state%20appropriations.pdf`,
      },
      "proposed",
      "2026-27 Budget",
      PROPOSED_HEADER,
    ),
    enactedRun: run(
      2027,
      {
        id: "enacted-gf-run-fy2027",
        title:
          "2026-27 Enacted Budget General Fund Appropriation (2026-27 General Fund Tracking Run)",
        url: `${BUDGET_DOCS}/2026-27-budget-documents/2026-27%20enacted%20budget%20-%20general%20fund%20appropriations%20web.pdf`,
      },
      "enacted",
      "2026-27 Budget",
      /Supplementals\s+Budget\s+Change\s+Change/,
      [
        'The run\'s own page title ("2026-27 General Fund Tracking Run") is the same as the proposed run\'s; the Office of the Budget publishes it as the "2026-27 Enacted Budget General Fund Appropriation" (file "2026-27 enacted budget - general fund appropriations"), dated July 12, 2026, the day the General Appropriation Act of 2026 was approved, and its total differs from the proposal\'s.',
      ],
    ),
    act: {
      ...billPage(2025, "HB 2400", 2026),
      bill: "HB 2400",
      passed: {
        date: "2026-07-12",
        quote: "House concurred in Senate amendments, July 12, 2026 (167-35)",
        label:
          "The House concurs in the Senate's amendments: the General Assembly passes HB 2400, the General Appropriation Act of 2026",
      },
      approved: {
        date: "2026-07-12",
        quote: "Approved by the Governor, July 12, 2026 Act No. 1A of 2026, July 12, 2026",
        veto: false,
      },
    },
    notes: [],
  },
  {
    fy: 2026,
    book: book(
      2026,
      `${PAST}/2025-26-budget-documents/2025-26%20budget%20book.webversion.pdf`,
      { b3: 66, e2: 237, c1: 94, i2: 812 },
      "2025-02-04",
      "February 4, 2025",
    ),
    proposedRun: run(
      2026,
      {
        id: "proposed-gf-run-fy2026",
        title:
          "2025-26 Proposed Budget General Fund Appropriation (2025-26 General Fund Tracking Run)",
        url: `${PAST}/2025-26-budget-documents/2025-26%20executive%20budget%20-%20proposed%20general%20fund%20state%20appropriations%20-%20web.pdf`,
      },
      "proposed",
      "2025-26 Budget",
      PROPOSED_HEADER,
    ),
    enactedRun: run(
      2026,
      {
        id: "enacted-gf-run-fy2026",
        title:
          "2025-26 Enacted Budget General Fund Appropriation (2025-26 General Fund Budget - Tracking Run)",
        url: `${PAST}/2025-26-budget-documents/2025-26%20enacted%20budget%20-%20general%20fund%20state%20appropriations%20v2.pdf`,
      },
      "enacted",
      "2025-26 Budget",
      /Revised\s+Budget\s+Change\s+Change/,
    ),
    act: {
      ...billPage(2025, "SB 160", 2025),
      bill: "SB 160",
      passed: {
        date: "2025-11-12",
        quote:
          "Senate concurred in House amendments to Senate amendments, as amended by the House, Nov. 12, 2025 (40-9)",
        label:
          "The Senate concurs in the House's amendments: the General Assembly passes SB 160, the General Appropriation Act of 2025",
      },
      approved: {
        date: "2025-11-12",
        quote: "Approved by the Governor, Nov. 12, 2025 Act No. 1A of 2025, Nov. 12, 2025",
        veto: false,
      },
    },
    notes: [
      "The 2025-26 budget was enacted on November 12, 2025, more than four months after the fiscal year began on July 1, 2025.",
    ],
  },
  {
    fy: 2025,
    book: book(
      2025,
      `${PAST}/2024-25-budget-documents/budget%20book%202024-25%20-%20web%20version.3.pdf`,
      { b3: 68, e2: 238, c1: 96, i2: 822 },
      "2024-02-06",
      "February 6, 2024",
    ),
    proposedRun: run(
      2025,
      {
        id: "proposed-gf-run-fy2025",
        title:
          "2024-25 Proposed Budget General Fund Appropriation (2024-25 General Fund Tracking Run)",
        url: `${PAST}/2024-25-budget-documents/2024-25%20executive%20budget%20-%20web%20track.pdf`,
      },
      "proposed",
      "2024-25 Budget",
      PROPOSED_HEADER,
    ),
    enactedRun: run(
      2025,
      {
        id: "enacted-gf-run-fy2025",
        title: "2024-25 Enacted General Fund Tracking Run",
        url: `${PAST}/2024-25-budget-documents/enacted%20tracking%20run%207-11-2024.pdf`,
      },
      "enacted",
      "2024-25 Enacted",
      /Supplementals\s+Enacted\s+\$ Change/,
    ),
    act: {
      ...billPage(2023, "SB 1001", 2024),
      bill: "SB 1001",
      passed: {
        date: "2024-07-11",
        quote: "Senate concurred in House amendments, July 11, 2024 (44-5)",
        label:
          "The Senate concurs in the House's amendments: the General Assembly passes SB 1001, the General Appropriation Act of 2024",
      },
      approved: {
        date: "2024-07-11",
        quote: "Approved by the Governor, July 11, 2024 Act No. 1A of 2024, July 11, 2024",
        veto: false,
      },
    },
    notes: [],
  },
  {
    fy: 2024,
    book: book(
      2024,
      `${PAST}/2023-24-budget-documents/budget%20book%202023-24%20web%20v.5.04182023.pdf`,
      { b3: 58, e2: 223, c1: 85, i2: 797 },
      "2023-03-07",
      "March 7, 2023",
    ),
    proposedRun: null,
    enactedRun: run(
      2024,
      {
        id: "enacted-gf-run-fy2024",
        title: "2023-24 Enacted General Fund Tracking Run",
        url: `${PAST}/2023-24-budget-documents/enacted%20gf%20track%20-%20govrevised%20web%20track.pdf`,
      },
      "enacted",
      "2023-24 Enacted",
      /Supplementals\s+Enacted\s+\$ Change/,
      [
        "The run's Transfer to Agricultural College Land Scrip Fund, also marked as needing non-preferred legislation, is left out and not added back: HB 1461 appropriates the money of the fund's restricted account without stating an amount. The University of Pennsylvania's veterinary and infectious-disease appropriations for 2023-24 were made only by HB 613 in July 2024, at $100,000 each.",
        'The Office of the Budget\'s site lists this file as "2023-24 Proposed Budget General Fund Appropriation"; the file itself is titled "2023-24 Enacted General Fund Tracking Run", heads its column "2023-24 Enacted", and its total ($44,974,425 thousand) is not the proposal\'s ($44,396,715 thousand in the Governor\'s Executive Budget). The stage is taken from the document.',
      ],
    ),
    act: {
      ...billPage(2023, "HB 611", 2023),
      bill: "HB 611",
      passed: {
        date: "2023-07-05",
        quote: "House concurred in Senate amendments, July 5, 2023 (117-86)",
        label:
          "The House concurs in the Senate's amendments: the General Assembly passes HB 611, the General Appropriation Act of 2023",
      },
      approved: {
        date: "2023-08-03",
        quote:
          "Approved by the Governor, Aug. 3, 2023 Act No. 1A of 2023, Aug. 3, 2023 (Line Item Veto)",
        veto: true,
      },
    },
    notEnacted: {
      footnote: "*Requires enactment of non-preferred legislation.",
      footnotePage: 11,
    },
    later: [
      {
        text: {
          id: "hb1461-2023-text",
          title:
            "House Bill 1461 (2023-2024 session), Printer's No. 2288: State-related University Nonpreferred Appropriation Act of 2023 (Act 11A of 2023), as passed",
          url: `${PALEGIS}/text/PDF/2023/0/HB1461/PN2288`,
          file: "hb1461-2023-pn2288.pdf",
        },
        page: billPage(
          2023,
          "HB 1461",
          2023,
          "State-related University Nonpreferred Appropriation Act of 2023",
        ),
        bill: "HB 1461",
        act: "Act 11A of 2023",
        name: "State-related University Nonpreferred Appropriation Act of 2023",
        approved: {
          date: "2023-11-16",
          quote: "Approved by the Governor, Nov. 16, 2023 Act No. 11A of 2023, Nov. 16, 2023",
        },
        after: /SECTION 10\.\s+APPROPRIATIONS/,
        items: [
          {
            name: "The Pennsylvania State University: General Support",
            row: "(1) TO THE PENNSYLVANIA STATE UNIVERSITY, FOR GENERAL SUPPORT.",
            heading: /\(1\)\s+TO THE PENNSYLVANIA STATE UNIVERSITY, FOR GENERAL/,
            page: 7,
          },
          {
            name: "The Pennsylvania State University: Pennsylvania College of Technology",
            row: "(2) TO THE PENNSYLVANIA STATE UNIVERSITY, FOR THE PENNSYLVANIA COLLEGE OF TECHNOLOGY.",
            heading: /\(2\)\s+TO THE PENNSYLVANIA STATE UNIVERSITY, FOR THE/,
            page: 7,
          },
          {
            name: "University of Pittsburgh: General Support",
            row: "(3) TO THE UNIVERSITY OF PITTSBURGH, FOR GENERAL SUPPORT.",
            heading: /\(3\)\s+TO THE UNIVERSITY OF PITTSBURGH, FOR GENERAL/,
            page: 7,
          },
          {
            name: "University of Pittsburgh: Rural Education Outreach",
            row: "(4) TO THE UNIVERSITY OF PITTSBURGH, FOR RURAL EDUCATION OUTREACH.",
            heading: /\(4\)\s+TO THE UNIVERSITY OF PITTSBURGH, FOR RURAL EDUCATION/,
            page: 7,
          },
          {
            name: "Temple University: General Support",
            row: "(5) TO TEMPLE UNIVERSITY, FOR GENERAL SUPPORT.",
            heading: /\(5\)\s+TO TEMPLE UNIVERSITY, FOR GENERAL SUPPORT/,
            page: 7,
          },
          {
            name: "Lincoln University: General Support",
            row: "(6) TO LINCOLN UNIVERSITY, FOR GENERAL SUPPORT.",
            heading: /\(6\)\s+TO LINCOLN UNIVERSITY, FOR GENERAL SUPPORT/,
            page: 7,
          },
        ],
      },
      {
        text: {
          id: "hb613-2024-text",
          title:
            "House Bill 613 (2023-2024 session), Printer's No. 3479: State-aided University Nonpreferred Appropriation Act of 2024 (Act 11A of 2024), as passed",
          url: `${PALEGIS}/text/PDF/2023/0/HB0613/PN3479`,
          file: "hb613-2024-pn3479.pdf",
        },
        page: billPage(
          2023,
          "HB 613",
          2024,
          "State-aided University Nonpreferred Appropriation Act of 2024",
        ),
        bill: "HB 613",
        act: "Act 11A of 2024",
        name: "State-aided University Nonpreferred Appropriation Act of 2024",
        approved: {
          date: "2024-07-11",
          quote: "Approved by the Governor, July 11, 2024 Act No. 11A of 2024, July 11, 2024",
        },
        after: /\(B\)\s+PRIOR FISCAL YEAR/,
        items: [
          {
            name: "University of Pennsylvania: Veterinary Activities",
            row: "(1) TO THE UNIVERSITY OF PENNSYLVANIA, FOR VETERINARY ACTIVITIES.",
            heading: /\(1\)\s+TO THE UNIVERSITY OF PENNSYLVANIA, FOR VETERINARY/,
            page: 8,
          },
          {
            name: "University of Pennsylvania: Center for Infectious Diseases",
            row: "(2) TO THE UNIVERSITY OF PENNSYLVANIA, FOR THE CENTER FOR INFECTIOUS DISEASES.",
            heading: /\(2\)\s+TO THE UNIVERSITY OF PENNSYLVANIA, FOR THE CENTER/,
            page: 8,
          },
        ],
      },
    ],
    notes: [
      "No General Fund tracking run was published with the 2023-24 Governor's Executive Budget, so the proposed General Fund by department is the book's Department Funding Summary, General Fund column, which lists the Commission on Crime and Delinquency apart from the Executive Offices.",
    ],
  },
  {
    fy: 2023,
    book: book(
      2023,
      `${PAST}/2022-23-budget-documents/budget%20book%202022-23_web%20version.pdf`,
      { b3: 58, e2: 269, c1: 86, i2: 855 },
      "2022-02-08",
      "February 8, 2022",
    ),
    proposedRun: run(
      2023,
      {
        id: "proposed-gf-run-fy2023",
        title:
          "2022-23 Proposed Budget General Fund Appropriation (2022-23 General Fund Tracking Run)",
        url: `${PAST}/2022-23-budget-documents/web%20track%202022-23.pdf`,
      },
      "proposed",
      "2022-23 Budget",
      PROPOSED_HEADER,
    ),
    enactedRun: run(
      2023,
      {
        id: "enacted-gf-run-fy2023",
        title: "2022-23 Enacted Budget General Fund Appropriation (General Fund Tracking Run)",
        url: `${PAST}/2022-23-budget-documents/2022-23%20enacted%20budget%20line%20item%20appropriations.pdf`,
      },
      "enacted",
      "Budget 2022-23",
      /Available\s+Supplemental\s+Revised\s+Budget/,
      [],
      { columns: 6, column: 3, change: { from: 2, to: 3, change: 4 } },
    ),
    act: {
      ...billPage(2021, "SB 1100", 2022),
      bill: "SB 1100",
      passed: {
        date: "2022-07-08",
        quote: "Senate concurred in House amendments, July 8, 2022 (47-3)",
        label:
          "The Senate concurs in the House's amendments: the General Assembly passes SB 1100, the General Appropriation Act of 2022",
      },
      approved: {
        date: "2022-07-08",
        quote: "Approved by the Governor, July 8, 2022 Act No. 1A of 2022, July 8, 2022",
        veto: false,
      },
    },
    notes: [],
  },
  {
    fy: 2022,
    book: book(
      2022,
      `${PAST}/2021-22--budget-documents/2021-2022%20executive%20budget%20book.web%20version.updated.030421.pdf`,
      { b3: 68, e2: null, c1: 96, i2: 903 },
      "2021-02-02",
      "February 2, 2021",
    ),
    proposedRun: run(
      2022,
      {
        id: "proposed-gf-run-fy2022",
        title:
          "2021-22 Proposed Budget Line-Item Appropriation (2021-22 General Fund Tracking Run)",
        url: `${PAST}/2021-22--budget-documents/2021-22%20web%20track%20002.pdf`,
      },
      "proposed",
      "2021-22 Budget",
      PROPOSED_HEADER,
    ),
    enactedRun: run(
      2022,
      {
        id: "enacted-gf-run-fy2022",
        title: "2021-22 Enacted Budget Line Item Appropriations (General Fund Tracking Run)",
        url: `${PAST}/2021-22--budget-documents/2021-22%20budget%20track%20-%20enacted.pdf`,
      },
      "enacted",
      "2021-22 Enacted Budget",
      /Supplementals\s+Budget\s+\$ Change/,
    ),
    act: {
      ...billPage(2021, "SB 255", 2021),
      bill: "SB 255",
      passed: {
        date: "2021-06-25",
        quote: "Senate concurred in House amendments, June 25, 2021 (43-7)",
        label:
          "The Senate concurs in the House's amendments: the General Assembly passes SB 255, the General Appropriation Act of 2021",
      },
      approved: {
        date: "2021-06-30",
        quote:
          "Approved by the Governor, June 30, 2021 Act No. 1A of 2021, June 30, 2021 (Line Item Veto)",
        veto: true,
      },
    },
    notes: [
      "The 2021-22 Governor's Executive Budget has no Department Funding Summary, so the proposed snapshot has no all-funds table by fund.",
    ],
  },
];

// ---- reading ----

/** The book's printed folio, from the page footer ("B3", "C1-10", "I2"). */
function folio(ctx: PlaceContext, doc: string, page: number): string {
  const lines = ctx
    .pageText(doc, page)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
  for (const line of lines.slice(-3).reverse()) {
    const m = /^([A-J]\d{1,2}(-\d{1,3})?)\b/.exec(line);
    if (m) return `printed page ${m[1]}`;
  }
  throw new Error(`${doc} p${page}: no printed page number in the footer`);
}

const proposedColumn = (fy: number, table: string, header: string) =>
  `Governor's Executive Budget ${fyLabel(fy)}, ${table}: ${header}`;

const enactedColumn = (fy: number, header: string) =>
  `${fyLabel(fy)} Enacted Budget, ${TITLE.run}: ${header}`;

function bookTables(ctx: PlaceContext, y: Year) {
  const id = y.book.id;
  const pageText = (p: number) => ctx.pageText(id, p);
  const budget = `${fyLabel(y.fy)} Budget`;
  const year = fyLabel(y.fy);
  const meta = (
    m: Omit<TableMeta, "doc" | "pageLabel" | "precision"> & { page: number },
    spec: BookTableSpec,
    title: string,
    unit: "thousands" | "positions" = "thousands",
  ): BudgetTable =>
    bookTable(pageText, {
      ...m,
      doc: id,
      pageLabel: folio(ctx, id, m.page),
      precision: unit === "thousands" ? 1000 : 1,
      spec,
      unit,
      columnLabel: proposedColumn(y.fy, title, spec.year === null ? "" : budget),
    });

  const b3 = y.book.pages.b3;
  const byProgram = meta(
    {
      id: "by-program",
      measure: "spending",
      scope: "all_funds",
      dimension: "category",
      basisKey: KEY.operating,
      page: b3,
      title: TITLE.b3,
    },
    {
      start: /^\s*PROGRAM EXPENDITURES\s*$/,
      end: /^Total Program Expenditures$/,
      columns: 7,
      column: 2,
      year,
    },
    TITLE.b3,
  );
  const revenue = meta(
    {
      id: "revenue-by-source",
      measure: "revenue",
      scope: "all_funds",
      dimension: "source",
      basisKey: KEY.revenue,
      page: b3,
      title: TITLE.b3,
      aliases: REVENUE_ALIASES,
    },
    {
      start: /^\s*REVENUES\s*$/,
      end: /^Total Revenues( and Balances)?$/,
      columns: 7,
      column: 2,
      year,
      skip: /^\s*(General Fund:\s*$|Total General Fund\b)/,
    },
    TITLE.b3,
  );
  const gfRevenue = meta(
    {
      id: "general-fund-revenue-by-source",
      measure: "revenue",
      scope: "general_fund",
      dimension: "source",
      basisKey: KEY.gfRevenue,
      page: y.book.pages.c1,
      title: TITLE.c1,
      aliases: GF_REVENUE_ALIASES,
    },
    {
      start: /^\s*Actual\s+Estimated\s+Budget\s+Estimated/,
      end: /^GENERAL FUND TOTAL$/,
      columns: 7,
      column: 2,
      year,
      // Group headings (some wrapped over two lines) and subtotals.
      skip: /^\s*(TAX REVENUE|NONTAX REVENUE|Corporation Taxes|Consumption Taxes|Other Taxes|Selective Business:|Licenses, Fees,? and( Miscellaneous:)?\s*$|Miscellaneous:\s*$|Total - |TOTAL TAX REVENUE|TOTAL NONTAX REVENUE|Details may not)/,
    },
    TITLE.c1,
  );
  const complement = meta(
    {
      id: "complement-by-agency",
      measure: "positions",
      scope: "all_funds",
      dimension: "department",
      basisKey: KEY.complement,
      page: y.book.pages.i2,
      title: TITLE.i2,
      aliases: DEPARTMENT_ALIASES,
    },
    {
      start: /^\s*Department\s+Actual\s+Actual\s+Actual\s+Available\s+Budget/,
      end: /^TOTAL ALL DEPARTMENTS$/,
      columns: 5,
      column: 4,
      year,
    },
    TITLE.i2,
    "positions",
  );

  // The Department Funding Summary: General Fund by department, and its Commonwealth Totals row,
  // whose fund columns add to the operating budget's Total Program Expenditures.
  let e2General: BudgetTable | null = null;
  let byFund: BudgetTable | null = null;
  const e2 = y.book.pages.e2;
  if (e2 !== null) {
    const spec: BookTableSpec = {
      start: /^\s*Fund\s+Fund\s+Fund\s+Funds\s+ations/,
      end: /^Commonwealth Totals$/,
      columns: 7,
      column: 0,
      year: null,
    };
    const e2Label = folio(ctx, id, e2);
    e2General = bookTable(pageText, {
      id: "general-fund-by-department",
      measure: "spending",
      scope: "general_fund",
      dimension: "department",
      basisKey: KEY.gf,
      precision: 1000,
      doc: id,
      page: e2,
      pageLabel: e2Label,
      title: TITLE.e2,
      aliases: DEPARTMENT_ALIASES,
      spec,
      unit: "thousands",
      columnLabel: proposedColumn(y.fy, TITLE.e2, "General Fund"),
    });
    const totals = readBookRows(pageText(e2), spec).at(-1);
    if (!totals) throw new Error(`${id}: no Commonwealth Totals row`);
    const title = `${TITLE.e2}, Commonwealth Totals row`;
    byFund = {
      id: "by-fund",
      measure: "spending",
      scope: "all_funds",
      dimension: "fund",
      basisKey: KEY.operating,
      precision: 1000,
      title,
      total: byProgram.total,
      lines: FUND_COLUMNS.flatMap((fund, i) => {
        const printed = totals.figures[i] as string;
        if (/^[-–—]$/.test(printed)) return [];
        const amount = Number(printed.replace(/[$,]/g, "")) * 1000;
        const { name, key } = normalizeLabel(fund);
        return [
          {
            key,
            name,
            original: fund,
            amount,
            receipt: {
              doc: id,
              page: e2,
              pageLabel: e2Label,
              table: title,
              row: totals.label,
              column: proposedColumn(y.fy, TITLE.e2, fund),
            },
          },
        ];
      }),
    };
  }
  return { byProgram, revenue, gfRevenue, complement, e2General, byFund };
}

function parseRun(ctx: PlaceContext, r: Run): TrackingRun {
  const pages = ctx.doc(r.id).document.pages ?? 0;
  return trackingRunDepartments((p) => ctx.pageText(r.id, p), {
    ...r.spec,
    pages: { first: 1, last: pages },
  });
}

const RUN_META = {
  id: "general-fund-by-department",
  measure: "spending",
  scope: "general_fund",
  dimension: "department",
  basisKey: KEY.gf,
  precision: 1000,
  title: TITLE.run,
} as const;

function readRun(ctx: PlaceContext, r: Run, columnLabel: string): BudgetTable {
  const parsed = parseRun(ctx, r);
  if (parsed.departments.some((d) => d.starred.length > 0))
    throw new Error(`${r.id}: the run marks appropriations with a star; say what the star means`);
  return trackingRunTable(parsed, {
    ...RUN_META,
    aliases: DEPARTMENT_ALIASES,
    doc: r.id,
    columnLabel,
    pageLabel: (p) => `page ${p} of the run`,
  });
}

/** An appropriation printed in an act's text: the "STATE APPROPRIATION....$n" line after its heading. */
function actFigure(
  ctx: PlaceContext,
  doc: string,
  page: number,
  after: RegExp,
  heading: RegExp,
): { amount: number; page: number } {
  const lines = ctx.pageText(doc, page).split("\n");
  const from = Math.max(
    0,
    lines.findIndex((l) => after.test(l)),
  );
  const at = lines.findIndex((l, i) => i >= from && heading.test(l));
  if (at < 0) throw new Error(`${doc} p${page}: no ${heading} after ${after}`);
  const amountOn = (text: string[]) =>
    text.map((l) => /STATE APPROPRIATION\.*\$([\d,]+)\s*$/.exec(l.trim())).find((m) => m);
  let m = amountOn(lines.slice(at + 1));
  let onPage = page;
  if (!m) {
    onPage = page + 1;
    m = amountOn(ctx.pageText(doc, onPage).split("\n"));
  }
  if (!m) throw new Error(`${doc} p${page}: no state appropriation after ${heading}`);
  return { amount: Number((m[1] as string).replace(/,/g, "")), page: onPage };
}

/**
 * The adopted General Fund table of a run that marks appropriations as not enacted by the
 * General Appropriation Act: each department that has such appropriations is its total row less
 * them (a derived figure, citing every input), and each later act's appropriations for the year
 * are added as their own lines, read from the act's text.
 */
function adoptedRunTable(ctx: PlaceContext, y: Year, columnLabel: string): BudgetTable {
  const r = y.enactedRun;
  const parsed = parseRun(ctx, r);
  const marked = parsed.departments.flatMap((d) => d.starred);
  if (marked.length === 0) return readRun(ctx, r, columnLabel);
  const notEnacted = y.notEnacted;
  if (!notEnacted) throw new Error(`${r.id}: the run marks appropriations with a star`);
  if (!ctx.pageText(r.id, notEnacted.footnotePage).includes(notEnacted.footnote))
    throw new Error(
      `${r.id}: footnote "${notEnacted.footnote}" not on p${notEnacted.footnotePage}`,
    );
  const cite = (row: string, page: number) => ({
    doc: r.id,
    page,
    pageLabel: `page ${page} of the run`,
    table: TITLE.run,
    row,
    column: columnLabel,
  });
  const markedLabel = (m: { row: string; under: string | null }) =>
    m.under && m.under !== m.row ? `${m.under}: ${m.row}` : m.row;
  const why = `the appropriations it marks "${notEnacted.footnote}"`;

  const lines: BudgetLine[] = [];
  for (const d of parsed.departments) {
    if (d.value === null || d.value === 0) continue;
    const { name, key } = normalizeLabel(d.department, DEPARTMENT_ALIASES);
    if (d.starred.length === 0) {
      lines.push({
        key,
        name,
        original: d.row,
        amount: d.value * 1000,
        receipt: cite(d.row, d.page),
      });
      continue;
    }
    const out = d.starred.reduce((acc, m) => acc + (m.value ?? 0), 0);
    lines.push({
      key,
      name,
      original: d.row,
      amount: (d.value - out) * 1000,
      receipt: {
        ...cite(d.row, d.page),
        derived: {
          method: `adopted under the General Appropriation Act = the run's "${d.row}" less ${why} (${d.starred.map(markedLabel).join("; ")}), which the act did not enact`,
          inputs: [cite(d.row, d.page), ...d.starred.map((m) => cite(m.row, m.page))],
        },
      },
    });
  }
  const laterCites: BudgetLine["receipt"][] = [];
  let laterSum = 0;
  for (const act of y.later ?? []) {
    const column = `${act.name} (${act.bill}, ${act.act}): State appropriation`;
    for (const item of act.items) {
      const f = actFigure(ctx, act.text.id, item.page, act.after, item.heading);
      const name = `${item.name} (${act.act}, ${act.bill})`;
      const receipt = {
        doc: act.text.id,
        page: f.page,
        pageLabel: `page ${f.page} of the act`,
        table: `${act.name}, appropriations for ${fyLabel(y.fy)}`,
        row: item.row,
        column,
      };
      lines.push({
        key: normalizeLabel(name).key,
        name,
        original: item.row,
        amount: f.amount,
        receipt,
      });
      laterCites.push(receipt);
      laterSum += f.amount;
    }
  }
  const outSum = marked.reduce((acc, m) => acc + (m.value ?? 0), 0);
  const totalCite = cite(parsed.total.row, parsed.total.page);
  return {
    ...RUN_META,
    total: {
      amount: (parsed.total.value - outSum) * 1000 + laterSum,
      receipt: {
        ...totalCite,
        derived: {
          method: `adopted = the run's ${parsed.total.row} less ${why}, which the General Appropriation Act did not enact${
            laterCites.length > 0 ? ", plus the appropriations for the year made by later acts" : ""
          }`,
          inputs: [
            totalCite,
            ...parsed.departments.flatMap((d) => d.starred.map((m) => cite(m.row, m.page))),
            ...laterCites,
          ],
        },
      },
    },
    lines,
  };
}

const total = (t: BudgetTable, basis: string): BudgetTotal => ({
  measure: t.measure,
  scope: t.scope,
  basisKey: t.basisKey,
  basis,
  value: t.total,
});

function proposed(ctx: PlaceContext, y: Year): BudgetSnapshot {
  const b = bookTables(ctx, y);
  const general = y.proposedRun
    ? readRun(ctx, y.proposedRun, proposedColumn(y.fy, TITLE.run, y.proposedRun.header))
    : b.e2General;
  if (!general) throw new Error(`fy${y.fy}: no proposed General Fund table`);
  const tables = [
    b.byProgram,
    ...(b.byFund ? [b.byFund] : []),
    general,
    b.revenue,
    b.gfRevenue,
    b.complement,
  ];
  return {
    id: `fy${y.fy}-proposed`,
    fiscalYear: y.fy,
    stage: "proposed",
    stageLabel: "Governor's Executive Budget",
    role: "budget_year",
    columnLabel: proposedColumn(y.fy, TITLE.b3, `${fyLabel(y.fy)} Budget`),
    totals: [
      total(b.byProgram, BASIS.operating),
      total(general, BASIS.gf),
      total(b.revenue, BASIS.revenue),
      total(b.gfRevenue, BASIS.gfRevenue),
      total(b.complement, BASIS.complement),
    ],
    tables,
    notes: [
      "The Governor's proposal as the Governor's Executive Budget prints it, in thousands of dollars (complement in full-time equivalents).",
      y.proposedRun
        ? "General Fund by department is the proposed General Fund tracking run published with the book: each department's total row (or its single appropriation), in the same form as the enacted run."
        : "General Fund by department is the book's Department Funding Summary, General Fund column.",
      "Revenues are the book's estimates for the budget year; the operating budget's revenue by source shows General Fund taxes net of refunds, and the General Fund revenue summary shows them before refunds.",
    ],
  };
}

function adopted(ctx: PlaceContext, y: Year): BudgetSnapshot {
  const label = enactedColumn(y.fy, y.enactedRun.header);
  const general = adoptedRunTable(ctx, y, label);
  return {
    id: `fy${y.fy}-adopted`,
    fiscalYear: y.fy,
    stage: "adopted",
    stageLabel: "Enacted Budget",
    role: "budget_year",
    columnLabel: label,
    totals: [total(general, BASIS.gf)],
    tables: [general],
    notes: [
      "General Fund state appropriations only: the Office of the Budget's enacted General Fund tracking run is its only published statement of the enacted budget. No enacted all-funds total, revenue estimate or complement is published, and the General Appropriation Act prints no totals.",
      ...(y.act.approved.veto
        ? [
            `The Governor approved ${y.act.bill} with line-item vetoes (the bill history reads "Line Item Veto"); the figures are the enacted run as the Office of the Budget published it.`,
          ]
        : []),
      ...(y.notEnacted
        ? [
            `The run includes appropriations it marks "${y.notEnacted.footnote}": the General Appropriation Act did not enact them, so they are taken out of the department figures and the total, each of which is the run's printed figure less those appropriations (each such receipt lists its inputs).`,
          ]
        : []),
      ...(y.later && y.later.length > 0
        ? [
            `Includes appropriations made in later acts (${y.later
              .map(
                (a) => `${a.bill}, the ${a.name}, ${a.act}, approved ${longDate(a.approved.date)}`,
              )
              .join(
                "; ",
              )}), each as its own line at the amount the act appropriates for ${fyLabel(y.fy)}.`,
          ]
        : []),
      ...y.enactedRun.notes,
    ],
  };
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const longDate = (iso: string) => {
  const [yy, mm, dd] = iso.split("-").map(Number) as [number, number, number];
  return `${MONTHS[mm - 1]} ${dd}, ${yy}`;
};

function events(ctx: PlaceContext, y: Year): BudgetEvent[] {
  const bill = (table: string, quote: string) => ({
    doc: y.act.id,
    page: null,
    pageLabel: "bill information and actions",
    table,
    row: null,
    column: null,
    quote,
  });
  return [
    quotedEvent(ctx, {
      kind: "proposed_released",
      date: y.book.letter.date,
      label: `The Governor's Executive Budget for ${fyLabel(y.fy)} is presented to the General Assembly (the Governor's letter in the book is dated that day)`,
      status: "held",
      receipt: {
        doc: y.book.id,
        page: 2,
        pageLabel: "printed page i (Governor's letter)",
        table: "Governor's letter",
        row: null,
        column: null,
        quote: y.book.letter.quote,
      },
    }),
    quotedEvent(ctx, {
      kind: "adopted",
      date: y.act.passed.date,
      label: y.act.passed.label,
      status: "held",
      receipt: bill("Actions", y.act.passed.quote),
    }),
    quotedEvent(ctx, {
      kind: "adopted",
      date: y.act.approved.date,
      label: `The Governor approves ${y.act.bill}${y.act.approved.veto ? ", with line-item vetoes" : ""} (Act 1A of ${y.fy - 1})`,
      status: "held",
      receipt: bill("Actions", y.act.approved.quote),
    }),
    ...(y.later ?? []).map((a) =>
      quotedEvent(ctx, {
        kind: "adopted",
        date: a.approved.date,
        label: `Later act: the Governor approves ${a.bill}, the ${a.name} (${a.act}), with appropriations for ${fyLabel(y.fy)}`,
        status: "held",
        receipt: {
          doc: a.page.id,
          page: null,
          pageLabel: "bill information and actions",
          table: "Actions",
          row: null,
          column: null,
          quote: a.approved.quote,
        },
      }),
    ),
    quotedEvent(ctx, {
      kind: "fiscal_year_start",
      date: `${y.fy - 1}-07-01`,
      label: "The fiscal year begins",
      status: "held",
      receipt: bill("Short Title", `for the fiscal year July 1, ${y.fy - 1}, to June 30, ${y.fy}`),
    }),
  ];
}

function cycle(ctx: PlaceContext, y: Year): CycleDraft {
  return {
    cycle: `fy${y.fy}`,
    cycleLabel: `Fiscal year ${fyLabel(y.fy)} (July 1, ${y.fy - 1} to June 30, ${y.fy})`,
    cadence: "annual",
    events: events(ctx, y),
    snapshots: [proposed(ctx, y), adopted(ctx, y)],
    notes: [
      ...y.notes,
      "The proposed snapshot covers all funds; the adopted snapshot covers the General Fund only, because that is all the Commonwealth publishes of the enacted budget. Compare the two on the General Fund.",
      "Supplemental appropriations made later in the fiscal year are not included.",
    ],
  };
}

// ---- documents ----

function documents(): DocumentSpec[] {
  const out: DocumentSpec[] = [];
  const add = (d: Doc, publisher: string, format: DocumentSpec["format"], fy: number) =>
    out.push({
      id: d.id,
      title: d.title,
      publisher,
      url: d.url,
      format,
      file: d.file,
      coversYear: fy,
      terms: TERMS,
    });
  for (const y of YEARS) {
    add(y.book, OB, "pdf", y.fy);
    if (y.proposedRun) add(y.proposedRun, OB, "pdf", y.fy);
    add(y.enactedRun, OB, "pdf", y.fy);
    add(y.act, LEGIS, "html", y.fy);
    for (const a of y.later ?? []) {
      add(a.text, LEGIS, "pdf", y.fy);
      add(a.page, LEGIS, "html", y.fy);
    }
  }
  return out;
}

export const PENNSYLVANIA: PlaceBudgetSpec = {
  placeId: "42",
  placeName: "Pennsylvania",
  fiscalYearStartMonth: 7,
  documents: documents(),
  cycles: (ctx) => YEARS.map((y) => cycle(ctx, y)),
  census: {
    comparisons: [],
    unavailable:
      "Census's latest year for Pennsylvania is fiscal 2024 (2023-24), and the comparison needs the adopted budget across all funds. Pennsylvania publishes the enacted budget only as General Fund state appropriations (the Office of the Budget's enacted tracking runs); the General Appropriation Act prints no totals and no enacted all-funds statement is published. The Governor's Executive Budget's all-funds operating budget is a proposal, so it is not compared.",
  },
};
