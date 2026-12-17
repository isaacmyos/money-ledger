// Each state's own auditor and what its report list allows, as triaged on December 17, 2026
// (robots.txt, terms, format). `reader` names the reader that builds the state's index; every other
// state says why it has none. The inventory item `auditor_reports` (data/inventory/<fips>.json)
// and, where the site itself refuses us, data/gaps.json repeat these words.
import type { GapReason } from "../../schema/gaps.ts";

export type ReaderId = "ca" | "dc" | "mn" | "tx";

export interface Office {
  fips: string;
  office: string;
  url: string;
  reader?: ReaderId;
  /** For a state with no index: why, for the people building the site. */
  note?: string;
  /** Where the site itself refuses us: the reason a reader sees (data/gaps.json). */
  gap?: GapReason;
}

const HOME_ONLY =
  "Home page read; the report list itself not examined yet (not a machine-readable list on the home page).";

export const OFFICES: readonly Office[] = [
  {
    fips: "01",
    office: "Alabama Examiners of Public Accounts",
    url: "https://examiners.alabama.gov/",
    note: "The address now forwards to the Legislature's site (alaleg.gov/epa); the report list there not examined yet.",
  },
  {
    fips: "02",
    office: "Alaska Division of Legislative Audit",
    url: "https://legaudit.akleg.gov/",
    note: "robots.txt binds visitors to content signals and disallows the site for Claude's agents; not read.",
    gap: "rules_disallow",
  },
  {
    fips: "04",
    office: "Arizona Auditor General",
    url: "https://www.azauditor.gov/",
    note: HOME_ONLY,
  },
  {
    fips: "05",
    office: "Arkansas Legislative Audit",
    url: "https://www.arklegaudit.gov/",
    note: "Report lists at /reports and /yearsreports (robots.txt disallows only /audits/); not examined yet.",
  },
  {
    fips: "06",
    office: "California State Auditor",
    url: "https://www.auditor.ca.gov/",
    reader: "ca",
  },
  {
    fips: "08",
    office: "Colorado Office of the State Auditor",
    url: "https://leg.colorado.gov/agencies/office-state-auditor",
    note: "The office's page moved (404 at the address tried); not examined further.",
  },
  {
    fips: "09",
    office: "Connecticut Auditors of Public Accounts",
    url: "https://portal.ct.gov/apa",
    note: "portal.ct.gov/apa answered with a not-found page; not examined further.",
  },
  {
    fips: "10",
    office: "Delaware Auditor of Accounts",
    url: "https://auditor.delaware.gov/",
    note: "WordPress site; its posts API lists news posts, not the report list. Not built.",
  },
  {
    fips: "11",
    office: "Office of the District of Columbia Auditor",
    url: "https://dcauditor.org/",
    reader: "dc",
  },
  { fips: "12", office: "Florida Auditor General", url: "https://flauditor.gov/", note: HOME_ONLY },
  {
    fips: "13",
    office: "Georgia Department of Audits and Accounts",
    url: "https://www.audits.ga.gov/",
    note: "Sitemaps list report summary pages (audits2.ga.gov) with no titles or dates; each page would have to be read. Not built.",
  },
  {
    fips: "15",
    office: "Hawaii Office of the Auditor",
    url: "https://auditor.hawaii.gov/",
    note: "Its WordPress posts API lists reports with titles, dates and links, but the site's terms of use (portal.ehawaii.gov/terms-of-use.html) appear only in a browser, so they could not be read. Held until they are.",
  },
  {
    fips: "16",
    office: "Idaho Legislative Services Office, Audits",
    url: "https://legislature.idaho.gov/lso/audit/",
    note: HOME_ONLY,
  },
  {
    fips: "17",
    office: "Illinois Auditor General",
    url: "https://www.auditor.illinois.gov/",
    note: HOME_ONLY,
  },
  {
    fips: "18",
    office: "Indiana State Board of Accounts",
    url: "https://www.in.gov/sboa/",
    note: HOME_ONLY,
  },
  {
    fips: "19",
    office: "Iowa Auditor of State",
    url: "https://auditor.iowa.gov/",
    note: "robots.txt disallows /reports/, where the reports are.",
    gap: "rules_disallow",
  },
  {
    fips: "20",
    office: "Kansas Legislative Division of Post Audit",
    url: "https://www.kslpa.gov/",
    note: "Answers with a bot challenge (HTTP 403).",
    gap: "blocks_automated",
  },
  {
    fips: "21",
    office: "Kentucky Auditor of Public Accounts",
    url: "https://www.auditor.ky.gov/",
    note: HOME_ONLY,
  },
  {
    fips: "22",
    office: "Louisiana Legislative Auditor",
    url: "https://www.lla.la.gov/",
    note: "A sitemap lists the audit report pages (lla.la.gov sitemaps, section auditReports) without titles or dates, most of them local audits. Not built.",
  },
  {
    fips: "23",
    office: "Maine Office of the State Auditor",
    url: "https://www.maine.gov/audit/",
    note: "maine.gov answers with HTTP 403 (request blocked).",
    gap: "blocks_automated",
  },
  {
    fips: "24",
    office: "Maryland Office of Legislative Audits",
    url: "https://www.ola.state.md.us/",
    note: HOME_ONLY,
  },
  {
    fips: "25",
    office: "Massachusetts Office of the State Auditor",
    url: "https://www.mass.gov/orgs/office-of-the-state-auditor",
    note: HOME_ONLY,
  },
  {
    fips: "26",
    office: "Michigan Office of the Auditor General",
    url: "https://audgen.michigan.gov/",
    note: "WordPress site; its posts API returns no reports. Not built.",
  },
  {
    fips: "27",
    office: "Minnesota Office of the Legislative Auditor",
    url: "https://www.auditor.leg.state.mn.us/",
    reader: "mn",
  },
  {
    fips: "28",
    office: "Mississippi Office of the State Auditor",
    url: "https://www.osa.ms.gov/",
    note: "Answers with a bot challenge (HTTP 403).",
    gap: "blocks_automated",
  },
  { fips: "29", office: "Missouri State Auditor", url: "https://auditor.mo.gov/", note: HOME_ONLY },
  {
    fips: "30",
    office: "Montana Legislative Audit Division",
    url: "https://legmt.gov/lad/",
    note: "robots.txt asks AI agents, Claude's among them, for a 10-second crawl delay and allows the site; the report list not examined yet.",
  },
  {
    fips: "31",
    office: "Nebraska Auditor of Public Accounts",
    url: "https://auditors.nebraska.gov/",
    note: HOME_ONLY,
  },
  {
    fips: "32",
    office: "Nevada Legislative Auditor",
    url: "https://www.leg.state.nv.us/audit/",
    note: "A plain HTML list of full reports (/audit/Full/FullAuditReports.html), allowed by robots.txt (it disallows only paths with a /Reports/ folder, which the list's address doesn't have). Read December 17, 2026 and not built: the list gives each report's title, number (LA26-12) and PDF but no date, only the two-year heading it sits under (\"2025-2026\"), so the reports can't be dated or put in order from the list; each report's issue date is printed inside its PDF (about 14 MB each), and the index reads lists only.",
  },
  {
    fips: "33",
    office: "New Hampshire Legislative Budget Assistant, Audit Division",
    url: "https://gc.nh.gov/lba/audit/",
    note: "Could not be reached from our network on December 17, 2026; to try again.",
  },
  {
    fips: "34",
    office: "New Jersey Office of the State Auditor",
    url: "https://www.njleg.state.nj.us/legislative-agencies/office-of-the-state-auditor",
    note: "The page tried answers 404; the Legislature's sitemaps were not examined yet.",
  },
  {
    fips: "35",
    office: "New Mexico Office of the State Auditor",
    url: "https://www.osa.nm.gov/",
    note: "WordPress feed and sitemap hold news posts; the office mostly publishes audits of local bodies. Not built.",
  },
  {
    fips: "36",
    office: "New York Office of the State Comptroller",
    url: "https://www.osc.ny.gov/state-agencies/audits",
    note: "A filtered HTML list; no feed or sitemap found. Not built yet.",
  },
  {
    fips: "37",
    office: "North Carolina Office of the State Auditor",
    url: "https://www.auditor.nc.gov/",
    note: HOME_ONLY,
  },
  {
    fips: "38",
    office: "North Dakota Office of the State Auditor",
    url: "https://www.nd.gov/auditor/",
    note: HOME_ONLY,
  },
  {
    fips: "39",
    office: "Ohio Auditor of State",
    url: "https://ohioauditor.gov/",
    note: "Could not be reached from our network on December 17, 2026; to try again.",
  },
  {
    fips: "40",
    office: "Oklahoma State Auditor and Inspector",
    url: "https://www.oksa.ok.gov/",
    note: "Could not be reached from our network on December 17, 2026; to try again.",
  },
  {
    fips: "41",
    office: "Oregon Secretary of State, Audits Division",
    url: "https://sos.oregon.gov/audits/Pages/default.aspx",
    note: HOME_ONLY,
  },
  {
    fips: "42",
    office: "Pennsylvania Department of the Auditor General",
    url: "https://www.paauditor.gov/",
    note: "Sitemaps list thousands of audit pages (mostly school districts and municipal pensions) with no titles or dates; each page would have to be read. Not built.",
  },
  {
    fips: "44",
    office: "Rhode Island Office of the Auditor General",
    url: "https://www.oag.ri.gov/",
    note: HOME_ONLY,
  },
  {
    fips: "45",
    office: "South Carolina Office of the State Auditor",
    url: "https://osa.sc.gov/",
    note: "A sitemap lists one page per state agency (118), not reports with dates; each page would have to be read. Not built.",
  },
  {
    fips: "46",
    office: "South Dakota Department of Legislative Audit",
    url: "https://legislativeaudit.sd.gov/",
    note: HOME_ONLY,
  },
  {
    fips: "47",
    office: "Tennessee Comptroller of the Treasury",
    url: "https://comptroller.tn.gov/",
    note: HOME_ONLY,
  },
  {
    fips: "48",
    office: "Texas State Auditor's Office",
    url: "https://sao.texas.gov/",
    reader: "tx",
  },
  {
    fips: "49",
    office: "Utah Office of the State Auditor",
    url: "https://auditor.utah.gov/",
    note: "Its sitemap lists pages only, not reports. Not built.",
  },
  {
    fips: "50",
    office: "Vermont State Auditor",
    url: "https://auditor.vermont.gov/",
    note: "robots.txt has a group for Claude's agents that disallows the site; not read.",
    gap: "rules_disallow",
  },
  {
    fips: "51",
    office: "Virginia Auditor of Public Accounts",
    url: "https://www.apa.virginia.gov/",
    note: "Its sitemap lists site pages; the reports sit in a search application. Not built.",
  },
  {
    fips: "53",
    office: "Washington State Auditor",
    url: "https://sao.wa.gov/",
    note: "Reports are in a search application; no list file found on the home page. Not built.",
  },
  {
    fips: "54",
    office: "West Virginia Legislative Auditor",
    url: "https://www.wvlegislature.gov/Joint/postaudit.cfm",
    note: HOME_ONLY,
  },
  {
    fips: "55",
    office: "Wisconsin Legislative Audit Bureau",
    url: "https://legis.wisconsin.gov/lab/",
    note: "Could not be reached from our network on December 17, 2026; to try again.",
  },
  {
    fips: "56",
    office: "Wyoming Department of Audit",
    url: "https://audit.wyo.gov/",
    note: HOME_ONLY,
  },
];
