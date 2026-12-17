// Louisville's payroll: Louisville/Jefferson County Metro Government's Human Resources department
// publishes "Louisville Metro KY - Employee Salary Data" (ArcGIS item
// 8bd82421c9b94c37925fb37edaa1c5e8, owner LouisvilleMetro, tagged "Updated Weekly") on Louisville
// Metro's open data portal (data.louisvilleky.gov, an ArcGIS Hub): one non-spatial table, SalaryData,
// on services1.arcgis.com. The item's data dictionary (its description, cached by fetch.ts) gives
// one row per employee and calendar year: CalYear ("Calendar year the row data is referencing"),
// Employee_Name ("Full employee name (LAST, FIRST MIDDLE)"), Department ("Metro department of
// employee during the referenced calendar year"), jobTitle ("Job title of employee during the
// referenced calendar year"), Annual_Rate ("Yearly compensation rate of employee (Hourly Rate X
// Annual Work Hours)"), Regular_Rate ("Gross payments received in the referenced calendar year for
// hours worked"), Overtime_Rate ("Amount of overtime payment(s) within the calendar year
// referenced"), Incentive_Allowance ("Additional payments for work allowances (i.e.: uniform
// allowances, call out payments etc.)"), Other ("Any additional payments issued to employee not
// captured in the other categories") and YTD_Total ("Year To Date (YTD) compensation paid"). Despite
// the "_Rate" names, the last five are amounts paid in the year.
//
// The file has names and no employee ID. We never request Employee_Name: the service's
// queryAnalytic operation computes MIN(ObjectId) OVER (PARTITION BY Employee_Name) on the server, so
// only an opaque row number comes back as the person key (`rowsUrl`), as Nashville's adapter does
// (docs/payroll-requests.md, request 21). The per-year number of distinct names is a count-only query.
//
// Checked on December 15, 2026, with the project's User-Agent: services1.arcgis.com answers
// /robots.txt with ArcGIS's own HTTP 403 "Invalid URL" (no robots.txt; not a CDN bot block; allowed
// under RFC 9309, as Louisville's checkbook records in pipeline/checkbooks/ky-louisville/config.ts);
// www.arcgis.com/robots.txt has an empty "User-agent: *" group. No group names our agent or any of
// Claude's. The query endpoints answer directly: no login, form, banner or terms to click. The
// Department's salary FAQ (louisvilleky.gov/government/human-resources/salary-data-faq) is on
// louisvilleky.gov, which answers with a Cloudflare 403, so it wasn't read.
//
// Terms (docs/data-terms.md: "Louisville Metro open data", class C): the item's license links the
// portal's "Terms Of Use and License" page (ArcGIS Hub page item d71a5507a1d04a679c7c49861d52a9eb,
// read through www.arcgis.com on December 15, 2026, cached by fetch.ts): datasets are under the PDDL
// with "no copyright or attribution requirements"; "By accessing datasets ... the user agrees to all
// of the Terms of Use of LouisvilleKY.gov", which answer with a Cloudflare challenge and couldn't be
// read; and re-publishers "must explicitly identify the source, version, and modifications made to a
// dataset", which the sources file does. Nothing was accepted or clicked.
import { arcgisQueryUrl } from "../../lib/arcgis.ts";
export const LOU = {
  code: "louisville",
  placeId: "2148003",
  name: "Louisville",
  publisher: "Louisville/Jefferson County Metro Government",
  layer:
    "https://services1.arcgis.com/79kfd2K6fskCAkyg/arcgis/rest/services/SalaryData/FeatureServer/0",
  item: "8bd82421c9b94c37925fb37edaa1c5e8",
  itemUrl:
    "https://www.arcgis.com/sharing/rest/content/items/8bd82421c9b94c37925fb37edaa1c5e8?f=json",
  termsUrl:
    "https://www.arcgis.com/sharing/rest/content/items/d71a5507a1d04a679c7c49861d52a9eb/data?f=json",
  /** Calendar years the table holds. */
  firstYear: 2021,
  lastYear: 2026,
  /** The service's maxRecordCount: rows a page. */
  pageSize: 1000,
  /** No crawl delay is published for services1.arcgis.com; we keep three seconds between requests. */
  pauseMs: 3000,
  rawDir: "data/raw/payroll/louisville",
  itemSourceId: "payroll-louisville-salary-item",
  termsSourceId: "payroll-louisville-terms",
  rowsSourceId: "payroll-louisville-salary-rows",
  totalsSourceId: "payroll-louisville-salary-totals",
  namesSourceId: "payroll-louisville-salary-people",
  blankSourceId: "payroll-louisville-salary-blank-names",
} as const;

export const LOU_ALL_YEARS: readonly number[] = Array.from(
  { length: LOU.lastYear - LOU.firstYear + 1 },
  (_, i) => LOU.firstYear + i,
);

/** The columns read: never Employee_Name. */
export const ROW_FIELDS = [
  "ObjectId",
  "CalYear",
  "Department",
  "jobTitle",
  "Annual_Rate",
  "Regular_Rate",
  "Overtime_Rate",
  "Incentive_Allowance",
  "Other",
  "YTD_Total",
] as const;

/** The numeric pay columns the server sums. */
export const SUM_FIELDS = [
  "Annual_Rate",
  "Regular_Rate",
  "Overtime_Rate",
  "Incentive_Allowance",
  "Other",
  "YTD_Total",
] as const;

const query = (op: "query" | "queryAnalytic", params: Record<string, string>) =>
  arcgisQueryUrl(LOU.layer, params, op);

/** The person key: the lowest ObjectId among the rows that carry the same name, in any year. */
export const PERSON_KEY_ANALYTIC = JSON.stringify([
  {
    analyticType: "MIN",
    onAnalyticField: "ObjectId",
    analyticParameters: { partitionBy: "Employee_Name" },
    outAnalyticFieldName: "person_key",
  },
]);

/**
 * One page of rows, every year, ordered by ObjectId, with the person key computed on the server.
 * Employee_Name is not among the fields returned.
 */
export const rowsParams = (page: number): Record<string, string> => ({
  where: "1=1",
  outFields: ROW_FIELDS.join(","),
  outAnalytics: PERSON_KEY_ANALYTIC,
  orderByFields: "ObjectId",
  resultOffset: String(page * LOU.pageSize),
  resultRecordCount: String(LOU.pageSize),
  dataFormat: "json",
});
export const rowsUrl = (page: number) => query("queryAnalytic", rowsParams(page));

/** The table's row count. */
export const countUrl = query("query", { where: "1=1", returnCountOnly: "true" });

/** Rows and the pay columns summed on the server by calendar year. */
export const totalsStatistics = JSON.stringify([
  { statisticType: "count", onStatisticField: "ObjectId", outStatisticFieldName: "rows" },
  ...SUM_FIELDS.map((f) => ({
    statisticType: "sum",
    onStatisticField: f,
    outStatisticFieldName: f,
  })),
]);
export const totalsUrl = query("query", {
  where: "1=1",
  outStatistics: totalsStatistics,
  groupByFieldsForStatistics: "CalYear",
  orderByFields: "CalYear",
});

/**
 * The rows whose name is blank (two in calendar 2021): ObjectId and year only. The server's window
 * puts every blank name in one partition, so each of these rows is made its own person.
 */
export const blankNamesUrl = query("query", {
  where: "Employee_Name IS NULL OR Employee_Name = ''",
  outFields: "ObjectId,CalYear",
  orderByFields: "ObjectId",
});

/** How many distinct names a calendar year has: a count only, no name. */
export const peopleUrl = (year: number) =>
  query("query", {
    where: `CalYear=${year}`,
    outFields: "Employee_Name",
    returnDistinctValues: "true",
    returnCountOnly: "true",
  });

/**
 * Agencies: the file's Department, as written each year. Calendar 2021 writes most departments in
 * an older form ("Louisville Metro Police", "Library", "Finance"); those are matched to the later
 * name only where it is the same department by its words, and, for two departments, by its job
 * titles: "Emergency Management Services" (2022 and 2023) holds EMTs and paramedics, the Emergency
 * Medical Services department, and "ES & MetroSafe" (2022 and 2023) holds the public safety
 * telecommunicators of Emergency Management Agency MetroSafe. Departments that were reorganized
 * rather than renamed (2021's Public Works and Solid Waste Management, Inspections, Permits &
 * License, Human Services, Develop Louisville) keep their own names. A department not listed stops
 * the run. The one row with no department (2023) is "Department not given".
 */
export const LOU_AGENCIES: readonly {
  code: string;
  name: string;
  departments: readonly string[];
}[] = [
  {
    code: "LMPD",
    name: "Louisville Metro Police Department",
    departments: ["Louisville Metro Police Department", "Louisville Metro Police"],
  },
  { code: "PARKS", name: "Parks & Recreation", departments: ["Parks & Recreation"] },
  {
    code: "PWA",
    name: "Public Works & Assets",
    departments: ["Public Works & Assets", "PWA - Solid Waste Management Services"],
  },
  { code: "FIRE", name: "Louisville Fire", departments: ["Louisville Fire"] },
  {
    code: "CORR",
    name: "Department of Corrections",
    departments: ["Department of Corrections", "Metro Corrections"],
  },
  {
    code: "LFPL",
    name: "Louisville Free Public Library",
    departments: ["Louisville Free Public Library", "Library"],
  },
  { code: "HEALTH", name: "Public Health & Wellness", departments: ["Public Health & Wellness"] },
  { code: "ZOO", name: "Louisville Zoo", departments: ["Louisville Zoo"] },
  { code: "CODES", name: "Codes & Regulations", departments: ["Codes & Regulations"] },
  {
    code: "EMS",
    name: "Emergency Medical Services",
    departments: [
      "Emergency Medical Services",
      "Louisville Metro EMS",
      "Emergency Management Services",
    ],
  },
  {
    code: "FFM",
    name: "Facilities and Fleet Management",
    departments: ["Facilities and Fleet Management"],
  },
  {
    code: "METROSAFE",
    name: "Emergency Management Agency MetroSafe",
    departments: [
      "Emergency Management Agency MetroSafe",
      "Emergency Mgt Agency/MetroSafe",
      "ES & MetroSafe",
    ],
  },
  { code: "OSS", name: "Office of Social Services", departments: ["Office of Social Services"] },
  { code: "OMB", name: "OMB Finance", departments: ["OMB Finance", "Finance"] },
  {
    code: "JCA",
    name: "Jefferson County Attorney",
    departments: ["Jefferson County Attorney", "County Attorney"],
  },
  { code: "COUNCIL", name: "Metro Council", departments: ["Metro Council"] },
  {
    code: "MTS",
    name: "Metro Technology Services",
    departments: ["Metro Technology Services", "Technology Services"],
  },
  { code: "MAS", name: "Metro Animal Services", departments: ["Metro Animal Services"] },
  { code: "BELLE", name: "Belle of Louisville", departments: ["Belle of Louisville"] },
  { code: "HR", name: "Human Resources", departments: ["Human Resources"] },
  { code: "PLAN", name: "Office of Planning", departments: ["Office of Planning"] },
  {
    code: "OVP",
    name: "Office of Violence Prevention",
    departments: ["Office of Violence Prevention"],
  },
  {
    code: "OHCD",
    name: "Office of Housing & Community Development",
    departments: ["Office of Housing & Community Development"],
  },
  {
    code: "APCD",
    name: "Air Pollution Control District",
    departments: ["APCD", "Air Pollution Control"],
  },
  { code: "REV", name: "Revenue Commission", departments: ["Revenue Commission"] },
  {
    code: "IRM",
    name: "Insurance & Risk Management",
    departments: ["Insurance & Risk Management"],
  },
  { code: "MAYOR", name: "Mayor's Office", departments: ["Mayor Office", "Mayor's Office"] },
  { code: "ECON", name: "Economic Development", departments: ["Economic Development"] },
  {
    code: "YTS",
    name: "Youth Transitional Services",
    departments: ["Youth Transitional Services"],
  },
  {
    code: "PARC",
    name: "Parking Authority of River City (PARC)",
    departments: ["Parking Authority of River City - PARC", "Parking Authority of River Cty"],
  },
  { code: "KW", name: "KentuckianaWorks", departments: ["KentuckianaWorks"] },
  { code: "CWA", name: "Commonwealth Attorney", departments: ["Commonwealth Attorney"] },
  {
    code: "WDC",
    name: "Waterfront Development Corporation",
    departments: ["Waterfront Development Corporation", "Waterfront Development Corp"],
  },
  {
    code: "ABC",
    name: "Alcoholic Beverage Control",
    departments: ["Alcoholic Beverage Control", "Alcohol Beverage Control"],
  },
  {
    code: "CORONER",
    name: "Jefferson County Coroner",
    departments: ["Jefferson County Coroner", "Coroner"],
  },
  {
    code: "OSO",
    name: "Other Statutory Obligations",
    departments: ["Other Statutory Obligations"],
  },
  {
    code: "OIG",
    name: "Office of Inspector General",
    departments: ["Office of Inspector General"],
  },
  { code: "HRC", name: "Human Relations Commission", departments: ["Human Relations Commission"] },
  { code: "RECORDS", name: "Records Compliance", departments: ["Records Compliance"] },
  {
    code: "AUDIT",
    name: "Office of Internal Audit",
    departments: ["Office of Internal Audit", "Internal Auditor"],
  },
  { code: "METROTV", name: "Metro TV", departments: ["Metro TV"] },
  { code: "SUST", name: "Office of Sustainability", departments: ["Office of Sustainability"] },
  { code: "BRIGHT", name: "Brightside", departments: ["Brightside"] },
  {
    code: "CJC",
    name: "Criminal Justice Commission",
    departments: ["Criminal Justice Commission"],
  },
  { code: "EQUITY", name: "Office of Equity", departments: ["Office of Equity"] },
  {
    code: "OSI",
    name: "Office of Strategic Initiatives",
    departments: ["Office of Strategic Initiatives"],
  },
  {
    code: "GVI",
    name: "Group Violence Intervention",
    departments: ["Group Violence Intervention"],
  },
  {
    code: "OPI",
    name: "Office of Performance Improvement",
    departments: [
      "Office of Performance Improvement",
      "Office of Performance Improvement (inactive)",
      "Office of Performance Improvmt",
    ],
  },
  { code: "PHIL", name: "Office of Philanthropy", departments: ["Office of Philanthropy"] },
  {
    code: "OSHN",
    name: "Office for Safe & Healthy Neighborhoods",
    departments: ["Office for Safe & Healthy Neighborhoods", "Safe & Healthy Neighborhoods"],
  },
  {
    code: "ORCS",
    name: "Office of Resilience and Community Services",
    departments: ["Office of Resilience and Community Services"],
  },
  { code: "DEVLOU", name: "Develop Louisville", departments: ["Develop Louisville"] },
  { code: "HS", name: "Human Services", departments: ["Human Services"] },
  {
    code: "IPL",
    name: "Inspections, Permits & License",
    departments: ["Inspections, Permits & License"],
  },
  { code: "PW", name: "Public Works", departments: ["Public Works"] },
  { code: "SWM", name: "Solid Waste Management", departments: ["Solid Waste Management"] },
  {
    code: "YDS",
    name: "Youth Detention Services",
    departments: ["Youth Detention Services"],
  },
  {
    code: "KWF",
    name: "Kentuckiana Works Foundation",
    departments: ["Kentuckiana Works Foundation"],
  },
  { code: "OO", name: "Other Officials", departments: ["Other Officials"] },
];

/** The agency of a row with no department. */
export const NO_DEPARTMENT = { code: "NONE", name: "Department not given" } as const;

/**
 * Calendar years the table holds that aren't shown (run.ts checks that each still has its problem):
 * - 2026: the year isn't over. The table is updated weekly, and its 2026 rows hold pay to date: at
 *   the 80th percentile, rows with an annual rate of $30,000 or more have been paid 95 percent of
 *   it in regular pay, against 97 to 101 percent in 2021 to 2025 (run.ts prints the figures).
 */
export const LOU_HELD_BACK: ReadonlyMap<number, string> = new Map([
  [
    2026,
    "Calendar 2026 isn't shown: the year isn't over. Metro updates the table weekly, so its 2026 rows hold the pay of the year so far, not a whole year's.",
  ],
]);

export const LOU_YEARS: readonly number[] = LOU_ALL_YEARS.filter((y) => !LOU_HELD_BACK.has(y));

/**
 * What the file includes and leaves out: the item's own description, and the departments the file
 * holds (the dependent agencies with payrolls of their own have no department in it).
 */
export const LOU_COVERAGE = {
  includes: [
    'In Human Resources\' words, the data "lists employee job information which includes employee name, job title, department and compensation", one row for each employee and calendar year, from the department that runs "payroll administration" for "all metro agencies".',
    "Every Metro department: the Police Department, Louisville Fire, Emergency Medical Services, MetroSafe (the 911 center), Corrections, Parks & Recreation, the Zoo, the Free Public Library, Public Health & Wellness, Public Works & Assets and the rest.",
    "County offices on Metro's payroll (the Jefferson County Attorney, the Coroner and staff of the Commonwealth Attorney), the Metro Council, members of boards and commissions paid a stipend, and the Parking Authority of River City, the Waterfront Development Corporation and KentuckianaWorks.",
  ],
  excludes: [
    "Agencies of Metro with payrolls of their own, which have no department in the file: the Transit Authority of River City (TARC), Louisville Water Company, the Louisville Regional Airport Authority, the Louisville Metro Housing Authority and the Metropolitan Sewer District.",
    "Employer costs that aren't pay, such as pension contributions and health insurance: the file holds only what employees were paid.",
  ],
};

export const LOU_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in Metro's salary data, so the site can't show how old the workforce is or how many are near retirement.",
  },
  {
    topic: "benefits" as const,
    text: "Benefits aren't in the salary data: pension contributions, health insurance and other employer costs come on top of wages.",
  },
  {
    topic: "hours" as const,
    text: "Hours worked aren't published, only the pay for them.",
  },
  {
    topic: "demographics" as const,
    text: "The salary data don't say employees' sex, race or ethnicity.",
  },
  {
    topic: "other" as const,
    text: "The file has no hire date, no full-time or part-time flag and no appointment type, and no date anyone joined or left, so the employees counted are everyone paid regular pay during the calendar year, not those on the payroll on its last day. It gives each employee an annual rate, but without a full- or part-time field full-time salaries can't be told apart.",
  },
];

export const LOU_DEFINITIONS = {
  headcount:
    "Employees are everyone Metro paid regular pay during the calendar year, each counted once, including people who joined or left during the year, seasonal and part-time staff, and board and commission members paid a stipend; the file has no date anyone joined or left, so who was on the payroll on December 31 can't be told apart. A person is the same name within a year: a person with rows in more than one department or job title is counted once, in the one that paid them the most regular pay, and two employees with the same name in a year count as one. Rows with nothing paid, such as the Fire Settlement rows of Insurance & Risk Management, aren't counted.",
  salary:
    "Full-time salaries can't be shown: the file gives each employee an annual rate, which Human Resources defines as the hourly rate times the position's annual work hours, but no full- or part-time field, so part-time and seasonal rates can't be told apart from full-time salaries (a part-time library page's annual rate is about $13,000). Tables show the average wages paid instead.",
  wages:
    "Wages are what Metro paid in the calendar year, the file's year-to-date total: regular pay (the file's payments for hours worked), overtime, and other pay, which is the incentive and allowance column (uniform allowances, call-out pay and the like) plus whatever the year-to-date total holds beyond the three pay columns. The file's own Other column is blank on every row, and on about a third of rows the total is more than regular, overtime and incentive pay together; the file doesn't say what that difference is.",
  tenure: "Years of service can't be shown: Metro's salary data have no hire dates.",
};

/**
 * People paid regular pay / Census ASPEP city-government employees: 0.74 to 0.86 for the years
 * shown (run.ts prints them, with the comparison less TARC, Louisville Water and the Airport
 * Authority that the justification quotes). Census files the merged Louisville/Jefferson County
 * Metro Government as one municipal government (data/cities.json governmentNote; unit
 * 18205601400000, type code 2), so the comparison is with the "city government" record.
 */
export const LOU_ASPEP_BAND = {
  min: 0.7,
  max: 0.9,
  justification:
    "Louisville and Jefferson County merged into one government, and Census files Louisville/Jefferson County Metro Government as one municipal (city) government, not as a county, so its count takes in the county offices too. It also takes in agencies of Metro with payrolls of their own that aren't in the salary file: the Transit Authority of River City, Louisville Water Company and the Louisville Regional Airport Authority, 1,108 to 1,154 of Census's employees each March. Against Census's count less those three, the file's people come to 0.84 to 1.01 times it. The file counts everyone paid regular pay at any time in the year, while Census counts one pay period in March, and Census's March count moves in ways the file doesn't: its parks and recreation employees fall from 1,015 in March 2023 to 357 in March 2024, while the file's Parks & Recreation department paid 508 to 591 people regular pay in each of 2023 to 2025.",
};

/**
 * Annual wages / Census's one-month March payroll: 8.24 to 9.49 for the years shown (run.ts prints
 * them, with the comparison less TARC, Louisville Water and the Airport Authority).
 */
export const LOU_WAGE_BAND = {
  min: 7.8,
  max: 9.9,
  justification:
    "Census's March payroll for Louisville Metro includes the Transit Authority of River City, Louisville Water Company and the Louisville Regional Airport Authority, about a sixth of it, whose pay isn't in the salary file. Against Census's March payroll less those, a year's wages come to 9.9 to 11.4 times it, a little less than a year of monthly pay, as Census's count also holds more people than the file. The ratio is highest in 2022, when the file's incentive pay ($22.5 million, against $12.7 million to $14.8 million in the other years) and its unlabeled pay ($16.9 million, against $5.4 million to $5.8 million) were larger than in any other year. The file holds no pension or health insurance costs: every column is pay to an employee.",
};

/** The open data license and terms (docs/data-terms.md: Louisville Metro open data, class C). */
export const LOU_TERMS =
  "Open Data Commons Public Domain Dedication and License (PDDL) 1.0: the dataset's license links Louisville Metro's open data portal page \"Terms Of Use and License\" (ArcGIS Hub page item d71a5507a1d04a679c7c49861d52a9eb, read December 15, 2026), which says its open datasets are published under the PDDL with no copyright or attribution requirements, and asks anyone re-publishing a dataset to identify its source, version and modifications, which these source notes and definitions do. The same page says that by accessing the datasets the user agrees to the Terms of Use of LouisvilleKY.gov; that site answered with a Cloudflare challenge on December 15, 2026, so those terms couldn't be read. Nothing was accepted or clicked.";
