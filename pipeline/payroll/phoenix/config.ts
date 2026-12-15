// Phoenix's payroll: the City of Phoenix publishes "Employee Compensation" on its open data portal
// (www.phoenixopendata.com/dataset/employee-compensation, CKAN on OpenGov), one CSV per calendar
// year, "employee-compensation-report-2016.csv" to "...-2025.csv" (ten resources, listed in the
// portal's sitemap-0.xml and read on December 15, 2026).
//
// What the files are, read from the files themselves on December 15, 2026 (the dataset page, which
// would carry the City's description and license, answers automated requests with a Cloudflare
// Turnstile check, HTTP 403, and was not read):
// - Five columns, the same every year: Name, Benefits Category, Department, Job Title and
//   Compensation. One row per employee, sorted by name: 15,013 to 16,485 rows a year. No employee
//   ID, pay rate, annual salary, hire or end date, full- or part-time field, appointment type or
//   active flag; Compensation is one total for the year, not split into regular pay and overtime.
// - The year's rows include people who were not on the payroll all year: 2025 lists two City
//   Managers and two Police Chiefs, 2025 nine Council Members for eight seats, and the summer's
//   lifeguards and pool staff, so a year is everyone paid in it (fields.headcount "year").
// - Benefits Category is a code (1 to 19, 998 and 999; written "001" from 2024). The City publishes
//   no legend that could be read. From the titles, 4 holds police officers, 5 firefighters, 6
//   police sergeants and lieutenants, 11 the Mayor and Council, and 998 and 999 lifeguards,
//   recreation leaders and instructors, library pages and police reserves; it is not read as a
//   schedule (fields.schedule "none") or an appointment type (fields.temporary false).
// - Departments are the same 35 to 39 every year (`PHX_DEPARTMENTS`); the City Court became the
//   Municipal Court in 2019, and five small offices appear from 2023.
// - Amounts: "110,190.59", "-1,244.40"; the 2022 file writes negatives in parentheses and zeros
//   as " -   ". The 2024 file ends with one empty row.
// - Names: the first column. The portal's CKAN API (/api/) and datastore (/datastore/*) are
//   disallowed by robots.txt, so nothing can be computed on the server; the files stream through
//   fetch.ts, which drops the Name column as each file arrives and caches the rest (fetch.ts
//   `withoutNames`). No name is stored or shown.
//
// robots.txt (www.phoenixopendata.com, December 15, 2026): a "*" group disallowing /api/,
// /datastore/*, /dataset/activity/*, /dataset/*/issues/*, /user/* and the language paths, a second
// "*" group with Crawl-delay 10, allows for a few site checkers and disallows for named crawlers;
// no group for EveryTaxDollarBot or any of Claude's agents (ClaudeBot, Claude-User,
// Claude-SearchBot, Claude-Web, anthropic-ai). The resource download links
// (/dataset/employee-compensation/resource/<id>/download) are allowed and redirect to the portal's
// file store on s3.amazonaws.com, whose robots.txt answers 403 (no robots.txt). 10 seconds between
// requests. No banner, form, login or click-through stands in front of the files.
//
// Terms: the portal's Terms of Use page answers with the same Turnstile check. The City's data
// disclaimer linked from the portal (phoenix.gov, docs/data-terms.md) says "By accessing this data
// you agree ... to hold the City harmless from and against any damages arising out of your use of
// this data": class B, accepted by the site's owner on December 15, 2026.

export const PHX = {
  code: "phoenix",
  placeId: "0455000",
  name: "Phoenix",
  publisher: "City of Phoenix",
  domain: "www.phoenixopendata.com",
  dataset: "employee-compensation",
  page: "https://www.phoenixopendata.com/dataset/employee-compensation",
  /** Calendar years: every file the City has published. */
  firstYear: 2016,
  lastYear: 2025,
  /** robots.txt Crawl-delay 10 for every agent. */
  pauseMs: 10_000,
  rawDir: "data/raw/payroll/phoenix",
  sourceId: (y: number) => `payroll-phoenix-${y}`,
} as const;

/** Each calendar year's CSV resource, as the portal's sitemap lists them (December 15, 2026). */
export const PHX_RESOURCES: Record<number, string> = {
  2016: "45ba7217-c1cf-4859-a40f-2c7f3220f5ba",
  2017: "31c9219c-b5e9-41eb-a356-b8007eb8b9b8",
  2018: "c69843c0-5885-47e7-8658-5c412825d533",
  2019: "eb5a7b0f-e0d3-4769-9692-aaac697780a0",
  2020: "50b3e8be-0691-442f-a1d8-1288376a36f4",
  2021: "6b520e4b-84e5-4be2-9c20-2f84787fdd62",
  2022: "8f46f810-986a-4eac-93d2-928805b139cb",
  2023: "83331410-fa04-4ae0-89f5-e40dbca9154c",
  2024: "3c521f8a-6dce-4341-a9a1-d71e6bc31490",
  2025: "4fdc59c4-581f-4a64-9b98-e36f122b8143",
};

export const resourceUrl = (y: number) =>
  `https://${PHX.domain}/dataset/${PHX.dataset}/resource/${PHX_RESOURCES[y]}/download`;

/** The columns of the cached file: fetch.ts's two numbers in place of Name, then the City's four. */
export const PHX_COLUMNS = [
  "Row",
  "Person",
  "Benefits Category",
  "Department",
  "Job Title",
  "Compensation",
] as const;

export const NO_DEPARTMENT = "Department not given";
export const NO_TITLE = "Title not given";

/** The parks department's three payroll departments, counted as one agency with three divisions. */
export const PARKS_AGENCY = "Parks and Recreation";

/**
 * Every department the files name, to the agency (and division) it is counted in. Departments are
 * written as the City writes them, except that the City Court is counted under its later name,
 * Municipal Court, and the parks department's three payroll departments (its staff, its aquatics
 * staff and its part-time employees) are one agency. A department not listed stops the run.
 */
export const PHX_DEPARTMENTS: Readonly<
  Record<string, { agency: string; division: string | null }>
> = {
  "Arts and Culture": { agency: "Arts and Culture", division: null },
  Aviation: { agency: "Aviation", division: null },
  "Budget And Research": { agency: "Budget And Research", division: null },
  "City Attorney & City Prosec.": { agency: "City Attorney & City Prosec.", division: null },
  "City Auditor": { agency: "City Auditor", division: null },
  "City Clerk": { agency: "City Clerk", division: null },
  "City Court": { agency: "Municipal Court", division: null },
  "City Manager And Staff-Funct.": { agency: "City Manager And Staff-Funct.", division: null },
  "City Retirement Board": { agency: "City Retirement Board", division: null },
  "Communications Office": { agency: "Communications Office", division: null },
  "Community & Economic Develop": { agency: "Community & Economic Develop", division: null },
  "Environmental Programs": { agency: "Environmental Programs", division: null },
  "Equal Opportunity Department": { agency: "Equal Opportunity Department", division: null },
  "Finance Department": { agency: "Finance Department", division: null },
  "Fire Department": { agency: "Fire Department", division: null },
  "Government Relations": { agency: "Government Relations", division: null },
  "Housing Dept": { agency: "Housing Dept", division: null },
  "Human Resources": { agency: "Human Resources", division: null },
  "Human Services Department": { agency: "Human Services Department", division: null },
  "Information Technology Depart.": { agency: "Information Technology Depart.", division: null },
  "Library Department": { agency: "Library Department", division: null },
  "Municipal Court": { agency: "Municipal Court", division: null },
  "Neighborhood Services Dept": { agency: "Neighborhood Services Dept", division: null },
  "Office Of Admin. Services": { agency: "Office Of Admin. Services", division: null },
  "Office Of Mayor And Council": { agency: "Office Of Mayor And Council", division: null },
  "Office Of The Council: Staff": { agency: "Office Of The Council: Staff", division: null },
  "Office Of The Mayor: Staff": { agency: "Office Of The Mayor: Staff", division: null },
  "PHX Employee Relations Board": { agency: "PHX Employee Relations Board", division: null },
  "Parks & Rec. Part-time EEs": { agency: PARKS_AGENCY, division: "Parks & Rec. Part-time EEs" },
  "Parks & Recreation: Aquatics": {
    agency: PARKS_AGENCY,
    division: "Parks & Recreation: Aquatics",
  },
  "Parks and Recreation Dept.": { agency: PARKS_AGENCY, division: "Parks and Recreation Dept." },
  "Phoenix Convention Center": { agency: "Phoenix Convention Center", division: null },
  "Planning & Development Dept": { agency: "Planning & Development Dept", division: null },
  "Police Department": { agency: "Police Department", division: null },
  "Public Defender's Office": { agency: "Public Defender's Office", division: null },
  "Public Information": { agency: "Public Information", division: null },
  "Public Transit": { agency: "Public Transit", division: null },
  "Public Works Department": { agency: "Public Works Department", division: null },
  "Street Transportation Dept": { agency: "Street Transportation Dept", division: null },
  Sustainability: { agency: "Sustainability", division: null },
  "Water Services Department": { agency: "Water Services Department", division: null },
  [NO_DEPARTMENT]: { agency: NO_DEPARTMENT, division: null },
};

export const phxAgency = (department: string) => PHX_DEPARTMENTS[department];

/**
 * What the file includes and leaves out. The City's dataset description couldn't be read (see the
 * header), so these come from what the files show: their departments, titles and amounts.
 */
export const PHX_COVERAGE = {
  includes: [
    "City of Phoenix employees in every City department: Police, Fire, Water Services, Public Works, Aviation (Sky Harbor International Airport), Parks and Recreation, the Library, Street Transportation, Planning and Development, the Municipal Court, the Convention Center, Human Services, Public Transit, the City Attorney and Prosecutor, the Mayor and Council and their staffs, and the administrative departments.",
    "Everyone paid during the calendar year, with each employee's department, job title and the year's compensation: full-time staff, part-time and seasonal workers such as lifeguards, recreation leaders and library pages, police reserves, people who joined or left during the year, and the Mayor and Council.",
  ],
  excludes: [
    "Benefits: health insurance, pensions and other employer costs are not in the file.",
    "Governments with payrolls of their own in Phoenix: Maricopa County, the school districts, Valley Metro and the State of Arizona.",
    "People paid through contracts rather than the payroll.",
  ],
};

export const PHX_GAPS = [
  {
    topic: "benefits" as const,
    text: "The file has no health insurance, pension or other benefit costs; the site shows wages only.",
  },
  {
    topic: "hours" as const,
    text: "The file doesn't give hours worked, regular or overtime.",
  },
  {
    topic: "age" as const,
    text: "The file gives no age or birth date.",
  },
  {
    topic: "demographics" as const,
    text: "The file gives no sex, race or ethnicity.",
  },
  {
    topic: "other" as const,
    text: "The file gives each employee one compensation figure for the year: no pay rate or annual salary, no split into regular pay, overtime and other pay, no hire date, no full- or part-time field and no division below the department. Its benefits category is a code the City doesn't explain in anything that could be read, so the site doesn't use it.",
  },
];

export const PHX_DEFINITIONS = {
  headcount:
    "People who held a position are everyone the City paid in the calendar year, each counted once, in the department and title the file gives them. The file has one row per employee for the whole year and no hire date, end date or active flag, so who was still on the payroll on December 31 can't be told: people who joined or left during the year, and seasonal and part-time workers such as lifeguards and recreation leaders, are counted too. Rows paid nothing, or less than nothing (corrections), aren't counted as people, but their amounts are in the year's wages.",
  salary:
    "The file gives no pay rate or annual salary, so full-time salaries aren't shown. Wages paid in the year (below) are what each person actually received, which for someone who joined, left, worked part of the year or was on unpaid leave is less than a year's pay.",
  wages:
    "Wages are the file's \"Compensation\" for each employee for the calendar year, as the City writes it: one figure, which the file doesn't split into regular pay, overtime and other pay. Benefits are not included.",
  tenure: "The file gives no hire date, so years of service aren't shown.",
};

/**
 * People paid in the year / Census ASPEP city-government employees in March. Observed 1.09 to
 * 1.17 for 2016 to 2025 (run.ts prints them and stops if the seasonal share or the ratio moves).
 */
export const PHX_ASPEP_BAND = {
  min: 1.04,
  max: 1.22,
  justification:
    "Census's city government and the City's file cover the same departments, but the file counts everyone paid at any time in the calendar year, while Census counts the people paid in one March pay period. The difference is mostly the summer: lifeguards and pool staff, recreation leaders and other seasonal and part-time workers, 1,400 to 2,000 people a year in the two benefits categories that hold them (998 and 999), whom a March count largely misses; people who joined or left during the year add the rest.",
};

/**
 * Annual compensation / Census's one-month March payroll, from 2017. Observed 9.26 to 9.83 (run.ts
 * prints them, and stops if they, or the step in Census's figure from March 2016 to March 2017,
 * move).
 */
export const PHX_WAGE_BAND = {
  min: 8.9,
  max: 10.2,
  justification:
    "A year holds about 12 months of pay, but the year's compensation comes to only 9.3 to 9.8 times Census's one-month March payroll from 2017. For March 2015 and March 2016 Census imputed all of the City's full-time employees for want of a survey response; from March 2017 nothing is imputed, and Census's March payroll per full-time employee is 17 to 44 percent higher than in March 2016 in every function, while the City's own file shows the year's compensation rising 5 percent from 2016 to 2017. So what the City reports to Census for March holds more per employee than one twelfth of the compensation in its file; neither Census's figures nor the file say what the difference is.",
};

/** The same, for 2016, before the step in Census's figure. Observed 11.99. */
export const PHX_WAGE_BAND_2016 = {
  min: 11.0,
  max: 13.0,
  justification:
    "A year holds about 12 months of pay, and in 2016 the year's compensation is 12.0 times Census's one-month March payroll. Census's March 2016 figures for the City are imputed for want of a survey response; from March 2017, when they are not, the ratio is 9.3 to 9.8 (see the notes).",
};

export const PHX_TERMS =
  "Public record of the City of Phoenix, published on its open data portal (phoenixopendata.com). The portal's dataset page and Terms of Use page answer automated requests with a Cloudflare Turnstile check, so no license could be read on December 15, 2026. The City's data disclaimer linked from the portal (https://www.phoenix.gov/administration/departments/communications/copyright.html) says \"By accessing this data you agree ... to hold the City harmless from and against any damages arising out of your use of this data\"; the site's owner accepted these terms on December 15, 2026 (docs/data-terms.md). Nothing was clicked or submitted on the portal.";
