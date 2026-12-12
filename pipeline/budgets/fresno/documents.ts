// The City of Fresno's budget books, as fresno.gov's Budget page (https://www.fresno.gov/finance/budget/)
// links them. Each is one PDF published by the Budget and Management Studies Division of the
// Finance Department. Kept apart from the place file so ./prefetch.ts can download them one at a
// time (www.fresno.gov's robots.txt sets Crawl-delay: 10).
import type { DocumentSpec } from "../lib/place.ts";

export const PUBLISHER =
  "City of Fresno, Finance Department, Budget and Management Studies Division";
export const TERMS =
  "Public record published by the City of Fresno on fresno.gov; no license stated, reused as a public record with attribution";

const UP = "https://www.fresno.gov/wp-content/uploads/";

function book(
  id: string,
  title: string,
  url: string,
  file: string,
  coversYear: number,
): DocumentSpec {
  return { id, title, publisher: PUBLISHER, url, format: "pdf", file, coversYear, terms: TERMS };
}

export const DOCUMENTS: DocumentSpec[] = [
  book(
    "fy2027-proposed",
    "City of Fresno FY 2027 Mayor's Proposed Budget",
    `${UP}2026/05/FY-2027-City-of-Fresno-Proposed-Budget-Web.pdf`,
    "fy2027-proposed.pdf",
    2027,
  ),
  book(
    "fy2027-adopted",
    "City of Fresno FY 2027 Adopted Budget",
    `${UP}2026/11/FY-2027-Adopted-Budget-Web-Version.pdf`,
    "fy2027-adopted.pdf",
    2027,
  ),
  book(
    "fy2026-proposed",
    "City of Fresno FY 2026 Mayor's Proposed Budget",
    `${UP}2025/05/FY-2026-Mayors-Proposed-Budget.pdf`,
    "fy2026-proposed.pdf",
    2026,
  ),
  book(
    "fy2026-adopted",
    "City of Fresno FY 2026 Adopted Budget",
    `${UP}2025/10/FY-2026-Adopted-Budget.pdf`,
    "fy2026-adopted.pdf",
    2026,
  ),
  book(
    "fy2025-proposed",
    "City of Fresno FY 2025 Mayor's Proposed Budget",
    `${UP}2024/05/FY-2025-Mayors-Proposed-Budget_1.pdf`,
    "fy2025-proposed.pdf",
    2025,
  ),
  book(
    "fy2025-adopted",
    "City of Fresno FY 2025 Adopted Budget",
    `${UP}2025/09/FY-2025-ADOPTED-BUDGET-10w975.pdf`,
    "fy2025-adopted.pdf",
    2025,
  ),
  book(
    "fy2024-proposed",
    "City of Fresno FY 2024 Mayor's Proposed Budget",
    "https://www.fresno.gov/wp-content/themes/cityoffresno/_largefiles/FY_2024_Proposed_Budget.pdf",
    "fy2024-proposed.pdf",
    2024,
  ),
  book(
    "fy2024-adopted",
    "City of Fresno FY 2024 Adopted Budget",
    `${UP}2024/05/FY-2023-2024-Adopted-Budget-Copy-2.pdf`,
    "fy2024-adopted.pdf",
    2024,
  ),
  book(
    "fy2023-proposed",
    "City of Fresno FY 2023 Mayor's Proposed Budget",
    `${UP}2023/04/FY2023ProposedBudget-1.pdf`,
    "fy2023-proposed.pdf",
    2023,
  ),
  book(
    "fy2023-adopted",
    "City of Fresno FY 2023 Adopted Budget",
    `${UP}2023/04/upload_tempFY-2023-Adopted-Budget-1.pdf`,
    "fy2023-adopted.pdf",
    2023,
  ),
  book(
    "fy2022-adopted",
    "City of Fresno FY 2022 Adopted Budget",
    `${UP}2023/04/FY2022AdoptedBudgetLINKS.pdf`,
    "fy2022-adopted.pdf",
    2022,
  ),
  // Dates only: the Council's budget motions, one row per motion with the hearing day it was made.
  // (The annual appropriation resolutions on the same page are scanned images with no text layer,
  // so they cannot carry a checked quote and are not used.)
  {
    ...book(
      "fy2027-motions",
      "City Council FY 2027 Budget Motions",
      `${UP}2026/06/2026-06-16-Council-Motions-Update.pdf`,
      "fy2027-motions.pdf",
      2027,
    ),
    publisher: "City of Fresno, City Council",
  },
  {
    ...book(
      "fy2026-motions",
      "City Council FY 2026 Budget Motions",
      `${UP}2025/06/2025-06-10-Council-Motions-10w744.pdf`,
      "fy2026-motions.pdf",
      2026,
    ),
    publisher: "City of Fresno, City Council",
  },
  {
    ...book(
      "fy2025-motions",
      "City Council FY 2025 Budget Motions",
      `${UP}2024/06/06.20.2024-Motions-1.pdf`,
      "fy2025-motions.pdf",
      2025,
    ),
    publisher: "City of Fresno, City Council",
  },
];
