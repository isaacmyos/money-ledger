// Boston's payroll: the City of Boston publishes the "Employee Earnings Report" on Analyze Boston
// (data.boston.gov, CKAN dataset employee-earnings-report, package
// 418983dc-7cae-42bb-88e4-d56f5adcf869): one file per calendar year from 2011, one row per employee
// and department, with the year's regular, retroactive, other, overtime, injured, detail and Quinn
// education incentive pay and their total. The rows carry names and no employee ID; we never
// download a name (see `rowsQuery`).
//
// Read on December 15, 2026, from the dataset's metadata (CKAN package_show), its datastore tables
// (datastore_search, columns only) and the "Payroll Categories" file the City publishes with it
// (payroll_categories.xlsx, "Last revised: 2/28/25"):
// - The description: "Each year, the City of Boston publishes payroll data for employees. This
//   dataset contains employee names, job details, and earnings information including base salary,
//   overtime, and total compensation for employees of the City." Boston Public Schools staff are on
//   the City's payroll and in the file, department by department (each school and central office).
// - The columns are the same in every year from 2011 to 2025; only their spelling changes
//   (`BOS_RESOURCES`). There is no employee ID, hire date, pay rate, annual salary, full- or
//   part-time field, appointment type, active flag or end date: each row is one person's pay for the
//   whole year in one department and title, so the headcount is everyone who held a position during
//   the year (`BOS_DEFINITIONS`), and a person's rows are tied together by name within a year only. 2023's file is a spreadsheet and 2022's a
//   sheet exported to CSV; the portal loads every year into its datastore.
// - The Payroll Categories file defines each pay column (`BOS_PAY_KINDS`).
// - The datastore tables were checked against the files themselves on December 15, 2026: each
//   year's file was read once, in memory (never saved), and its rows counted and its total column
//   summed (`BOS_FILE_CHECK`). The tables hold the same rows, except that 2018's file repeats its
//   header line twice in the middle (two rows that read "DEPARTMENT_NAME", "TITLE" and so on) and
//   2021's table ends with six empty rows; read.ts drops both and counts them.
// - License: Open Data Commons Public Domain Dedication and License (PDDL) on the package.
//
// robots.txt (data.boston.gov, December 15, 2026): the "*" group disallows /api/, /datastore/*,
// /dataset/activity/* and other page paths, and a second "*" group sets Crawl-delay 10; no group
// names EveryTaxDollarBot or any of Claude's agents (ClaudeBot, Claude-User, Claude-SearchBot,
// Claude-Web, anthropic-ai). The CKAN Action API (/api/3/action/) is on the reviewed allowlist
// (pipeline/lib/fetch/robots.ts, docs/operations.md), so the datastore is read through
// datastore_search_sql; the Crawl-delay is kept (10 seconds between requests). The yearly files
// (/dataset/<id>/resource/<id>/download/...) are allowed and redirect to the portal's file store on
// s3.amazonaws.com, whose robots.txt answers 403 (no robots.txt). No form, login, banner or
// click-through stands in front of the data.
//
// Terms: the City of Boston's Terms of Use ("By using Boston.gov or any digital City service, you
// agree to our Terms of Use", with an indemnity and duty to defend) bind by use: class B in
// docs/data-terms.md. The site's owner accepted them on December 15, 2026.

export const BOS = {
  code: "boston",
  placeId: "2507000",
  name: "Boston",
  publisher: "City of Boston",
  host: "https://data.boston.gov",
  packageId: "418983dc-7cae-42bb-88e4-d56f5adcf869",
  page: "https://data.boston.gov/dataset/employee-earnings-report",
  categoriesUrl:
    "https://data.boston.gov/dataset/418983dc-7cae-42bb-88e4-d56f5adcf869/resource/609a6014-5ab0-49d9-8c38-1389e7bf0d41/download/payroll_categories.xlsx",
  /** Calendar years published here: every file the City has published, 2011 to 2025. */
  firstYear: 2011,
  lastYear: 2025,
  /** robots.txt Crawl-delay 10. */
  pauseMs: 10_000,
  sourceId: (y: number) => `payroll-boston-earnings-${y}`,
  fileSourceId: (y: number) => `payroll-boston-file-${y}`,
  totalsSourceId: "payroll-boston-earnings-totals",
  pageSourceId: "payroll-boston-earnings-page",
} as const;

/** The datastore's column names for one year: they follow each file's own header. */
export interface BosColumns {
  name: string;
  department: string;
  title: string;
  regular: string;
  retro: string;
  other: string;
  overtime: string;
  injured: string;
  detail: string;
  quinn: string;
  total: string;
}

export interface BosResource {
  /** CKAN resource id: the datastore table and the file's address. */
  id: string;
  /** The file name in the download address. */
  file: string;
  columns: BosColumns;
}

const cols = (
  over: Partial<BosColumns>,
  base: BosColumns = {
    name: "NAME",
    department: "DEPARTMENT_NAME",
    title: "TITLE",
    regular: "REGULAR",
    retro: "RETRO",
    other: "OTHER",
    overtime: "OVERTIME",
    injured: "INJURED",
    detail: "DETAIL",
    quinn: "QUINN/EDUCATION INCENTIVE",
    total: "TOTAL EARNINGS",
  },
): BosColumns => ({ ...base, ...over });

/** Each calendar year's resource (CKAN package_show and datastore_search, December 15, 2026). */
export const BOS_RESOURCES: Readonly<Record<number, BosResource>> = {
  2011: {
    id: "a861eff8-facc-4372-9b2d-262c2887b19e",
    file: "employee-earnings-report-2011.csv",
    columns: {
      name: "Name",
      department: "Department Name",
      title: "Title",
      regular: "Regular",
      retro: "Retro",
      other: "Other",
      overtime: "Overtime",
      injured: "Injured",
      detail: "Detail",
      quinn: "Quinn",
      total: "Total Earnings",
    },
  },
  2012: {
    id: "d96dd8ad-9396-484a-87af-4d15e9e2ccb2",
    file: "employee-earnings-report-2012.csv",
    columns: cols({ department: "DEPARTMENT", quinn: "QUINN" }),
  },
  2013: {
    id: "fac6a421-72fb-4f85-b4ac-4aca1e32d94e",
    file: "employee-earnings-report-2013.csv",
    columns: cols({ department: "DEPARTMENT", quinn: "QUINN" }),
  },
  2014: {
    id: "941c9de4-fb91-41bb-ad5a-43a35f5dc80f",
    file: "employee-earnings-report-2014.csv",
    columns: cols({ department: "DEPARTMENT NAME", quinn: "QUINN" }),
  },
  2015: {
    id: "2ff6343f-850d-46e7-98d1-aca79b619fd6",
    file: "employee-earnings-report-2015.csv",
    columns: cols({ detail: "DETAILS" }),
  },
  2016: {
    id: "8368bd3d-3633-4927-8355-2a2f9811ab4f",
    file: "employee-earnings-report-2016.csv",
    columns: cols({}),
  },
  2017: {
    id: "70129b87-bd4e-49bb-aa09-77644da73503",
    file: "employee-earnings-report-2017.csv",
    columns: cols({ department: "DEPARTMENT NAME" }),
  },
  2018: {
    id: "31358fd1-849a-48e0-8285-e813f6efbdf1",
    file: "employeeearningscy18full.csv",
    columns: cols({}),
  },
  2019: {
    id: "3bdfe6dc-3a81-49ce-accc-22161e2f7e74",
    file: "allemployeescy2019_feb19_20final-all.csv",
    columns: cols({}),
  },
  2020: {
    id: "e2e2c23a-6fc7-4456-8751-5321d8aa869b",
    file: "city-of-boston-calendar-year-2020-earnings.csv",
    columns: cols({ quinn: "QUINN / EDUCATION INCENTIVE" }),
  },
  2021: {
    id: "ec5aaf93-1509-4641-9310-28e62e028457",
    file: "employee-earnings-report-2021.csv",
    columns: cols({ quinn: "QUINN_EDUCATION_INCENTIVE", total: "TOTAL_GROSS" }),
  },
  2022: {
    id: "63ac638b-36c4-487d-9453-1d83eb5090d2",
    file: "finalconsolidatedcy22earnings_feb2023.xlsx-sheet1.csv",
    columns: cols({ quinn: "QUINN_EDUCATION", total: "TOTAL_ GROSS" }),
  },
  2023: {
    id: "6b3c5333-1dcb-4b3d-9cd7-6a03fb526da7",
    file: "employee-earnings-report-2023.xlsx",
    columns: cols({ quinn: "QUINN_EDUCATION", total: "TOTAL GROSS" }),
  },
  2024: {
    id: "579a4be3-9ca7-4183-bc95-7d67ee715b6d",
    file: "employee_earnings_report_2024.csv",
    columns: cols({ quinn: "QUINN_EDUCATION", total: "TOTAL GROSS" }),
  },
  2025: {
    id: "29b3544f-752a-4cb1-a6af-a1de153d20a0",
    file: "employee-earnings-report-2025.csv",
    columns: cols({ quinn: "QUINN_EDUCATION", total: "TOTAL GROSS" }),
  },
};

export const resourceOf = (y: number): BosResource => {
  const r = BOS_RESOURCES[y];
  if (r === undefined) throw new Error(`No Boston earnings file listed for ${y}`);
  return r;
};

/** The published file for a year (the dataset page's download link). */
export const fileUrl = (y: number): string =>
  `${BOS.host}/dataset/${BOS.packageId}/resource/${resourceOf(y).id}/download/${resourceOf(y).file}`;

const q = (s: string) => `"${s}"`;

/** The pay columns read, in the order the file gives them, under the names read.ts expects. */
export const PAY_COLUMNS = [
  "regular",
  "retro",
  "other",
  "overtime",
  "injured",
  "detail",
  "quinn",
] as const;
export type PayColumn = (typeof PAY_COLUMNS)[number];

/** The columns every rows file holds, under these names (read.ts finds them by name). */
export const ROW_COLUMNS = [
  "row",
  "person",
  "unnamed",
  "department",
  "title",
  ...PAY_COLUMNS,
  "total",
] as const;

/**
 * One calendar year's rows, without names. The one thing that needs the name is done on the portal:
 * the person key, the smallest datastore row number among the year's rows with the same name (and
 * whether the row has a name at all). Only row numbers come back; the final columns never include
 * the name. Ordered by row number, so a rerun gets the same bytes.
 */
export function rowsQuery(y: number): string {
  const c = resourceOf(y).columns;
  const pay = PAY_COLUMNS.map((k) => `${q(c[k])} AS ${k}`).join(", ");
  return `SELECT _id AS row, min(_id) OVER (PARTITION BY ${q(c.name)}) AS person, (${q(c.name)} IS NULL) AS unnamed, ${q(c.department)} AS department, ${q(c.title)} AS title, ${pay}, ${q(c.total)} AS total FROM ${q(resourceOf(y).id)} ORDER BY _id`;
}

const sqlUrl = (sql: string) =>
  `${BOS.host}/api/3/action/datastore_search_sql?${new URLSearchParams({ sql }).toString().replace(/\+/g, "%20")}`;

export const rowsUrl = (y: number): string => sqlUrl(rowsQuery(y));

/** Every year read. */
export const BOS_YEARS: readonly number[] = Array.from(
  { length: BOS.lastYear - BOS.firstYear + 1 },
  (_, i) => BOS.firstYear + i,
);

/**
 * The portal's own counts by year: rows, rows with a name, and distinct names (only the count of
 * them). For the row-count check (the datastore answers at most 32,000 rows a query) and the notes.
 */
export const totalsQuery = BOS_YEARS.map((y) => {
  const r = resourceOf(y);
  const n = q(r.columns.name);
  return `SELECT ${y} AS year, count(*) AS rows, count(${n}) AS named, count(DISTINCT ${n}) AS names FROM ${q(r.id)}`;
}).join(" UNION ALL ");
export const totalsUrl = sqlUrl(`${totalsQuery} ORDER BY year`);

/**
 * Each year's file as published, read once on December 15, 2026 (in memory, never saved): its rows
 * and its total column summed as written, in cents. 2018's rows include the two repeated header
 * lines, whose total cell reads "TOTAL EARNINGS" and adds nothing; 2021's leave out the six empty
 * rows the datastore table ends with.
 */
export const BOS_FILE_CHECK: Readonly<Record<number, { rows: number; totalCents: number }>> = {
  2011: { rows: 20_509, totalCents: 129_746_662_718 },
  2012: { rows: 21_140, totalCents: 131_506_330_335 },
  2013: { rows: 22_469, totalCents: 138_435_039_386 },
  2014: { rows: 22_233, totalCents: 148_785_276_879 },
  2015: { rows: 21_902, totalCents: 155_189_238_346 },
  2016: { rows: 22_046, totalCents: 158_021_028_637 },
  2017: { rows: 22_245, totalCents: 159_090_561_810 },
  2018: { rows: 23_605, totalCents: 172_056_751_737 },
  2019: { rows: 23_312, totalCents: 179_673_808_586 },
  2020: { rows: 21_858, totalCents: 181_994_952_738 },
  2021: { rows: 22_546, totalCents: 186_664_338_422 },
  2022: { rows: 23_204, totalCents: 193_062_517_557 },
  2023: { rows: 25_812, totalCents: 214_274_811_021 },
  2024: { rows: 25_530, totalCents: 241_953_433_747 },
  2025: { rows: 25_397, totalCents: 245_554_821_885 },
};

/**
 * The City's pay columns, mapped to the site's three kinds. The City's own definitions (Payroll
 * Categories, revised February 28, 2025):
 * - Regular: "Base salary and anything that does not fall into one of the other categories",
 *   including earnings advances, longevity and career awards, shift differentials, pay for special
 *   titles, skills or education and out-of-grade pay, none of them "related to hours worked beyond
 *   normal workday schedule". Regular.
 * - Injured: "Regular Injured Earnings" and retroactive injured earnings: pay while out injured on
 *   duty, a paid leave. Regular.
 * - Overtime: "Billable Overtime" and pay "related to hours worked beyond the normal workday
 *   schedule". Overtime.
 * - Retro: "Regular Retroactive Earnings" and "Retroactive Overtime Earnings", back pay for an
 *   earlier period. Other: the file doesn't split it.
 * - Other: bonus incentives, grievances and settlements, vacation and sick leave buybacks, stipends,
 *   and "Reimbursement expenses paid through payroll - e.g., Uniform Allowance, Mileage
 *   Reimbursement, Tool Allowance". Other: the file doesn't split the reimbursements out.
 * - Detail: "Paid Detail Earnings", police officers' paid details, which the City lists apart from
 *   overtime. Other.
 * - Quinn: "Education Incentive Earnings - Police Uniform Only". Other.
 */
export const BOS_PAY_KINDS: Readonly<Record<PayColumn, "regular" | "overtime" | "other">> = {
  regular: "regular",
  injured: "regular",
  overtime: "overtime",
  retro: "other",
  other: "other",
  detail: "other",
  quinn: "other",
};

/**
 * The Boston Public Schools: the file lists each school and central office as a department of its
 * own (230 or so departments a year, most of them schools), with no field that says which are the
 * schools'. They are put together as one agency, "Boston Public Schools", whose divisions are the
 * file's departments; every other department is an agency of its own. A department is the
 * schools' if its name starts with "BPS " (most of them from 2014 to 2022), names a school (`BPS_SCHOOL`), or is one
 * of the schools' central offices (`BPS_OFFICES`); it is the City's if it is in `CITY_DEPARTMENTS`.
 * A name in neither stops the run, as does one in both.
 */
export const BPS_AGENCY = "Boston Public Schools";

/** School names: elementary, middle, K-8, high schools, academies, early learning centers. */
export const BPS_SCHOOL =
  /(Elementary|Elem\b|K-8|K-12|3-8|K0-2|\bHigh\b|\bHS\b|\bHi$|Academy|Acad\b|\bEEC\b|\bELC\b|\bEES\b|Early Ed|Early Learning|Middle|Pilot|School|Sch\b|Montessori|Upper|Horace Mann|Carter|Newcomers|Diplomas Plus|Another Course|Madison Park|English High|Boston Latin|Latin Academy|TechBoston|Tech Boston|Excel|O'Bryant|Mission Hill|Charter|Collaborative|Day & Evening|Evening Academy|Adult Technical|Albert Holland|UP Academy|UP "Unlocking|WREC|HPEC|BTU|Haley|Kennedy|Greenwood|Mildred|Curley|Edison|Eliot|Henderson|Hernandez|Higginson|Hurley|Jackson\/Mann|Kilmer|King\b|Lyndon|Lyon|Mattahunt|Mendell|Muniz|Perry|Quincy|Roosevelt|Shaw|Tobin|Umana|Warren|Young Achievers|Ellison|Gardner|Dearborn|Frederick|Orchard Gardens|Ohrenberger|Condon|Murphy|Mozart|Blackstone|Trotter|Tynan|Dever|Mather|Russell|Otis|Ellis|Haynes|Baldwin|Alighieri|Lee\b|Adams|Bates|Beethoven|Bradley|Channing|Chittick|Clap|Conley|Everett|Grew|Guild|Hale|Holmes|Kenny|Manning|Mason|O'Donnell|Perkins|Philbrick|Winship|Winthrop|Fenway|Snowden|Brighton|Charlestown|East Boston|Burke|Dorchester|Hennigan|Harvard|Irving|Edwards|McCormack|McKay|Mckay|McKinley|Sumner|Taylor|Timilty|Ruth Batson|Mel H King|Sarah Roberts|Boston Arts|Boston Green|Green Academy|Boston International|Boston Comm|Boston Adult|Boston Day|Comm Academy|Community Academy|Greater Egleston|Urban Science|West Roxbury|Dudley St|Roland Hayes)/;

/**
 * The schools' central offices whose names don't say so. Checked against the file's titles: each
 * employs teachers, paraprofessionals, bus monitors, cooks, custodians, school nurses or other
 * school staff, or holds the Superintendent's office.
 */
export const BPS_OFFICES: ReadonlySet<string> = new Set([
  "Accountability",
  "Achievement Gap",
  "Adult Education",
  "Advancement & Ext. Affairs",
  "Advancement & External Affairs",
  "Alternative Education",
  "Asst Superintendent-Network A",
  "Asst Superintendent-Network B",
  "Asst Superintendent-Network C",
  "Asst Superintendent-Network D",
  "Asst Superintendent-Network E",
  "Asst Superintendent-Network F",
  "Asst Superintendent-Network G",
  "Athletics",
  "Behavioral Health Services",
  "Budget",
  "Business Services",
  "Capital Planning",
  "Career & Technical Ed",
  "Career & Technical Education",
  "Chief Academic Officer",
  "Chief Financial Officer",
  "Chief of Staff",
  "Chief Operating Officer",
  "Communications",
  "Data & Accountability",
  "Data Info and Sys Improvement",
  "Early Childhood",
  "English Language Learn",
  "Enrollment Services",
  "Equity",
  "Expanded Learning Opps",
  "Facilities Management",
  "Fam & Student Engagemt",
  "Family & Community Advancement",
  "Finance",
  "Food & Nutrition Services",
  "Food & Nutrition Svc",
  "Health & Wellness",
  "Health Services",
  "High School Renewal",
  "Human Capital",
  "Info & Instr Technology",
  "Innovation Department",
  "Institutional Advancemt",
  "Instr & Info Technology",
  "Labor Relations",
  "Legal Advisor",
  "Multilingual Multicultural Ed",
  "Office of Human Resources BPS",
  "Operations",
  "Opportunity Gaps",
  "Planning & Engineering",
  "Professional Developmnt",
  "Research Assess & Eval",
  "Road to Success",
  "Safety Services",
  "School Support",
  "School Support & Tranformation",
  "Special Education",
  "Special Education Transition",
  "Strategy",
  "Strategy Department",
  "Student Support",
  "Student Support Svc",
  "Succeed Boston",
  "Superintendent",
  "Superintendent's Office",
  "Teaching & Learning",
  "Transformation",
  "Transportation",
  "Turnaround and Transformation",
  "Unified Student Svc",
  "Welcome Services",
]);

/** The City's own departments (every one the files name from 2011 to 2025). */
export const CITY_DEPARTMENTS: ReadonlySet<string> = new Set([
  "Administration and Finance",
  "Age Strong",
  "Arts & Cultural Development",
  "ASD Graphic Arts",
  "ASD Human Resources",
  "ASD Intergvernmtl Relations",
  "ASD Office of Budget Mangmnt",
  "ASD Office Of Labor Relation",
  "ASD Purchasing Division",
  "Assessing Department",
  "Auditing Department",
  "Black Male Ad",
  "Boston City Council",
  "Boston Cntr - Youth & Families",
  "Boston Cntr-Youth & Families",
  "Boston Fire Department",
  "Boston Police Department",
  "Boston Public Library",
  "Boston Retirement System",
  "Cemetery Division",
  "City Clerk",
  "Comm. for Persons with Disabil",
  "Consumer Affairs & Licensing",
  "Dept of Voter Mobilization",
  "DND Neighborhood Development",
  "Dpt of Innovation & Technology",
  "Elderly Commission",
  "Election Dept-Listing Board",
  "Election Division",
  "Emergency Management",
  "Emergency Preparedness",
  "Environment Department",
  "Fair Housing & Equity",
  "Finance Commission",
  "HBI Retirees,et al",
  "Health & Human Servs",
  "Human Rights Commission",
  "Human Services",
  "Immigrant Advancement",
  "Inspectional Services Dept",
  "Labor Compliance & Worker Prot",
  "Law Department",
  "LGBTQ+ Advancement",
  "Licensing Board",
  "Mayor's Office",
  "Mayor's Office-Public Info",
  "Neighborhood Development",
  "Neighborhood Services",
  "Ofc Boston Residents Job Pol",
  "Ofc Chf Public Works Transport",
  "Ofc of Strts, Trnsp & Sani",
  "Off of Eco Opp & Incl",
  "Off of Historic Pres",
  "Off of Part Budgeting",
  "Offc of Language and Communica",
  "Office of Admin & Finance",
  "Office of Arts & Culture",
  "Office Of Civil Rights",
  "Office of Diversity",
  "Office of Economic Development",
  "Office of Equity",
  "Office of Finance",
  "Office of Finance & Budget",
  "Office of Food Justice",
  "Office of Housing",
  "Office of New Bostonians",
  "Office of People Operations",
  "Office of RRE",
  "Office of Streets",
  "Office of Tourism",
  "Office ofWorkforce Development",
  "OPAT",
  "Parks Department",
  "Planning",
  "Planning & Design",
  "Procurement",
  "Property Management",
  "Public Facilities Department",
  "Public Works Department",
  "Registry Division",
  "Small & Local Business",
  "State Boston Retirement Syst",
  "Supplier & Workforce Diversity",
  "Supplier Diversity",
  "Traffic Division",
  "Transportation Department",
  "Transportation-Parking Clerk",
  "Treasury-Collecting Division",
  "Treasury-Treasury Division",
  "Veterans' Services",
  "Women's Advancement",
  "Women's Commission",
  "Workers Compensation Service",
  "Youth Employment & Opportunity",
  "Youth Engagement & Employment",
  "Youth Fund",
]);

/** Which side a department name falls on (see `BPS_AGENCY`), or undefined when it is unknown. */
export function departmentSide(name: string): "schools" | "city" | undefined {
  name = name.replace(/\s+/g, " ").trim();
  const city = CITY_DEPARTMENTS.has(name);
  const office = BPS_OFFICES.has(name);
  if (city && office) return undefined;
  // A City department whose name happens to read like a school's stays the City's.
  if (city) return "city";
  if (office || name.startsWith("BPS ") || BPS_SCHOOL.test(name)) return "schools";
  return undefined;
}

/**
 * What the file includes and leaves out: the City's dataset description and Payroll Categories,
 * and the departments the file itself lists.
 */
export const BOS_COVERAGE = {
  includes: [
    "Everyone the City of Boston pays, in the City's words \"employees of the City\": the City's departments (Police, Fire, Public Works, Parks, the Public Library, Boston Centers for Youth and Families, the Retirement System and the rest) and the Boston Public Schools, whose staff are on the City's payroll and listed school by school and office by office.",
    "Full-time, part-time, seasonal and substitute workers alike, each with the year's regular, injured, overtime, retroactive, detail, education incentive and other pay.",
  ],
  excludes: [
    "Benefits: the City's pension, health insurance and other benefit costs are not in the file.",
    "Bodies with payrolls of their own, such as the Boston Housing Authority, the Boston Water and Sewer Commission, the Boston Public Health Commission and the Suffolk County Sheriff.",
    "People paid through contracts rather than the payroll.",
  ],
};

export const BOS_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in the City's file, so the site can't show how old the workforce is or how many are near retirement.",
  },
  {
    topic: "benefits" as const,
    text: "Pensions, health insurance and other benefits aren't in the file; the site shows wages only.",
  },
  {
    topic: "hours" as const,
    text: "The file doesn't give hours worked, regular or overtime.",
  },
  {
    topic: "demographics" as const,
    text: "The file doesn't say employees' sex, race or ethnicity.",
  },
  {
    topic: "other" as const,
    text: "The file has no pay rate, annual salary or hire date, so full-time salaries and years of service can't be shown; the figures are what each person was actually paid in the year. It has no full- or part-time field and no appointment type, so full-time, part-time, seasonal and substitute workers can't be told apart. It has no employee ID either: a person's rows are tied together by name on the City's portal, so two employees with the same name count as one.",
  },
];

export const BOS_DEFINITIONS = {
  headcount:
    "People who held a position are everyone the City paid regular or injured pay at any time in the calendar year, each counted once, in the department and title that paid them the most regular pay. The file gives each person's pay for the whole year and has no active flag or end date, so who was still on the payroll on December 31 can't be told: people who left during the year, and seasonal, summer and substitute workers, are counted too. People paid only back pay, buybacks or other pay after leaving aren't counted, but their pay is in the year's wages.",
  salary:
    "The file gives no pay rate or annual salary, so full-time salaries aren't shown. Wages paid in the year (below) are what each person actually received, which for someone who joined, left or was on unpaid leave during the year is less than a year's pay.",
  wages:
    "Wages are what the City paid in the calendar year. Regular pay is base pay, with longevity, shift differentials and pay for special skills or education, and injured pay (pay while out injured on duty). Overtime is pay for hours beyond the normal workday. Other pay is retroactive pay for earlier periods, police paid details, the police education incentive (the Quinn Bill), bonuses, settlements, buybacks of unused vacation and sick leave, stipends, and allowances the City pays through the payroll, such as uniform and mileage allowances, which the file doesn't separate. Benefits are not included.",
  tenure: "The file gives no hire date, so years of service aren't shown.",
};

/**
 * Payroll headcount / Census ASPEP city-government employees. Observed 0.99 (2020) to 1.05 (2017,
 * 2023) for 2012 to 2025; run.ts prints the ratios.
 */
export const BOS_ASPEP_BAND = {
  min: 0.94,
  max: 1.1,
  justification:
    "Census counts the Boston Public Schools as part of the City of Boston's government, a school system the City runs rather than a district of its own, and the schools' staff are on the City's payroll and in this file, so the two counts cover the same government: the City's departments and its schools. The file counts everyone who held a position at any time in the year, people who left and seasonal, summer and substitute workers included, while Census counts the people paid in one March pay period, so the file's count runs at or a little above Census's.",
};

/**
 * Annual wages / Census's one-month March payroll. Observed 11.27 (2020) to 12.61 (2014) for 2012
 * to 2025; run.ts prints the ratios.
 */
export const BOS_WAGE_BAND = {
  min: 10.8,
  max: 13.2,
  justification:
    "A year holds about 12 months of pay for the same departments and schools. The year also holds pay a single March month doesn't show evenly: overtime, police paid details, retroactive raises under new contracts (paid to people who had left, too), buybacks and settlements, and the pay of people who joined or left during the year.",
};

export const BOS_TERMS =
  'Open Data Commons Public Domain Dedication and License (PDDL), the dataset\'s license on Analyze Boston. The City of Boston\'s Terms of Use (https://www.boston.gov/government/cabinets/innovation-and-technology/terms-use-and-privacy-policy-city-boston-digital) say "By using Boston.gov or any digital City service, you agree to our Terms of Use" and ask the user to "indemnify, hold harmless, and assume the defense of the City"; they were accepted by the site owner on December 15, 2026 (docs/data-terms.md). Nothing was clicked or submitted on the portal.';
