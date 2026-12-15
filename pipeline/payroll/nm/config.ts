// New Mexico's payroll: the Sunshine Portal (https://ssp.nm.gov, operated by the Department of
// Information Technology with the Department of Finance and Administration under the Sunshine
// Portal Transparency Act, NMSA 1978, 10-16D-1) publishes "State employee positions,
// classifications, and salaries extracted from SHARE", the State's accounting and HR system, as one
// CSV export per fiscal year, fiscal 2011 to 2027 ("Complete employee snapshots by published data
// year", https://ssp.nm.gov/data-download; https://ssp.nm.gov/employees). Read December 15, 2026.
//
// What the files are, read from the files and the portal's pages on December 15, 2026:
// - Seven columns, the same every year: Name, Position (the job title), Organization (the agency,
//   as SHARE abbreviates it: "Enrgy, Minrls & Ntrl Rsrcs Dpt"), Position Hire Date, Status (Filled
//   or Vacant), Mid Point Salary (the pay band's midpoint) and Annual Salary. One row per budgeted
//   position, filled or vacant ("Positions awaiting hire"). No agency code, employee ID, branch,
//   full- or part-time field, appointment type, service date or wages paid.
// - Name: "Classified Employee" for every classified employee, "*** VACANT ***" for a vacant
//   position, the person's name for exempt staff. fetch.ts drops the column as each file arrives,
//   keeping only which of the three it was; no name is stored.
// - Each year's file is a snapshot taken shortly after the fiscal year ends on June 30: the
//   employees page dates fiscal 2022 to 2026 "Data as of: July 14" of the year, and no position
//   hire date in those files is later than July 13.
// - Annual Salary: for 92 percent of fiscal 2026's filled positions it is an hourly rate (six
//   decimals) times 2,080 hours. Part-time and seasonal positions carry part-year amounts (fiscal
//   2015 lists 244 "IRS Exempt Seasonal" positions at $15,600 and landscaping positions at $4,680),
//   and nothing in the file says which positions are part time, so full-time salaries can't be told
//   apart: no rate is passed to the shared aggregation (fields.payRates false; see run.ts).
// - Position Hire Date is the day the holder started in that position: in fiscal 2026 more than a
//   quarter of filled positions have one inside the year, and none is earlier than 1996. Like
//   Houston's "Date Position Began", it isn't a hire into state service, so years of service aren't
//   shown.
// - Filled positions and annual salaries equal the portal's own branch summary
//   (/api/export/employees-branches) in every year published.
//
// robots.txt (ssp.nm.gov, December 15, 2026): "User-Agent: *" / "Allow: /" and a sitemap; no group
// for EveryTaxDollarBot or any of Claude's agents (ClaudeBot, Claude-User, Claude-SearchBot,
// Claude-Web, anthropic-ai), no crawl delay. The export links are plain GETs linked from the data
// download page: no form, login, banner or click-through. Terms: none found; the footer's "Site
// Disclaimer" only cites the Act (docs/data-terms.md: class A).

export const NM = {
  code: "nm",
  placeId: "35",
  name: "New Mexico",
  publisher:
    "New Mexico Sunshine Portal (Department of Information Technology and Department of Finance and Administration)",
  host: "https://ssp.nm.gov",
  page: "https://ssp.nm.gov/employees",
  downloadPage: "https://ssp.nm.gov/data-download",
  /** The first fiscal year the portal has an employee export for. */
  fileFirstYear: 2011,
  /** Years published: fiscal 2022 to 2026, the years with one scope (see NM_HELD_BACK). */
  firstYear: 2022,
  /** The latest complete fiscal year; fiscal 2027 is under way (see NM_HELD_BACK). */
  lastYear: 2026,
  /** robots.txt sets no crawl delay; we wait two seconds between downloads. */
  pauseMs: 2000,
  rawDir: "data/raw/payroll/nm",
  sourceId: (fy: number) => `payroll-nm-fy${fy}`,
  branchesSourceId: (fy: number) => `payroll-nm-branches-fy${fy}`,
  pageSourceId: "payroll-nm-page",
} as const;

export const exportUrl = (fy: number): string => `${NM.host}/api/export/employees?year=${fy}`;
/** The portal's summary by branch: positions, filled, vacant and salary sums, no rows. */
export const branchesUrl = (fy: number): string =>
  `${NM.host}/api/export/employees-branches?year=${fy}`;

/** The two placeholders the export writes in its Name column, upper-cased. */
export const NM_NAME_KIND = {
  classified: "CLASSIFIED EMPLOYEE",
  vacant: "*** VACANT ***",
} as const;

/** The name-free files' columns (fetch.ts writes Row and Name Kind in the Name column's place). */
export const NM_COLUMNS = [
  "Row",
  "Name Kind",
  "Position",
  "Organization",
  "Position Hire Date",
  "Status",
  "Mid Point Salary",
  "Annual Salary",
] as const;

/** The branch summary's columns. */
export const NM_BRANCH_COLUMNS = [
  "Branch",
  "# of Positions",
  "Filled",
  "Vacant",
  "Cumulative Annual Salary",
  "Cumulative Mid-Point Salary",
] as const;

/**
 * Fiscal years the portal has but the layer leaves out, and why. run.ts reads every cached year and
 * writes the evidence into the notes; it stops if a reason no longer holds.
 * - Fiscal 2011 to 2021: the Legislature's staff aren't in the export. The portal's branch summary
 *   lists 199 to 497 legislative positions for those years as neither filled nor vacant, and none
 *   is in the export; from fiscal 2022 they are (178 filled that year).
 * - Fiscal 2014 to 2017 also aren't year-end snapshots: thousands of filled positions carry hire
 *   dates up to two years after the year ended.
 * - Fiscal 2020 also lists about 1,600 positions twice (identical rows one after another).
 * - Fiscal 2027 is under way: its snapshot is mid-year (the portal dated it November 14, 2026).
 */
export const NM_HELD_BACK: Readonly<Record<number, string>> = {
  2011: "no legislative staff",
  2012: "no legislative staff",
  2013: "no legislative staff",
  2014: "no legislative staff; not a year-end snapshot",
  2015: "no legislative staff; not a year-end snapshot",
  2016: "no legislative staff; not a year-end snapshot",
  2017: "no legislative staff; not a year-end snapshot",
  2018: "no legislative staff",
  2019: "no legislative staff",
  2020: "no legislative staff; rows listed twice",
  2021: "no legislative staff",
  2027: "the fiscal year is under way",
};

/**
 * What the file includes and leaves out. The includes are the portal's own description and the
 * file's organizations; the excludes are what the organizations and columns show, and Census's
 * state-government lines (data/workforce/35.json).
 */
export const NM_COVERAGE = {
  includes: [
    "Every position in SHARE, the State's accounting and human resources system, as the Sunshine Portal publishes it: the executive branch's departments, boards and commissions, the courts, the district attorneys and the Public Defender, and the Legislature's staff.",
    "Filled positions on the day of the State's snapshot, shortly after the fiscal year ends on June 30, each with its organization, job title and annual salary: classified employees and exempt ones (elected officials, appointees, judges, legislative staff) alike.",
  ],
  excludes: [
    "The public universities and colleges and the University of New Mexico Hospital, which run their own payrolls outside SHARE: none of them is among the file's organizations, though Census counts them as state government.",
    "Public school districts and charter schools, which are local governments.",
    "Vacant positions: the file lists them, but they aren't people.",
    "Wages actually paid: the file has no regular, overtime or other pay, only each position's annual salary.",
    "Names: the portal names exempt employees, but this site never stores or shows a name; the names are dropped as each file downloads.",
  ],
};

export const NM_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in the State's file, so the site can't show how old the workforce is or how many are near retirement.",
  },
  {
    topic: "benefits" as const,
    text: "Benefits aren't in the file: health insurance, the State's pension contributions and other employer costs come on top of salaries.",
  },
  {
    topic: "hours" as const,
    text: "The file has no hours and no full- or part-time field.",
  },
  {
    topic: "demographics" as const,
    text: "The file doesn't say employees' sex, race or ethnicity.",
  },
  {
    topic: "other" as const,
    text: "The file has no wages paid (no regular, overtime or other pay), so New Mexico's wage and overtime figures can't be shown.",
  },
  {
    topic: "other" as const,
    text: "The file gives each position an annual salary but doesn't say which positions are part time or seasonal, whose salaries are for part of a year, so full-time salaries can't be shown.",
  },
  {
    topic: "other" as const,
    text: "The file's only date is when each person started in their current position, not when they joined state service, so years of service can't be shown.",
  },
];

export const NM_DEFINITIONS = {
  headcount:
    "Employees are the filled positions in the State's snapshot of each fiscal year (July 1 to June 30), taken shortly after the year ends: the Sunshine Portal dates the fiscal 2022 to 2026 snapshots July 14, so positions filled in the first days of July are counted. Each filled position counts as one person; the file has no employee ID, so someone holding two positions would be counted twice. Vacant positions are left out.",
  salary:
    'The file gives each filled position an "Annual Salary" (for most positions the hourly rate times 2,080 hours), but it has no full- or part-time field, and part-time and seasonal positions carry salaries for part of a year. Full-time salaries can\'t be told apart, so none are shown.',
  wages:
    "The file publishes no wages paid: no regular, overtime or other pay. New Mexico's wage, overtime and other-pay figures are therefore not available, and are not zero.",
  tenure:
    "The file's only date is the \"Position Hire Date\", the day the holder started in that position, which a promotion or transfer resets. It isn't a date of hire into state service, so years of service aren't shown.",
};

/**
 * Filled positions / Census ASPEP state-government employees. Observed for fiscal 2022 to 2025:
 * 0.4118, 0.4130, 0.4196 and 0.4179. Without Census's higher-education lines: 0.757, 0.761, 0.768
 * and 0.754.
 */
export const NM_ASPEP_BAND = {
  min: 0.37,
  max: 0.47,
  justification:
    "Census counts the whole state government, including the public universities and colleges, which run their own payrolls outside SHARE and aren't in the file: higher education alone is 25,823 of Census's 57,882 employees in March 2025. Census's hospitals line (8,864 in March 2025) is also far larger than the hospital staff the file could hold (Miners Colfax Medical Center's 198 people and the Department of Health's 2,644, its facilities included, in fiscal 2025), which fits the University of New Mexico Hospital being counted there. Census also counts everyone paid in a March pay period, part-time and student workers included, where the file counts filled positions on one day. So the file holds about two-fifths of Census's count every year (0.41 to 0.42 for fiscal 2022 to 2025), and three-quarters of it without higher education (0.75 to 0.77).",
};

/**
 * The year's annual salaries / Census's one-month March payroll. Observed for fiscal 2022 to 2025:
 * 5.34, 5.49, 5.67 and 5.49. Without Census's higher-education lines: 9.10, 9.30, 9.63 and 8.96.
 */
export const NM_SALARY_BAND = {
  min: 4.9,
  max: 6.2,
  justification:
    "The file has no wages paid, so the filled positions' annual salaries stand in: a year at those rates would be about 12 months of pay for the same people. The universities and colleges (about two-fifths of Census's March payroll: $127.9 million of $330.7 million in March 2025) and the University of New Mexico Hospital aren't in the file, so its salaries come to 5.3 to 5.7 months of Census's March payroll for fiscal 2022 to 2025, and 9.0 to 9.6 months without higher education.",
};

export const NM_TERMS =
  "Public record of the State of New Mexico, published on the Sunshine Portal (https://ssp.nm.gov) under the Sunshine Portal Transparency Act (NMSA 1978, 10-16D-1 et seq.), operated by the Department of Information Technology with the Department of Finance and Administration. No license or terms of use were found; the portal's Site Disclaimer only cites the Act (docs/data-terms.md, class A). robots.txt allows every agent. Nothing was clicked, accepted or submitted.";
