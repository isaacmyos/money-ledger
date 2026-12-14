// Kansas City, Missouri: the City's "Vendor Payments Calendar Year <year>" datasets on its open
// data portal (data.kcmo.org, Socrata), one dataset per calendar year, published by the Finance
// Department under Ordinance 970032 (the 1997 Red Flag Commission ordinance that requires a report
// of all City payments every two weeks). Field meanings were checked against the values on
// December 14, 2026 (docs/checkbooks-adding-a-state.md, step 2):
//
// - One row per voucher distribution line of a check, ACH or wire payment: the payee (vendor_name),
//   the payment number (payment_no), payment date and method (CHK, ACH, WIR), the voucher, the fund
//   (fund, fund_descr), the cost center (deptid, deptid_descr: a division or program such as "Snow
//   And Ice Removal", not a department) and the account (account, account_descr).
// - Two amount columns. The datasets' description says payment_amount is the total of the check
//   and sum_amount the voucher's amount. That holds for 2016-2019: payment_amount is the same on
//   every row of a payment, and sum_amount varies. From January 2020 the two are the other way
//   round: sum_amount is the same on every row of a payment (the check total) and payment_amount
//   varies (the line). Measured by month on December 14, 2026: in 2016-2019, payment_amount never
//   varies within a payment; from 2020, sum_amount varies within 6-37 payments a month and
//   payment_amount within 700-1,100. `KC_DATASETS` names each year's check and line columns.
// - The check total is the payment. In about 2% of payments the lines do not add up to the check:
//   the City's pension contributions (a check of about $2 million each pay period whose lines are
//   small negative adjustments), payments to the Tax Increment Financing Commission (lines of $0),
//   health plan settlements (a $0 check whose lines are revenue-account credits). From 2020, in
//   about 1% of payments a few rows carry two to six times the check total (a repeated join); the
//   check total is the value on most of a payment's rows. run.ts takes each payment's check total
//   and spreads any difference from its lines as described there.
// - Every payment carries a payee name. No entity type, no withheld-name label: people are named
//   (refund, reimbursement and small contractor payees such as lawn-care workers).
// - The City's fiscal year runs May 1 to April 30, and is named here for the calendar year it ends
//   (the City writes FY2025-26 for May 2025 to April 2026; here that is FY2026).
import { nameKey } from "../lib/normalize.ts";
import type { PrivacyConfig } from "../lib/privacy.ts";

export const KC = {
  /** Code for file names (data/sources/checkbooks-kansascity.json and the raw manifest). */
  code: "kansascity",
  placeId: "2938000",
  state: "MO",
  name: "Kansas City",
  /** The City's fiscal year runs May to April and is named for the year it ends. */
  fiscalYearStartMonth: 5,
  domain: "data.kcmo.org",
  /** Raw files: data/raw/checkbooks/<placeId>/ (not committed). */
  rawDir: "data/raw/checkbooks/2938000",
  /** FY2017 (May 2016 to April 2017): the first fiscal year the datasets cover whole. */
  firstYear: 2017,
  /** The latest complete fiscal year: FY2027 (May 2026 to April 2027) is in progress. */
  lastYear: 2026,
  topPayees: 100,
  /** data.kcmo.org's robots.txt sets "Crawl-delay: 1"; we keep 1.5 seconds. */
  crawlDelayMs: 1500,
  terms:
    "Public domain: each Vendor Payments dataset on data.kcmo.org carries the license 'Public Domain' in its metadata, with the attribution 'City of Kansas City Finance Department' (2016: 'Finance Department').",
} as const;

export type AmountColumn = "payment_amount" | "sum_amount";

export interface KcDataset {
  calendarYear: number;
  id: string;
  /** The column that holds the payment's (check's) total, the same on each of its rows. */
  checkColumn: AmountColumn;
  /** The column that holds each row's own (line) amount. */
  lineColumn: AmountColumn;
}

const OLD = { checkColumn: "payment_amount", lineColumn: "sum_amount" } as const;
const NEW = { checkColumn: "sum_amount", lineColumn: "payment_amount" } as const;

/** The yearly datasets (catalog search on December 14, 2026) and their amount columns. */
export const KC_DATASETS: readonly KcDataset[] = [
  { calendarYear: 2016, id: "4mdg-usvj", ...OLD },
  { calendarYear: 2017, id: "ajsz-qffb", ...OLD },
  { calendarYear: 2018, id: "m9b5-66q2", ...OLD },
  { calendarYear: 2019, id: "iq96-2r3h", ...OLD },
  { calendarYear: 2020, id: "ump5-5ufb", ...NEW },
  { calendarYear: 2021, id: "ivun-83kd", ...NEW },
  { calendarYear: 2022, id: "gbmr-uec3", ...NEW },
  { calendarYear: 2023, id: "4fvj-uyvc", ...NEW },
  { calendarYear: 2024, id: "39kh-2k2z", ...NEW },
  { calendarYear: 2025, id: "u8bc-eqh2", ...NEW },
  { calendarYear: 2026, id: "w3zd-mhbv", ...NEW },
];

export const datasetFor = (calendarYear: number): KcDataset => {
  const d = KC_DATASETS.find((x) => x.calendarYear === calendarYear);
  if (!d) throw new Error(`No Vendor Payments dataset for ${calendarYear}`);
  return d;
};

export const datasetUrl = (id: string) => `https://${KC.domain}/d/${id}`;

/** FY2016 is not whole in the datasets: they start on January 1, 2016. */
export const KC_MISSING_YEARS: { fiscalYear: number; reason: string }[] = [
  {
    fiscalYear: 2016,
    reason:
      "The City's yearly Vendor Payments datasets start with calendar year 2016, so fiscal year 2016 (May 2015 to April 2016) has only its last four months; no earlier payments dataset is on data.kcmo.org.",
  },
];

/**
 * Names are published as written; spacing is tidied, and "AT & T" (written with spaces, which the
 * detector reads as initials) is joined to "AT&T".
 */
export function kcCleanName(raw: string): string {
  return raw
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^AT & T\b/i, "AT&T");
}

export const KC_PRIVACY: PrivacyConfig = {
  redactedLabels: [],
  bulkLabels: [],
  isIndividualType: () => false,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  // Reviewed with run.ts --review (December 14, 2026): companies whose names carry no legal form or
  // institution word the detector reads (engineering and construction firms, the employee health
  // plan's insurer and the City's insurance broker, a chemical distributor, a staffing agency, the
  // 2026 World Cup host committee).
  knownOrganizations: new Set(
    [
      "LOCKTON COMPANIES",
      "BURNS & MCDONNELL",
      "BLUE CROSS/BLUE SHIELD OF KC",
      "BRENNTAG",
      "KC STREETCAR CONSTRUCTORS",
      "KC2026",
      "ARAMARK SPORTS & ENTERTAINMENT",
      "SERVPRO OF OLATHE/LENEXA",
      "SERVPRO OF EAST INDEPENDENCE/BLUE SPRING",
      "OLSSON",
      "MUSSELMAN & HALL CONTRACT",
      "MRIGLOBAL",
      "FAVORITE NURSES/FAVORITE TEMPS",
      "EDGEMOOR INFRASTRUCTURE & REAL ESTATE LL",
      "BLACK AND MCDONALD",
      "BANK OF AMERICA, N.A. DBA BANC",
      "AT&T MISSOURI",
      "AT&T",
    ].map(nameKey),
  ),
  // Public bodies: the Tax Increment Financing Commission of Kansas City, the Kansas City Area
  // Transportation Authority.
  // Transportation Authority, and the Missouri Department of Transportation ("MO DOT", whose "DOT"
  // the detector reads as a given name).
  knownGovernments: new Set(["TAX INCREMENT FINANCING COMISS", "KCATA", "MO DOT"].map(nameKey)),
  cleanName: kcCleanName,
};
