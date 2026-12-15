// Vermont's payroll: the Department of Human Resources publishes "Total Compensation and Expenses"
// on the State's open-data portal (data.vermont.gov), one Socrata dataset per five fiscal years:
// FY2015-2019 (`69uf-6qeu`), FY2020-2024 (`2is8-zt8g`) and FY2025 on (`g7qe-dtz3`, FY2025 and
// FY2026 so far). Each row is one employee's pay for the fiscal year in one job record (department,
// job title and job type), with pay, overtime pay, other pay, total pay, benefits and expenses. The
// rows carry names and no employee ID; we never download a name (see `rowsQuery`).
//
// Read on December 15, 2026, from each dataset's metadata (/api/views/<id>.json: name, description,
// columns, license, attribution) and the portal's own sums (SoQL, below):
// - The description, the same in all three sets: "State employee salary, benefits and expense
//   reimbursement information"; "all employees of the Department of States Attorneys and Sheriffs
//   are included. Employees in the respective county offices, such as States Attorneys, Sheriffs
//   and Deputy States Attorneys are County employees not State employees"; "Individuals covered by
//   the Safe At Home Act (Title 15 Sections 1150-1160) have been excluded from this list"; "2017
//   Change - Temporary employees now earn sick leave per 21 V.S.A. § 487." Attribution: "Department
//   of Human Resources". License: the Open Data Commons Open Database License on FY2015-2019 and
//   FY2025 on; none marked on FY2020-2024.
// - The column descriptions (`VT_DEFINITIONS`): "Pay" is "The amount paid to the employee for
//   'standard hours'", including "'regular' pay, paid holidays, sick leave, annual leave,
//   compensatory leave, personal leave, and paid leave"; "Other Pay" is "payments made to the
//   employee that are not 'pay' or 'overtime' and includes such items as shift differential,
//   standby, clothing allowance, annual leave payoff (upon retirement or RIF), prior year
//   compensatory leave payoff, etc."; "Overtime Pay" is "cash paid for hours worked in excess of
//   defined workday and/or workweek"; "Total Pay" is "The sum of 'Pay,' 'Other Pay,' and 'Overtime
//   Pay.'" Expenses are "reimbursement for mileage, meals and other expenses", not pay.
// - "Multiple Record" (FY2026: "Multiple records") "means that there is more than one record for
//   the same employee. This can be the result of that employee changing jobs, being employed in
//   multiple temporary jobs, or moving from one job type to another". The person key uses it.
// - Job type: Classified, Exempt, General Assembly, Contractual, and Temporary (one type in
//   FY2015; from FY2016 split into Temporary, Fill-In, Intermittent, Part-time, Seasonal, Sporadic
//   and, from FY2020, Emergency). There is no hire date, pay rate, full- or part-time field or
//   end date.
// - FY2009-2014 are in a fourth set ("Total Pay and Expenses FY2009-2014", `dbyi-rak2`) with other
//   columns (a "Type of Job", a total that includes expenses, no benefits) and, in the publisher's
//   words, pay categories re-categorized: "Paid leave has been re-categorized from 'other pay' to
//   'pay'", and law-enforcement premium pay "Within FY13/14 ... has been re-categorized to 'pay'
//   from 'overtime' ... It was adjusted back to 'overtime' in Jan.2014". Those years are held back
//   (`VT_HELD_BACK`).
//
// robots.txt (data.vermont.gov, December 15, 2026): one "*" group (Crawl-delay 1) disallowing
// browse, catalog, OData, login, tile and collocate paths, not /resource/ or /api/views/; no group
// names EveryTaxDollarBot or any of Claude's agents (ClaudeBot, Claude-User, Claude-SearchBot,
// Claude-Web, anthropic-ai). The SODA endpoint (/resource/<id>) answers directly: no login, form,
// banner or terms to click. We wait 1.5 seconds between requests. The State's finance site
// (finance.vermont.gov) disallows Claude's agents and is not used; nothing here comes from it.
//
// Terms: data.vermont.gov is class A in docs/data-terms.md (the ODbL, no portal terms). The Socrata
// platform's own terms (Tyler Technologies, class B (platform)) were accepted by the site owner on
// December 15, 2026, with every class-B term.

export const VT = {
  code: "vt",
  placeId: "50",
  name: "Vermont",
  publisher: "Vermont Department of Human Resources",
  host: "https://data.vermont.gov",
  page: "https://data.vermont.gov/d/g7qe-dtz3",
  firstYear: 2015,
  lastYear: 2026,
  /** robots.txt Crawl-delay 1; we wait a little longer. */
  pauseMs: 1500,
  sourceId: (y: number) => `payroll-vt-pay-fy${y}`,
  totalsSourceId: (y: number) => `payroll-vt-totals-fy${y}`,
  pageSourceId: "payroll-vt-page",
} as const;

/** One of the publisher's five-year datasets and how its year and flag columns are named. */
export interface VtDataset {
  id: string;
  name: string;
  /** The fiscal-year column and whether the portal stores it as text ("2015") or a number. */
  yearColumn: "fiscal_year" | "fy";
  yearIsText: boolean;
  /** The "Multiple Record" column. */
  flagColumn: "multiple_record" | "multiple";
  license: "odbl" | "none";
}

const SETS = {
  fy2015: {
    id: "69uf-6qeu",
    name: "Total Compensation and Expenses FY2015-2019",
    yearColumn: "fiscal_year",
    yearIsText: true,
    flagColumn: "multiple_record",
    license: "odbl",
  },
  fy2020: {
    id: "2is8-zt8g",
    name: "Total Compensation and Expenses FY2020 - 2024",
    yearColumn: "fiscal_year",
    yearIsText: false,
    flagColumn: "multiple_record",
    license: "none",
  },
  fy2025: {
    id: "g7qe-dtz3",
    name: "Total Compensation and Expenses FY2025 - 2026",
    yearColumn: "fy",
    yearIsText: true,
    flagColumn: "multiple",
    license: "odbl",
  },
} as const satisfies Record<string, VtDataset>;

export const datasetOf = (y: number): VtDataset => {
  if (y >= 2015 && y <= 2019) return SETS.fy2015;
  if (y >= 2020 && y <= 2024) return SETS.fy2020;
  if (y >= 2025 && y <= VT.lastYear) return SETS.fy2025;
  throw new Error(`No Vermont compensation dataset listed for fiscal ${y}`);
};

export const VT_YEARS: readonly number[] = Array.from(
  { length: VT.lastYear - VT.firstYear + 1 },
  (_, i) => VT.firstYear + i,
);

/** Years published on the portal that the layer leaves out, and why (in run.ts's notes). */
export const VT_HELD_BACK = {
  dataset: "dbyi-rak2",
  name: "Total Pay and Expenses FY2009-2014",
  years: [2009, 2010, 2011, 2012, 2013, 2014],
} as const;

const resource = (y: number, format: "csv" | "json", query: string) =>
  `${VT.host}/resource/${datasetOf(y).id}.${format}?${new URLSearchParams({ $query: query }).toString().replace(/\+/g, "%20")}`;

const yearIs = (y: number) => {
  const d = datasetOf(y);
  return `${d.yearColumn} = ${d.yearIsText ? `'${y}'` : String(y)}`;
};

/** The columns the rows file holds (read.ts finds them by name and refuses any other). */
export const ROW_COLUMNS = [
  "person",
  "agency",
  "department",
  "title",
  "job_type",
  "pay",
  "overtime",
  "other",
  "total",
] as const;

/**
 * One fiscal year's rows, without names. The one thing that needs the name is done on the portal:
 * the person key. A row without the publisher's "Multiple Record" flag is the employee's only
 * record in the year, so it is its own person (its Socrata row identifier). Flagged rows with the
 * same name in the year are one person: the smallest row identifier among them. Only that opaque
 * identifier comes back; the names never leave the portal. Ordered by row identifier, so a rerun
 * gets the same bytes.
 */
export const rowsQuery = (y: number) => {
  const d = datasetOf(y);
  return `SELECT case(${d.flagColumn} IS NULL, :id, true, min(:id) OVER (PARTITION BY ${d.yearColumn}, name, ${d.flagColumn})) AS person, agency, department, job_title AS title, job_type, pay, overtime_pay AS overtime, other_pay AS other, total_pay AS total WHERE ${yearIs(y)} ORDER BY :id LIMIT 500000`;
};
export const rowsUrl = (y: number) => resource(y, "csv", rowsQuery(y));

/**
 * The portal's own figures for a year: rows; pay, overtime, other and total pay summed; rows
 * without the flag (each one person) and distinct names among flagged rows (only their count);
 * rows whose parts don't add up to their total; rows with nothing or less paid.
 */
export const totalsQuery = (y: number) => {
  const d = datasetOf(y);
  return `SELECT count(*) AS rows, sum(pay) AS sum_pay, sum(overtime_pay) AS sum_overtime, sum(other_pay) AS sum_other, sum(total_pay) AS sum_total, sum(case(${d.flagColumn} IS NULL, 1, true, 0)) AS single, count(DISTINCT case(${d.flagColumn} IS NULL, NULL, true, name)) AS multinames, sum(case(abs(total_pay - pay - overtime_pay - other_pay) > 0.005, 1, true, 0)) AS unbalanced, sum(case(total_pay <= 0, 1, true, 0)) AS nonpositive WHERE ${yearIs(y)}`;
};
export const totalsUrl = (y: number) => resource(y, "json", totalsQuery(y));

/**
 * The publisher's "Agency" field is an agency or a branch for most rows ("Agency of Human
 * Services", "Judiciary", "Legislative"), with its departments under it; for the rest it is a
 * category of stand-alone departments. Those departments are agencies in their own right on the
 * site, each with no level below it.
 */
export const VT_CATEGORIES = ["Independent", "Elected", "Board/Commission/Council"] as const;
export const VT_BRANCHES = ["Judiciary", "Legislative"] as const;

/** The site's agency and division for a row (stops on an agency field it doesn't know). */
export function vtOrg(
  agency: string,
  department: string,
): { agency: string; division: string | null } {
  if ((VT_CATEGORIES as readonly string[]).includes(agency))
    return { agency: department, division: null };
  if (agency.startsWith("Agency of ") || (VT_BRANCHES as readonly string[]).includes(agency))
    return { agency, division: department };
  throw new Error(`Unknown Vermont agency field: "${agency}"`);
}

/** Job types read as permanent positions (the schedule stand-in's first group). */
export const VT_PERMANENT = ["Classified", "Exempt"] as const;
/** Job types that are neither permanent nor temporary appointments. */
export const VT_OTHER_TYPES = ["General Assembly", "Contractual"] as const;
/** Temporary appointments: "Temporary" and every "Temporary <kind>". */
export const isTemporaryType = (t: string) => t === "Temporary" || t.startsWith("Temporary ");

/**
 * What the file includes and leaves out: the Department of Human Resources' descriptions and the
 * departments the file itself lists, with Census's account of the state government for what it
 * lacks.
 */
export const VT_COVERAGE = {
  includes: [
    "Everyone the State of Vermont paid as an employee in the fiscal year, in the Department of Human Resources' words \"State employee salary, benefits and expense reimbursement information\": the agencies (Human Services, Transportation, Natural Resources, Administration, Digital Services, Education, Commerce and Community Development, Agriculture), the stand-alone departments such as Public Safety, Labor, Military and the Vermont Veterans' Home, the statewide elected offices, boards and commissions, the Judiciary and the Legislature, legislators included.",
    'Classified, exempt, temporary and contractual employees and members of the General Assembly, and people who joined or left during the year, each with the year\'s pay. "All employees of the Department of States Attorneys and Sheriffs are included."',
  ],
  excludes: [
    "The University of Vermont and the Vermont State Colleges (now Vermont State University), which run their own payrolls; Census counts their staff as state government employees.",
    'Employees of the county offices: "States Attorneys, Sheriffs and Deputy States Attorneys are County employees not State employees."',
    '"Individuals covered by the Safe At Home Act (Title 15 Sections 1150-1160) have been excluded from this list."',
    "Benefits and expense reimbursements, which the file gives separately: the site shows pay only.",
  ],
};

export const VT_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in the State's file, so the site can't show how old the workforce is or how many are near retirement.",
  },
  {
    topic: "benefits" as const,
    text: "The file gives each employee's benefits (the State's retirement, Social Security, health, dental, life and disability contributions) as one total, but the site shows pay only, as for every other place.",
  },
  {
    topic: "hours" as const,
    text: "The file doesn't give hours worked. Its overtime units count premium and straight-time hours, shift differential and the like, and the publisher says they can't be read as overtime hours worked.",
  },
  {
    topic: "demographics" as const,
    text: "The file doesn't say employees' sex, race or ethnicity.",
  },
  {
    topic: "other" as const,
    text: "The yearly file has no pay rate or annual salary and no hire date, so full-time salaries and years of service can't be shown, and no full- or part-time field: the job type (classified, exempt, temporary, contractual or General Assembly) stands in. It has no employee ID either: a person's records are tied together on the State's portal by the publisher's own multiple-record flag and the name, so two employees with the same name who both had several records in a year count as one.",
  },
];

export const VT_DEFINITIONS = {
  headcount:
    "People who held a position are everyone the State paid more than zero in the fiscal year (July to June), each counted once, in their main job: a classified or exempt job before a temporary, contractual or General Assembly one, then the job that paid them the most. The file gives each job record's pay for the whole year and has no end date, so who was still on the payroll on June 30 can't be told: people who left during the year, temporary and seasonal workers and legislators are counted too. Records the publisher flags as \"Multiple Record\" belong to one person and are counted once.",
  salary:
    "The yearly file gives no pay rate or annual salary, so full-time salaries aren't shown. The State publishes current salaries separately (\"State of Vermont Employee Salaries\", a list of active employees as of the last Friday of each month), which can't be tied to a fiscal year's pay without names and isn't used. Wages paid in the year are what each person actually received, which for someone who joined, left or was on unpaid leave during the year is less than a year's pay.",
  wages:
    'Wages are the file\'s "Total Pay": "Pay" for standard hours (regular pay with paid holidays and sick, annual, compensatory and personal leave), "Overtime Pay" for hours past the workday or workweek, and "Other Pay" (shift differential, standby, clothing allowance, leave paid out on retirement or layoff and the like), as the Department of Human Resources defines them. Benefits and expense reimbursements are not included.',
  tenure: "The file gives no hire date, so years of service aren't shown.",
};

/**
 * Payroll headcount / Census ASPEP state government employees. run.ts prints the ratios; observed
 * 0.67 (FY2015) to 0.72 (FY2023) for FY2015 to FY2025.
 */
export const VT_ASPEP_BAND = {
  min: 0.63,
  max: 0.77,
  justification:
    "Census counts the University of Vermont and the Vermont State Colleges as part of the state government (about 6,500 of its 16,700 Vermont state employees in March 2025), and they run their own payrolls, outside this file. Against Census's count without higher education the file holds 1.15 to 1.20 times as many people, because it counts everyone paid at any time in the fiscal year, people who left, temporary and seasonal workers and legislators included, while Census counts one March pay period.",
};

/**
 * Annual total pay / Census's one-month March payroll. run.ts prints the ratios; observed 7.15
 * (FY2017) to 7.57 (FY2022) for FY2015 to FY2025.
 */
export const VT_WAGE_BAND = {
  min: 6.8,
  max: 8.0,
  justification:
    "Census's March payroll includes the University of Vermont and the Vermont State Colleges (about $35 million of its $108 million in March 2025), which aren't in the file. Against Census's March payroll without higher education the year's pay is 10.8 to 11.6 times as much, a steady ratio a little under twelve: Census's figure is one month's pay for everyone on its March payroll, legislators in the session included, and the file gives no monthly pay to trace the rest of the difference.",
};

export const VT_TERMS_ODBL =
  "Open Data Commons Open Database License (ODbL) 1.0, as marked on data.vermont.gov, with the attribution \"Department of Human Resources\": contains information from the State of Vermont's open data portal, made available under the ODbL; our derived database (data/payroll/50.json) is also offered under the ODbL. data.vermont.gov has no portal terms of its own (class A in docs/data-terms.md). The Socrata platform's terms (Tyler Technologies, class B) were accepted by the site owner on December 15, 2026, with every class-B term. Nothing was clicked or submitted on the portal.";

export const VT_TERMS_NONE =
  "No license is marked on this dataset (the State's other compensation datasets on data.vermont.gov carry the Open Data Commons Open Database License (ODbL) 1.0, and our derived database, data/payroll/50.json, is offered under it); attribution \"Department of Human Resources\". data.vermont.gov has no portal terms of its own (class A in docs/data-terms.md). The Socrata platform's terms (Tyler Technologies, class B) were accepted by the site owner on December 15, 2026, with every class-B term. Nothing was clicked or submitted on the portal.";

export const termsOf = (y: number) =>
  datasetOf(y).license === "odbl" ? VT_TERMS_ODBL : VT_TERMS_NONE;
