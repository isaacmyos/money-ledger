// The State of Washington's FY2026 Annual Comprehensive Financial Report, published by OFM on
// 2026-12-09. ofm.wa.gov answers our workspace with HTTP 403, so the PDF was opened in a browser
// on 2026-12-12 (docs: the user's approved fallback for blocked official sites); its sha256 and
// size were computed there, and the figures below were read from the page and checked against the
// sum of the expenditure lines above them.
export const WA_ACFR = {
  url: "https://ofm.wa.gov/wp-content/uploads/2026/12/2026_ACFR_State_of_Washington.pdf",
  retrieved: "2026-12-12",
  sha256: "2ec98095fa3d68401da1759a815abc15c3b9f50a6cfebab90197b312186d65d8",
  bytes: 25_186_128,
  printedPage: 346,
  pdfPage: 355,
} as const;

/**
 * Statistical Section, Schedule 4, "Revenues, Expenditures, and Other Financing Sources (Uses),
 * All Governmental Fund Types, Last Ten Fiscal Years", row "Total Expenditures", in millions.
 * FY2026: general government 4,490 + human services 39,881 + natural resources 2,416 +
 * transportation 3,411 + education 29,538 + intergovernmental 585 + capital outlays 3,210 +
 * principal 1,340 + interest 1,213 = 86,084.
 */
export const WA_ACFR_EXPENDITURES: Readonly<Record<number, number>> = {
  2017: 46_876,
  2018: 47_990,
  2019: 52_338,
  2020: 55_661,
  2021: 63_132,
  2022: 66_537,
  2023: 73_597,
  2024: 76_327,
  2025: 83_201,
  2026: 86_084,
};
