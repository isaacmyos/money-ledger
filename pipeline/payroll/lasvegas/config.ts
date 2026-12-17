// Las Vegas's payroll: the City of Las Vegas publishes "Employee Compensation" (ArcGIS item
// b70f465f81df4bda96ecefbd600215b4, owner Opendata_lasvegas) on its open data site: one table behind
// the hosted feature service Employee_Compensation on services1.arcgis.com. In the item's own words
// it "offers a yearly breakdown of compensation for employees of the City of Las Vegas", with "base
// salary, gross wages, overtime, annual buybacks, and employer-paid retirement contributions",
// "updated annually after the close of each calendar year". The item says the data begin in 2012;
// the table holds the years ending December 31, 2016 to December 31, 2025. Columns: Person_Name,
// Organization, Job, Work_Group, Gross_Wages, Base_Salary, Longevity_Pay, Overtime, Other,
// Seperation_Pay (sic), Annual_Buybacks, PERS_Contributions, ER_Paid and Year_Ending (a date,
// December 31 of the year), with ArcGIS's ObjectId and editor-tracking columns. The item and the
// layer define no column further; meanings below are checked against the values (run.ts).
//
// ONE COPY OF EACH YEAR. The City's checkbook table on the same host holds about 75 copies of the
// checkbook (pipeline/checkbooks/nv-las-vegas/config.ts), so we checked this one for repeats on
// December 15, 2026: 41,491 rows, each year a single run of ObjectIds loaded in one go (one
// CreationDate a year; two ObjectIds missing in 2016 and 2019 and one in 2023, rows deleted after
// loading), with as many distinct names as rows in six years and one or two fewer in
// 2016, 2017, 2018 and 2021, where those rows differ in organization or job; no row repeats
// another's name, organization, job, work group and pay. A gap of 3,932 ObjectIds between the 2016
// and 2020 runs, the size of the 2021 year, is an earlier load of 2021 that was deleted, not a
// copy still in the table. run.ts checks all of this again on every run. One more row, dated
// January 1, 2026, has "-" for its organization, job and work group and no pay: a placeholder,
// left out (run.ts expects exactly one).
//
// The file has names and no employee ID. We never request Person_Name: the service's
// queryAnalytic operation computes MIN(ObjectId) OVER (PARTITION BY Person_Name, Year_Ending) on the
// server, so only a row number comes back as the person key, as Nashville's adapter does
// (docs/payroll-requests.md, request 21). The per-year count of distinct names comes from a
// returnDistinctValues + returnCountOnly query, which returns a count and no name.
//
// Checked on December 15, 2026, with the project's User-Agent: services1.arcgis.com answers
// /robots.txt with ArcGIS's own HTTP 403 "Invalid URL" (no robots.txt; no CDN bot block; allowed
// under RFC 9309, as for the City's checkbook and the other ArcGIS hosts); www.arcgis.com serves
// "User-agent: *" with no Disallow. No group names our agent or any of Claude's. The query
// endpoints answer directly: no login, form, banner or terms to click.
//
// Terms: the item has no license; its licenseInfo is the City's disclaimer of warranty and
// liability, which asks nothing of the user. docs/data-terms.md lists the City's hosts as class C
// (the open data site, opendata.lasvegasnevada.gov, doesn't answer, and lasvegasnevada.gov links no
// terms), so no terms were read beyond the item's and none were accepted; the owner's acceptance
// of December 15, 2026 covers class-B hosts and doesn't apply here.
import { arcgisQueryUrl } from "../../lib/arcgis.ts";
export const LV = {
  code: "lasvegas",
  placeId: "3240000",
  name: "Las Vegas",
  publisher: "City of Las Vegas",
  layer:
    "https://services1.arcgis.com/F1v0ufATbBQScMtY/arcgis/rest/services/Employee_Compensation/FeatureServer/0",
  item: "b70f465f81df4bda96ecefbd600215b4",
  itemUrl:
    "https://www.arcgis.com/sharing/rest/content/items/b70f465f81df4bda96ecefbd600215b4?f=json",
  firstYear: 2016,
  lastYear: 2025,
  /** The service's maxRecordCount: rows a page. */
  pageSize: 2000,
  /** No crawl delay is published; we keep three seconds between requests. */
  pauseMs: 3000,
  rawDir: "data/raw/payroll/lasvegas",
  rowsSourceId: "payroll-lasvegas-compensation-rows",
  totalsSourceId: "payroll-lasvegas-compensation-totals",
  namesSourceId: "payroll-lasvegas-compensation-people",
  itemSourceId: "payroll-lasvegas-compensation-item",
} as const;

export const LV_YEARS: readonly number[] = Array.from(
  { length: LV.lastYear - LV.firstYear + 1 },
  (_, i) => LV.firstYear + i,
);

/** The columns read: never Person_Name. */
export const ROW_FIELDS = [
  "ObjectId",
  "Year_Ending",
  "Organization",
  "Job",
  "Work_Group",
  "Gross_Wages",
  "Base_Salary",
  "Longevity_Pay",
  "Overtime",
  "Other",
  "Seperation_Pay",
  "Annual_Buybacks",
  "PERS_Contributions",
  "ER_Paid",
] as const;

/** The numeric columns the server sums. */
export const SUM_FIELDS = [
  "Gross_Wages",
  "Base_Salary",
  "Longevity_Pay",
  "Overtime",
  "Other",
  "Seperation_Pay",
  "Annual_Buybacks",
  "PERS_Contributions",
  "ER_Paid",
] as const;

const query = (op: "query" | "queryAnalytic", params: Record<string, string>) =>
  arcgisQueryUrl(LV.layer, params, op);

/**
 * The person key: the lowest ObjectId among the rows of one year that carry the same name, and how
 * many rows that is (both computed on the server).
 */
export const PERSON_KEY_ANALYTIC = JSON.stringify([
  {
    analyticType: "MIN",
    onAnalyticField: "ObjectId",
    analyticParameters: { partitionBy: "Person_Name,Year_Ending" },
    outAnalyticFieldName: "person_key",
  },
  {
    analyticType: "COUNT",
    onAnalyticField: "ObjectId",
    analyticParameters: { partitionBy: "Person_Name,Year_Ending" },
    outAnalyticFieldName: "person_rows",
  },
]);

/** One page of rows, every year, ordered by ObjectId, without Person_Name. */
export const rowsParams = (page: number): Record<string, string> => ({
  where: "1=1",
  outFields: ROW_FIELDS.join(","),
  outAnalytics: PERSON_KEY_ANALYTIC,
  orderByFields: "ObjectId",
  resultOffset: String(page * LV.pageSize),
  resultRecordCount: String(LV.pageSize),
  dataFormat: "json",
});
export const rowsUrl = (page: number) => query("queryAnalytic", rowsParams(page));

/** The table's row count. */
export const countUrl = query("query", { where: "1=1", returnCountOnly: "true" });

/** The layer's metadata (columns, editor tracking, record limit). */
export const layerUrl = `${LV.layer}?f=json`;

/** Rows, the ObjectId span and every numeric column summed on the server by Year_Ending. */
export const totalsStatistics = JSON.stringify([
  { statisticType: "count", onStatisticField: "ObjectId", outStatisticFieldName: "rows" },
  { statisticType: "min", onStatisticField: "ObjectId", outStatisticFieldName: "first_id" },
  { statisticType: "max", onStatisticField: "ObjectId", outStatisticFieldName: "last_id" },
  ...SUM_FIELDS.map((f) => ({
    statisticType: "sum",
    onStatisticField: f,
    outStatisticFieldName: f,
  })),
]);
export const totalsUrl = query("query", {
  where: "1=1",
  outStatistics: totalsStatistics,
  groupByFieldsForStatistics: "Year_Ending",
  orderByFields: "Year_Ending",
});

/** The rows of one year (Year_Ending is December 31 of it). */
export const yearWhere = (year: number) =>
  `Year_Ending >= DATE '${year}-12-31' AND Year_Ending < DATE '${year + 1}-01-01'`;

/** How many distinct names a year has: a count only, no name. */
export const peopleUrl = (year: number) =>
  query("query", {
    where: yearWhere(year),
    outFields: "Person_Name",
    returnDistinctValues: "true",
    returnCountOnly: "true",
  });

/**
 * Agencies by the code that starts each organization's name ("FR - Suppression" is the Department
 * of Fire and Rescue's Suppression division; "CO Office of the City Council" is an office of its
 * own). The names are the City's own: as an organization in the file writes them ("FR Fire and
 * Rescue", "PRC Parks Recreation and Cultural Affairs", "OM Operations and Maintenance") or, for
 * codes the file never spells out, as the City's checkbook writes its departments
 * (data/checkbooks/3240000.json: "Youth Development and Social Initiatives", "Department of Public
 * Safety", "Innovation and Technology"). CM, BS, CS and LS, which neither spells out, are named from
 * their divisions (CM - Admin; BS - Permits, Inspections and Customer Service; CS - Human Services,
 * Homeless Services and the other divisions Neighborhood Services took over in 2022; LS - Arts &
 * Community Events and Adaptive Programming, two people in all). CD_BS and PW_OM are divisions of
 * Community Development and Public Works.
 */
export const LV_AGENCIES: readonly { code: string; name: string; prefixes: readonly string[] }[] = [
  { code: "FR", name: "Department of Fire and Rescue", prefixes: ["FR"] },
  { code: "PRC", name: "Parks, Recreation and Cultural Affairs", prefixes: ["PRC"] },
  { code: "YD", name: "Youth Development and Social Initiatives", prefixes: ["YD"] },
  { code: "DPS", name: "Department of Public Safety", prefixes: ["DPS"] },
  { code: "PW", name: "Public Works", prefixes: ["PW", "PW_OM"] },
  { code: "EU", name: "Economic and Urban Development", prefixes: ["EU"] },
  { code: "MC", name: "Municipal Court", prefixes: ["MC"] },
  { code: "CD", name: "Community Development", prefixes: ["CD", "CD_BS"] },
  { code: "CA", name: "City Attorney", prefixes: ["CA"] },
  { code: "CO", name: "Office of the City Council", prefixes: ["CO"] },
  { code: "OC", name: "Office of Communications", prefixes: ["OC"] },
  { code: "IT", name: "Innovation and Technology", prefixes: ["IT"] },
  { code: "HR", name: "Human Resources", prefixes: ["HR"] },
  { code: "FB", name: "Department of Finance", prefixes: ["FB"] },
  { code: "OSS", name: "Office of Strategic Services", prefixes: ["OSS"] },
  { code: "OEM", name: "Office of Emergency Management", prefixes: ["OEM"] },
  { code: "CC", name: "Office of the City Clerk", prefixes: ["CC"] },
  { code: "NS", name: "Neighborhood Services", prefixes: ["NS"] },
  { code: "CM", name: "City Manager's Office", prefixes: ["CM"] },
  { code: "GCA", name: "Office of Government and Community Affairs", prefixes: ["GCA"] },
  { code: "AO", name: "Office of the City Auditor", prefixes: ["AO"] },
  { code: "MA", name: "Office of the Mayor", prefixes: ["MA"] },
  { code: "OPI", name: "Office of Philanthropic Initiatives", prefixes: ["OPI"] },
  { code: "OM", name: "Operations and Maintenance", prefixes: ["OM"] },
  { code: "PD", name: "Planning", prefixes: ["PD"] },
  { code: "OA", name: "Office of Cultural Affairs", prefixes: ["OA"] },
  { code: "PR", name: "Parks and Recreation", prefixes: ["PR"] },
  { code: "BS", name: "Building and Safety", prefixes: ["BS"] },
  { code: "CS", name: "Community Services", prefixes: ["CS"] },
  { code: "DS", name: "Development Services Center", prefixes: ["DS"] },
  { code: "OS", name: "Office of Administrative Services", prefixes: ["OS"] },
  { code: "LS", name: "Leisure Services", prefixes: ["LS"] },
];

/** The work group of hourly employees; every other work group is a salaried one. */
export const HOURLY_WORK_GROUP = "HRLY";

/** What the file includes and leaves out: the item's description and what the rows hold. */
export const LV_COVERAGE = {
  includes: [
    'In the City\'s words, "a yearly breakdown of compensation for employees of the City of Las Vegas", updated once a year after the calendar year closes: one row for each person paid in the year, with their organization, job and work group.',
    "Every City department and office: Fire and Rescue, Public Safety (the City Marshals and the detention center), Parks, Recreation and Cultural Affairs, Youth Development (the Safekey before- and after-school program), Public Works, the Municipal Court and its judges, the City Attorney, and the Mayor and City Council.",
    "Hourly employees (the HRLY work group: Safekey staff, recreation and seasonal workers, substitutes), 1,066 to 1,507 people paid base pay a year.",
  ],
  excludes: [
    "The Las Vegas Metropolitan Police Department, which serves the City and Clark County under the Sheriff and has a payroll of its own: the City's own law enforcement in the file is its marshals and detention officers.",
    "Employer costs that aren't pay: the file's PERS_Contributions and ER_Paid columns (retirement contributions and other amounts the City pays on employees' behalf) are not wages and are left out of every wage figure.",
  ],
};

export const LV_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in the City's compensation file, so the site can't show how old the workforce is or how many are near retirement.",
  },
  {
    topic: "benefits" as const,
    text: "Health insurance and other benefits aren't shown. The file lists the City's retirement contributions for each employee, which the site leaves out of wages.",
  },
  {
    topic: "hours" as const,
    text: "Hours worked aren't published, only the pay for them.",
  },
  {
    topic: "demographics" as const,
    text: "The compensation file doesn't say employees' sex, race or ethnicity.",
  },
  {
    topic: "other" as const,
    text: "The file has no pay rate and no hire date, so full-time salaries and years of service can't be shown; no full-time or part-time field (the work group stands in) and no appointment type; and no date anyone joined or left, so the employees counted are everyone paid base pay during the calendar year, not those on the payroll on its last day.",
  },
];

export const LV_DEFINITIONS = {
  headcount:
    "Employees are everyone the City paid base pay during the calendar year, each counted once, including people who joined or left during the year and hourly, seasonal and substitute staff; the file has no date anyone joined or left, so who was on the payroll on December 31 can't be told apart. A person is the same name within a year: the file has one row a person, except a handful a year with two rows in different organizations or jobs, who are counted once, in the row that paid them the most base pay (a salaried row before an hourly one). Two employees with the same name in a year would count as one.",
  salary:
    "Full-time salaries can't be shown: the City's file has no pay rate or annual salary rate, only what each employee was paid in the year (its Base_Salary column is base pay paid, which with the other pay columns adds up to gross wages). Tables show the average wages paid instead.",
  wages:
    "Wages are the file's gross wages for the calendar year: regular pay is base pay; overtime is overtime; other pay is longevity pay, other pay, separation pay (leave paid out when someone leaves) and annual buybacks (leave the City buys back each year). They add up to gross wages on every row. The City's retirement contributions and its other employer-paid amounts are not wages and are left out.",
  tenure: "Years of service can't be shown: the City's compensation file has no hire dates.",
};

/**
 * People paid base pay / Census ASPEP city-government employees (run.ts prints them and stops if
 * the ranges quoted here stop holding).
 */
export const LV_ASPEP_BAND = {
  min: 1.05,
  max: 1.4,
  justification:
    "Census and the file count the same government, without the Metropolitan Police Department, which has its own payroll, but count different people. The file counts everyone paid base pay at any time in the calendar year; Census counts the people paid for the one pay period that includes March 12. The difference is mostly hourly staff: the file's hourly work group (Safekey, recreation, seasonal and substitute staff) is 1.5 to 2.5 times Census's part-time employees, and its salaried work groups 1.03 to 1.15 times Census's full-time employees, the rest being people who joined or left during the year. The ratio was lowest in 2020, when the City paid fewer hourly staff during the pandemic closures while Census counted in March, before them, and highest in 2021 and 2022, as programs reopened after Census's March 2021 count had found only 446 part-time employees.",
};

/**
 * Annual wages / Census's one-month March payroll (run.ts prints them and stops if the ranges
 * quoted here stop holding).
 */
export const LV_WAGE_BAND = {
  min: 12.0,
  max: 13.3,
  justification:
    "Base pay and overtime alone come to 11.2 to 11.7 times Census's March payroll, about a year of monthly pay. Payments that come once a year or once a career, which a March month mostly misses, add 0.9 to 1.5 times more: longevity pay, annual leave buybacks, leave paid out when someone leaves, and other pay (most in 2020, when the file's Other column doubled to $12.5 million). The City's retirement contributions, also in the file, are not counted as wages.",
};

/** The item's own terms (docs/data-terms.md: Las Vegas, class C). */
export const LV_TERMS =
  'No license. The ArcGIS item carries the City of Las Vegas\'s disclaimer: "The City of Las Vegas makes no warranty, representation or guarantee of any kind regarding either any maps or other information provided herein" and "assumes no liability" for errors or for decisions made in reliance on it; it asks nothing of the user. The City\'s open data site (opendata.lasvegasnevada.gov) didn\'t answer and lasvegasnevada.gov links no terms of use, so no other terms could be read. Nothing was clicked, accepted or submitted.';
