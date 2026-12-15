// New York City's payroll: the Office of Payroll Administration (OPA) and the Financial Information
// Services Agency (FISA) publish "Citywide Payroll Data (Fiscal Year)" on NYC Open Data
// (data.cityofnewyork.us, dataset k397-673e): one row per employee, agency and title for each
// fiscal year from 2014, with base salary, pay basis, regular, overtime and other pay, the agency
// start date and the status on June 30. The rows carry names (and no employee ID); we never
// download a name (see `rowsQuery`).
//
// Checked on December 15, 2026, with the project's User-Agent: data.cityofnewyork.us's robots.txt
// has a single "*" group (Crawl-delay: 1) that disallows browse, search, login and OData paths, not
// /resource/ or /api/views/; no group names our agent or any of Claude's. The SODA endpoint
// (/resource/k397-673e) answers directly: no login, form, banner or terms to click. The dataset has
// no license (its license field is empty). The portal's Terms of Use page (www.nyc.gov/opendata)
// answered with an Akamai 403, so the terms could not be read; see docs/payroll-requests.md.
export const NYC = {
  code: "nyc",
  placeId: "3651000",
  name: "New York City",
  publisher: "New York City Office of Payroll Administration",
  host: "https://data.cityofnewyork.us",
  dataset: "k397-673e",
  page: "https://data.cityofnewyork.us/d/k397-673e",
  /** First and last fiscal years read: every year the dataset holds (FY2014 to FY2026). */
  firstYear: 2014,
  lastYear: 2026,
  /** robots.txt: Crawl-delay 1; we wait a little longer. */
  pauseMs: 1500,
  sourceId: (fy: number) => `payroll-nyc-opa-fy${fy}`,
  totalsSourceId: "payroll-nyc-opa-totals",
  agenciesSourceId: "payroll-nyc-opa-agencies",
  pageSourceId: "payroll-nyc-opa-page",
} as const;

/**
 * Leave statuses that mean the person was on the payroll on June 30. "CEASED" is the only one left
 * out. "SEASONAL" is a seasonal appointee between seasons (mostly CUNY adjuncts and Parks
 * lifeguards and aides), still appointed, so counted, and counted as temporary.
 */
export const NYC_ON_PAYROLL = new Set(["ACTIVE", "ON LEAVE", "ON SEPARATION LEAVE", "SEASONAL"]);
export const NYC_STATUSES = new Set([...NYC_ON_PAYROLL, "CEASED"]);

/**
 * Pay basis to schedule. The file has no full- or part-time field; its pay basis is the nearest
 * thing. Only per annum salaries are yearly rates; the file gives no hours or days to make an
 * hourly or daily rate yearly, so those positions have no annual rate.
 */
export const NYC_PAY_BASIS: Record<string, { schedule: "full_time" | "part_time" | "other" }> = {
  "per Annum": { schedule: "full_time" },
  "Prorated Annual": { schedule: "part_time" },
  "per Hour": { schedule: "other" },
  "per Day": { schedule: "other" },
};

/**
 * Agency names the FY2014 file writes without its payroll number (every other FY2014 row has one),
 * mapped to the number the same agency carries in later years.
 */
export const NYC_AGENCY_ALIASES: Readonly<Record<string, string>> = {
  "Police Department": "56",
  "Manhattan DA": "901",
  "Bronx DA": "902",
  "Kings DA": "903",
  "Queens DA": "904",
  "Richmond DA": "905",
  "Spec Narcs-DA": "906",
};

/** Agency start dates outside these years are placeholders (1901-01-01, 9999-12-31): unknown. */
export const NYC_START_YEARS = { min: 1930 } as const;

const resource = (format: "csv" | "json", query: string) =>
  `${NYC.host}/resource/${NYC.dataset}.${format}?${new URLSearchParams({ $query: query }).toString().replace(/\+/g, "%20")}`;

/** A row whose name is missing or redacted ("XXX", NOTE 2 of the dataset) is its own person. */
const REDACTED =
  "last_name IS NULL OR first_name IS NULL OR upper(last_name) like '%XXX%' OR upper(first_name) like '%XXX%'";

/**
 * One fiscal year's rows, without names. The person key is computed on the portal: the smallest
 * Socrata row identifier among the year's rows with the same last name, first name, middle initial
 * and agency start date (a teacher also paid per session has both rows under one start date). Only
 * that opaque identifier comes back; the names never leave the portal. The start date comes back
 * as yyyymmdd. Ordered by row identifier, so a rerun gets the same bytes.
 */
export const rowsQuery = (fy: number) =>
  [
    `SELECT case(${REDACTED}, :id, true, min(:id) OVER (PARTITION BY last_name, first_name, mid_init, agency_start_date)) AS person`,
    "payroll_number, agency_name",
    "date_extract_y(agency_start_date)*10000 + date_extract_m(agency_start_date)*100 + date_extract_d(agency_start_date) AS start",
    "title_description, leave_status_as_of_june_30 AS status, pay_basis, base_salary",
    "regular_gross_paid, total_ot_paid, total_other_pay",
  ].join(", ") + ` WHERE fiscal_year = ${fy} ORDER BY :id LIMIT 2000000`;
export const rowsUrl = (fy: number) => resource("csv", rowsQuery(fy));

/** The portal's own sums by year, for the source_total check and the row counts. */
export const totalsQuery =
  "SELECT fiscal_year, count(*) AS rows, sum(regular_gross_paid) AS regular, sum(total_ot_paid) AS overtime, sum(total_other_pay) AS other GROUP BY fiscal_year ORDER BY fiscal_year LIMIT 100";
export const totalsUrl = resource("json", totalsQuery);

/** Every payroll number and agency name the file uses, with the last year each pair appears. */
export const agenciesQuery =
  "SELECT payroll_number, agency_name, max(fiscal_year) AS last_year, count(*) AS rows GROUP BY payroll_number, agency_name ORDER BY payroll_number, agency_name LIMIT 5000";
export const agenciesUrl = resource("json", agenciesQuery);

/**
 * What the file includes and leaves out. The includes are OPA's dataset description and data
 * dictionary (read December 15, 2026); the excludes are OPA's notes plus what the file's own list of
 * payroll agencies shows.
 */
export const NYC_COVERAGE = {
  includes: [
    "Every City employee paid through the City's Personnel Management System, in OPA's words \"every city employee\": mayoral agencies, the elected offices, the City Council, the District Attorneys, the Department of Education (in seven payroll agencies), the City University's community colleges and the New York City Housing Authority.",
    "Full-time, part-time, hourly, per diem, per session and seasonal workers, and the Board of Elections' poll workers, each with the year's regular, overtime and other pay.",
  ],
  excludes: [
    "Public bodies that run their own payrolls: the file has no NYC Health + Hospitals, MTA New York City Transit, public library or School Construction Authority rows.",
    "Raises during the year: OPA says only each employee's final base salary at the end of the fiscal year is shown.",
    "Names of Police Department and District Attorney staff whose identities are protected (OPA redacts them); their pay is still in the file.",
  ],
};

export const NYC_GAPS = [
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
    text: "The file has regular and overtime hours, but they aren't used: the Department of Education's rows record none, and OPA says overtime hours before fiscal 2023 counted some hours twice.",
  },
  {
    topic: "demographics" as const,
    text: "The file doesn't say employees' sex, race or ethnicity.",
  },
  {
    topic: "other" as const,
    text: "The file has no employee ID. Rows are tied to one person by name and agency start date, matched on the City's portal, so two people with the same name who started the same day count once, and someone who moved agencies during the year counts in each.",
  },
];

export const NYC_DEFINITIONS = {
  headcount:
    "Employees are the people on the City's payroll on June 30, the last day of the fiscal year: everyone whose status that day is active, on leave, on separation leave or seasonal, each counted once. Someone with two rows, such as a teacher also paid per session, is counted in the row with an annual salary.",
  salary:
    "Full-time salary is the base salary of each position paid per annum on June 30 (the year's last rate, so raises during the year aren't shown). Hourly, per diem and part-time (prorated annual) positions are left out: the file gives no hours or days to make their rates yearly.",
  wages:
    "Wages are what the City paid in the fiscal year: regular gross pay, overtime, and other pay (differentials, lump sums, uniform and meal allowances, retroactive raises, settlements and bonuses). Refunds and corrections can make a figure negative.",
  tenure:
    "Years since hire count from the date the employee started at their current agency, not their first City job, to June 30. Placeholder dates (1901 and 9999) count as unknown.",
};

/**
 * Payroll headcount / Census ASPEP city-government employees. Census's city government includes
 * transit, hospital and library workers (MTA New York City Transit, NYC Health + Hospitals and the
 * public libraries, about 94,000 people in March 2025; ASPEP's transit, hospitals and libraries
 * lines), which aren't on the City's payroll; the payroll counts everyone on it on June 30,
 * including poll workers, per session and per diem staff. Observed: 0.8768 to 0.9382.
 */
export const NYC_ASPEP_BAND = {
  min: 0.85,
  max: 1.0,
  justification:
    "Census's city government count includes transit, hospital and library workers (about 94,000 in March 2025: MTA New York City Transit, NYC Health + Hospitals and the public libraries), who are paid outside the City's payroll. The City's file counts everyone on its payroll on June 30, including 29,000 to 44,000 poll workers and the Department of Education's per diem and per session staff, whom a March pay period counts only if they were paid in it. The first difference is the larger, so the file holds about nine-tenths of Census's count every year (0.88 to 0.94 for fiscal 2014 to 2025).",
};

/** Annual wages / Census's one-month March payroll. */
export const NYC_WAGE_BAND = {
  min: 8.5,
  max: 10.5,
  justification:
    "A year is about 12 months of pay, so the same people would give about 12; the City's file leaves out transit, hospital and library workers, whom Census counts (about a fifth of its March 2025 payroll), so the year's wages come to 9.3 to 9.8 months of Census's March payroll for fiscal 2014 to 2025.",
};

export const NYC_TERMS =
  "Public data published by the City of New York on NYC Open Data (Office of Payroll Administration); the dataset carries no license. NYC Open Data's Terms of Use page answered the workspace with an Akamai 403 on December 15, 2026, so they couldn't be read; nothing was accepted or clicked.";
