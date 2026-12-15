// Minnesota's payroll: Minnesota Management and Budget (MMB) publishes one Excel workbook per fiscal
// year on its "State Employee Payroll Data" page, with an HR table (one row per position held on
// June 30, with the employee's name, which we never read into the output), an earnings table (one
// row per person paid in the year: regular, overtime, other and total wages) and the metadata.
//
// Checked on December 15, 2026: mn.gov's robots.txt disallows only /cgi-bin, /cgi-sys,
// /cd_upload/Search and two law-library paths for "*", has no group for our agent or Claude's,
// and asks (non-standard lines) for visits between 0:00 and 12:00 UTC at a modest request rate.
// The files are plain downloads behind no form, login or terms.
export const MN = {
  code: "mn",
  placeId: "27",
  name: "Minnesota",
  publisher: "Minnesota Management and Budget",
  page: "https://mn.gov/mmb/transparency-mn/payrolldata.jsp",
  fileUrl: (fy: number) =>
    `https://mn.gov/mmb-stat/transparency/employee-salary-data/fiscal-year-${fy}.xlsx`,
  /** First and last fiscal years read. 2016 is the first file with today's column names. */
  firstYear: 2016,
  lastYear: 2026,
  /** robots.txt: Visit-time 0000-1200 (UTC), Request-rate 10. */
  visitHoursUtc: [0, 12] as const,
  pauseMs: 6000,
  sourceId: (fy: number) => `payroll-mn-mmb-fy${fy}`,
  pageSourceId: "payroll-mn-mmb-page",
  /** Annual hours MMB uses to turn an hourly rate into a yearly one (26.1 pay periods × 80). */
  hoursPerYear: 2088,
  payPeriodsPerYear: 26.1,
} as const;

/** What the files include and leave out, from MMB's own page (December 15, 2026). */
export const MN_COVERAGE = {
  includes: [
    "Every person who worked for and was paid by the state during the fiscal year: full-time, part-time, seasonal and intermittent.",
    "The executive and judicial branches, the Legislature's staff on the state payroll, and the constitutional offices, including the Attorney General, State Auditor and Secretary of State.",
    "Colleges and universities of Minnesota State (formerly Minnesota State Colleges and Universities).",
  ],
  excludes: [
    "The University of Minnesota, which runs its own payroll.",
    "The Metropolitan Council, the Minnesota Historical Society and other semi-state agencies funded by grants that aren't on the state payroll system.",
    "Some special agents of the Department of Public Safety and a limited number of other law enforcement officers whose identities are protected.",
  ],
};

export const MN_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in the state's files, so the site can't show how old the workforce is or how many are near retirement.",
  },
  {
    topic: "benefits" as const,
    text: "Benefits aren't in the payroll files: health insurance, the state's pension contributions and other employer costs come on top of wages. MMB's Executive Branch Total Compensation Report has them for executive agencies.",
  },
  {
    topic: "hours" as const,
    text: "Hours worked aren't published; full-time equivalents are what each position is budgeted for, not time on the job.",
  },
  {
    topic: "demographics" as const,
    text: "The files don't say employees' sex, race or ethnicity.",
  },
];

export const MN_DEFINITIONS = {
  headcount:
    "Employees are the people active on June 30, the last day of the fiscal year (working or on paid leave), each counted once. Someone with two positions is counted in the position with the larger full-time equivalent.",
  salary:
    "Full-time salary is each active full-time position's pay rate on June 30, made yearly: an hourly rate times 2,088 hours, a biweekly rate times 26.1 pay periods. Positions with no rate are left out.",
  wages:
    "Wages are what the state paid in the fiscal year: regular pay (including vacation, sick and holiday pay), overtime, and other pay (shift differentials, on-call, severance, vacation payouts and awards). They can include back pay for the year before, and aren't W-2 figures.",
  tenure:
    "Years since hire count from the employee's most recent hire into state service (their first hire when no later one is recorded) to June 30.",
};

/**
 * The Minnesota site's own published payroll figures (minnesota-money-ledger, public/index.html,
 * `payroll.years`), read from the copy cached for the checkbook pipeline. Our figures must match:
 * the same files, independently summed.
 */
export const MN_SITE_FIGURES: Readonly<
  Record<number, { active: number; paid: number; wagesMillions: number; otMillions: number }>
> = {
  2020: { active: 55096, paid: 65158, wagesMillions: 3771.5, otMillions: 86.1 },
  2021: { active: 54167, paid: 63016, wagesMillions: 3881.0, otMillions: 90.0 },
  2022: { active: 54232, paid: 64479, wagesMillions: 3987.8, otMillions: 97.8 },
  2023: { active: 55410, paid: 64879, wagesMillions: 4376.6, otMillions: 119.8 },
  2024: { active: 56892, paid: 65706, wagesMillions: 4589.8, otMillions: 118.2 },
  2025: { active: 60967, paid: 69137, wagesMillions: 5128.9, otMillions: 122.2 },
  2026: { active: 60373, paid: 69125, wagesMillions: 5293.6, otMillions: 128.9 },
};
export const MN_SITE_SOURCE = "mn-site-checkbook-summary";

/**
 * Payroll headcount / Census ASPEP state-government employees. The payroll counts people on June
 * 30; ASPEP counts the March pay period, and its state government includes the University of
 * Minnesota (some 25,000 to 45,000 people with student workers) and others the payroll leaves out.
 */
export const MN_ASPEP_BAND = {
  min: 0.5,
  max: 0.62,
  justification:
    "Census's state government count includes the University of Minnesota, which runs its own payroll, and student and other short-term workers paid in March; the state's files count the people on its own payroll on June 30. So the files hold a little over half of Census's count every year.",
};

/** Appointment kinds counted as temporary (REG_TEMP_DESC). Academic and trainee terms are not. */
export const MN_TEMPORARY = new Set(["Limited", "Seasonal", "Temporary", "Emergency"]);
