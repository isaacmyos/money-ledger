// Illinois's payroll: "State Employee Pay" on the State's open-data portal (data.illinois.gov,
// dataset iu6r-a89d), published by the Department of Innovation and Technology (attribution "DoIT
// EAS"). It is one roster, replaced each week, with no past rosters kept: each row is a current
// employee with agency, agency division, name, position title, period pay rate and year-to-date
// gross pay. We never download a name (see the queries below).
//
// Read on December 15, 2026, from the dataset's page metadata (/api/views/iu6r-a89d.json and
// /api/views/metadata/v1/iu6r-a89d, read once and not cached, since their column summaries and
// approval history carry personal names) and the portal's own sums (SoQL, below):
// - Description: "This dataset is a listing of all current state employees excluding sworn law
//   enforcement officers. Current employees are defined as employees paid in the last 30 days. The
//   following fields are included in the dataset: Agency, Agency Division, Employee Name, Position
//   Title, Period Pay Rate, and YTD Gross Pay. This list is updated on a weekly basis". Attribution
//   "DoIT EAS"; organization "Department of Innovation and Technology"; no license.
// - Columns: agency, agency_division, employee_name, position_title, period_pay_rate, ytd_gross.
//   There is no employee ID, hire date, full- or part-time field, appointment type, end date or
//   overtime split. Every amount is a whole multiple of $100.
// - Every row was loaded at the same moment (the rows' own :created_at and :updated_at, December
//   13, 2026 at noon UTC, equal to the dataset's dataUpdatedAt): the whole roster is replaced at
//   each update.
// - History: the portal's catalog (data.illinois.gov /api/catalog/v1, searches for payroll, pay,
//   salary, employee, employees, workforce and headcount on December 15, 2026) holds no earlier
//   roster. Its one related dataset, "State Employee Pay hired after 1.1.2011" (2ke2-x724, updated
//   daily), lists "all employees hired after 1/1/2011" by year, so each year covers only the people
//   hired since 2011, a share that grows every year: it can't make a series for the whole
//   workforce (`hiresQuery` counts its rows by year). The "Certified Transcript of Payroll"
//   datasets are construction contractors' prevailing-wage reports, not state payroll.
// - The Comptroller's Salary Database (illinoiscomptroller.gov, robots.txt allows it) lists the
//   State's payroll by agency for issue years 2024 to 2026, courts and General Assembly included,
//   but only as web pages of named employees (Name, Agency, Position, Last Paid, Rate of Pay, YTD
//   Gross), and the site's terms bind by use with an Illinois choice-of-law clause; it is not used
//   here (docs/payroll-requests.md, request 33).
//
// robots.txt (data.illinois.gov, December 15, 2026): one "*" group (Crawl-delay 1) disallowing
// browse, catalog, OData, login, tile and widget paths, not /resource/ or /api/; no group names
// EveryTaxDollarBot or any of Claude's agents (ClaudeBot, Claude-User, Claude-SearchBot,
// Claude-Web, anthropic-ai). The SODA endpoint (/resource/<id>) answers directly: no login, form,
// banner or terms to click. We wait 1.5 seconds between requests.
//
// Terms: no license on the dataset and no State terms for the portal (class A in
// docs/data-terms.md, "Illinois open data"); the portal's footer links the Socrata platform's
// terms (Tyler Technologies, class B (platform)), which the site owner accepted on December 15,
// 2026 with every class-B term.

export const IL = {
  code: "il",
  placeId: "17",
  name: "Illinois",
  publisher: "Illinois Department of Innovation and Technology",
  host: "https://data.illinois.gov",
  dataset: "iu6r-a89d",
  hiresDataset: "2ke2-x724",
  page: "https://data.illinois.gov/d/iu6r-a89d",
  /** robots.txt Crawl-delay 1; we wait a little longer. */
  pauseMs: 1500,
  rowsSourceId: "payroll-il-rows",
  totalsSourceId: "payroll-il-totals",
  agenciesSourceId: "payroll-il-agencies",
  repeatsSourceId: "payroll-il-repeats",
  hiresSourceId: "payroll-il-hires",
  rawDir: "data/raw/payroll/il",
} as const;

const resource = (id: string, format: "csv" | "json", query: string) =>
  `${IL.host}/resource/${id}.${format}?${new URLSearchParams({ $query: query }).toString().replace(/\+/g, "%20")}`;

/** The columns the rows file holds (read.ts finds them by name and refuses any other). */
export const ROW_COLUMNS = ["agency", "division", "title", "rate", "gross"] as const;

/**
 * Every row of the roster without its name: agency, division, title, period pay rate and
 * year-to-date gross. Each row is one employee (the file has no ID to tie rows together; see
 * `repeatsQuery`). Ordered by the portal's row identifier, which isn't returned, so a rerun on the
 * same roster gets the same bytes.
 */
export const rowsQuery =
  "SELECT agency, agency_division AS division, position_title AS title, period_pay_rate AS rate, ytd_gross AS gross ORDER BY :id LIMIT 500000";
export const rowsUrl = resource(IL.dataset, "csv", rowsQuery);

/**
 * The portal's own figures for the roster: rows, gross and rates summed, distinct names, agencies,
 * divisions and titles (counts only), rows without a title or without pay, and when the rows were
 * loaded.
 */
export const totalsQuery =
  "SELECT count(*) AS rows, sum(ytd_gross) AS gross, sum(period_pay_rate) AS rates, count(DISTINCT employee_name) AS names, count(DISTINCT agency) AS agencies, count(DISTINCT agency_division) AS divisions, count(DISTINCT position_title) AS titles, sum(case(position_title IS NULL, 1, true, 0)) AS notitle, sum(case(ytd_gross <= 0, 1, true, 0)) AS unpaid, sum(case(ytd_gross % 100 = 0 AND period_pay_rate % 100 = 0, 1, true, 0)) AS hundreds, min(:created_at) AS created, max(:updated_at) AS updated";
export const totalsUrl = resource(IL.dataset, "json", totalsQuery);

/** Rows, gross and rates by agency, summed on the portal, which the rows read must equal. */
export const agenciesQuery =
  "SELECT agency, count(*) AS n, sum(ytd_gross) AS gross, sum(period_pay_rate) AS rates GROUP BY agency ORDER BY agency LIMIT 1000";
export const agenciesUrl = resource(IL.dataset, "json", agenciesQuery);

/**
 * Rows that share a name, agency, division and title with another row, counted by agency on the
 * portal (a piped query: the names never leave it). Each is either two people with the same name
 * or one person listed twice; the file can't say which.
 */
export const repeatsQuery =
  "SELECT employee_name, agency, agency_division, position_title, count(*) AS c GROUP BY employee_name, agency, agency_division, position_title HAVING count(*) > 1 |> SELECT agency, count(*) AS groups, sum(c) AS rows GROUP BY agency ORDER BY agency LIMIT 1000";
export const repeatsUrl = resource(IL.dataset, "json", repeatsQuery);

/** "State Employee Pay hired after 1.1.2011": its rows by year (counts only). */
export const hiresQuery = "SELECT year, count(*) AS n GROUP BY year ORDER BY year LIMIT 100";
export const hiresUrl = resource(IL.hiresDataset, "json", hiresQuery);

/** The rows' title when the file gives none (10 rows when read). */
export const NO_TITLE = "Title not given";

/** Domestic workers giving in-home care: one title, one division of Human Services. */
export const DOMESTIC = {
  agency: "HUMAN SERVICES",
  division: "IN-HOME CARE DOMESTIC WORKER - DORS",
  title: "DOMESTIC WORKER",
} as const;

/** The roster is filed under the calendar year of its update: the year its pay to date runs in. */
export const IL_BASIS = { kind: "calendar" } as const;

/**
 * What the file includes and leaves out: DoIT's description and the agencies the file itself
 * lists, with Census's account of the state government for what it lacks.
 */
export const IL_COVERAGE = {
  includes: [
    'In the Department of Innovation and Technology\'s words, "a listing of all current state employees excluding sworn law enforcement officers", where current employees are "employees paid in the last 30 days": the executive departments, the statewide elected offices (Secretary of State, Attorney General, Comptroller, Treasurer, Lieutenant Governor), boards and commissions, the Toll Highway Authority and the state retirement systems.',
    'Everyone paid in the 30 days before the update, full-time, part-time and hourly alike, each with an agency division, a position title, a pay rate for one pay period and gross pay so far in the calendar year. 38,234 of them, a third of the file, are domestic workers giving in-home care, listed in one division of Human Services ("In-Home Care Domestic Worker - DORS") under one title.',
  ],
  excludes: [
    "The public universities, which run their own payrolls; Census counts their staff as state government employees.",
    "Sworn law enforcement officers, such as state troopers, whom the State leaves out of the file.",
    "The courts and the General Assembly: no agency in the file is the Supreme Court, the circuit courts, the House, the Senate or their support agencies. The exceptions are the circuit courts' official court reporters, whom the file lists under the Comptroller, the Court of Claims and the Legislative Inspector General.",
    "Anyone not paid in the 30 days before the update, such as people who left during the year or are on unpaid leave.",
    "Earlier years: the State replaces the roster each week and keeps no past rosters.",
    "Names: never downloaded; every figure here was read without them.",
  ],
};

export const IL_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in the State's file, so the site can't show how old the workforce is or how many are near retirement.",
  },
  {
    topic: "benefits" as const,
    text: "Pensions, health insurance and other benefits aren't in the file; the site shows gross pay only.",
  },
  {
    topic: "hours" as const,
    text: "The file gives no hours and no full- or part-time field.",
  },
  {
    topic: "demographics" as const,
    text: "The file doesn't say employees' sex, race or ethnicity.",
  },
  {
    topic: "other" as const,
    text: "The file gives one gross pay figure, so far in the year, for each employee: no overtime split, annual salary or hire date, so overtime, full-time salaries and years of service can't be shown. Its pay rate is per pay period, and with no full- or part-time field full-time salaries can't be told apart.",
  },
  {
    topic: "other" as const,
    text: "The file is one roster, replaced each week, so the site can't show how the workforce changed from year to year, or the pay of a whole year.",
  },
];

export const IL_DEFINITIONS = {
  headcount:
    "Employees are the rows of the State's roster, each counted once: one row is one employee in one agency, division and title. The State defines current employees as those paid in the last 30 days, and replaces the roster each week. The file has no employee ID, so someone listed twice would be counted twice.",
  salary:
    "The file's Period Pay Rate is a rate for one pay period, and the file doesn't say how long each agency's pay period is or which employees are full-time, so annual salaries can't be worked out and no salary figure is shown.",
  wages:
    "Wages are the file's year-to-date gross pay: everything the State paid each employee on the roster in the calendar year up to the roster's update, as one figure that the file doesn't split into regular pay, overtime and other pay. It is not a whole year's pay: the roster is updated in mid-December and leaves out people who left during the year. The State rounds every amount to the nearest $100. Benefits are not included.",
  tenure: "The file gives no hire date, so years of service aren't shown.",
};

/**
 * Employees / Census ASPEP state government employees, against Census's latest survey (March
 * 2025). run.ts prints the ratio, the ratio without the groups named here, and stops if the Census
 * figures quoted here stop holding.
 */
export const IL_ASPEP_BAND = {
  min: 0.55,
  max: 0.75,
  justification:
    "Census counts the public universities as part of the state government (84,890 of its 162,664 Illinois state government employees in March 2025 work in higher education), and they run their own payrolls, outside this file; the file also leaves out sworn law enforcement officers (Census counted 1,887 state police officers) and has no agency for the courts (apart from the court reporters) or the General Assembly. The other way, the file lists domestic workers giving in-home care whom Census doesn't count as state employees: Census's whole public welfare function had 11,510 state employees in March 2025, fewer than the file's 38,234 domestic workers alone. There is no later Census survey than March 2025, so the comparison spans the 21 months to the roster's update.",
};

/**
 * Pay so far in the year / Census's one-month March payroll. run.ts prints the ratio and the ratio
 * without the groups named here.
 */
export const IL_WAGE_BAND = {
  min: 5.5,
  max: 8.0,
  justification:
    "The file's gross pay runs from January 1 to the roster's update in mid-December, a little under a year. Census's March 2025 payroll ($1,020 million) includes the public universities ($422 million) and state police officers ($18 million), whom the file leaves out, and leaves out the domestic workers, whom the file lists.",
};

export const IL_TERMS =
  'No license is attached to the dataset (State Employee Pay, data.illinois.gov, attribution "DoIT EAS"); a public record of the State of Illinois published by the Department of Innovation and Technology. The portal states no terms of its own (class A in docs/data-terms.md). Its footer links the Socrata platform\'s terms (Tyler Technologies, class B), which were accepted by the site owner on December 15, 2026, with every class-B term. Nothing was clicked or submitted on the portal: the roster was read through the public SODA API without its names.';
