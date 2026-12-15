// Missouri's payroll: the Office of Administration publishes "<year> State Employee Pay" on the
// State's open-data portal (data.mo.gov), one Socrata dataset per calendar year from 2007 to 2025,
// the same tables the Missouri Accountability Portal (mapyourtaxes.mo.gov) offers as files. Each row
// is one employee's year-to-date gross pay in one agency and position title. The rows carry names
// and no employee ID; we never download a name (see `rowsQuery`).
//
// Read on December 15, 2026, from each dataset's metadata (/api/views/<id>.json: name, description,
// columns, license, attribution) and the portal's own sums (SoQL, below):
// - The description, the same every year: "Pay Information for calendar year 2025 for the
//   employees of the State of Missouri by their Agency of employment, Position Title or Employee
//   name." Attribution: "Office of Administration". No license is attached.
// - The columns are the same in all 19 years: calendar_year, agency_name, position_title,
//   employee_name and ytd_gross_pay. There is no employee ID, hire date, pay rate, annual salary,
//   full- or part-time field, appointment type, active flag, end date or overtime split: one gross
//   figure per row, for the whole calendar year (`MO_DEFINITIONS`).
// - Names of some public-safety employees are withheld: their rows read "PROTECTED (PUBLIC
//   SAFETY)," (or the same without the comma), 57 to 74 rows a year; each is counted as its own
//   person.
// - Agencies: the 24 departments, statewide elected offices, the Legislature and the Judiciary
//   that the file names every year, and from 2023 the National Guard (the Office of the Adjutant
//   General), listed before then under Public Safety (`MO_RENAMED`).
//
// robots.txt (data.mo.gov, December 15, 2026): one "*" group (Crawl-delay 1) disallowing browse,
// catalog, OData, login and tile paths, not /resource/ or /api/views/; no group names
// EveryTaxDollarBot or any of Claude's agents (ClaudeBot, Claude-User, Claude-SearchBot,
// Claude-Web, anthropic-ai). The SODA endpoint (/resource/<id>) answers directly: no login, form,
// banner or terms to click. We wait 1.5 seconds between requests.
//
// Terms: mo.gov's Data Policy (https://mo.gov/data-policy, read December 15, 2026) says "By using
// data made available through this site, the user agrees to all the conditions", asks applications
// to show a set disclaimer, and lets the State require a use to stop; no indemnity, venue or law
// clause (class A in docs/data-terms.md). The Socrata platform's own terms (Tyler Technologies,
// class B (platform)) were accepted by the site owner on December 15, 2026, with every class-B term.

export const MO = {
  code: "mo",
  placeId: "29",
  name: "Missouri",
  publisher: "Missouri Office of Administration",
  host: "https://data.mo.gov",
  page: "https://data.mo.gov/d/przm-8aj2",
  firstYear: 2007,
  lastYear: 2025,
  /** robots.txt Crawl-delay 1; we wait a little longer. */
  pauseMs: 1500,
  sourceId: (y: number) => `payroll-mo-pay-${y}`,
  totalsSourceId: (y: number) => `payroll-mo-totals-${y}`,
  pageSourceId: "payroll-mo-page",
} as const;

/** Each calendar year's dataset on data.mo.gov ("<year> State Employee Pay"). */
export const MO_DATASETS: Readonly<Record<number, string>> = {
  2007: "gapb-jve5",
  2008: "uccy-42en",
  2009: "j82q-875v",
  2010: "8ama-dpbv",
  2011: "hj93-xter",
  2012: "32yd-5xay",
  2013: "a6nm-4wbm",
  2014: "i6tz-nkqw",
  2015: "8yf2-bu4d",
  2016: "qy64-qzrf",
  2017: "mesr-3mki",
  2018: "g8g2-6fyn",
  2019: "wnyf-5ce9",
  2020: "53ys-svak",
  2021: "7j8x-y8ki",
  2022: "7m33-xh7t",
  2023: "d5qn-3gs9",
  2024: "nkgr-ek2r",
  2025: "przm-8aj2",
};

export const datasetOf = (y: number): string => {
  const id = MO_DATASETS[y];
  if (id === undefined) throw new Error(`No Missouri pay dataset listed for ${y}`);
  return id;
};

export const MO_YEARS: readonly number[] = Array.from(
  { length: MO.lastYear - MO.firstYear + 1 },
  (_, i) => MO.firstYear + i,
);

const resource = (y: number, format: "csv" | "json", query: string) =>
  `${MO.host}/resource/${datasetOf(y)}.${format}?${new URLSearchParams({ $query: query }).toString().replace(/\+/g, "%20")}`;

/** Rows whose name the State withholds ("PROTECTED (PUBLIC SAFETY)," and without the comma). */
const PROTECTED = "starts_with(employee_name, 'PROTECTED (PUBLIC SAFETY)')";

/** The columns the rows file holds (read.ts finds them by name and refuses any other). */
export const ROW_COLUMNS = ["person", "agency", "title", "pay"] as const;

/**
 * One calendar year's rows, without names. The one thing that needs the name is done on the
 * portal: the person key, the smallest Socrata row identifier among the year's rows with the same
 * name; a row whose name is withheld gets its own identifier. Only that opaque identifier comes
 * back; the names never leave the portal. Ordered by row identifier, so a rerun gets the same
 * bytes.
 */
export const rowsQuery = (_y: number) =>
  `SELECT case(${PROTECTED}, :id, true, min(:id) OVER (PARTITION BY employee_name)) AS person, agency_name AS agency, position_title AS title, ytd_gross_pay AS pay ORDER BY :id LIMIT 500000`;
export const rowsUrl = (y: number) => resource(y, "csv", rowsQuery(y));

/**
 * The portal's own figures for a year: rows, gross pay summed, distinct names other than the
 * withheld ones (only their count), withheld rows, negative rows, rows without an agency or title,
 * and the calendar years the rows carry.
 */
export const totalsQuery = `SELECT count(*) AS rows, sum(ytd_gross_pay) AS total, count(DISTINCT case(${PROTECTED}, NULL, true, employee_name)) AS named, sum(case(${PROTECTED}, 1, true, 0)) AS protected, sum(case(ytd_gross_pay < 0, 1, true, 0)) AS negatives, sum(case(agency_name IS NULL, 1, true, 0)) AS noagency, sum(case(position_title IS NULL, 1, true, 0)) AS notitle, min(calendar_year) AS first, max(calendar_year) AS last`;
export const totalsUrl = (y: number) => resource(y, "json", totalsQuery);

/** The rows' agency when the file gives none (one row in 2023). */
export const NO_AGENCY = "Agency not given";
export const NO_TITLE = "Title not given";

/**
 * The title under which the Adjutant General's office (Public Safety until 2022, then the National
 * Guard) pays people for short emergency service, most likely Guard members called to state active
 * duty: its count rises in years of declared emergencies (2,338 rows in 2011, 2,594 in 2014, 2,132
 * in 2017, 1,337 in 2020, against 359 in 2021 and none in 2023), a few hundred to a few thousand
 * dollars each.
 */
export const EMERGENCY_TITLE = "EMERGENCY MGMNT WORKER";

/**
 * Agencies the file names differently over the years, as the State reorganized. Kept as written:
 * each year shows the agencies as that year's file names them.
 * - National Guard: first listed in 2023 (586 rows); until 2022 the Office of the Adjutant General's
 *   staff were under Public Safety, whose rows fall by about as many in 2023 (7,379 to 6,760).
 * - Economic Development and Higher Education and Workforce Development: the State's workforce
 *   programs moved from Economic Development to the renamed Department of Higher Education and
 *   Workforce Development in 2019, so Economic Development's rows fall from 860 in 2019 to 296 in 2020 and Higher Education's rise
 *   from 79 in 2018 to 434 in 2019.
 */
export const MO_RENAMED = [
  "NATIONAL GUARD",
  "ECONOMIC DEVELOPMENT",
  "HIGHER EDUCATION AND WORKFORCE DEV",
];

/**
 * What the file includes and leaves out: the Office of Administration's description and the
 * agencies the file itself lists, with Census's account of the state government for what it lacks.
 */
export const MO_COVERAGE = {
  includes: [
    'Everyone the State of Missouri paid through its central payroll, in the Office of Administration\'s words "the employees of the State of Missouri by their Agency of employment": the executive departments (Corrections, Mental Health, Social Services, Transportation, Public Safety with the Highway Patrol, Conservation and the rest), the statewide elected offices, the General Assembly and the Judiciary.',
    "Full-time, part-time, seasonal and session workers alike, and people who joined or left during the year, each with the year's gross pay.",
  ],
  excludes: [
    "The public universities and colleges (the University of Missouri System and the state universities), which run their own payrolls; Census counts their staff as state government employees.",
    "Bodies with payrolls of their own, such as the state employees' retirement systems.",
    "Benefits: the State's pension and health insurance costs are not in the file.",
    "Names of public-safety employees whose identities the State withholds; their pay is still in the file.",
  ],
};

export const MO_GAPS = [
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
    text: "The file doesn't give hours worked, regular or overtime.",
  },
  {
    topic: "demographics" as const,
    text: "The file doesn't say employees' sex, race or ethnicity.",
  },
  {
    topic: "other" as const,
    text: "The file gives one gross pay figure for each person's year in each agency and title: no overtime split, pay rate, annual salary or hire date, so overtime, full-time salaries and years of service can't be shown. It has no full- or part-time field and no appointment type, so full-time, part-time and seasonal workers can't be told apart. It has no employee ID either: a person's rows are tied together by name on the State's portal, so two employees with the same name count as one.",
  },
];

export const MO_DEFINITIONS = {
  headcount:
    "People who held a position are everyone the State paid gross pay above zero at any time in the calendar year, each counted once, in the agency and title that paid them the most. The file gives each person's pay for the whole year and has no active flag or end date, so who was still on the payroll on December 31 can't be told: people who left during the year, and seasonal and session workers, are counted too. People whose rows net to zero or less (corrections of earlier pay) aren't counted, but their amounts are in the year's wages.",
  salary:
    "The file gives no pay rate or annual salary, so full-time salaries aren't shown. Wages paid in the year (below) are what each person actually received, which for someone who joined, left or was on unpaid leave during the year is less than a year's pay.",
  wages:
    "Wages are the year-to-date gross pay the State paid in the calendar year, as the file gives it: one figure for regular pay, overtime and any other pay together, which the file doesn't split. Benefits are not included.",
  tenure: "The file gives no hire date, so years of service aren't shown.",
};

/**
 * Payroll headcount / Census ASPEP state government employees. run.ts prints the ratios; observed
 * 0.60 (2020) to 0.64 (2023) for 2012 to 2025.
 */
export const MO_ASPEP_BAND = {
  min: 0.56,
  max: 0.68,
  justification:
    "Census counts the public universities and colleges as part of the state government (about 43,000 of its 103,000 Missouri state employees in March 2025), and they run their own payrolls, outside this file. Against Census's count without higher education the file holds 1.06 to 1.14 times as many people, because it counts everyone who held a position at any time in the year, people who left, seasonal and session workers and National Guard members called to state active duty included, while Census counts one March pay period.",
};

/**
 * Annual gross pay / Census's one-month March payroll. run.ts prints the ratios; observed 6.13
 * (2019) to 6.38 (2012) for 2012 to 2025.
 */
export const MO_WAGE_BAND = {
  min: 5.7,
  max: 6.8,
  justification:
    "Census's March payroll includes the public universities and colleges (about $186 million of its $464 million in March 2025), which aren't in the file. Against Census's March payroll without higher education the year's gross pay is 10.5 to 11.2 times as much: under 12, because Census's count without higher education still holds payrolls the file doesn't: its hospitals line alone (14,195 employees and $66 million in March 2025) is larger than the whole Department of Mental Health in the file (8,839 people paid $396 million in all of 2025), which runs the State's own hospitals; the difference fits the University of Missouri's hospitals, which run their own payroll and which Census files under hospitals rather than higher education. People who joined or left during the year add their part-year pay to the file.",
};

export const MO_DISCLAIMER =
  "The data made available here has been modified for use from its original source, which is the State of Missouri. THE STATE OF MISSOURI MAKES NO REPRESENTATIONS OR WARRANTY AS TO THE COMPLETENESS, ACCURACY, TIMELINESS, OR CONTENT OF ANY DATA MADE AVAILABLE THROUGH THIS SITE. THE STATE OF MISSOURI EXPRESSLY DISCLAIMS ALL WARRANTIES, WHETHER EXPRESS OR IMPLIED, INCLUDING ANY IMPLIED WARRANTIES OF MERCHANTABILITY, OR FITNESS FOR A PARTICULAR PURPOSE. The data is subject to change as modifications and updates are complete. It is understood that the information contained in the Web feed is being used at one's own risk.";

export const MO_TERMS = `No license is attached to the datasets; an open record under the Missouri Sunshine Law (Chapter 610, RSMo), published by the Office of Administration. mo.gov's Data Policy (https://mo.gov/data-policy) says "By using data made available through this site, the user agrees to all the conditions stated", lets the State require any use to stop, and asks applications to show this disclaimer: "${MO_DISCLAIMER}" It has no indemnity, venue or law clause (class A in docs/data-terms.md). The Socrata platform's terms (Tyler Technologies, class B) were accepted by the site owner on December 15, 2026, with every class-B term. Nothing was clicked or submitted on the portal.`;
