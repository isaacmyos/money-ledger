// Washington's payroll: the State Employee Salary Database that the Office of Financial Management
// (OFM) compiles and the Legislative Evaluation and Accountability Program (LEAP) publishes on
// fiscal.wa.gov. The only copy published as a data file is "Annual Salary 2010 thru 2013" on the
// State's open-data portal (data.wa.gov dataset y3ds-rkew, attribution "fiscal.wa.gov"): one row per
// employee, agency and job title, with the employee's earnings in each of calendar 2010, 2011, 2012
// and 2013 in four columns. The rows carry names and no employee ID; we never download a name (see
// `rowsQuery`).
//
// Read on December 16, 2026:
// - The dataset's metadata (/api/views/y3ds-rkew.json): name "Annual Salary 2010 thru 2013",
//   description "State Employee Salaries by Calendar Year", license "Public Domain", attribution
//   "fiscal.wa.gov", and its one note: "Data represents total calendar year earnings, including base
//   pay and any additional compensation or premiums such as overtime, mileage reimbursement or
//   assignment pay." Columns: agency (a number), agencytitle, employeename, jobtitle, salary2010,
//   salary2011, salary2012, salary2013. The portal last changed the rows on January 22, 2015.
// - The FAQ attached to the dataset (SalaryDataFAQ.pdf, fiscal.wa.gov, dated June 2014; quoted in
//   `WA_COVERAGE` and `WA_DEFINITIONS`): total gross calendar-year earnings "paid through the
//   state's or institution of higher education's payroll systems", for employees who "earned more
//   than $100 in a position"; "It does NOT list annual base salary information"; employees with
//   more than one position or agency in a year are listed several times; student employees at the
//   colleges and universities are left out ("protected by federal regulation"); the names "of certain
//   employees whose jobs require confidentiality" are excluded.
// - fiscal.wa.gov's "Personnel Listed in the Database" (staffing/SalaryPersonnelIncluded.pdf, June
//   2014): the commodity commissions are not included ("There is no common payroll system used by
//   the commodity commissions"); community and technical college hourly employees may hold
//   positions "open for payment".
//
// Later years: fiscal.wa.gov's State Employee Salaries page (fiscal.wa.gov/Staffing/Salaries, read
// December 16, 2026) shows the current database only in an embedded interactive report (an
// app.powerbi.com viewer), and its "Download Data" link is a mailto: to LEAP ("Send this email to
// receive a link to a download file"). Neither is a published file we may fetch: the report is a
// browser app queried by script, and asking for the file by email is the owner's call. data.wa.gov's
// catalog holds no other State salary dataset (catalog search for salary, salaries, payroll,
// employee, earnings and compensation, December 16, 2026). So the layer stops at 2013.
//
// robots.txt (data.wa.gov, December 16, 2026): one "*" group (Crawl-delay 1) disallowing browse,
// catalog, OData, login and widget paths, not /resource/ or /api/views/; no group names
// EveryTaxDollarBot or any of Claude's agents (ClaudeBot, Claude-User, Claude-SearchBot,
// Claude-Web, anthropic-ai). The SODA endpoint (/resource/<id>) answers directly: no login, form,
// banner or terms to click. We wait 1.5 seconds between requests. fiscal.wa.gov has no robots.txt
// (HTTP 404, December 16, 2026), so nothing there is disallowed; only its pages and PDFs were read.
//
// Terms (docs/data-terms.md): data.wa.gov is class A ("Public Domain" on the dataset; no State terms
// on the portal), fiscal.wa.gov class A (LEAP's disclaimer, no user obligations). The Socrata
// platform's own terms (Tyler Technologies, class B (platform)) were accepted by the site owner on
// December 15, 2026, with every class-B term.

export const WA = {
  code: "wa",
  placeId: "53",
  name: "Washington",
  publisher: "Washington Office of Financial Management",
  host: "https://data.wa.gov",
  dataset: "y3ds-rkew",
  page: "https://data.wa.gov/d/y3ds-rkew",
  faq: "https://data.wa.gov/api/views/y3ds-rkew/files/wCDP7wLxo3uwEK87UvqNLlUKdVfF0DjRfvzw4JNNDHk?download=true&filename=SalaryDataFAQ.pdf",
  personnel: "https://fiscal.wa.gov/staffing/SalaryPersonnelIncluded.pdf",
  salariesPage: "https://fiscal.wa.gov/Staffing/Salaries",
  /** The calendar years the file holds, one column each. */
  dataYears: [2010, 2011, 2012, 2013] as const,
  /** The years published (2010 is held back: `WA_HELD_BACK`). */
  firstYear: 2011,
  lastYear: 2013,
  /** robots.txt Crawl-delay 1; we wait a little longer. */
  pauseMs: 1500,
  rowsSourceId: "payroll-wa-rows",
  totalsSourceId: "payroll-wa-totals",
  metaSourceId: "payroll-wa-metadata",
  pageSourceId: "payroll-wa-page",
} as const;

export type WaYear = (typeof WA.dataYears)[number];

export const WA_YEARS: readonly number[] = Array.from(
  { length: WA.lastYear - WA.firstYear + 1 },
  (_, i) => WA.firstYear + i,
);

/**
 * Calendar 2010 is held back. The file's first year lacks much of The Evergreen State College:
 * 1,055 rows paid $29.1 million in 2010, against 1,987 rows and $41.4 million in 2011 and 1,684
 * and $40.0 million in 2012, the College's regular faculty most of all (its four "FACULTY ..."
 * titles have 62 people in 2010 and 165 in 2011), and the State doesn't say why. Census's survey in
 * this site starts in 2012, so 2010 can't be checked against it either. run.ts measures the
 * College's figures from the file and stops if they change.
 */
export const WA_HELD_BACK = { year: 2010, agency: "376" } as const;

const resource = (format: "csv" | "json", query: string) =>
  `${WA.host}/resource/${WA.dataset}.${format}?${new URLSearchParams({ $query: query }).toString().replace(/\+/g, "%20")}`;

/** The columns the rows file holds (read.ts finds them by name and refuses any other). */
export const ROW_COLUMNS = [
  "person",
  "agency",
  "agencytitle",
  "jobtitle",
  "salary2010",
  "salary2011",
  "salary2012",
  "salary2013",
] as const;

/**
 * Every row, without names. The one thing that needs the name is done on the portal: the person
 * key, the smallest Socrata row identifier among the rows with the same name (the file has no
 * employee ID and no withheld-name placeholder: every name has a comma, and no name has more than
 * 13 rows). Only that opaque identifier comes back; the names never leave the portal. Ordered by
 * row identifier, so a rerun gets the same bytes.
 */
export const rowsQuery = `SELECT min(:id) OVER (PARTITION BY employeename) AS person, agency, agencytitle, jobtitle, salary2010, salary2011, salary2012, salary2013 ORDER BY :id LIMIT 400000`;
export const rowsUrl = resource("csv", rowsQuery);

const paid = (y: number) => `case(salary${y} > 0, 1, true, 0)`;
/**
 * The portal's own figures: rows, each year's earnings summed, rows paid and distinct names paid
 * in each year (only their count), negative and zero rows, and the smallest and largest amount.
 */
export const totalsQuery = `SELECT count(*) AS rows, ${WA.dataYears
  .map(
    (y) =>
      `sum(salary${y}) AS total${y}, sum(${paid(y)}) AS rows${y}, count(DISTINCT case(salary${y} > 0, employeename, true, NULL)) AS names${y}, sum(case(salary${y} < 0, 1, true, 0)) AS negative${y}, min(case(salary${y} > 0, salary${y}, true, NULL)) AS min${y}, max(salary${y}) AS max${y}`,
  )
  .join(
    ", ",
  )}, sum(case(salary2010 = 0 AND salary2011 = 0 AND salary2012 = 0 AND salary2013 = 0, 1, true, 0)) AS unpaid, count(DISTINCT agency) AS agencies`;
export const totalsUrl = resource("json", totalsQuery);

export const metadataUrl = `${WA.host}/api/views/${WA.dataset}.json`;

/**
 * Agency codes of the universities (360 to 380) and the community and technical colleges (605 to
 * 699), set against Census's higher education lines in the notes.
 */
export const isHigherEd = (code: string): boolean => {
  const n = Number(code);
  return (n >= 360 && n <= 380) || (n >= 605 && n <= 699);
};

/**
 * Agencies the State reorganized during the years kept, written as each year's file names them.
 * - Enterprise Services (179) and Consolidated Technology Services (163) took over General
 *   Administration (150), Personnel (111), the Public Printer (130) and Information Services (155)
 *   from October 2011.
 * - The Health Care Authority (107) took over the Medicaid program from Social and Health Services
 *   in July 2011 (316 rows paid in 2011, 1,192 in 2012).
 * - The Liquor Control Board (195) closed the State's liquor stores in June 2012, after
 *   Initiative 1183 (1,832 rows paid in 2011, 1,689 in 2012, 473 in 2013).
 */
export const WA_REORGANIZED = {
  enterpriseServices: "179",
  healthCareAuthority: "107",
  liquor: "195",
} as const;

/**
 * What the file includes and leaves out: OFM's FAQ and "Personnel Listed in the Database" (June
 * 2014), quoted where possible.
 */
export const WA_COVERAGE = {
  includes: [
    "Everyone paid through the State's payroll systems or a college's or university's own, in the FAQ's words \"total gross earnings paid through the state's or institution of higher education's payroll systems\": the executive agencies, the Legislature and its committees, the courts, the statewide elected offices, and the University of Washington, Washington State University, the regional universities, The Evergreen State College and the community and technical colleges.",
    "Full-time, part-time, temporary and seasonal workers alike, and people who joined or left during the year, each with the earnings the State paid them in the calendar year.",
    "Earnings from every funding source, federal grants and research contracts included; for people paid partly by another government (Superior Court judges, for example), only the State's share.",
  ],
  excludes: [
    'Student employees at the colleges and universities, whose records "are protected by federal regulation and [are] not public information" (student nursing technicians at the UW medical centers, student interns at the Washington State Historical Society and legislative interns are listed; legislative pages are not).',
    'The commodity commissions: "There is no common payroll system used by the commodity commissions, so that data is not included."',
    "Anyone paid $100 or less in a position in the year.",
    'Certain employees "whose jobs require confidentiality", and victims of domestic violence, whose rows the State leaves out.',
    "Pay adjustments made after the State extracted the data, in 2014.",
    "Benefits: the State's pension and health insurance costs are not in the file.",
  ],
};

export const WA_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in the State's file, so the site can't show how old the workforce is or how many are near retirement.",
  },
  {
    topic: "benefits" as const,
    text: "Pensions, health insurance and other benefits aren't in the file; the site shows gross earnings only.",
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
    text: "The file gives one figure for each person's year in each agency and job title, their total earnings: no overtime split, pay rate, annual salary or hire date, so overtime, full-time salaries and years of service can't be shown. It has no full- or part-time field and no appointment type, so full-time, part-time and seasonal workers can't be told apart. It has no employee ID either: a person's rows are tied together by name on the State's portal, so two employees with the same name count as one. The State publishes this file for 2010 to 2013 only, so the site shows 2011 to 2013 (2010 is held back) and nothing newer. Later years aren't published in a form the site can use: fiscal.wa.gov shows them only in an interactive report, and sends them as a file only to people who ask by email.",
  },
];

export const WA_DEFINITIONS = {
  headcount:
    "People who held a position are everyone the State paid in the calendar year, each counted once, in the agency and job title that paid them the most. The file gives each person's earnings for the whole year and has no active flag or end date, so who was still on the payroll on December 31 can't be told: people who left during the year, and seasonal and temporary workers, are counted too.",
  salary:
    "The file gives no pay rate or annual salary (\"It does NOT list annual base salary information\", in OFM's words), so full-time salaries aren't shown. Wages paid in the year (below) are what each person actually received, which for someone who joined, left or worked part of the year is less than a year's pay.",
  wages:
    "Wages are each person's total earnings in the calendar year as the file gives them: base pay and \"any additional compensation or premiums such as overtime, mileage reimbursement (DOT employees only), callback, standby or assignment pay\", in OFM's words, in one figure the file doesn't split. The Department of Transportation's mileage reimbursements are in it and can't be taken out. Benefits are not included.",
  tenure: "The file gives no hire date, so years of service aren't shown.",
};

/**
 * Payroll headcount / Census ASPEP state government employees. run.ts prints the ratios; observed
 * 1.0023 (2012) and 1.0143 (2013).
 */
export const WA_ASPEP_BAND = {
  min: 0.92,
  max: 1.1,
  justification:
    "The file covers nearly the whole state government Census counts, the universities and colleges included, so the two counts are close. They differ in both directions and nearly cancel: the file counts everyone paid at any time in the calendar year, people who left and seasonal workers included, while Census counts one March pay period; and the file leaves out the colleges' and universities' student employees, whom the State keeps private, and the commodity commissions, which have no common payroll system.",
};

/**
 * Annual earnings / Census's one-month March payroll. run.ts prints the ratios; observed 12.05
 * (2012) and 12.05 (2013).
 */
export const WA_WAGE_BAND = {
  min: 11.0,
  max: 13.0,
  justification:
    "The file covers nearly the whole state government, so a year's earnings come to about twelve times Census's one-month March payroll: the twelve months of pay, with overtime and other premiums, people who left during the year and the Department of Transportation's mileage reimbursements added to the file, and the student employees the file leaves out, and the commodity commissions, taken from it.",
};

export const WA_TERMS =
  "The dataset is marked \"Public Domain\" on data.wa.gov (attribution: fiscal.wa.gov); the portal sets no State terms of use (class A in docs/data-terms.md). fiscal.wa.gov, where LEAP publishes the database and OFM's notes, carries LEAP's disclaimer and puts no obligations on the user (class A). The Socrata platform's terms (Tyler Technologies, class B) were accepted by the site owner on December 15, 2026, with every class-B term. Nothing was clicked or submitted on either site.";
