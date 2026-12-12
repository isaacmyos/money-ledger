// The State of Utah's budget books. Kept apart from the place file so ./prefetch.ts can download
// them one at a time: gopb.utah.gov, le.utah.gov and governor.utah.gov all set Crawl-delay: 10 in
// robots.txt.
//
// Proposed: the Governor's budget recommendations, published each December by the Governor's
// Office of Planning and Budget (GOPB), as its budget archive
// (https://gopb.utah.gov/budget-operations/budget-archive/) and current-budget page link them.
// Dates: the Governor's news releases on governor.utah.gov (robots.txt: Crawl-delay: 10).
// Adopted: the Office of the Legislative Fiscal Analyst's "Budget of the State of Utah and Related
// Appropriations", its report after each general session on the Legislature's actions, as LFA's
// publications list (https://le.utah.gov/LFAApp/budgetPublications.jsp, source "LFAAR") links it.
import type { DocumentSpec } from "../lib/place.ts";

export const GOPB = "State of Utah, Governor's Office of Planning and Budget";
export const LFA = "Utah State Legislature, Office of the Legislative Fiscal Analyst";
const GOPB_TERMS =
  "Public record published by the State of Utah on gopb.utah.gov; no license stated, reused as a public record with attribution";
const LFA_TERMS =
  "Public record published by the Utah State Legislature on le.utah.gov; no license stated, reused as a public record with attribution";

const UP = "https://gopb.utah.gov/wp-content/uploads/";
const LE = "https://le.utah.gov/interim/";

function gopb(fy: number, title: string, path: string): DocumentSpec {
  return {
    id: `gopb-fy${fy}`,
    title,
    publisher: GOPB,
    url: `${UP}${path}`,
    format: "pdf",
    file: `gopb-fy${fy}.pdf`,
    coversYear: fy,
    terms: GOPB_TERMS,
  };
}

function lfa(fy: number, path: string, sessions: string): DocumentSpec {
  return {
    id: `lfa-fy${fy}`,
    title: `Budget of the State of Utah and Related Appropriations, Fiscal Years ${fy - 1} and ${fy} (${sessions})`,
    publisher: LFA,
    url: `${LE}${path}`,
    format: "pdf",
    file: `lfa-fy${fy}.pdf`,
    coversYear: fy,
    terms: LFA_TERMS,
  };
}

export const GOVERNOR = "State of Utah, Office of the Governor";
const GOVERNOR_TERMS =
  "Public record published by the State of Utah on governor.utah.gov; no license stated, reused as a public record with attribution";
const GOV = "https://governor.utah.gov/";

function release(id: string, coversYear: number, title: string, path: string): DocumentSpec {
  return {
    id,
    title,
    publisher: GOVERNOR,
    url: `${GOV}${path}`,
    format: "html",
    file: `${id}.html`,
    coversYear,
    terms: GOVERNOR_TERMS,
  };
}

/** The Governor's news releases: the day each budget was released, and the day he signed the act. */
const GOVERNOR_RELEASES: DocumentSpec[] = [
  release(
    "release-fy2028-proposed",
    2028,
    "NEWS RELEASE: Gov. Cox unveils FY28 budget focused on affordability, strong communities and opportunity for the next generation",
    "uncategorized/news-release-gov-cox-unveils-fy28-budget-focused-on-affordability-strong-communities-and-opportunity-for-the-next-generation/",
  ),
  release(
    "release-fy2027-proposed",
    2027,
    "Gov. Cox Releases FY 2027 Budget Proposal Focused on Responsible Fiscal Management, Strong Families and Long-Term Prosperity",
    "press/gov-cox-releases-fy-2027-budget-proposal-focused-on-responsible-fiscal-management-strong-families-and-long-term-prosperity/",
  ),
  release(
    "release-fy2026-proposed",
    2026,
    "NEWS RELEASE: Gov. Cox announces fiscal year 2026 budget recommendations, including elimination of Social Security tax",
    "uncategorized/gov-cox-announces-fiscal-year-2026-budget-recommendations-including-elimination-of-social-security-tax/",
  ),
  release(
    "release-fy2025-proposed",
    2025,
    "Gov. Cox and Lt. Gov. Henderson announce $150 million 'Utah First Homes' starter home program in budget announcement",
    "press/gov-cox-and-lt-gov-henderson-announce-150-million-utah-first-homes-starter-home-program-in-budget-announcement/",
  ),
  release(
    "release-fy2024-proposed",
    2024,
    "Gov. Cox and Lt. Gov. Henderson present major tax cuts, teacher pay raises, family supports and quality of life projects in their proposed FY 24 budget",
    "press/gov-cox-and-lt-gov-henderson-present-major-tax-cuts-teacher-pay-raises-family-supports-and-quality-of-life-projects-in-their-proposed-fy-24-budget/",
  ),
  release(
    "release-fy2023-proposed",
    2023,
    "Gov. Cox and Lt. Gov. Henderson unveil FY2023 budget",
    "press/fy2023-budget/",
  ),
  release(
    "release-fy2027-signed",
    2027,
    "Gov. Cox takes action on remaining bills in the 2026 General Legislative Session",
    "uncategorized/gov-cox-takes-action-on-remaining-bills-in-the-2026-general-legislative-session/",
  ),
  release(
    "release-fy2026-signed",
    2026,
    "Gov. Cox vetoes S.B. 296 and signs 200 bills in the 2025 General Legislative Session",
    "press/gov-cox-vetoes-s-b-296-and-signs-200-bills-in-the-2025-general-legislative-session/",
  ),
  release(
    "release-fy2025-signed",
    2025,
    "Gov. Spencer Cox signs 52 bills in the 2024 General Legislative Session",
    "press/gov-spencer-cox-signs-52-bills-in-the-2024-general-legislative-session/",
  ),
  release(
    "release-fy2023-signed",
    2023,
    "Gov. Cox signs 23 bills of the 2022 General Legislative Session",
    "press/gov-cox-signs-23-bills-of-the-2022-general-legislative-session/",
  ),
];

export const DOCUMENTS: DocumentSpec[] = [
  gopb(
    2028,
    "Fiscal Year 2028 Governor's Budget Recommendations",
    "FY28-Governors-Budget-Recommendations.pdf",
  ),
  gopb(
    2027,
    "Fiscal Year 2027 Governor's Budget Recommendations",
    "FY27-Budget-Book-12.2.25-FINAL-Online-Version.pdf",
  ),
  gopb(
    2026,
    "Fiscal Year 2026 Governor's Budget Recommendations",
    "2024/12/FY26-Budget-Book-1.pdf",
  ),
  gopb(
    2025,
    "Fiscal Year 2025 Governor's Budget Recommendations",
    "2023/12/Gov.-Cox-FY25-Budget-Recommendations.pdf",
  ),
  gopb(
    2024,
    "Fiscal Year 2024 Governor's Budget Recommendations",
    "2022/12/2022_12_09-Gov.-Cox-FY-24-Budget-Book.pdf",
  ),
  gopb(
    2023,
    "Fiscal Year 2023 Governor's Budget Recommendations",
    "2021/12/2021_12_07-Budget-Book.pdf",
  ),
  lfa(2027, "2026/pdf/00002311.pdf", "2026 General Session, May 2026"),
  lfa(2026, "2025/pdf/00002275.pdf", "2025 General Session, May 2025"),
  lfa(2025, "2024/pdf/00002220.pdf", "2024 General Session, May 2024"),
  lfa(
    2024,
    "2023/pdf/00002644.pdf",
    "2023 General Session, including the 2023 First and Second Special Sessions, revised October 2023",
  ),
  lfa(
    2023,
    "2022/pdf/00002327.pdf",
    "2022 General Session, including the 2021 Second Special Session, the 2022 Veto Override Session and the 2022 Third Special Session, May 2022",
  ),
  ...GOVERNOR_RELEASES,
];
