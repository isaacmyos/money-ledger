// Salt Lake City's payroll: the Office of the State Auditor's Transparent Utah
// (transparent.utah.gov) publishes every Utah public entity's employee compensation, one answer per
// entity and fiscal year (July to June), through its Compensation Downloader ("This page allows you
// to download ALL employee compensation for a selected entity and given year"). Salt Lake City is
// entity 571 in the site's own entity list (the list the page loads, `entitiesUrl`); for it, as for
// every entity but a dozen large ones, the page asks the site's query service
// (`getEntityCompensation`, with the entity number and the year) rather than a static file. The
// list gives the City fiscal 2014 to 2026.
//
// Read on December 16, 2026, from the answers themselves (without names, fetch.ts), the page's own
// script and Transparent Utah's disclaimers page (old.transparent.utah.gov/disclaimers.php):
// - Each answer is a JSON array of pay lines: entity, fiscal year, fund (four levels, only the
//   first filled), organization (org1 the department; org2 to org4 empty), category (cat1 to cat3),
//   description, the employee's name, title and net amount. No employee ID, pay rate, hire date,
//   schedule or appointment type, and no level between the department and the title.
// - Two layouts. Fiscal 2014 to 2023: one "Salaries & Wages" line and one "Benefits" line per person
//   and department or title, with no split of the wages into regular, overtime and other pay (and a
//   few "Supplies and Materials" lines). Fiscal 2024 to 2026: cat2 is WAGES or BENEFITS and the
//   description names the pay type (Salaries, Overtime, Longevity Pay, Snow Allowance, Employee
//   Benefits State Retirement and so on); the City files some pay types under WAGES one year and
//   BENEFITS another (longevity pay, career path pay and several allowances are BENEFITS in fiscal
//   2025 only), and its benefit line for insurance and payroll taxes is described "Salaries" under
//   BENEFITS in fiscal 2024 and 2025 (split into Employee Insurance, OASDI and Medicare in 2026).
// - The disclaimers: "The salaries or wages shown in the Employee Compensation transaction type are
//   the actual amounts paid to an employee during the annual reporting period and may only reflect
//   a portion of the reporting period due to timing of hiring or leaving employment or other
//   reasons"; compensation amounts "include benefit amounts paid on behalf of, but not necessarily
//   to, the employee, such as health and dental insurance, FICA, unemployment tax, retirement
//   rates"; they "include only taxable employee reimbursements"; a protected name is "displayed as
//   'REDACTED.'" The City writes other placeholders too (fetch.ts WITHHELD_NAMES).
// - The Salt Lake City Public Library (entity 843), the Salt Lake City Housing Authority (1611) and
//   the Salt Lake City School District (31) report as entities of their own, so the City's answers
//   hold none of their staff (the entity list, cached).
//
// Route (the owner's decision of December 14, 2026, in docs/agents/payroll-triage.md): the site
// owner approved reading the JSON feeds that Transparent Utah's own pages load, by plain GET, where
// robots.txt allows them and there is no login, form or terms gate; an exception for Utah and Salt
// Lake City only. robots.txt (December 16, 2026): transparent.utah.gov has "User-agent: *" with an
// empty Disallow; the query service (tu-query-handler-prod-778714388561.us-west3.run.app) answers
// 404, so nothing is disallowed; no group names EveryTaxDollarBot or any of Claude's agents. The
// City's own site, www.slc.gov, disallows Claude's agents, and nothing is read from it. Nothing
// gates the answers: no login, form, banner or terms to click. The GET is the one the page itself
// sends.
//
// Terms: the disclaimers page's footer, "Certain rights reserved, data may be used (CC BY 4.0)";
// the site's Terms of Use link is utah.gov's disclaimer (class A in docs/data-terms.md).

import type { PayKind } from "../lib/types.ts";

export const SLC = {
  code: "saltlakecity",
  placeId: "4967000",
  name: "Salt Lake City",
  publisher: "Utah Office of the State Auditor",
  page: "https://transparent.utah.gov/entities/compensation-downloader",
  /** Transparent Utah's entity number for Salt Lake City (the city corporation). */
  entity: 571,
  entityName: "Salt Lake City",
  /** The entities that share the name and report on their own. */
  ownEntities: {
    library: { id: 843, name: "Salt Lake City Public Library" },
    housing: { id: 1611, name: "Salt Lake City Housing Authority" },
    schools: { id: 31, name: "Salt Lake City School District" },
  },
  rawDir: "data/raw/payroll/saltlakecity",
  firstYear: 2024,
  lastYear: 2026,
  /** Neither host sets a crawl delay; we wait 2 seconds between answers. */
  pauseMs: 2000,
  /**
   * No one person key may be paid more than this in a year: a key above it is a placeholder name
   * that ties many people together (fetch.ts), and stops the run. The most any named key is paid in
   * fiscal 2024 to 2026 is $511,971 (two people with one name, in three departments, fiscal 2026).
   */
  maxPersonWages: 1_000_000,
  sourceId: (y: number) => `payroll-saltlakecity-comp-${y}`,
  pageSourceId: "payroll-saltlakecity-page",
  entitiesSourceId: "payroll-saltlakecity-entities",
} as const;

const QUERY = "https://tu-query-handler-prod-778714388561.us-west3.run.app";

/** The GET the Compensation Downloader sends for an entity outside its list of large ones. */
export const compensationUrl = (y: number) =>
  `${QUERY}/?function=getEntityCompensation&parameter=${encodeURIComponent(
    JSON.stringify({ entity_name: String(SLC.entity), fiscal_year: String(y) }),
  )}`;

/** The list of entities and years the Compensation Downloader loads (no names). */
export const entitiesUrl = `${QUERY}/?function=getAvailableEntitiesByYearPY&parameter=${encodeURIComponent("{}")}`;

/** The keys of every pay line, besides employee_name (which fetch.ts drops), in this order. */
export const SLC_COLUMNS = [
  "entity_name",
  "fiscal_year",
  "fund1",
  "fund2",
  "fund3",
  "fund4",
  "org1",
  "org2",
  "org3",
  "org4",
  "cat1",
  "cat2",
  "cat3",
  "cat4",
  "description",
  "title",
  "net_amount",
] as const;

/** The published years: the layout with pay types, fiscal 2024 on. */
export const SLC_YEARS: readonly number[] = Array.from(
  { length: SLC.lastYear - SLC.firstYear + 1 },
  (_, i) => SLC.firstYear + i,
);

/**
 * Held back: fiscal 2014 to 2023, read for the notes only. They give wages as one line with no
 * regular, overtime or other split, so overtime would read as zero; and several hold far fewer
 * people than Census counts (run.ts notes measure them).
 */
export const SLC_HELD_BACK: readonly number[] = Array.from({ length: 10 }, (_, i) => 2014 + i);

/** The older layout's category for wages (cat2 and description alike). */
export const OLD_WAGES = "Salaries & Wages";

/**
 * Each pay type (cat2 and description, as written, joined by "|") to regular, overtime or other
 * pay, or null when it isn't pay. An unmapped type stops the run (lib/aggregate.ts
 * earningsFromPayLines). The City files some pay types under WAGES one year and BENEFITS another,
 * so both are mapped alike.
 * - Regular: salaries, and short-term disability and parental leave paid by the City (paid leave).
 * - Overtime: overtime, and constant staffing (the Fire Department's pay for extra shifts; every
 *   such line is the Fire Department's, run.ts checks).
 * - Other: longevity pay, career path pay, fitness pay, the lifestyle savings account payment,
 *   golf lessons taught by the City's golf staff, and allowances paid to the employee (snow,
 *   uniform and tool, clothing cleaning, auto, cell phone, laptop, meal and the 2026 "Employee
 *   Allowance").
 * - Left out: benefits paid on the employee's behalf (the City's insurance and payroll-tax line,
 *   described "Salaries" under BENEFITS in fiscal 2024 and 2025; State retirement; the 501(c)(9)
 *   retiree health trust; health savings account contributions; Social Security and Medicare;
 *   workers' compensation; a single WAGES line described "Employee Benefits" each year), and
 *   reimbursements (tuition, relocation).
 */
export const SLC_PAY_TYPES: Readonly<Record<string, PayKind | null>> = {
  "WAGES|Salaries": "regular",
  "WAGES|Short Term Disability & Parental Payment": "regular",
  "WAGES|Overtime": "overtime",
  "WAGES|Constant Staffing": "overtime",
  "WAGES|Longevity Pay": "other",
  "BENEFITS|Longevity Pay": "other",
  "WAGES|Career Path": "other",
  "BENEFITS|Career Path": "other",
  "WAGES|Fitness Pay": "other",
  "WAGES|Lifestyle Savings Account-3194": "other",
  "WAGES|Junior Golf Lessons": "other",
  "WAGES|Golf Lessons": "other",
  "WAGES|Snow Allowance": "other",
  "BENEFITS|Snow Allowance": "other",
  "WAGES|Uniform and Tool Allowance": "other",
  "BENEFITS|Uniform and Tool Allowance": "other",
  "WAGES|Clothing Cleaning Allowance": "other",
  "BENEFITS|Clothing Cleaning Allowance": "other",
  "WAGES|Auto Allowance": "other",
  "BENEFITS|Auto Allowance": "other",
  "BENEFITS|Cell Phone Allowance Deduction": "other",
  "WAGES|Laptop Allowance": "other",
  "BENEFITS|Laptop Allowance": "other",
  "WAGES|Meals & Entertainment Payroll": "other",
  "WAGES|Employee Meal Allowance": "other",
  "WAGES|Employee Allowance": "other",
  "BENEFITS|Salaries": null,
  "BENEFITS|Employee Insurance": null,
  "BENEFITS|Employee Benefits State Retirement": null,
  "BENEFITS|Employee Benefits 501C9 OPEB": null,
  "BENEFITS|HSA City Contribution": null,
  "BENEFITS|OASDI": null,
  "BENEFITS|Medicare": null,
  "BENEFITS|Worker's Compensation": null,
  "WAGES|Employee Benefits": null,
  "BENEFITS|Tuition Reimbursement": null,
  "WAGES|Relocation Reimbursement": null,
};

export const payTypeKey = (cat2: string, description: string) => `${cat2}|${description}`;

export const slcPayKind = (type: string): PayKind | null | undefined => SLC_PAY_TYPES[type];

/** The benefit types (left out), for the notes. */
export const BENEFIT_TYPES = Object.keys(SLC_PAY_TYPES).filter(
  (k) => SLC_PAY_TYPES[k] === null && !k.includes("Reimbursement"),
);

/**
 * What the file includes and leaves out, from Transparent Utah's disclaimers, the entity list and
 * the departments the answers name.
 */
export const SLC_COVERAGE = {
  includes: [
    "Everyone Salt Lake City paid, as the City reports its compensation to Transparent Utah: the Airport, Police, Fire, Public Utilities, Public Lands, Public Services, Community and Neighborhoods, the 911 Bureau, Information Management Services, the Attorney's office, Finance, the Justice Courts, Human Resources, Sustainability, Economic Development, the Redevelopment Agency, the Mayor's office and the City Council.",
    'Full-time, part-time and seasonal workers alike, and people who joined or left during the year: in the State Auditor\'s words, the amounts are "the actual amounts paid to an employee during the annual reporting period".',
    "Police officers whose names the City withholds; their pay is in the file under a placeholder name.",
  ],
  excludes: [
    "The Salt Lake City Public Library, which reports to Transparent Utah as an entity of its own, with its own payroll. Census counts its staff as city government employees.",
    "The Salt Lake City Housing Authority and the Salt Lake City School District, which also report on their own.",
    "Benefits: health insurance, Social Security and Medicare, retirement and the other amounts paid on employees' behalf are in the file, but they aren't wages and are left out here, as are tuition and relocation reimbursements.",
  ],
};

export const SLC_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in the City's file, so the site can't show how old the workforce is or how many are near retirement.",
  },
  {
    topic: "benefits" as const,
    text: "The file lists benefits paid on each employee's behalf (insurance, payroll taxes, retirement), but the site shows wages only.",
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
    text: "The file gives each person's pay for the year by department, title and pay type, with no pay rate, annual salary, hire date, full- or part-time field, appointment type or division, so full-time salaries, years of service and temporary appointments can't be shown, and full-time and part-time workers can't be told apart. It has no employee ID either: a person's lines are tied together by name while the file is read, so two employees with the same name count as one.",
  },
];

export const SLC_DEFINITIONS = {
  headcount:
    "People who held a position are everyone the City paid regular pay (salaries, or short-term disability or parental leave pay) above zero at any time in the fiscal year, each counted once, in the department and title that paid them the most regular pay. The file has no active flag or end date, so who was still on the payroll on June 30 can't be told: people who left during the year, and part-time and seasonal workers, are counted too. Police officers whose names the City withholds are counted once per title, however many they are.",
  salary:
    "The file gives no pay rate or annual salary, so full-time salaries aren't shown. Wages paid in the year (below) are what each person actually received, which for someone who joined, left or worked part time during the year is less than a year's pay.",
  wages:
    "Wages are the pay lines the City reported to Transparent Utah for the fiscal year (July to June): regular pay (salaries, and short-term disability and parental leave pay), overtime (with the Fire Department's constant staffing shifts), and other pay (longevity, career path and fitness pay, the lifestyle savings account payment, golf lessons and allowances). Benefits paid on employees' behalf and reimbursements are left out.",
  tenure: "The file gives no hire date, so years of service aren't shown.",
};

/**
 * Payroll headcount / Census ASPEP city government employees. run.ts prints the ratios; observed
 * 1.19 (2025) and 1.20 (2024).
 */
export const SLC_ASPEP_BAND = {
  min: 1.05,
  max: 1.35,
  justification:
    "The file counts everyone the City paid regular pay at any time in the fiscal year, while Census counts the people on one March pay period, so people who left or joined during the year, and summer seasonal workers in parks and golf (333 of the people the file counts in Public Lands in fiscal 2026 were paid less than $10,000), are in the file but not in Census's count. Census also counts the Salt Lake City Public Library's staff (335 in March 2025), who are outside the file, since the Library reports to Transparent Utah on its own; against Census's count without libraries, the file holds 1.30 times as many people. Police officers whose names the City withholds count once per title in the file (about 22 to 25 people left out a year).",
};

/**
 * Annual wages / Census's one-month March payroll. run.ts prints the ratios; observed 12.84 (2025)
 * and 13.03 (2024).
 */
export const SLC_WAGE_BAND = {
  min: 11.5,
  max: 14,
  justification:
    "The file's regular pay alone comes to 12.0 to 12.2 times Census's March payroll, about twelve months of pay; overtime (4.5 to 5.2 percent of wages, the Fire Department's constant staffing included) and other pay add the rest. Census's March payroll includes the Public Library, outside the file; without it, the year's wages are 13.5 to 13.6 times Census's March payroll.",
};

export const SLC_TERMS =
  "Transparent Utah (Office of the State Auditor): \"Certain rights reserved, data may be used (CC BY 4.0)\" (Creative Commons Attribution 4.0; footer of old.transparent.utah.gov/disclaimers.php, read December 16, 2026); attribution: State of Utah, Office of the State Auditor, Transparent Utah. The site's Terms of Use link to utah.gov's disclaimer (class A in docs/data-terms.md, so no class-B acceptance applies). The State Auditor's disclaimer: \"the data contained on this website is raw, unaudited, and unconsolidated data and therefore may not match any audited or printed financial statements.\" Route: the JSON that Transparent Utah's own Compensation Downloader loads for Salt Lake City (entity 571), read by plain GET under the site owner's decision of December 14, 2026 (docs/agents/payroll-triage.md), an exception for Utah and Salt Lake City only: robots.txt allows it, and no login, form or terms gate stands in the way. Nothing was clicked or submitted, and nothing was read from the City's own site, whose robots.txt disallows Claude's agents. Names were dropped as each year streamed in; none was stored.";
