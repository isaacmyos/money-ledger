// Austin's Workforce layer: Austin Human Resources' "City of Austin Workforce Demographics" on the
// City's open-data portal (data.austintexas.gov, Socrata dataset fxtq-ff2c). It is already
// aggregated: each row is a count of employees (EMPLOYEE COUNT) by fiscal year, department,
// position title, staffing level, employee class, ethnicity, gender and age group. There is no pay
// in it at all (no wages, rates or overtime), no hire date, no full- or part-time field, no
// appointment type and no names or employee IDs. So this layer is a headcount by department and
// job title, year by year; every pay and tenure field is declared absent (run.ts `fields`).
//
// Read on December 15, 2026, from the dataset's metadata (/api/views/fxtq-ff2c.json) and the
// portal's own sums (SoQL, below):
// - Description: "Note: Data current as of June 14, 2025. This dataset represents data beginning
//   from 2010 to June 14, 2025. The values represent the entire City of Austin workforce."
//   Owner: Austin Human Resources. Update frequency: "Historical (Not Updated)"; time range
//   "2010 - 2025". License: Public Domain. Attribution: "City of Austin, Texas -
//   data.austintexas.gov".
// - Columns: hr_f_year_id (FISCAL YEAR), department_desc, position_title_desc,
//   staffing_level_desc (Worker, Supervisor, Manager, Executive, Council Appointed),
//   employee_ethnicity_desc, employee_gender, employee_count, average_age, age_group,
//   employee_class and employee_class_id (Standard/Exempt, Standard/Non-Exempt, Police/Non-Exempt,
//   Fire Kelly, EMS42/Non-Exempt, Police Cadet, Executives/1, City Councilmembers and so on: pay
//   and hours classes, none of them temporary). We ask only for year, department, title, staffing
//   level and class, summed on the portal; ethnicity, gender and age are never requested, so the
//   small cells they make never leave the portal.
// - The City doesn't say on which day each fiscal year's count is taken. The counts behave like
//   one day's roster late in the year, not everyone employed during it: exactly 6 Councilmembers
//   in fiscal 2010 to 2014 and 10 from fiscal 2015 (the ten-district council took office in
//   January 2015), and 10 every year since, through elections that replaced members; one Mayor and
//   at most one City Manager, Police, Fire and EMS Chief a year, and none at all in a few years
//   (City Manager fiscal 2017, Fire Chief fiscal 2018, EMS Chief fiscal 2021), as when a post is
//   vacant on the day counted. The day isn't published, so the file declares it unstated
//   (`fields.headcount.stated: false`, `AUS_DATE_NOTE`); the year's last day is kept only as the
//   schema's internal headcount date and is never shown;
//   fiscal 2025's is June 14, 2025, as the description says, so fiscal 2025 is held back.
//
// robots.txt (data.austintexas.gov, December 15, 2026): one "*" group (Crawl-delay 1) disallowing
// browse, catalog, OData, login and tile paths, not /resource/ or /api/views/; no group names
// EveryTaxDollarBot or any of Claude's agents (ClaudeBot, Claude-User, Claude-SearchBot,
// Claude-Web, anthropic-ai). The SODA endpoint answers directly: no login, form, banner or terms to
// click. We wait 1.5 seconds between requests.
//
// Terms: the City of Austin Open Data Terms of Use (https://data.austintexas.gov/stories/s/ranj-cccq,
// read December 15, 2026): datasets are public domain unless the metadata says otherwise; "By using
// data made available through City of Austin Open Data Portal ... the user agrees to all the
// conditions"; no re-identification; a request for credit to the City and the source department.
// No indemnity, venue or law clause (class A in docs/data-terms.md). The Socrata platform's own
// terms (Tyler Technologies, class B) were accepted by the site owner on December 15, 2026, with
// every class-B term.

export const AUS = {
  code: "austin",
  placeId: "4805000",
  name: "Austin",
  publisher: "Austin Human Resources",
  host: "https://data.austintexas.gov",
  dataset: "fxtq-ff2c",
  page: "https://data.austintexas.gov/d/fxtq-ff2c",
  termsPage: "https://data.austintexas.gov/stories/s/ranj-cccq",
  /** The years published (fiscal, October to September). */
  firstYear: 2010,
  lastYear: 2024,
  /** In the file but held back: its count is of June 14, 2025, before the year's end. */
  heldBack: [2025] as readonly number[],
  /** robots.txt Crawl-delay 1; we wait a little longer. */
  pauseMs: 1500,
  rowsSourceId: "payroll-austin-counts",
  totalsSourceId: "payroll-austin-totals",
  pageSourceId: "payroll-austin-page",
} as const;

export const AUS_YEARS: readonly number[] = Array.from(
  { length: AUS.lastYear - AUS.firstYear + 1 },
  (_, i) => AUS.firstYear + i,
);

const resource = (format: "csv" | "json", query: string) =>
  `${AUS.host}/resource/${AUS.dataset}.${format}?${new URLSearchParams({ $query: query }).toString().replace(/\+/g, "%20")}`;

/** The columns the counts file holds (read.ts finds them by name and refuses any other). */
export const ROW_COLUMNS = ["year", "department", "title", "level", "class", "n", "rows"] as const;

/**
 * Every fiscal year's employees summed on the portal by department, position title, staffing level
 * and employee class: counts only. Ethnicity, gender and age are left on the portal. Ordered, so a
 * rerun gets the same bytes.
 */
export const rowsQuery =
  "SELECT hr_f_year_id AS year, department_desc AS department, position_title_desc AS title, staffing_level_desc AS level, employee_class AS class, sum(employee_count::number) AS n, count(*) AS rows GROUP BY hr_f_year_id, department_desc, position_title_desc, staffing_level_desc, employee_class ORDER BY hr_f_year_id, department_desc, position_title_desc, staffing_level_desc, employee_class LIMIT 200000";
export const rowsUrl = resource("csv", rowsQuery);

/** The portal's own figures for each year: rows, employees, departments and titles. */
export const totalsQuery =
  "SELECT hr_f_year_id AS year, count(*) AS rows, sum(employee_count::number) AS n, count(DISTINCT department_desc) AS departments, count(DISTINCT position_title_desc) AS titles, sum(case(department_desc IS NULL, 1, true, 0)) AS nodept, sum(case(position_title_desc IS NULL, 1, true, 0)) AS notitle GROUP BY hr_f_year_id ORDER BY hr_f_year_id";
export const totalsUrl = resource("json", totalsQuery);

/**
 * The departments that are the City's utilities, with the Census functions Census files them
 * under (Census counts both inside the City government: data/workforce/4805000.json).
 */
export const AUS_UTILITIES = {
  energy: { department: "Austin Energy", census: ["electric_power"] },
  water: { department: "Austin Water", census: ["water_supply", "sewerage"] },
} as const;

/** The day each year's count is taken as, and why, in words (run.ts notes and definitions). */
export const AUS_DATE_NOTE =
  "The City doesn't say on which day each fiscal year's count is taken. The counts behave like one day's roster late in the year rather than everyone employed during it: the file has exactly 6 Councilmembers in fiscal 2010 to 2014 and 10 from fiscal 2015 (the ten-district council took office in January 2015), 10 every year since through elections that replaced members, one Mayor a year, and in a few years no City Manager (fiscal 2017), Fire Chief (fiscal 2018) or EMS Chief (fiscal 2021) at all, as when a post is vacant on the day counted. The site says only that it is one count a year and doesn't give a day.";

export const AUS_COVERAGE = {
  includes: [
    "The City of Austin's employees by department and position title, in Austin Human Resources' words \"the entire City of Austin workforce\": every department, Austin Energy and Austin Water included, with the Police, Fire and Emergency Medical Services departments, the Mayor and Council and the Council-appointed officers.",
    "Each employee once, on one day of each fiscal year (October to September): the City's employee classes are regular ones (standard, police, fire, EMS, executive, cadet and Council classes).",
  ],
  excludes: [
    "Pay of any kind: the file has no salaries, pay rates, wages, overtime or benefits.",
    "Temporary and seasonal workers: the file's employee classes have none, which fits Census counting far more people in parks and recreation than the City's Parks and Recreation Department has in the file.",
    "Contractors, and governments apart from the City (Travis County, the Austin Independent School District, Capital Metro, Austin Community College).",
  ],
};

export const AUS_GAPS = [
  {
    topic: "benefits" as const,
    text: "The file has no pay at all, so neither wages nor benefits can be shown; Census's survey below gives the City's March payroll.",
  },
  {
    topic: "hours" as const,
    text: "The file doesn't give hours worked or a full- or part-time field.",
  },
  {
    topic: "other" as const,
    text: "The file is a count of employees by department and position title: no pay rate, salary, wages, overtime, hire date or appointment type, so salaries, pay, years of service and temporary appointments can't be shown. It gives no day for each year's count either (see the notes).",
  },
];

export const AUS_DEFINITIONS = {
  headcount: `Employees are the City's own count of its workforce for each fiscal year (October to September), summed from the file's employee counts by department and position title; each employee is counted once, in the department and title the City gives. ${AUS_DATE_NOTE}`,
  salary:
    "The file gives no pay rate or salary, so salaries aren't shown. Census's survey, below, gives the City's March payroll.",
  wages:
    "The file gives no wages: it counts employees only. Census's survey, below, gives the City's one-month March payroll.",
  tenure: "The file gives no hire date, so years of service aren't shown.",
};

/**
 * Employees in the file / Census ASPEP city government employees (full- and part-time). run.ts
 * prints the ratios; observed 0.80 (2020) to 0.91 (2017) for 2012 to 2024.
 */
export const AUS_ASPEP_BAND = {
  min: 0.76,
  max: 0.95,
  justification:
    "Census counts everyone on the City's payroll for one March pay period, part-time and temporary workers included, while the file counts the City's employees in its regular employee classes on one day late in the fiscal year. Census files Austin Energy and Austin Water inside the City government, as the file does; Austin Energy's count in the file is 0.90 to 0.97 times Census's electric power line every year. The largest shortfall is in parks and recreation, where Census counts nearly three times as many people as the City's Parks and Recreation Department has in the file, fitting the seasonal and part-time staff the file's employee classes leave out.",
};

export const AUS_ATTRIBUTION =
  "City of Austin, Texas - data.austintexas.gov; Austin Human Resources";

export const AUS_TERMS = `License: Public Domain (the dataset's own license). The City of Austin Open Data Terms of Use (${AUS.termsPage}) put the portal's datasets in the public domain unless their metadata says otherwise, say that "By using data made available through City of Austin Open Data Portal ... the user agrees to all the conditions stated", forbid re-identifying the data, and ask for credit to the City and to the department that is the data's source (${AUS_ATTRIBUTION}). No indemnity, venue or law clause (class A in docs/data-terms.md). The Socrata platform's terms (Tyler Technologies, class B) were accepted by the site owner on December 15, 2026, with every class-B term. Nothing was clicked or submitted on the portal.`;
