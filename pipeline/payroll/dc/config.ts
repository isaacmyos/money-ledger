// The District of Columbia's payroll: the DC Department of Human Resources' "DC Public Employee
// Salary" (ArcGIS item c9a03cab565b44849bcfc57e63fd3591, owner DCGISopendata, Open Data DC),
// served as table 35 ("DC Government Employee Salary") of the District's Government_Operations map
// service on maps2.dcgis.dc.gov. Read on December 15, 2026:
//
// - One table of 62,201 rows: FIRST_NAME, LAST_NAME, JOBTITLE ("Position Title"), DESCRSHORT
//   ("Agency", an acronym), GRADE, COMPRATE ("Compensation", text), HIREDATE_STRING ("Hire Date",
//   text, YYYY-MM-DD) and GVT_TYPE_OF_APPT ("Government Type of Appointment": the personnel
//   service and the appointment, "CS - Reg", "Ed - Temp" and so on). No employee ID, no wages
//   paid, no full- or part-time field, no end date.
// - The item's description: "This dataset includes public employee salary compensation
//   information found on the DCHR web application https://dchr.dc.gov/public-employee-salary-
//   information." That page says "Public Body Employee Information is updated quarterly", and the
//   search tool it links (dchr.dc.gov/publicbodyinfo) says "Last Updated 10/01/2026". The map
//   service gives the table no edit date of its own (no editingInfo), and the item's own
//   "modified" (September 26, 2024) is its metadata's, not the rows': the latest hire date in the
//   table is September 30, 2026, the end of the District's fiscal 2026 and of the quarter.
//
// Names are never downloaded. The map service doesn't page grouped statistics (resultOffset is
// ignored) and refuses window functions (queryAnalytic) and distinct counts of more than one
// field, so every figure comes from outStatistics GET queries: a row count grouped by every column
// but the names (agency, title, grade, rate, hire date and appointment), one agency at a time, and
// where an agency has a thousand groups or more (the service's maxRecordCount), one span of hire
// dates at a time, halved until each answer is complete (`fetch.ts`). A group of n rows is n
// employees with the same agency, title, grade, rate, hire date and appointment; nothing in it
// identifies a person, and the table has no person key, so each row counts as one employee.
//
// Robots (checked December 15, 2026, with the project's User-Agent): maps2.dcgis.dc.gov answers
// /robots.txt with HTTP 404 (no robots.txt; RFC 9309 allows), www.arcgis.com serves "User-agent: *"
// with no Disallow, and dchr.dc.gov's robots.txt has one "*" group that disallows Drupal's admin,
// search, login and core paths only. No group names our agent or any of Claude's. The query
// endpoint answers directly: no login, form, banner, token or click-through stands in front of the
// data. Two seconds between requests.
//
// Terms (docs/data-terms.md, "District of Columbia", class A): the item's license is Creative
// Commons Attribution 4.0 International, credit "Department of Human Resources" (the item's
// accessInformation); dc.gov's terms for District data bind by use but ask only lawful use, with no
// indemnity, venue or law clause.
import { arcgisQueryUrl } from "../../lib/arcgis.ts";

export const DC = {
  code: "dc",
  placeId: "11",
  name: "District of Columbia",
  publisher: "DC Department of Human Resources",
  layer:
    "https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Government_Operations/MapServer/35",
  /** The District's own list of its agencies (acronym, name, budget code). */
  agencyTable:
    "https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Government_Operations/MapServer/6",
  item: "c9a03cab565b44849bcfc57e63fd3591",
  itemUrl:
    "https://www.arcgis.com/sharing/rest/content/items/c9a03cab565b44849bcfc57e63fd3591?f=json",
  /** DCHR's page for the data: "Public Body Employee Information is updated quarterly." */
  dchrPage: "https://dchr.dc.gov/public-employee-salary-information",
  /** DCHR's search tool for the same data: "Last Updated 10/01/2026". */
  dchrTool: "https://dchr.dc.gov/publicbodyinfo",
  /** The service's maxRecordCount: a grouped answer this long may be cut short. */
  maxRecords: 1000,
  /** No crawl delay is published for the service; we keep two seconds between requests. */
  pauseMs: 2000,
  rawDir: "data/raw/payroll/dc",
  itemSourceId: "payroll-dc-item",
  dchrSourceId: "payroll-dc-dchr",
  groupsSourceId: "payroll-dc-groups",
  countsSourceId: "payroll-dc-counts",
  agenciesSourceId: "payroll-dc-agencies",
} as const;

const query = (layer: string, params: Record<string, string>) => arcgisQueryUrl(layer, params);

/** Every column but the names (and the row number). */
export const GROUP_FIELDS = [
  "DESCRSHORT",
  "JOBTITLE",
  "GRADE",
  "COMPRATE",
  "HIREDATE_STRING",
  "GVT_TYPE_OF_APPT",
] as const;

const COUNT = JSON.stringify([
  { statisticType: "count", onStatisticField: "OBJECTID", outStatisticFieldName: "n" },
]);

/** SQL string literal. */
export const sqlText = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** A span of hire dates, [from, to), as ISO dates. */
export interface Span {
  from: string;
  to: string;
}
/** Wider than every hire date the table can hold. */
export const ALL_DATES: Span = { from: "1900-01-01", to: "2100-01-01" };

export function groupsWhere(agency: string, span: Span | null): string {
  const a = `DESCRSHORT=${sqlText(agency)}`;
  return span === null
    ? a
    : `${a} AND HIREDATE_STRING>=${sqlText(span.from)} AND HIREDATE_STRING<${sqlText(span.to)}`;
}

/**
 * One agency's rows (or those hired in one span), counted on the server by every column but the
 * names. No name is requested or returned.
 */
export const groupsUrl = (agency: string, span: Span | null) =>
  query(DC.layer, {
    where: groupsWhere(agency, span),
    outStatistics: COUNT,
    groupByFieldsForStatistics: GROUP_FIELDS.join(","),
    orderByFields: GROUP_FIELDS.join(","),
  });

/** The table's row count. */
export const countUrl = query(DC.layer, { where: "1=1", returnCountOnly: "true" });

/** Rows by one column, counted on the server. */
export const countsByUrl = (field: "DESCRSHORT" | "GVT_TYPE_OF_APPT") =>
  query(DC.layer, {
    where: "1=1",
    outStatistics: COUNT,
    groupByFieldsForStatistics: field,
    orderByFields: field,
  });

/** The table's own description: its fields. */
export const layerUrl = `${DC.layer}?f=json`;

/** The District's agency list: acronyms, names and budget codes (no people). */
export const agencyTableUrl = query(DC.agencyTable, {
  where: "1=1",
  outFields: "ACRONYM,AGENCY_DISPLAY_NAME,BUDGETCODE,TYPE",
  orderByFields: "OBJECTID",
  returnGeometry: "false",
});

/**
 * Agency codes the table writes differently from the District's agency list (agencyTableUrl), each
 * to the list's acronym (or, for "GN0", its budget code), and why. Every other code is matched to
 * the list's acronym as written; a code the list doesn't have keeps the table's own code as its
 * name (run.ts lists them in the notes).
 */
export const DC_AGENCY_ALIASES: Readonly<
  Record<string, { acronym?: string; budgetCode?: string; why: string }>
> = {
  "OSSE DOT": { acronym: "OSSE-DOT", why: "the same acronym with a hyphen" },
  Council: { acronym: "DCCOUNCIL", why: "the list's Council of the District of Columbia" },
  DCOA: {
    acronym: "DACL",
    why: "the Department of Aging and Community Living, formerly the DC Office on Aging",
  },
  EMA: { acronym: "HSEMA", why: "the Homeland Security and Emergency Management Agency" },
  "PS&J": { acronym: "DMPSJ", why: "the Deputy Mayor for Public Safety and Justice" },
  DCA: { acronym: "ODCA", why: "the Office of the DC Auditor; its titles are auditors'" },
  OOC: { acronym: "OFC", why: "the Office of the Ombudsperson for Children; a title names OFC" },
  HG: {
    acronym: "DMHHS",
    why: "budget code HG0; its titles include the Deputy Mayor for Health and Human Services",
  },
  GN0: { budgetCode: "GN0", why: "the list's budget code GN0, Non-Public Tuition" },
};

/**
 * The list is filed under the calendar year of DCHR's last update. DCHR numbers no years for it
 * (one roster, replaced each quarter); the calendar year names the count plainly, where the
 * District's fiscal year (October to September) would file an October 1 update under the next one.
 */
export const DC_BASIS = { kind: "calendar" } as const;

/**
 * DCHR's own words for the list (read December 15, 2026): "Public Body Employee Information is
 * updated quarterly" (dchrPage), and "Last Updated 10/01/2026" (dchrTool). run.ts stops if either
 * changes.
 */
export const DC_ROSTER = { cadence: "quarterly", updated: "2026-10-01" } as const;

/**
 * What the table includes and leaves out. The includes are the item's description, DCHR's page and
 * the table's own agencies and columns (read December 15, 2026); the excludes are what its
 * agencies and columns show.
 */
export const DC_COVERAGE = {
  includes: [
    "The District government's agencies on the DC Department of Human Resources' Public Body Employee Information list: the Mayor's agencies, DC Public Schools, the University of the District of Columbia, the Office of the Chief Financial Officer, the Council, the Office of the Attorney General, the Board of Elections and the District's boards and commissions, 88 agency codes in all.",
    "Every appointment on the list, regular, term, temporary and acting, each with its agency, position title, grade, pay rate, hire date and type of appointment, as the table stood when read.",
  ],
  excludes: [
    "The Washington Metropolitan Area Transit Authority and DC Water, which keep their own payrolls: neither is among the table's agencies, though Census counts both in the District's government.",
    "Wages actually paid: the table has no regular, overtime or other pay, only each appointment's pay rate.",
    "Earlier lists: DCHR updates the table each quarter and keeps no past lists in it.",
    "Names: the table has names, and they are never downloaded here.",
  ],
};

export const DC_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in DCHR's table, so the site can't show how old the workforce is or how many are near retirement.",
  },
  {
    topic: "benefits" as const,
    text: "Benefits aren't in the table: health insurance, retirement contributions and other employer costs come on top of pay.",
  },
  {
    topic: "hours" as const,
    text: "The table has no hours and no full- or part-time field.",
  },
  {
    topic: "demographics" as const,
    text: "The table doesn't say employees' sex, race or ethnicity.",
  },
  {
    topic: "other" as const,
    text: "The table has no wages paid (no regular, overtime or other pay), so the District's wage and overtime figures can't be shown.",
  },
  {
    topic: "other" as const,
    text: "The table has no employee key, so someone with two appointments is counted twice.",
  },
  {
    topic: "other" as const,
    text: "The table is one list, updated each quarter, so the site can't show how the workforce changed from year to year.",
  },
];

export const DC_DEFINITIONS = {
  headcount:
    "Employees are the rows of DCHR's DC Public Employee Salary table as read on December 15, 2026, each counted once: one row is one employee's appointment, regular, term, temporary or acting. DCHR updates the list each quarter and last updated it on October 1, 2026. The table has no employee key, so someone with two appointments (a teacher who also teaches summer school) is counted twice.",
  salary:
    "The table's Compensation is each appointment's pay rate: a yearly rate for most, an hourly rate for wage-grade, substitute, seasonal and other hourly appointments, and a rate by the credit or class hour for the University's adjunct faculty. The table has no full- or part-time field, so the salary figures here are the yearly rates of every appointment paid one, full-time or not; hourly rates aren't made yearly, since nothing says how many hours they are for.",
  wages:
    "The table publishes no wages paid: no regular, overtime or other pay. The District's wage, overtime and other-pay figures are therefore not available, and are not zero.",
  tenure:
    "Years of service count from the table's Hire Date to October 1, 2026, the list's last update. DCHR doesn't say whether someone who left and came back counts from the first hire or the latest.",
};

/**
 * Employees / Census ASPEP's District government (state and local government; the District has
 * no separate state government in Census's survey). The table is compared with Census's latest
 * survey (March 2025); run.ts prints the ratio and stops if the figures quoted here stop holding.
 */
export const DC_ASPEP_BAND = {
  min: 1.05,
  max: 1.3,
  quoted: {
    year: 2025,
    census: 53_627,
    transit: 12_236,
    water: 1_145,
    own: 40_246,
    k12: 11_403,
    temporary: 6_022,
    term: 3_626,
    dcpsRegular: 17_277,
    rest: 37_675,
    restCensus: 27_927,
  },
  justification:
    "Two differences pull the ratio in opposite directions. Census counts the Washington Metropolitan Area Transit Authority (12,236 transit employees in March 2025) and DC Water (1,145 in water supply and sewerage) in the District's government, and neither is in DCHR's table: without them Census counted 40,246. The table, for its part, lists every appointment on DCHR's quarterly list, with no employee key: 6,022 temporary appointments (substitute teachers, summer-school and afterschool staff, adjunct faculty, student workers, seasonal recreation staff, election workers), most paid by the hour or the course and many not at work in a March pay period, and a second appointment counts as a second employee. Those explain part of the gap, not all of it: DC Public Schools' 17,277 regular appointments are 1.52 times Census's 11,403 elementary and secondary employees, and the other agencies' 37,675 regular, term and acting appointments outside the University are 1.35 times Census's 27,927 for the rest of the government without transit and water. Neither DCHR nor Census says why. There is one list and no later Census survey than March 2025, so the band is set around this one comparison, wide enough for the seasonal temporary staff a quarterly list can add or drop.",
};

export const DC_TERMS =
  "Licensed under the Creative Commons Attribution 4.0 International License (the item's license on Open Data DC); credit: DC Department of Human Resources. The District's terms of use for its data (dc.gov, \"Terms and Conditions of Use for District Data\") bind by use but ask only lawful use, with no indemnity, venue or law clause (docs/data-terms.md, class A). Nothing was clicked or submitted: the table was read through the District's public query API, counted by every column but the names.";
