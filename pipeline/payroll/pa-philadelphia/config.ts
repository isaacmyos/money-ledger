// Philadelphia's payroll: the City of Philadelphia publishes "City Employee Earnings" on
// OpenDataPhilly (opendataphilly.org/datasets/city-employee-earnings/), served from the Carto table
// `employee_earnings` on phl.carto.com: one row per employee and calendar quarter from the second
// quarter of 2019 (the OnePhilly payroll system), with department, title, base salary and salary
// type, and the quarter's base, overtime, longevity, post-separation and miscellaneous gross pay.
// The rows carry names; we never download a name (see `rowsQuery`).
//
// Checked on December 15, 2026, with the project's User-Agent: phl.carto.com's robots.txt disallows
// /api/ only for Googlebot, Slurp, Yandex, msnbot and baiduspider; it has no "*" group and no group
// naming our agent or any of Claude's. opendataphilly.org's robots.txt has "User-agent: *" with an
// empty Disallow. www.phila.gov and metadata.phila.gov answer /robots.txt with 404. The Carto SQL API
// (/api/v2/sql) answers directly: no login, form, banner or terms to click.
//
// Terms: the dataset page carries the City's "TERMS OF USE" (browsing City data is acceptance; the
// user holds the City harmless) and the "City of Philadelphia License". The site's owner accepted
// them on December 15, 2026 (docs/data-terms.md, owner decision; docs/payroll-requests.md, lead
// ruling on request 11). Nothing was clicked or submitted.
export const PHL = {
  code: "philadelphia",
  placeId: "4260000",
  name: "Philadelphia",
  publisher: "City of Philadelphia",
  host: "https://phl.carto.com",
  table: "employee_earnings",
  page: "https://opendataphilly.org/datasets/city-employee-earnings/",
  rawDir: "data/raw/payroll/philadelphia",
  /**
   * Calendar years published: the file starts in the second quarter of 2019 and 2026 is unfinished
   * (third quarter at the time of reading), so 2020 to 2025 are the whole years. 2023 is held back
   * (see `PHL_HELD_BACK`).
   */
  firstYear: 2020,
  lastYear: 2025,
  /** No Crawl-delay in robots.txt; a polite pause between queries. */
  pauseMs: 1500,
  sourceId: (y: number) => `payroll-philadelphia-${y}`,
  totalsSourceId: "payroll-philadelphia-totals",
  agenciesSourceId: "payroll-philadelphia-departments",
  pageSourceId: "payroll-philadelphia-page",
} as const;

/**
 * Years in the range that are not published, and why (the notes give the figures). 2023's first
 * two quarters hold about a third and a half of a normal quarter's base pay in every department,
 * with a normal number of rows: the City doesn't say why, so the year is held back
 * (docs/agents/payroll-place.md, "Hold back a year whose totals jump").
 */
export const PHL_HELD_BACK: ReadonlySet<number> = new Set([2023]);

export const phlYears = (): number[] => {
  const out: number[] = [];
  for (let y = PHL.firstYear; y <= PHL.lastYear; y++) if (!PHL_HELD_BACK.has(y)) out.push(y);
  return out;
};

/** The quarter whose rows give the headcount and the year's last pay rates. */
export const PHL_LAST_QUARTER = 4;

/**
 * Salary type to schedule. The file has no full- or part-time field. The City says a blank base
 * salary means "part-time, temporary, or seasonal employees paid by the hour" (dataset page); those
 * rows are "Non-Salaried". One or two rows a year have no salary type and no base salary; by the
 * City's description they too are paid by the hour. Salaried positions are full-time, except the
 * titles below.
 */
export const PHL_SALARY_TYPES = new Set(["Salaried", "Non-Salaried", ""]);

/**
 * Salaried titles that are part-time: school crossing guards, salaried at about $15,000 a year for
 * a few hours each school day (779 paid in the fourth quarter of 2025, close to the 837 part-time
 * police employees other than officers in Census's March 2025 count).
 */
export const PHL_PART_TIME_TITLES = new Set(["School Crossing Guard", "Crossing Guard Supervisor"]);

/** Titles that name a temporary or seasonal appointment. */
export const PHL_TEMPORARY_TITLE = /\b(seasonal|temporary)\b/i;

/**
 * Department rows filed under another department's number. The Division of Aviation was part of
 * Commerce (department 42) until the second quarter of 2023 and the Department of Aviation
 * (department 92) from the third quarter, with the same staff (614 rows in the second quarter of
 * 2023, 649 in the third), so its earlier rows are counted with department 92.
 */
export const PHL_DEPARTMENT_ALIASES: Readonly<Record<string, string>> = {
  "COM Commerce - Division of Aviation": "92",
};

/**
 * A quarter's base pay above this is not a quarter's pay (the largest base salary in the file is
 * under $500,000 a year). Such a row, whose miscellaneous pay is a negative of nearly the same size,
 * is an entry and its reversal: the two are netted into base pay (see read.ts and the notes).
 */
export const PHL_IMPLAUSIBLE_QUARTER = 1_000_000;

const sqlUrl = (format: "csv" | "json", query: string) =>
  `${PHL.host}/api/v2/sql?${new URLSearchParams({ format, q: query }).toString().replace(/\+/g, "%20")}`;

/**
 * One calendar year's rows, without names. The person key is computed on Carto: the smallest Carto
 * row id among the year's rows with the same `public_id`, the file's own number for a person, which
 * is unique within every quarter and keeps its value from quarter to quarter and year to year. Only
 * that opaque row id comes back; neither the names nor the public id leave the portal, and a person
 * can't be followed from one year to the next. Ordered by row id, so a rerun gets the same bytes.
 */
export const rowsQuery = (y: number) =>
  [
    "SELECT CASE WHEN public_id IS NULL THEN cartodb_id ELSE min(cartodb_id) OVER (PARTITION BY public_id) END AS person",
    "quarter, department_number, department_name, title, salary_type, base_salary",
    "base_gross_pay_qtd, overtime_gross_pay_qtd, longevity_gross_pay_qtd, post_separation_gross_pay_qtd, miscellaneous_gross_pay_qtd",
  ].join(", ") + ` FROM ${PHL.table} WHERE calendar_year = '${y}' ORDER BY cartodb_id`;
export const rowsUrl = (y: number) => sqlUrl("csv", rowsQuery(y));

/** The portal's own sums by year and quarter, for the source_total check and the notes. */
export const totalsQuery = `SELECT calendar_year, quarter, count(*) AS rows, sum(CASE WHEN base_gross_pay_qtd > 0 THEN 1 ELSE 0 END) AS paid_base, sum(base_gross_pay_qtd) AS base, sum(overtime_gross_pay_qtd) AS overtime, sum(longevity_gross_pay_qtd) AS longevity, sum(post_separation_gross_pay_qtd) AS post_separation, sum(miscellaneous_gross_pay_qtd) AS miscellaneous FROM ${PHL.table} GROUP BY calendar_year, quarter ORDER BY calendar_year, quarter`;
export const totalsUrl = sqlUrl("csv", totalsQuery);

/** Every department number and name the file uses, with the last year each pair appears. */
export const departmentsQuery = `SELECT department_number, department_name, max(calendar_year) AS last_year, count(*) AS rows FROM ${PHL.table} GROUP BY department_number, department_name ORDER BY department_number, department_name`;
export const departmentsUrl = sqlUrl("csv", departmentsQuery);

/**
 * What the file includes and leaves out. The includes are the City's dataset description on
 * OpenDataPhilly (read December 15, 2026); the excludes are what the file's own list of departments
 * shows, set against Census's survey of the City government (data/workforce/4260000.json).
 */
export const PHL_COVERAGE = {
  includes: [
    "In the City's words, \"Earnings for all City employees, including elected officials and Court staff\": the Mayor's departments, City Council, the row offices (the Controller, the District Attorney, the Sheriff, the City Commissioners and the Register of Wills), the boards and commissions, and the staff of the First Judicial District, Philadelphia's courts.",
    "Salaried employees, and part-time, temporary and seasonal employees paid by the hour, each with the quarter's base, overtime, longevity, post-separation and miscellaneous pay.",
  ],
  excludes: [
    "Philadelphia Gas Works, which the City owns but which runs its own payroll: the file has no Gas Works department, though Census counts its staff (about 1,600 people) as City employees.",
    "Separate governments: the School District of Philadelphia, the Philadelphia Housing Authority, SEPTA and the Community College of Philadelphia.",
    "Pay rates of employees paid by the hour: the City leaves their base salary blank.",
  ],
};

export const PHL_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in the City's file, so the site can't show how old the workforce is or how many are near retirement.",
  },
  {
    topic: "benefits" as const,
    text: "Benefits aren't in the payroll file: health insurance, the City's pension contributions and other employer costs come on top of wages.",
  },
  {
    topic: "hours" as const,
    text: "The file has no hours, so overtime can't be shown as hours worked, and hourly employees' pay can't be turned into a yearly rate.",
  },
  {
    topic: "demographics" as const,
    text: "The file doesn't say employees' sex, race or ethnicity.",
  },
  {
    topic: "other" as const,
    text: "The file has no hire date, so years of service can't be shown, and no full- or part-time field: salaried positions are counted as full-time (school crossing guards as part-time) and positions paid by the hour as other.",
  },
];

export const PHL_DEFINITIONS = {
  headcount:
    "Employees are the people paid base pay in the year's fourth quarter (October to December), each counted once, in that quarter's department and title. The file's termination dates stop after the third quarter of 2022, so who was still employed on December 31 can't be told apart: people who left during the fourth quarter are counted, and people on unpaid leave all quarter are not.",
  salary:
    "Full-time salary is the base salary of each salaried, full-time position in the fourth quarter, the year's last rate. Hourly employees have no base salary in the file, and school crossing guards are counted as part-time, so neither is in full-time salaries.",
  wages:
    "Wages are what the City paid in the calendar year, the four quarters added up: base pay (regular), overtime, and other pay, which is longevity pay, post-separation pay (such as leave paid out to people who left) and miscellaneous pay (such as bonuses, lump sums and retroactive raises). Corrections can make a quarter's figure negative.",
  tenure: "The City's file has no hire date, so years of service can't be shown.",
};

/**
 * Payroll headcount / Census ASPEP city-government employees. Census's city government includes
 * Philadelphia Gas Works (ASPEP's gas supply line: 1,490 to 1,660 people each March from 2020 to
 * 2025), which isn't on the City's payroll; the file counts everyone paid base pay in October to
 * December, including people who left in those months, against Census's one March pay period.
 * Observed (2020 to 2025, 2023 not shown): 0.9253 to 1.0075.
 */
export const PHL_ASPEP_BAND = {
  min: 0.9,
  max: 1.05,
  justification:
    "Census's city government count includes Philadelphia Gas Works, owned by the City but paid outside its payroll (1,490 to 1,660 people each March from 2020 to 2025, Census's gas supply line), so the City's file would hold about 95% of Census's count. The file counts everyone paid base pay in October to December, including people who left in those months, and Census counts one March pay period, so the ratio moves with hiring during the year: 0.93 to 1.01 for 2020 to 2025 (2023 not shown). Census's judicial and legal line (3,240 people in March 2025) is large enough to hold the First Judicial District's court staff, who are on the City's payroll too.",
};

/** Annual wages / Census's one-month March payroll. Observed: 11.58 to 12.38. */
export const PHL_WAGE_BAND = {
  min: 10.5,
  max: 13.5,
  justification:
    "A year is 12 months of pay, so the same people would give about 12. The City's file leaves out Philadelphia Gas Works, about 5% of Census's March payroll ($12.9 million of $244.0 million in March 2025), and adds pay that a March pay period seldom holds: summer and winter overtime peaks, longevity, leave paid out to people who left and lump sums. The year's wages come to 11.6 to 12.4 months of Census's March payroll for 2020 to 2025 (2023 not shown).",
};

export const PHL_TERMS =
  "Published by the City of Philadelphia on OpenDataPhilly under the City of Philadelphia License. The City's terms of use on the dataset page say that browsing City data is acceptance of the license and the City's terms, and that the user will hold the City of Philadelphia harmless from claims arising from use of the data; these terms were accepted by the site owner on December 15, 2026. The data was read through the Carto SQL API; nothing was clicked or submitted.";
