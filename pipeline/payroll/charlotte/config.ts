// Charlotte's payroll: the City of Charlotte's "City of Charlotte Employee Salaries" (ArcGIS item
// 2eaeb9bbc40c4bc6816170ba08e71021, owner CharlotteNC), served as table 1 ("City of Charlotte
// Salary Data") of the ODP/CityofCharlotteEmployeeSalaries map service on gis.charlottenc.gov. The
// service's own item information credits "CoC Human Resources". Read on December 16, 2026:
//
// - One table of quarterly snapshots, 222,950 rows in all: Name, Unit (the department, as a code:
//   POL, FIRE, CLTWT and so on), Dept (alias "Department": the division, station or section within
//   it), Job_Title, Annual_Rt ("Annual Rate"), Full_or_Part_Time (F or P), Regular_or_Temp (R, T,
//   or blank), Year and Quarter. No employee ID, no hire date, no wages paid.
// - The item's description: "Salary data for City of Charlotte employees. Data is added quarterly;
//   year and quarter are specified within each record. New data is appended as it becomes
//   available." The snapshots are 2019's first and second quarters and every quarter from the
//   third quarter of 2020 to the fourth quarter of 2026. The City doesn't say on what day a
//   snapshot is drawn. The year is the calendar year: each July's (and November 2025's) minimum-pay
//   raise from the City's budgets shows in that calendar year's third- (or fourth-) quarter
//   snapshot (run.ts checks it).
//
// The site takes one snapshot a year, the fourth quarter's, the only quarter in every year from
// 2020 to 2026 (the first and second quarters of 2020 aren't in the table), and the latest.
//
// Names are never downloaded. Every figure comes from outStatistics GET queries (a row count
// grouped by every column but the name, one department and year at a time, halved by annual rate
// wherever an answer could be cut short), or from returnCountOnly queries that return a number:
// the rows by year and quarter, the rows by department, and how many different names each year's
// snapshot holds (a count; no name comes back). A group of n rows is n employees with the same
// department, division, title, annual rate, schedule and appointment; nothing in it names anyone.
//
// Robots (checked December 16, 2026, with the project's User-Agent): gis.charlottenc.gov answers
// /robots.txt with HTTP 404 (no robots.txt; RFC 9309 allows), and www.arcgis.com serves
// "User-agent: *" with no Disallow. No group names our agent or any of Claude's. The query endpoint
// answers directly: no login, form, banner, token or click-through stands in front of the data.
// Two seconds between requests. The server sometimes answers a query with an "Error performing
// query operation" (HTTP 200); fetch.ts asks again after twenty seconds.
//
// Terms (docs/data-terms.md, "Charlotte", class A): the item's license is Creative Commons
// Attribution-NonCommercial-ShareAlike 4.0 International; the City's Open Data Policy item is a
// plain disclaimer, with no indemnity, venue or law clause.
import { arcgisQueryUrl } from "../../lib/arcgis.ts";

export const CLT = {
  code: "charlotte",
  placeId: "3712000",
  name: "Charlotte",
  publisher: "City of Charlotte Human Resources",
  layer:
    "https://gis.charlottenc.gov/arcgis/rest/services/ODP/CityofCharlotteEmployeeSalaries/MapServer/1",
  item: "2eaeb9bbc40c4bc6816170ba08e71021",
  itemUrl:
    "https://www.arcgis.com/sharing/rest/content/items/2eaeb9bbc40c4bc6816170ba08e71021?f=json",
  /** The service's own item information: "accessInformation": "CoC Human Resources". */
  serviceInfoUrl:
    "https://gis.charlottenc.gov/arcgis/rest/services/ODP/CityofCharlotteEmployeeSalaries/MapServer/info/itemInfo?f=json",
  /** The layer's maxRecordCount: a grouped answer this long may be cut short. */
  maxRecords: 2000,
  /** No crawl delay is published for the service; we keep two seconds between requests. */
  pauseMs: 2000,
  /** The snapshot read for each year. */
  quarter: 4,
  rawDir: "data/raw/payroll/charlotte",
  itemSourceId: "payroll-charlotte-item",
  groupsSourceId: "payroll-charlotte-groups",
  countsSourceId: "payroll-charlotte-counts",
} as const;

/** The years read: each year's fourth-quarter snapshot. 2025 is read to check it, and held back. */
export const CLT_YEARS = [2020, 2021, 2022, 2023, 2024, 2025, 2026] as const;

/**
 * Years read but not published, and why (reader text). run.ts stops if the reason no longer holds
 * (the Finance Department appears in the 2025 snapshot).
 */
export const CLT_HELD_BACK: Readonly<Record<number, string>> = {
  2025: "2025 is held back: the Finance Department (98 employees in 2024's count and 101 in 2026's) is missing from every 2025 snapshot and the first of 2026, though the City's budget funds it all year, so 2025's count is short a department.",
};

const query = (layer: string, params: Record<string, string>) => arcgisQueryUrl(layer, params);

/** Every column but the name (and the year and quarter, fixed in the query). */
export const GROUP_FIELDS = [
  "Unit",
  "Dept",
  "Job_Title",
  "Annual_Rt",
  "Full_or_Part_Time",
  "Regular_or_Temp",
] as const;

const COUNT = JSON.stringify([
  { statisticType: "count", onStatisticField: "OBJECTID", outStatisticFieldName: "n" },
]);

/** SQL string literal. */
export const sqlText = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** A span of annual rates, [from, to), in dollars. */
export interface Span {
  from: number;
  to: number;
}
/** Wider than every rate the table holds. */
export const ALL_RATES: Span = { from: -1, to: 10_000_000 };

export function groupsWhere(year: number, unit: string, span: Span | null): string {
  const w = `Year=${year} AND Quarter=${CLT.quarter} AND Unit=${sqlText(unit)}`;
  return span === null ? w : `${w} AND Annual_Rt>=${span.from} AND Annual_Rt<${span.to}`;
}

/**
 * One department's rows in a year's snapshot (or those with an annual rate in one span), counted on
 * the server by every column but the name. No name is requested or returned.
 */
export const groupsUrl = (year: number, unit: string, span: Span | null) =>
  query(CLT.layer, {
    where: groupsWhere(year, unit, span),
    outStatistics: COUNT,
    groupByFieldsForStatistics: GROUP_FIELDS.join(","),
  });

/** Rows by year and quarter, every snapshot. */
export const byQuarterUrl = query(CLT.layer, {
  where: "1=1",
  outStatistics: COUNT,
  groupByFieldsForStatistics: "Year,Quarter",
});

/** Rows by year, quarter and department, every snapshot. */
export const byUnitUrl = query(CLT.layer, {
  where: "1=1",
  outStatistics: COUNT,
  groupByFieldsForStatistics: "Year,Quarter,Unit",
});

/**
 * Full-time regular employees under a yearly rate, by year and quarter, from 2024: the check that
 * the City's minimum-pay raises show in the calendar year's snapshots.
 */
export const underUrl = (rate: number) =>
  query(CLT.layer, {
    where: `Year>=2024 AND Full_or_Part_Time='F' AND Regular_or_Temp='R' AND Annual_Rt>0 AND Annual_Rt<${rate}`,
    outStatistics: COUNT,
    groupByFieldsForStatistics: "Year,Quarter",
  });

/**
 * How many different names a year's snapshot holds, counted on the server: the answer is one
 * number ({"count": n}); no name is returned.
 */
export const namesCountUrl = (year: number) =>
  query(CLT.layer, {
    where: `Year=${year} AND Quarter=${CLT.quarter}`,
    outFields: "Name",
    returnDistinctValues: "true",
    returnCountOnly: "true",
    returnGeometry: "false",
  });

/** The table's own description: its fields. */
export const layerUrl = `${CLT.layer}?f=json`;

/**
 * The City's minimum yearly pay for full-time non-temporary employees, from its adopted budgets
 * (data/raw/budgets/3712000): $47,840 ($23 an hour) from July 2024 (fiscal 2025), $49,920 from
 * November 1, 2025 (fiscal 2026) and $52,000 from July 2026 (fiscal 2027).
 */
export const CLT_MINIMUM_PAY = [
  { rate: 47_840, from: "July 2024", year: 2024, quarter: 3 },
  { rate: 49_920, from: "November 1, 2025", year: 2026, quarter: 1 },
  { rate: 52_000, from: "July 2026", year: 2026, quarter: 3 },
] as const;

/**
 * The table writes departments as codes. Their names are the department names of the City's
 * adopted budget for fiscal 2027 ("Summary of Position Allocations by Fund"), matched by the code
 * and the divisions listed under it; Firefighters' Retirement is the Charlotte Firefighters'
 * Retirement System, which the same budget names. A code not listed here stops the run.
 */
export const CLT_DEPARTMENTS: Readonly<Record<string, string>> = {
  ATTOR: "City Attorney's Office",
  AVIA: "Aviation",
  CATS: "Charlotte Area Transit System",
  CBI: "Charlotte Business Inclusion",
  "CC&M": "Communication and Marketing",
  CDOT: "Transportation",
  CLERK: "City Clerk",
  CLTWT: "Charlotte Water",
  CONPR: "Contracting and Procurement",
  CRC: "Community Relations",
  CTMGR: "City Manager's Office",
  ED: "Economic Development",
  FIN: "Finance",
  FIRE: "Fire",
  FRRET: "Charlotte Firefighters' Retirement System",
  GS: "General Services",
  "H&NS": "Housing and Neighborhood Services",
  HR: "Human Resources",
  "I&T": "Innovation and Technology",
  IA: "Internal Audit",
  "M&CC": "Mayor and City Council",
  PLAN: "Planning, Design, and Development",
  POL: "Police",
  "S&B": "Strategy and Budget",
  SI: "Special Initiatives",
  STW: "Storm Water",
  SW: "Solid Waste Services",
};

/**
 * Departments every published year must list (each has dozens of employees in every fourth-quarter
 * snapshot; Storm Water has its own code from 2021). A published year missing one stops the run.
 */
export const CLT_CORE_DEPARTMENTS = [
  "ATTOR",
  "AVIA",
  "CATS",
  "CC&M",
  "CDOT",
  "CLTWT",
  "FIN",
  "FIRE",
  "GS",
  "H&NS",
  "HR",
  "I&T",
  "PLAN",
  "POL",
  "SW",
] as const;

/**
 * The calendar year: the table's Year is the calendar year (see the header), and the site files
 * each year under it.
 */
export const CLT_BASIS = { kind: "calendar" } as const;

/**
 * What the table includes and leaves out: the item's description and the table's own departments
 * and columns (read December 16, 2026).
 */
export const CLT_COVERAGE = {
  includes: [
    "The City of Charlotte's departments as the City's salary table lists them: Police, Fire, Charlotte Water, Aviation, the Charlotte Area Transit System, Solid Waste Services, Storm Water, Transportation, General Services and the City's other departments and offices.",
    "Every employee listed in each year's fourth-quarter snapshot, full- and part-time, regular and temporary, with department, division, job title, annual rate, full- or part-time and regular or temporary, as the City recorded them.",
  ],
  excludes: [
    "Wages actually paid: the table has each employee's annual rate, not regular, overtime or other pay.",
    "Parks and recreation: the table lists no parks or recreation department, though Census counts several hundred parks and recreation employees, most of them part-time, in Charlotte's city government.",
    "The Mayor and City Council members, who are listed only in 2020's snapshot.",
    "The first three quarters' snapshots of each year, and 2019's: the site reads one snapshot a year, the fourth quarter's.",
    "Names: the table has names, and they are never downloaded here.",
  ],
};

export const CLT_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in the City's salary table, so the site can't show how old the workforce is or how many are near retirement.",
  },
  {
    topic: "benefits" as const,
    text: "Benefits aren't in the table: health insurance, retirement contributions and other employer costs come on top of pay.",
  },
  {
    topic: "hours" as const,
    text: "The table has no hours: only whether each employee is full- or part-time.",
  },
  {
    topic: "demographics" as const,
    text: "The table doesn't say employees' sex, race or ethnicity.",
  },
  {
    topic: "other" as const,
    text: "The table has no wages paid (no regular, overtime or other pay), so Charlotte's wage and overtime figures can't be shown.",
  },
  {
    topic: "other" as const,
    text: "The table has no hire dates, so years of service can't be shown.",
  },
  {
    topic: "other" as const,
    text: "The table has no employee key, so someone listed twice would be counted twice.",
  },
];

export const CLT_DEFINITIONS = {
  headcount:
    "Employees are the rows of the City's salary table in each year's fourth-quarter snapshot, each counted once. The City adds a snapshot of its employees each quarter, labeled with the year and quarter, and doesn't say on what day it is drawn; the site reads the fourth quarter's, one a year. The table has no employee key, so each row counts as one employee.",
  salary:
    "Annual Rate is each employee's pay rate made yearly by the City. Salary figures are the annual rates of the employees the table marks full-time, regular or temporary; part-time employees' rates aren't in them, and a rate of zero is no rate.",
  wages:
    "The table publishes no wages paid: no regular, overtime or other pay. Charlotte's wage, overtime and other-pay figures are therefore not available, and are not zero.",
  tenure: "The table has no hire dates, so years of service are not available.",
};

/**
 * Employees / Census ASPEP's city government. Payroll year Y is set against Census's March of Y;
 * 2026, which Census hasn't surveyed yet, against March 2025. run.ts prints the ratios and stops if
 * the figures quoted here stop holding.
 */
export const CLT_ASPEP_BAND = {
  min: 0.78,
  max: 0.95,
  quoted: {
    year: 2024,
    census: 9_806,
    parks: 824,
    parksPartTime: 523,
    censusPolice: 2_882,
    tablePolice: 2_345,
    table: 8_302,
  },
  justification:
    "Census counts 824 parks and recreation employees in Charlotte's city government in March 2024, 523 of them part-time, and the City's salary table lists no parks or recreation department; without them the table's 8,302 employees in 2024 are 92 percent of Census's count. Census's police lines are also larger than the table's Police department (2,882 in March 2024 against 2,345), and neither the City nor Census says why. The rest of the City's departments line up with Census's functions: Charlotte Water and Storm Water with water and sewerage, Aviation with air transportation, the transit system with transit, Fire with fire protection. Census counts one March pay period; the table is the City's fourth-quarter snapshot, drawn in the last three months of the year. The ratio stays between 0.84 and 0.87 from 2020 to 2026.",
};

export const CLT_TERMS =
  "Licensed under the Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International License (the item's license on the City of Charlotte's open data site); credit: City of Charlotte, CoC Human Resources (the service's own credit). The license allows sharing and adapting with credit, for non-commercial purposes, under the same license. The City's Open Data Policy is a plain disclaimer, with no indemnity, venue or law clause (docs/data-terms.md, class A). Nothing was clicked or submitted: the table was read through the City's public query API, counted on the server by every column but the names.";
