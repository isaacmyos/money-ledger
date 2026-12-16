// Texas's Workforce layer: the State Auditor's Office's yearly reports on full-time equivalent (FTE)
// state employees, one PDF a fiscal year (September to August), read for their two appendix tables
// of each state agency's and each higher education institution's annual average FTEs.
//
// Why this source (checked December 16, 2026): Texas publishes no employee-level payroll or salary
// file. The Comptroller's page of databases says "The Employee Information System (EIS) application
// is no longer available effective May 31, 2025" (comptroller.texas.gov/transparency/open-data/
// cpa-databases/), and its payments dashboard is a one-selection-at-a-time tool (see the checkbook
// item of data/inventory/48.json). The State Auditor's Office (SAO) publishes, on its Human
// Resources site (hr.sao.texas.gov/Reports/Category/FTE/, which links each report on
// sao.texas.gov), "A Summary Report on Full-time Equivalent State Employees for Fiscal Year N"
// (fiscal 2015 to 2024) and "Full-time Equivalent State Employees for Fiscal Year 2025". Its other
// workforce reports are aggregates too: the yearly classified employee turnover report (a headcount
// of classified employees at state agencies only, no higher education), and the Legislative
// Workforce Summaries (one PDF per agency for fiscal 2022 and 2024, with an average salary of
// classified full-time employees). The FTE reports cover every state agency and higher education
// institution, every year, so they are the layer; the others are not read.
//
// What the count is, in the reports' own words (report 26-704, March 2026):
// - "FTE Formula. The number of FTE employees at an agency or higher education institution is equal
//   to the total number of hours paid in a quarter divided by the total number of work hours in the
//   quarter." "FTE employee – A ratio that represents the number of hours that an employee works
//   compared to 40 hours a week ... 2 employees who each work 20 hours a week together equal 1.0
//   FTE." "Headcount – Total number of full-time and part-time employees."
// - The appendix figure is the "Fiscal Year 2025 Annual Average" of the four quarters ("Quarter 1
//   includes September, October, and November; ...; Quarter 4 includes June, July, and August").
// - "State agencies and higher education institutions report that data on a quarterly basis using
//   the SAO's FTE System"; "The FTE System maintains unaudited FTE information"; "the information in
//   this report was not subjected to all the tests and confirmations that would be performed in an
//   audit"; "State agencies and higher education institutions may have submitted updates for prior
//   reporting periods, which could cause differences between this report and reports that the State
//   Auditor's Office has previously issued."
// - Contract FTEs are included: "During fiscal year 2025, state entities reported an average of
//   1,539.5 contract and temporary FTEs", "individuals who are under contract to fill specific
//   positions that are customarily filled by state workers"; "Outsourced functions and work
//   performed by consultants are excluded".
// - Higher education staff "Includes graduate and student assistants, individuals who meet the
//   reporting criteria of 'contract worker,' and all other positions not reported as administrators
//   or faculty"; faculty "Adjunct faculty are included".
// - Self-directed, semi-independent agencies are included ("SDSIs are not listed in the GAA, but in
//   this report their FTEs are included in the Article VIII totals").
//
// Robots (December 16, 2026, with the project's User-Agent): sao.texas.gov's robots.txt has a group
// for archive.org_bot and a "*" group with "Crawl-delay: 1" and Disallows for /asp, /pcr, /catalog,
// /cfide/, /saoiss/, /templates/, /training/conference/, /documents/careers/, /pcr.asp, /apps/,
// /Contact/email.aspx, /Reports/reportpost.aspx and three archived paths; /Reports/Main/ isn't among
// them. hr.sao.texas.gov's has one "*" group (Crawl-delay 1; /bin, /images, /templates/,
// /aspnet_client, web.config). Neither names our agent or any of Claude's (ClaudeBot, Claude-User,
// Claude-SearchBot, Claude-Web, anthropic-ai). The PDFs answer a plain GET: no login, form, banner or
// click-through. The State Auditor's online FTE System and its dashboard (under /apps/, disallowed)
// are not used. We wait 1.5 seconds between requests.
//
// Terms: sao.texas.gov's "SAO Web Site Terms & Policies" (https://sao.texas.gov/Home/Policy, read
// December 16, 2026): "Texas State Auditor's Office reports are not copyrighted. Readers may make
// additional copies of reports as needed." The rest is a privacy and link policy that asks nothing
// of the user. Class A in docs/data-terms.md (Texas State Auditor).

export const TX = {
  code: "tx",
  placeId: "48",
  name: "Texas",
  publisher: "Texas State Auditor's Office",
  host: "https://sao.texas.gov",
  /** The list of every FTE report, on the State Auditor's Human Resources site. */
  listPage: "https://hr.sao.texas.gov/Reports/Category/FTE/",
  termsPage: "https://sao.texas.gov/Home/Policy",
  /** robots.txt Crawl-delay 1; we wait a little longer. */
  pauseMs: 1500,
  /** One source per report: `payroll-tx-fte-<fiscal year>`. */
  reportSourceId: (year: number) => `payroll-tx-fte-${year}`,
} as const;

/** Each fiscal year's FTE report, as the State Auditor numbers it (hr.sao.texas.gov's list). */
export const TX_REPORTS: readonly { year: number; report: string; title: string }[] = [
  [2015, "16-701"],
  [2016, "17-705"],
  [2017, "18-702"],
  [2018, "19-705"],
  [2019, "20-702"],
  [2020, "21-706"],
  [2021, "22-703"],
  [2022, "23-704"],
  [2023, "24-703"],
  [2024, "25-706"],
  [2025, "26-704"],
].map(([year, report]) => ({
  year: year as number,
  report: report as string,
  title:
    year === 2025
      ? "Full-time Equivalent State Employees for Fiscal Year 2025"
      : `A Summary Report on Full-time Equivalent State Employees for Fiscal Year ${year}`,
}));

export const reportUrl = (report: string) => `${TX.host}/Reports/Main/${report}.pdf`;
export const reportPath = (report: string) => `data/raw/payroll/tx/${report}.pdf`;

export const TX_FIRST_YEAR = TX_REPORTS[0]!.year;
export const TX_LAST_YEAR = TX_REPORTS.at(-1)!.year;

/**
 * Names the reports spell two ways for one body in different years, where one spelling is a slip
 * (a footnote letter run into the word, "of" for "for", a missing space). The publisher's own
 * renamings ("Texas Senate" to "Senate") are kept as written.
 */
export const NAME_FIXES: Readonly<Record<string, string>> = {
  "Department of Assistive and Rehabilitative Servicesf":
    "Department of Assistive and Rehabilitative Services",
  "School of the Deaf": "School for the Deaf",
  "Texas State Technical College -North Texas": "Texas State Technical College - North Texas",
};

export const TX_LABELS = {
  headcount: { one: "full-time equivalent employee", many: "full-time equivalent employees" },
};

export const TX_COVERAGE = {
  includes: [
    "Every Texas state agency and every public higher education institution that reports to the State Auditor's Office's FTE System: the executive agencies (with the self-directed, semi-independent licensing agencies), the courts and other judicial agencies, the Legislature and its agencies, and the universities, health science centers, medical schools, system offices, agricultural and engineering agencies and state technical colleges of the eight university systems and Texas Southern University.",
    "Each agency's and institution's full-time equivalent employees as the annual average of the year's four quarters (September to November, December to February, March to May and June to August): the hours paid in each quarter divided by a full-time employee's work hours, so two people who each work 20 hours a week count as one. These are full-time equivalents, not people.",
    "Contract and temporary workers who fill positions customarily filled by state workers (1,539.5 full-time equivalents in fiscal 2025, 0.4 percent of the total), and at higher education institutions graduate and student assistants and adjunct faculty.",
  ],
  excludes: [
    "People: the reports count full-time equivalents from hours paid, not employees, and give no headcount by agency. They have no names, job titles, pay, pay rates, hire dates, full- or part-time field or appointment type.",
    "Outsourced functions and work done by consultants.",
    "Governments apart from the State: counties, cities, school districts, community college districts and other local bodies.",
  ],
};

export const TX_GAPS = [
  {
    topic: "benefits" as const,
    text: "The reports give no pay at all, so neither wages nor benefits can be shown; Census's survey below gives the State government's March payroll.",
  },
  {
    topic: "hours" as const,
    text: "The reports turn hours paid into full-time equivalents averaged over the year; they give no hours worked, overtime or count of people.",
  },
  {
    topic: "other" as const,
    text: "The reports give each agency's and institution's full-time equivalents and nothing else: no people, job titles, divisions, pay rate, salary, wages, overtime, hire date, schedule or appointment type, so employees, job titles, salaries, pay, years of service, the full- and part-time split and temporary appointments can't be shown.",
  },
];

export const TX_DEFINITIONS = {
  headcount:
    "Full-time equivalent employees are the State Auditor's Office's count of each agency's and institution's employment in full-time equivalents: the hours paid in a quarter divided by the quarter's full-time work hours (40 hours a week), averaged over the fiscal year's four quarters, as agencies and institutions report them. Two people who each work 20 hours a week count as one: these are full-time equivalents, not people, and not a count on any one day. The site rounds each agency's figure to a whole number so that a year's total equals the State Auditor's own total, rounded.",
  salary:
    "The reports give no pay rate or salary, so salaries aren't shown. Census's survey, below, gives the State government's March payroll.",
  wages:
    "The reports give no wages: they count full-time equivalents only. Census's survey, below, gives the State government's one-month March payroll.",
  tenure: "The reports give no hire date, so years of service aren't shown.",
};

/**
 * Full-time equivalents in the reports / Census ASPEP state government employees (full- and
 * part-time), fiscal year Y against Census's March of year Y. run.ts prints the ratios; observed
 * 0.88 to 0.94 (fiscal 2015 to 2025). The figures quoted are checked in run.ts.
 */
export const TX_ASPEP_BAND = {
  min: 0.84,
  max: 0.98,
  justification:
    "Census counts people in one March pay period, each part-time employee as one (94,759 of its 396,161 in March 2025), while the State Auditor's figure is full-time equivalents, hours paid averaged over four quarters, in which two half-time employees count as one. The year's average also takes in the summer quarter, when faculty full-time equivalents at the universities fall (to 27,416.4 in June to August 2025, from 44,182.8 in March to May). Against Census's own full-time-equivalent count for the State government (338,023 in March 2025), the State Auditor's figure is higher, 1.03 to 1.10 times from 2015 to 2025: the two are worked out from different hours (the State Auditor's from hours paid in each quarter).",
};

export const TX_TERMS = `Public reports of the Texas State Auditor's Office. The SAO Web Site Terms & Policies (${TX.termsPage}, read December 16, 2026) say "Texas State Auditor's Office reports are not copyrighted. Readers may make additional copies of reports as needed." and otherwise give privacy and link policies that ask nothing of the user (class A in docs/data-terms.md). The reports hold no names. Nothing was clicked or submitted.`;
