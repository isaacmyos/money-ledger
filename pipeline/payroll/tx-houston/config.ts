// Houston's payroll: the City of Houston publishes "Payroll" on its open data portal
// (data.houstontx.gov/dataset/payroll, a CKAN portal run on OpenGov), one CSV per calendar year from
// 2018, published by the Administration and Regulatory Affairs Department. In the City's words
// (the dataset description, read through the CKAN Action API on December 15, 2026): "There are over
// 20,000 employees working for the City of Houston. This portal contains payroll information from
// 2018 to present. The Payroll dataset includes information about the City of Houston employee
// payroll, including salary and year to date pay." and "The data is provided in an anonymized way
// to protect the personal information of the employees of the City". The file holds no names: two
// hashed identifiers per row instead. It has no job title either (pay grade and the EEO job
// category stand in; see HOU_DEFINITIONS).
//
// robots.txt (data.houstontx.gov, December 15, 2026): a "*" group disallowing /api/, /datastore/*,
// /dataset/activity/*, /dataset/*/issues/*, /user/* and the language paths, a second "*" group with
// Crawl-delay 10, allows for a few site checkers and disallows for named crawlers; no group for
// EveryTaxDollarBot or any of Claude's agents. The resource downloads
// (/dataset/<id>/resource/<id>/download/<file>.csv, which redirect to the portal's file store on
// s3.amazonaws.com) are not disallowed; we keep 10 seconds between them. The CKAN Action API
// (/api/3/action/) is on the reviewed allowlist (pipeline/lib/fetch/robots.ts) and is used only for the
// dataset's metadata and the portal's own sums (datastore_search_sql), as Houston's checkbook does.
//
// Terms: the dataset's license is the Open Data Commons Attribution License 1.0, attribution "City
// of Houston open data portal" (as the Houston checkbook records). The portal's footer links a
// "Terms of Use" page (data.houstontx.gov/pages/terms-of-use), which answered the workspace with a
// Cloudflare Turnstile check (HTTP 403) on December 15, 2026, so it could not be read; nothing gates
// the data (no banner, form, login or click-through) and nothing was accepted. See request 13 in
// docs/payroll-requests.md.
export const HOU = {
  code: "houston",
  placeId: "4835000",
  name: "Houston",
  publisher: "City of Houston",
  domain: "data.houstontx.gov",
  page: "https://data.houstontx.gov/dataset/payroll",
  datasetId: "abd7e8ac-0f7a-4f98-ae3d-36954a641a87",
  /** robots.txt Crawl-delay 10 for every agent. */
  pauseMs: 10_000,
  rawDir: "data/raw/payroll/houston",
  sourceId: (y: number) => `payroll-houston-${y}`,
  totalsSourceId: (y: number) => `payroll-houston-portal-total-${y}`,
  pageSourceId: "payroll-houston-dataset",
} as const;

/** Each calendar year's CSV resource on the portal (package_show, December 15, 2026). */
export const HOU_RESOURCES: Record<number, string> = {
  2018: "ff0e292b-77c0-47ca-ba52-b1564ded43d7",
  2019: "1a13398e-bee8-4d50-b265-d5e60a698071",
  2020: "239a50df-0cf9-4f91-afc6-2673c113d5f1",
  2021: "0ac86376-bf8a-49a8-8966-802ee615a78f",
  2022: "c491f9be-b5e3-49d5-a909-67b7cb614aee",
  2023: "1db82ef7-f755-488c-b092-a1e086f7ff10",
  2024: "34b676df-4ff1-412a-b8d0-83eda0306388",
  2025: "45ddcd98-a432-4583-99cb-5e018ed5367c",
};

export const resourceUrl = (y: number) =>
  `https://${HOU.domain}/dataset/${HOU.datasetId}/resource/${HOU_RESOURCES[y]}/download/payroll-${y}.csv`;

export const packageUrl = `https://${HOU.domain}/api/3/action/package_show?id=payroll`;

/**
 * Years published. 2018 is the dataset's first. 2024 and 2025 are read but held back: their files
 * hold fewer pay periods than a year (the City's own description of 2025 is "from January 2025 to
 * date"), and 2024 carries the firefighters' settlement; run.ts measures both and says so in the
 * notes. 2026 is the year in progress.
 */
export const HOU_YEARS = { first: 2018, last: 2023, heldBack: [2024, 2025] } as const;

/**
 * What the file includes and leaves out: the City's dataset and resource descriptions (read
 * December 15, 2026, through package_show) and what the file's own departments show.
 */
export const HOU_COVERAGE = {
  includes: [
    "City of Houston employees, in the City's words \"the City of Houston employee payroll, including salary and year to date pay\", in every City department: Police, Fire, Houston Public Works, the Houston Airport System, Health and Human Services, the Library, Parks and Recreation, Solid Waste Management, the Municipal Courts, the Mayor's Office, the City Council, the Controller and the administrative departments.",
    "Full-time, part-time and temporary workers, each position with its department, federal EEO job category, pay grade, employment type, status, annual base salary and the year's base, overtime and other pay.",
  ],
  excludes: [
    "Benefits: health insurance, pensions and other employer costs are not in the file.",
    "Harris County, the Houston Independent School District, METRO and other governments in the city: each has its own payroll.",
    "People paid through contracts rather than the payroll.",
  ],
};

export const HOU_GAPS = [
  {
    topic: "age" as const,
    text: "The file gives each employee's birth year, but the site doesn't read it.",
  },
  {
    topic: "benefits" as const,
    text: "The file has no health insurance, pension or other benefit costs; the site shows wages only.",
  },
  {
    topic: "hours" as const,
    text: "The file doesn't give hours worked, regular or overtime.",
  },
  {
    topic: "demographics" as const,
    text: "The file gives each employee's gender and race, but the site doesn't read them.",
  },
  {
    topic: "other" as const,
    text: "The file has no job titles: each position carries a pay grade and one of the eight federal EEO job categories, which the site shows in place of titles. It has no hire date either, so years of service can't be shown, and no division below the department.",
  },
];

export const HOU_DEFINITIONS = {
  headcount:
    "Employees are the people on the City's payroll on December 31: those with a position the file marks Active whose record has no end date before then. Positions at pay grade 03, which hold seasonal summer jobs, and people whose only open position is marked Inactive are not counted (see the notes). Each person is counted once, in one position: full-time before part-time before temporary, then the higher salary. The file identifies each person by a hashed code that changes from year to year, so people can't be followed from one year to the next.",
  salary:
    'Full-time salaries are the file\'s "Annual Base Salary" for each full-time position held on December 31, as the City writes it. Base salary leaves out overtime and other pay; a salary of zero counts as none.',
  wages:
    "Wages are what the City paid in the calendar year: base pay, overtime pay and other pay, as the file splits each position's gross pay. Other pay holds everything that is neither base pay nor overtime, such as assignment and incentive pay, longevity pay and payouts on leaving. Benefits are not included.",
  tenure:
    "The file gives no hire date, so years of service aren't shown. Its \"Date Position Began\" marks when a position's record began, which changes with promotions and pay changes; in the 2023 file nearly every record begins in 2023.",
};

/**
 * Payroll headcount / Census ASPEP city-government employees. Observed 0.99 to 1.03 for 2018 to
 * 2023 (run.ts prints them).
 */
export const HOU_ASPEP_BAND = {
  min: 0.95,
  max: 1.08,
  justification:
    "Census's city government and the City's payroll cover the same departments, the Houston Airport System included, so the counts come within a few percent of each other. They still differ: the payroll counts the people in an active position on December 31, while Census counts everyone paid for the pay period that includes March 12, temporary and seasonal workers included, nine months earlier.",
};

/**
 * Annual wages / Census's one-month March payroll. Observed 13.0 to 13.5 for 2018 to 2023 (run.ts
 * prints them, and the share of base pay).
 */
export const HOU_WAGE_BAND = {
  min: 12.0,
  max: 14.5,
  justification:
    "A year holds about 12 months of pay, and both cover the same departments, but the year's wages come to 13.0 to 13.5 times Census's one-month March payroll. Base pay alone comes to 10.8 to 11.3 times it; the rest is overtime and other pay (assignment, incentive and longevity pay, and payouts to people leaving), 15 to 17 percent of the year's wages, which a single March shows only in part.",
};

export const HOU_TERMS =
  "Open Data Commons Attribution License (ODC-By) 1.0 (http://www.opendefinition.org/licenses/odc-by), as marked on the data.houstontx.gov Payroll dataset; attribution: City of Houston open data portal. The portal's Terms of Use page could not be read on December 15, 2026; nothing was accepted or clicked.";
