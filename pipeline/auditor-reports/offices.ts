// Each state's own auditor and what its report list allows, as triaged on December 17, 2026
// (robots.txt, terms, format). `reader` names the reader that builds the state's index; every other
// state says why it has none. The inventory item `auditor_reports` (data/inventory/<fips>.json)
// and, where the site itself refuses us, data/gaps.json repeat these words.
import type { GapReason } from "../../schema/gaps.ts";
import { STATE_AUDITORS, type StateAuditor } from "../../shared/state-auditors.ts";

export type ReaderId = "ca" | "dc" | "mn" | "tx";

export interface Office extends StateAuditor {
  reader?: ReaderId;
  /** For a state with no index: why, for the people building the site. */
  note?: string;
  /** Where the site itself refuses us: the reason a reader sees (data/gaps.json). */
  gap?: GapReason;
}

const HOME_ONLY =
  "Home page read; the report list itself not examined yet (not a machine-readable list on the home page).";

/** What each office's report list allows, by state; the office's name and address are shared. */
const TRIAGE: readonly Omit<Office, "office" | "url">[] = [
  {
    fips: "01",
    note: "The address now forwards to the Legislature's site (alaleg.gov/epa); the report list there not examined yet.",
  },
  {
    fips: "02",
    note: "robots.txt binds visitors to content signals and disallows the site for Claude's agents; not read.",
    gap: "rules_disallow",
  },
  { fips: "04", note: HOME_ONLY },
  {
    fips: "05",
    note: "Report lists at /reports and /yearsreports (robots.txt disallows only /audits/); not examined yet.",
  },
  { fips: "06", reader: "ca" },
  { fips: "08", note: "The office's page moved (404 at the address tried); not examined further." },
  { fips: "09", note: "portal.ct.gov/apa answered with a not-found page; not examined further." },
  {
    fips: "10",
    note: "WordPress site; its posts API lists news posts, not the report list. Not built.",
  },
  { fips: "11", reader: "dc" },
  { fips: "12", note: HOME_ONLY },
  {
    fips: "13",
    note: "Sitemaps list report summary pages (audits2.ga.gov) with no titles or dates; each page would have to be read. Not built.",
  },
  {
    fips: "15",
    note: "Its WordPress posts API lists reports with titles, dates and links, but the site's terms of use (portal.ehawaii.gov/terms-of-use.html) appear only in a browser, so they could not be read. Held until they are.",
  },
  { fips: "16", note: HOME_ONLY },
  { fips: "17", note: HOME_ONLY },
  { fips: "18", note: HOME_ONLY },
  {
    fips: "19",
    note: "robots.txt disallows /reports/, where the reports are.",
    gap: "rules_disallow",
  },
  { fips: "20", note: "Answers with a bot challenge (HTTP 403).", gap: "blocks_automated" },
  { fips: "21", note: HOME_ONLY },
  {
    fips: "22",
    note: "A sitemap lists the audit report pages (lla.la.gov sitemaps, section auditReports) without titles or dates, most of them local audits. Not built.",
  },
  {
    fips: "23",
    note: "maine.gov answers with HTTP 403 (request blocked).",
    gap: "blocks_automated",
  },
  { fips: "24", note: HOME_ONLY },
  { fips: "25", note: HOME_ONLY },
  { fips: "26", note: "WordPress site; its posts API returns no reports. Not built." },
  { fips: "27", reader: "mn" },
  { fips: "28", note: "Answers with a bot challenge (HTTP 403).", gap: "blocks_automated" },
  { fips: "29", note: HOME_ONLY },
  {
    fips: "30",
    note: "robots.txt asks AI agents, Claude's among them, for a 10-second crawl delay and allows the site; the report list not examined yet.",
  },
  { fips: "31", note: HOME_ONLY },
  {
    fips: "32",
    note: "A plain HTML list of full reports (/audit/Full/FullAuditReports.html), allowed by robots.txt (it disallows only paths with a /Reports/ folder, which the list's address doesn't have). Read December 17, 2026 and not built: the list gives each report's title, number (LA26-12) and PDF but no date, only the two-year heading it sits under (\"2025-2026\"), so the reports can't be dated or put in order from the list; each report's issue date is printed inside its PDF (about 14 MB each), and the index reads lists only.",
  },
  { fips: "33", note: "Could not be reached from our network on December 17, 2026; to try again." },
  {
    fips: "34",
    note: "The page tried answers 404; the Legislature's sitemaps were not examined yet.",
  },
  {
    fips: "35",
    note: "WordPress feed and sitemap hold news posts; the office mostly publishes audits of local bodies. Not built.",
  },
  { fips: "36", note: "A filtered HTML list; no feed or sitemap found. Not built yet." },
  { fips: "37", note: HOME_ONLY },
  { fips: "38", note: HOME_ONLY },
  { fips: "39", note: "Could not be reached from our network on December 17, 2026; to try again." },
  { fips: "40", note: "Could not be reached from our network on December 17, 2026; to try again." },
  { fips: "41", note: HOME_ONLY },
  {
    fips: "42",
    note: "Sitemaps list thousands of audit pages (mostly school districts and municipal pensions) with no titles or dates; each page would have to be read. Not built.",
  },
  { fips: "44", note: HOME_ONLY },
  {
    fips: "45",
    note: "A sitemap lists one page per state agency (118), not reports with dates; each page would have to be read. Not built.",
  },
  { fips: "46", note: HOME_ONLY },
  { fips: "47", note: HOME_ONLY },
  { fips: "48", reader: "tx" },
  { fips: "49", note: "Its sitemap lists pages only, not reports. Not built." },
  {
    fips: "50",
    note: "robots.txt has a group for Claude's agents that disallows the site; not read.",
    gap: "rules_disallow",
  },
  {
    fips: "51",
    note: "Its sitemap lists site pages; the reports sit in a search application. Not built.",
  },
  {
    fips: "53",
    note: "Reports are in a search application; no list file found on the home page. Not built.",
  },
  { fips: "54", note: HOME_ONLY },
  { fips: "55", note: "Could not be reached from our network on December 17, 2026; to try again." },
  { fips: "56", note: HOME_ONLY },
];

export const OFFICES: readonly Office[] = TRIAGE.map((t) => {
  const auditor = STATE_AUDITORS.find((a) => a.fips === t.fips);
  if (auditor === undefined) throw new Error(`No state auditor for ${t.fips}`);
  return { ...auditor, ...t };
});
