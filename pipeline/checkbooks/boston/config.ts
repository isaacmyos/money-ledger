// City of Boston: the Checkbook Explorer on Analyze Boston (data.boston.gov, CKAN dataset
// checkbook-explorer, package eed1e776-e26e-4123-a3a4-648f286bfa1e), one CSV per fiscal year.
// Field meanings were checked against the values of all fifteen files on 2026-12-12
// (docs/checkbooks-adding-a-state.md, step 2):
//
// - One row per voucher distribution line (Voucher, Voucher Line, Distribution Line), with the date
//   it was entered, the payee (Vendor Name), the object code (Account, Account Descr: 52xxx
//   contractual services, 53xxx supplies, 54xxx current charges, 55xxx equipment, 56xxx-59xxx other),
//   the paying department (Dept Name; Dept is a six-digit organization code) and the amount.
// - There are no 51xxx personnel codes: payroll is not in the files, as the dataset page says.
// - No entity type and no withheld-name label. The dataset page says personal information is
//   excluded, but people are listed by name as payees ("LAST,FIRST" and "First Last": refunds,
//   settlements, stipends, small contracts), so the name detector (lib/person.ts) decides.
// - Each file holds exactly one fiscal year: every Entered date falls between July 1 and June 30 of
//   it. The Fiscal Year column says 2022 on the FY2023 file's lines entered July-October 2022
//   (34,293 lines, $382.8 million); none of them repeats a FY2022 line, so the file's year is used.
// - Fiscal Month and Month(Number) disagree with Entered on some lines in FY2019-FY2021, FY2023 and
//   FY2026, so months come from Entered.
// - FY2021 has no lines entered in July 2020 (its first is 2020-08-01); FY2020 ends 2020-06-29.
// - Amounts are dollars and cents; a few hundred lines a year from FY2017 on are negative
//   (corrections, $0.1-28.6 million a year). Nothing marks canceled payments.
// - FY2012-FY2020 and FY2025-FY2026 files are UTF-8; FY2021-FY2024 are Windows-1252 ("Hernández").
// - Headers changed three times (snake_case to FY2020, Title_Case FY2021-FY2023, labels from FY2024);
//   fetch.ts maps them to one set.
import type { PrivacyConfig } from "../lib/privacy.ts";
import { nameKey } from "../lib/normalize.ts";

export const BOS = {
  /** Code for file names (data/sources/checkbooks-boston.json and the raw manifest). */
  code: "boston",
  placeId: "2507000",
  state: "MA",
  name: "Boston",
  /** The City's fiscal year runs July to June and is named for the year it ends. */
  fiscalYearStartMonth: 7,
  domain: "data.boston.gov",
  packageId: "eed1e776-e26e-4123-a3a4-648f286bfa1e",
  datasetUrl: "https://data.boston.gov/dataset/checkbook-explorer",
  /** Raw files: data/raw/checkbooks/<placeId>/ (not committed). */
  rawDir: "data/raw/checkbooks/2507000",
  firstYear: 2012,
  /** The latest complete fiscal year: FY2027 (July 2026 to June 2027) is in progress on 2026-12-12. */
  lastYear: 2026,
  topPayees: 100,
  terms:
    "Open Data Commons Public Domain Dedication and License (PDDL) 1.0 (https://opendatacommons.org/licenses/pddl/1-0/), as marked on the Analyze Boston dataset page",
} as const;

/** How a resource's CKAN datastore table names its columns (it follows the CSV's header). */
export type ColumnStyle = "snake" | "title" | "label";

export interface BosResource {
  id: string;
  file: string;
  encoding: "utf-8" | "windows-1252";
  columns: ColumnStyle;
  /**
   * What the resource's datastore table holds, checked on 2026-12-12: "file" (the same lines as the
   * CSV), "twice" (the CSV loaded twice, _id 1..n and n+1..2n; the first copy is compared) or
   * "partial" (fewer lines than the CSV: no independent total for the year).
   */
  datastore: "file" | "twice" | "partial";
  /** Lines in the CSV, for the "twice" case. */
  lines?: number;
}

/** The CSV resource of each fiscal year in the checkbook-explorer dataset (package_show, 2026-12-12). */
export const BOS_RESOURCES: Readonly<Record<number, BosResource>> = {
  2012: res("fd5c56a7-224f-41c4-a011-969b8aee457d", "checkbook-explorer-fy12.csv", "snake"),
  2013: res("c2bc5615-9478-4a9b-b71c-f63f6364e409", "checkbook-explorer-fy13.csv", "snake"),
  2014: res("69eab395-07d3-41b8-a021-a0d314bd8046", "checkbook-explorer-fy14.csv", "snake"),
  2015: res("5714ab9f-52d3-4c41-b2a6-2700b41438fc", "checkbook-explorer-fy15.csv", "snake"),
  2016: res("ae5a15cc-8bd3-455d-8cbb-9221e07c1426", "checkbook-explorer-fy16.csv", "snake"),
  2017: res("01a5c35c-19e3-419e-a8b5-cb623525b96d", "checkbook-explorer-fy17.csv", "snake"),
  2018: res("5d8e373f-29a0-472c-b39b-9aa249e86fd5", "checkbook-explorer-fy18.csv", "snake"),
  2019: res("38227f56-46ed-47fe-9e1c-5d2fce52908d", "checkbook-explorer-fy19.csv", "snake"),
  2020: res("c093700f-d78a-49de-a8fe-508ba834ff6f", "checkbook-explorer-fy20.csv", "snake"),
  2021: res("32897eeb-d9ca-494f-93b1-991c50bcd6a6", "checkbook_explorerfy21.csv", "title", {
    encoding: "windows-1252",
  }),
  2022: res("0a261d4e-3eec-4bac-bf72-b9a7aa77b033", "checkbook_explorerfy22.csv", "title", {
    encoding: "windows-1252",
  }),
  2023: res("5ce2ff98-3313-40d2-88bd-47eae9e5a654", "checkbook_explorerfy23.csv", "title", {
    encoding: "windows-1252",
  }),
  2024: res("0b7c9c5f-d1c2-46e7-b738-6ab37a110eef", "checkbook_explorerfy24.csv", "label", {
    encoding: "windows-1252",
    datastore: "partial",
  }),
  2025: res(
    "84dfc1af-28bd-4f17-804a-9cc0c09a237e",
    "checkbook_explorer_fy25_updated.csv",
    "label",
    {
      datastore: "twice",
      lines: 117_898,
    },
  ),
  2026: res("d22fdd5c-7e4c-41b7-a3eb-dfc57a87b245", "checkbook_explorer_20260701.csv", "label"),
};

function res(
  id: string,
  file: string,
  columns: ColumnStyle,
  extra: Partial<Pick<BosResource, "encoding" | "datastore" | "lines">> = {},
): BosResource {
  return { id, file, columns, encoding: "utf-8", datastore: "file", ...extra };
}

/**
 * The City's audited governmental-funds expenditures: the ACFR's statistical section, "Changes in
 * Fund Balances of Governmental Funds, Last Ten Fiscal Years", Total Expenditures, in the FY2025
 * ACFR (the latest published on 2026-12-12). In thousands of dollars.
 */
export const BOS_ACFR = {
  url: "https://www.boston.gov/sites/default/files/file/2026/01/FY25-ACFR-FINAL.pdf",
  file: "FY25-ACFR-FINAL.pdf",
  /** PDF pages: FY2022-FY2025 on 160, FY2016-FY2021 on 161 (printed pages 137-138). */
  pages: { 2025: 160, 2024: 160, 2023: 160, 2022: 160 } as Readonly<Record<number, number>>,
  totalExpendituresThousands: {
    2016: 3_456_969,
    2017: 3_646_236,
    2018: 3_802_533,
    2019: 3_988_085,
    2020: 4_230_344,
    2021: 4_461_424,
    2022: 4_882_523,
    2023: 5_224_322,
    2024: 5_793_779,
    2025: 6_325_738,
  } as Readonly<Record<number, number>>,
} as const;

export const acfrPage = (fy: number): number => BOS_ACFR.pages[fy] ?? 161;

export const resourceUrl = (fy: number): string => {
  const r = BOS_RESOURCES[fy];
  if (!r) throw new Error(`No Boston checkbook resource listed for FY${fy}`);
  return `https://${BOS.domain}/dataset/${BOS.packageId}/resource/${r.id}/download/${r.file}`;
};

/** The Checkbook Explorer is published for every fiscal year from FY2012 (July 2011). */
export const BOS_MISSING_YEARS: { fiscalYear: number; reason: string }[] = [];

/** Spacing differs between spellings of the same payee ("Todd  & Weld"); nothing else is stripped. */
export function bosCleanName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

export const BOS_PRIVACY: PrivacyConfig = {
  redactedLabels: [],
  bulkLabels: [],
  isIndividualType: () => false,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  // Reviewed with run.ts --review (2026-12-12): each is a company, nonprofit, church or
  // educational collaborative. Left out as doubtful: a law firm paid civil-rights settlements on
  // a claimant's behalf, a project label and a "LAST, FIRST" name.
  knownOrganizations: new Set(
    [
      "Eastern Minerals",
      "Wheelabrator Saugus",
      "EDCO Collaborative",
      "FreshPoint Connecticut",
      "Perkins Eastman",
      "Liberty Chevrolet",
      "Sullivan & McLaughlin",
      "Dorchester Bay EDC",
      "CannonDesign",
      "Boston Chinese Evangelical Church",
    ].map(nameKey),
  ),
  // Public bodies: the Massachusetts Bay Transportation Authority and the Economic Development and
  // Industrial Corporation of Boston.
  knownGovernments: new Set(["M.B.T.A.", "E D I C / Boston"].map(nameKey)),
  cleanName: bosCleanName,
};

/** Readable names for department labels the files cut at 30 characters or abbreviate. */
export const BOS_AGENCY_NAMES: Readonly<Record<string, string>> = {
  "BOSTON PUBLIC SCHOOL DEPT": "Boston Public Schools",
  "TREAS DEPT - TREASURY DIVISION": "Treasury Department, Treasury Division",
  "LEASE CONTRACTS CLEARING ACCOU": "Lease Contracts Clearing Account",
  "DPT OF INNOVATION & TECHNOLOGY": "Department of Innovation and Technology",
  "BOSTON CENTER-YOUTH & FAMILIES": "Boston Centers for Youth and Families",
  "OFFICE OF ECO OPP & INCLUSION": "Office of Economic Opportunity and Inclusion",
  "PROPERTY & CONSTRUCTION MGMNT": "Property and Construction Management",
  "SPO INTELEPATH CENTREX": "SPO Intelepath Centrex",
  "OFFICE OF HEALTH & HUMAN SERVI": "Office of Health and Human Services",
  "OFC OF IMMIGRANT ADVANCEMENT": "Office of Immigrant Advancement",
  "IMMIGRARANT ADVANCEMENT": "Immigrant Advancement",
  "OFF OF ADMINISTRATION & FINANC": "Office of Administration and Finance",
  "LANG. & COMMUNICATION ACCESS": "Language and Communication Access",
  "DEPARTMENT OF VOTER MOBILIZATI": "Department of Voter Mobilization",
  "COM. FOR PERSONS WITH DISABILI": "Commission for Persons with Disabilities",
  "POLICE ACCABLTY. & TRANSPARENC": "Office of Police Accountability and Transparency",
  "OFFICE OF HISTORICPRESERVATION": "Office of Historic Preservation",
  "OFFICE OF HISTORIC PRESERVATIO": "Office of Historic Preservation",
  "OFF. OF CHIEF OF PWD - TRANSP": "Office of the Chief of Public Works and Transportation",
  "OFC. OF STRTS., TRNSP. & SANIT": "Office of Streets, Transportation and Sanitation",
  "SUPPLIER AND WORKFORCE DIVERSI": "Supplier and Workforce Diversity",
  "DEPT OF HEALTH AND HOSPITALS": "Department of Health and Hospitals",
  "EXECUTION OF COURTS": "Execution of Courts",
  "BOSTON PUBLIC HEALTH COMMN.": "Boston Public Health Commission",
  "LGBTQ+ ADVANCEMENT": "LGBTQ+ Advancement",
};
