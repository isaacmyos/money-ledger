// Nashville's payroll: the Metropolitan Government of Nashville and Davidson County's Department of
// Finance publishes "Metro Government Employee Earnings" (ArcGIS item
// e413edb1a0854c5ab58102b001249e24, owner NashvilleOpenData) on data.nashville.gov: one table,
// Metro_Government_Employee_Earnings_tbl, behind the feature service
// Metro_Government_Employee_Earnings_Table_view on services2.arcgis.com. In the Department's
// metadata document (Version 2.0, last updated June 13, 2023; cached by fetch.ts) the data are
// "Details of earnings paid to employees on the Metro general government payroll per fiscal year,
// broken down by type of pay", generated from Oracle R12, "Metro's financial accounting and
// reporting system", "FY2015 to present", updated once a year, each record "A general government
// employee". Columns: Employee_Name, Home_Business_Unit ("Home business unit of the employee as of
// the date the data is generated"), Job_Class, Regular_Pay, Overtime_Pay, Supplemental_Pay,
// Longevity, Bonuses (a text column), Payouts, Other_Pay, Total_Pay and Fiscal_Year.
//
// The file has names and no employee ID. We never request Employee_Name: the service's
// queryAnalytic operation computes MIN(OBJECTID) OVER (PARTITION BY Employee_Name) on the server, so
// only an opaque row number comes back as the person key (`rowsQuery`), the way New York City's
// adapter uses a SoQL window function (docs/payroll-requests.md, request 4). Totals and the number
// of distinct names a year come from outStatistics / returnDistinctValues count queries, which
// return no name either.
//
// Checked on December 15, 2026, with the project's User-Agent: services2.arcgis.com answers
// /robots.txt with ArcGIS's own HTTP 403 "Invalid URL" (no robots.txt; no CDN bot block; allowed
// under RFC 9309, as for the other ArcGIS hosts in docs/budgets-requests.md); www.arcgis.com and
// nashville.maps.arcgis.com serve "User-agent: *" with no Disallow. No group names our agent or
// any of Claude's. The query endpoints answer directly: no login, form, banner or terms to click.
//
// Terms: the item's license is Metro's Open Data Executive Order (FO018, linked from the item). The
// portal links Metro's website Terms of Service (www.nashville.gov/departments/government/terms-
// service), class B in docs/data-terms.md (Tennessee law, exclusive venue in the Davidson County
// courts, a time limit on claims); the site's owner accepted the class-B terms on December 15,
// 2026.
import { arcgisQueryUrl } from "../../lib/arcgis.ts";
export const NSH = {
  code: "nashville",
  placeId: "4752004",
  name: "Nashville",
  publisher: "Metropolitan Government of Nashville and Davidson County, Department of Finance",
  layer:
    "https://services2.arcgis.com/HdTo6HJqh92wn4D8/arcgis/rest/services/Metro_Government_Employee_Earnings_Table_view/FeatureServer/0",
  item: "e413edb1a0854c5ab58102b001249e24",
  itemUrl:
    "https://www.arcgis.com/sharing/rest/content/items/e413edb1a0854c5ab58102b001249e24?f=json",
  metadataPdf:
    "https://nashville.maps.arcgis.com/sharing/rest/content/items/9cf6b90ded004e218df2c037f0c4f94b/data",
  firstYear: 2015,
  lastYear: 2025,
  /** The service's maxRecordCount: rows a page. */
  pageSize: 2000,
  /** No crawl delay is published; we keep three seconds between requests. */
  pauseMs: 3000,
  rawDir: "data/raw/payroll/nashville",
  rowsSourceId: "payroll-nashville-earnings-rows",
  totalsSourceId: "payroll-nashville-earnings-totals",
  namesSourceId: "payroll-nashville-earnings-people",
  itemSourceId: "payroll-nashville-earnings-item",
  metadataSourceId: "payroll-nashville-earnings-metadata",
} as const;

export const NSH_ALL_YEARS: readonly number[] = Array.from(
  { length: NSH.lastYear - NSH.firstYear + 1 },
  (_, i) => NSH.firstYear + i,
);

/** The columns read: never Employee_Name. */
export const ROW_FIELDS = [
  "OBJECTID",
  "Fiscal_Year",
  "Home_Business_Unit",
  "Job_Class",
  "Regular_Pay",
  "Overtime_Pay",
  "Supplemental_Pay",
  "Longevity",
  "Bonuses",
  "Payouts",
  "Other_Pay",
  "Total_Pay",
] as const;

/** The numeric pay columns the server can sum (Bonuses is text). */
export const SUM_FIELDS = [
  "Regular_Pay",
  "Overtime_Pay",
  "Supplemental_Pay",
  "Longevity",
  "Payouts",
  "Other_Pay",
  "Total_Pay",
] as const;

const query = (op: "query" | "queryAnalytic", params: Record<string, string>) =>
  arcgisQueryUrl(NSH.layer, params, op);

/** The person key: the lowest OBJECTID among the rows that carry the same name, in any year. */
export const PERSON_KEY_ANALYTIC = JSON.stringify([
  {
    analyticType: "MIN",
    onAnalyticField: "OBJECTID",
    analyticParameters: { partitionBy: "Employee_Name" },
    outAnalyticFieldName: "person_key",
  },
]);

/**
 * One page of rows, every year, ordered by OBJECTID, with the person key computed on the server.
 * Employee_Name is not among the fields returned.
 */
export const rowsParams = (page: number): Record<string, string> => ({
  where: "1=1",
  outFields: ROW_FIELDS.join(","),
  outAnalytics: PERSON_KEY_ANALYTIC,
  orderByFields: "OBJECTID",
  resultOffset: String(page * NSH.pageSize),
  resultRecordCount: String(NSH.pageSize),
  dataFormat: "json",
});
export const rowsUrl = (page: number) => query("queryAnalytic", rowsParams(page));

/** The table's row count. */
export const countUrl = query("query", { where: "1=1", returnCountOnly: "true" });

/** Rows and the numeric pay columns summed on the server by fiscal year. */
export const totalsStatistics = JSON.stringify([
  { statisticType: "count", onStatisticField: "OBJECTID", outStatisticFieldName: "rows" },
  ...SUM_FIELDS.map((f) => ({
    statisticType: "sum",
    onStatisticField: f,
    outStatisticFieldName: f,
  })),
]);
export const totalsUrl = query("query", {
  where: "1=1",
  outStatistics: totalsStatistics,
  groupByFieldsForStatistics: "Fiscal_Year",
  orderByFields: "Fiscal_Year",
});

/** How many distinct names a fiscal year has: a count only, no name. */
export const peopleUrl = (year: number) =>
  query("query", {
    where: `Fiscal_Year=${year}`,
    outFields: "Employee_Name",
    returnDistinctValues: "true",
    returnCountOnly: "true",
  });

/**
 * Agencies by the code that starts each business unit's name ("POL Training Recruits" is the Police
 * Department's Training Recruits unit). The file writes only the codes; the names are Metro's
 * department names as its Human Resources department writes them in "General Government Employees
 * Titles and Base Annual Salaries" (item 8a9e12d4ab7045b8a6cc26c0f93e1c50, read on December 15,
 * 2026, as counts by department only), made a little fuller, and, for codes that dataset doesn't
 * have (the schools, departments since merged or renamed), the name the units themselves carry.
 * MCO is taken to be the County Clerk: its people match that department's size and no other code
 * does. A few codes of one or two people we couldn't name (EBDA, SWC, VCIF) keep the code; groups
 * that small are never listed (MIN_GROUP). Prefixes are matched whole, followed by a space.
 */
export const NSH_AGENCIES: readonly { code: string; name: string; prefixes: readonly string[] }[] =
  [
    {
      code: "MNPS",
      name: "Metro Nashville Public Schools",
      prefixes: ["MNPS*", "MNPS", "x - MNPS"],
    },
    { code: "POL", name: "Metro Nashville Police Department", prefixes: ["POL"] },
    { code: "SHE", name: "Davidson County Sheriff's Office", prefixes: ["SHE"] },
    { code: "FIR", name: "Nashville Fire Department", prefixes: ["FIR"] },
    {
      code: "ADM",
      name: "Administrative accounts (election day and early voting workers)",
      prefixes: ["ADM"],
    },
    { code: "PAR", name: "Metro Parks and Recreation", prefixes: ["PAR"] },
    { code: "W&S", name: "Metro Water Services", prefixes: ["W&S"] },
    { code: "WS", name: "Metro Water Services, Waste Management", prefixes: ["WS"] },
    { code: "NWS", name: "Nashville Waste Services", prefixes: ["NWS"] },
    { code: "HEA", name: "Metro Public Health Department", prefixes: ["HEA*Environ", "HEA"] },
    { code: "Health", name: "Health Equity", prefixes: ["Health"] },
    { code: "PW", name: "Metro Public Works", prefixes: ["PW"] },
    {
      code: "NDOT",
      name: "Nashville Department of Transportation and Multimodal Infrastructure",
      prefixes: ["NDOT"],
    },
    { code: "LIB", name: "Nashville Public Library", prefixes: ["LIB"] },
    { code: "MAC", name: "Metro Action Commission", prefixes: ["MAC"] },
    { code: "ECC", name: "Department of Emergency Communications", prefixes: ["ECC"] },
    { code: "STC", name: "State Trial Courts", prefixes: ["STC"] },
    { code: "ITS", name: "Information Technology Services", prefixes: ["ITS"] },
    { code: "Technology", name: "Technology Services", prefixes: ["Technology"] },
    { code: "COD", name: "Codes Administration", prefixes: ["COD"] },
    { code: "FIN", name: "Department of Finance", prefixes: ["FIN"] },
    { code: "JUV", name: "Juvenile Court", prefixes: ["JUV"] },
    { code: "GSC", name: "General Sessions Court", prefixes: ["GSC"] },
    { code: "PDF", name: "Public Defender", prefixes: ["PDF"] },
    { code: "ASR", name: "Assessor of Property", prefixes: ["ASR"] },
    { code: "OFM", name: "Office of Fleet Management", prefixes: ["OFM"] },
    { code: "DA", name: "District Attorney General", prefixes: ["DA"] },
    { code: "COU", name: "Metropolitan Council", prefixes: ["COU"] },
    { code: "PLA", name: "Planning Department", prefixes: ["PLA"] },
    { code: "CCC", name: "Criminal Court Clerk", prefixes: ["CCC"] },
    { code: "HR", name: "Human Resources", prefixes: ["HR"] },
    { code: "GSR", name: "General Services", prefixes: ["GSR"] },
    { code: "SOC", name: "Social Services", prefixes: ["SOC"] },
    { code: "BFC", name: "State Fair Board", prefixes: ["BFC"] },
    { code: "LAW", name: "Department of Law", prefixes: ["LAW"] },
    { code: "OFS", name: "Office of Family Safety", prefixes: ["OFS"] },
    { code: "MCO", name: "County Clerk", prefixes: ["MCO"] },
    { code: "OHS", name: "Office of Homeless Services", prefixes: ["OHS"] },
    { code: "CIR", name: "Circuit Court Clerk", prefixes: ["CIR"] },
    { code: "Satellite", name: "Satellite offices", prefixes: ["Satellite"] },
    { code: "MAY", name: "Mayor's Office", prefixes: ["MAYECD", "MAY"] },
    { code: "JCC", name: "Juvenile Court Clerk", prefixes: ["JCC"] },
    { code: "ELE", name: "Election Commission", prefixes: ["ELE"] },
    { code: "TRU", name: "Trustee", prefixes: ["TRU"] },
    { code: "JIS", name: "Justice Integration Services", prefixes: ["JIS"] },
    { code: "OEM", name: "Office of Emergency Management", prefixes: ["OEM"] },
    { code: "AGE", name: "Agricultural Extension", prefixes: ["AGE"] },
    { code: "CHA", name: "Clerk and Master of the Chancery Court", prefixes: ["CHA"] },
    { code: "ART", name: "Arts Commission", prefixes: ["ART"] },
    { code: "HIS", name: "Historical Commission", prefixes: ["HIS"] },
    { code: "CRB", name: "Community Review Board", prefixes: ["CRB"] },
    { code: "COB", name: "Community Oversight Board", prefixes: ["COB"] },
    { code: "IA", name: "Internal Audit", prefixes: ["IA"] },
    { code: "MUN", name: "Municipal Auditorium", prefixes: ["MUN"] },
    { code: "FAR", name: "Farmers' Market", prefixes: ["FAR"] },
    { code: "BBD", name: "Beer Board", prefixes: ["BBD"] },
    { code: "MCL", name: "Metropolitan Clerk", prefixes: ["MCL"] },
    { code: "HRC", name: "Human Relations Commission", prefixes: ["HRC"] },
    { code: "CJP", name: "Criminal Justice Planning Unit", prefixes: ["CJP"] },
    { code: "SPA", name: "Sports Authority", prefixes: ["SPA", "Arena"] },
    { code: "NCAC", name: "Nashville Career Advancement Center", prefixes: ["NCAC"] },
    { code: "CEC", name: "Community Education Commission", prefixes: ["CEC"] },
    { code: "MTA", name: "Metropolitan Transit Authority", prefixes: ["MTA"] },
    { code: "Enhancing", name: "Enhancing Language Access Grant", prefixes: ["Enhancing"] },
    { code: "EBDA", name: "EBDA", prefixes: ["EBDA"] },
    { code: "SWC", name: "SWC", prefixes: ["SWC"] },
    { code: "VCIF", name: "VCIF", prefixes: ["VCIF"] },
  ];

/**
 * Fiscal years the file holds that aren't shown (run.ts checks that each still has its problem):
 * - 2023: 1,578 rows have no Total_Pay, and the year's pay falls short of the years around it
 *   (regular pay $1,084 million, against $1,109 million in fiscal 2022 and $1,362 million in fiscal
 *   2024, with as many people as ever; the Police Department's regular pay falls from $140 million
 *   to $121 million). The Department doesn't say why.
 * - 2024: the business unit is blank on 31,499 of 32,238 rows, so the year has no agencies.
 */
export const NSH_HELD_BACK: ReadonlyMap<number, string> = new Map([
  [
    2023,
    "Fiscal 2023 (July 2022 to June 2023) isn't shown: the file leaves total pay blank on 1,578 of its rows, and the year's pay falls short of the years around it (regular pay of $1,084 million, against $1,109 million in fiscal 2022 and $1,362 million in fiscal 2024, for as many people; the Police Department's falls from $140 million to $121 million). The Department of Finance doesn't say why, so the year looks incomplete.",
  ],
  [
    2024,
    "Fiscal 2024 (July 2023 to June 2024) isn't shown: the file leaves the business unit blank on 31,499 of its 32,238 rows, so the year's employees can't be placed in an agency. Its totals are complete: $1,476 million paid to 26,938 people.",
  ],
]);

export const NSH_YEARS: readonly number[] = NSH_ALL_YEARS.filter((y) => !NSH_HELD_BACK.has(y));

/** What the file includes and leaves out: the Department's metadata and the units the file holds. */
export const NSH_COVERAGE = {
  includes: [
    'In the Department of Finance\'s words, "Details of earnings paid to employees on the Metro general government payroll per fiscal year, broken down by type of pay", from Oracle R12, "the same system used for the underlying detail of Metro\'s audited financial statements".',
    "Metro Nashville Public Schools: teachers, bus drivers, substitutes and other school staff are on the same payroll, in business units named for each school or office.",
    "Every Metro department, board and commission, and the offices of the county's elected officials and courts: the Sheriff, the Trustee, the Assessor of Property, the court clerks, the District Attorney General, the Public Defender, the General Sessions, Juvenile and State Trial Courts, and the Metropolitan Council.",
    "Election day and early voting workers, paid through an administrative account (about 900 to 2,000 people a year).",
  ],
  excludes: [
    "Agencies of Metro with payrolls of their own, which don't appear in the file: Nashville Electric Service, the Hospital Authority (Nashville General Hospital), WeGo Public Transit (one Metropolitan Transit Authority employee appears), the Metropolitan Nashville Airport Authority and the Metropolitan Development and Housing Agency.",
    "Employer costs that aren't pay, such as pension contributions and health insurance: the file holds only what employees were paid.",
  ],
};

export const NSH_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in Metro's earnings file, so the site can't show how old the workforce is or how many are near retirement.",
  },
  {
    topic: "benefits" as const,
    text: "Benefits aren't in the earnings file: pension contributions, health insurance and other employer costs come on top of wages.",
  },
  {
    topic: "hours" as const,
    text: "Hours worked aren't published, only the pay for them.",
  },
  {
    topic: "demographics" as const,
    text: "The earnings file doesn't say employees' sex, race or ethnicity; the Department says demographics are published in a separate dataset.",
  },
  {
    topic: "other" as const,
    text: "The file has no pay rate and no hire date, so full-time salaries and years of service can't be shown; no full-time or part-time flag and no appointment type; and no date anyone joined or left, so the employees counted are everyone paid regular pay during the fiscal year, not those on the payroll on its last day.",
  },
];

export const NSH_DEFINITIONS = {
  headcount:
    "Employees are everyone Metro paid regular pay during the fiscal year (July to June), each counted once, including people who joined or left during the year, election day workers and substitutes; the file has no date anyone joined or left, so who was on the payroll on June 30 can't be told apart. A person is the same name within a year: since fiscal 2020 the file gives a person a row for each business unit and job class they were paid in, and each is counted in the one that paid them the most regular pay. Two employees with the same name in a year count as one.",
  salary:
    "Full-time salaries can't be shown: Metro's earnings file has no pay rate or annual salary, only what each employee was paid in the year. Tables show the average wages paid instead.",
  wages:
    "Wages are what Metro paid in the fiscal year: regular pay (salary or scheduled hours), overtime (hours beyond the schedule) and other pay, which is the file's supplemental pay (on-call, degree and certification pay), longevity pay, bonuses, payouts (mostly vacation paid out when someone leaves) and other pay (clothing and phone allowances, staff development reimbursements and police secondary employment). They add up to the file's total pay for every row.",
  tenure: "Years of service can't be shown: Metro's earnings file has no hire dates.",
};

/**
 * People paid regular pay / Census ASPEP city-government employees: 1.03 to 1.13 for the years
 * shown (run.ts prints them). Census counts Nashville's consolidated government, schools included,
 * as one city government (data/workforce/4752004.json notes), so the comparison is with the
 * "city government" record.
 */
export const NSH_ASPEP_BAND = {
  min: 1.0,
  max: 1.2,
  justification:
    "Census counts the consolidated Metropolitan Government, Metro Nashville Public Schools included, as one city government, and so does the earnings file. The two still count different people. The file counts everyone paid regular pay at any time in the fiscal year: people who joined or left during it, about 900 to 2,000 election day and early voting workers, substitutes and seasonal staff. Census counts the people paid for the one pay period that includes March 12, but its count also takes in Nashville Electric Service (about 1,000 employees), the Hospital Authority (700 to 870) and, from 2023, WeGo Public Transit (about 780), which have their own payrolls and aren't in the file. Against Census's count less those three, the file's people come to 1.11 to 1.23 times it.",
};

/**
 * Annual wages / Census's one-month March payroll: 9.30 to 10.41 for the years shown (run.ts prints
 * them, with the split below).
 */
export const NSH_WAGE_BAND = {
  min: 9.0,
  max: 10.8,
  justification:
    "Census's March payroll for Nashville includes Nashville Electric Service, the Hospital Authority and, from 2023, WeGo Public Transit, a tenth to a seventh of it, whose pay isn't in the earnings file. Against Census's March payroll less those, a year's wages come to 10.4 to 11.8 times it. Metro's departments other than the schools are paid 11.4 to 12.9 times Census's March payroll for the same functions, about a year of monthly pay (more in fiscal 2021, when most employees were paid a one-time bonus); the schools are paid 8.9 to 11.1 times Census's March payroll for elementary and secondary education, less than twelve months' worth and varying more from year to year. The file holds no pension or health insurance costs: every column is pay to an employee.",
};

/** Metro's open data license and website terms (docs/data-terms.md: Metro Nashville, class B). */
export const NSH_TERMS =
  "Metro Nashville Open Data Executive Order (the item's license, https://www.nashville.gov/departments/metro-clerk/legal-resources/executive-orders/mayor-freddie-oconnell/fo018), and Metro's website Terms of Service (https://www.nashville.gov/departments/government/terms-service), which set Tennessee law, exclusive venue in the Davidson County courts and a time limit on claims; accepted by the site owner on December 15, 2026. Nothing was clicked or submitted.";
