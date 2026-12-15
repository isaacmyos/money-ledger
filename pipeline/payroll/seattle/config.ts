// Seattle's payroll: the Seattle Department of Human Resources publishes "City of Seattle Wage
// Data" on data.seattle.gov (Socrata dataset 2khk-5ukd, created March 3, 2017). Read on December
// 15, 2026:
//
// - Description: "Wage and classification information of City of Seattle Employees. Exclusions may
//   apply for vulnerable populations." License "Public Domain"; attribution "Seattle Department of
//   Human Resources"; custom field "Refresh Frequency: Monthly"; data last updated November 23,
//   2026 (the metadata's dataUpdatedAt, 18:39 UTC). Row label "Person".
// - Five columns, 14,534 rows: department ("The department in which the City of Seattle employee
//   works"), last_name, first_name, job_title ("The job title of the City of Seattle employee") and
//   hourly_rate ("The amount, listed in U.S. dollars, the City of Seattle employee makes per
//   hour"). No employee number, wages paid, overtime, hours, hire date, full- or part-time field or
//   appointment type; no earlier rosters are kept.
// - The City's companion "City of Seattle Staff Demographics" (5avq-r9hj, "This dataset includes
//   all current City of Seattle Employees", updated the same day, no names) has each employee's
//   department, regular or temporary appointment (reg_temp) and employment status, but no job
//   title or key to the wage file, so it is read here only as counts (for the Census comparison).
//
// Names are never downloaded. Every query groups or counts on the City's server (SoQL GROUP BY and
// count): employees by department and job title, by department, and two counts of how often a
// name pair repeats, which come back as counts only. hourly_rate isn't fetched either: the file has
// no full- or part-time field, so its rates can't be read as full-time salaries (run.ts).
//
// Robots (checked December 15, 2026, with the project's User-Agent): data.seattle.gov's robots.txt
// has one group, "User-agent: *", with "Crawl-delay: 1" and Disallows for catalog searches
// (/browse, /catalog, /facet with query strings), /OData.svc/, /api/odata/, /api/collocate*, /login
// and a few others; /resource/ and /api/views/ aren't among them. No group names our agent or any
// of Claude's. The SODA endpoint answers directly: no login, form, banner or click-through.
// Not on the reviewed API allowlist, and needs no exemption. 1.5 seconds between requests.
//
// Terms (docs/data-terms.md, "Seattle", class A): the portal's Terms of Use bind by use and bar
// commercial use of data that is, or can be configured as, a list of individuals; they disclaim
// warranties and ask no indemnity, venue or attribution. This site publishes aggregates only.

export const SEA = {
  code: "seattle",
  placeId: "5363000",
  name: "Seattle",
  publisher: "City of Seattle, Seattle Department of Human Resources",
  host: "https://data.seattle.gov",
  dataset: "2khk-5ukd",
  demographics: "5avq-r9hj",
  page: "https://data.seattle.gov/d/2khk-5ukd",
  termsPage: "https://data.seattle.gov/stories/s/Terms-of-Use/6ukr-wvup/",
  /** robots.txt asks Crawl-delay: 1; we keep 1.5 seconds. */
  pauseMs: 1500,
  rawDir: "data/raw/payroll/seattle",
  metaSourceId: "payroll-seattle-metadata",
  groupsSourceId: "payroll-seattle-groups",
  departmentsSourceId: "payroll-seattle-departments",
  countsSourceId: "payroll-seattle-counts",
  demographicsSourceId: "payroll-seattle-demographics",
} as const;

const resource = (dataset: string, query: string) =>
  `${SEA.host}/resource/${dataset}.json?${new URLSearchParams({ $query: query }).toString().replace(/\+/g, "%20")}`;

/** The dataset's metadata (license, refresh frequency, last update); no column contents. */
export const metaUrl = (dataset: string) => `${SEA.host}/api/views/metadata/v1/${dataset}`;

/** Employees by department and job title, counted on the server. */
export const groupsQuery =
  "SELECT department, job_title, count(*) AS n GROUP BY department, job_title ORDER BY department, job_title LIMIT 50000";
export const groupsUrl = resource(SEA.dataset, groupsQuery);

/** Employees by department, counted on the server. */
export const departmentsQuery =
  "SELECT department, count(*) AS n GROUP BY department ORDER BY department LIMIT 1000";
export const departmentsUrl = resource(SEA.dataset, departmentsQuery);

/** The file's row count, rows with an hourly rate, departments and job titles. */
export const totalsQuery =
  "SELECT count(*) AS n, count(hourly_rate) AS rated, count(distinct department) AS departments, count(distinct job_title) AS titles";
export const totalsUrl = resource(SEA.dataset, totalsQuery);

/**
 * How name pairs repeat across rows, as counts only: for each number of rows a name pair has (2 or
 * more), the number of its departments and titles, how many name pairs. The names are grouped on
 * the server and never returned.
 */
export const repeatsQuery =
  "SELECT last_name, first_name, count(*) AS c, count(distinct department) AS dd, count(distinct job_title) AS tt GROUP BY last_name, first_name HAVING count(*) > 1 |> SELECT c, dd, tt, count(*) AS names GROUP BY c, dd, tt ORDER BY c, dd, tt";
export const repeatsUrl = resource(SEA.dataset, repeatsQuery);

/** The number of distinct name pairs, as a count only. */
export const namesQuery =
  "SELECT last_name, first_name, count(*) AS c GROUP BY last_name, first_name |> SELECT count(*) AS names, sum(c) AS n";
export const namesUrl = resource(SEA.dataset, namesQuery);

/** The companion demographics file, as counts by department, appointment and status. */
export const demographicsQuery =
  "SELECT deptname, reg_temp, empl_status, count(*) AS n GROUP BY deptname, reg_temp, empl_status ORDER BY deptname, reg_temp, empl_status LIMIT 5000";
export const demographicsUrl = resource(SEA.demographics, demographicsQuery);

/**
 * The year a roster is filed under: the calendar year of its last update. The City numbers no
 * years for this file (one roster, replaced monthly); the calendar year names the count plainly.
 */
export const SEA_BASIS = { kind: "calendar" } as const;

/**
 * What the file includes and leaves out. The includes are the dataset's description and columns
 * (read December 15, 2026); the excludes are its description ("Exclusions may apply"), what its
 * departments and columns show, and Census's functions for the City (data/workforce/5363000.json).
 */
export const SEA_COVERAGE = {
  includes: [
    "Every department of the City of Seattle, including Seattle City Light (the City's electric utility), Seattle Public Utilities (water, drainage and wastewater, solid waste), the Seattle Public Library, Seattle Center, the Municipal Court and the Employees' Retirement System: the Seattle Department of Human Resources' wage and classification file of current employees.",
    "Each current employee's department, job title and hourly rate, full-time, part-time and temporary alike, as the file stood when last updated.",
  ],
  excludes: [
    'Some employees: the City says "Exclusions may apply for vulnerable populations" and doesn\'t say how many.',
    "Seattle Public Schools, King County Metro Transit and the Port of Seattle, which are separate governments with their own payrolls; Census's count for the City has no school, transit, airport or seaport employees either.",
    "Wages actually paid: the file has no regular, overtime or other pay, only each employee's hourly rate.",
    "Earlier years: the City replaces the file each month and keeps no past rosters.",
    "Names: the file has them, but they are never downloaded here; every figure was counted on the City's server.",
  ],
};

export const SEA_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in the wage file. The City publishes age, sex and race in a separate staff demographics file, which has no job titles and can't be joined to this one.",
  },
  {
    topic: "benefits" as const,
    text: "Benefits aren't in the file: health insurance, retirement contributions and other employer costs come on top of pay.",
  },
  {
    topic: "hours" as const,
    text: "The file has no hours and no full- or part-time field.",
  },
  {
    topic: "demographics" as const,
    text: "The wage file doesn't say employees' sex, race or ethnicity; the City's separate staff demographics file does, by department only.",
  },
  {
    topic: "other" as const,
    text: "The file has no wages paid (no regular, overtime or other pay), so Seattle's wage and overtime figures can't be shown.",
  },
  {
    topic: "other" as const,
    text: "The file gives every employee an hourly rate, but nothing says who is full-time, so full-time salaries can't be told apart and no pay figures are shown.",
  },
  {
    topic: "other" as const,
    text: "The file has no hire dates, so years of service can't be shown.",
  },
  {
    topic: "other" as const,
    text: "The file is one roster, replaced each month, so the site can't show how the workforce changed from year to year.",
  },
];

/** Plain definitions; `updated` is the roster's last update in words. */
export const seaDefinitions = (updated: string) => ({
  headcount: `Employees are the rows of the City's wage file as last updated on ${updated}, each counted once: the City labels each row a person. Full-time, part-time and temporary employees are all counted. The file has no employee number, so someone listed in two jobs would count twice; the notes say how often a name repeats, as counted on the City's server.`,
  salary:
    'The file gives each employee an hourly rate, "the amount, listed in U.S. dollars, the City of Seattle employee makes per hour", but has no full- or part-time field and no hours, so an hourly rate can\'t be turned into a full-time salary and no salary figure is shown.',
  wages:
    "The file publishes no wages paid: no regular, overtime or other pay. Seattle's wage, overtime and other-pay figures are therefore not available, and are not zero.",
  tenure: "The file has no hire dates, so years of service aren't shown.",
});

/**
 * Employees / Census ASPEP city-government employees. The roster is compared with Census's latest
 * survey (March 2025); run.ts prints the ratio and stops if the figures quoted here stop holding.
 */
export const SEA_ASPEP_BAND = {
  min: 1.0,
  max: 1.18,
  justification:
    "The wage file and Census count the same government: Seattle City Light and Seattle Public Utilities are City departments in both, and neither counts Seattle Public Schools, King County Metro Transit or the Port of Seattle. Department by department the file comes close to Census's functions: City Light's 1,817 employees against Census's 1,794 in electric power, the Library's 659 against 652, Fire's 1,135 against 1,065 and Seattle Public Utilities' 1,611 against 1,471 in water supply, sewerage and solid waste. The file is a roster of November 23, 2026, 20 months after Census's March 2025 survey, and Census's own count grew from 12,607 in March 2023 to 13,318 in March 2025, about 3 percent a year. Census counts only people paid in its March pay period; the roster also lists people on unpaid leave.",
};

export const SEA_TERMS =
  'Public domain: the dataset\'s license is "Public Domain", attribution "Seattle Department of Human Resources", published on data.seattle.gov. The portal\'s Terms of Use (https://data.seattle.gov/stories/s/Terms-of-Use/6ukr-wvup/, read December 15, 2026) say "By using data made available through this site the user agrees to all the conditions stated in the following paragraphs"; data that is, or can be configured as, a list of individuals "is not to be used for a commercial purpose"; they disclaim warranties, say the data is "used at one\'s own risk", and "Unless otherwise indicated, data on this site does not require specific attribution". No indemnity, venue or choice of law: class A in docs/data-terms.md. This site publishes no list of individuals, only counts by department and job title, counted on the City\'s server; no names were downloaded. Nothing was clicked or submitted.';
