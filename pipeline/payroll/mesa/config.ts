// Mesa's payroll: the City of Mesa's Human Resources Department publishes "Employee Demographics:
// Job Title (Public)" on data.mesaaz.gov (Socrata view tvk9-xjpp, created July 31, 2024, of the
// City's employee demographics dataset). Read on December 16, 2026:
//
// - Description: "Filtered view of current employees as of dataset refresh date and includes
//   employee job title, department name, EEO Category and Sworn status. This view redacts age
//   group, race/ethnicity, gender and date of hire." Attribution "Human Resources"; license "See
//   Terms of Use"; data last updated December 7, 2026 (the metadata's dataUpdatedAt, 16:12 UTC).
//   The metadata states no refresh frequency.
// - Five columns, 5,314 rows, none blank: department ("Department where the employee works"),
//   job_title ("Current job title of employee"), eeoc_classification, sworn and municipality (all
//   "City of Mesa"). No name, employee number, pay, hours, hire date, full- or part-time field or
//   appointment type; no earlier rosters are kept.
// - The City's "Current Employee Count" (49db-jtmk, "This transformed view counts the number of
//   current employees", same parent dataset and update) gives one number, read as a published
//   cross-check.
// - The City's "Employee Turnover" (6b4j-9t77, Human Resources, monthly) gives each month's
//   "city_employees" ("The number of people employed/paid directly by the City of Mesa"), police
//   and fire counts, July 2017 on; read as counts only, for the notes.
//
// The inventory (data/inventory/0446000.json) lists City Expenditures (vdg8-dx96), whose payroll
// postings give pay by department and pay type for fiscal 2016 to 2027 but no people. A payroll
// file here needs a headcount by department, so those postings aren't used; see
// docs/payroll-requests.md (Mesa). Fiscal 2027 (July 2026 to June 2027) is under way and would be
// held back in any case.
//
// The roster has no names at all, so nothing personal can be downloaded; every query still groups
// or counts on the City's server (SoQL GROUP BY and count).
//
// Robots (checked December 16, 2026, with the project's User-Agent): data.mesaaz.gov's robots.txt
// has one group, "User-agent: *", with "Crawl-delay: 1" and Disallows for catalog searches
// (/browse, /catalog, /facet with query strings), /OData.svc/, /api/odata/, /api/collocate*, /login
// and a few others; /resource/ and /api/views/ aren't among them. No group names our agent or any
// of Claude's. The SODA endpoint answers directly: no login, form, banner or click-through.
//
// Terms (docs/data-terms.md, "City of Mesa open data", class B): the portal's license agreement
// binds by "viewing, downloading or using any of the Data" and has an indemnity, a duty to defend
// and Arizona law; the owner accepted every class-B host's terms on December 15, 2026. The City's
// web content is under CC BY-NC-SA 3.0 US (data/checkbooks/LICENSES.md, Mesa), recorded too.

export const MESA = {
  code: "mesa",
  placeId: "0446000",
  name: "Mesa",
  publisher: "City of Mesa, Human Resources Department",
  host: "https://data.mesaaz.gov",
  dataset: "tvk9-xjpp",
  countView: "49db-jtmk",
  turnover: "6b4j-9t77",
  page: "https://data.mesaaz.gov/d/tvk9-xjpp",
  termsPage: "https://data.mesaaz.gov/stories/s/Terms-of-Use-page/2dcd-j2nx/",
  /** robots.txt asks Crawl-delay: 1; we keep 1.5 seconds. */
  pauseMs: 1500,
  rawDir: "data/raw/payroll/mesa",
  metaSourceId: "payroll-mesa-metadata",
  groupsSourceId: "payroll-mesa-groups",
  departmentsSourceId: "payroll-mesa-departments",
  countSourceId: "payroll-mesa-count",
  turnoverSourceId: "payroll-mesa-turnover",
} as const;

const resource = (dataset: string, query: string) =>
  `${MESA.host}/resource/${dataset}.json?${new URLSearchParams({ $query: query }).toString().replace(/\+/g, "%20")}`;

/** A dataset's metadata (license, last update); no column contents. */
export const metaUrl = (dataset: string) => `${MESA.host}/api/views/metadata/v1/${dataset}`;

/** Employees by department and job title, counted on the server. */
export const groupsQuery =
  "SELECT department, job_title, count(*) AS n GROUP BY department, job_title ORDER BY department, job_title LIMIT 50000";
export const groupsUrl = resource(MESA.dataset, groupsQuery);

/** Employees by department and sworn status, counted on the server. */
export const departmentsQuery =
  "SELECT department, sworn, count(*) AS n GROUP BY department, sworn ORDER BY department, sworn LIMIT 1000";
export const departmentsUrl = resource(MESA.dataset, departmentsQuery);

/** The roster's rows, filled cells, departments, job titles and municipalities. */
export const totalsQuery =
  "SELECT count(*) AS n, count(department) AS with_department, count(job_title) AS with_title, count(distinct department) AS departments, count(distinct job_title) AS titles, count(distinct municipality) AS municipalities, max(municipality) AS place";
export const totalsUrl = resource(MESA.dataset, totalsQuery);

/** The City's own count of current employees (a transformed view with one number). */
export const countQuery = "SELECT count_control_id";
export const countUrl = resource(MESA.countView, countQuery);

/** The turnover file's monthly employee counts (no terminations or rates). */
export const turnoverQuery =
  "SELECT month_end_date, city_employees, police_employees, fire_employees ORDER BY month_end_date LIMIT 1000";
export const turnoverUrl = resource(MESA.turnover, turnoverQuery);

/**
 * The year a roster is filed under: the calendar year of its last update, as every roster in the
 * layer is. The City numbers no years for this view (one list of current employees).
 */
export const MESA_BASIS = { kind: "calendar" } as const;

/**
 * What the roster includes and leaves out. The includes are the view's description and columns
 * (read December 16, 2026); the excludes are what its description and columns leave out, and
 * Census's functions for the City (data/workforce/0446000.json).
 */
export const MESA_COVERAGE = {
  includes: [
    "Every department of the City of Mesa, including Police, Mesa Fire and Medical, Water Resources, Energy Resources (the City's electric and gas utilities), Solid Waste, Falcon Field Airport, Transit Services, Library Services, Arts and Culture, the Municipal Court and the City Attorney: the Human Resources Department's list of current employees.",
    "Each current employee's department and job title, sworn and civilian, full-time, part-time and seasonal alike, as the list stood when last updated.",
  ],
  excludes: [
    "Pay of any kind: the list has no pay rates and no wages paid.",
    "Hire dates, ages, sex and race, which the City removes from this public view.",
    "Mesa Public Schools and Valley Metro, which are separate governments with their own payrolls; Census's count for the City has no school employees either.",
    "Earlier years: the view lists current employees only and keeps no past lists.",
  ],
};

export const MESA_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in the list: the City removes age group, sex, race and hire date from this public view.",
  },
  {
    topic: "benefits" as const,
    text: "Benefits aren't in the list: health insurance, retirement contributions and other employer costs.",
  },
  {
    topic: "hours" as const,
    text: "The list has no hours and no full- or part-time field. Some job titles end in a mark such as PT or SEASONAL, which the notes count, but a title isn't an appointment type.",
  },
  {
    topic: "demographics" as const,
    text: "The list doesn't give employees' sex, race or ethnicity; the City publishes those in separate views, without job titles.",
  },
  {
    topic: "other" as const,
    text: "The list has no pay at all: no pay rates and no wages paid, so Mesa's pay figures can't be shown. The City's ledger of expenditures records payroll costs by department and pay type each fiscal year, but without people, so it can't be matched to this list.",
  },
  {
    topic: "other" as const,
    text: "The list has no hire dates, so years of service can't be shown.",
  },
  {
    topic: "other" as const,
    text: "The list is of current employees only, so the site can't show how the workforce changed from year to year.",
  },
];

/** Plain definitions; `updated` is the roster's last update in words. */
export const mesaDefinitions = (updated: string) => ({
  headcount: `Employees are the rows of the City's list of current employees as last updated on ${updated}, each counted once: the list has a row for each current employee, and its total equals the City's own count of current employees. Full-time, part-time, seasonal, sworn and civilian employees are all counted.`,
  salary: "The list has no pay rates, so no salary figure is shown, and none is zero.",
  wages:
    "The list publishes no wages paid: no regular, overtime or other pay. Mesa's wage, overtime and other-pay figures are therefore not available, and are not zero.",
  tenure: "The City removes hire dates from this public view, so years of service aren't shown.",
});

/**
 * Employees / Census ASPEP city-government employees. The roster is compared with Census's latest
 * survey (March 2025); run.ts prints the ratio and stops if the figures quoted here stop holding.
 */
export const MESA_ASPEP_BAND = {
  min: 1.0,
  max: 1.2,
  justification:
    "The list and Census count the same government: the City's police, fire, utilities, airport, libraries and parks are City departments in both, and neither counts Mesa Public Schools. Department by department the list comes close to Census's functions: Solid Waste's 150 employees against Census's 150 in solid waste management, Water Resources' 282 against 279 in water supply and sewerage, Energy Resources' 141 against 134 in electric power and gas supply, and Mesa Fire and Medical's 842 against 808 in fire protection. The list is of December 7, 2026, 21 months after Census's March 2025 survey, and the City's own monthly count of employees rose from 4,459 in March 2025 to 4,574 in November 2026. The rest is part-time and seasonal work: Census counted 432 part-time employees in March 2025, 353 of them in parks and recreation, while the list, kept in December, has 830 employees in Parks, Recreation and Community Facilities against Census's 655 in parks and recreation, and 809 employees whose job titles are marked part-time or seasonal, 670 of them in that department.",
};

export const MESA_TERMS =
  'Creative Commons Attribution-NonCommercial-ShareAlike 3.0 United States (https://creativecommons.org/licenses/by-nc-sa/3.0/us/), as data/checkbooks/LICENSES.md records for Mesa: the dataset\'s license is "See Terms of Use", and City of Mesa web content is under this license (non-commercial, share-alike). Attribution: City of Mesa open data portal (data.mesaaz.gov), Human Resources. The portal\'s license agreement (https://data.mesaaz.gov/stories/s/Terms-of-Use-page/2dcd-j2nx/, read December 16, 2026) says the user "expressly accepts and agrees to the terms and conditions of this License by entering the City site and thereafter viewing, downloading or using any of the Data", that the user "will indemnify, defend at his/her sole cost and expense, and hold harmless the City", that the City is to be listed as the source, and that Arizona law governs: class B in docs/data-terms.md, accepted by the site owner on December 15, 2026. This site publishes only counts by department and job title, counted on the City\'s server; the list has no names. Nothing was clicked or submitted.';
