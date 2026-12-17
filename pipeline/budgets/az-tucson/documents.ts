// The City of Tucson's budget documents (place 0477000). Kept apart from the place file so
// ./prefetch.ts can download them one at a time, spaced apart.
//
// Arizona cities budget on the Auditor General's official budget forms (Schedules A to G), which
// state law requires at each legal step (A.R.S. §§ 42-17101 to 42-17105). Tucson publishes them
// three times a year, and each edition is its own document:
//
// 1. the City Manager's Recommended Budget (April), with the forms as an exhibit to the City
//    Manager's memorandum to the Mayor and Council: proposed;
// 2. the tentative budget, which the Mayor and Council adopt by resolution in May (A.R.S.
//    § 42-17101) as the budget's legal ceiling before the hearings: an intermediate stage, recorded
//    as its own proposed-side snapshot labeled "Tentative budget", never as adopted;
// 3. the final budget, adopted by resolution at the special meeting A.R.S. § 42-17105 requires
//    (June): adopted.
//
// The stage comes from the edition, never from a column: the forms' budget-year column reads
// "BUDGETED EXPENDITURES/EXPENSES <year>" in every edition, and each edition is identified by the
// agenda item it is attached to ("Tentative Budget Adoption ..." or "Special Meeting ... Adoption
// of Fiscal Year ... Budget") and by the resolution number printed on every schedule. The
// documents' titles say the edition.
//
// Where the files come from (read 2026-12-14):
// - www.tucsonaz.gov, Business Services Department, Budget: the FY 2027 Recommended Budget page
//   (Exhibit 2, Budget State Forms) and the FY 2026 Recommended Budget page (the City Manager's
//   memorandum including the state forms). The pages with the tentative and final resolutions
//   (r23918, r23934, r24123, r24129) link scans with no text layer, which this pipeline cannot read
//   (no OCR), so those editions are read from the Clerk's agenda system instead.
// - tucsonaz.hylandcloud.com/221agendaonline (OnBase Agenda Online, the Mayor and Council's agenda
//   system linked from the Budget Division's "Mayor and Council Budget Discussions" page): the
//   schedules attached to each tentative and final budget resolution, FY 2023 to FY 2027, and the
//   City Manager's FY 2024 recommended budget memorandum. Files are served at
//   /Documents/ViewDocument/<name>?meetingId=..&documentType=1&itemId=..&publishId=..&isSection=false.
//
// Not used, and why:
// - The Budget Division page links "state_forms__schedules_a_through_g.pdf" as "Adopted FY 2026
//   Budget Resolution and State Budget Forms", but every schedule in it is headed "Resolution No.
//   23918", the FY 2026 tentative budget (the Tentative Budget Adoption page links the same file as
//   "FY26 State Forms A-G"; it is byte-identical to the agenda's tentative attachment). It is read
//   here, from the agenda, as the tentative budget only; the final budget is Resolution No. 23934.
// - The FY 2025 recommended budget memorandum (agenda of April 25, 2024) is a scan; the FY 2023
//   recommended budget was not found on either host. Those years have no recommended snapshot.
// - The budget books (ClearGov, FY 2025 and FY 2026) and the open-data portal: the official forms
//   are the legal budget at each stage and cover every year; gisdata.tucsonaz.gov has no budget
//   dataset with a labeled edition.
//
// robots.txt (read 2026-12-14): www.tucsonaz.gov has one "User-agent: *" group of about 670
// page-level Disallows (business licensing, fire records, retirement pages, "/Sitemap" ...); none
// covers /Departments/Business-Services-Department/Budget* or /files/; there is no file-type rule,
// no Crawl-delay, and no group naming our agent or an AI crawler. tucsonaz.hylandcloud.com has no
// robots.txt (HTTP 404), so nothing is disallowed. Neither host blocked the workspace (no CDN
// challenge; www.tucsonaz.gov is behind Akamai and answered 200). Requests are spaced 5 seconds
// apart (./prefetch.ts).
import type { BudgetStage } from "../../../schema/budgets.ts";
import type { DocumentSpec } from "../lib/place.ts";

export const PUBLISHER = "City of Tucson, Arizona (Business Services Department, Budget Division)";
export const CLERK = "City of Tucson, Arizona (City Clerk, Mayor and Council agenda system)";
export const TERMS =
  "Public record published by the City of Tucson, Arizona; no license stated, reused as a public record with attribution";

const SITE = "https://www.tucsonaz.gov";
const FILES = `${SITE}/files/sharedassets/public/v/1/bsd/documents/finance-documents`;
const BUDGET = `${SITE}/Departments/Business-Services-Department/Budget`;
const AGENDA = "https://tucsonaz.hylandcloud.com/221agendaonline";

/** An agenda attachment, as the agenda system serves it. */
function attachment(name: string, meetingId: number, itemId: number, publishId: number): string {
  return `${AGENDA}/Documents/ViewDocument/${encodeURIComponent(name).replace(/%2C/g, "%2c")}?documentType=1&meetingId=${meetingId}&itemId=${itemId}&publishId=${publishId}&isSection=false`;
}

/** The text version of a meeting's agenda. */
const agenda = (meetingId: number) =>
  `${AGENDA}/Meetings/ViewMeetingAgenda?meetingId=${meetingId}&type=agenda`;

export type Edition = "recommended" | "tentative" | "final";

export const EDITION_STAGE: Record<Edition, BudgetStage> = {
  recommended: "proposed",
  tentative: "proposed",
  final: "adopted",
};

/** The stage label each edition carries on the site. */
export const EDITION_LABEL: Record<Edition, string> = {
  recommended: "City Manager's Recommended Budget",
  tentative: "Tentative budget",
  final: "Final budget (adopted)",
};

/** A set of the Arizona official budget forms (Schedules A to G) for one edition. */
export interface Forms extends DocumentSpec {
  fiscalYear: number;
  edition: Edition;
  /** The resolution printed on every schedule (tentative and final editions), or null. */
  resolution: string | null;
  /** The prefix that names the edition in recorded column labels, e.g. "City of Tucson Final Budget, Fiscal Year 2027 (Resolution No. 24129)". */
  prefix: string;
  /** PDF pages of each schedule read (1-based, inclusive ranges); Schedule A is null where the edition prints none. */
  pages: {
    A: number | null;
    C: [number, number];
    E: [number, number];
    F: [number, number];
    G: [number, number];
  };
}

function forms(
  fiscalYear: number,
  edition: Edition,
  resolution: string | null,
  url: string,
  publisher: string,
  source: string,
  pages: Forms["pages"],
): Forms {
  const id = `fy${fiscalYear}-${edition}`;
  const name =
    edition === "recommended"
      ? `City of Tucson Recommended Budget, Fiscal Year ${fiscalYear}`
      : edition === "tentative"
        ? `City of Tucson Tentative Budget, Fiscal Year ${fiscalYear}`
        : `City of Tucson Final Budget, Fiscal Year ${fiscalYear}`;
  const prefix = resolution ? `${name} (Resolution No. ${resolution})` : name;
  return {
    id,
    title: `${prefix}: ${source}`,
    publisher,
    url,
    format: "pdf",
    file: `${id}.pdf`,
    coversYear: fiscalYear,
    terms: TERMS,
    fiscalYear,
    edition,
    resolution,
    prefix,
    pages,
  };
}

export const FORMS: Forms[] = [
  forms(
    2027,
    "final",
    "24129",
    attachment("SCHEDULE A THROUGH G TO RESOLUTION 24129.pdf", 1984, 79089, 200288),
    CLERK,
    "Schedules A through G (official budget forms), attached to the Mayor and Council's special meeting of June 9, 2026",
    { A: 1, C: [3, 8], E: [10, 15], F: [16, 21], G: [22, 22] },
  ),
  forms(
    2027,
    "tentative",
    "24123",
    attachment("SCHEDULES A THROUGH G TO RESOLUTION 24123.pdf", 1924, 78103, 200925),
    CLERK,
    "Schedules A through G (official budget forms), attached to the Mayor and Council's regular meeting of May 19, 2026",
    { A: 1, C: [3, 8], E: [10, 15], F: [16, 21], G: [22, 22] },
  ),
  forms(
    2027,
    "recommended",
    null,
    `${FILES}/new-folder-1/exhibit_2_to_attachment_a_-_fy27_recommended_budget_state_forms-1.pdf`,
    PUBLISHER,
    "Budget State Forms (Exhibit 2 to the City Manager's memorandum of April 21, 2026)",
    { A: 1, C: [3, 9], E: [11, 18], F: [19, 24], G: [25, 25] },
  ),
  forms(
    2026,
    "final",
    "23934",
    attachment("SCHEDULES A THROUGH G TO RESOLUTION 23934.pdf", 1896, 75535, 172920),
    CLERK,
    "Schedules A through G (official budget forms), attached to the Mayor and Council's special meeting of June 3, 2025",
    { A: 1, C: [3, 8], E: [10, 15], F: [16, 20], G: [21, 21] },
  ),
  forms(
    2026,
    "tentative",
    "23918",
    attachment("STATE FORMS_ SCHEDULES A THROUGH G.pdf", 1855, 74634, 172710),
    CLERK,
    "State Forms, Schedules A through G, attached to the Mayor and Council's regular meeting of May 20, 2025",
    { A: 1, C: [3, 8], E: [10, 15], F: [16, 20], G: [21, 21] },
  ),
  forms(
    2026,
    "recommended",
    null,
    `${FILES}/attachment_a_-_memorandum_from_city_manager_timothy_m._thomure__p.e._dated.pdf`,
    PUBLISHER,
    "City Manager's Recommended Budget Memorandum including State Forms (April 22, 2025)",
    { A: 33, C: [35, 39], E: [41, 46], F: [47, 51], G: [52, 52] },
  ),
  forms(
    2025,
    "final",
    "23773",
    attachment("SCHEDULES A THROUGH G TO RESOLUTION 23773.pdf", 1823, 72067, 149255),
    CLERK,
    "Schedules A through G (official budget forms), attached to the Mayor and Council's special meeting of June 4, 2024",
    { A: 1, C: [3, 8], E: [10, 14], F: [15, 18], G: [19, 19] },
  ),
  forms(
    2025,
    "tentative",
    "23762",
    attachment("STATE FORMS_ SCHEDULES A THROUGH G.pdf", 1786, 71664, 149090),
    CLERK,
    "State Forms, Schedules A through G, attached to the Mayor and Council's regular meeting of May 21, 2024",
    { A: 1, C: [3, 8], E: [10, 14], F: [15, 18], G: [19, 19] },
  ),
  forms(
    2024,
    "final",
    "23629",
    attachment("SCHEDULES A-G TO RESOLUTION 23629.pdf", 1747, 68065, 124777),
    CLERK,
    "Schedules A-G (official budget forms), attached to the Mayor and Council's special meeting of June 6, 2023",
    { A: 1, C: [3, 9], E: [11, 14], F: [15, 18], G: [19, 19] },
  ),
  forms(
    2024,
    "tentative",
    "23601",
    attachment(
      "ATTACHMENT F - FY 23_24 TENTATIVE BUDGET STATE FORMS, SCHEDULES A-G.pdf",
      1687,
      67951,
      122952,
    ),
    CLERK,
    "FY 23/24 Tentative Budget State Forms, Schedules A-G (Attachment F to the Mayor and Council's regular meeting of May 23, 2023)",
    { A: 1, C: [3, 9], E: [11, 14], F: [15, 18], G: [19, 19] },
  ),
  forms(
    2024,
    "recommended",
    null,
    attachment(
      "MEMORANDUM FROM CITY MANAGER MICHAEL J. ORTEGA, P.E. DATED APRIL 18, 2023.pdf",
      1695,
      67717,
      121283,
    ),
    CLERK,
    "City Manager's Recommended Budget Memorandum dated April 18, 2023, with the state budget forms",
    { A: null, C: [29, 35], E: [37, 40], F: [41, 44], G: [45, 46] },
  ),
  forms(
    2023,
    "final",
    "23457",
    attachment("SCHEDULES A-G.pdf", 1635, 64868, 95857),
    CLERK,
    "Schedules A-G (official budget forms), attached to the Mayor and Council's special meeting of June 7, 2022",
    { A: 1, C: [3, 8], E: [10, 13], F: [14, 17], G: [18, 18] },
  ),
  forms(
    2023,
    "tentative",
    "23456",
    attachment("SCHEDULES A-H.pdf", 1623, 64351, 95492),
    CLERK,
    "Schedules A-H (official budget forms), attached to the Mayor and Council's regular meeting of May 19, 2022",
    { A: 1, C: [3, 8], E: [10, 13], F: [14, 17], G: [18, 18] },
  ),
];

/** A page an event's date is read from. */
export interface Page extends DocumentSpec {
  format: "html";
}

function page(id: string, title: string, url: string, coversYear: number, publisher: string): Page {
  return {
    id,
    title,
    publisher,
    url,
    format: "html",
    file: `${id}.html`,
    coversYear,
    terms: TERMS,
  };
}

export const PAGES: Page[] = [
  page("page-budget", "City of Tucson, Budget Division (web page)", BUDGET, 2027, PUBLISHER),
  page(
    "page-fy2027-recommended",
    "City of Tucson, FY27 Recommended Budget (web page)",
    `${BUDGET}/FY27-Recommended-Budget`,
    2027,
    PUBLISHER,
  ),
  page(
    "page-fy2027-hearing-recommended",
    "City of Tucson, Budget Division event: Public Hearing: FY27 Recommended Budget (web page)",
    `${BUDGET}/Budget-Division-Events-Listing/Budget-Division-Events-Page/Public-Hearing-FY27-Recommended-Budget`,
    2027,
    PUBLISHER,
  ),
  page(
    "page-fy2027-tentative",
    "City of Tucson, FY27 Tentative Budget (web page)",
    `${BUDGET}/FY27-Tentative-Budget`,
    2027,
    PUBLISHER,
  ),
  page(
    "page-fy2027-hearing-tentative",
    "City of Tucson, Budget Division event: Public Hearing: FY27 Budget as Tentatively Adopted on May 19, 2026 (web page)",
    `${BUDGET}/Budget-Division-Events-Listing/Budget-Division-Events-Page/Public-Hearing-FY27-Budget-as-Tentatively-Adopted-on-May-19-2026`,
    2027,
    PUBLISHER,
  ),
  page(
    "page-fy2027-final",
    "City of Tucson, FY27 Adopted Budget (web page)",
    `${BUDGET}/FY27-Adopted-Budget`,
    2027,
    PUBLISHER,
  ),
  page(
    "page-fy2026-recommended",
    "City of Tucson, Recommended Operating and Capital Budget 2026 (web page)",
    `${BUDGET}/Recommended-Operating-and-Capital-Budget-FY2026`,
    2026,
    PUBLISHER,
  ),
  page(
    "page-fy2026-tentative",
    "City of Tucson, Tentative Budget Adoption, FY26 (web page)",
    `${BUDGET}/Tentative-Budget-Adoption`,
    2026,
    PUBLISHER,
  ),
  page(
    "page-fy2026-final",
    "City of Tucson, Adopted Budget Fiscal Year 2026 (web page)",
    `${BUDGET}/Adopted-Budget-Fiscal-Year-2026`,
    2026,
    PUBLISHER,
  ),
  page(
    "agenda-fy2025-tentative",
    "City of Tucson, Mayor and Council regular meeting of May 21, 2024: agenda",
    agenda(1786),
    2025,
    CLERK,
  ),
  page(
    "agenda-fy2025-final",
    "City of Tucson, Mayor and Council regular special meeting of June 4, 2024: agenda",
    agenda(1823),
    2025,
    CLERK,
  ),
  page(
    "agenda-fy2024-tentative",
    "City of Tucson, Mayor and Council regular meeting of May 23, 2023: agenda",
    agenda(1687),
    2024,
    CLERK,
  ),
  page(
    "agenda-fy2024-final",
    "City of Tucson, Mayor and Council regular special meeting of June 6, 2023: agenda",
    agenda(1747),
    2024,
    CLERK,
  ),
  page(
    "agenda-fy2023-tentative",
    "City of Tucson, Mayor and Council regular meeting of May 19, 2022: agenda",
    agenda(1623),
    2023,
    CLERK,
  ),
  page(
    "agenda-fy2023-final",
    "City of Tucson, Mayor and Council regular special meeting of June 7, 2022: agenda",
    agenda(1635),
    2023,
    CLERK,
  ),
];

export const DOCUMENTS: DocumentSpec[] = [...FORMS, ...PAGES];

export function formsFor(fiscalYear: number, edition: Edition): Forms | undefined {
  return FORMS.find((f) => f.fiscalYear === fiscalYear && f.edition === edition);
}
