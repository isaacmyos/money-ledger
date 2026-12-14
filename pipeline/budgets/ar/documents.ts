// The documents the Arkansas place file reads, kept apart so the prefetch script can list them
// without loading the readers.
import type { DocumentSpec } from "../lib/place.ts";

const ARKLEG = "https://arkleg.state.ar.us/Home/FTPDocument?path=";
const TERMS_BLR =
  "Published by the Arkansas General Assembly's Bureau of Legislative Research on arkleg.state.ar.us; public record of the State of Arkansas";
const TERMS_DFA =
  "Published by the Department of Finance and Administration and presented to the Arkansas Legislative Council and Joint Budget Committee; public record of the State of Arkansas";

/** A BLR session summary: the session's fiscal legislation as enacted. */
function summary(
  id: string,
  title: string,
  path: string,
  coversYear: number,
  file: string,
): DocumentSpec {
  return {
    id,
    title,
    publisher: "Arkansas Bureau of Legislative Research",
    url: `${ARKLEG}${path}`,
    format: "pdf",
    file,
    coversYear,
    terms: TERMS_BLR,
  };
}

/** The bill page (status history) of a Revenue Stabilization Act. */
function bill(
  id: string,
  bill: string,
  session: string,
  act: string,
  coversYear: number,
): DocumentSpec {
  return {
    id,
    title: `${bill}, the Revenue Stabilization Act enacted as ${act}: bill status history`,
    publisher: "Arkansas State Legislature (arkleg.state.ar.us)",
    url: `https://arkleg.state.ar.us/Bills/Detail?id=${bill}&ddBienniumSession=${session}`,
    format: "html",
    file: `bill-${bill.toLowerCase()}-${coversYear}.html`,
    coversYear,
    terms: TERMS_BLR,
  };
}

export const DOCUMENTS: DocumentSpec[] = [
  summary(
    "blr-2026f",
    "Summary of 2026 Fiscal Session with Addendum (Bureau of Legislative Research: the fiscal legislation enacted, with the Revenue Stabilization Act, Act 144 of 2026)",
    "%2Fassembly%2F2025%2F2026F%2FDocuments%2F2026+Fiscal+Session+Summary+Book.pdf",
    2027,
    "blr-2026-fiscal-session-summary.pdf",
  ),
  summary(
    "blr-2025r",
    "2025 Regular Session Fiscal Legislation Summary (Bureau of Legislative Research: the fiscal legislation enacted, with the Revenue Stabilization Act, Act 1018 of 2025)",
    "%2Fassembly%2F2025%2F2025R%2FDocuments%2F2025+Regular+Session+-+Fiscal+Legislation+Summary.pdf",
    2026,
    "blr-2025-regular-session-fiscal-summary.pdf",
  ),
  summary(
    "blr-2024f",
    "2024 Fiscal Session and Special Session Summary (Bureau of Legislative Research: the fiscal legislation enacted, with the Revenue Stabilization Act, Act 175 of 2024)",
    "%2Fassembly%2F2023%2F2024S2%2FDocuments%2F2024+Fiscal+Session+and+Special+Session+Summary.pdf",
    2025,
    "blr-2024-fiscal-session-summary.pdf",
  ),
  summary(
    "blr-2023r",
    "Fiscal Summary, 2023 Regular Session (Bureau of Legislative Research: the fiscal legislation enacted, with the Revenue Stabilization Act, Act 888 of 2023)",
    "%2Fassembly%2F2023%2F2023R%2FDocuments%2FFiscal+Summary+2023+Regular+Session.pdf",
    2024,
    "blr-2023-regular-session-fiscal-summary.pdf",
  ),
  summary(
    "blr-2022f",
    "2022 Fiscal Session Summary Book (Bureau of Legislative Research: the fiscal legislation enacted, with the Revenue Stabilization Act, Act 226 of 2022)",
    "%2Fassembly%2F2021%2F2022F%2FDocuments%2F2022_Fiscal_Session_Summary_Book.pdf",
    2023,
    "blr-2022-fiscal-session-summary.pdf",
  ),
  summary(
    "blr-2021r",
    "Fiscal Summary, 2021 Regular Session (Bureau of Legislative Research: the fiscal legislation enacted, with the Revenue Stabilization Act, Act 1099 of 2021)",
    "%2Fassembly%2F2021%2F2021R%2FDocuments%2FFiscal+Summary+2021+Regular+Session.pdf",
    2022,
    "blr-2021-regular-session-fiscal-summary.pdf",
  ),
  {
    id: "dfa-bbp-2027-2029",
    title:
      "2027 - 2029 Balanced Budget Packet (the Governor's executive recommendation and the November 6, 2026 Official General Revenue Forecast, presented to the Arkansas Legislative Council and Joint Budget Committee)",
    publisher: "Arkansas Department of Finance and Administration, Office of Budget",
    url: `${ARKLEG}%2FAssembly%2FMeeting+Attachments%2F003%2F27942%2F2027-2029+Balanced+Budget+Packet.pdf`,
    format: "pdf",
    file: "dfa-2027-2029-balanced-budget-packet.pdf",
    coversYear: 2028,
    terms: TERMS_DFA,
  },
  {
    id: "dfa-bbp-2023",
    title:
      "Official General Revenue Forecast and Balanced Budget Packet, January 11, 2022 (the Governor's 2023 Balanced Budget, an executive recommendation, presented to the Joint Budget Committee)",
    publisher: "Arkansas Department of Finance and Administration, Office of Budget",
    url: `${ARKLEG}%2FAssembly%2FMeeting+Attachments%2F007%2F4959%2FC.+Official+GR+Forecast+and+Balanced+Budget+Packet+01-11-2022.pdf`,
    format: "pdf",
    file: "dfa-2023-balanced-budget-packet.pdf",
    coversYear: 2023,
    terms: TERMS_DFA,
  },
  {
    id: "gov-release-2026-11-06",
    title: "Governor Sanders Delivers Her Balanced Budget (press release on the proposed budget)",
    publisher: "Office of the Governor of Arkansas",
    url: "https://governor.arkansas.gov/news_post/governor-sanders-delivers-her-balanced-budget-2/",
    format: "html",
    file: "governor-release-2026-11-06.html",
    coversYear: 2028,
    terms:
      "Published by the Office of the Governor of Arkansas; public record of the State of Arkansas",
  },
  bill("bill-2026f", "SB75", "2025%2F2026F", "Act 144 of 2026", 2027),
  bill("bill-2025r", "SB637", "2025%2F2025R", "Act 1018 of 2025", 2026),
  bill("bill-2024f", "SB80", "2023%2F2024F", "Act 175 of 2024", 2025),
  bill("bill-2023r", "SB569", "2023%2F2023R", "Act 888 of 2023", 2024),
  bill("bill-2022f", "HB1117", "2021%2F2022F", "Act 226 of 2022", 2023),
  bill("bill-2021r", "HB1949", "2021%2F2021R", "Act 1099 of 2021", 2022),
];
