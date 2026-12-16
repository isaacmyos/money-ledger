// Kansas City's Workforce layer: the City of Kansas City, Missouri Human Resources Department's
// "KCMO Employee Count Over Time" on the City's open-data portal (data.kcmo.org, Socrata dataset
// sa4n-bttq). It is already a count: one row per City department, one column per count date, and a
// "City of KCMO" row with the City's own total. There is nothing else in it: no names, IDs, job
// titles, divisions, pay of any kind, pay rates, hire dates, full- or part-time field or appointment
// type. So this layer is a headcount by department on one June day a year; every other field is
// declared absent (run.ts `fields`), as Austin's is.
//
// Read on December 16, 2026, from the dataset's metadata (/api/views/sa4n-bttq.json, and its
// columns, /api/views/sa4n-bttq/columns.json, which fetch.ts caches) and the rows:
// - Description: "Count of KCMO employee filled positions over time, by department (does not
//   include seasonal employees)." Category Human Resources; attribution "Human Resources"; no
//   license; update frequency "as needed". Created October 18, 2021; rows last updated March 27,
//   2026.
// - Columns: department ("Department"); _2021_06_07t00_00_00_000 ("Employee count as of
//   6-7-2021"); _2021_10_15t00_00_00_000 ("Employee count as of 10-15-21"); _3_21_2022 and
//   _6_15_2022 (no description; the column names are the dates, March 21 and June 15, 2022); and
//   autumn_2024 (no description and no day). 20 departments and the "City of KCMO" total row; the
//   departments add up to the total row in every column. Housing has no count on June 7, 2021.
// - The City's companion "KCMO Employees by Race and Gender" (haeg-zymj) describes the same
//   Human Resources counts: "a snapshot of City employee demographics from late 2024. It includes
//   all departments except KCPD, but does include KCFD." Its "City of KCMO Employee Demographics"
//   (y5ky-3d6r) gives the same department totals as the autumn 2024 column. Neither is read for
//   data; ethnicity, gender and age are never requested.
//
// Years: two counts fall in the same month a year apart, June 7, 2021 and June 15, 2022, so the
// layer is those two years (calendar 2021 and 2022), each counted on its own stated day. October 15,
// 2021 and March 21, 2022 are counts in other months within those years, and "autumn 2024" has no
// day; all three are held back with a reader note (run.ts).
//
// robots.txt (data.kcmo.org, December 16, 2026): one "*" group (Crawl-delay 1) disallowing browse,
// catalog, OData, login and tile paths, not /resource/ or /api/views/; no group names
// EveryTaxDollarBot or any of Claude's agents (ClaudeBot, Claude-User, Claude-SearchBot,
// Claude-Web, anthropic-ai). The SODA endpoint answers directly: no login, form, banner or terms to
// click. We wait 1.5 seconds between requests.
//
// Terms: the portal's Terms of Use (https://data.kcmo.org/terms, read December 16, 2026) make "any
// user of the data provided at this website ... indemnify and hold harmless the City" and ask any
// derivative application to show a set disclaimer (quoted in KC_TERMS). Class B in
// docs/data-terms.md; the site owner accepted every class-B host's terms on December 15, 2026, and
// the Socrata platform's (Tyler Technologies) with them.

export const KC = {
  code: "kansascity",
  placeId: "2938000",
  name: "Kansas City MO",
  publisher: "Kansas City Human Resources Department",
  host: "https://data.kcmo.org",
  dataset: "sa4n-bttq",
  page: "https://data.kcmo.org/d/sa4n-bttq",
  demographicsPage: "https://data.kcmo.org/d/haeg-zymj",
  termsPage: "https://data.kcmo.org/terms",
  /** robots.txt Crawl-delay 1; we wait a little longer. */
  pauseMs: 1500,
  countsSourceId: "payroll-kansascity-counts",
  columnsSourceId: "payroll-kansascity-columns",
  pageSourceId: "payroll-kansascity-page",
  demographicsSourceId: "payroll-kansascity-demographics-page",
} as const;

/** The City's row that is its own total, not a department. */
export const TOTAL_ROW = "City of KCMO";

/**
 * The file's count columns: the portal's column name, our name for it, the day it counts (ISO, or
 * null when the City gives none), the day in words, and whether a year is built from it.
 */
export const KC_COUNTS = [
  {
    column: "_2021_06_07t00_00_00_000",
    as: "jun_2021",
    date: "2021-06-07",
    words: "June 7, 2021",
    year: 2021,
  },
  {
    column: "_2021_10_15t00_00_00_000",
    as: "oct_2021",
    date: "2021-10-15",
    words: "October 15, 2021",
    year: null,
  },
  { column: "_3_21_2022", as: "mar_2022", date: "2022-03-21", words: "March 21, 2022", year: null },
  { column: "_6_15_2022", as: "jun_2022", date: "2022-06-15", words: "June 15, 2022", year: 2022 },
  { column: "autumn_2024", as: "autumn_2024", date: null, words: "autumn 2024", year: null },
] as const;

export type KcCount = (typeof KC_COUNTS)[number];
export type KcColumn = KcCount["as"];

/** The years published: one June count each. */
export const KC_YEARS: readonly number[] = KC_COUNTS.flatMap((c) =>
  c.year === null ? [] : [c.year],
);

/** The columns the counts file holds (read.ts finds them by name and refuses any other). */
export const ROW_COLUMNS = ["department", ...KC_COUNTS.map((c) => c.as)] as const;

const resource = (format: "csv" | "json", query: string) =>
  `${KC.host}/resource/${KC.dataset}.${format}?${new URLSearchParams({ $query: query }).toString().replace(/\+/g, "%20")}`;

/** The whole table (it is already a count by department), ordered, so a rerun gets the same bytes. */
export const countsQuery = `SELECT department, ${KC_COUNTS.map((c) => `${c.column} AS ${c.as}`).join(", ")} ORDER BY department LIMIT 1000`;
export const countsUrl = resource("csv", countsQuery);

/** The columns' names and descriptions: where each count's day is stated. */
export const columnsUrl = `${KC.host}/api/views/${KC.dataset}/columns.json`;

/**
 * The file's departments that match one of Census's function lines for the City government
 * (data/workforce/2938000.json), for the notes.
 */
export const KC_CENSUS_PAIRS = [
  { department: "KCFD", census: ["firefighters", "fire_other"], words: "fire protection" },
  { department: "KC Water", census: ["water_supply", "sewerage"], words: "water and sewerage" },
  { department: "Aviation", census: ["air_transportation"], words: "air transportation" },
  {
    department: "Parks and Recreation",
    census: ["parks_recreation"],
    words: "parks and recreation",
  },
  { department: "Health", census: ["health"], words: "health" },
] as const;

/** Census's police lines: the Kansas City Police Department, which the file leaves out. */
export const KC_POLICE = ["police_officers", "police_other"] as const;

export const KC_COVERAGE = {
  includes: [
    "The City of Kansas City, Missouri's filled positions by department, in the Human Resources Department's words \"Count of KCMO employee filled positions over time, by department\": 20 departments, among them the Fire Department (KCFD), KC Water, Aviation, Public Works, Parks and Recreation and Health, the Mayor and Council, the Municipal Court and the City Manager's Office.",
    "One count on one day in June of each year shown: June 7, 2021 and June 15, 2022, as the City dates them.",
  ],
  excludes: [
    'Seasonal employees: the City\'s description says the count "does not include seasonal employees".',
    'The Kansas City Police Department (KCPD): no police department is listed, and the City\'s companion count of employees by race and gender says it "includes all departments except KCPD, but does include KCFD". KCPD answers to the Board of Police Commissioners, not to a City department.',
    "Pay of any kind: the file has no salaries, pay rates, wages, overtime or benefits.",
    "Contractors, and governments apart from the City (Jackson, Clay and Platte counties, the school districts, the Kansas City Area Transportation Authority).",
  ],
};

export const KC_GAPS = [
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
    text: "The file is a count of filled positions by department and nothing else: no job titles, divisions, pay rate, salary, wages, overtime, hire date or appointment type, so job titles, salaries, pay, years of service and temporary appointments can't be shown.",
  },
];

export const KC_DEFINITIONS = {
  headcount:
    "Employees are the City's own count of filled positions in each department on one day in June: June 7, 2021 and June 15, 2022. Each filled position counts once; the City's \"City of KCMO\" row, its own total, equals the departments added up. Seasonal employees aren't counted.",
  salary:
    "The file gives no pay rate or salary, so salaries aren't shown. Census's survey, below, gives the City's March payroll.",
  wages:
    "The file gives no wages: it counts filled positions only. Census's survey, below, gives the City's one-month March payroll.",
  tenure: "The file gives no hire date, so years of service aren't shown.",
};

/**
 * Employees in the file / Census ASPEP city government employees (full- and part-time), the June
 * count of year Y against Census's March of year Y. run.ts prints the ratios; observed 0.69 (2021)
 * and 0.71 (2022).
 */
export const KC_ASPEP_BAND = {
  min: 0.62,
  max: 0.78,
  justification:
    "Census files the Kansas City Police Department inside the City government (its police officers and other police employees are about 30 percent of Census's count), while the City's file leaves KCPD out: in the City's words its counts include \"all departments except KCPD\". Without Census's police lines the file's count is within 3 percent of Census's. Census also counts the City's few part-time employees in one March pay period; the file leaves seasonal employees out and is taken in June, three months later.",
};

export const KC_ATTRIBUTION = "City of Kansas City, Missouri - data.kcmo.org; Human Resources";

/** The disclaimer the portal's terms ask derivative applications to show, word for word. */
export const KC_DISCLAIMER =
  "This site provides applications using data that has been modified for use from its original source, www.data.kcmo.gov, the official open data website of the City of Kansas City. The City of Kansas City makes no claims as to the content, accuracy, timeliness, or completeness of any of the data provided at this site. The data provided at this site is subject to change at any time. It is understood that the data provided at this site is being used at one's own risk.";

export const KC_TERMS = `No license is attached to the dataset (attribution: Human Resources); public record of the City of Kansas City, Missouri. The portal's Terms of Use (${KC.termsPage}) say that "any user of the data provided at this website shall indemnify and hold harmless the City" for any claim arising from its use, and ask any derivative application to show this disclaimer: "${KC_DISCLAIMER}" Class B in docs/data-terms.md; the site owner accepted the terms of every class-B host on December 15, 2026, with the Socrata platform's terms (Tyler Technologies). Nothing was clicked or submitted on the portal.`;
