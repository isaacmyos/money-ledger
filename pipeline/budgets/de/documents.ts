// Delaware's budget documents that this workspace fetches, kept apart from the place file so
// ./prefetch.ts can download them one at a time.
//
// Delaware budgets one fiscal year at a time (July 1 to June 30). Each year has three
// appropriation acts: the operating budget act (the "Budget Bill"), the Bond and Capital
// Improvements Act (the "Bond Bill") and the Grants-in-Aid Act, plus a one-time supplemental
// appropriations act. Only the operating budget act is recorded; the others are named in each
// cycle's notes (no source prints a total across the acts for the enacted budget).
//
// - Proposed: the Governor's Recommended Operating Budget Bill as introduced (legis.delaware.gov,
//   the bill's PDF "Original / Not Amended"), prepared by the Office of Management and Budget, and
//   OMB's Financial Summary of the Governor's Recommended Budget (budget.delaware.gov), whose
//   "General Fund Revenue" table prints the Delaware Economic and Financial Advisory Council's
//   (DEFAC) December revenue estimate the recommendation rests on.
// - Adopted: the operating budget act as the Laws of Delaware print it (the session law chapter's
//   PDF on legis.delaware.gov), and the joint resolution that adopts the official General Fund
//   revenue estimate for the budget year (DEFAC's June estimate), which Article VIII, Section 6(b)
//   of the Delaware Constitution requires before the appropriation limit can be applied.
// - Dates and vetoes: each bill's detail page on legis.delaware.gov (introduction, signature and,
//   where the Governor used it, the line-item veto, which the page prints next to the signature).
//
// robots.txt, read before any download (2026-12-12): budget.delaware.gov answers 404 (no rules);
// legis.delaware.gov redirects /robots.txt to its "Page not found" page (no rules). Neither sets
// a Crawl-delay; ./prefetch.ts still waits three seconds between downloads. No host answered with
// a bot block. data.delaware.gov (Crawl-delay: 1) and finance.delaware.gov are not used.
import type { DocumentSpec } from "../lib/place.ts";

export const OMB = "State of Delaware, Office of Management and Budget";
export const DGA =
  "Delaware General Assembly (Legislative Council, Division of Legislative Services)";

const TERMS =
  "Public record published by the State of Delaware; no license stated, reused as a public record with attribution";

const LEGIS = "https://legis.delaware.gov";

export interface DeYear {
  fy: number;
  /** Ordinal of the General Assembly that passed the budget ("153rd"). */
  assembly: string;
  /** The Governor's recommended operating budget bill: "Senate Bill No. 225". */
  govBill: { name: string; legislationId: number; attachment: number };
  /** The operating budget act as enacted. */
  act: {
    name: string;
    legislationId: number;
    volume: number;
    chapter: number;
    attachment: number;
  };
  /** The joint resolution adopting the budget year's official General Fund revenue estimate. */
  revenue: { name: string; legislationId: number; attachment: number };
  /** The year's other appropriation acts, named in the notes. */
  bond: { name: string; legislationId: number };
  grants: { name: string; legislationId: number };
  /** The one-time supplemental appropriations bill, as OMB's budget page names it. */
  supplemental: string;
}

export const YEARS: DeYear[] = [
  {
    fy: 2027,
    assembly: "153rd",
    govBill: { name: "Senate Bill No. 225", legislationId: 142843, attachment: 652510 },
    act: {
      name: "Senate Bill No. 335",
      legislationId: 143511,
      volume: 85,
      chapter: 324,
      attachment: 657814,
    },
    revenue: { name: "Senate Joint Resolution No. 22", legislationId: 143686, attachment: 656676 },
    bond: { name: "House Bill 500", legislationId: 143658 },
    grants: { name: "Senate Bill 337", legislationId: 143661 },
    supplemental: "Senate Bill 336",
  },
  {
    fy: 2026,
    assembly: "153rd",
    govBill: { name: "House Bill No. 100", legislationId: 141786, attachment: 646626 },
    act: {
      name: "House Bill No. 225",
      legislationId: 142565,
      volume: 85,
      chapter: 62,
      attachment: 650662,
    },
    revenue: { name: "House Joint Resolution No. 6", legislationId: 142567, attachment: 649667 },
    bond: { name: "Senate Bill 200", legislationId: 142633 },
    grants: { name: "House Bill 230", legislationId: 142646 },
    supplemental: "House Bill 226",
  },
  {
    fy: 2025,
    assembly: "152nd",
    govBill: { name: "Senate Bill No. 225", legislationId: 140895, attachment: 640665 },
    act: {
      name: "Senate Bill No. 325",
      legislationId: 141569,
      volume: 84,
      chapter: 295,
      attachment: 644834,
    },
    revenue: { name: "Senate Joint Resolution No. 10", legislationId: 141610, attachment: 644117 },
    bond: { name: "House Bill 475", legislationId: 141649 },
    grants: { name: "Senate Bill 327", legislationId: 141695 },
    supplemental: "Senate Bill 326",
  },
  {
    fy: 2024,
    assembly: "152nd",
    govBill: { name: "House Bill No. 75", legislationId: 129986, attachment: 574938 },
    act: {
      name: "House Bill No. 195",
      legislationId: 140610,
      volume: 84,
      chapter: 81,
      attachment: 628734,
    },
    revenue: { name: "House Joint Resolution No. 3", legislationId: 140692, attachment: 608084 },
    bond: { name: "Senate Bill 160", legislationId: 140718 },
    grants: { name: "House Bill 197", legislationId: 140762 },
    supplemental: "House Bill 196",
  },
  {
    fy: 2023,
    assembly: "151st",
    govBill: { name: "Senate Bill No. 225", legislationId: 79125, attachment: 459167 },
    act: {
      name: "Senate Bill No. 250",
      legislationId: 119629,
      volume: 83,
      chapter: 325,
      attachment: 572947,
    },
    revenue: { name: "Senate Joint Resolution No. 9", legislationId: 129795, attachment: 572296 },
    bond: { name: "House Bill 475", legislationId: 129838 },
    grants: { name: "Senate Bill 252", legislationId: 129856 },
    supplemental: "Senate Bill 251",
  },
  {
    fy: 2022,
    assembly: "151st",
    govBill: { name: "House Bill No. 105", legislationId: 48359, attachment: 377920 },
    act: {
      name: "House Bill No. 250",
      legislationId: 78941,
      volume: 83,
      chapter: 54,
      attachment: 402297,
    },
    revenue: { name: "House Joint Resolution No. 6", legislationId: 78970, attachment: 401739 },
    bond: { name: "Senate Bill 200", legislationId: 79011 },
    grants: { name: "House Bill 265", legislationId: 79013 },
    supplemental: "House Bill 251",
  },
];

const fyShort = (fy: number) => `FY${String(fy).slice(2)}`;

/** Document ids for one year. */
export const ids = (fy: number) => ({
  govBill: `gov-bill-fy${fy}`,
  govBillStatus: `gov-bill-status-fy${fy}`,
  act: `act-fy${fy}`,
  actStatus: `act-status-fy${fy}`,
  summary: `financial-summary-fy${fy}`,
  revenue: `revenue-resolution-fy${fy}`,
  revenueStatus: `revenue-status-fy${fy}`,
  bondStatus: `bond-status-fy${fy}`,
  grantsStatus: `grants-status-fy${fy}`,
});

const billDetail = (legislationId: number) => `${LEGIS}/BillDetail?LegislationId=${legislationId}`;

export function yearDocuments(y: DeYear): DocumentSpec[] {
  const id = ids(y.fy);
  const pdf = (docId: string, title: string, publisher: string, url: string): DocumentSpec => ({
    id: docId,
    title,
    publisher,
    url,
    format: "pdf",
    file: `${docId}.pdf`,
    coversYear: y.fy,
    terms: TERMS,
  });
  const html = (docId: string, title: string, legislationId: number): DocumentSpec => ({
    id: docId,
    title,
    publisher: DGA,
    url: billDetail(legislationId),
    format: "html",
    file: `${docId}.html`,
    coversYear: y.fy,
    terms: TERMS,
  });
  const billNo = (name: string) => name.replace(" No.", "");
  return [
    pdf(
      id.govBill,
      `${y.govBill.name} (${y.assembly} General Assembly), the Governor's Recommended Fiscal Year ${y.fy} Operating Budget Bill, as introduced`,
      DGA,
      `${LEGIS}/json/BillDetail/GetPdfDocument?fileAttachmentId=${y.govBill.attachment}`,
    ),
    html(
      id.govBillStatus,
      `${billNo(y.govBill.name)}, ${y.assembly} General Assembly: bill detail (${fyShort(y.fy)} Governor's Recommended Budget Bill)`,
      y.govBill.legislationId,
    ),
    pdf(
      id.act,
      `Laws of Delaware, Volume ${y.act.volume}, Chapter ${y.act.chapter} (formerly ${y.act.name}): the Fiscal Year ${y.fy} Operating Budget Act as enacted`,
      DGA,
      `${LEGIS}/SessionLaws/Chapter/GetPdfDocument?fileAttachmentId=${y.act.attachment}`,
    ),
    html(
      id.actStatus,
      `${billNo(y.act.name)}, ${y.assembly} General Assembly: bill detail (${fyShort(y.fy)} Budget Bill)`,
      y.act.legislationId,
    ),
    pdf(
      id.summary,
      `Fiscal Year ${y.fy} Governor's Recommended Operating Budget: Financial Summary`,
      OMB,
      `https://budget.delaware.gov/budget/fy${y.fy}/documents/operating/financial-summary.pdf`,
    ),
    pdf(
      id.revenue,
      `${y.revenue.name} (${y.assembly} General Assembly): the Official General Fund Revenue Estimate for Fiscal Year ${y.fy}`,
      DGA,
      `${LEGIS}/json/BillDetail/GetPdfDocument?fileAttachmentId=${y.revenue.attachment}`,
    ),
    html(
      id.revenueStatus,
      `${billNo(y.revenue.name)}, ${y.assembly} General Assembly: bill detail (${fyShort(y.fy)} revenue estimate resolution)`,
      y.revenue.legislationId,
    ),
    html(
      id.bondStatus,
      `${y.bond.name}, ${y.assembly} General Assembly: bill detail (${fyShort(y.fy)} Bond Bill)`,
      y.bond.legislationId,
    ),
    html(
      id.grantsStatus,
      `${y.grants.name}, ${y.assembly} General Assembly: bill detail (${fyShort(y.fy)} Grants-in-Aid Bill)`,
      y.grants.legislationId,
    ),
  ];
}

export const DOCUMENTS: DocumentSpec[] = YEARS.flatMap(yearDocuments);
