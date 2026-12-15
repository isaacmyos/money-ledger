// Massachusetts's payroll: the Office of the Comptroller publishes "Commonwealth Of Massachusetts
// Payroll v4" (dataset 9ttk-7vz6) on CTHRU, its transparency platform (cthru.data.socrata.com, the
// data behind cthrupayroll.mass.gov): one row per employee, department and position for each
// calendar year from 2010, with the position type (full or part time, employee or contractor), the
// annual rate, the end of the last pay period the row was paid for in the year, and the year's base,
// overtime, leave buyback and other pay. Each row carries a name and a trans_no, "a number uniquely
// created by CTHRU to identify individual employees" (CTHRU Glossary); we read trans_no as the
// person key and never request a name column (see `rowsQuery`).
//
// Checked on December 15, 2026, with the project's User-Agent: cthru.data.socrata.com's robots.txt
// has a single "*" group (Crawl-delay: 1) that disallows browse, catalog, login, OData and tile
// paths, not /resource/ or /api/views/; no group names our agent or any of Claude's. The SODA
// endpoint (/resource/9ttk-7vz6) answers directly: no login, form, banner or terms to click. The
// dataset has no license (its license field is empty). The Comptroller's CTHRU page
// (macomptroller.org/cthru, robots.txt: "*" disallows only WordPress system paths) and its CTHRU
// Glossary (macomptroller.org/cthru-glossary) are the publisher's own descriptions quoted below.
export const MA = {
  code: "ma",
  placeId: "25",
  name: "Massachusetts",
  publisher: "Massachusetts Office of the Comptroller (CTHRU)",
  host: "https://cthru.data.socrata.com",
  dataset: "9ttk-7vz6",
  page: "https://cthru.data.socrata.com/d/9ttk-7vz6",
  glossary: "https://www.macomptroller.org/cthru-glossary/",
  /** Calendar years published. 2009 is a part year (the dataset starts late in 2009). */
  firstYear: 2010,
  lastYear: 2025,
  /**
   * Years held back (see MA_HELD_BACK). 2017: the MBTA's payroll joined partway through the year.
   * 2024: the dataset's 2024 rows lost their negative amounts and most contractors' position types.
   */
  heldBack: [2017, 2024] as readonly number[],
  /** robots.txt: Crawl-delay 1; we wait a little longer. */
  pauseMs: 1500,
  sourceId: (y: number) => `payroll-ma-cthru-${y}`,
  totalsSourceId: "payroll-ma-cthru-totals",
  agenciesSourceId: "payroll-ma-cthru-departments",
  pageSourceId: "payroll-ma-cthru-page",
} as const;

/** The calendar years read and published. */
export const MA_YEARS: readonly number[] = Array.from(
  { length: MA.lastYear - MA.firstYear + 1 },
  (_, i) => MA.firstYear + i,
).filter((y) => !MA.heldBack.includes(y));

const resource = (format: "csv" | "json", query: string) =>
  `${MA.host}/resource/${MA.dataset}.${format}?${new URLSearchParams({ $query: query }).toString().replace(/\+/g, "%20")}`;

/** A date column as yyyymmdd, so the file holds a plain number. */
const ymd = (c: string) =>
  `date_extract_y(${c})*10000 + date_extract_m(${c})*100 + date_extract_d(${c})`;

/**
 * One calendar year's rows, without names. trans_no is CTHRU's own employee number (the person
 * key: it stays in memory and in the gitignored cache). The department name comes back only when
 * a row has no department code; the names are in the departments file. Ordered by row identifier,
 * so a rerun gets the same bytes.
 */
export const rowsQuery = (year: number) =>
  [
    "SELECT trans_no, department_code",
    "case(department_code IS NULL, department_division, true, '') AS department_if_no_code",
    "position_title, position_type",
    `${ymd("service_end_date")} AS service_end`,
    "annual_rate, pay_base_actual, pay_overtime_actual, pay_buyout_actual, pay_other_actual, pay_total_actual",
  ].join(", ") + ` WHERE year = ${year} ORDER BY :id LIMIT 1000000`;
export const rowsUrl = (year: number) => resource("csv", rowsQuery(year));

/** The portal's own sums by year: rows, employees and every pay column. */
export const totalsQuery =
  "SELECT year, count(*) AS rows, count(distinct trans_no) AS employees, sum(pay_base_actual) AS base, sum(pay_overtime_actual) AS overtime, sum(pay_buyout_actual) AS buyout, sum(pay_other_actual) AS other, sum(a07) AS shift, sum(a14) AS stipends, sum(pay_total_actual) AS total GROUP BY year ORDER BY year LIMIT 100";
export const totalsUrl = resource("json", totalsQuery);

/** Every department code and the names the file gives it, with the last year each pair appears. */
export const departmentsQuery =
  "SELECT department_code, department_division, max(year) AS last_year, count(*) AS rows GROUP BY department_code, department_division ORDER BY department_code, department_division LIMIT 5000";
export const departmentsUrl = resource("json", departmentsQuery);

/** Position types to schedules; contractors are counted as temporary (see MA_DEFINITIONS). */
export const MA_POSITION_TYPES: Readonly<
  Record<string, { schedule: "full_time" | "part_time"; contractor: boolean }>
> = {
  "Full Time Employee": { schedule: "full_time", contractor: false },
  "Part Time Employee": { schedule: "part_time", contractor: false },
  "Full Time Contractor": { schedule: "full_time", contractor: true },
  "Part Time Contractor": { schedule: "part_time", contractor: true },
};

/**
 * What the file includes and leaves out. The includes are the Comptroller's own description of
 * CTHRU's Statewide Payroll (macomptroller.org/cthru, read December 15, 2026) plus what the file's
 * own department codes show; the excludes are the same page's Quasi-Governmental Payroll entry and
 * the agencies that dataset (tc5d-8ckm) lists.
 */
export const MA_COVERAGE = {
  includes: [
    'In the Comptroller\'s words, "payroll for all permanent, temporary, and contract employees" of "the Legislative, Judicial, and Executive Departments, as well as for the Independent Agencies and the Constitutional Offices".',
    "The University of Massachusetts, the state universities and the community colleges, the sheriffs' departments and the district attorneys, all on the Commonwealth's payroll.",
    "The Massachusetts Bay Transportation Authority (MBTA) from 2018 on: it moved onto the Commonwealth's payroll during 2017, and before that published its payroll with the quasi-governmental authorities.",
  ],
  excludes: [
    "Quasi-governmental authorities that run their own payrolls, such as Massport, the Massachusetts Convention Center Authority and the Massachusetts Housing Finance Agency; the Comptroller lists those that choose to take part in a separate Quasi-Governmental Payroll.",
    "Cities, towns and school districts, which pay their own employees.",
  ],
};

export const MA_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in the Commonwealth's file, so the site can't show how old the workforce is or how many are near retirement.",
  },
  {
    topic: "benefits" as const,
    text: "Benefits aren't in the payroll file: health insurance, pension contributions and other employer costs come on top of wages.",
  },
  {
    topic: "hours" as const,
    text: "Hours worked aren't published; the position type (full time or part time) is the only measure of schedule.",
  },
  {
    topic: "demographics" as const,
    text: "The file doesn't say employees' sex, race or ethnicity.",
  },
  {
    topic: "other" as const,
    text: "The file has no hire date, so years of service can't be shown, and no level between department and job title. It has no flag for who was employed at the end of the year either: that is worked out from who was paid for the year's last pay period.",
  },
];

export const MA_DEFINITIONS = {
  headcount:
    "Employees are the people on the Commonwealth's payroll at the end of the year: everyone paid for the year's last regular pay period (the last one paid within the calendar year, ending in December), as each row's service end date shows, counted once. People who left during the year, and people not paid that period, such as students and adjunct faculty between terms or staff on unpaid leave, aren't counted. Someone with two positions is counted in the full-time one, or the one with the higher annual rate.",
  salary:
    "Full-time salary is the annual rate of each full-time employee's position at the end of the year; for employees, CTHRU's annual rate is the annual salary. Contractors are left out: the Comptroller says a contractor's annual rate is projected earnings, based on the hourly rate, for the calendar year.",
  wages:
    "Wages are what the Commonwealth paid in the calendar year, by pay date: base pay (regular wages and retroactive payments; a contractor's year-to-date earnings), overtime, and other pay. Other pay is leave buyback (unused vacation, compensatory time and, for some retirees, sick time paid out on leaving state service), standby pay, shift differentials, roll call pay, police details, stipends, bonuses and awards. Corrections can make a figure negative.",
  tenure: "Years since hire can't be shown: the Commonwealth's payroll file has no hire dates.",
};

/**
 * Payroll headcount / Census ASPEP state-government employees: 0.79 to 0.90 for 2012 to 2025 (run.ts
 * prints them). Both count the University of Massachusetts, the state universities and community
 * colleges, and from 2017 the MBTA. Census counts everyone paid in the March pay period, including
 * about 29,000 part-time higher-education workers in March 2025 (students, adjunct faculty), many
 * of whom aren't paid in the year's last pay period; its state government also includes Massport
 * and the Massachusetts Water Resources Authority (its air transportation, ports, water and
 * sewerage lines, about 2,400 people in March 2025), which run their own payrolls. The low years
 * (2015, 2020) are those whose last pay period ends late in December, after the fall term; the high
 * one (2021) is a year when Census's higher-education count fell.
 */
export const MA_ASPEP_BAND = {
  min: 0.75,
  max: 0.95,
  justification:
    "Census and the Comptroller's payroll cover nearly the same government: both include the University of Massachusetts, the state universities and the community colleges, and from 2017 the MBTA. Census also counts Massport and the Massachusetts Water Resources Authority, which run their own payrolls, and everyone paid in March, including the students and adjunct faculty who aren't paid for the year's last pay period in December. So the people on the payroll at the end of the year come to about five-sixths of Census's March count (0.79 to 0.90 for 2012 to 2025), while the people paid at any time in the year come to about the whole of it.",
};

/** Annual wages / Census's one-month March payroll: 11.76 to 12.72 for 2012 to 2025 (run.ts). */
export const MA_WAGE_BAND = {
  min: 11.0,
  max: 13.5,
  justification:
    "A year is about 12 months of pay, and the payroll covers nearly the same government as Census, so the year's wages come to about 12 times Census's March payroll (11.8 to 12.7 for 2012 to 2025). The authorities Census counts and the file leaves out are small, and the year's overtime, leave buyback and bonuses, which a single March pay period mostly misses, make up the difference; 2022, with $261 million of stipends, bonuses and awards, is the highest.",
};

export const MA_TERMS =
  "Public record of the Commonwealth of Massachusetts, published by the Office of the Comptroller on CTHRU; the dataset carries no license, and its portal shows no terms, banner or click-through.";
