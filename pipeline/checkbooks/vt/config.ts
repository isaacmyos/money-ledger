// Vermont: the Department of Finance and Management's "Vermont Vendor Payments" dataset on
// data.vermont.gov (786x-sbp3), payments made through VISION, the state's accounting system,
// published by quarter. Field meanings were checked against the values, not only the labels:
//   govtunit / unitno   the paying department (business unit) and its code ("03410")
//   vendor / vno        the payee as VISION records it, and its vendor number
//   description/objcode the department's internal DeptID and its name (the column is labeled
//                       "Department Identification Number"; it is not an object code)
//   acctno / account    the expense account (object) code and its name ("604250 Medical
//                       Services Grants"): this is what was bought
//   fund / fund_description  the fund paid from
//   qtrending           the last day of the quarter paid ("2024-09-30"), the only date published
//   amt                 the amount; refunds and corrections are negative (about $90 million over
//                       all years) and are kept as recorded
// See docs/checkbooks-adding-a-state.md.
import type { PrivacyConfig } from "../lib/privacy.ts";
import { nameKey } from "../lib/normalize.ts";
import { classifyName } from "../lib/person.ts";

export const VT = {
  st: "vt",
  fips: "50",
  postal: "VT",
  name: "Vermont",
  fiscalYearStartMonth: 7,
  domain: "data.vermont.gov",
  /** "Vermont Vendor Payments": every quarter from the one ending 2009-09-30 (FY2010). */
  dataset: "786x-sbp3",
  datasetUrl: "https://data.vermont.gov/Finance/Vermont-Vendor-Payments/786x-sbp3",
  landingUrl:
    "https://spotlight.vermont.gov/checkbook-level-expenditures-compensation/vermont-vendor-payments",
  terms: "Open Data Commons Open Database License (ODbL) 1.0, as marked on data.vermont.gov",
  /** The first fiscal year with all four quarters (the dataset starts with July-September 2009). */
  firstYear: 2010,
  /** The latest complete fiscal year (FY2026 ended June 30, 2026). */
  lastYear: 2026,
  topPayees: 100,
} as const;

/** The quarter-end dates (`qtrending`) of a Vermont fiscal year, July to June. */
export function vtQuarters(fy: number): string[] {
  return [
    `${fy - 1}-09-30T00:00:00`,
    `${fy - 1}-12-31T00:00:00`,
    `${fy}-03-31T00:00:00`,
    `${fy}-06-30T00:00:00`,
  ];
}

/**
 * Accounts whose payments are also summed by payee, so a grant can be split by who received it
 * (a school, a town, a college, a retirement system, a nonprofit, a person): the dataset records
 * no payee type, and these accounts mix all of them. Agency fund payments (551400-551420) are
 * split the same way: payroll deductions sent to the retirement systems, the IRS and unions, and
 * refunds to people.
 */
export const VT_PAYEE_ACCOUNTS = [
  "550200", // Gr, Awards, Scholarships&Loans
  "550220", // Grants
  "550260", // Other Gr, Awds, Schlshps&Loans
  "550275", // Assistance/Incentive Programs
  "550285", // Participant Support Costs
  "550290", // Assistance to Businesses
  "550295", // ARPA-SLFRF Rev Replacement
  "550500", // Other Grants
  "550501", // Other Grants-Service Agreemnt
  "550502", // Other Grants - MOU
  "550510", // Cooperative Agreement Payment
  "552990", // Other Direct Grant Expense
  "551400", // Agency Fund Payments
  "551410", // Federal Tax Account
  "551420", // State Tax Account
] as const;

/**
 * The quarter ending 2019-12-31 is published for some departments only: 18,195 payments and
 * $739 million, against about 38,000 payments and $1.35 billion in the same quarter of the years
 * around it. Departments with no payments in it include the Department of Vermont Health Access,
 * Children and Families, Mental Health, Health, Retirement and Public Safety. Checked 2026-12-12.
 */
export const VT_PARTIAL_QUARTER = {
  fiscalYear: 2020,
  quarter: "2019-12-31",
  note: "The source publishes the quarter October to December 2019 for some departments only (18,195 payments, $739 million, against about 38,000 payments and $1.35 billion in the same quarter of the years around it): the Department of Vermont Health Access, Children and Families, Mental Health, Health, Retirement, Public Safety and others have no payments in it. FY2020 is therefore lower than the payments the state made that year, by roughly $1 billion judging from the neighboring years.",
} as const;

/**
 * VISION records a person as "LAST,FIRST,MIDDLE": a comma with no space after it. Organizations
 * write "Name, LLC" or carry a legal form. A payee name in the person form, with no organization
 * signal, is treated as the state marking a person.
 */
export const VISION_PERSON_TYPE = "VISION person name form (LAST,FIRST)";

export function visionPersonForm(name: string): boolean {
  const n = name.trim();
  if (!/^[A-Za-z][A-Za-z' .-]*,[A-Za-z]/.test(n)) return false;
  return classifyName(n.replace(/,/g, " ")).kind !== "organization";
}

/**
 * A public body by its name (a school district, town, state account, retirement system or
 * federal agency): set by `vtPayeeStateType` in categories.ts, so that such payees are listed as
 * governments. It is read only after every person check.
 */
export const PUBLIC_BODY_TYPE = "public body by name";

export const VT_PRIVACY: PrivacyConfig = {
  // Payments deemed confidential are left out of the dataset (about 1% of non-employee payments),
  // not relabeled, so there is no withheld-name label. A blank name is withheld by the shared rule.
  redactedLabels: [],
  // Agency subsystems: one payment to the department's own disbursing account, which then pays
  // many families or taxpayers (the Spotlight page says such payments may be "distributed to
  // multiple payees and beneficiaries").
  bulkLabels: [
    "Child Support-Satellite Payments",
    "PATH-Satellite Payments",
    "Tax Department-Satellite Payments",
    "PATH-Food Stamp Cash Out",
    "PATH-ANFC",
    "WIA Payroll Account",
  ],
  isIndividualType: (t) => t === VISION_PERSON_TYPE,
  isOrganizationType: () => false,
  isGovernmentType: (t) => t === PUBLIC_BODY_TYPE,
  cleanName: (raw) => raw.replace(/\s+/g, " ").trim(),
  // Reviewed with `run.ts --review` on 2026-12-12: organizations whose names carry no legal form
  // or institutional word.
  // "Bankcard" is left out: the label does not say who was paid.
  knownOrganizations: new Set(
    [
      "Blue Cross and Blue Shield of Vermont", // health insurer, state employee plan administrator
      "Wright Express FSC", // fleet fuel card company (WEX)
      "Champlain Valley OEO", // community action agency (nonprofit)
      "Brattleboro Retreat", // psychiatric hospital (nonprofit)
      "Luck Brothers", // highway contractor
      "Vermont Foodbank", // nonprofit
      "RuralEdge", // housing nonprofit
      "Maximus", // government services company
      "Harrison & Burrowes Bridge Construction", // bridge contractor
      "Benaissance", // benefits administration company
    ].map(nameKey),
  ),
  knownGovernments: new Set(
    [
      "Employee Benefits & Wellness Division", // Department of Human Resources' benefits division
      "Information & Innovation-CIT-Cust Supp", // the state's IT department (now Digital Services)
      "Missisquoi Valley U H S D #7", // union high school district
      "MT Abraham U H S Dist #28", // union high school district
      "Lamoille North Modified Unified", // union school district
      "White River Valley SU", // supervisory union
      "DVFiber", // Deerfield Valley Communications Union District
      "CVFiber", // Central Vermont Fiber Communications Union District
    ].map(nameKey),
  ),
};

/**
 * Readable department names by business unit code. The dataset renames units over the years
 * ("Office of VT Health Access", "Department of VT Health Access", "Vermont Health Access" are all
 * unit 03410); one name per unit keeps a department in one row across years.
 */
export const VT_UNIT_NAMES: Readonly<Record<string, string>> = {
  "01100": "Agency of Administration",
  "01105": "Agency of Digital Services",
  "01110": "Department of Finance and Management",
  "01115": "Department of Finance and Management, Financial Management System",
  "01120": "Department of Human Resources (governmental funds)",
  "01125": "Department of Human Resources (proprietary funds)",
  "01130": "Department of Libraries",
  "01140": "Department of Taxes",
  "01150": "Department of Buildings and General Services (governmental funds)",
  "01160": "Department of Buildings and General Services (proprietary funds)",
  "01180": "Department of Buildings and General Services (capital)",
  "01200": "Office of the Governor",
  "01210": "Legislature",
  "01215": "Office of Legislative Counsel",
  "01220": "Joint Fiscal Office",
  "01225": "Office of Legislative Information Technology",
  "01230": "Sergeant at Arms",
  "01240": "Office of the Lieutenant Governor",
  "01250": "Office of the State Auditor",
  "01255": "Office of the State Auditor (proprietary funds)",
  "01260": "Office of the State Treasurer",
  "01265": "Office of the State Treasurer, Retirement Division",
  "01266": "Vermont Pension Investment Commission",
  "01270": "Vermont Labor Relations Board",
  "01280": "VOSHA Review Board",
  "01290": "Unorganized Towns and Gores",
  "01300": "State Ethics Commission",
  "02100": "Office of the Attorney General",
  "02110": "Office of the Defender General",
  "02120": "Judiciary",
  "02130": "Department of State's Attorneys and Sheriffs",
  "02140": "Department of Public Safety",
  "02150": "Military Department",
  "02160": "Center for Crime Victim Services",
  "02170": "Vermont Criminal Justice Council",
  "02200": "Agency of Agriculture, Food and Markets",
  "02210": "Department of Financial Regulation",
  "02230": "Office of the Secretary of State",
  "02240": "Public Service Department",
  "02250": "Public Utility Commission",
  "02260": "Enhanced 911 Board",
  "02280": "Human Rights Commission",
  "02300": "Department of Liquor and Lottery, Division of Liquor Control",
  "02310": "Department of Liquor and Lottery, Division of Lottery",
  "02320": "Department of Liquor and Lottery",
  "02330": "Cannabis Control Board",
  "03130": "Department of Social and Rehabilitation Services",
  "03150": "Department of Mental Health",
  "03300": "Vermont Veterans' Home",
  "03310": "Vermont Commission on Women",
  "03330": "Green Mountain Care Board",
  "03340": "Office of the Child, Youth and Family Advocate",
  "03400": "Agency of Human Services, Central Office",
  "03410": "Department of Vermont Health Access",
  "03420": "Vermont Department of Health",
  "03440": "Department for Children and Families",
  "03460": "Department of Disabilities, Aging and Independent Living",
  "03465": "Department of Disabilities, Aging and Independent Living (proprietary funds)",
  "03480": "Department of Corrections",
  "03675": "Vermont Offender Work Program",
  "04100": "Department of Labor",
  "05100": "Agency of Education",
  "06100": "Agency of Natural Resources, Central Office",
  "06120": "Department of Fish and Wildlife",
  "06130": "Department of Forests, Parks and Recreation",
  "06140": "Department of Environmental Conservation",
  "06215": "Land Use Review Board",
  "07100": "Agency of Commerce and Community Development",
  "07110": "Department of Housing and Community Development",
  "07120": "Department of Economic Development",
  "07130": "Department of Tourism and Marketing",
  "07150": "Vermont Life",
  "08100": "Agency of Transportation",
  "08110": "Agency of Transportation (proprietary funds)",
  "09150": "Vermont Housing and Conservation Board",
};

/**
 * The FY2025 Annual Comprehensive Financial Report (Department of Finance and Management), for
 * the state ledger comparison. Its statistical section has "Changes in Fund Balances,
 * Governmental Funds, Last Ten Fiscal Years".
 */
export const VT_ACFR = {
  // The copy on legislature.vermont.gov reset the connection from the workspace on 2026-12-12;
  // this is the Department of Finance and Management's own copy of the same report.
  url: "https://finance.vermont.gov/sites/finance/files/documents/VERMONT_2025_ACFR_FINAL.pdf",
  path: "data/raw/checkbooks/vt/acfr/VERMONT_2025_ACFR_FINAL.pdf",
  /** "Statistical Section - Table 4", printed pages 286-287 (2025-2021, then 2020-2016). */
  printedPages: "286-287",
  pdfPages: [287, 288],
} as const;

/**
 * "Total expenditures" of the governmental funds (modified accrual basis), in thousands, from the
 * FY2025 ACFR's "Changes in Fund Balances - Governmental Funds, Last Ten Fiscal Years" (Statistical
 * Section, Table 4). tests/checkbooks/vt.test.ts re-reads them from the cached PDF.
 */
export const VT_ACFR_EXPENDITURES: Readonly<Record<number, number>> = {
  2016: 5_614_127,
  2017: 5_695_460,
  2018: 5_787_927,
  2019: 5_912_667,
  2020: 6_198_919,
  2021: 7_514_404,
  2022: 7_825_558,
  2023: 8_165_321,
  2024: 8_587_683,
  2025: 8_983_092,
};
