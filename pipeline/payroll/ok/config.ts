// Oklahoma's payroll: the Office of Management and Enterprise Services (OMES) publishes the State's
// payroll on data.ok.gov, Oklahoma's CKAN portal: one dataset a year ("State of Oklahoma Payroll -
// 2010" to "- 2020", then "State of Oklahoma Payroll - Fiscal Year 2021" onward), each holding CSV
// files of pay lines, one file a calendar quarter to fiscal 2021 and one a month from fiscal 2022.
// Every file is also loaded into the portal's DataStore, which the CKAN Action API can sum with SQL.
//
// Read on December 15, 2026, from the datasets' metadata (CKAN package_search) and the DataStore:
// - Columns: report date (the month the line is reported in), agency number and name, the
//   employee's last name, first initial and middle initial, hours, amount, check date, account and
//   account description, update date. No employee ID, job title, pay rate, hire date, schedule or
//   appointment type. The account says the kind of pay (511110 "Sals-Regular Pay", 511270 "Overtime
//   Wages", 511210 "Longevity Pay-State Employees" and so on).
// - The datasets' description: "The payroll data represents the amount paid to an employee during
//   the reported time period. In addition to regular pay, these amounts may include other pay types
//   such as overtime, longevity, shift differential or terminal pay. This amount does not include
//   any state share costs associated with the payroll i.e. FICA, state share retirement, etc. This
//   amount may vary from an employee's 'salary' due to pay adjustments or pay period timing."
// - The files list state agencies, the Legislature, the courts, the public universities and
//   colleges (the University of Oklahoma, Oklahoma State University and the regional universities
//   and community colleges) and authorities such as the Grand River Dam Authority and the Turnpike
//   Authority, each under its own agency number.
//
// Route: the CKAN Action API's datastore_search_sql, on the reviewed allowlist (docs/operations.md,
// pipeline/lib/fetch/robots.ts API_EXEMPTIONS). data.ok.gov's robots.txt (read December 15, 2026) has
// "User-agent: *" groups that disallow /api/ (the platform default the allowlist ruling covers)
// and set "Crawl-delay: 10", which we keep (OK.pauseMs); no group names EveryTaxDollarBot or any of
// Claude's agents. Nothing gates the API: no login, form, banner or terms to click. Names are never
// downloaded: every query sums on the portal, and the person key is a salted hash the portal
// computes from the name (fetch.ts), with the salt made up for each fetch and never stored.
//
// Terms: data.ok.gov lists the payroll datasets for 2010 to fiscal 2024 as "Creative Commons
// Attribution" (license_id cc-by); fiscal 2025 to 2027 list no license. oklahoma.gov's policies are
// disclaimers (class A in docs/data-terms.md).

import type { PayKind } from "../lib/types.ts";
import { lastOf } from "../../../shared/must.ts";

export const OK = {
  code: "ok",
  placeId: "40",
  name: "Oklahoma",
  publisher: "Oklahoma Office of Management and Enterprise Services",
  portal: "https://data.ok.gov",
  page: "https://data.ok.gov/dataset/state-of-oklahoma-payroll-fiscal-year-2026",
  rawDir: "data/raw/payroll/ok",
  /** robots.txt's Crawl-delay for "*" is 10 seconds; every query waits that long. */
  pauseMs: 10_000,
  /** The DataStore returns at most 32,000 rows a query; the person lists are read in pages. */
  pageRows: 32_000,
  sourceId: (fy: number) => `payroll-ok-fy${fy}`,
  pageSourceId: "payroll-ok-page",
} as const;

/** Column names of each file layout, as the DataStore has them. */
export const OK_LAYOUTS = {
  /** 2014 and the first half of 2015: words, first initial under "First Name". */
  words: {
    report: "Report Date",
    agency: "Agency Number",
    agencyName: "Agency Name",
    last: "Last Name",
    first: "First Name",
    middle: "Middle Initial",
    amount: "Amount",
    account: "Account",
    accountName: "Account Description",
  },
  /** The first half of 2015, with two spaces in "Agency  Number". */
  words2: {
    report: "Report Date",
    agency: "Agency  Number",
    agencyName: "Agency Name",
    last: "Last Name",
    first: "First Name",
    middle: "Middle Initial",
    amount: "Amount",
    account: "Account",
    accountName: "Account Description",
  },
  /** From the fourth quarter of 2015. */
  upper: {
    report: "REPORT_DATE",
    agency: "AGENCY_NUMBER",
    agencyName: "AGENCY_NAME",
    last: "LAST_NAME",
    first: "FIRST_INITIAL",
    middle: "MIDDLE_INITIAL",
    amount: "AMOUNT",
    account: "ACCOUNT",
    accountName: "ACCOUNT_DESCRIPTION",
  },
} as const;
export type OkLayout = keyof typeof OK_LAYOUTS;

/** One DataStore table (one CSV file) and the report months read from it, as written. */
export interface OkTable {
  id: string;
  /** The CKAN dataset (package) it belongs to. */
  dataset: string;
  /** The resource's name on data.ok.gov. */
  file: string;
  layout: OkLayout;
  /** Report dates read from this table, in month order, exactly as the file writes them. */
  months: string[];
}

/** One fiscal year (July to June): its tables, in month order, twelve months in all. */
export interface OkYear {
  fy: number;
  tables: OkTable[];
  /**
   * "publish": built and published. "scope": complete (it passes every check, and its person list
   * is read and summed), but held back because the files listed more university staff then (see
   * OK_SCOPE_BREAK). "check": read only to confirm why it is held back.
   */
  status: "publish" | "scope" | "check";
}

const q = (
  id: string,
  dataset: string,
  file: string,
  layout: OkLayout,
  months: string[],
): OkTable => ({ id, dataset, file, layout, months });
const m1 = (id: string, fy: number, file: string, month: string): OkTable =>
  q(id, `state-of-oklahoma-payroll-fiscal-year-${fy}`, file, "upper", [month]);
const cal = (y: number) => `state-of-oklahoma-payroll-${y}`;
const trio = (a: string, b: string, c: string) => [a, b, c];

/**
 * The fiscal years read. Fiscal 2015 to 2021 come from the calendar-year datasets' quarterly
 * files, by report month (the fiscal 2021 dataset's first two files are the same as calendar
 * 2020's last two, with the same lines). The first quarter of 2015's file also holds April and
 * May, the same lines as the second quarter's file; only January to March are read from it.
 * Fiscal 2016 is missing July to September 2015 (that quarter's file isn't in the DataStore) and
 * fiscal 2022's monthly files overlap and lack June 2022, so neither is read (OK_HELD_BACK).
 */
export const OK_YEARS: readonly OkYear[] = [
  {
    fy: 2015,
    status: "scope",
    tables: [
      q(
        "98770185-76e9-492e-8e4a-1e72291c9e2f",
        cal(2014),
        "Data - State of Oklahoma Payroll Q3 2014",
        "words",
        ["07/31/2014 12:00:00 AM", "08/31/2014 12:00:00 AM", "09/30/2014 12:00:00 AM"],
      ),
      q(
        "be0b1deb-d7cd-4a83-8ce4-47fa02ae79e9",
        cal(2014),
        "Data - State of Oklahoma Payroll  Q4 2014",
        "words",
        trio("31-Oct-14", "30-Nov-14", "31-Dec-14"),
      ),
      q(
        "b88b2198-a7a2-4944-8ddc-13d37ff12b49",
        cal(2015),
        "Data - State of Oklahoma Payroll - Q1 2015",
        "words2",
        trio("31-Jan-15", "28-Feb-15", "31-Mar-15"),
      ),
      q(
        "a3e2dde8-d96d-4db8-a9f5-a166e1f11e2e",
        cal(2015),
        "Data - State of Oklahoma Payroll - Q2 2015",
        "words2",
        trio("30-Apr-15", "31-May-15", "30-Jun-15"),
      ),
    ],
  },
  {
    fy: 2017,
    status: "check",
    tables: [
      q(
        "77e5ba61-5a96-446f-9ecb-c88dff225cbb",
        cal(2016),
        "Data - State of Oklahoma Payroll - Q3 2016",
        "upper",
        trio("31-Jul-16", "31-Aug-16", "30-Sep-16"),
      ),
      q(
        "ff607231-4146-4c27-a1ef-71a570c7670a",
        cal(2016),
        "Data - State of Oklahoma Payroll - Q4 2016",
        "upper",
        trio("31-Oct-16", "30-Nov-16", "31-Dec-16"),
      ),
      q(
        "0662fcf1-2490-4cdc-b4e3-577a8d633ef0",
        cal(2017),
        "Data - State of Oklahoma Payroll - Q1 2017",
        "upper",
        trio("31-Jan-17", "28-Feb-17", "31-Mar-17"),
      ),
      q(
        "84328719-e0ae-4789-a476-a74bc15d5cd7",
        cal(2017),
        "Data - State of Oklahoma Payroll - Q2 2017",
        "upper",
        trio("30-Apr-17", "31-May-17", "30-Jun-17"),
      ),
    ],
  },
  {
    fy: 2018,
    status: "scope",
    tables: [
      q(
        "c9cb06b1-b3d4-4864-887b-1c1d7182badc",
        cal(2017),
        "Data - State of Oklahoma Payroll - Q3 2017",
        "upper",
        trio("31-Jul-17", "31-Aug-17", "30-Sep-17"),
      ),
      q(
        "e17b1373-89d0-4611-ae12-a3557b4f98e4",
        cal(2017),
        "Data - State of Oklahoma Payroll - Q4 2017",
        "upper",
        trio("31-Oct-17", "30-Nov-17", "31-Dec-17"),
      ),
      q(
        "b08fea32-3c2c-4e2f-930b-69aa38617a80",
        cal(2018),
        "Data - State of Oklahoma Payroll - Q1 2018",
        "upper",
        trio("31-Jan-18", "28-Feb-18", "31-Mar-18"),
      ),
      q(
        "2ca39cca-137b-4131-9476-b3c15970060f",
        cal(2018),
        "Data - State of Oklahoma Payroll - Q2 2018",
        "upper",
        trio("30-Apr-18", "31-May-18", "30-Jun-18"),
      ),
    ],
  },
  {
    fy: 2019,
    status: "check",
    tables: [
      q(
        "04bc0c7b-25a7-42cb-9b8c-661a5a69815f",
        cal(2018),
        "Data - State of Oklahoma Payroll - Q3 2018",
        "upper",
        trio("31-Jul-18", "31-Aug-18", "30-Sep-18"),
      ),
      q(
        "5726588b-1108-4205-a4df-f22e90e87c5b",
        cal(2018),
        "Data - State of Oklahoma Payroll - Q4 2018",
        "upper",
        trio("31-Oct-18", "30-Nov-18", "31-Dec-18"),
      ),
      q(
        "bb217764-46eb-4525-997d-42d9542828ff",
        cal(2019),
        "Data - State of Oklahoma Payroll - Q1 2019",
        "upper",
        trio("31-Jan-19", "28-Feb-19", "31-Mar-19"),
      ),
      q(
        "46f55211-754c-4549-bd87-9291545be9f7",
        cal(2019),
        "Data - State of Oklahoma Payroll - Q2 2019",
        "upper",
        trio("30-Apr-19", "31-May-19", "30-Jun-19"),
      ),
    ],
  },
  {
    fy: 2020,
    status: "check",
    tables: [
      q(
        "bb6733fc-4832-4a25-a7af-ef6f68a81da7",
        cal(2019),
        "Data - State of Oklahoma Payroll - Q3 2019",
        "upper",
        trio("31-Jul-19", "31-Aug-19", "30-Sep-19"),
      ),
      q(
        "00ac95ed-15d8-499a-91a1-002a95830837",
        cal(2019),
        "Data - State of Oklahoma Payroll - Q4 2019",
        "upper",
        trio("2019-10-31 00:00:00", "2019-11-30 00:00:00", "2019-12-31 00:00:00"),
      ),
      q(
        "63712c55-48a9-42d9-9c50-579e02c00344",
        cal(2020),
        "Data - State of Oklahoma Payroll - Q1 2020.csv",
        "upper",
        trio("31-Jan-20", "29-Feb-20", "31-Mar-20"),
      ),
      q(
        "070cfc9e-f52d-41ba-8180-a77a3498c497",
        cal(2020),
        "Data - State of Oklahoma Payroll - Q2 2020.csv",
        "upper",
        trio("30-Apr-20", "31-May-20", "30-Jun-20"),
      ),
    ],
  },
  {
    fy: 2021,
    status: "scope",
    tables: [
      q(
        "24328a33-2c40-4143-8286-b70af8f6b480",
        "state-of-oklahoma-payroll-fiscal-year-2021",
        "Data - State of Oklahoma Payroll - Q1 2021.csv",
        "upper",
        trio("31-Jul-20", "31-Aug-20", "30-Sep-20"),
      ),
      q(
        "8d917300-748d-4cc4-9aa3-262b29a67bec",
        "state-of-oklahoma-payroll-fiscal-year-2021",
        "Data - State of Oklahoma Payroll - Q2 2021.csv",
        "upper",
        trio("31-Oct-20", "30-Nov-20", "31-Dec-20"),
      ),
      q(
        "299db37f-3467-44a7-a9fd-afc2848b9296",
        "state-of-oklahoma-payroll-fiscal-year-2021",
        "Data - State of Oklahoma Payroll - Q3 2021.csv",
        "upper",
        trio("31-Jan-21", "28-Feb-21", "31-Mar-21"),
      ),
      q(
        "789115a0-2ef9-496d-9848-9bb603b012bc",
        "state-of-oklahoma-payroll-fiscal-year-2021",
        "Data - State of Oklahoma Payroll - Q4 2021.csv",
        "upper",
        trio("30-Apr-21", "31-May-21", "30-Jun-21"),
      ),
    ],
  },
  {
    fy: 2023,
    status: "check",
    tables: [
      m1("cd0b1399-843e-4525-9808-df9d9f734ad6", 2023, "Payroll_Public_202207", "31-Jul-22"),
      m1("2910ffe5-27d4-4699-9a3e-739afd6e613e", 2023, "Payroll_Public_202208.csv", "31-Aug-22"),
      m1("52f0224b-97e5-47cf-a6b5-64ab997109c8", 2023, "Payroll_Public_202209.csv", "30-Sep-22"),
      m1("0e3135d6-0a9e-4634-b5e2-808c6df28405", 2023, "Payroll_Public_202210.csv", "31-Oct-22"),
      m1("fcac84b0-c256-45dc-b5a1-583c63ff33c9", 2023, "Payroll_Public_202211.csv", "30-Nov-22"),
      m1("ba042b08-c972-44ac-ad22-5d66bbf64fbb", 2023, "Payroll_Public_202212.csv", "31-Dec-22"),
      m1("971647f2-9ff0-4dfa-b631-55717e3031a0", 2023, "Payroll_Public_202301", "31-Jan-23"),
      m1("dd9a0a07-22a9-4ed2-85aa-db4961046962", 2023, "Payroll_Public_202302", "28-Feb-23"),
      m1("2f98f68c-0887-4bcf-abcb-6d24932db6cf", 2023, "Payroll_Public_202303", "31-Mar-23"),
      m1("a2904207-ad0f-48fb-a23d-bbecbefa5a40", 2023, "Payroll_Public_202304.csv", "30-Apr-23"),
      m1("661da70a-a4b8-4380-9743-57cde8f57fd1", 2023, "Payroll_public_202305.csv", "31-May-23"),
      m1("4359f3f4-04bb-4ad7-bd15-57151d4fca28", 2023, "Payroll_public_202306.csv", "30-Jun-23"),
    ],
  },
  {
    fy: 2024,
    status: "check",
    tables: [
      m1("86527635-f9a5-4389-a0b5-051f5da8f473", 2024, "Payroll_public_202307.csv", "31-Jul-23"),
      m1("944300cf-2acb-4ba8-a7ed-2ed1ab0a9689", 2024, "Payroll_public_202308.csv", "31-Aug-23"),
      m1("39f21b8b-9840-418c-a8b5-29f5e7e774bb", 2024, "Payroll_Public_202309.csv", "30-Sep-23"),
      m1("f00c4421-9185-4c81-b390-7e0246976664", 2024, "Payroll_Public_202310.csv", "31-Oct-23"),
      m1("77f7f446-ef21-4c35-a31a-acc545425593", 2024, "Payroll_Public_202311.csv", "30-Nov-23"),
      m1("ff64224c-183a-4ebf-9cbe-dfed7549e359", 2024, "Payroll_Public_202312.csv", "31-Dec-23"),
      m1("2441aa27-26db-4c59-9c40-d76c265a5f09", 2024, "Payroll_Public_202401.csv", "31-Jan-24"),
      m1("d152808a-03ec-4b44-8573-9ca8e3448546", 2024, "Payroll_Public_202402.csv", "29-Feb-24"),
      m1("47258cf6-6c30-4ea0-91fd-3f543f88cc55", 2024, "Payroll_Public_202403.csv", "31-Mar-24"),
      m1("7b8031cb-b0a0-40b1-86e0-1b899a06e077", 2024, "Payroll_Public_202404.csv", "30-Apr-24"),
      m1("f1056927-5929-4321-9c68-6fac95c19fe5", 2024, "Payroll_Public_202405.csv", "31-May-24"),
      m1("03ef0656-ebe5-43a8-854d-802121fc7342", 2024, "Payroll_Public_202406.csv", "30-Jun-24"),
    ],
  },
  {
    fy: 2025,
    status: "check",
    tables: [
      m1("9750bd80-5eec-4ff3-b564-bf6fbf5e5c74", 2025, "Payroll_Public_202407.csv", "31-Jul-24"),
      m1("cc960107-abe6-44c9-b8c4-af681f5e2943", 2025, "Payroll_Public_202408.csv", "31-Aug-24"),
      m1("c1b7e158-8b40-4c28-89ef-e24fc926e5b5", 2025, "Payroll_Public_202409.csv", "30-Sep-24"),
      m1("0cc5e1ba-f0dd-4d8a-84d4-a95aa95ba546", 2025, "Payroll_Public_202410.csv", "31-Oct-24"),
      m1("b62295f9-65c6-4656-9327-a84696dc1a84", 2025, "Payroll_Public_202411.csv", "30-Nov-24"),
      m1("1572b8de-a0ae-4554-84fc-0675eea59e53", 2025, "Payroll_Public_202412.csv", "31-Dec-24"),
      m1("bc920f30-edb2-4abc-a0c7-8f7e287d6b94", 2025, "Payroll_Public_202501.csv", "31-Jan-25"),
      m1("8bdaea58-fe0c-42dd-91ae-005a891b0c58", 2025, "Payroll_Public_202502.csv", "28-Feb-25"),
      m1("ba0bd58d-c843-4d45-9f0f-97e81a1695b0", 2025, "Payroll_Public_202503.csv", "31-Mar-25"),
      m1("9c1a4521-83c6-4bb4-a0a8-339621c06ab7", 2025, "Payroll_Public_202504.csv", "30-Apr-25"),
      m1("a849e834-f722-4088-862e-bc14372b7337", 2025, "Payroll_Public_202505.csv", "31-May-25"),
      m1("20d1c579-3571-4532-8e49-2dd6828c6c9a", 2025, "Payroll_Public_202506.csv", "30-Jun-25"),
    ],
  },
  {
    fy: 2026,
    status: "publish",
    tables: [
      m1("1e9f97ab-c781-4a0e-84eb-3ca00556e073", 2026, "Payroll_Public_202507.csv", "31-Jul-25"),
      m1("f061941d-9e09-46d8-a805-3301816d370b", 2026, "Payroll_Public_202508.csv", "31-Aug-25"),
      m1("7b858a3e-6aa1-4f5d-b070-7998d764fdb3", 2026, "Payroll_Public_202509.csv", "30-Sep-25"),
      m1("18eb9875-0330-4760-80e9-b54a5f525b82", 2026, "Payroll_Public_202510.csv", "31-Oct-25"),
      // This file and March 2026's wrap every value in double quotes.
      m1("48286f39-5e6e-443b-99e7-234554c54df8", 2026, "Payroll_Public_202511.csv", '"30-Nov-25"'),
      m1("277fd24e-1874-4867-915b-fe19702c8e14", 2026, "Payroll_Public_202512.csv", "31-Dec-25"),
      m1("dcb4cefb-3791-4178-8ce8-b1a1516142ff", 2026, "Payroll_Public_202601.csv", "31-Jan-26"),
      m1("9535bab7-0d8e-44a3-9ad9-e91188da6092", 2026, "Payroll_Public_202602.csv", "28-Feb-26"),
      m1("c90d32be-7d6a-48f3-aa61-86eb8c997bb5", 2026, "Payroll_Public_202603.csv", '"31-Mar-26"'),
      m1("2ee6f353-e8c8-40c9-b5c3-62c45187f10c", 2026, "Payroll_Public_202604.csv", "30-Apr-26"),
      m1("02f4cc1c-18fe-406d-a1f5-d55c005deca7", 2026, "Payroll_Public_202605.csv", "31-May-26"),
      m1("85ecc8f7-0205-43c7-9beb-5733e7f94a79", 2026, "Payroll_Public_202606.csv", "30-Jun-26"),
    ],
  },
];

export const OK_PUBLISHED = OK_YEARS.filter((y) => y.status === "publish").map((y) => y.fy);
/** Years whose person lists are read: the published ones and the complete ones held back. */
export const withPersons = (y: OkYear) => y.status !== "check";
export const OK_LAST_YEAR = lastOf(OK_PUBLISHED);

/**
 * Years held back for a reason the DataStore can't recheck (the others are rechecked by run.ts
 * from each year's sums, and it stops if one of them now passes).
 */
export const OK_HELD_BACK_FIXED: Readonly<Record<number, string>> = {
  2016: "Fiscal 2016 is held back: the file for July to September 2015 (\"Data - State of Oklahoma Payroll - Q3 2015\") is listed on data.ok.gov but isn't loaded into the portal's DataStore, so a quarter of the year can't be summed without downloading the names.",
  2022: "Fiscal 2022 is held back: its monthly files overlap (each repeats the two or three months before it, with revised lines), and no file holds June 2022 (the file named for June holds March to May; the only June 2022 lines are 2,062 from one agency in April's file).",
  2027: "Fiscal 2027 is under way: July to November 2026 are posted.",
};

/**
 * Each account (as the files write it) to regular, overtime or other pay, or null when it isn't
 * pay to the employee. An unmapped account stops the run.
 * - Regular: salaries and wages on every regular-pay account (state employees, the Legislature,
 *   non-regular (hourly) staff, the four higher-education accounts, regular pay charged to
 *   COVID-19 funds in 2020 to 2022) and holiday pay.
 * - Overtime: overtime wages.
 * - Other: longevity pay, shift and other pay differentials, terminal leave (leave paid out on
 *   leaving), safety, unit, signing and continuous-service incentive payments, education loan
 *   repayment incentives, extra-duty compensation, compensation of board and commission members,
 *   reportable (taxable) expense allowances and cafeteria-plan cash.
 * - Left out: lines on accounts that aren't pay (employer FICA, payments to retirees and the
 *   retirement systems, interagency payments, tax withheld, mileage, freight, furniture, assistance
 *   payments and administrative expense), a few lines a year at most.
 */
export const OK_PAY_TYPES: Readonly<Record<string, PayKind | null>> = {
  "511110": "regular",
  "511119": "regular",
  "511120": "regular",
  "511130": "regular",
  "511140": "regular",
  "511150": "regular",
  "511160": "regular",
  "511170": "regular",
  "511280": "regular",
  "511270": "overtime",
  "511210": "other",
  "511220": "other",
  "511230": "other",
  "511240": "other",
  "511250": "other",
  "511290": "other",
  "511300": "other",
  "511310": "other",
  "511390": "other",
  "511400": "other",
  "511410": "other",
  "511430": "other",
  "511440": "other",
  "511450": "other",
  "513110": null,
  "514420": null,
  "514430": null,
  "514440": null,
  "519110": null,
  "521110": null,
  "530000": null,
  "531110": null,
  "541110": null,
  "551110": null,
  "585110": null,
};
export const okPayKind = (account: string): PayKind | null | undefined => OK_PAY_TYPES[account];

/**
 * The regular-pay accounts, which stand in for the job level (the file has no job titles): each
 * person is counted under the account that paid them the most regular pay in the year. Names as
 * the files write them.
 */
export const OK_CATEGORIES: readonly { account: string; name: string }[] = [
  { account: "511110", name: "Sals-Regular Pay" },
  { account: "511119", name: "Sals-Regular Pay COVID19" },
  { account: "511120", name: "Sals-Regular Pay Legislature" },
  { account: "511130", name: "Sals-Non-Reg Pay" },
  { account: "511140", name: "Sals-H.Ed Teaching Pay" },
  { account: "511150", name: "Sals-H.Ed Prof.(Non-Teach) Pay" },
  { account: "511160", name: "Sals-H.Ed Non-Prof. Pay" },
  { account: "511170", name: "Sals-H.Ed Other Teach Pay" },
  { account: "511280", name: "Holiday Pay - Payroll Only" },
];

/**
 * The break in what the files list: the two universities whose listed staff fell, and the first
 * report month each lists fewer (run.ts checks the fall against the same month a year earlier).
 * Fiscal 2025 on lists the smaller set; fiscal 2024 changes during the year.
 */
export const OK_SCOPE_BREAK = [
  { code: "76000", name: "University of Oklahoma", fy: 2024, month: 2 },
  { code: "01000", name: "Oklahoma State University", fy: 2024, month: 11 },
] as const;

/**
 * What the files include and leave out, from the datasets' description and the agencies they
 * list.
 */
export const OK_COVERAGE = {
  includes: [
    "Everyone paid through the State of Oklahoma's payroll, as OMES publishes it: the state agencies, boards and commissions, the Legislature, the courts and the district attorneys, the University of Oklahoma, Oklahoma State University and the other public universities and colleges, and authorities such as the Grand River Dam Authority and the Oklahoma Turnpike Authority, each under its own agency number.",
    'In OMES\'s words, "the amount paid to an employee during the reported time period", which "may include other pay types such as overtime, longevity, shift differential or terminal pay": full-time, part-time and temporary staff, and people who joined or left during the year.',
  ],
  excludes: [
    'Employer costs: the amounts "do not include any state share costs associated with the payroll i.e. FICA, state share retirement, etc." (OMES).',
    "Public school districts and other local governments, which have their own payrolls.",
    "From September 2023 at the University of Oklahoma and from June 2024 at Oklahoma State University, several thousand people a month whom the earlier files list, nearly all paid small monthly amounts on the higher-education non-professional pay account (see the notes).",
    "Lines on accounts that aren't pay (employer FICA, payments to retirees and the retirement systems, interagency payments and the like): a few lines a year, left out of wages.",
  ],
};

export const OK_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in the State's files, so the site can't show how old the workforce is or how many are near retirement.",
  },
  {
    topic: "benefits" as const,
    text: "The files hold pay only; health insurance, retirement contributions and FICA aren't in them.",
  },
  {
    topic: "hours" as const,
    text: "The files have an hours column, which this layer doesn't use; hours worked aren't shown.",
  },
  {
    topic: "demographics" as const,
    text: "The files don't say employees' sex, race or ethnicity.",
  },
  {
    topic: "other" as const,
    text: "The files don't say what job anyone holds, and have no pay rate, annual salary, hire date, full- or part-time field or appointment type, so jobs, full-time salaries, years of service and temporary appointments can't be shown, and full-time and part-time workers can't be told apart. The pay account (regular pay, higher-education teaching pay and so on) stands in for the job. There is no employee ID either: a person is a last name and initials within an agency, so two employees of one agency with the same name and initials count as one.",
  },
];

export const OK_DEFINITIONS = {
  headcount:
    "Employees on June 30 are the people an agency paid regular pay (salaries and wages, or holiday pay) in the report month of June, each counted once in each agency that paid them, under the pay account that paid them the most regular pay in the fiscal year, with all their pay for the year. The files have no active flag, end date or employee ID: a person is a last name, first initial and middle initial within an agency. People paid only other pay in June (a payout after leaving, longevity pay) aren't counted, but their pay is in the year's wages.",
  salary:
    "The files give no pay rate or annual salary, so full-time salaries aren't shown. Wages paid in the year (below) are what each person was actually paid, which for someone who joined, left or worked part time during the year is less than a year's pay.",
  wages:
    "Wages are the pay lines reported for the twelve report months of the fiscal year (July to June): regular pay (salaries and wages on every regular-pay account, and holiday pay), overtime, and other pay (longevity pay, pay differentials, terminal leave paid on leaving, incentive and award payments, board members' compensation and reportable allowances). Lines on accounts that aren't pay are left out. A month's lines are the checks the State reports for that month, so a payday near the end of a month can fall in the next month's file.",
  tenure: "The files give no hire date, so years of service aren't shown.",
};

/**
 * Headcount on June 30 / Census's state government employees in March of its latest survey (the
 * fiscal year's own March isn't out). run.ts prints the ratio: 0.80 for fiscal 2026 against March
 * 2025. The held-back complete years, from before the break, give 0.88 to 0.93 against their own
 * March.
 */
export const OK_ASPEP_BAND = {
  min: 0.74,
  max: 0.88,
  justification:
    "OMES's files cover nearly everything Census counts as Oklahoma's state government, the public universities and colleges included. The ratio stays below one because the headcount is the people paid regular pay in June, when the universities and colleges pay far fewer part-time staff and adjunct faculty than in March, the month Census counts; because since fiscal 2024 the files no longer list several thousand university staff paid small monthly amounts, whom Census still counts; and because two employees of one agency with the same last name and initials count as one. Before that change the files' June headcount was 0.88 to 0.93 of Census's March count.",
};

/**
 * Annual wages / Census's one-month March payroll of its latest survey. run.ts prints the ratio:
 * 11.69 for fiscal 2026 against March 2025; the held-back complete years give 12.35 to 12.91
 * against their own March.
 */
export const OK_WAGE_BAND = {
  min: 10.9,
  max: 12.6,
  justification:
    "The files hold nearly the same government as Census's count, so a year's wages come to about twelve months of Census's March payroll; before fiscal 2024, against the same year's March, they came to 12.35 to 12.91, a little over twelve because they also hold overtime, longevity pay, leave paid out on leaving and the pay of people who left. Against Census's latest survey, a year earlier, the ratio is lower: Census's March payroll is larger than one month of the files' pay (the notes give the figures), and the university staff the files no longer list are in it.",
};

export const OK_LICENSE =
  'data.ok.gov lists the State of Oklahoma payroll datasets for 2010 to fiscal 2024 under "Creative Commons Attribution" (license_id cc-by); attribution: State of Oklahoma, Office of Management and Enterprise Services, data.ok.gov.';
export const OK_NO_LICENSE =
  "data.ok.gov lists no license for the payroll datasets from fiscal 2025 (the earlier ones are Creative Commons Attribution); oklahoma.gov's policies are disclaimers that put no obligation on the user (class A in docs/data-terms.md).";
export const OK_ROUTE =
  "Read through the portal's CKAN DataStore SQL API (datastore_search_sql), on the reviewed allowlist of documented public APIs (docs/operations.md), keeping robots.txt's 10-second crawl delay; no login, form, banner or terms gate stands in the way and nothing was clicked or accepted. Every query sums on the portal: no name was downloaded, and the person key is a hash the portal computes from the name with a salt made up for each fetch and never stored.";
