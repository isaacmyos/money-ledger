// New York State's workforce file: the Department of Civil Service's "Title and Salary Listing" on
// data.ny.gov (Socrata dataset t3vp-5tka, created September 8, 2014). Read on December 16, 2026,
// from the dataset's metadata (/api/views/t3vp-5tka.json and /api/views/metadata/v1/t3vp-5tka):
//
// - Description: "The Title and Salary Listing is a compilation of job titles under the
//   jurisdiction of the Department of Civil Service." Disclaimer: "The Title and Salary Plan is the
//   complete listing of job titles and salary grades in the Classified Civil Service". Notes:
//   "Positions in the State Police are not included in this dataset as that information is
//   maintained by the State Police." Posting Frequency "Semi-annually", Time Period "Current",
//   Granularity "Title", Dataset Owner "New York State Department of Civil Service"; no license;
//   data last updated October 2, 2026 (dataUpdatedAt, 12:25 UTC).
// - One row per title (4,729 rows, 4,729 title codes): title code and name, salary grade,
//   jurisdictional class, negotiating unit, federal occupational code, job level ("Codes exist only
//   for certain title types"), agency code and name ("Five digit code that indicates where the
//   position(s) are located. A value of XXXXX means that the positions exist in more than one
//   agency."), filled_positions ("Number of positions filled when report was run") and the title's
//   effective date. No names, employee numbers, pay rates, wages, hire dates, schedule or
//   appointment type: a count of filled positions by title, each title under one agency or under
//   "Multiple Agencies". No earlier listings are kept.
//
// Nothing personal is in the file, and nothing is downloaded row by row anyway: every figure is a
// SoQL sum on the State's server (filled positions by agency and title, by agency, and in total).
//
// Context, from other official datasets on data.ny.gov, counted on the server (no names exist in
// them): SUNY System Administration's "State University of New York (SUNY) Employees By Employment
// Status: Beginning Fall 2011" (r7v3-sp8n), employees by campus sector, for the Census comparison.
// Not used as layers: the Authorities Budget Office's "Salary Information for State Authorities"
// (unag-2p27) and the MTA's "MTA Employee Payroll: Beginning 2025" (kcjb-nf3e) are row-level pay
// of public authorities, each on its own fiscal or monthly basis, not the agencies this listing
// counts; joining them would mix dates and scopes in one count (docs/payroll-requests.md).
//
// Robots (checked December 16, 2026, with the project's User-Agent): data.ny.gov's robots.txt has
// one group, "User-agent: *", with "Crawl-delay: 1" and Disallows for catalog searches (/browse,
// /catalog, /facet, /page with query strings), /OData.svc/, /api/odata/, /api/collocate*, /login,
// /tiles/ and a few others; /resource/ and /api/views/ aren't among them. No group names our agent
// or any of Claude's. The SODA endpoint answers directly: no login, form, banner or click-through.
// Not on the reviewed API allowlist, and needs no exemption. 1.5 seconds between requests. The
// Department's own site (www.cs.ny.gov, linked from the metadata) is not read: its "*" group lists
// "Disallow: http://www.cs.ny.gov/", which we take as a Disallow of the whole host.
//
// Terms (docs/data-terms.md, "New York State (data.ny.gov, OPEN-NY)", class B): OPEN-NY's Terms of
// Use bind by use, with an indemnity and venue in Albany County; the site owner accepted every
// class-B host's terms on December 15, 2026.

export const NY = {
  code: "ny",
  placeId: "36",
  name: "New York",
  publisher: "New York State Department of Civil Service",
  host: "https://data.ny.gov",
  dataset: "t3vp-5tka",
  suny: "r7v3-sp8n",
  page: "https://data.ny.gov/d/t3vp-5tka",
  termsPage: "https://data.ny.gov/dataset/OPEN-NY-Terms-Of-Use/77gx-ii52",
  /** robots.txt asks Crawl-delay: 1; we keep 1.5 seconds. */
  pauseMs: 1500,
  rawDir: "data/raw/payroll/ny",
  metaSourceId: "payroll-ny-metadata",
  groupsSourceId: "payroll-ny-groups",
  agenciesSourceId: "payroll-ny-agencies",
  totalsSourceId: "payroll-ny-totals",
  sunySourceId: "payroll-ny-suny",
} as const;

const resource = (dataset: string, query: string) =>
  `${NY.host}/resource/${dataset}.json?${new URLSearchParams({ $query: query }).toString().replace(/\+/g, "%20")}`;

/** The dataset's metadata (description, posting frequency, last update); no column contents. */
export const metaUrl = (dataset: string) => `${NY.host}/api/views/metadata/v1/${dataset}`;

/**
 * Filled positions by agency and title, summed on the server, with the title's job level and
 * jurisdictional class (for the notes). Titles with no filled position are left out.
 */
export const groupsQuery =
  "SELECT agency_code, agency_description, title_name, level_description, jurisdictional_classification_description, sum(filled_positions) AS n WHERE filled_positions > 0 GROUP BY agency_code, agency_description, title_name, level_description, jurisdictional_classification_description ORDER BY agency_code, title_name LIMIT 50000";
export const groupsUrl = resource(NY.dataset, groupsQuery);

/** Titles and filled positions by agency, summed on the server: the cross-check by agency. */
export const agenciesQuery =
  "SELECT agency_code, agency_description, count(*) AS titles, sum(filled_positions) AS n GROUP BY agency_code, agency_description ORDER BY agency_code LIMIT 1000";
export const agenciesUrl = resource(NY.dataset, agenciesQuery);

/** The listing's titles, titles with a filled position, filled positions and agency codes. */
export const totalsQuery =
  "SELECT count(*) AS titles, sum(case(filled_positions > 0, 1, true, 0)) AS filled_titles, sum(filled_positions) AS n, count(distinct title_code) AS codes, count(distinct agency_code) AS agencies";
export const totalsUrl = resource(NY.dataset, totalsQuery);

/** SUNY's employees by fall and campus sector, summed on the server. */
export const sunyQuery =
  "SELECT year, sector, sum(all_employees_total) AS total, sum(faculty_total) AS faculty, sum(professional_employees_non_faculty_total) AS professional, sum(other_employees_total) AS other GROUP BY year, sector ORDER BY year, sector LIMIT 1000";
export const sunyUrl = resource(NY.suny, sunyQuery);

/**
 * The year the listing is filed under: the calendar year of its last update. The Department
 * numbers no years for it (one current listing, replaced about twice a year).
 */
export const NY_BASIS = { kind: "calendar" } as const;

/** The agency code the listing gives a title whose positions are in more than one agency. */
export const MULTIPLE = "XXXXX";

/**
 * What the file includes and leaves out. The includes are the dataset's description, disclaimer
 * and columns (read December 16, 2026); the excludes are what its agencies and columns show (no
 * court, Legislature, MTA or Power Authority agency; no professor or lecturer title) and its own
 * notes.
 */
export const NY_COVERAGE = {
  includes: [
    "Filled positions in every title under the jurisdiction of the Department of Civil Service: the classified civil service of the State's executive departments, offices, boards and commissions, including the State's psychiatric centers, developmental disabilities services, prisons and parks, the State Insurance Fund, the Thruway Authority and Canal Corporation, and SUNY's classified staff (nurses, clerical, maintenance and other civil service titles at its campuses and hospitals).",
    'Each title\'s filled positions as the listing stood when the Department last updated it, full-time, part-time and seasonal alike, under the agency that has them, or under "Multiple Agencies" when the title is used in more than one.',
    "The Division of State Police's titles, troopers among them, although the dataset's notes say State Police positions are not included.",
  ],
  excludes: [
    "The courts (the Unified Court System) and the Legislature, which have no agency in the listing.",
    "SUNY's faculty and professional staff: the listing has no professor or lecturer title.",
    "Public authorities that keep their own payrolls and have no agency in the listing, such as the Metropolitan Transportation Authority and the Power Authority.",
    'Which agency employs the positions in titles used by more than one agency: the listing puts each such title under "Multiple Agencies", 48 percent of all filled positions.',
    "Pay of any kind: the listing gives each title a salary grade, not a salary or wages paid.",
    "Earlier years: the Department replaces the listing about twice a year and keeps no past listings.",
  ],
};

export const NY_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in the listing: it counts filled positions by title, with nothing about the people in them.",
  },
  {
    topic: "benefits" as const,
    text: "Benefits aren't in the listing: health insurance, retirement contributions and other employer costs.",
  },
  {
    topic: "hours" as const,
    text: "The listing has no hours and no full- or part-time field.",
  },
  {
    topic: "demographics" as const,
    text: "The listing doesn't say employees' sex, race or ethnicity.",
  },
  {
    topic: "other" as const,
    text: "The listing has no pay: each title has a salary grade, but no salary, pay rate or wages paid, so New York's pay figures can't be shown.",
  },
  {
    topic: "other" as const,
    text: "The listing has no hire dates, so years of service can't be shown.",
  },
  {
    topic: "other" as const,
    text: "The listing is one count, replaced about twice a year, so the site can't show how the workforce changed from year to year.",
  },
];

/** Plain definitions; `updated` is the listing's last update in words. */
export const nyDefinitions = (updated: string) => ({
  headcount: `Employees are the filled positions in the Department of Civil Service's Title and Salary Listing as last updated on ${updated}, summed over every title: "Number of positions filled when report was run". Full-time, part-time and seasonal positions all count. The listing counts positions, not people, so someone holding two positions would count twice. A title used by more than one agency is counted once, under "Multiple Agencies", since the listing doesn't split it by agency.`,
  salary:
    "The listing gives each title a two-character salary grade, not a salary: no pay rate is published for any position, so no salary figure is shown.",
  wages:
    "The listing publishes no wages paid: no regular, overtime or other pay. New York's wage, overtime and other-pay figures are therefore not available, and are not zero.",
  tenure: "The listing has no hire dates, so years of service aren't shown.",
});

/**
 * Filled positions / Census ASPEP state government employees. The listing is compared with Census's
 * latest survey (March 2025); run.ts works out the figures quoted here and stops if they change.
 */
export const NY_ASPEP_BAND = {
  min: 0.48,
  max: 0.6,
  justification:
    "The listing counts the classified civil service of the State's executive agencies; Census counts the whole state government, and much of it is outside the listing. Of Census's 277,366 state employees in March 2025, 79,926 work in higher education: SUNY reports 70,151 employees at its state-operated campuses and System Administration in fall 2025, while the listing has no professor or lecturer title and 5,872 filled positions under SUNY's own agency code. Another 20,919 work in judicial and legal functions, mostly the courts, which have no agency in the listing; and 20,500 in transit, electric power, ports and airports, run by public authorities with their own payrolls, such as the MTA and the Power Authority, which have no agency in it either. Without those functions Census counts 156,021 employees, and the listing's filled positions are 0.96 of that. The listing is of October 2, 2026, 19 months after Census's survey.",
};

export const NY_TERMS =
  'No license is attached to the dataset (attribution: New York State Department of Civil Service); public information of a New York State agency, published on data.ny.gov (OPEN-NY). OPEN-NY\'s Terms of Use (https://data.ny.gov/dataset/OPEN-NY-Terms-Of-Use/77gx-ii52) say "Using Content from OPEN-NY constitutes your agreement and acceptance of these terms", ask users to "defend, indemnify and hold harmless the State", and set venue in Albany County. Class B in docs/data-terms.md; the site owner accepted the terms of every class-B host on December 15, 2026. The listing holds no names; every figure was summed on the State\'s server. Nothing was clicked or submitted on the portal.';
