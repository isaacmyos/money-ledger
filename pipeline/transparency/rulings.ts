// One rule per criterion, and every place where applying it changes a recorded value. Many people
// checked states in parallel and read the criteria differently; these rulings make all 51 places
// follow the same rule. Each ruling names the evidence it rules on (its check date and the value
// it expects to find), so a later re-check of that state is never overwritten: the normalizer
// reports the conflict instead.
import type { Value } from "../../schema/transparency-evidence.ts";

export type RuleId = "c2" | "c3" | "c4" | "c6" | "c10" | "c11" | "c12" | "volcker";

/** The rules in plain words, for the change log and the methods text. */
export const RULES: Readonly<Record<RuleId, string>> = {
  c2: "Yes means full bulk files or an API; partial means exporting one search at a time; no means PDF or on-screen only. An official page's own description of a full download counts.",
  c3: "Days from the end of the latest period the payment data covers to the check date, counted the same way everywhere. Where only a 'last updated' stamp or a stated update schedule was seen, its date is used and the value is flagged updated-stamp.",
  c4: "Count every fiscal year with payment data offered, including a partial current or first year.",
  c6: "Yes means the enacted budget is online as text: web pages, data, or a born-digital PDF, not only scanned images. Partial means only part of it, or only the proposal.",
  c10: "Yes means anyone can search, filter or group actual pay by job title, on the site or in a full download that includes job titles. Partial means pay data without that, or only pay ranges and schedules. No means no pay data is published.",
  c11: "Yes only when the latest filed single audit met its deadline and the next one isn't already overdue and unfiled, per the Federal Audit Clearinghouse.",
  c12: "A portal with datasets beyond spending counts. Yes if it is general-purpose (Socrata, CKAN, an ArcGIS Hub with tabular data) or the state has an open data law; partial if it is map/GIS only. A spending- or finance-only site doesn't count. A recorded search that found nothing is no.",
  volcker:
    "Where a direct check left criteria 13 to 16 unknown, the Volcker Alliance's FY2019 indicator fills the gap and counts at half weight.",
};

export interface Ruling {
  fips: string;
  criterion: number;
  /** The ruling read evidence checked on or before this date; a later re-check takes precedence. */
  checked: string;
  from: Value;
  to: Value;
  rule: RuleId;
  reason: string;
  /** Replaces the note when the old one no longer matches the value. */
  note?: string;
  url?: string;
}

/** The check date of the evidence these rulings were made on. */
export const RULED_CHECK_DATE = "2026-12-12";
const C = RULED_CHECK_DATE;

const r = (
  fips: string,
  criterion: number,
  from: Value,
  to: Value,
  rule: RuleId,
  reason: string,
  extra: Pick<Ruling, "note" | "url"> = {},
): Ruling => ({ fips, criterion, checked: C, from, to, rule, reason, ...extra });

const GIS_ONLY =
  "Its only non-spending portal is a map/GIS data hub, which is partial under the rule.";

export const RULINGS: readonly Ruling[] = [
  r(
    "05",
    2,
    "partial",
    "yes",
    "c2",
    "The Expenditures page offers a 'Download full expenditures data' button for the whole fiscal year, which the earlier note missed.",
    {
      url: "https://transparency.arkansas.gov/expenditures.php",
      note: "The Expenditures page has a 'Download full expenditures data' button that offers the fiscal year's expenditures as CSV or Excel, and the FAQ describes downloads from each page. We couldn't open the download itself.",
    },
  ),

  r("04", 4, 10, 11, "c4", "FY2017 to FY2026 bulk files plus FY2027 to date: 11 fiscal years."),
  r(
    "06",
    4,
    10,
    11,
    "c4",
    "FY2016-17 through FY2025-26 plus FY2026-27 in the report: 11 fiscal years.",
  ),
  r("16", 4, 7, 8, "c4", "FY2020 to FY2026 plus FY2027 to date: 8 fiscal years."),
  r(
    "36",
    4,
    14,
    15,
    "c4",
    "Payments since April 1, 2012, the start of New York's fiscal 2013, through fiscal 2027: 15 fiscal years. The note had counted calendar years.",
  ),
  r(
    "56",
    4,
    5,
    6,
    "c4",
    "Transactions from December 2021 (fiscal 2022) to December 2026 (fiscal 2027): 6 fiscal years, counting the partial first and current years.",
  ),

  r(
    "44",
    6,
    "partial",
    "yes",
    "c6",
    "The enacted budget act and the Budget as Enacted analysis are online as PDF documents. A text PDF counts as yes, as it does for the many states whose enacted budget is a PDF.",
  ),

  r(
    "01",
    10,
    "no",
    "partial",
    "c10",
    "A payroll-transactions report is published (searchable by payee and agency), so pay data exists without a job title search.",
  ),
  r(
    "12",
    10,
    "yes",
    "partial",
    "c10",
    "The State Positions view shows position counts and salary ranges by class title, not actual pay.",
    {
      note: "Transparency Florida's State Positions view lists each agency's authorized, filled and vacant positions by class title with pay plan and salary ranges; it shows ranges and counts, not actual pay by title.",
    },
  ),
  r("15", 10, "no", "partial", "c10", "Salary schedules by pay grade are published: partial."),
  r(
    "16",
    10,
    "yes",
    "partial",
    "c10",
    "An employee pay report is published, but whether it can be searched or grouped by job title was not confirmed.",
  ),
  r(
    "23",
    10,
    "no",
    "partial",
    "c10",
    "Employee compensation is published by name and agency, without a job title search: partial.",
  ),
  r(
    "27",
    10,
    "partial",
    "yes",
    "c10",
    "Full payroll files for FY2011 to FY2026 include job classification, so anyone can filter pay by title.",
  ),
  r(
    "32",
    10,
    "no",
    "partial",
    "c10",
    "Pay ranges by class and a workforce report with salary ranges are published: partial, the same as Nebraska's pay ranges.",
  ),
  r(
    "35",
    10,
    "yes",
    "partial",
    "c10",
    "Salaries are listed per employee within each agency with their classification, but there is no search, filter or total by classification.",
  ),
  r(
    "39",
    10,
    "yes",
    "partial",
    "c10",
    "Salaries are shown by agency or by employee; no job title search or grouping was found.",
  ),

  r(
    "02",
    12,
    "yes",
    "partial",
    "c12",
    "The cited checkbook is spending-only, which doesn't count. The state's Socrata site holds only finance datasets; the Alaska Geoportal is a GIS hub.",
    {
      url: "https://akgeoportal.alaska.gov/",
      note: "The Alaska Geoportal (gis.data.alaska.gov) is the state's map and GIS data hub. The state's Socrata site (stateofalaska.data.socrata.com) holds only finance datasets such as the checkbook, revenue and debt, which this criterion doesn't count; we haven't checked for an open data law.",
    },
  ),
  ...["04", "05", "12", "16", "20", "21", "23", "27", "31", "37", "44", "54"].map((fips) =>
    r(fips, 12, "yes", "partial", "c12", GIS_ONLY),
  ),
  r(
    "35",
    12,
    "yes",
    "unknown",
    "c12",
    "The cited Sunshine Portal is a finance transparency site, which doesn't count, and its act is a finance transparency law, not an open data law. Nothing else was checked.",
    {
      note: "The Sunshine Portal is a finance transparency site created by the Sunshine Portal Transparency Act (NMSA 10-16D-1 et seq.), and finance-only sites don't count here; we haven't checked for a general open data portal or open data law yet.",
    },
  ),
  ...["45", "46", "56"].map((fips) =>
    r(
      fips,
      12,
      "unknown",
      "no",
      "c12",
      "The note records a search that found no portal and no open data law or policy, the same evidence recorded as no for Louisiana, Mississippi, Nevada and Wisconsin.",
      // South Carolina's note names the Department of Administration's transparency page.
      fips === "45" ? { url: "https://www.admin.sc.gov/transparency" } : {},
    ),
  ),
  r(
    "49",
    12,
    "unknown",
    "partial",
    "c12",
    "The state's open data hub is the Utah Geospatial Resource Center's GIS hub: partial.",
    {
      url: "https://opendata.gis.utah.gov/",
      note: "The Utah Geospatial Resource Center runs the state's open data hub of map and GIS datasets (opendata.gis.utah.gov). The former general portal, opendata.utah.gov, says it has been decommissioned, and no open data law was verified.",
    },
  ),
  // QA states-a, Florida row: the warrant pages show payments into mid-November 2026, so the
  // nightly-update stamp the value was counted from isn't the data's date, and no page gives one.
  r(
    "12",
    3,
    1,
    "unknown",
    "c3",
    "The pages show payments into mid-November 2026 but give no date the data runs to, so the stamp isn't the data's date.",
    {
      note: "The home page says expenditure records are updated nightly, and the current-year warrant pages list payments into mid-November 2026, but no page gives the latest date the data covers; the Chief Financial Officer's separate contract system notes a data freeze for the move to the new accounting system (Florida PALM).",
    },
  ),
  // QA states-a and states-c: a portal we couldn't open can't be confirmed as general-purpose.
  r(
    "15",
    12,
    "yes",
    "unknown",
    "c12",
    "The portal didn't open, so its contents (general-purpose or finance only) aren't confirmed.",
    {
      note: "The State Data Office's site links to the state open data portal at opendata.hawaii.gov, which didn't open for us, so we couldn't confirm what it holds.",
    },
  ),
  r(
    "47",
    12,
    "yes",
    "unknown",
    "c12",
    "The portal didn't open, so its contents (general-purpose or finance only) aren't confirmed.",
    {
      note: "The Department of Finance and Administration's page says its budget, positions and debt datasets are on the state's open data portal (data.tn.gov), which didn't open for us, so we couldn't confirm it is a general open data portal.",
    },
  ),
];

/** Notes rewritten without a change of value: the evidence for the same value, now confirmed. */
export const NOTE_UPDATES: readonly Ruling[] = [
  r(
    "13",
    10,
    "yes",
    "yes",
    "c10",
    "Confirmed: Open Georgia's salary section has a Search by Title page.",
    {
      note: "Open Georgia publishes salary and travel reimbursement for executive branch personnel by name and title or functional area, and its Salaries & Travel section has a Search by Title page.",
    },
  ),
  r("34", 10, "yes", "yes", "c10", "Confirmed: the Payroll Explorer searches by title.", {
    note: "The Payroll Explorers let anyone search public employee pay by calendar year, name, agency or authority, title, bargaining unit, salary and overtime; the datasets are also downloadable and updated quarterly.",
  }),
  r("38", 10, "yes", "yes", "c10", "Confirmed: the dashboard has a Position Description filter.", {
    note: "The Employee Compensation dashboard (monthly payroll by agency and position, from PeopleSoft) has a Position Description filter, so published pay can be narrowed to a job title.",
  }),
];

/**
 * Criterion 3: the date each state's payment data runs to, read from its note. "stamp" marks a
 * date taken from a "last updated" stamp or a stated update schedule rather than from the data.
 */
export const CURRENCY: Readonly<Record<string, { asOf: string; basis: "data" | "stamp" }>> = {
  "01": { asOf: "2026-12-11", basis: "stamp" },
  "02": { asOf: "2026-11-30", basis: "data" },
  "04": { asOf: "2026-10-31", basis: "data" },
  "05": { asOf: "2026-12-11", basis: "stamp" },
  "06": { asOf: "2026-09-30", basis: "data" },
  "08": { asOf: "2026-12-03", basis: "data" },
  "09": { asOf: "2026-12-11", basis: "data" },
  "10": { asOf: "2026-11-30", basis: "data" },
  "11": { asOf: "2026-12-11", basis: "data" },
  "13": { asOf: "2025-06-30", basis: "data" },
  "16": { asOf: "2026-11-26", basis: "data" },
  "18": { asOf: "2026-12-08", basis: "stamp" },
  "19": { asOf: "2026-10-31", basis: "data" },
  "20": { asOf: "2026-06-30", basis: "data" },
  "21": { asOf: "2026-12-09", basis: "data" },
  "22": { asOf: "2026-12-08", basis: "data" },
  "23": { asOf: "2026-10-31", basis: "data" },
  "25": { asOf: "2026-12-07", basis: "data" },
  "26": { asOf: "2026-11-30", basis: "data" },
  "27": { asOf: "2026-12-11", basis: "stamp" },
  "28": { asOf: "2026-12-11", basis: "stamp" },
  "29": { asOf: "2026-12-10", basis: "data" },
  "31": { asOf: "2026-11-30", basis: "data" },
  "33": { asOf: "2026-08-31", basis: "data" },
  "34": { asOf: "2026-09-30", basis: "data" },
  "35": { asOf: "2026-10-31", basis: "data" },
  "37": { asOf: "2026-10-31", basis: "data" },
  "38": { asOf: "2026-08-31", basis: "data" },
  "40": { asOf: "2026-10-31", basis: "data" },
  "41": { asOf: "2026-06-30", basis: "data" },
  "42": { asOf: "2026-11-30", basis: "data" },
  "44": { asOf: "2025-06-30", basis: "data" },
  "45": { asOf: "2026-10-31", basis: "data" },
  "46": { asOf: "2026-12-09", basis: "data" },
  "47": { asOf: "2026-10-31", basis: "data" },
  "48": { asOf: "2026-12-09", basis: "data" },
  "50": { asOf: "2026-09-30", basis: "data" },
  "53": { asOf: "2026-10-31", basis: "data" },
  "54": { asOf: "2026-12-11", basis: "stamp" },
  "55": { asOf: "2026-11-19", basis: "data" },
  "56": { asOf: "2026-12-07", basis: "data" },
};

/** Criterion 3 entries that had measured from a different date than the rule uses. */
export const CURRENCY_FIXES: Readonly<Record<string, { note: string; reason: string }>> = {
  "48": {
    note: "The dashboard's last data load date is 12/10/2026, and FY2027 December payments appear with payment dates through 12/09/2026, 2 days before the check date.",
    reason: "Counted from the latest payment date shown (2026-12-09), not the data load date.",
  },
};
