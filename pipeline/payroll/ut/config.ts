// Utah's payroll: the Office of the State Auditor's Transparent Utah (transparent.utah.gov)
// publishes every Utah public entity's employee compensation, one file per entity and fiscal year
// (July to June), through its Compensation Downloader ("This page allows you to download ALL
// employee compensation for a selected entity and given year"). For the State of Utah (entity 1)
// the page loads a static JSON file from storage.googleapis.com; the files run from fiscal 2015 to
// fiscal 2025 (fiscal 2009 to 2014 are listed for the State, but the page's files for them answer
// 404, and fiscal 2026 isn't posted yet).
//
// Read on December 15, 2026, from the files themselves, the page's own script and Transparent
// Utah's disclaimers page (old.transparent.utah.gov/disclaimers.php):
// - Each file is a JSON array of pay lines: entity, fiscal year, fund (four levels), organization
//   (org1 the department, org2 its division, org3 and org4 the units below), category (cat1 to cat3: for example
//   Personnel Services / Employees Wages / Leave Paid), description, the employee's name, title and
//   net amount. No employee ID, pay rate, hire date, schedule or appointment type.
// - The disclaimers: "The salaries or wages shown in the Employee Compensation transaction type are
//   the actual amounts paid to an employee during the annual reporting period and may only reflect
//   a portion of the reporting period due to timing of hiring or leaving employment"; compensation
//   amounts "include benefit amounts paid on behalf of, but not necessarily to, the employee, such as
//   health and dental insurance, FICA, unemployment tax, retirement rates"; they "include only
//   taxable employee reimbursements"; names that are protected (protective orders, privacy laws,
//   undercover officers) are shown as "REDACTED". The State's files write "NOT PROVIDED" for them
//   through fiscal 2024 (fetch.ts).
// - The Utah State Retirement Office and the Workers' Compensation Fund aren't required to report.
//   The universities and colleges, and the Utah System of Higher Education, report as their own
//   entities (University of Utah is entity 3, Utah State University 7, and so on: the site's own
//   entity list, `entitiesUrl`), so the State of Utah's file holds none of their staff.
//
// Route (the owner's decision of December 14, 2026, in docs/agents/payroll-triage.md): the site
// owner approved reading the JSON feeds that Transparent Utah's own pages load, by plain GET, where
// robots.txt allows them and there is no login, form or terms gate; an exception for Utah and Salt
// Lake City only. robots.txt (December 15, 2026): transparent.utah.gov has "User-agent: *" with an
// empty Disallow; storage.googleapis.com and the site's query service
// (tu-query-handler-prod-778714388561.us-west3.run.app) answer 404, so nothing is disallowed; no
// group names EveryTaxDollarBot or any of Claude's agents. Nothing gates the files: no login, form,
// banner or terms to click. The site's "Super User" SQL access needs an account and isn't used.
//
// Terms: the disclaimers page's footer, "Certain rights reserved, data may be used (CC BY 4.0)";
// the site's Terms of Use link is utah.gov's disclaimer (class A in docs/data-terms.md).

import type { PayKind } from "../lib/types.ts";

export const UT = {
  code: "ut",
  placeId: "49",
  name: "Utah",
  publisher: "Utah Office of the State Auditor",
  page: "https://transparent.utah.gov/entities/compensation-downloader",
  /** Transparent Utah's entity number for the State of Utah. */
  entity: 1,
  entityName: "State of Utah",
  rawDir: "data/raw/payroll/ut",
  firstYear: 2015,
  lastYear: 2025,
  /** Neither host sets a crawl delay; we wait 2 seconds between files. */
  pauseMs: 2000,
  sourceId: (y: number) => `payroll-ut-comp-${y}`,
  pageSourceId: "payroll-ut-page",
  entitiesSourceId: "payroll-ut-entities",
} as const;

export const fileUrl = (y: number) =>
  `https://storage.googleapis.com/tu-large-entity-data-response-bucket/entity_compensation/${UT.entity}/${y}.json`;

/**
 * The site's list of every entity and the fiscal years it has compensation for, as the Highest
 * Paid Employees page loads it (no names: entity number, entity name, fiscal year).
 */
export const entitiesUrl = `https://tu-query-handler-prod-778714388561.us-west3.run.app/?function=getAvailableEntitiesByYear&parameter=${encodeURIComponent("{}")}`;

/** The keys of every pay line, besides employee_name (which fetch.ts drops), in this order. */
export const UT_COLUMNS = [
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

export const UT_YEARS: readonly number[] = Array.from(
  { length: UT.lastYear - UT.firstYear + 1 },
  (_, i) => UT.firstYear + i,
);

/** The two top-level categories the files use. */
export const UT_CAT1 = ["Personnel Services", "Trust & Agency Disbursements"] as const;

/** The department the State charges its benefit and leave pools to: no one works there. */
export const POOLS = "Termination Pools";

/** A line's title when the file gives none (8 lines in fiscal 2022, 20 in 2023). */
export const NO_TITLE = "Title not given";

/**
 * Each pay category (cat3, as written) to regular, overtime or other pay, or null when it isn't
 * pay. An unmapped category stops the run (lib/aggregate.ts earningsFromPayLines).
 * - Regular: salaries and wages, paid leave and compensatory time taken as paid leave.
 * - Overtime: overtime paid, and compensatory time earned (the value of overtime hours taken as
 *   time off, which the State booked as wages when earned through fiscal 2019, $5.9 million to $8.2
 *   million a year, and at zero from fiscal 2020, when the time is booked as it's used).
 * - Other: incentive and service awards, termination pay, leave payouts on leaving (Final Leave
 *   Payout through fiscal 2019, then paid from the State's annual-leave trust), the 25 percent
 *   sick-leave payout on retirement (later "Educ SL 25%" and converted sick leave, from the
 *   post-employment benefits trust), allowances, miscellaneous earnings and overpayments the State
 *   didn't recover.
 * - Left out: employee benefits (health and dental insurance, FICA, retirement and the like, paid
 *   on the employee's behalf); unused sick leave deposited into a retiree's health reimbursement
 *   account or 401(k) (not paid to the person, and not taxable earnings in the file); the taxable
 *   value of non-cash items (a state car's commute or personal use, non-cash awards and income,
 *   imputed group life insurance); and a relocation reimbursement.
 */
export const UT_PAY_TYPES: Readonly<Record<string, PayKind | null>> = {
  "Regular Salaries & Wages": "regular",
  "Leave Paid": "regular",
  "Compensatory/Excess Time Used": "regular",
  "Overtime Paid (FLSA Exempt & Non-Exempt)": "overtime",
  "Compensatory/Excess Time Earned (FLSA Exempt & Non-Exempt)": "overtime",
  "Incentive Pay and Awards": "other",
  "Payroll System Incentive, Service and Retirement Awards": "other",
  "Miscellaneous Earnings": "other",
  "Termination Pay": "other",
  "Final Leave Payout": "other",
  "T&A-Annual Leave Disbursements": "other",
  "25% Sick Leave Retirement Payout": "other",
  "T&A-Educ SL 25% Disbursement": "other",
  "T&A-Conv SL Disbursements": "other",
  "Car Allowance": "other",
  "Clothing Allowance": "other",
  "Taxable Meal Allowance": "other",
  "Payroll Uncollected Overpayments": "other",
  "Employee Benefits": null,
  "T&A-HRA Disbursements": null,
  "T&A-SL 401K Disbursements": null,
  "State Car Commute": null,
  "State Car Personal Use": null,
  "Non-Cash Misc Income": null,
  "Incentive Award - Cash Equivalent": null,
  "EE GTL Imp. uncollected": null,
  "Employee Relocation Reimbursement": null,
};

/** Compensatory time earned: dollars through fiscal 2019, booked and reversed to zero after. */
export const COMP_EARNED = "Compensatory/Excess Time Earned (FLSA Exempt & Non-Exempt)";

export const utPayKind = (cat3: string): PayKind | null | undefined => UT_PAY_TYPES[cat3];

/**
 * What the file includes and leaves out, from Transparent Utah's disclaimers, the entity list and
 * the departments the files name.
 */
export const UT_COVERAGE = {
  includes: [
    "Everyone the State of Utah paid, as the State reports its compensation to Transparent Utah: the executive departments (Health and Human Services with the Utah State Hospital and the Utah State Developmental Center, Corrections, Natural Resources, Transportation, Public Safety, Workforce Services, Government Operations, the State Board of Education's own staff and the rest), the statewide elected offices, the Legislature and its offices, and the courts.",
    'Full-time, part-time, temporary and seasonal workers alike, and people who joined or left during the year: in the State Auditor\'s words, the amounts are "the actual amounts paid to an employee during the annual reporting period".',
    "Employees whose names the State withholds (peace officers, judges, prosecutors and other at-risk employees); their pay is in the file under a placeholder name.",
  ],
  excludes: [
    "The public universities and colleges (the University of Utah with its hospitals, Utah State University, the other universities, Salt Lake Community College and the technical colleges) and the Utah System of Higher Education's own offices: each reports to Transparent Utah as its own entity, with its own payroll. Census counts their staff as state government employees.",
    "The Utah State Retirement Office and the Workers' Compensation Fund, which by statute don't report to Transparent Utah.",
    "Public school districts and charter schools, which are local governments in Census's survey too.",
    "Benefits: health and dental insurance, FICA, retirement and the other amounts paid on employees' behalf are in the file, but they aren't wages and are left out here, as are unused sick leave deposited into retirees' health or 401(k) accounts and the taxable value of non-cash items such as a state car.",
  ],
};

export const UT_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in the State's file, so the site can't show how old the workforce is or how many are near retirement.",
  },
  {
    topic: "benefits" as const,
    text: "The file lists benefits paid on each employee's behalf, but as one amount, not by kind; the site shows wages only.",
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
    text: "The file gives each person's pay lines for the year, with no pay rate, annual salary, hire date, full- or part-time field or appointment type, so full-time salaries, years of service and temporary appointments can't be shown, and full-time and part-time workers can't be told apart. It has no employee ID either: a person's lines are tied together by name while the file is read, so two employees with the same name count as one.",
  },
];

export const UT_DEFINITIONS = {
  headcount:
    "People who held a position are everyone the State paid regular pay (salaries and wages, paid leave or compensatory time off) above zero at any time in the fiscal year, each counted once, in the department, division and title that paid them the most regular pay. The file has no active flag or end date, so who was still on the payroll on June 30 can't be told: people who left during the year, and temporary and seasonal workers, are counted too. People paid only a payout after leaving (unused leave, a retirement award) aren't counted, but their payouts are in the year's wages.",
  salary:
    "The file gives no pay rate or annual salary, so full-time salaries aren't shown. Wages paid in the year (below) are what each person actually received, which for someone who joined, left, worked part time or was on unpaid leave during the year is less than a year's pay.",
  wages:
    "Wages are the pay lines the State reported to Transparent Utah for the fiscal year (July to June): regular pay (salaries and wages, paid leave and compensatory time off), overtime, and other pay (incentive and service awards, leave and sick-leave payouts on leaving, termination pay, allowances and miscellaneous earnings). Benefits paid on employees' behalf, deposits into retirees' health and 401(k) accounts and the value of non-cash items are left out.",
  tenure: "The file gives no hire date, so years of service aren't shown.",
};

/**
 * Payroll headcount / Census ASPEP state government employees. run.ts prints the ratios; observed
 * 0.30 (2025) to 0.35 (2015).
 */
export const UT_ASPEP_BAND = {
  min: 0.27,
  max: 0.39,
  justification:
    "Census counts the public universities and colleges as part of the state government (55,099 of its 97,358 Utah state employees in March 2025), and they report to Transparent Utah as entities of their own, with their own payrolls, outside this file. Census's hospitals line (14,901 in March 2025) is also far larger than the State's own hospitals in the file (the Utah State Hospital and the Utah State Developmental Center, about 2,100 people paid in fiscal 2025), which fits the University of Utah's hospitals, part of the University. Against Census's count without higher education and hospitals, the file holds 1.07 to 1.16 times as many people, because it counts everyone paid regular pay at any time in the fiscal year, while Census counts one March pay period, and because the State's two hospitals, in the file, are on Census's hospitals line. The ratio falls over the years as the universities grow faster than the rest of the State's workforce.",
};

/**
 * Annual wages / Census's one-month March payroll. run.ts prints the ratios; observed 3.19 (2021)
 * to 3.84 (2015).
 */
export const UT_WAGE_BAND = {
  min: 2.9,
  max: 4.2,
  justification:
    "Census's March payroll includes the public universities and colleges ($285 million of its $536 million in March 2025) and the University of Utah's hospitals, none of them in the file. Against Census's March payroll without higher education and hospitals, the year's wages are 11.1 to 12.1 times as much, close to twelve months of pay; the file adds the part-year pay of people who joined or left and its payouts and awards, and its fiscal year runs from July of the year before, at the pay of the time.",
};

export const UT_TERMS =
  "Transparent Utah (Office of the State Auditor): \"Certain rights reserved, data may be used (CC BY 4.0)\" (Creative Commons Attribution 4.0; footer of old.transparent.utah.gov/disclaimers.php, read December 15, 2026); attribution: State of Utah, Office of the State Auditor, Transparent Utah. The site's Terms of Use link to utah.gov's disclaimer (class A in docs/data-terms.md). The State Auditor's disclaimer: \"the data contained on this website is raw, unaudited, and unconsolidated data and therefore may not match any audited or printed financial statements.\" Route: the JSON files Transparent Utah's own Compensation Downloader loads, read by plain GET under the site owner's decision of December 14, 2026 (docs/agents/payroll-triage.md), an exception for Utah and Salt Lake City only: robots.txt allows them, and no login, form or terms gate stands in the way. Nothing was clicked or submitted. Names were dropped as each file streamed in; none was stored.";
