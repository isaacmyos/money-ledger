// The City of Portland, Maine's budget documents, as its Finance Department posts them. Kept apart
// from the place file so ./prefetch.ts can download them one at a time.
//
// Where the URLs come from (read on December 14, 2026): the Finance Committee page
// (https://www.portlandmaine.gov/finance-committee, the "City Budget" page of the City's menu)
// lists each year's budget documents: the "Appropriation Resolve" and the "City Manager's
// Recommended Budget Blue Book Summary" (and, for some years, the Finance Committee's "Yellow Book"
// and question-and-answer files). The files themselves are on content.civicplus.com, the City's
// CivicPlus document host (https://content.civicplus.com/api/assets/me-portland/<id>?cache=1800,
// exactly as the page links them).
//
// robots.txt (read on December 14, 2026, before any other request to each host):
// - www.portlandmaine.gov and portlandmaine.gov serve the same file: "User-agent: *" grouped with
//   the Siteimprove agents under "Crawl-delay: 20", no Disallow for that group; Baiduspider and
//   Yandex are disallowed. No file-type rule and no group naming an AI crawler or a Claude agent.
//   Every request to these hosts was spaced at least 21 seconds apart.
// - content.civicplus.com: "User-agent: *" with "Allow: /api/assets/*" only. Requests were spaced
//   21 seconds apart as well.
// - portlandme.portal.civicclerk.com and portlandme.api.civicclerk.com (the Council's agenda
//   portal): their robots.txt disallows ClaudeBot, Claude-Web and anthropic-ai, so nothing else was
//   requested there; the Council's agendas, minutes and votes are not read.
// No request met a bot block; every answer was HTTP 200.
//
// TLS: www.portlandmaine.gov sends its certificate without the "Network Solutions RSA OV SSL CA 3"
// intermediate. Under the budgets lead's ruling of December 14, 2026, that intermediate (from the
// issuing CA's repository, the AIA "CA Issuers" address in the server certificate, fetched over
// https from crt.netsolssl.com) is kept next to this file and added to curl's CA bundle by
// ./prefetch.ts; it chains to "USERTrust RSA Certification Authority" in the system store and
// verification stays on. content.civicplus.com needs nothing.
import type { BudgetStage } from "../../../schema/budgets.ts";
import type { DocumentSpec } from "../lib/place.ts";

export const PUBLISHER = "City of Portland, Maine (Finance Department)";
export const TERMS =
  "Public record published by the City of Portland, Maine; no license stated, reused as a public record with attribution";

const ASSETS = "https://content.civicplus.com/api/assets/me-portland";
const asset = (id: string) => `${ASSETS}/${id}?cache=1800`;

/** A budget document; its edition decides the stage of every figure read from it. */
export interface Book extends DocumentSpec {
  fiscalYear: number;
  stage: BudgetStage;
}

function resolve(fiscalYear: number, title: string, id: string): Book {
  return {
    id: `fy${fiscalYear}-resolve`,
    title,
    publisher: PUBLISHER,
    url: asset(id),
    format: "pdf",
    file: `fy${fiscalYear}-appropriation-resolve.pdf`,
    coversYear: fiscalYear,
    terms: TERMS,
    fiscalYear,
    stage: "adopted",
  };
}

function recommended(fiscalYear: number, title: string, id: string): Book {
  return {
    id: `fy${fiscalYear}-recommended`,
    title,
    publisher: PUBLISHER,
    url: asset(id),
    format: "pdf",
    file: `fy${fiscalYear}-city-manager-recommended.pdf`,
    coversYear: fiscalYear,
    terms: TERMS,
    fiscalYear,
    stage: "proposed",
  };
}

// Titles are the City's own link text on the Finance Committee page.
export const RESOLVES: readonly Book[] = [
  resolve(2027, "Fiscal Year 2027 Appropriation Resolve", "4b1e5f19-0b8e-4f0d-ac62-6b4572f79b12"),
  resolve(2026, "Fiscal Year 2026 Appropriation Resolve", "aa70aecc-ce52-46e3-9438-af0f7a33a6e2"),
  resolve(2025, "Fiscal Year 2025 Appropriation Resolve", "747c6490-fe06-49a9-ac6b-e20ee859f762"),
  resolve(2024, "Fiscal Year 2024 Appropriation Resolve", "b16b363d-16f0-40ec-bedb-72f6ebe33899"),
  resolve(2023, "FY23 Appropriation Resolve", "23b541c3-712d-4169-a51c-0847b46c8f1e"),
  resolve(2022, "FY22 Appropriation Resolve", "8f7b5bf8-1fe6-4594-8063-2403b070b7e4"),
];

export const RECOMMENDED: readonly Book[] = [
  recommended(
    2027,
    "FY27 City Manager's Recommended Budget Blue Book Summary",
    "595067a8-b510-498e-9da1-49cabe483e7c",
  ),
  recommended(
    2026,
    "FY26 City Manager's Recommended Budget Blue Book Summary",
    "6b09cd16-13a5-402a-8e59-8aafcc28855d",
  ),
];

/** The Finance Committee page: the budget documents' list and the FY 2025 dates. */
export const FINANCE_COMMITTEE_PAGE: DocumentSpec = {
  id: "finance-committee-page",
  title: "Finance Committee (City Budget) web page",
  publisher: "City of Portland, Maine",
  url: "https://www.portlandmaine.gov/finance-committee",
  format: "html",
  file: "finance-committee-page.html",
  coversYear: 2027,
  terms: TERMS,
};

export const DOCUMENTS: DocumentSpec[] = [...RESOLVES, ...RECOMMENDED, FINANCE_COMMITTEE_PAGE];

export function resolveFor(fiscalYear: number): Book {
  const book = RESOLVES.find((b) => b.fiscalYear === fiscalYear);
  if (!book) throw new Error(`No appropriation resolve for FY ${fiscalYear}`);
  return book;
}

export function recommendedFor(fiscalYear: number): Book {
  const book = RECOMMENDED.find((b) => b.fiscalYear === fiscalYear);
  if (!book) throw new Error(`No recommended budget for FY ${fiscalYear}`);
  return book;
}
