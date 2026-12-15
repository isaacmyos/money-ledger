// Chicago's payroll: the Office of Budget and Management publishes "Employee Payroll Data (FMPS
// Payroll Costing)" (dataset dawh-m56b) on the City of Chicago Data Portal (data.cityofchicago.org):
// one row per employee, pay element and payroll period, extracted from the Payroll Costing module of
// the City's Financial Management and Purchasing System (FMPS), "2023 - Current", 24 payroll periods
// a year, with department, job title, fund and appropriation. Each row carries the employee's name
// (column `employee`) and an EMPLOYEE DATASET ID that, in the City's words, "has been created
// exclusively for this dataset" and "does not match any official city system (such as FMPS,
// CHIPPS)"; the City's change notice of July 1, 2025 says its values "will still be unique to the
// employee and consistent throughout the dataset". We read that ID as the person key and never
// request the `employee` column (see `rowsQuery`).
//
// Checked on December 15, 2026, with the project's User-Agent: data.cityofchicago.org's robots.txt
// has one "*" group (Crawl-delay: 1) that disallows browse, catalog, page, facet, OData, login,
// tile and collocate paths, not /resource/ or /api/views/; no group names our agent or any of
// Claude's. The SODA endpoint (/resource/dawh-m56b) answers directly: no login, form, banner or
// terms to click. www.chicago.gov's robots.txt answers 404 (no rules).
//
// Terms: the dataset's license is "See Terms of Use", the City's Data Terms of Use
// (www.chicago.gov/city/en/narr/foia/data_disclaimer.html, read December 15, 2026), which make any
// user of the data indemnify, hold harmless and defend the City, let the City require any use to
// stop, and ask any derivative application to carry a set disclaimer. The site's owner accepted
// them on December 15, 2026 (docs/data-terms.md, and the lead's ruling on request 10 in
// docs/payroll-requests.md). The dataset's own "Data Disclaimer" (a point-in-time, unaudited extract,
// not part of the City's Annual Comprehensive Financial Report, subject to change) asks nothing of
// the user.
//
// The full-time and part-time split comes from a second dataset of the same portal, "Current
// Employee Names, Salaries, and Position Titles" (xzkq-xp2w, Department of Human Resources), read
// only as counts by job title and schedule (`rosterQuery`); no name or row of it is requested.
export const CHI = {
  code: "chicago",
  placeId: "1714000",
  name: "Chicago",
  publisher: "City of Chicago, Office of Budget and Management",
  host: "https://data.cityofchicago.org",
  dataset: "dawh-m56b",
  roster: "xzkq-xp2w",
  page: "https://data.cityofchicago.org/d/dawh-m56b",
  metadata: "https://data.cityofchicago.org/api/views/dawh-m56b.json",
  firstYear: 2023,
  /** 2026 holds payroll periods 1 to 12 only (data updated October 23, 2026). */
  lastYear: 2025,
  /** The payroll year's last period: 24 semi-monthly periods a year. */
  lastPeriod: 24,
  /** robots.txt: Crawl-delay 1; we wait a little longer. */
  pauseMs: 1500,
  sourceId: (y: number) => `payroll-chicago-fmps-${y}`,
  totalsSourceId: "payroll-chicago-fmps-totals",
  departmentsSourceId: "payroll-chicago-fmps-departments",
  titlesSourceId: "payroll-chicago-fmps-titles",
  rosterSourceId: "payroll-chicago-roster-schedules",
  pageSourceId: "payroll-chicago-fmps-page",
} as const;

export const CHI_YEARS: readonly number[] = Array.from(
  { length: CHI.lastYear - CHI.firstYear + 1 },
  (_, i) => CHI.firstYear + i,
);

const resource = (dataset: string, format: "csv" | "json", query: string) =>
  `${CHI.host}/resource/${dataset}.${format}?${new URLSearchParams({ $query: query }).toString().replace(/\+/g, "%20")}`;

/**
 * One payroll year's pay, summed on the portal by employee dataset ID, department code, title code
 * and pay element, with the part paid in the year's last payroll period. No name column is
 * requested. Ordered by the grouping columns, so a rerun gets the same bytes.
 */
export const rowsQuery = (year: number) =>
  `SELECT employee_dataset_id, department_code, title_code, pay_element, sum(amount) AS paid, sum(case(payroll_period = ${CHI.lastPeriod}, amount, true, 0)) AS paid_last_period WHERE payroll_year = ${year} GROUP BY employee_dataset_id, department_code, title_code, pay_element ORDER BY employee_dataset_id, department_code, title_code, pay_element LIMIT 5000000`;
export const rowsUrl = (year: number) => resource(CHI.dataset, "csv", rowsQuery(year));

/** The portal's own sums by payroll year and pay element: rows, people and amount. */
export const totalsQuery = `SELECT payroll_year, pay_element, count(*) AS rows, count(distinct employee_dataset_id) AS people, sum(amount) AS paid, max(payroll_period) AS last_period WHERE payroll_year BETWEEN ${CHI.firstYear} AND ${CHI.lastYear} GROUP BY payroll_year, pay_element ORDER BY payroll_year, pay_element LIMIT 5000`;
export const totalsUrl = resource(CHI.dataset, "json", totalsQuery);

/** Department codes and names, with the last payroll year each pair appears in. */
export const departmentsQuery = `SELECT department_code, department, max(payroll_year) AS last_year, count(*) AS rows WHERE payroll_year BETWEEN ${CHI.firstYear} AND ${CHI.lastYear} GROUP BY department_code, department ORDER BY department_code, department LIMIT 5000`;
export const departmentsUrl = resource(CHI.dataset, "json", departmentsQuery);

/** Title codes and names, with the last payroll year each pair appears in. */
export const titlesQuery = `SELECT title_code, title, max(payroll_year) AS last_year, count(*) AS rows WHERE payroll_year BETWEEN ${CHI.firstYear} AND ${CHI.lastYear} GROUP BY title_code, title ORDER BY title_code, title LIMIT 10000`;
export const titlesUrl = resource(CHI.dataset, "json", titlesQuery);

/** The current roster's people by job title and schedule: counts only, no names. */
export const rosterQuery =
  "SELECT job_titles, full_or_part_time, count(*) AS people GROUP BY job_titles, full_or_part_time ORDER BY job_titles, full_or_part_time LIMIT 10000";
export const rosterUrl = resource(CHI.roster, "json", rosterQuery);

/**
 * Pay elements to regular, overtime or other pay; null for reimbursements that aren't pay. Every
 * pay element of payroll years 2023 to 2025 is listed (the portal's sums, totals.json); an unlisted
 * one stops the run. The City's own grouping, the appropriation each line is charged to, guides the
 * map where the name doesn't settle it: lines charged to "A0020 - OVERTIME", "A0027 - SUPERVISORS
 * QUARTERLY PAYMENT" and "A0032 - REIMBURSABLE OVERTIME" are overtime.
 */
const REGULAR = [
  "REGULAR SALARY",
  "REGULAR TIME",
  "TIME ENTRY WAGES",
  "REG 1_125",
  "REG 1_15",
  "REG HR LATE",
  // Straight-time pay at a second or later rate of the same job.
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `MULT ${n} RATE 1_0`),
  // Pay docked for unpaid time off, suspensions and voluntary furlough days (negative amounts).
  "DOCK",
  "DOCK HOURLY",
  "SUSPENSION",
  "VOL FURLOUGH",
];
const OVERTIME = [
  "OT 1_0",
  "OT 1_5",
  "OT 2_0",
  "OT 2_5",
  "OT FLSA",
  "OT 1_5 REIMB",
  "OT 2_0 REIMB",
  "OT 2_5 REIMB",
  "OVERTIME 0_5",
  "DEC OT FLSA",
  "SUPERVISORS QUARTERLY OT",
  "DEC SPRVSR QRT OT",
  "CANINE OVERTIME",
  ...[1, 2, 3, 4, 5, 6, 7, 8].flatMap((n) =>
    ["1_5", "2_0", "2_5"].map((r) => `MULT ${n} RATE ${r}`),
  ),
  "ACT UP 1 RATE 1_5",
  "ACT UP 1 RATE 2_0",
  "ACT UP 1 RATE 2_5",
  "ACT UP SAL 2_0",
  // Extra duty for other agencies (the Chicago Transit Authority, the Chicago Housing Authority,
  // the Park District) outside regular hours; Parks is charged to "Reimbursable overtime".
  "SPCL EMP CTA",
  "SPCL EMP CHA",
  "PARKS",
  // Court appearances outside regular hours.
  "COURT NO PEN",
];
const OTHER = [
  // Duty availability, holiday premium, differentials and specialty pay.
  "DUTY AVAILABILITY",
  "DEC DUTY AVAILABILITY",
  "HOLIDAY PREMIUM",
  "HOLIDAY PREMIUM 2_0",
  "HOLIDAY PREMIUM 2_5",
  "DRIVER DIFF 1_0",
  "DRIVER DIFF 1_5",
  "DRIVER DIFF 2_0",
  "DRIVER DIFFERENTIAL",
  "SPECIALTY PAY",
  "LEMART",
  "BIKE",
  "CIT",
  "TRAINING INSTRUCTOR PAY",
  "CPD FITNESS PAY",
  "CFD FITNESS PAY",
  "CONTINUING EDUCATION",
  "ACT UP 1 RATE 1_0",
  "ACT UP SAL",
  "ACT UP SAL NO PEN",
  "PACT UP 1 RT 1_0",
  "PACT UP 2 RT 1_0",
  // Military leave pay.
  "MILITARY PAY",
  "ML BASIC TRAIN",
  "ML DEPLOY COMBAT",
  "ML NON COMBAT",
  "ML SPECIAL TRAIN",
  // Buy-backs and payouts of compensatory time, vacation, furlough, personal and administrative days.
  "COMP TIME 200 HR BB",
  "COMP TIME BUY BACK",
  "COMP TIME SWN BB",
  "DEC COMP SWN BB",
  "DEC COMP TIME BB",
  "VAC HR PAYOUT",
  "VAC SWN HR PAYOUT",
  "VAC SAL BUY BACK",
  "DEC VAC PAYOUT",
  "DEC VAC SWN HR",
  "BABY FURLOUGH BUY BACK",
  "DEC BABY FURLOUGH BB",
  "FURLOUGH BUY BACK",
  "PERSONAL DAY BUY BACK",
  "DEC PERS DAY BB",
  "ADMIN DAY BUY BACK",
  // Retroactive pay, contract lump sums and settlements.
  "RETRO PAY PEN",
  "RETRO PAY NO PEN",
  "PR YR RETRO PEN",
  "CBA LUMP SUM",
  "COURT SETTLEMENT",
  "MCCREA SETTLEMENT",
  "PR YR CRT STTLMNT",
  // Allowances, stipends, awards and miscellaneous earnings.
  "UNIFORM ALLOWANCE",
  "DEC UNIFORM ALLOWANCE",
  "TOOL ALLOWANCE",
  "STIPEND HOURS",
  "MEAL STIPEND",
  "PARTICIPATION AWARD",
  "MISC EARNINGS HOURLY",
  "MISC EARNINGS SALARY",
  "MISC SUPPLEMENT SALARY",
  "DEC MISC EARNINGS",
  "PR YR MISC EARNINGS",
];
/** Reimbursements of costs the employee paid, not pay. */
const NOT_PAY = ["EXPENSE REIMBURSEMENT", "MILEAGE", "REQ CERT RENEWAL"];

export const CHI_PAY_ELEMENTS: ReadonlyMap<string, "regular" | "overtime" | "other" | null> =
  (() => {
    const m = new Map<string, "regular" | "overtime" | "other" | null>();
    const add = (list: string[], kind: "regular" | "overtime" | "other" | null) => {
      for (const e of list) {
        if (m.has(e)) throw new Error(`Pay element mapped twice: ${e}`);
        m.set(e, kind);
      }
    };
    add(REGULAR, "regular");
    add(OVERTIME, "overtime");
    add(OTHER, "other");
    add(NOT_PAY, null);
    return m;
  })();

/** The pay-type hook for earningsFromPayLines: undefined (unmapped) stops the run. */
export const chiPayKind = (e: string) => CHI_PAY_ELEMENTS.get(e);

/**
 * What the file includes and leaves out: the dataset's description and Data Disclaimer (read
 * December 15, 2026, from the dataset's metadata) and what the file's own departments show.
 */
export const CHI_COVERAGE = {
  includes: [
    'In the City\'s words, "the City\'s payroll information by employee", extracted from the Payroll Costing module of the City\'s Financial Management and Purchasing System, with "All pay elements available in the FMPS Payroll Costing module": regular pay, overtime, premium and specialty pay, buy-backs, payouts, retroactive pay and allowances.',
    "Every City department on the City's payroll: Police, Fire, Streets and Sanitation, Aviation, Water Management, Transportation, the Public Library, Public Health, Emergency Management and Communications, the City Council and aldermanic staff, the City Clerk, the City Treasurer, the Board of Election Commissioners and the administrative departments. Some pay is charged to Finance General, the City's citywide account, rather than to a department.",
  ],
  excludes: [
    "Governments in Chicago with their own payrolls: the Chicago Public Schools, the Chicago Park District, the Chicago Transit Authority, the Chicago Housing Authority, the City Colleges of Chicago and Cook County.",
    "Employer costs that aren't pay, such as pension contributions and health insurance: the file holds only what employees are paid.",
    "Expense reimbursements, mileage and certification renewals, which the file lists among the pay elements but which repay costs rather than pay for work.",
  ],
};

export const CHI_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in the City's payroll file, so the site can't show how old the workforce is or how many are near retirement.",
  },
  {
    topic: "benefits" as const,
    text: "Benefits aren't in the payroll file: pension contributions, health insurance and other employer costs come on top of wages.",
  },
  {
    topic: "hours" as const,
    text: "Hours worked aren't published, only the pay for them.",
  },
  {
    topic: "demographics" as const,
    text: "The file doesn't say employees' sex, race or ethnicity.",
  },
  {
    topic: "other" as const,
    text: "The file has no pay rate and no hire date, so full-time salaries and years of service can't be shown; no flag for who was employed at the end of the year, which is worked out from who was paid regular pay in the year's last payroll period; no full-time or part-time flag, which comes from the City's current roster by job title; and no appointment type, so temporary appointments can't be counted.",
  },
];

export const CHI_DEFINITIONS = {
  headcount:
    "Employees are the people on the City's payroll at the end of the year: everyone paid regular pay (salary or hourly wages, paid leave included) in the payroll year's last period, the 24th, counted once by the file's employee dataset ID, in the department and job title that paid them the most regular pay in that period. People who left during the year, and people not paid regular pay in that period (on unpaid leave, for example), aren't counted.",
  salary:
    "Full-time salaries can't be shown: the City's payroll costing file has no pay rate, only what each employee was paid. Tables show the average wages paid instead.",
  wages:
    "Wages are what the City paid in the payroll year's 24 periods: regular pay (salaries, hourly wages and paid leave, less pay docked for unpaid time), overtime (time and a half, double time and straight-time overtime, supervisors' quarterly overtime, court time and extra duty for the Chicago Transit Authority, the Chicago Housing Authority and the Park District) and other pay (duty availability, holiday premium, specialty and differential pay, buy-backs and payouts of compensatory time, vacation and furlough days, retroactive pay, contract lump sums, settlements and uniform and other allowances). Expense reimbursements, mileage and certification renewals, which repay costs, are left out. Corrections can make a figure negative.",
  tenure: "Years since hire can't be shown: the City's payroll costing file has no hire dates.",
};

/**
 * Payroll headcount / Census ASPEP city-government employees: 1.00 to 1.03 for 2023 to 2025 (run.ts
 * prints them). Census's
 * "city government" for Chicago is the City itself; the schools, parks, transit, housing authority
 * and City Colleges are separate governments in Census's count as on the payroll.
 */
export const CHI_ASPEP_BAND = {
  min: 0.95,
  max: 1.1,
  justification:
    "Census's city government and the City's payroll cover the same departments; the Chicago Public Schools, the Park District, the Chicago Transit Authority, the Chicago Housing Authority and the City Colleges are separate governments in both. The counts differ by a few percent because they are taken on different days: the payroll counts the people paid regular pay in the year's last payroll period, in December, while Census counts everyone paid for the pay period that includes March 12, nine months earlier, and people join and leave in between: about 37,500 people are paid at some time in a year, against about 32,000 on the payroll on either day.",
};

/**
 * Annual wages / Census's one-month March payroll. Regular pay alone comes to about 12 times
 * Census's March payroll (run.ts prints it); overtime and other pay come on top. The band is 12
 * months of regular pay (11.5 to 12.5 times, allowing raises within the year) times one plus the
 * share of overtime and other pay to regular pay, which the City's file puts at a quarter to a
 * third (0.25 to 0.33): 14.4 to 16.6.
 */
export const CHI_WAGE_BAND = {
  min: 14.4,
  max: 16.6,
  justification:
    "The year's regular pay alone comes to about 12 times Census's one-month March payroll, as twelve months of pay should, so Census's March figure for the City holds little beyond regular pay. On top of regular pay the City pays a large overtime bill, mostly to police and fire, and other pay that a single March pay period shows little of: duty availability and holiday premium, specialty pay, buy-backs and payouts of compensatory time and vacation, uniform allowances, and retroactive raises and lump sums from labor contracts. Those come to a quarter to a third of regular pay, so the year's wages come to 14.4 to 16.6 times Census's March payroll. The file holds no pension or health insurance costs: every line is pay to an employee.",
};

/** The City's required disclaimer for derivative applications (Data Terms of Use, Use of Data). */
export const CHI_DISCLAIMER =
  "This site provides applications using data that has been modified for use from its original source, www.cityofchicago.org, the official website of the City of Chicago. The City of Chicago makes no claims as to the content, accuracy, timeliness, or completeness of any of the data provided at this site. The data provided at this site is subject to change at any time. It is understood that the data provided at this site is being used at one's own risk.";

export const CHI_TERMS = `City of Chicago Data Portal Terms of Use (https://www.chicago.gov/city/en/narr/foia/data_disclaimer.html), the dataset's license ("See Terms of Use"), which make any user of the data indemnify, hold harmless and defend the City and let the City require any use to stop; accepted by the site owner on December 15, 2026. Nothing was clicked or submitted. The terms ask derivative applications to say: "${CHI_DISCLAIMER}" The dataset's own Data Disclaimer says it is a point-in-time, unaudited extract, not part of the City's Annual Comprehensive Financial Report, and subject to change.`;
