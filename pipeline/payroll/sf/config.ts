// San Francisco's payroll: the Controller's Office publishes "Employee Compensation" on DataSF
// (data.sf.gov, formerly data.sfgov.org, dataset 88g8-5mnd): one row per employee, department and
// job for each fiscal year (July to June) and each calendar year since 2013, with salaries,
// overtime, other salaries, total salary, benefits, hours and employment type. The column
// `employee_identifier` ("Employee Name") holds names; we never download it (see `rowsQuery`).
//
// Read on December 15, 2026, from the dataset's metadata (data.sf.gov/api/views/88g8-5mnd.json)
// and DataSF's Employee Compensation FAQ (sfdigitalservices.gitbook.io/dataset-explainers/
// employee-compensation-faq):
// - "The San Francisco Controller's Office maintains a database of the salary and benefits paid to
//   City employees since fiscal year 2013." "New data is added on a bi-annual basis when available
//   for each fiscal and calendar year."
// - FAQ: "There are two datasets per year included in this data: Fiscal and Calendar", which
//   overlap, so "you should filter for one or the other". We read the calendar years (see
//   `SF.firstYear`).
// - FAQ: "One employee can appear on multiple lines per year if they changed positions and/or
//   departments mid-year". Zero-dollar rows (a separated employee's one-time payout) and negative
//   amounts ("adjustments made to employees' pay that were associated with a different time
//   period, expenditure category, or job") are part of the file.
// - Columns: salaries ("Normal salaries paid to the employee"), overtime ("Amounts paid to the
//   employee working in excess of 40 hours per week"), other_salaries ("Various irregular payments
//   made to City employee including premium pay, incentive pay, or other one-time payments") and
//   total_salary ("The sum of all salaries paid to City employee"). employee_identifier: "Name of
//   the employee compensated by the City. Older data will have a numerical identifier instead of a
//   name due to a data system migration." In the file, every calendar year up to 2016 has numeric
//   identifiers and no employment type or hours; every year from 2017 has names, employment type
//   and hours.
// - No hire date, pay rate, annual salary, full- or part-time field or active flag.
// - License: Open Data Commons Public Domain Dedication and License (PDDL) 1.0, attribution "SF
//   Controller's Office" (http://openbook.sfgov.org).
//
// robots.txt (data.sf.gov, December 15, 2026): one "*" group with Crawl-delay 1 that disallows
// catalog and browse searches, /OData.svc/, /api/odata/, /api/collocate, /login, /tiles/ and a few
// page paths; no group for EveryTaxDollarBot or any of Claude's agents. /resource/ (the documented
// SODA endpoint) and /api/views/ are not disallowed. data.sfgov.org answers with a 301 to
// data.sf.gov. No form, login, banner or click-through stands in front of the data.
//
// Terms: DataSF's Terms of Use (www.sf.gov/reports--april-2017--datasf-terms-use) bind by
// "Downloading or using any of the Data" and include an indemnity, a duty to defend and a venue
// clause. The site's owner accepted them on December 15, 2026 (docs/data-terms.md, and the lead's
// ruling on request 12 in docs/payroll-requests.md).
export const SF = {
  code: "sf",
  placeId: "0667000",
  name: "San Francisco",
  publisher: "San Francisco Controller's Office",
  host: "https://data.sf.gov",
  dataset: "88g8-5mnd",
  page: "https://data.sf.gov/d/88g8-5mnd",
  /**
   * Calendar years published here. 2017 is the first year with names (the person key, see
   * `rowsQuery`) and with employment type and hours; up to 2016 the rows carry numeric identifiers
   * that don't match the later names, so a person can't be followed into 2017, and two columns are
   * missing. 2026 is the year in progress (January to about July in the file).
   */
  firstYear: 2017,
  lastYear: 2025,
  /** robots.txt Crawl-delay 1; we keep 1.5 seconds between requests. */
  pauseMs: 1500,
  sourceId: (y: number) => `payroll-sf-controller-${y}`,
  totalsSourceId: "payroll-sf-controller-totals",
  pageSourceId: "payroll-sf-controller-page",
} as const;

/**
 * Employment types as the file writes them. Temporary: the three temporary kinds. "Other" holds
 * board and commission members paid per meeting, elected officials and Superior Court judges'
 * City-paid rows: an appointment of its own kind, counted as "intermittent and other".
 */
export const SF_EMPLOYMENT_TYPES: Readonly<
  Record<string, { schedule: "full_time" | "other"; temporary: boolean }>
> = {
  "Permanent Civil Service": { schedule: "full_time", temporary: false },
  "Permanent Exempt": { schedule: "full_time", temporary: false },
  "Temporary Provisional": { schedule: "full_time", temporary: true },
  "Temporary Civil Service": { schedule: "full_time", temporary: true },
  "Temporary Exempt": { schedule: "other", temporary: true },
  Other: { schedule: "other", temporary: false },
};

/** Columns read from each year's file (found by header name). */
export const SF_COLUMNS = [
  "person",
  "next_paid",
  "next_same",
  "organization_group_code",
  "organization_group",
  "department_code",
  "department",
  "job_family_code",
  "job_family",
  "job_code",
  "job",
  "employment_type",
  "salaries",
  "overtime",
  "other_salaries",
  "total_salary",
  "hours",
] as const;

const resource = (format: "csv" | "json", query: string) =>
  `${SF.host}/resource/${SF.dataset}.${format}?${new URLSearchParams({ $query: query }).toString().replace(/\+/g, "%20")}`;

const paidIn = (y: number) => `case(year = '${y}' AND salaries > 0, 1, true, 0)`;

/**
 * One calendar year's rows, without names. Everything that needs the name is done on the portal,
 * in a first query over the year and the next one: the person key (the smallest Socrata row
 * identifier among the two years' rows with the same employee_identifier), whether the person was
 * paid salaries in the next year (`next_paid`), and whether they were paid salaries the next year
 * in the same department and job (`next_same`). The second query (SoQL `|>`) keeps the year's own
 * rows and no name. Ordered by row identifier, so a rerun gets the same bytes.
 */
export const rowsQuery = (y: number) =>
  [
    `SELECT :id AS rid, year, min(:id) OVER (PARTITION BY employee_identifier) AS person`,
    `max(${paidIn(y + 1)}) OVER (PARTITION BY employee_identifier) AS next_paid`,
    `max(${paidIn(y + 1)}) OVER (PARTITION BY employee_identifier, department_code, job_code) AS next_same`,
    "organization_group_code, organization_group, department_code, department",
    "job_family_code, job_family, job_code, job, employment_type",
    "salaries, overtime, other_salaries, total_salary, hours",
  ].join(", ") +
  ` WHERE year_type = 'Calendar' AND year IN ('${y}', '${y + 1}') |> SELECT ` +
  SF_COLUMNS.join(", ") +
  ` WHERE year = '${y}' ORDER BY rid LIMIT 500000`;
export const rowsUrl = (y: number) => resource("csv", rowsQuery(y));

/** The portal's own sums by calendar year, for the source_total check and the row counts. */
export const totalsQuery =
  "SELECT year, count(*) AS rows, sum(salaries) AS salaries, sum(overtime) AS overtime, sum(other_salaries) AS other, sum(total_salary) AS total WHERE year_type = 'Calendar' GROUP BY year ORDER BY year LIMIT 100";
export const totalsUrl = resource("json", totalsQuery);

/**
 * What the file includes and leaves out, from the Controller's description, the file's own list of
 * departments and Census's list of governments.
 */
export const SF_COVERAGE = {
  includes: [
    'Everyone the City and County of San Francisco pays, in the Controller\'s words "City employees": every department of the consolidated city and county, the city ones (Police, Fire, the Municipal Transportation Agency, the Airport, the Public Utilities Commission, the Port) and the county ones (Public Health with its two hospitals, the Sheriff, Human Services, the District Attorney, the Public Defender, Adult and Juvenile Probation, the Assessor-Recorder and Elections).',
    'Permanent and temporary employees, including as-needed workers, and board and commission members, elected officials and others the file lists as "Other", each with the year\'s salaries, overtime and other salaries.',
    'Superior Court staff paid through the City\'s payroll, listed as the department "Superior Court".',
  ],
  excludes: [
    "The San Francisco Unified School District and City College of San Francisco, which are governments of their own with their own payrolls.",
    "Benefits: the City's retirement, health and dental and other benefit costs are in the file but aren't wages, so they aren't counted here.",
    "Raises during the year and pay rates: the file gives what was paid, not what each job pays.",
  ],
};

export const SF_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in the City's file, so the site can't show how old the workforce is or how many are near retirement.",
  },
  {
    topic: "benefits" as const,
    text: "The file has the City's retirement, health and dental and other benefit costs for each employee, but they aren't shown: health and dental are averaged across employees rather than each person's own, and they come on top of wages.",
  },
  {
    topic: "hours" as const,
    text: "The file has the hours each employee was paid for in the year, but they aren't shown: they mix regular and overtime hours, so they can't tell full-time from part-time work.",
  },
  {
    topic: "demographics" as const,
    text: "The file doesn't say employees' sex, race or ethnicity.",
  },
  {
    topic: "other" as const,
    text: "The file has no pay rate, annual salary or hire date, so full-time salaries and years of service can't be shown; the figures are what each person was actually paid in the year. It has no employee ID either: a person's rows are tied together by name on the City's portal, so two employees with the same name count as one.",
  },
];

export const SF_DEFINITIONS = {
  headcount:
    "Employees are the people on the City's payroll on December 31: those paid in the year who were paid salaries again the next year (the file has no active flag or end date, but a person keeps the same name from year to year). For 2025, the next year is the part of 2026 the file holds, January to about July. Each person is counted once, in the department and job they also held the next year, or else their best-paid one; a permanent appointment comes before a temporary as-needed one.",
  salary:
    "The file gives no pay rate or annual salary, so full-time salaries aren't shown. Wages paid in the year (below) are what each person actually received, which for someone who joined, left or was on unpaid leave during the year is less than a year's pay.",
  wages:
    "Wages are what the City paid in the calendar year: salaries (regular pay, including paid leave), overtime (work beyond 40 hours a week) and other salaries (premium pay, incentive pay and one-time payments such as payouts of unused vacation). Adjustments for earlier periods can make a figure negative. Benefits are not wages and are left out.",
  tenure: "The file has no hire date, so years since hire can't be shown.",
};

/**
 * Payroll headcount / Census ASPEP city-government employees. Observed 0.95 to 1.02 for 2017 to
 * 2025 (run.ts prints the ratios).
 */
export const SF_ASPEP_BAND = {
  min: 0.9,
  max: 1.08,
  justification:
    "San Francisco is a consolidated city and county, and Census files it as one city government, so its count covers the county's work too: the public hospitals, the Sheriff, human services, the District Attorney and the Public Defender, all on the City's payroll and all in this file. The two counts therefore cover the same government and come out close: the file counts the people paid in the year who were paid again the next year, as-needed temporary workers and board and commission members included, while Census counts everyone paid in one March pay period, and the file also holds Superior Court staff paid through the City, whom Census may count with the State. The San Francisco Unified School District and City College are separate governments in both. Census estimated almost all of San Francisco's full-time count in 2024 and 2025 for want of a survey response, so those two years compare with an estimate.",
};

/**
 * Annual wages / Census's one-month March payroll. Observed 13.6 to 18.4 for 2017 to 2025, which
 * follows Census's March figure rather than the file (see the justification and run.ts's notes).
 */
export const SF_WAGE_BAND = {
  min: 12.5,
  max: 19.5,
  justification:
    "A year is about 12 months of pay for the same people. The file's year adds everyone paid during it, including people who left, and its overtime, premium and one-time pay, and Census's March payroll for San Francisco moves from year to year far more than the file's wages do (it fell by more than a fifth from March 2017 to March 2018 while the file's wages rose), so the ratio has run from 13.6 to 18.4.",
};

export const SF_TERMS =
  "Open Data Commons Public Domain Dedication and License (PDDL) 1.0 (http://opendatacommons.org/licenses/pddl/1.0/), as the dataset's license field says; attribution given by the publisher: SF Controller's Office (http://openbook.sfgov.org). DataSF's Terms of Use (https://www.sf.gov/reports--april-2017--datasf-terms-use, dated April 21, 2017) say downloading or using the data is acceptance and require the user to indemnify and defend the City, with exclusive venue in the Northern District of California; they were accepted by the site owner on December 15, 2026 (docs/data-terms.md). Nothing was clicked or submitted on the portal.";
