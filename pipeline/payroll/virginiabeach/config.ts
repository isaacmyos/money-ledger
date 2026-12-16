// Virginia Beach's payroll: the City of Virginia Beach's Human Resources Department publishes
// "Employee_Salaries" (ArcGIS item 33c808ff26ed445c88de2b3f1fc4929e, owner VBCGIS_OrgAcct1, snippet
// "This dataset provides the pay information for each City employee by their classification
// title") through data.virginiabeach.gov: one table, Employee_Salaries/FeatureServer/0 on
// services2.arcgis.com. Read on December 15, 2026:
//
// - One snapshot of 7,709 rows: Department (the department's name), Supervisory_Organization,
//   Position_ID, Position_Title, FLSA_Exempt, Initial_Hire_Date, Date_in_Title and Base_Pay, all
//   text. No names. The item's data dictionary: Position ID is the "tracking number used to
//   reference each unique position within the City"; Initial Hire Date is "the date that the
//   employee first began employment with the City"; Base Pay is "the annual salary of the
//   full-time employee or the hourly/biweekly rate of the part-time employees"; "Frequency of
//   dataset update: Monthly". FLSA_Exempt is empty on every row.
// - No wages paid, overtime, hours, end dates, full- or part-time field (Base Pay's form stands
//   in, as the City's own dictionary describes it) or appointment type. The table's data were
//   last edited on December 14, 2026 (the layer's lastEditDate); the City doesn't say what day
//   its roster is drawn on, and keeps no earlier snapshots in the table.
//
// Position_ID is never downloaded: every row is fetched with the other columns only, and the
// number of distinct position numbers comes back as a count. Nothing else in the table identifies
// a person.
//
// Robots (checked December 15, 2026, with the project's User-Agent): services2.arcgis.com answers
// /robots.txt with ArcGIS's own HTTP 403 "Invalid URL" (no robots.txt; RFC 9309 treats a 4xx as
// none; no CDN challenge), as Sacramento's and Louisville's ArcGIS hosts do; www.arcgis.com serves
// "User-agent: *" with no Disallow. No group names our agent or any of Claude's. The item's access
// is public and the query endpoint answers directly: no login, form, banner, token or click-through
// stands in front of the data. Two seconds between requests.
//
// Terms (docs/data-terms.md, "Virginia Beach", C, accepted; docs/agents/payroll-triage.md, "Owner
// decisions (December 14, 2026)"): the item's use constraints say "By using data made available
// through this site the user agrees to all the conditions", disclaim all warranties, say the data
// are used at one's own risk, and require applications using the data to show a set disclaimer.
// These terms bind by use; there is no click gate. The site's owner accepted the City's open-data
// terms on December 14, 2026.
import { arcgisQueryUrl } from "../../lib/arcgis.ts";

export const VB = {
  code: "virginiabeach",
  placeId: "5182000",
  name: "Virginia Beach",
  publisher: "City of Virginia Beach Human Resources Department",
  layer:
    "https://services2.arcgis.com/CyVvlIiUfRBmMQuu/arcgis/rest/services/Employee_Salaries/FeatureServer/0",
  item: "33c808ff26ed445c88de2b3f1fc4929e",
  itemUrl:
    "https://www.arcgis.com/sharing/rest/content/items/33c808ff26ed445c88de2b3f1fc4929e?f=json",
  /** The layer's maxRecordCount: rows a page. */
  pageSize: 1000,
  /** No crawl delay is published for the service; we keep two seconds between requests. */
  pauseMs: 2000,
  rawDir: "data/raw/payroll/virginiabeach",
  itemSourceId: "payroll-virginiabeach-item",
  layerSourceId: "payroll-virginiabeach-layer",
  rowsSourceId: "payroll-virginiabeach-rows",
  countsSourceId: "payroll-virginiabeach-counts",
  departmentsSourceId: "payroll-virginiabeach-departments",
} as const;

const query = (params: Record<string, string>) => arcgisQueryUrl(VB.layer, params);

/** Every column but Position_ID (and the row number). */
export const ROW_FIELDS = [
  "Department",
  "Supervisory_Organization",
  "Position_Title",
  "FLSA_Exempt",
  "Initial_Hire_Date",
  "Date_in_Title",
  "Base_Pay",
] as const;

/** One page of rows in the table's own order, without Position_ID. */
export const rowsParams = (page: number): Record<string, string> => ({
  where: "1=1",
  outFields: ROW_FIELDS.join(","),
  orderByFields: "OBJECTID",
  returnGeometry: "false",
  resultOffset: String(page * VB.pageSize),
  resultRecordCount: String(VB.pageSize),
});
export const rowsUrl = (page: number) => query(rowsParams(page));

/** The table's row count. */
export const countUrl = query({ where: "1=1", returnCountOnly: "true" });

/** How many distinct position numbers the table holds (a count only; no number is returned). */
export const positionsUrl = query({
  where: "1=1",
  outFields: "Position_ID",
  returnDistinctValues: "true",
  returnCountOnly: "true",
});

/** Rows by department, counted on the server. */
export const departmentsUrl = query({
  where: "1=1",
  outStatistics: JSON.stringify([
    { statisticType: "count", onStatisticField: "OBJECTID", outStatisticFieldName: "n" },
  ]),
  groupByFieldsForStatistics: "Department",
  orderByFields: "Department",
});

/** The layer's own description: its fields and when its data were last edited. */
export const layerUrl = `${VB.layer}?f=json`;

/**
 * Base Pay's three forms, by size (run.ts stops on a value between the ranges). The City's
 * dictionary: "the annual salary of the full-time employee or the hourly/biweekly rate of the
 * part-time employees". On December 15, 2026 hourly rates ran from $16.08 to $75.21 and biweekly
 * rates from $1,076.93 to $17,077.60; no row held an annual salary.
 */
export const VB_PAY_FORMS = {
  hourlyMax: 200,
  biweeklyMin: 400,
  biweeklyMax: 25_000,
} as const;

/**
 * The year a snapshot is filed under: the calendar year of the table's last edit. The City numbers
 * no years for this table (it is one roster, replaced monthly); the calendar year names the count
 * plainly.
 */
export const VB_BASIS = { kind: "calendar" } as const;

/**
 * What the table includes and leaves out. The includes are the item's description and data
 * dictionary (read December 15, 2026); the excludes are what its departments and columns show.
 */
export const VB_COVERAGE = {
  includes: [
    "The City of Virginia Beach's departments, the offices of the Sheriff, the Commonwealth's Attorney, the City Treasurer, the Commissioner of the Revenue and the Clerk of the Circuit Court, the Convention and Visitors Bureau and the Virginia Aquarium: the Human Resources Department's table of employee salaries.",
    "Every position the City lists with its holder, full-time and part-time alike, each with its department, supervisory organization, job title, date of first hire with the City and base pay rate, as the table stood when read.",
  ],
  excludes: [
    "Virginia Beach City Public Schools, which has its own payroll: none of the table's 39 departments is the school system, though Census counts its employees in the city government.",
    "Wages actually paid: the table has no regular, overtime or other pay, only each position's base pay rate.",
    "Earlier years: the City replaces the table each month and keeps no past rosters in it.",
    "Board of Equalization members, contingent workers and other rows with a base pay of zero, which carry no City pay rate.",
    "Names and position numbers: the table has no names, and its position numbers are never read here.",
  ],
};

export const VB_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in the City's table, so the site can't show how old the workforce is or how many are near retirement.",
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
    text: "The table has no wages paid (no regular, overtime or other pay), so Virginia Beach's wage and overtime figures can't be shown.",
  },
  {
    topic: "other" as const,
    text: "The table gives each position's base pay as an hourly or a biweekly rate, but nothing says which positions are full-time, so full-time salaries can't be told apart and no pay figures are shown.",
  },
  {
    topic: "other" as const,
    text: "The table is one roster, replaced each month, so the site can't show how the workforce changed from year to year.",
  },
];

export const VB_DEFINITIONS = {
  headcount:
    "Employees are the rows of the City's Employee_Salaries table as read on December 15, 2026, each counted once: one row is one position and its holder. The City updates the table monthly and doesn't say on what day its roster is drawn (its latest hire date is November 30, 2026). Full-time and part-time employees are both counted; rows with a base pay of zero (Board of Equalization members, contingent workers and a few others) are left out.",
  salary:
    "The table's Base Pay is each position's pay rate: the City's dictionary calls it \"the annual salary of the full-time employee or the hourly/biweekly rate of the part-time employees\", but the table holds no annual salaries, only hourly rates and biweekly ones, and has no full- or part-time field. Hourly and biweekly rates split by pay practice, not by schedule (police officers are paid by the hour, firefighters past recruit by the pay period), so full-time salaries can't be told apart and no salary figure is shown.",
  wages:
    "The table publishes no wages paid: no regular, overtime or other pay. Virginia Beach's wage, overtime and other-pay figures are therefore not available, and are not zero.",
  tenure:
    'Years of service count from the Initial Hire Date, "the date that the employee first began employment with the City", to the table\'s latest update; someone who left and came back counts from the first hire.',
};

/**
 * Employees / Census ASPEP city-government employees. The table is compared with Census's latest
 * survey (March 2025); run.ts prints the ratio and stops if the figures quoted here stop holding.
 */
export const VB_ASPEP_BAND = {
  min: 0.34,
  max: 0.44,
  justification:
    "Census counts Virginia Beach City Public Schools as part of the city government: 12,182 of its 19,630 employees in March 2025 work in elementary and secondary education, and the school system runs its own payroll, outside the City's table. Without the schools, Census's count was 36 to 40 percent of its total each year from March 2019 to March 2025, and the table, which lists part-time employees as Census does, comes close to that count. There is no later Census survey than March 2025, so the comparison spans the 21 months to the table's update.",
};

export const VB_TERMS =
  "Public record published by the City of Virginia Beach (Human Resources Department) through data.virginiabeach.gov; no license is attached. The item's use constraints say: \"By using data made available through this site the user agrees to all the conditions stated in the following paragraphs, as well as the terms and conditions described in the 'Terms of Use' on the 'About this Site' page.\" They disclaim any warranty, say the data are used at one's own risk, and require applications using the data to show this disclaimer: \"The data made available here has been modified for use from its original source, which is the City of Virginia Beach. Neither the City of Virginia Beach nor the Office of the Chief Information Officer (CIO) makes any claims as to the completeness, timeliness, accuracy or content of any data contained in this application; makes any representation of any kind, including, but not limited to, warranty of the accuracy or fitness for a particular use; nor are any such warranties to be implied or inferred with respect to the information or data furnished herein. The data is subject to change as modifications and updates are complete. It is understood that the information contained in the web feed is being used at one's own risk.\" These terms bind by use; they were accepted by the site owner on December 14, 2026 (docs/agents/payroll-triage.md, \"Owner decisions\"; docs/data-terms.md). Nothing was clicked or submitted: the table was read through the public query API, without its position numbers.";
