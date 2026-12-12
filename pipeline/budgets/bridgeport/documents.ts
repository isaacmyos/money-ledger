// The City of Bridgeport's General Fund budget books, as the Office of Policy and Management's
// "General Fund and Capital Budget Documents" page links them
// (https://www.bridgeportct.gov/government/departments/office-policy-management/general-fund-and-capital-budget-documents).
// Each is one PDF. The Mayor's proposed (recommended) book comes in March or April; the City
// Council's adopted book is posted later in the summer or fall. Kept apart from the place file so
// ./prefetch.ts can download them one at a time.
import type { DocumentSpec } from "../lib/place.ts";

export const PUBLISHER = "City of Bridgeport, Office of Policy and Management";
export const TERMS =
  "Public record published by the City of Bridgeport on bridgeportct.gov; no license stated, reused as a public record with attribution";

const FILES = "https://www.bridgeportct.gov/sites/default/files/";

function book(id: string, title: string, path: string, coversYear: number): DocumentSpec {
  return {
    id,
    title,
    publisher: PUBLISHER,
    url: `${FILES}${path}`,
    format: "pdf",
    file: `${id}.pdf`,
    coversYear,
    terms: TERMS,
  };
}

/** The City Council's Budget and Appropriations Committee: minutes of its special budget meetings and hearings. */
export const COUNCIL_PUBLISHER =
  "City of Bridgeport, City Council, Budget and Appropriations Committee";

function minutes(id: string, title: string, path: string, coversYear: number): DocumentSpec {
  return { ...book(id, title, path, coversYear), publisher: COUNCIL_PUBLISHER };
}

export const MINUTES: DocumentSpec[] = [
  minutes(
    "fy2027-bac-minutes",
    "Budget and Appropriations Committee, Minutes of the Special Budget Hearings FY 2026-2027",
    "2026-06/Special%20Budget%20Hearing%20Meeting%20Minutes%20FY%202026-2027_Update%2013.pdf",
    2027,
  ),
  minutes(
    "fy2026-bac-minutes",
    "Budget and Appropriations Committee, Minutes of the Special Budget Hearings FY 2025-2026",
    "2025-10/Special%20Budget%20Hearing%20Meeting%20Minutes%20FY%202025-2026_Update10.pdf",
    2026,
  ),
  minutes(
    "fy2025-bac-minutes",
    "Budget and Appropriations Committee, Minutes of the Special Budget Hearings FY 2024-2025",
    "2024-10/Special%20Budget%20Hearing%20Meeting%20Minutes%20FY%202024-2025_1.pdf",
    2025,
  ),
  minutes(
    "fy2024-bac-minutes",
    "Budget and Appropriations Committee, Minutes of the Special Budget Hearings FY 2023-2024",
    "2023-05/CC_BA_2022-2023_Minutes_Special%20Budget%20Hearing%20Meetings_FY%202023-2024_0.pdf",
    2024,
  ),
];

export const BOOKS: DocumentSpec[] = [
  book(
    "fy2027-proposed",
    "City of Bridgeport FY 2026-2027 Mayor's Proposed Annual Operating Budget",
    "2026-03/OPM_2026_23_03_MAYORS_PROPOSED_ANNUAL_OPERATING_BUDGET_2027_0.pdf",
    2027,
  ),
  book(
    "fy2027-adopted",
    "City of Bridgeport FY 2026-2027 Adopted Annual Operating Budget",
    "2026-08/OPM_2026_07_01_Adopted_Annual_Operating_Budget_2027d_0.pdf",
    2027,
  ),
  book(
    "fy2026-proposed",
    "City of Bridgeport FY 2025-2026 Mayor's Proposed Annual Operating Budget",
    "2025-04/OPM_2025_26_0403_Proposed_Annual_Operating_Budget_2026.pdf",
    2026,
  ),
  book(
    "fy2026-adopted",
    "City of Bridgeport FY 2025-2026 Adopted Annual Operating Budget",
    "2025-08/OPM_2025_08_14_Adopted_Annual_Operating_Budget_2026.pdf",
    2026,
  ),
  book(
    "fy2025-proposed",
    "City of Bridgeport FY 2024-2025 Mayor's Proposed Annual Operating Budget",
    "2024-04/OPM_2024_25_0408_Proposed_Annual_Operating_Budget__2025.pdf",
    2025,
  ),
  book(
    "fy2025-adopted",
    "City of Bridgeport FY 2024-2025 Adopted Annual Operating Budget",
    "2024-08/OPM_2024_25_0826_Adopted_Annual_Operating_Budget__2025.pdf",
    2025,
  ),
  book(
    "fy2024-proposed",
    "City of Bridgeport FY 2023-2024 Mayor's Proposed Annual Operating Budget",
    "2023-04/OPM_20230406_FY23_24%20Proposed%20Draft%20_City%20of%20Bridgeport%20Annual%20Operating%20Budget._0.pdf",
    2024,
  ),
  book(
    "fy2024-adopted",
    "City of Bridgeport FY 2023-2024 Adopted Annual Operating Budget",
    "2023-09/OPM_2023_0927_Adopted_Annual_Operating_Budget__2024_Final.pdf",
    2024,
  ),
  book(
    "fy2023-proposed",
    "City of Bridgeport FY 2022-2023 Mayor's Proposed Annual Operating Budget",
    "2023-03/OPM_20230327_FY22_23_Proposed_Annual_Operating_Budget_v1.pdf",
    2023,
  ),
  book(
    "fy2023-adopted",
    "City of Bridgeport FY 2022-2023 Adopted General Fund Budget",
    "2023-04/OPM_20230327_FY22_23_%20Adopted_General_Fund_Budget_City_of_Bridgeport.pdf",
    2023,
  ),
  book(
    "fy2022-proposed",
    "City of Bridgeport FY 2021-2022 Mayor's Proposed Annual Operating Budget",
    "2023-03/OPM_20230328_FY2021_2022_Proposed_Budget.pdf",
    2022,
  ),
  book(
    "fy2022-adopted",
    "City of Bridgeport FY 2021-2022 Adopted Annual Operating Budget",
    "2023-03/OPM_20230328_FY2021_2022_Adopted_Operating_Budget_final_9_07_21.pdf",
    2022,
  ),
];

export const DOCUMENTS: DocumentSpec[] = [...BOOKS, ...MINUTES];
