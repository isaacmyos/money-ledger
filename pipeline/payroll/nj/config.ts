// New Jersey's payroll: "YourMoney Agency Payroll" on data.nj.gov (iqwc-r2w7), published quarterly
// by the Office of Management and Budget in Treasury for State employees paid through the
// Centralized Payroll System. Each calendar year appears once, as of its latest quarter: December
// 31 for 2010 to 2025, and September 30, 2026 for the year in progress. Every person paid in the
// year has one MASTER row (their year-to-date regular, overtime and other pay summed over every
// agency that paid them, and their agency, section, title, pay rate and compensation method at the
// end of the period) and one or more DETAIL rows (pay by paying agency and section, by pay type).
//
// Read on December 15, 2026, from the dataset's metadata (data.nj.gov/api/views/iqwc-r2w7.json),
// its column descriptions and the attached "AgencyPayrollDatasetSummary.pdf":
// - PAYROLL_ID is "randomly generated" to pair MASTER and DETAIL rows; checked by hand, it is also
//   the same number for the same person from year to year, which is what lets us tell who was
//   still on the payroll at the end of a year (see definitions.headcount).
// - ORIGINAL_EMPLOYMENT_DTE is filled only in the 2026 snapshot; earlier years hold the text
//   "null". Tenure is therefore shown for the latest year only, from the 2026 snapshot's date.
// - LAST_NAME, FIRST_NAME, MIDDLE_INITIAL and FULL_NAME are never requested: the queries below
//   select named columns only, and the names are not among them.
//
// robots.txt (data.nj.gov, December 15, 2026): one "*" group with Crawl-delay 1 and disallows on
// catalog searches, /api/odata/, /api/collocate, /OData.svc/, /login and a few page paths; no group
// for EveryTaxDollarBot or any of Claude's agents. /resource/ (the documented SODA endpoint) and
// /api/views/ are not disallowed. The data sits behind no form, login, terms or banner.
export const NJ = {
  code: "nj",
  placeId: "34",
  name: "New Jersey",
  publisher: "New Jersey Office of Management and Budget (Treasury)",
  domain: "data.nj.gov",
  dataset: "iqwc-r2w7",
  page: "https://data.nj.gov/d/iqwc-r2w7",
  /** First and last calendar years published: 2010 is the dataset's first; 2025 its last complete. */
  firstYear: 2010,
  lastYear: 2025,
  /** The year in progress (to September 30, 2026): read only to see who was still paid after 2025. */
  linkYear: 2026,
  /** robots.txt Crawl-delay 1; we keep 1.5 seconds between requests. */
  pauseMs: 1500,
  sourceId: (y: number) => `payroll-nj-yourmoney-${y}`,
  pageSourceId: "payroll-nj-yourmoney-page",
} as const;

/** The MASTER columns read (never a name column). */
export const NJ_MASTER_COLUMNS = [
  "calendar_year",
  "calendar_quarter",
  "as_of_date",
  "payroll_id",
  "original_employment_dte",
  "salary_hourly_rate",
  "compensation_method",
  "master_department_agency_desc",
  "master_section_desc",
  "master_title_desc",
  "master_ytd_regular_pay",
  "master_ytd_overtime_payments",
  "master_ytd_all_other_payments",
  "master_ytd_earnings",
] as const;

/** DETAIL pay-type columns that make up "all other payments" (the dataset's own breakdown). */
export const NJ_DETAIL_OTHER = [
  "supplemental_pay",
  "one_time_payments",
  "legislator_or_back_pay",
  "clothing_uniform_payments",
  "retroactive_pay",
  "lump_sum_pay",
  "cash_in_lieu_maintenance",
] as const;

const RESOURCE = `https://data.nj.gov/resource/iqwc-r2w7.csv`;
const q = (params: Record<string, string>) => `${RESOURCE}?${new URLSearchParams(params)}`;

/** Every MASTER row of one calendar year, the named columns only, in PAYROLL_ID order. */
export function masterUrl(year: number): string {
  return q({
    $select: NJ_MASTER_COLUMNS.join(","),
    $where: `calendar_year=${year} AND record_type='MASTER'`,
    $order: "payroll_id",
    $limit: "500000",
  });
}

/** The portal's own sums for one year, by record type: the row count and every pay column. */
export function totalsUrl(year: number): string {
  const sums = [
    "master_ytd_regular_pay",
    "master_ytd_overtime_payments",
    "master_ytd_all_other_payments",
    "master_ytd_earnings",
    "regular_pay",
    "overtime_payments",
    ...NJ_DETAIL_OTHER,
    "ytd_earnings",
  ];
  return q({
    $select: [
      "record_type",
      "as_of_date",
      "count(*) AS row_count",
      "count(distinct payroll_id) AS id_count",
      ...sums.map((c) => `sum(${c}) AS sum_${c}`),
    ].join(","),
    $where: `calendar_year=${year}`,
    $group: "record_type,as_of_date",
    $order: "record_type",
  });
}

/** What the file includes and leaves out, from the dataset's description and summary PDF. */
export const NJ_COVERAGE = {
  includes: [
    "Every State employee paid through the Centralized Payroll System in the calendar year, including people who left during it: the executive departments and commissions, the Judiciary and the Legislature (members and staff).",
    "Each person's regular pay, overtime and all other payments, summed over every department that paid them, with their department, section, title and pay rate at the end of the year.",
  ],
  excludes: [
    "Employees of independent authorities, which are not paid through the Centralized Payroll System (the State publishes them separately as YourMoney Authority Payroll), such as NJ Transit and the Turnpike Authority.",
    "The State's public colleges and universities, such as Rutgers, which aren't paid through the Centralized Payroll System: none appears in the file.",
    'Confidential payroll details of certain State law enforcement employees, removed under the Open Public Records Act (N.J.S.A. 47:1A-9) and the Attorney General\'s rules (N.J.A.C. 13:1E-3.2); their titles appear as "Not Reported".',
  ],
};

export const NJ_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in the State's file, so the site can't show how old the workforce is or how many are near retirement.",
  },
  {
    topic: "benefits" as const,
    text: "Benefits aren't in the payroll file: health insurance, pension contributions and other employer costs come on top of wages.",
  },
  {
    topic: "hours" as const,
    text: "Hours worked aren't published, and the file has no full-time or part-time flag; the compensation method (annual salary, part time, hourly, per diem) stands in for it.",
  },
  {
    topic: "demographics" as const,
    text: "The file doesn't say employees' sex, race or ethnicity.",
  },
  {
    topic: "other" as const,
    text: "The file has no appointment type, so temporary and seasonal employees can't be told apart (they are shown as none), and no separation date, so who was still employed at the end of a year is worked out from who was paid again the next year. Hire dates are published only from 2026 on, so years of service are shown for the latest year only.",
  },
];

export const NJ_DEFINITIONS = {
  headcount:
    "Employees are the people on the State's payroll on December 31: those paid in the year who were also paid regular pay the next year (the file has no active flag or separation date, but a person keeps the same payroll number from year to year). Each person is counted once, in the department, section and title the file gives for the end of the year. For 2025, the next year is January to September 2026.",
  salary:
    "Full-time salary is the annual salary of each employee paid by annual salary, as the file gives it at the end of the year. Employees paid part time (whose salary the State scales to their part-time share), by the hour or per diem are left out, as are salaries of zero.",
  wages:
    "Wages are what the State paid in the calendar year: regular pay, overtime, and all other payments (supplemental pay such as unused vacation and compensatory time paid out, one-time payments and shift differentials, back pay and legislators' pay, clothing and uniform allowances, retroactive raises, sick-leave payouts at retirement, and the State Police's cash in lieu of maintenance). They are payments made in the year, not W-2 figures.",
  tenure:
    "Years since hire count from the original employment date the State published in its 2026 file to December 31, 2025. Employees with no date, and a few whose date falls after the end of 2025, are left out of tenure.",
};

/** Compensation methods (COMPENSATION_METHOD) to schedules. */
export const NJ_SCHEDULES: Readonly<Record<string, "full_time" | "part_time" | "other">> = {
  "ANNUAL SALARY": "full_time",
  "PART TIME": "part_time",
  HOURLY: "other",
  "PER DIEM": "other",
  "None Listed": "other",
};

/**
 * Payroll headcount / Census ASPEP state-government employees: 0.41 to 0.47 in 2012 to 2025 (run.ts
 * prints them). Census's state government includes higher education (57,916 people in March 2025
 * in its own function lines) and transit (12,045), which this file doesn't have: the colleges and
 * universities aren't on the Centralized Payroll System, and NJ Transit is an independent authority
 * the State publishes separately (YourMoney Authority Payroll, kiki-imre).
 */
export const NJ_ASPEP_BAND = {
  min: 0.38,
  max: 0.5,
  justification:
    "Census's state government count includes New Jersey's public colleges and universities and NJ Transit, which together are close to half of it, and other independent authorities; none of them is paid through the Centralized Payroll System this file covers. Census also counts everyone paid in March, part-time and seasonal workers included, while the file's count is of people still on the payroll at the end of December. So the file holds a little under half of Census's count every year.",
};

/** Annual wages / Census's one-month March payroll: 5.51 to 6.37 in 2012 to 2025 (run.ts). */
export const NJ_WAGE_BAND = {
  min: 5.0,
  max: 7.0,
  justification:
    "A year is about 12 months of pay, so the same people would give about 12; the file leaves out the colleges, universities, NJ Transit and the other authorities that Census counts, so the year's wages come to about six months of Census's March payroll.",
};
