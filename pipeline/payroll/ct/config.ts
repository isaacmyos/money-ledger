// Connecticut's payroll: the Office of the State Comptroller's "State Employee Payroll Data Calendar
// Year 2015 through Present" on data.ct.gov (9m78-yc88), the data behind its Open Payroll
// application (openpayroll.ct.gov). One row per paycheck (and per reversal of one) paid through
// Core-CT, the State's payroll system: each check's regular, overtime and other earnings, total
// gross pay and fringe, with the employee's agency, department, job, employee class, full- or
// part-time flag, annual rate, original hire date and termination date.
//
// Read on December 15, 2026, from the dataset's metadata (data.ct.gov/api/views/9m78-yc88.json):
// its description ("Payroll Data, including Calendar Year 2015 through the most recent pay period.
// Data used in the Open Payroll application"), its column descriptions (quoted where used below),
// attribution "Office of the State Comptroller", license "Public Domain", rows last updated on
// December 10, 2026.
//
// The rows carry names (FIRST_NAME, MIDDLE_INITIAL, LAST_NAME, NAME_SUFFIX) and EMPLID_EMPL_RCD, a
// 32-character hashed identifier of one employment record (a person with a primary and a secondary
// job has two). No name is ever downloaded: the person key is computed on the portal (`payQuery`),
// the smallest record identifier among the year's records with the same name and original hire
// date, the trick New York City's adapter uses (docs/payroll-requests.md, 4). Only opaque hashes
// come back.
//
// robots.txt (data.ct.gov, December 15, 2026): one "*" group with Crawl-delay 1 and disallows on
// catalog searches, /api/odata/, /api/collocate, /OData.svc/, /login and a few page paths; no group
// for EveryTaxDollarBot or any of Claude's agents. /resource/ (the documented SODA endpoint) and
// /api/views/ are not disallowed. openpayroll.ct.gov's robots.txt allows every agent. The data
// sits behind no form, login, terms or banner, and data.ct.gov's certificate chain verifies
// without any added intermediate.
//
// Years. The dataset holds calendar 2010 to 2026, but the Comptroller describes it as calendar 2015
// onward, and calendar 2014 lacks the January 10, 2014 biweekly payroll (136 rows that day against
// about 65,000 on other paydays, checked December 15, 2026). Calendar 2015 to 2025 each hold every
// biweekly payday (26, and 27 in 2020); calendar 2026 runs only to the latest pay period.
export const CT = {
  code: "ct",
  placeId: "09",
  name: "Connecticut",
  publisher: "Connecticut Office of the State Comptroller",
  host: "https://data.ct.gov",
  dataset: "9m78-yc88",
  page: "https://data.ct.gov/d/9m78-yc88",
  /** First and last calendar years read (see the header). */
  firstYear: 2015,
  lastYear: 2025,
  /** robots.txt Crawl-delay 1; we keep 1.5 seconds between requests. */
  pauseMs: 1500,
  sourceId: (y: number) => `payroll-ct-osc-${y}`,
  totalsSourceId: "payroll-ct-osc-totals",
  pageSourceId: "payroll-ct-osc-page",
} as const;

const resource = (format: "csv" | "json", query: string) =>
  `${CT.host}/resource/${CT.dataset}.${format}?${new URLSearchParams({ $query: query }).toString().replace(/\+/g, "%20")}`;

/**
 * Each employment record's pay for one calendar year, summed on the portal, with the person key:
 * the smallest record identifier among the year's records with the same last name, first name,
 * middle initial, suffix and original hire date. Names are only partitioned on, never selected. A
 * record whose hire date changed during the year comes back once per date; run.ts joins such
 * records into one person.
 */
export const payQuery = (y: number) =>
  [
    "SELECT emplid_empl_rcd AS rec",
    "min(emplid_empl_rcd) OVER (PARTITION BY last_name, first_name, middle_initial, name_suffix, orig_hire) AS person",
    "sum(salaries_wages) AS regular_pay, sum(overtime) AS overtime_pay, sum(other) AS other_pay, sum(tot_gross) AS gross_pay, count(*) AS checks",
  ].join(", ") +
  ` WHERE calendar_year = ${y} GROUP BY emplid_empl_rcd, last_name, first_name, middle_initial, name_suffix, orig_hire ORDER BY rec, person, gross_pay, checks LIMIT 1000000`;
export const payUrl = (y: number) => resource("csv", payQuery(y));

/**
 * Each employment record as its December checks give it: agency, department, job, class,
 * schedule, annual rate, hire and termination dates, with the latest check date and the regular
 * pay of those checks. A record whose details changed during December comes back once per set.
 */
export const decemberQuery = (y: number) =>
  [
    "SELECT emplid_empl_rcd AS rec, substring(deptid, 1, 3) AS agency_code, agency AS agency_name, department AS department_name",
    "job_cd_descr AS job, ee_class_descr AS employee_class, full_part AS schedule, job_indicator AS job_kind",
    "annual_rate AS rate, orig_hire AS hired, term_date AS terminated",
    "max(check_dt) AS last_check, sum(salaries_wages) AS december_regular, count(*) AS checks",
  ].join(", ") +
  ` WHERE calendar_year = ${y} AND check_dt >= '${y}-12-01T00:00:00' AND check_dt < '${y + 1}-01-01T00:00:00'` +
  " GROUP BY emplid_empl_rcd, agency_code, agency, department, job_cd_descr, ee_class_descr, full_part, job_indicator, annual_rate, orig_hire, term_date" +
  " ORDER BY rec, last_check, december_regular, agency_code, job, rate LIMIT 1000000";
export const decemberUrl = (y: number) => resource("csv", decemberQuery(y));

/** The portal's own sums by calendar year: rows and every pay column. */
export const totalsQuery =
  "SELECT calendar_year, count(*) AS row_count, sum(salaries_wages) AS regular_pay, sum(overtime) AS overtime_pay, sum(other) AS other_pay, sum(tot_gross) AS gross_pay GROUP BY calendar_year ORDER BY calendar_year LIMIT 100";
export const totalsUrl = resource("json", totalsQuery);

/**
 * Employee classes (EE_CLASS_DESCR). `temporary`: a temporary, seasonal, durational (limited-term),
 * emergency or contractual appointment; not an academic-term appointment (Special Appointment
 * Higher Ed), a student job or a probationary one. `other`: intermittent and seasonal work, shown as
 * the third schedule whatever the full- or part-time flag says. An unknown class stops the run.
 */
export const CT_CLASSES: Readonly<Record<string, { temporary: boolean; other?: true }>> = {
  Permanent: { temporary: false },
  Tenured: { temporary: false },
  "UConn Pending Tenure": { temporary: false },
  "UConn Tenure pending Visa": { temporary: false },
  "Probation Initial Period Class": { temporary: false },
  "Probation Initial Period Uncls": { temporary: false },
  "Probation Period Classified": { temporary: false },
  "Probation Period Unclassified": { temporary: false },
  "Appointed Initial 6 Months": { temporary: false },
  "Trainee-Initial WTP Complete": { temporary: false },
  "Trainee-Initial WTP complete": { temporary: false },
  "Selective Service": { temporary: false },
  "Temp Serv in a Higher Class": { temporary: false },
  "OLM Temp and Legislator": { temporary: false },
  "Special Appointment Higher Ed": { temporary: false },
  "Student Laborer": { temporary: false },
  "UConn Work Study Student": { temporary: false },
  "UConn Grad Assist Research": { temporary: false },
  "UConn Grad Assist Teach": { temporary: false },
  "UConn Grad Assist R&T": { temporary: false },
  "Graduate Assistants UCONN": { temporary: false },
  "Graduate Assistants UCHC": { temporary: false },
  "Graduate Assistants CSU": { temporary: false },
  "Graduate Intern": { temporary: false },
  "University Assistant CSU": { temporary: false },
  "Inmate/Patient Employee": { temporary: false },
  Intermittent: { temporary: false, other: true },
  "DOL Intermittent": { temporary: false, other: true },
  Seasonal: { temporary: true, other: true },
  Durational: { temporary: true },
  "Emergency Unclassified": { temporary: true },
  "Emergency 2 months or less": { temporary: true },
  "Emerg/Prov Pending Exam": { temporary: true },
  "Prov Pending Agency": { temporary: true },
  "Prov Pending State Wide": { temporary: true },
  "Prov Open Comp to 6 months": { temporary: true },
  "Temp Prv Pending Agency": { temporary: true },
  "Contractor - No Benefits": { temporary: true },
  "Judicial Temporary": { temporary: true },
  "Temp Day No End Date": { temporary: true },
  "Temp 6 months or less": { temporary: true },
  "1373VR Job Code TmpWkrRet": { temporary: true },
  "Contractual - University": { temporary: true },
  "Contractual - No Benefits": { temporary: true },
};

/**
 * Agency codes (the first three letters of DEPTID) the file uses for the same agency under another
 * code in some years. None is needed for 2015 to 2025: every agency keeps its code. Kept as the
 * place to put one.
 */
export const CT_AGENCY_ALIASES: Readonly<Record<string, string>> = {};

/**
 * What the file includes and leaves out. The includes are the Comptroller's description and column
 * descriptions; the agencies named are those in the file. The excludes are what its columns and
 * rows show.
 */
export const CT_COVERAGE = {
  includes: [
    'Every paycheck the State paid through its payroll system in the calendar year, in the Comptroller\'s words "Payroll Data, including Calendar Year 2015 through the most recent pay period": the executive agencies, the Judicial Branch, the Legislature, the University of Connecticut and UConn Health, the Connecticut State Colleges and Universities, the technical high schools, and quasi-public agencies paid through it, such as the Connecticut Lottery, the Housing Finance Authority, the Airport Authority and the Green Bank.',
    "Full-time and part-time employees, temporary, seasonal and intermittent workers, legislators, graduate assistants and student workers, each check with its regular, overtime and other earnings.",
  ],
  excludes: [
    "Town and city employees and local school district teachers, who are paid by their own governments, not by the State.",
    "Employer-paid benefits: the file has fringe columns (Social Security, Medicare, health insurance and retirement contributions), but they are not wages and are left out here.",
    "Calendar years before 2015: the dataset also holds rows from 2010 to 2014, but the Comptroller describes it as calendar 2015 onward, and calendar 2014 is missing its January 10, 2014 payroll.",
  ],
};

export const CT_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in the State's file, so the site can't show how old the workforce is or how many are near retirement.",
  },
  {
    topic: "benefits" as const,
    text: "The file has the State's fringe costs for each check (Social Security, Medicare, health insurance and retirement), but the site shows wages only.",
  },
  {
    topic: "hours" as const,
    text: "Hours worked aren't published; the file's full-time or part-time flag stands in for them.",
  },
  {
    topic: "demographics" as const,
    text: "The file doesn't say employees' sex, race or ethnicity.",
  },
  {
    topic: "other" as const,
    text: "The file's identifier is one employment record, not one person, so a person's records are tied together by name and original hire date, matched on the State's portal: two people with the same name and hire date count once. Job titles are the State's job-code descriptions, written as the file writes them, often abbreviated and without spaces.",
  },
];

export const CT_DEFINITIONS = {
  headcount:
    "Employees are the people the State paid regular pay in a December paycheck whose termination date, if the file gives one, is after December 31. Each person is counted once, in their primary job (full-time before part-time, then the higher annual rate), in the agency, department and job title of their last December check. Someone hired in late December and first paid in January isn't counted, nor is anyone on unpaid leave all December.",
  salary:
    'Full-time salary is the annual rate of each full-time job on the last December check: the Comptroller\'s "bi-weekly comp rate times 26.1 for bi-weekly employees, 24 for semi-monthly employees, 12 for monthly employees", which it says may not be current. Part-time jobs and rates of zero are left out.',
  wages:
    "Wages are the year's total gross pay on the State's paychecks dated in the calendar year: regular earnings (including paid leave), overtime, and other earnings (such as differentials, longevity, lump sums and payouts). Total gross pay is a little more than the three columns added up; the difference, which the file doesn't name, is counted as other pay. A reversed check is in the file twice, once as paid and once with the amount taken back, so it nets to nothing.",
  tenure:
    'Years since hire count from the original hire date on the last December check to December 31. The Comptroller notes that "some dates are not the true hire date of employee"; dates after December 31 count as unknown.',
};

/**
 * Payroll headcount / Census ASPEP state-government employees: 0.76 to 0.89 in 2015 to 2025 (run.ts
 * prints them). Both cover the same government (Core-CT pays UConn, UConn Health, the State
 * universities and colleges, the Judicial Branch and the Legislature). Full-time counts agree:
 * full-time employees here are 0.95 to 1.08 times Census's full-time count every year. The gap is
 * part-time: Census counts every part-time worker paid in March (18,447 of its 22,571 in March 2025
 * in higher education), this file's December count about 10,000. Census's part-time count fell by
 * 5,000 in March 2021, which is why the ratio rose from about 0.78 to 0.88 that year.
 */
export const CT_ASPEP_BAND = {
  min: 0.72,
  max: 0.95,
  justification:
    "Both count the same government: the State's payroll system pays the University of Connecticut, UConn Health, the State universities and community colleges, the Judicial Branch and the Legislature, which Census's state government count includes. Full-time employees match closely (this file's full-time count is 0.95 to 1.08 times Census's every year); the difference is part-time workers. Census counts everyone paid in the March pay period, most of its part-time workers in higher education, while this count is of people paid regular pay in December and still employed on December 31, each once however many jobs they hold. Census's part-time count fell by about 5,000 in March 2021, so the ratio is higher from 2021 on.",
};

/** Annual wages / Census's one-month March payroll. */
export const CT_WAGE_BAND = {
  min: 11.0,
  max: 13.5,
  justification:
    "A year is about 12 months of pay, and the file covers the same government Census counts, so the year's wages come to about 12 times Census's March payroll; they are higher in years with 27 biweekly paydays (2020) or with back pay and bonuses paid under new labor contracts (2022), and lower when a raise takes effect after March.",
};

export const CT_TERMS =
  'Public Domain, as marked on data.ct.gov (attribution: Office of the State Comptroller, "State Employee Payroll Data Calendar Year 2015 through Present"). Names in the data are never downloaded or shown.';
