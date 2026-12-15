// Los Angeles's payroll: the Los Angeles City Controller publishes "City Employee Payroll (Current)"
// on its open data portal (controllerdata.lacity.org, dataset g9h8-fvhu; data.lacity.org redirects
// there): one row per employee, department, job class and employment type for each pay year
// (calendar year) from 2017, with regular, overtime, other and total pay. The rows carry names; we
// never download a name (see `rowsQuery`).
//
// Read on December 15, 2026, from the dataset's metadata (controllerdata.lacity.org/api/views/
// g9h8-fvhu.json) and its column descriptions:
// - RECORD_NBR is a "Unique number to identify an employee"; it is the person key (in memory only).
//   It is the same number for the same person from year to year, which is what lets us tell who
//   was still on the payroll at the end of a year (see LA_DEFINITIONS.headcount).
// - PAY_YEAR is the "Tax year employee was paid. This is not Fiscal Year."
// - JOB_STATUS is the "Employee's job status at the time the data was uploaded", not at the end of
//   the pay year. In recent years it was set soon after the year ended; in 2017 to 2019 it was set
//   later, so it marks most people who had left by then as not active. It is used only alongside
//   the next year's pay (see LA_DEFINITIONS.headcount).
// - EMPLOYMENT_TYPE is "Full Time, Part Time, or Per Event". There is no hire date, pay rate,
//   annual salary or appointment type.
// - TOTAL_PAY is the "Sum of regular, overtime and all other payments"; BENEFIT_PAY (the City's
//   health, dental, vision and life insurance contributions) is not pay and is not read.
// - The description: "Payroll information for all Los Angeles City Employees including the City's
//   three proprietary departments: Water and Power, Airports and Harbor. Data is updated bi-weekly
//   by the Los Angeles City Controller's Office. Payroll information for employees of the
//   Department of Water and Power is updated every three months."
// - The license: Creative Commons Attribution 4.0 International, attribution "Controller".
//
// The older "City Employee Payroll (2013-2018)" (pazn-qyym) is a different file: other columns
// (quarterly payments, projected annual salary), its own record numbers that don't match RECORD_NBR,
// and different totals for the years both cover (2017: $5,363,762,345 there against $5,317,816,795
// here). It is not joined to this series (see the notes in run.ts).
//
// robots.txt (controllerdata.lacity.org, December 15, 2026): one "*" group with Crawl-delay 1 and
// disallows on catalog searches, /api/odata/, /api/collocate, /OData.svc/, /login and a few page
// paths; no group for EveryTaxDollarBot or any of Claude's agents. /resource/ (the documented SODA
// endpoint) and /api/views/ are not disallowed. The data sits behind no form, login, terms or
// banner. The portal's footer links the City's site disclaimer (disclaimer.lacity.gov), a warranty
// and liability disclaimer that asks nothing of the user.
export const LA = {
  code: "la",
  placeId: "0644000",
  name: "Los Angeles",
  publisher: "Los Angeles City Controller",
  host: "https://controllerdata.lacity.org",
  dataset: "g9h8-fvhu",
  page: "https://controllerdata.lacity.org/d/g9h8-fvhu",
  /**
   * First and last pay years published here. 2017 is the dataset's first. 2024 is held back (it
   * leaves out most people the City stopped paying during the year), 2025 too (its Water and Power
   * rows hold about half a year's pay, and it adds rows of a new kind), and 2026 is the year in
   * progress; run.ts measures each and says so in the notes.
   */
  firstYear: 2017,
  lastYear: 2023,
  /** Read only to see who was still paid after the last year. */
  linkYear: 2024,
  /** robots.txt Crawl-delay 1; we keep 1.5 seconds between requests. */
  pauseMs: 1500,
  sourceId: (y: number) => `payroll-la-controller-${y}`,
  totalsSourceId: "payroll-la-controller-totals",
  departmentsSourceId: "payroll-la-controller-departments",
  byDepartmentSourceId: "payroll-la-controller-by-department",
  pageSourceId: "payroll-la-controller-page",
} as const;

/** Employment type to schedule. "Per Event" workers are paid by the event or session. */
export const LA_EMPLOYMENT_TYPES: Record<string, "full_time" | "part_time" | "other"> = {
  FULL_TIME: "full_time",
  PART_TIME: "part_time",
  PER_EVENT: "other",
};

const resource = (format: "csv" | "json", query: string) =>
  `${LA.host}/resource/${LA.dataset}.${format}?${new URLSearchParams({ $query: query }).toString().replace(/\+/g, "%20")}`;

/** The columns read from each year's rows: never a name, gender or ethnicity column. */
export const LA_COLUMNS = [
  "record_nbr",
  "fms_dept",
  "fms_department_title",
  "job_class_pgrade",
  "job_title",
  "employment_type",
  "job_status",
  "regular_pay",
  "overtime_pay",
  "all_other_pay",
  "total_pay",
] as const;

/** One pay year's rows, named columns only. Ordered by row identifier, so a rerun gets the same bytes. */
export const rowsQuery = (y: number) =>
  `SELECT ${LA_COLUMNS.join(", ")} WHERE pay_year = ${y} ORDER BY :id LIMIT 1000000`;
export const rowsUrl = (y: number) => resource("csv", rowsQuery(y));

/** The portal's own sums by pay year, for the source_total check and the row counts. */
export const totalsQuery =
  "SELECT pay_year, count(*) AS rows, sum(regular_pay) AS regular, sum(overtime_pay) AS overtime, sum(all_other_pay) AS other, sum(total_pay) AS total GROUP BY pay_year ORDER BY pay_year LIMIT 100";
export const totalsUrl = resource("json", totalsQuery);

/**
 * The portal's sums by pay year and department number, with the rows that have no job title ("NA"):
 * the evidence for the years held back (run.ts).
 */
export const byDepartmentQuery =
  "SELECT pay_year, fms_dept, count(*) AS rows, count(distinct record_nbr) AS people, sum(regular_pay) AS regular, sum(total_pay) AS total, sum(case(job_title = 'NA', 1, true, 0)) AS na_rows GROUP BY pay_year, fms_dept ORDER BY pay_year, fms_dept LIMIT 5000";
export const byDepartmentUrl = resource("json", byDepartmentQuery);

/** Every department number and title the file uses, with the last year each pair appears. */
export const departmentsQuery =
  "SELECT fms_dept, fms_department_title, max(pay_year) AS last_year, count(*) AS rows GROUP BY fms_dept, fms_department_title ORDER BY fms_dept, fms_department_title LIMIT 5000";
export const departmentsUrl = resource("json", departmentsQuery);

/**
 * What the file includes and leaves out: the Controller's dataset description and column notes
 * (read December 15, 2026), and what the file's own list of departments shows.
 */
export const LA_COVERAGE = {
  includes: [
    "Every City of Los Angeles employee on the City's payroll, in the Controller's words \"all Los Angeles City Employees including the City's three proprietary departments: Water and Power, Airports and Harbor\", along with the elected offices, the City Council, the City Attorney, the Library, Recreation and Parks and the City's pension systems.",
    "Full-time, part-time and per-event workers, each with the year's regular, overtime and other pay.",
  ],
  excludes: [
    "Benefits: the file's benefit pay column (the City's health, dental, vision and life insurance contributions) is not wages and is left out.",
    "Los Angeles County, the Los Angeles Unified School District, Metro and other governments in the city: each has its own payroll.",
    "People paid through contracts rather than the payroll.",
  ],
};

export const LA_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in the City's file, so the site can't show how old the workforce is or how many are near retirement.",
  },
  {
    topic: "benefits" as const,
    text: "The file gives the City's health, dental, vision and life insurance contributions for each employee, but not pensions; the site shows wages only.",
  },
  {
    topic: "hours" as const,
    text: "The file doesn't give hours worked, regular or overtime.",
  },
  {
    topic: "demographics" as const,
    text: "The file has self-reported gender and ethnicity, but the site doesn't read them.",
  },
  {
    topic: "other" as const,
    text: "The file has no pay rate or annual salary and no hire date, so the site can't show full-time salaries or years of service; it shows wages paid instead. It has no appointment type either, so temporary and seasonal workers can't be told apart, and no division below the department.",
  },
];

export const LA_DEFINITIONS = {
  headcount:
    "Employees are the people on the City's payroll on December 31: those paid in the year whom the file still marks active, or who were paid regular pay again the next year. The file has no separation date, and its job status is as of the year's last upload, not December 31, so the next year's pay fills in (a person keeps the same record number from year to year). Each person is counted once, in their active job, or else the one they also held the next year, or else their best-paid one; a full-time job comes before a part-time one.",
  salary:
    "The file gives no pay rate or annual salary, so full-time salaries aren't shown. Wages paid in the year (below) are what each person actually received, which for someone who joined, left or was on unpaid leave during the year is less than a year's salary.",
  wages:
    "Wages are what the City paid in the calendar (tax) year: regular pay, overtime, and all other pay (in the Controller's words, bonuses, adjustments and lump sum payouts, such as permanent, longevity and temporary bonuses and one-time payouts on retirement or from lawsuit settlements). Benefits are not included.",
  tenure: "The file gives no hire date, so years of service aren't shown.",
};

/**
 * Payroll headcount / Census ASPEP city-government employees. Census's city government is the same
 * government as the City's payroll, Water and Power, Airports and Harbor included (ASPEP's
 * electric power, water supply, air transportation and sea and inland ports lines: 17,212 people
 * in March 2023). The payroll counts people on it on December 31; Census's count for the City is
 * within 1 percent of everyone this file shows paid during the year in 2021 to 2023 (run.ts notes),
 * people who left included. Observed: 0.8987 (2021) to 0.9944 (2019).
 */
export const LA_ASPEP_BAND = {
  min: 0.85,
  max: 1.05,
  justification:
    "Census's city government count and the City's payroll cover the same government: Census counts the Department of Water and Power, the Airports and the Harbor (its electric power, water supply, air transportation and ports lines, 17,212 people in March 2023) as part of the City of Los Angeles, as the payroll does. The payroll's count is of people still on it on December 31, while Census's count for the City comes within 1 percent of everyone the file shows paid at any time in 2021, 2022 and 2023, people who left during the year included. So the payroll holds 0.90 to 0.99 of Census's count in 2017 to 2023. Census also estimated most of the City's full-time count in 2018, 2019 and 2020 for want of a survey response.",
};

/** Annual wages / Census's one-month March payroll. Observed: 11.53 (2023) to 11.86 (2020). */
export const LA_WAGE_BAND = {
  min: 10.5,
  max: 13.0,
  justification:
    "A year holds about 12 months of pay, and both cover the same departments, so the year's wages come to 11.5 to 11.9 times Census's one-month March payroll in 2017 to 2023. The year also holds pay that a single month does not show evenly: overtime, one-time payouts on retirement and from settlements, raises later in the year, and the pay of people who joined or left.",
};

export const LA_TERMS =
  'Creative Commons Attribution 4.0 International (the dataset\'s license), attribution: "Controller", the Los Angeles City Controller. The portal links the City of Los Angeles site disclaimer (warranties and liability), which asks nothing of the user; nothing was accepted or clicked.';
