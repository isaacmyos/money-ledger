// The State of Maine's budget documents that this workspace fetches, kept apart from the place file
// so ./prefetch.ts can download them one at a time.
//
// Maine budgets for two fiscal years at a time (July 1 to June 30). The Governor submits a unified
// biennial budget bill in January or February of odd-numbered years (the "Governor's bill"); the
// Legislature enacts it, since 2021 in two parts (a first budget law in March and a second in June
// or July). Every document here is on legislature.maine.gov:
//
// - Proposed: Part A of the Governor's recommended budget (the Bureau of the Budget's appropriation
//   and allocation tables, with one "Department Summary" page per department), which the Governor's
//   bill points to and the Office of the Revisor of Statutes posts; and the Office of Fiscal and
//   Program Review's (OFPR) "General Fund Status - Fund Balance Summary" with the Governor's
//   proposal, for the revenue estimate the proposal rests on.
// - Adopted: OFPR's compilation of the session's enacted appropriations ("Total Appropriations &
//   Allocations, All Funds" where OFPR published one as of the end of the budget's first session,
//   otherwise "General Fund Appropriations"), and OFPR's General Fund Status as of the same session.
// - Dates: the Governor's bill as printed (the day it was presented in the House) and the bill
//   pages of the budget laws (enactment and the Governor's signature).
//
// robots.txt, read before any download (2026-12-13): legislature.maine.gov has one "*" group that
// disallows only /bills/default_ps.asp, /legis/bills/default_ps.asp, /bills/search_ps.asp,
// /legis/bills/search_ps.asp, /LawMakerWeb and /legis/LawMakerWeb; no file-type rule and no
// Crawl-delay. The paths read here (/doc/<n>, /legis/bills/display_ps.asp, /legis/bills/getPDF.asp)
// are allowed; nothing under /LawMakerWeb (the chamber status pages) is requested. ./prefetch.ts
// waits three seconds between downloads anyway. www.maine.gov (the Bureau of the Budget's own site)
// answers the workspace with a CloudFront 403 bot block, so it is not used.
import type { DocumentSpec } from "../lib/place.ts";

const TERMS =
  "Public record published by the Maine State Legislature; no license stated, reused as a public record with attribution";
const OFPR = "Maine State Legislature, Office of Fiscal and Program Review";
const BOB =
  "State of Maine, Governor's Bureau of the Budget (Governor's recommended budget, as posted by the Maine Legislature's Office of the Revisor of Statutes)";
const LEGISLATURE = "Maine State Legislature";

const doc = (n: number) => `https://legislature.maine.gov/doc/${n}`;

export interface BudgetLaw {
  ld: number;
  /** Session number (snum) of the Legislature. */
  session: number;
  /** "Biennial Budget" or "Biennial Budget II", OFPR's name for the law. */
  role: string;
}

export interface MeBiennium {
  /** Fiscal years: the biennium's first and second year (the years they end in). */
  years: [number, number];
  /** "2026-2027" */
  label: string;
  legislature: string;
  partA: { doc: number; title: string };
  proposedStatus: { doc: number; title: string; edition: string };
  /** OFPR's compilation: "all_funds" (Total Appropriations & Allocations) or "general_fund". */
  enacted: { doc: number; title: string; kind: "all_funds" | "general_fund" };
  enactedStatus: { doc: number; title: string; edition: string };
  /** The Governor's bill as printed, and the budget laws in the order enacted. */
  governorsBill: { ld: number; session: number; paper: string };
  laws: BudgetLaw[];
}

export const BIENNIUMS: MeBiennium[] = [
  {
    years: [2026, 2027],
    label: "2026-2027",
    legislature: "132nd",
    partA: { doc: 11326, title: "2026-2027 Recommended General Fund Biennial Budget - Part A" },
    proposedStatus: {
      doc: 11556,
      title:
        "General Fund Status - Fund Balance Summary: With Governor's Proposed 2026-2027 Biennial Budget (LD 210)",
      edition: "With Governor's Proposed 2026-2027 Biennial Budget (LD 210)",
    },
    enacted: {
      doc: 11914,
      title:
        "Total Appropriations & Allocations, All Funds, 2026-2027 Biennium, Through the 132nd Legislature, 1st Special Session",
      kind: "all_funds",
    },
    enactedStatus: {
      doc: 11947,
      title:
        "General Fund Status - Fund Balance Summary, Through the 132nd Legislature, 1st Special Session",
      edition: "Through the 132nd Legislature, 1st Special Session",
    },
    governorsBill: { ld: 210, session: 132, paper: "HP0132" },
    laws: [
      { ld: 609, session: 132, role: "Biennial Budget" },
      { ld: 210, session: 132, role: "Biennial Budget II" },
    ],
  },
  {
    years: [2024, 2025],
    label: "2024-2025",
    legislature: "131st",
    partA: { doc: 9437, title: "2024-2025 Recommended General Fund Biennial Budget - Part A" },
    proposedStatus: {
      doc: 9721,
      title:
        "General Fund Status - Fund Balance Summary: 2024-2025 Governor's Proposed Budget (LD 258)",
      edition: "2024-2025 Governor's Proposed Budget (LD 258)",
    },
    enacted: {
      doc: 10982,
      title:
        "General Fund Appropriations, 2024-2025 Biennium, Through 131st Legislature, 1st Special Session",
      kind: "general_fund",
    },
    enactedStatus: {
      doc: 10219,
      title: "General Fund Status - Fund Balance Summary, Through 131st First Special Session",
      edition: "Through 131st First Special Session",
    },
    governorsBill: { ld: 258, session: 131, paper: "HP0163" },
    laws: [
      { ld: 424, session: 131, role: "Biennial Budget" },
      { ld: 258, session: 131, role: "Biennial Budget II" },
    ],
  },
  {
    years: [2022, 2023],
    label: "2022-2023",
    legislature: "130th",
    partA: { doc: 4843, title: "Fiscal Year 2022-2023 Recommended General Fund Budget - Part A" },
    proposedStatus: {
      doc: 5922,
      title: "General Fund Status - Fund Balance Summary: 2022-2023 Governor's Proposed Budget",
      edition: "2022-2023 Governor's Proposed Budget",
    },
    enacted: {
      doc: 7255,
      title:
        "General Fund Appropriations, 2022-2023 Biennium, Through 130th Legislature, 1st Regular and 1st Special Sessions",
      kind: "general_fund",
    },
    enactedStatus: {
      doc: 7252,
      title:
        "General Fund Status - Fund Balance Summary, Through 130th Legislature, 1st Special Session",
      edition: "Through 130th Legislature, 1st Special Session",
    },
    governorsBill: { ld: 221, session: 130, paper: "HP0156" },
    laws: [
      { ld: 715, session: 130, role: "Biennial Budget" },
      { ld: 221, session: 130, role: "Supplemental Biennial Budget" },
    ],
  },
  {
    years: [2020, 2021],
    label: "2020-2021",
    legislature: "129th",
    partA: {
      doc: 2768,
      title: "Governor's General Fund Recommended Biennial Budget 2020-2021 - Part A",
    },
    proposedStatus: {
      doc: 2816,
      title: "General Fund Status - Fund Balance Summary: 2020-2021 Governor's Proposed Budget",
      edition: "2020-2021 Governor's Proposed Budget",
    },
    enacted: {
      doc: 3080,
      title:
        "Total Appropriations & Allocations, All Funds, 2020-2021 Biennium, Through the 129th Legislature, 1st Regular Session",
      kind: "all_funds",
    },
    enactedStatus: {
      doc: 2991,
      title:
        "General Fund Status - Fund Balance Summary, Through the end of the 129th Legislature, 1st Regular Session",
      edition: "Through the end of the 129th Legislature, 1st Regular Session",
    },
    governorsBill: { ld: 1001, session: 129, paper: "HP0743" },
    laws: [{ ld: 1001, session: 129, role: "Biennial Budget" }],
  },
];

/** Document ids of a biennium's documents. */
export function ids(b: MeBiennium) {
  return {
    partA: `parta-${b.label}`,
    proposedStatus: `gf-status-proposed-${b.label}`,
    enacted: `enacted-appropriations-${b.label}`,
    enactedStatus: `gf-status-enacted-${b.label}`,
    governorsBill: `ld${b.governorsBill.ld}-${b.governorsBill.session}-printed`,
    law: (l: BudgetLaw) => `ld${l.ld}-${l.session}-bill-page`,
  };
}

const billPage = (l: { ld: number; session: number }) =>
  `https://legislature.maine.gov/legis/bills/display_ps.asp?LD=${l.ld}&snum=${l.session}`;

function documentsOf(b: MeBiennium): DocumentSpec[] {
  const id = ids(b);
  const year = b.years[1];
  const g = b.governorsBill;
  return [
    {
      id: id.partA,
      title: b.partA.title,
      publisher: BOB,
      url: doc(b.partA.doc),
      format: "pdf",
      file: `${id.partA}.pdf`,
      coversYear: year,
      terms: TERMS,
    },
    {
      id: id.proposedStatus,
      title: b.proposedStatus.title,
      publisher: OFPR,
      url: doc(b.proposedStatus.doc),
      format: "pdf",
      file: `${id.proposedStatus}.pdf`,
      coversYear: year,
      terms: TERMS,
    },
    {
      id: id.enacted,
      title: b.enacted.title,
      publisher: OFPR,
      url: doc(b.enacted.doc),
      format: "pdf",
      file: `${id.enacted}.pdf`,
      coversYear: year,
      terms: TERMS,
    },
    {
      id: id.enactedStatus,
      title: b.enactedStatus.title,
      publisher: OFPR,
      url: doc(b.enactedStatus.doc),
      format: "pdf",
      file: `${id.enactedStatus}.pdf`,
      coversYear: year,
      terms: TERMS,
    },
    {
      id: id.governorsBill,
      title: `LD ${g.ld} (${b.legislature} Legislature), Governor's bill as printed`,
      publisher: LEGISLATURE,
      url: `https://legislature.maine.gov/legis/bills/getPDF.asp?paper=${g.paper}&item=1&snum=${g.session}`,
      format: "pdf",
      file: `${id.governorsBill}.pdf`,
      coversYear: year,
      terms: TERMS,
    },
    ...b.laws.map((l): DocumentSpec => ({
      id: id.law(l),
      title: `LD ${l.ld}, ${b.legislature} Legislature: Text and Status`,
      publisher: LEGISLATURE,
      url: billPage(l),
      format: "html",
      file: `${id.law(l)}.html`,
      coversYear: year,
      terms: TERMS,
    })),
  ];
}

export const DOCUMENTS: DocumentSpec[] = BIENNIUMS.flatMap(documentsOf);
