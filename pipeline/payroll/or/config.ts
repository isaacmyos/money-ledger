// Oregon's payroll: the Department of Administrative Services (DAS, its Chief Human Resources
// Office) publishes "Salaries of State Agencies - Multi-Year Report" on the Oregon Open Data Portal
// (data.oregon.gov, dataset 4cmg-5yp4): one row per employee position for each fiscal year from
// 2015, with the agency's number and name, the classification (job title), the position's annual
// salary, full or part time and the service type. The Oregon Lottery publishes its own employees
// the same way in "Salaries of Lottery Employees - Multi-Year Report" (a4i6-ntr6), fiscal 2016 on.
// Neither has names or employee IDs, hire dates, or wages actually paid.
//
// Checked on December 15, 2026, with the project's User-Agent: data.oregon.gov's robots.txt has a
// single "*" group (Crawl-delay: 1) that disallows browse, catalog, OData, login and tile paths, not
// /resource/ or /api/views/; no group names our agent or any of Claude's. The SODA endpoint answers
// directly: no login, form, banner or terms to click. Both datasets are marked "Public Domain U.S.
// Government". The State of Oregon's website terms bind by use and carry a hold-harmless and
// indemnity (docs/data-terms.md, class B); the owner accepted them on December 15, 2026.
//
// Every query here is a SoQL aggregation: the rows come back grouped (agency, classification,
// schedule, service type and salary, with a count), so no row-level file is downloaded at all.

export const OR = {
  code: "or",
  placeId: "41",
  name: "Oregon",
  publisher: "Oregon Department of Administrative Services",
  host: "https://data.oregon.gov",
  dataset: "4cmg-5yp4",
  lotteryDataset: "a4i6-ntr6",
  page: "https://data.oregon.gov/d/4cmg-5yp4",
  lotteryPage: "https://data.oregon.gov/d/a4i6-ntr6",
  /**
   * Years published: fiscal 2022 to 2026, the years the file counts the same way (see
   * OR_HELD_BACK). The file itself runs from fiscal 2015.
   */
  firstYear: 2022,
  lastYear: 2026,
  /** The file's first year, for the yearly sums kept for the held-back years' notes. */
  fileFirstYear: 2015,
  /** robots.txt: Crawl-delay 1; we wait a little longer. */
  pauseMs: 1500,
  sourceId: (fy: number) => `payroll-or-das-fy${fy}`,
  lotterySourceId: "payroll-or-lottery",
  totalsSourceId: "payroll-or-das-totals",
  lotteryTotalsSourceId: "payroll-or-lottery-totals",
  agenciesSourceId: "payroll-or-das-agencies",
  officesSourceId: "payroll-or-das-offices",
  pageSourceId: "payroll-or-das-page",
} as const;

/**
 * Fiscal years the file has but the layer leaves out, and why (read off the portal's own sums,
 * agencies.json and offices.json). Through fiscal 2021 the file is one day's roster: each
 * statewide office has one holder even in fiscal 2015, when the governorship changed hands in
 * February. From fiscal 2022 it lists everyone who held a position during the year: two governors
 * in fiscal 2023, two attorneys general and secretaries of state in fiscal 2025, and 101
 * legislators for 90 seats in fiscal 2025. Its rows jump 16 percent from fiscal 2021 to 2022 in
 * nearly every agency while Census's count of the state's employees is flat, and DAS doesn't
 * explain the change, so only the years counted the new way are published.
 */
export const OR_HELD_BACK: Readonly<Record<number, string>> = {
  2015: "one day's roster",
  2016: "one day's roster",
  2017: "one day's roster, and most of the Department of Transportation is missing",
  2018: "one day's roster",
  2019: "one day's roster",
  2020: "one day's roster",
  2021: "one day's roster",
};

/** The Department of Transportation's agency number, for the fiscal 2017 note. */
export const OR_ODOT = "73000";

/**
 * The agency number several health licensing boards share until fiscal 2023 (each under its own
 * name; from fiscal 2024 each has a number of its own). Rows with it are keyed by name.
 */
export const OR_SHARED_AGENCY = "83300";

/** full_part_time to schedule. Both files; the Lottery's commissioners are unpaid board members. */
export const OR_SCHEDULE: Readonly<Record<string, "full_time" | "part_time" | "other">> = {
  "FULL TIME": "full_time",
  "PART TIME": "part_time",
  "JOB SHARE": "part_time",
  // The Lottery's file, fiscal 2022 ("LD" is limited duration).
  "FULL-TIME": "full_time",
  "FULL-TIME LD": "full_time",
  "PART-TIME": "part_time",
  COMMISSIONER: "other",
};

/** The fiscal 2026 rows DAS marks this way in every column: no position, left out. */
export const OR_SAME_DAY = "Hire Date and Term Date on Same Day";
/** Unpaid volunteers in the Governor's office (salary 0): not employees, left out. */
export const OR_VOLUNTEER = "VOLUNTEER";

const resource = (dataset: string, query: string) =>
  `${OR.host}/resource/${dataset}.json?${new URLSearchParams({ $query: query }).toString().replace(/\+/g, "%20")}`;

const yearList = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `'${from + i}'`).join(", ");

/**
 * One fiscal year of the State's file, grouped: each distinct agency, classification, schedule,
 * service type and salary with the number of rows that have it. Ordered, so a rerun gets the same
 * bytes.
 */
export const rowsQuery = (fy: number) =>
  `SELECT agency, agency_title, classification, full_part_time, service_type, annual_salary, count(*) AS n WHERE fiscal_year = '${fy}' GROUP BY agency, agency_title, classification, full_part_time, service_type, annual_salary ORDER BY agency, agency_title, classification, full_part_time, service_type, annual_salary LIMIT 200000`;
export const rowsUrl = (fy: number) => resource(OR.dataset, rowsQuery(fy));

/** The Lottery's file for the published years, grouped the same way. */
export const lotteryQuery = `SELECT fiscal_year, agency_1, agency, classification, full_part_time, service_type, salary, count(*) AS n WHERE fiscal_year IN (${yearList(OR.firstYear, OR.lastYear)}) GROUP BY fiscal_year, agency_1, agency, classification, full_part_time, service_type, salary ORDER BY fiscal_year, agency_1, agency, classification, full_part_time, service_type, salary LIMIT 20000`;
export const lotteryUrl = resource(OR.lotteryDataset, lotteryQuery);

/** The portal's own rows and salary sums by year, every year of the State's file. */
export const totalsQuery =
  "SELECT fiscal_year, count(*) AS rows, sum(annual_salary) AS salary GROUP BY fiscal_year ORDER BY fiscal_year LIMIT 100";
export const totalsUrl = resource(OR.dataset, totalsQuery);
export const lotteryTotalsQuery =
  "SELECT fiscal_year, count(*) AS rows, sum(salary) AS salary GROUP BY fiscal_year ORDER BY fiscal_year LIMIT 100";
export const lotteryTotalsUrl = resource(OR.lotteryDataset, lotteryTotalsQuery);

/** Rows by year and agency number, every year: shows where a year's rows jump or go missing. */
export const agenciesQuery =
  "SELECT fiscal_year, agency, count(*) AS rows GROUP BY fiscal_year, agency ORDER BY fiscal_year, agency LIMIT 5000";
export const agenciesUrl = resource(OR.dataset, agenciesQuery);

/** Holders of single-seat offices and the Legislature's seats by year (see OR_HELD_BACK). */
export const OR_OFFICES = [
  "GOVERNOR",
  "SECRETARY OF STATE",
  "ATTORNEY GENERAL",
  "SPEAKER OF THE HOUSE",
  "PRESIDENT OF THE SENATE",
  "REPRESENTATIVE",
  "SENATOR",
] as const;
export const officesQuery = `SELECT fiscal_year, classification, count(*) AS rows WHERE classification IN (${OR_OFFICES.map((c) => `'${c}'`).join(", ")}) GROUP BY fiscal_year, classification ORDER BY fiscal_year, classification LIMIT 1000`;
export const officesUrl = resource(OR.dataset, officesQuery);

/**
 * What the files include and leave out. The includes are DAS's and the Lottery's dataset
 * descriptions and data dictionary (read December 15, 2026); the excludes are what the files' own
 * agency lists and columns show.
 */
export const OR_COVERAGE = {
  includes: [
    "State agencies, boards and commissions, the Judicial Department (judges included) and the Legislative Assembly and its offices: DAS's \"Salaries of State Agencies\", with the Oregon Lottery's employees from the Lottery's own salary report.",
    "Full-time and part-time employees, each with their position's annual salary, classification and service type (represented, management, executive, elected and so on), including people who left during the year.",
  ],
  excludes: [
    "The public universities and Oregon Health & Science University, which have their own boards and payrolls: none of them is among the file's agencies, though Census counts them as state government.",
    "Wages actually paid: the file has no regular, overtime or other pay, only each position's annual salary.",
    "Temporary employees, as far as the file shows: at most four rows a year carry the service type Temporary.",
    "Names and employee IDs: the State publishes neither in this file.",
  ],
};

export const OR_GAPS = [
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
    text: "The file has no hours, only whether a position is full or part time.",
  },
  {
    topic: "demographics" as const,
    text: "The file doesn't say employees' sex, race or ethnicity.",
  },
  {
    topic: "other" as const,
    text: "The file has no wages paid (no regular, overtime or other pay), so Oregon's wage and overtime figures can't be shown; only annual salaries are published.",
  },
  {
    topic: "other" as const,
    text: "The file has no hire dates and no employee ID, so years of service can't be shown, and someone who changed positions during the year can't be told from two people.",
  },
];

export const OR_DEFINITIONS = {
  headcount:
    "Employees are the rows of the State's file for the fiscal year (July 1 to June 30). Since fiscal 2022 the file lists everyone who held a position at any time in the year, so people who left are counted, and someone who changed positions may be counted twice: the file has no ID to tell. The Lottery's employees are added from its own file. Left out: rows DAS marks \"Hire Date and Term Date on Same Day\" and unpaid volunteers.",
  salary:
    'Full-time salary is the annual salary of each full-time position, as DAS gives it ("annual compensation in dollars paid for the position"): the position\'s yearly pay rate, for most positions a monthly salary times 12. Part-time positions are left out.',
  wages:
    "The file publishes no wages paid: no regular, overtime or other pay. Oregon's wage, overtime and other-pay figures are therefore not available, and are not zero.",
  tenure: "The file has no hire dates, so years of service can't be shown.",
};

/**
 * Rows / Census ASPEP state-government employees. Observed for fiscal 2022 to 2025 (Lottery
 * included): 0.4962, 0.4737, 0.4607 and 0.4627.
 */
export const OR_ASPEP_BAND = {
  min: 0.42,
  max: 0.55,
  justification:
    "Census counts the whole state government, including the seven public universities and Oregon Health & Science University, which run their own payrolls and aren't in the State's file: higher education alone is 46,855 of Census's 106,185 employees in March 2025. The file has the state agencies, the courts and the Legislature, and counts everyone who held a position during the year, including people who left, where Census counts one March pay period. The first difference is far the larger, so the file holds a little under half of Census's count every year (0.46 to 0.50 for fiscal 2022 to 2025).",
};

/**
 * The year's annual salaries / Census's one-month March payroll. Observed for fiscal 2022 to 2025
 * (Lottery included): 6.96, 6.49, 6.42 and 6.61.
 */
export const OR_SALARY_BAND = {
  min: 6.0,
  max: 7.5,
  justification:
    "The file has no wages paid, so its annual salaries stand in: a year at those rates would be about 12 months of pay for the same people. The universities and Oregon Health & Science University, a third of Census's March 2025 payroll for higher education alone, aren't in the file, while the salaries of people who left during the year are; so the file's salaries come to 6.4 to 7.0 months of Census's March payroll for fiscal 2022 to 2025.",
};

export const OR_TERMS =
  "Public domain: data.oregon.gov marks both datasets \"Public Domain U.S. Government\" (https://www.usa.gov/government-works); published by the Oregon Department of Administrative Services (Chief Human Resources Office) and the Oregon Lottery. The State of Oregon's website Terms and Conditions (https://www.oregon.gov/pages/terms-and-conditions.aspx) say accessing the State's sites is acceptance and ask the user to hold harmless and indemnify Oregon; they were accepted by the site owner on December 15, 2026 (docs/data-terms.md, class B). Nothing was clicked or submitted on the portal.";
