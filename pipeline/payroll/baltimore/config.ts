// Baltimore's payroll: the City of Baltimore publishes "Baltimore City Employee Salaries" on Open
// Baltimore (ArcGIS item 0bceed42ed994e65bec410bdf9c383c8, owner baltimore_city), a feature service
// table on services1.arcgis.com: one row per employee and fiscal year, fiscal 2011 to 2025, with
// columns ID (the table's object ID), Name, JobTitle, AgencyID, AgencyName, HireDate, AnnualSalary,
// GrossPay and FiscalYear. The item's description (read December 15, 2026, through
// www.arcgis.com's item API) says it "includes Baltimore City employee salaries and gross pay from
// fiscal year 2011 through last fiscal year and includes employees who were employed on June 30
// of the last fiscal year"; fiscal 2020 and earlier come from the ADP payroll system and fiscal 2023
// combines ADP with Workday. Its change log adds "Youth workers not employed by City removed".
//
// Names are never downloaded. Every request is an ArcGIS statistics query (outStatistics with
// groupByFieldsForStatistics) over the columns other than Name and ID, or a count. Grouping by
// agency, title, hire date, annual salary and gross pay gives the count of employees sharing all
// five, which the adapter spreads back into one record a person (`rowsUrl`). The one place the Name
// column is named is a count-only query (`distinctUrl`) that asks the service how many different
// name and hire-date pairs a year holds, to check that each row is one person; only the count comes
// back.
//
// Checked on December 15, 2026, with the project's User-Agent:
// - services1.arcgis.com answers /robots.txt with HTTP 403 "Invalid URL" from the ArcGIS service
//   itself, not a bot-protection page: no robots.txt (RFC 9309: 4xx), as Baltimore's checkbook
//   (pipeline/checkbooks/md-baltimore/config.ts) found on December 14, 2026. The service's query
//   endpoint is its documented REST API; we keep 1.5 seconds between requests.
// - www.arcgis.com/robots.txt has an empty "User-agent: *" group: the item metadata is allowed.
// - data.baltimorecity.gov (the Hub; robots.txt "Crawl-delay: 60") isn't used.
// No login, form, banner or terms stand in the way, and nothing was clicked or accepted.
//
// Terms: docs/data-terms.md classes Open Baltimore and the City's feature services as A: "No license
// on the items; no terms found (privacy policy only)". The item's licenseInfo and accessInformation
// are empty. The owner's acceptance of class-B terms on December 15, 2026 doesn't apply here.
import { arcgisQueryUrl } from "../../lib/arcgis.ts";
export const BAL = {
  code: "baltimore",
  placeId: "2404000",
  name: "Baltimore",
  publisher: "City of Baltimore",
  itemId: "0bceed42ed994e65bec410bdf9c383c8",
  layer:
    "https://services1.arcgis.com/UWYHeuuJISiGmgXx/arcgis/rest/services/EmployeeSalaries_1/FeatureServer/0",
  item: "https://www.arcgis.com/sharing/rest/content/items/0bceed42ed994e65bec410bdf9c383c8?f=json",
  page: "https://data.baltimorecity.gov/datasets/0bceed42ed994e65bec410bdf9c383c8",
  /** Years read (fiscal 2015 on; see BAL_HELD_BACK and the notes for what is published). */
  firstYear: 2015,
  lastYear: 2025,
  /** The service's maxRecordCount: a statistics query returns at most this many groups a page. */
  pageSize: 2000,
  pauseMs: 1500,
  sourceId: (y: number) => `payroll-baltimore-fy${y}`,
  totalsSourceId: "payroll-baltimore-totals",
  rosterTotalsSourceId: "payroll-baltimore-roster-totals",
  distinctSourceId: "payroll-baltimore-distinct",
  youthSourceId: "payroll-baltimore-youth",
  layerSourceId: "payroll-baltimore-layer",
  itemSourceId: "payroll-baltimore-item",
} as const;

export const BAL_YEARS: readonly number[] = Array.from(
  { length: BAL.lastYear - BAL.firstYear + 1 },
  (_, i) => BAL.firstYear + i,
);

/**
 * Years read but not published, and why (run.ts checks the reason still holds from the cached rows
 * and stops if it doesn't). See the notes.
 * - Fiscal 2020: 1,333 salaried people hired before the year were paid less than a quarter of their
 *   salary, against 7 to 486 in the years shown, and the June 30 count rises by about 1,700 and
 *   falls back the next year: the year appears to list people who left during it, which the City's
 *   description says the file doesn't.
 * Fiscal 2022 is shown although it is 0.85 of Census's count without the schools: Census estimated
 * all of the City's full-time employees in 2022 for want of a survey response, and the file's
 * fiscal 2022 departments are as large as in fiscal 2023, when Census's count agrees again.
 */
export const BAL_HELD_BACK: ReadonlyMap<number, string> = new Map([
  [2020, "appears to list people who left during the year"],
]);

export const BAL_PUBLISHED: readonly number[] = BAL_YEARS.filter((y) => !BAL_HELD_BACK.has(y));

const fy = (y: number) => `FY${y}`;

/**
 * Who is on the payroll on June 30 (the file's own marks of a position held then): a department
 * code, a job title and a pay rate. Rows without them are people paid during the year who had
 * left (title "NA" or an annual salary of 0), the Board of Elections' election judges (agency
 * names ending in "_ELJ") and, in fiscal 2024, rows with agency code "N/A". The same rule as SQL,
 * for the portal's own sums of those rows (`rosterTotalsUrl`); read.ts applies it row by row.
 */
export const ROSTER_WHERE =
  "AgencyID IS NOT NULL AND AgencyID NOT IN ('N/A','NA','') AND AgencyName NOT LIKE '%_ELJ' AND JobTitle IS NOT NULL AND JobTitle NOT IN ('NA','') AND AnnualSalary > 0";

/** Below this, AnnualSalary holds an hourly rate (the most is $150; yearly amounts start at $377). */
export const HOURLY_BELOW = 200;

const query = (params: Record<string, string>) => arcgisQueryUrl(BAL.layer, params);

export const ROW_FIELDS = [
  "AgencyID",
  "AgencyName",
  "JobTitle",
  "HireDate",
  "AnnualSalary",
  "GrossPay",
] as const;

/**
 * One page of a fiscal year's rows, grouped by every column but Name and ID, with the number of
 * employees in each group. Ordered by the grouping columns, so pages are stable.
 */
export const rowsUrl = (year: number, page: number) =>
  query({
    where: `FiscalYear='${fy(year)}'`,
    outStatistics: JSON.stringify([
      { statisticType: "count", onStatisticField: "ID", outStatisticFieldName: "people" },
    ]),
    groupByFieldsForStatistics: ROW_FIELDS.join(","),
    orderByFields: ROW_FIELDS.join(","),
    resultOffset: String(page * BAL.pageSize),
    resultRecordCount: String(BAL.pageSize),
  });

const sums = JSON.stringify([
  { statisticType: "count", onStatisticField: "ID", outStatisticFieldName: "rows" },
  { statisticType: "sum", onStatisticField: "GrossPay", outStatisticFieldName: "gross" },
  { statisticType: "count", onStatisticField: "GrossPay", outStatisticFieldName: "with_gross" },
  { statisticType: "count", onStatisticField: "HireDate", outStatisticFieldName: "with_hire" },
]);

/** The service's own count and gross-pay sum for every fiscal year, all rows. */
export const totalsUrl = query({
  where: "1=1",
  outStatistics: sums,
  groupByFieldsForStatistics: "FiscalYear",
  orderByFields: "FiscalYear",
});

/** The same for the rows on the June 30 roster (ROSTER_WHERE). */
export const rosterTotalsUrl = query({
  where: ROSTER_WHERE,
  outStatistics: sums,
  groupByFieldsForStatistics: "FiscalYear",
  orderByFields: "FiscalYear",
});

/** How many different name and hire-date pairs a year holds: a count only, no names. */
export const distinctUrl = (year: number) =>
  query({
    where: `FiscalYear='${fy(year)}'`,
    returnDistinctValues: "true",
    returnCountOnly: "true",
    outFields: "Name,HireDate",
  });

/** Rows with the youth-program title "Aide Blue Chip", by fiscal year (why the series starts in 2015). */
export const youthUrl = query({
  where: "UPPER(JobTitle) LIKE '%BLUE CHIP%'",
  outStatistics: JSON.stringify([
    { statisticType: "count", onStatisticField: "ID", outStatisticFieldName: "rows" },
  ]),
  groupByFieldsForStatistics: "FiscalYear",
  orderByFields: "FiscalYear",
});

export const layerUrl = `${BAL.layer}?f=json`;

/** The file's columns (layer.json): read.ts stops if any is missing. */
export const BAL_COLUMNS = ["ID", "Name", ...ROW_FIELDS, "FiscalYear"] as const;

/**
 * What the file includes and leaves out: the item's description (read December 15, 2026) and what
 * the file's own agencies show.
 */
export const BAL_COVERAGE = {
  includes: [
    'In the City\'s words, "Baltimore City employee salaries and gross pay from fiscal year 2011 through last fiscal year", for "employees who were employed on June 30" of each fiscal year: each employee\'s annual salary (or hourly rate), gross pay for the year, hire date, job title and agency.',
    "Every agency on the City's payroll: Police, Fire, Public Works, Transportation, Recreation and Parks, Health, the Enoch Pratt Free Library, Housing and Community Development, the Mayor's Office of Employment Development, the State's Attorney's Office, the Sheriff's Office, the Circuit Court, the City Council, the Comptroller, Finance, the Convention Center and the administrative offices.",
  ],
  excludes: [
    "Baltimore City Public Schools, which employs its own staff and runs its own payroll, although Census counts the school system as part of the city government.",
    "Governments in Baltimore with their own payrolls, such as the Housing Authority of Baltimore City, and the State of Maryland's employees who work in the city.",
    'People who left before June 30: the City says the file includes "employees who were employed on June 30". Rows for people paid during the year who had left, and for election judges, which some years hold, are left out here too (see the notes).',
    "Youth workers the City didn't employ: the City's change log says \"Youth workers not employed by City removed\".",
    "Employer costs that aren't pay, such as pension contributions and health insurance: the file holds only salaries and gross pay.",
  ],
};

export const BAL_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in the City's salary file, so the site can't show how old the workforce is or how many are near retirement.",
  },
  {
    topic: "benefits" as const,
    text: "Benefits aren't in the file: pension contributions, health insurance and other employer costs come on top of wages.",
  },
  {
    topic: "hours" as const,
    text: "Hours worked aren't published, only the pay for them, so hourly rates can't be made yearly.",
  },
  {
    topic: "demographics" as const,
    text: "The file doesn't say employees' sex, race or ethnicity.",
  },
  {
    topic: "other" as const,
    text: "The file gives each person's gross pay for the year as one figure, without splitting regular pay from overtime and other pay, so overtime can't be shown. It has no full-time or part-time field and no appointment type, so temporary appointments can't be counted.",
  },
];

export const BAL_DEFINITIONS = {
  headcount:
    "Employees are the people on the City's payroll on June 30, the last day of the fiscal year, as the City's file lists them: each row is one person, and a person is counted if the row has an agency code, a job title and a pay rate. Rows without them (people paid during the year who had left, and election judges) aren't counted.",
  salary:
    "Salary is the annual salary the file gives for people paid a yearly salary, on June 30. People paid by the hour are left out of salaries: from fiscal 2021 on the file gives many of their pay rates as an hourly figure, and without hours it can't be made yearly. Before fiscal 2021 the file gives every pay rate as a yearly figure, so salaries in those years include hourly workers. Some yearly salaries are for part-time jobs, such as crossing guards'.",
  wages:
    "Wages are gross pay: everything the City paid each person on the June 30 roster during the fiscal year (July to June), as one figure. The file doesn't split overtime or other pay from regular pay, and pay to people who left before June 30 isn't in it.",
  tenure:
    "Years since hire count from the hire date in the City's file to June 30. A hire date after June 30 (a rehire recorded later) counts as under one year.",
};

/**
 * Payroll headcount / Census ASPEP city-government employees: 0.43 to 0.53 for the published years
 * (run.ts prints them). Census counts the Baltimore City Public Schools as part of the city
 * government (data/workforce/2404000.json notes: elementary and secondary education is 46 to 51
 * percent of Census's full-time employees). Without Census's elementary and secondary education
 * lines the file's count is 0.97 to 1.04 of Census's in every year but 2022, when Census estimated
 * all of the City's full-time employees (run.ts checks this and stops if it isn't).
 */
export const BAL_ASPEP_BAND = {
  min: 0.42,
  max: 0.58,
  justification:
    "Census counts the Baltimore City Public Schools as part of the city government, and the school system is about half of Census's count, but it employs its own staff on its own payroll, which isn't in the City's file. Leaving out Census's elementary and secondary education lines, the file's June 30 count is 0.97 to 1.04 of Census's March count, except in 2022, when Census estimated all of the City's full-time employees for want of a survey response and the file's count is lower. The rest of the difference is the day counted: Census counts everyone paid in the pay period that includes March 12, and the file the people on the payroll on June 30.",
};

/**
 * Annual gross pay / Census's one-month March payroll: 5.1 to 6.1 for the published years. Against
 * Census's payroll without its elementary and secondary education lines, the year's gross pay is
 * 10.4 to 11.7 times March's in every year but 2022 (run.ts checks and prints it).
 */
export const BAL_WAGE_BAND = {
  min: 4.9,
  max: 6.5,
  justification:
    "The City's file holds a year of gross pay, Census a single March month, and about half of Census's March payroll is the city school system's, which isn't in the file. Against Census's March payroll without its elementary and secondary education lines, the year's gross pay is 10.4 to 11.7 times larger (less in 2022, when Census estimated the City's figures), about the eleven to twelve months of pay that a year holds for the people still on the payroll on June 30: pay to people who left during the year isn't in the file, and people hired during it were paid for part of it. The file has no pension or health insurance costs.",
};

export const BAL_TERMS =
  "Public record, published by the City of Baltimore on Open Baltimore with no license attached to the item (ArcGIS item licenseInfo and accessInformation are empty, read December 15, 2026); no terms of use found (docs/data-terms.md, class A).";
