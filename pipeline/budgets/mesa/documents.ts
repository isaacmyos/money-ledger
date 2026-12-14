// The City of Mesa's budget documents, as the Office of Management and Budget posts them on
// www.mesaaz.gov ("Budget Documents", https://www.mesaaz.gov/Government/Management-Budget/Budget/Budget-Documents,
// read 2026-12-14).
//
// robots.txt (read 2026-12-14, before any download):
// - www.mesaaz.gov (served through Akamai, which answered every request with 200 or 404, never a
//   bot block) has one group, "User-agent: *", with no Crawl-delay, no file-type rule (no "*.pdf$")
//   and no group naming an AI crawler or a Claude agent. It disallows some pages, among them
//   /Government/Management-Budget/Budget/Budget-in-Brief, /Government/Management-Budget/Budget/Executive-Budget-Plan
//   and /Home/Slider/Budget-Process; those pages were not requested. The Budget and Budget Documents
//   pages and the files under /files/assets/public/ are not disallowed. mesaaz.gov redirects to it.
// - mesa.legistar.com, where the City Council's agendas, the City Manager's "Proposed Budget"
//   presentations and the tentative and final budget resolutions are posted, answered the request
//   for its robots.txt with an Akamai "Access Denied" (HTTP 403). It is treated as blocked: nothing
//   else was requested from it.
// - library.municode.com, where the adopted budget resolutions are linked, has robots.txt groups
//   disallowing every path to ClaudeBot, anthropic-ai and Claude-Web (and a content signal of
//   ai-train=no). It was not used.
// - data.mesaaz.gov (Socrata, Crawl-delay: 1) has an Open Budget dataset (29q3-4ewh) with
//   adopted, amended, actual and estimate columns side by side; its editions are not labeled as
//   documents, so it is not used (the lead's Kansas City ruling), and nothing was downloaded there.
//
// Several links on the Budget Documents page answer HTTP 404 (retried over several minutes): the
// FY 2025/26 tentative and adopted schedules, the FY 2020/21 tentative schedules and the Executive
// Budget Plans for FY 2021/22, 2022/23 and 2024/25. Those documents are not read.
import type { DocumentSpec } from "../lib/place.ts";

export const PUBLISHER = "City of Mesa, Arizona (Office of Management and Budget)";
export const TERMS =
  "Public record published by the City of Mesa on mesaaz.gov; no license stated, reused as a public record with attribution";

const ASSETS = "https://www.mesaaz.gov/files/assets/public";

/** "2026/27" for fiscal 2027, as Mesa writes it. */
export const fyShort = (fy: number) => `${fy - 1}/${String(fy).slice(2)}`;

/** The Auditor General's budget forms (Schedules A to G) for one edition of one year's budget. */
export type Edition = "Tentative" | "Final" | "Adopted";

export interface ScheduleDoc extends DocumentSpec {
  fiscalYear: number;
  /** The edition printed on every page ("Fiscal Year 2026/27 - Tentative"). */
  edition: Edition;
  kind: "schedules" | "executive-budget-plan";
}

function schedules(fy: number, edition: Edition, path: string, file: string): ScheduleDoc {
  const name = edition === "Tentative" ? "Tentative Budget" : `${edition} Budget`;
  return {
    id: `fy${fy}-${edition.toLowerCase()}-schedules`,
    title: `City of Mesa, Arizona, ${name}, Fiscal Year ${fyShort(fy)} (Auditor General Schedules A-G)`,
    publisher: PUBLISHER,
    url: `${ASSETS}/${path}`,
    format: "pdf",
    file,
    coversYear: fy,
    terms: TERMS,
    fiscalYear: fy,
    edition,
    kind: "schedules",
  };
}

function plan(fy: number, path: string): ScheduleDoc {
  return {
    id: `fy${fy}-executive-budget-plan`,
    title: `City of Mesa, Arizona, Executive Budget Plan, Fiscal Year ${fyShort(fy)}`,
    publisher: PUBLISHER,
    url: `${ASSETS}/${path}`,
    format: "pdf",
    file: `fy${fy}-executive-budget-plan.pdf`,
    coversYear: fy,
    terms: TERMS,
    fiscalYear: fy,
    edition: "Adopted",
    kind: "executive-budget-plan",
  };
}

const OMB = "v/1/government/omb/budget";

export const DOCS = {
  t2027: schedules(
    2027,
    "Tentative",
    // The file name says "final", but every page prints "Fiscal Year 2026/27 - Tentative" and the
    // City links it as "Tentative Auditor General Schedules A-G".
    `${OMB}/fy2627-tenative-auditor-general-final.pdf`,
    "fy2027-tentative.pdf",
  ),
  t2025: schedules(
    2025,
    "Tentative",
    `${OMB}/fy24-25/fy24-25tentativeauditorgeneral.pdf`,
    "fy2025-tentative.pdf",
  ),
  t2024: schedules(
    2024,
    "Tentative",
    `${OMB}/fy23-24/fy23-24-tentative-auditor-general.pdf`,
    "fy2024-tentative.pdf",
  ),
  t2023: schedules(
    2023,
    "Tentative",
    `${OMB}/fy22-23/fy22-23-tentative-auditor-general.pdf`,
    "fy2023-tentative.pdf",
  ),
  f2025: schedules(
    2025,
    "Final",
    `${OMB}/fy24-25/fy24-25adoptedauditorgeneral.pdf`,
    "fy2025-final-schedules.pdf",
  ),
  a2024: schedules(
    2024,
    "Adopted",
    `${OMB}/fy23-24/fy23-24-adopted-auditor-general.pdf`,
    "fy2024-adopted-schedules.pdf",
  ),
  a2022: schedules(
    2022,
    "Adopted",
    `${OMB}/fy21-22/fy21-22-adopted-auditor-general.pdf`,
    "fy2022-adopted-schedules.pdf",
  ),
  ebp2027: plan(2027, "v/4/government/omb/budget/2026-27-executive-budget-plan.pdf"),
  ebp2026: plan(2026, "v/2/government/omb/budget/fy25-26/2025-26-executive-budget-plan.pdf"),
  ebp2024: plan(2024, `${OMB}/fy23-24/fy23-24-executive-budget.pdf`),
} satisfies Record<string, ScheduleDoc>;

export const DOCUMENTS: DocumentSpec[] = Object.values(DOCS);
