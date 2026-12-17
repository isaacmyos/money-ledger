// Memphis's payroll: the City of Memphis's "COM Employee Titles and Salaries" (ArcGIS item
// 8407de8108474e1e987fc7c583fb1ad7, owner opmautomation_memegis, the Office of Performance
// Management's data.memphistn.gov), served as table 0 of COM_Employee_Salaries/FeatureServer on
// services2.arcgis.com. Read on December 16, 2026:
//
// - One table of 8,202 rows: Division_Name, Person_Name, Job_Title, Annual_Salary,
//   Hourly_or_Per_Event_Rate and Category. The item's snippet: "This dataset details City of
//   Memphis (COM) titles and salaries. Data is as of January 2025." Its data dictionary (a PDF
//   item, "Last updated on 11/19/2025"): "Data Provided By: Human Resources", "Source: Oracle
//   Fusion", "Update Frequency: Annual", "Data is exported from Oracle Fusion and updated
//   annually", each record is "A City of Memphis Employee", Annual Salary is "Annual salary in
//   dollars", Hourly or Per Event Rate is "Hourly rate", and Category is "Regular (full time) or
//   part time".
// - Category is "Regular" (6,846 rows, every one with an annual salary and no rate) or
//   "Part-Time" (1,356 rows, every one with an hourly or per-event rate and no salary). No wages
//   paid, overtime, hire dates, end dates, appointment type or employee number.
// - The table was loaded on September 30, 2025 (the item's creation and the layer's
//   dataLastEditDate, ten seconds apart) and its data haven't been edited since; the layer's later
//   lastEditDate (December 11, 2025) is a schema edit. The City keeps no earlier tables.
//
// Names are never downloaded. Every figure comes from outStatistics GET queries on the City's
// server: rows counted by division, job title, category, annual salary and hourly rate (one division
// at a time, each answer well under the service's 1,000-record limit), rows counted by division and
// by category with their salaries summed, and counts of distinct names and of names on more than
// one row (returnCountOnly: a number, never a name). A group of n rows is n employees with the same
// division, title, category and pay; nothing in it identifies a person. The table has no employee
// key, so each row counts as one employee.
//
// Robots (checked December 16, 2026, with the project's User-Agent): services2.arcgis.com answers
// /robots.txt with ArcGIS's own HTTP 403 "Invalid URL" (no robots.txt; RFC 9309 treats a 4xx as
// none; no CDN challenge), as Virginia Beach's and Sacramento's ArcGIS hosts do; www.arcgis.com and
// memegis.maps.arcgis.com serve "User-agent: *" with no Disallow. No group names our agent or any
// of Claude's. The item's access is public and the query endpoint answers directly: no login, form,
// banner, token or click-through stands in front of the data. Two seconds between requests.
//
// Terms (docs/data-terms.md, "Memphis", class A): no license on the item and no terms found on
// data.memphistn.gov or memphistn.gov.
import { arcgisQueryUrl } from "../../lib/arcgis.ts";

export const MEM = {
  code: "memphis",
  placeId: "4748000",
  name: "Memphis",
  publisher: "City of Memphis Division of Human Resources",
  layer:
    "https://services2.arcgis.com/saWmpKJIUAjyyNVc/arcgis/rest/services/COM_Employee_Salaries/FeatureServer/0",
  item: "8407de8108474e1e987fc7c583fb1ad7",
  itemUrl:
    "https://www.arcgis.com/sharing/rest/content/items/8407de8108474e1e987fc7c583fb1ad7?f=json",
  /** The data dictionary, a PDF item linked from the item's description. */
  dictionaryUrl:
    "https://memegis.maps.arcgis.com/sharing/rest/content/items/5476005a4a0c482687826d2a4495be8e/data",
  /** The service's maxRecordCount: a grouped answer this long may be cut short. */
  maxRecords: 1000,
  /** No crawl delay is published for the service; we keep two seconds between requests. */
  pauseMs: 2000,
  rawDir: "data/raw/payroll/memphis",
  itemSourceId: "payroll-memphis-item",
  dictionarySourceId: "payroll-memphis-dictionary",
  groupsSourceId: "payroll-memphis-groups",
  countsSourceId: "payroll-memphis-counts",
} as const;

const query = (params: Record<string, string>) => arcgisQueryUrl(MEM.layer, params);

/** Every column but the name (and the row number). */
export const GROUP_FIELDS = [
  "Division_Name",
  "Job_Title",
  "Category",
  "Annual_Salary",
  "Hourly_or_Per_Event_Rate",
] as const;

const COUNT = { statisticType: "count", onStatisticField: "ObjectId", outStatisticFieldName: "n" };

/** SQL string literal. */
export const sqlText = (s: string) => `'${s.replace(/'/g, "''")}'`;

/**
 * One division's rows, counted on the server by every column but the name. No name is requested or
 * returned.
 */
export const groupsUrl = (division: string) =>
  query({
    where: `Division_Name=${sqlText(division)}`,
    outStatistics: JSON.stringify([COUNT]),
    groupByFieldsForStatistics: GROUP_FIELDS.join(","),
    orderByFields: GROUP_FIELDS.join(","),
  });

/** Rows by one column, counted on the server, with the annual salaries summed. */
export const countsByUrl = (field: "Division_Name" | "Category") =>
  query({
    where: "1=1",
    outStatistics: JSON.stringify([
      COUNT,
      {
        statisticType: "sum",
        onStatisticField: "Annual_Salary",
        outStatisticFieldName: "salaries",
      },
    ]),
    groupByFieldsForStatistics: field,
    orderByFields: field,
  });

/** The table's row count. */
export const countUrl = query({ where: "1=1", returnCountOnly: "true" });

/** How many distinct names the table holds (a count only; no name is returned). */
export const namesUrl = query({
  where: "1=1",
  outFields: "Person_Name",
  returnDistinctValues: "true",
  returnCountOnly: "true",
});

/**
 * How many names are on more than one row, in the whole table, within one category or within one
 * division and job title (a count only: the server answers {"count": n}, and fetch.ts refuses any answer with features).
 */
export const repeatedNamesUrl = (
  category: "Regular" | "Part-Time" | null,
  within: "Division_Name,Job_Title" | null = null,
) =>
  query({
    where: category === null ? "1=1" : `Category=${sqlText(category)}`,
    outStatistics: JSON.stringify([COUNT]),
    groupByFieldsForStatistics: within === null ? "Person_Name" : `Person_Name,${within}`,
    having: "COUNT(ObjectId) > 1",
    returnCountOnly: "true",
  });

/** The table's own description: its fields and when its data were last edited. */
export const layerUrl = `${MEM.layer}?f=json`;

/** The table's two categories, in the dictionary's words "Regular (full time) or part time". */
export const MEM_CATEGORIES = { Regular: "full_time", "Part-Time": "part_time" } as const;

/**
 * The table is filed under the calendar year its data describe and were published in: the City
 * says the data are "as of January 2025", and loaded them on September 30, 2025. The City numbers
 * no years for it (one roster, replaced each year).
 */
export const MEM_BASIS = { kind: "calendar" } as const;

/**
 * The City's own words for the table (read December 16, 2026), which run.ts checks are still
 * there: the item's snippet dates the data, and the dictionary gives the update frequency.
 */
export const MEM_ROSTER = {
  asOf: "Data is as of January 2025",
  frequency: "Update Frequency: Annual",
} as const;

/**
 * What the table includes and leaves out. The includes are the item's snippet and data dictionary
 * (read December 16, 2026); the excludes are what its divisions and columns show.
 */
export const MEM_COVERAGE = {
  includes: [
    "The City of Memphis's 17 divisions in the Human Resources Division's table of titles and salaries, exported from the City's Oracle Fusion system: among them Police Services, Fire Services, Memphis Parks, Public Works, Solid Waste, Library Services, General Services, City Engineering, the Executive, Legislative and Judicial divisions and the City Court Clerk.",
    "Every employee the City lists, regular (full-time) and part-time alike, each with a division, job title and category, and an annual salary (regular) or an hourly or per-event rate (part-time), as the City says the data stood in January 2025.",
  ],
  excludes: [
    "Memphis Light, Gas and Water and the Memphis Area Transit Authority, which keep their own payrolls: neither is among the table's divisions, though Census counts their employees in the city government.",
    "Memphis-Shelby County Schools, a separate government.",
    "Wages actually paid: the table has no regular, overtime or other pay, only each employee's salary or rate.",
    "Earlier years: the City replaces the table each year and keeps no past rosters in it.",
    "Names: the table has names, and they are never downloaded here.",
  ],
};

export const MEM_GAPS = [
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
    text: "The table has no hours: part-time employees' hourly or per-event rates can't be made yearly.",
  },
  {
    topic: "demographics" as const,
    text: "The table doesn't say employees' sex, race or ethnicity.",
  },
  {
    topic: "other" as const,
    text: "The table has no wages paid (no regular, overtime or other pay), so Memphis's wage and overtime figures can't be shown.",
  },
  {
    topic: "other" as const,
    text: "The table has no hire dates, so years of service can't be shown.",
  },
  {
    topic: "other" as const,
    text: "The table is one roster, replaced each year, so the site can't show how the workforce changed from year to year.",
  },
];

export const MEM_DEFINITIONS = {
  headcount:
    "Employees are the rows of the City's COM Employee Titles and Salaries table, each counted once: the City's data dictionary says each record is \"A City of Memphis Employee\". The City says the data are as of January 2025 and published the table on September 30, 2025; it updates it once a year. Regular (full-time) and part-time employees are both counted. The table has no employee number, so someone listed twice is counted twice.",
  salary:
    "Salaries are the table's Annual Salary, \"Annual salary in dollars\", which every regular (full-time) employee has. Part-time employees have an hourly or per-event rate instead, which isn't made yearly, since the table doesn't say how many hours or events it is for.",
  wages:
    "The table publishes no wages paid: no regular, overtime or other pay. Memphis's wage, overtime and other-pay figures are therefore not available, and are not zero.",
  tenure: "The table has no hire dates, so years of service are not available.",
};

/**
 * Employees / Census ASPEP city-government employees. The table is compared with Census's March
 * 2025 survey, two months after the January 2025 the City dates its data to; run.ts prints the
 * ratio and stops if the figures quoted here stop holding.
 */
export const MEM_ASPEP_BAND = {
  min: 0.65,
  max: 0.8,
  quoted: {
    year: 2025,
    census: 11_308,
    utilities: 2_627,
    transit: 427,
    rest: 8_254,
    minShare: 0.267,
    maxShare: 0.284,
  },
  justification:
    "Census counts Memphis Light, Gas and Water, the City's electric, gas and water utility, and the Memphis Area Transit Authority in the city government: 2,627 employees in electric power, gas supply and water supply and 427 in transit in March 2025, of Census's 11,308. Both keep their own payrolls, and neither is among the 17 divisions of the City's table. Without them Census counted 8,254, about what the table lists, and they were 27 to 28 percent of Census's count every year from March 2014 to March 2025. The City dates the table to January 2025, two months before Census's March 2025 survey, its latest.",
};

export const MEM_TERMS =
  "Public record of the City of Memphis, published by its Office of Performance Management on data.memphistn.gov; no license is attached to the item, and no terms of use were found on data.memphistn.gov or memphistn.gov (docs/data-terms.md, class A). Nothing was clicked or submitted: the table was read through the City's public query API, counted on the server by every column but the names.";
