// Sacramento's payroll: the City of Sacramento publishes "HR Payroll Dataset" (ArcGIS item
// 1884a7c3c1df47839ff582a267a1fcee, owner Publisher_SacCity, snippet "City of Sacramento Employee
// Compensation data") on its open data portal (data.cityofsacramento.org): one table, payroll/
// FeatureServer/0 on services5.arcgis.com. The item's description: "City of Sacramento payroll data
// for the last three calendar years. This data is displayed by a unique employee identifier, time
// off code, and pay period." Read on December 15, 2026:
//
// - 1,409,348 earnings lines with KEY1 (a numeric employee identifier, six to ten digits; the file
//   has no name column), Business_Title, Division_Name, Department_Name, Earning_Code,
//   Description, Pay_End_Date, Year (the calendar year of Pay_End_Date) and Amount (text, cast to a
//   number on the server). No blanks in any column.
// - Pay periods ending January 1, 2021 to December 31, 2023: biweekly periods (27 ending in 2021,
//   from January 1, 26 in 2022 and in 2023) and, at each month's end, a monthly payroll of about
//   700 to 850 people under the department "SCERS Pension Payroll" (the Sacramento City Employees'
//   Retirement System), whose only lines are four pension codes. The data were last edited on
//   January 18, 2024; the item was last modified on November 25, 2026.
// - 284 earning codes, each with one description; 13 of them are described only as "Other Pay".
// - No pay rate, annual salary, hire or separation date, hours, full- or part-time field or
//   appointment type.
//
// Names are never downloaded: the file has none. KEY1 is read only inside sums computed on the
// City's server (outStatistics grouped by KEY1, department, division, title and earning code), so
// each person's pay arrives already summed for the year; it stays in memory and never reaches the
// output. Every other figure is a count or sum the server computes.
//
// Robots (checked December 15, 2026, with the project's User-Agent): services5.arcgis.com answers
// /robots.txt with ArcGIS's own HTTP 403 "Invalid URL" (no robots.txt; RFC 9309 treats a 4xx as
// none; no CDN challenge), as the Sacramento checkbook found on December 14, 2026; www.arcgis.com
// serves "User-agent: *" with no Disallow; data.cityofsacramento.org has one "*" group (Crawl-delay
// 60, Disallows for /sites/, /admin/, /sessions/, /groups/, /people/, /workspace/) and nothing is
// fetched from it. No group names our agent or any of Claude's. The query endpoint answers
// directly: no login, form, banner or terms to click. Two seconds between requests.
//
// Terms (docs/data-terms.md, "City of Sacramento open data", B, accepted): the item's license
// field sends users to the City's Open Data Policy, whose Open Data Terms of Use say machine use is
// acceptance and ask users to indemnify, defend and hold harmless the City, with venue in
// Sacramento County. The site's owner accepted those terms on December 14, 2026
// (data/checkbooks/LICENSES.md, "Note on Sacramento's terms").
import type { PayKind } from "../lib/types.ts";
import { arcgisQueryUrl } from "../../lib/arcgis.ts";

export const SAC = {
  code: "sacramento",
  placeId: "0664000",
  name: "Sacramento",
  publisher: "City of Sacramento",
  layer:
    "https://services5.arcgis.com/54falWtcpty3V47Z/arcgis/rest/services/payroll/FeatureServer/0",
  item: "1884a7c3c1df47839ff582a267a1fcee",
  itemUrl:
    "https://www.arcgis.com/sharing/rest/content/items/1884a7c3c1df47839ff582a267a1fcee?f=json",
  pageUrl: "https://data.cityofsacramento.org/datasets/1884a7c3c1df47839ff582a267a1fcee_0/about",
  firstYear: 2021,
  lastYear: 2023,
  /** The layer's maxRecordCount: rows a page. */
  pageSize: 2000,
  /** No crawl delay is published for the service; we keep two seconds between requests. */
  pauseMs: 2000,
  rawDir: "data/raw/payroll/sacramento",
  /** The monthly pension payroll the file lists as a department: not pay to employees. */
  pensionDepartment: "SCERS Pension Payroll",
  itemSourceId: "payroll-sacramento-item",
  layerSourceId: "payroll-sacramento-layer",
  rowsSourceId: "payroll-sacramento-pay-by-person",
  codesSourceId: "payroll-sacramento-totals-by-code",
  departmentsSourceId: "payroll-sacramento-totals-by-department",
  periodsSourceId: "payroll-sacramento-totals-by-period",
  peopleSourceId: "payroll-sacramento-people",
  marchSourceId: "payroll-sacramento-people-march",
} as const;

export const SAC_YEARS: readonly number[] = Array.from(
  { length: SAC.lastYear - SAC.firstYear + 1 },
  (_, i) => SAC.firstYear + i,
);

/**
 * The biweekly pay period that includes March 12, the day Census's survey counts (each period is
 * the 14 days ending on its Pay_End_Date): February 27 to March 12, 2021; March 12 to 25, 2022;
 * March 11 to 24, 2023.
 */
export const SAC_MARCH_PERIOD: ReadonlyMap<number, string> = new Map([
  [2021, "2021-03-12"],
  [2022, "2022-03-25"],
  [2023, "2023-03-24"],
]);

const query = (params: Record<string, string>) => arcgisQueryUrl(SAC.layer, params);

/** The amount as a number: the table stores it as text. */
export const AMOUNT = "CAST(Amount AS FLOAT)";

/** The columns a person's pay is summed by. KEY1 is the employee identifier; there is no name. */
export const GROUP_FIELDS = [
  "KEY1",
  "Department_Name",
  "Division_Name",
  "Business_Title",
  "Earning_Code",
] as const;

/** Lines, amount and the latest pay period of each group. */
export const ROW_STATISTICS = JSON.stringify([
  { statisticType: "count", onStatisticField: "ObjectId", outStatisticFieldName: "lines" },
  { statisticType: "sum", onStatisticField: AMOUNT, outStatisticFieldName: "paid" },
  { statisticType: "max", onStatisticField: "Pay_End_Date", outStatisticFieldName: "last_paid" },
]);

/**
 * One page of a year's pay, summed on the server by employee identifier, department, division,
 * title and earning code, in a fixed order so a rerun gets the same bytes.
 */
export const rowsParams = (year: number, page: number): Record<string, string> => ({
  where: `Year='${year}'`,
  outStatistics: ROW_STATISTICS,
  groupByFieldsForStatistics: GROUP_FIELDS.join(","),
  orderByFields: GROUP_FIELDS.join(","),
  resultOffset: String(page * SAC.pageSize),
  resultRecordCount: String(SAC.pageSize),
});
export const rowsUrl = (year: number, page: number) => query(rowsParams(year, page));

/** The table's row count. */
export const countUrl = query({ where: "1=1", returnCountOnly: "true" });

/** The layer's own description: its fields and when its data were last edited. */
export const layerUrl = `${SAC.layer}?f=json`;

const SUMS = JSON.stringify([
  { statisticType: "count", onStatisticField: "ObjectId", outStatisticFieldName: "lines" },
  { statisticType: "sum", onStatisticField: AMOUNT, outStatisticFieldName: "paid" },
]);

/** Lines and amount by year and earning code (with its description), on the server. */
export const codesUrl = query({
  where: "1=1",
  outStatistics: SUMS,
  groupByFieldsForStatistics: "Year,Earning_Code,Description",
  orderByFields: "Year,Earning_Code,Description",
});

/** Lines and amount by year and department, on the server. */
export const departmentsUrl = query({
  where: "1=1",
  outStatistics: SUMS,
  groupByFieldsForStatistics: "Year,Department_Name",
  orderByFields: "Year,Department_Name",
});

/** Earning codes that aren't pay (NOT_PAY below), for the where clauses. */
const notPayList = () =>
  [...SAC_EARNING_CODES]
    .filter(([, k]) => k === null)
    .map(([c]) => `'${c}'`)
    .join(",");

/** Employees' lines (not the pension payroll, no code that isn't pay). */
const employeesWhere = () =>
  `Department_Name<>'${SAC.pensionDepartment}' AND Earning_Code NOT IN (${notPayList()})`;

/** Lines and pay by year and pay period end date, employees only, on the server. */
export const periodsUrl = () =>
  query({
    where: employeesWhere(),
    outStatistics: SUMS,
    groupByFieldsForStatistics: "Year,Pay_End_Date",
    orderByFields: "Pay_End_Date",
  });

/** How many distinct employee identifiers have a line in the year (not the pension payroll). */
export const peopleUrl = (year: number) =>
  query({
    where: `Year='${year}' AND Department_Name<>'${SAC.pensionDepartment}'`,
    outFields: "KEY1",
    returnDistinctValues: "true",
    returnCountOnly: "true",
  });

/** How many distinct employees were paid in the pay period that includes March 12. */
export const marchUrl = (year: number) =>
  query({
    where: `Pay_End_Date = DATE '${SAC_MARCH_PERIOD.get(year)}' AND ${employeesWhere()}`,
    outFields: "KEY1",
    returnDistinctValues: "true",
    returnCountOnly: "true",
  });

// ---------- Earning codes ----------
//
// Every earning code in the file, 2021 to 2023 (codes.json); an unlisted one stops the run. The
// file's own description of each code decides: regular pay is base pay and paid leave (the shared
// rule), overtime is pay for hours beyond the schedule at any rate or premium, and other pay is
// everything else paid to the employee. The 13 codes the City describes only as "Other Pay" are
// other pay: the file doesn't say more.

const REGULAR = [
  "REG", // Regular
  "FRG", // Fire Regular Pay
  "DLY", // Daily
  // Hours reported over or under the standard: adjustments to regular pay (they nearly cancel).
  "OSH", // Over Standard Hours Reported
  "USH", // Under Standard Hours Reported
  // Holidays and paid leave.
  "HOL", // Holiday
  "HEU", // Holiday Earned Useage
  "HYA", // Holiday Accrued Usage
  "HPE", // Holiday Earned PERSable
  "VAC", // Vacation
  "PTO", // Personal Time Off
  "PT5", // Personal Time Off Rep15
  "PTA", // PTA - Paid Time Additional
  "PCL", // Paid City Leave
  "ATO", // Additional Time Off
  "ATS", // AddtlTimeSupplemental
  "APS", // Addtl Pol Supplemental Timeoff
  "CTO", // Comp Time (used)
  "FCT", // Fire Comp Time Use
  "RSK", // Sick Pay
  "RCP", // Recuperation Time
  "PPL", // Probationary Paid Leave
  "CIL", // Critical Incident Leave
  "EML", // Emergency Leave
  "EFL", // Expanded Family Leave
  "CSA", // CA COVID Sick Leave Category A
  "CSB", // CA COVID Sick Leave Category B
  "CSC", // COVID-School/Daycare Closures
  "CSF", // COVID-Sick Family Care
  "CSI", // COVID-65 or Immunocompromised
  "CSK", // COVID-Sick
  "CSL", // CA COVID Sick Leave
  "CSR", // COVID-Shelter
  "CSV", // CA COVID Sick Leave (Variable)
  "OSA", // Cal/OSHA Mandated Quarantine
  "JRY", // Jury Duty
  "FJY", // Fire Jury Duty
  "MIL", // Military
  "UNP", // Union Activity
  // Unpaid time, recorded at $0.
  "AWP", // Absent Without Pay
  "MWP", // Military Leave Without Pay
];

const OVERTIME = [
  "OVT", // Overtime 1.5x rate
  "OVR", // OT 1.0x rate
  "OV5", // OT 1.05x rate (5% OOC w sick)
  "OVS", // Overtime Sgts and Supervisors
  "POT", // Police Overtime
  "FOT", // Fire Overtime
  "OBC", // Battalion Chief Overtime
  "OFP", // FPO Overtime
  "OTF", // Field Training Officer OT
  "OTP", // Overtime Training Pay Park Rgr
  "OTT", // Telephone Overtime
  "OMQ", // Overtime Medical Quality Train
  "DBL", // Doubletime
  "CLB", // Callback
  "UAS", // Uncovered Additional Shift
  // FLSA overtime for fire schedules.
  "FSL", // FLSA Pay PERS
  "NFL", // FLSA Pay Non PERS
  "PSL", // FLSA Pay
  // Overtime worked out of class, or with a hazardous materials, rescue, crane or shift premium.
  ...[
    3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 16, 19, 20, 21, 23, 24, 25, 26, 30, 33, 35, 40, 42, 43,
    50, 60,
  ].map(
    (p) => `${String(p).padStart(2, "0")}O`, // "5% Out of Class Overtime" and so on
  ),
  "FCO", // Fire Out of Class Overtime
  "HOO", // Haz Mat 5% Out of Class OT
  "HOT", // HazMat 5% Overtime
  "OHT", // HazMat 2.5% Out of Class OT
  "OZB", // HazMat 2.5% Overtime
  "ORT", // RSQ 2.5% Out of Class Overtime
  "ROB", // Rescue 2.5% Overtime
  "ROT", // Rescue 5% Overtime
  "ICO", // Crane/Backhoe Overtime
  "SCO", // Shift Differential Crane/Bk OT
  "NS2", // Night Shift Premium Overtime
  "SS2", // Shift Differential Overtime
  "OSO", // Out of Class Shift Differ OT
  // Fire overtime worked down a rank, or on a 40-hour assignment paid as a 56-hour one.
  "EZP", // OT WRKDWN AS AOP 5% HAZMAT
  "HBF", // OT WRKDWN AS FFP 2.5% HAZMAT
  "HBP", // OT WRKDWN AS AOP 2.5% HAZMAT
  "HZP", // OT WRKDWN AS FFP 5% HAZMAT
  "RQP", // OT WRKDWN AS FFP 5% RESCUE
  "WRB", // OT WRKDWN AS FF 2.5% RESCUE
  "WRQ", // OT WRKDWN AS FF 5% RESCUE
  "VOT", // FA OT 40hr working as 56hr
  "VO5", // FA OOC OT 40hr as a 56hr
  "VHC", // FA Haz 5% OT 40hr as 56hr
  "VHT", // FA Haz2.5 + 5%OOC OT 40 as 56
  "VOR", // FA Rsq2.5% OT 40hr as a 56hr
  "VZH", // FA Haz 2.5% OT 40hr as a 56hr
];

const OTHER = [
  // Out-of-class pay (working in a higher classification) and working down a rank.
  "O03",
  "O04",
  "O05",
  "O06",
  "O07",
  "O08",
  "O09",
  "O10",
  "O11",
  "O12",
  "O13",
  "O14",
  "O15",
  "O16",
  "O18",
  "O19",
  "O20",
  "O21",
  "O23",
  "O24",
  "O25",
  "O26",
  "O27",
  "O30",
  "O33",
  "O35",
  "O37",
  "O39",
  "O40",
  "O41",
  "O43",
  "O46",
  "O50",
  "O59",
  "O60",
  "FOC", // Fire Out of Class
  "OCN", // OutofClassNight
  "OCS", // Out of Class Shift Differentia
  "HOB", // HazMat 2.5% Out of Class
  "HZO", // HazMat 5% Out of Class
  "RC", // Rescue 5% Out of Class
  "RCB", // Rescue 2.5% Out of Class
  "FAW", // Work Down to App Opr
  "FFW", // Work Down to Fire Fighter
  "PAW", // Work Down to FAO Paramedic
  "PFW", // Work Down to FF Paramedic
  // Premiums, differentials and special assignment pay.
  "HZ", // HazMat 5% Regular
  "HZB", // HazMat 2.5% Regular
  "RQ", // Rescue  5%
  "RQB", // Rescue 2.5% Regular
  "PHB", // Preceptor Hazmat 12%
  "PHZ", // Preceptor Hazmat 14.5%
  "PRB", // Preceptor Rescue 12%
  "PRQ", // Preceptor Resque 14.5%
  "FMA", // Medic Assignment Pay
  "FPM", // Primary Paramedic
  "FPR", // Fire Preceptor Pay
  "FTO", // FTO Worked
  "TOP", // Training Officer Pay
  "MTR", // Mentoring Pay
  "MQT", // Medical Quality Training
  "NS1", // Night Shift Premium
  "NST", // Night Shift Training Premium
  "SS1", // Shift Differential
  "SST", // Swing Shift Training Premium
  "SCB", // Shift Differential Crane/Bk
  "ICB", // Crane/Backhoe Worked
  "CAN", // Canine
  "ERP", // Emergncy Respnse Public Safety
  "USC", // Unscheduled Shift Change
  // Standby and on-call pay.
  "SB9", // L39B and C Standby
  "SBA", // $65 Standby
  "SBB", // Standby Base
  "SBP", // Telephone Standby
  "SBY", // Standby
  "STB", // Standby - Police
  "OCP", // On Call Pay
  // Certificates and incentives.
  "AC2",
  "AC4",
  "AC6",
  "AMC",
  "TC2",
  "TC4",
  "TMC", // Auto and Truck ASE Certs
  "I01", // Advanced Emission Specialist
  "I11", // Undercar Specialist
  "IAR", // WCISA Tree Wkr / Arborist
  "IBI", // Building Inspector Incentives
  "IBL", // Bilingual Incentive
  "ICC", // Crane Operator Certificate
  "IEL", // Electrical Certificate
  "IFL", // Forklift Operator
  "IG1", // General Intern Recruitment Inc
  "IHP", // High Pressure Operator Cert
  "IHV", // HVAC Ceritificate
  "INT", // Notary Incentive Certificate
  "IQ1", // Aquatics Recruitment Incentive
  "IQ2", // Aquatics Retention Incentive
  "IT2", // Instrumentation Tech Grade 2
  "IT3", // Instrumentation Tech Grade 3
  "IYC", // Yamas Computer Operator Cert
  "WT2",
  "WT3",
  "WT4",
  "WT5", // Water Treatment CAT2 to CAT5
  "WW2", // Waste Water Operator CAT2
  "DCP", // Drone Certification Pay
  "PEP", // Professional Enrichment
  // Allowances and flex credits paid through payroll.
  "CAR", // Car Allowance
  "CCA", // City Council Allowance
  "EXP", // Expense Allowance
  "TEC", // Tech Allowance
  "TOL", // Tool Allowance
  "TRA", // Transportation Allow 1
  "UN3",
  "UN4",
  "UN7",
  "UN8", // Uniform Allowance $20, $22, Fire 35.00, $35
  "UP1",
  "UP3",
  "UP4",
  "UP5",
  "UP7", // Uniform Allow ... PEPRA
  "HBS", // Residency
  "FLS", // Flex Credits % of Salary
  "FLW", // Flex Credit - Add Flat Amount
  "FLX", // Flex Credits Flat Amount
  "457", // 457 Agreement Pay
  "SC1", // SCERS $50
  // Payoffs of leave and time banks.
  "VAP", // Vacation Payoff
  "SIP", // Sick Payoff
  "CTP", // Comp Time Payoff
  "ATP", // Additional Time Off Payoff
  "ASP", // ATS Payoff
  "PCP", // Paid City Leave Payoff
  "FHP", // Fire Earned Holiday Payoff
  "HCA", // Holiday Credit Accrued Payoff
  "HCE", // Holiday Credit Earned Payoff
  "ILV", // In Lieu Vacation
  "IPC", // In Lieu Paid City Leave
  "LP1", // Longevity Payoff 20 Years
  "LP2", // Longevity Payoff 25 Years
  // Retroactive pay and bonuses.
  "RRG", // Retro Base Pay Hours
  "RNP", // Retro Not Subject to PERS
  "ROE", // Retro Offset Earnings
  "RSP", // Retro Special Compensation
  "BNS", // Bonus or Lump Sum Payment
  // Police supplemental employment.
  "SMS", // Supp Manager as Sergeant
  "SOO", // Supp Emp Officer as Officer
  "SOS", // Supp Emp Ofc as Sgt
  "SRO", // Supp Emp Res Ofc as Officer
  "SSO", // Supp Emp Sgt as Ofc
  "SSS", // Supp Emp Sgt as Sgt
  // Described by the City only as "Other Pay".
  "BRV",
  "CAT",
  "FBV",
  "FID",
  "HRH",
  "IOD",
  "ISL",
  "PAR",
  "RIP",
  "SET",
  "SIK",
  "SUS",
  "ZPA",
];

/**
 * Not pay to an employee, left out:
 * - The pension payroll's four codes ("Pension - Benefit Plan Contrib" and the like), paid monthly
 *   under the department "SCERS Pension Payroll" and nowhere else.
 * - CompTime Accrued: hours banked instead of overtime pay, valued when earned but paid only when
 *   used (Comp Time) or paid off (Comp Time Payoff), which are both counted.
 * - City Take-Home Vehicle - Non$$: the value of using a City vehicle, not money paid.
 */
const NOT_PAY = ["1FB", "1FP", "1MC", "1SF", "CTA", "CTV"];

export const SAC_EARNING_CODES: ReadonlyMap<string, PayKind | null> = (() => {
  const m = new Map<string, PayKind | null>();
  const add = (list: readonly string[], kind: PayKind | null) => {
    for (const c of list) {
      if (m.has(c)) throw new Error(`Earning code mapped twice: ${c}`);
      m.set(c, kind);
    }
  };
  add(REGULAR, "regular");
  add(OVERTIME, "overtime");
  add(OTHER, "other");
  add(NOT_PAY, null);
  return m;
})();

/** The pay-type hook: undefined (an unmapped code) stops the run. */
export const sacPayKind = (code: string) => SAC_EARNING_CODES.get(code);

// ---------- Words ----------

/** What the file includes and leaves out: the item's description and what the file holds. */
export const SAC_COVERAGE = {
  includes: [
    'In the City\'s words, "City of Sacramento payroll data for the last three calendar years", "displayed by a unique employee identifier, time off code, and pay period": every earnings line of the City\'s biweekly payroll, by department, division, business title, earning code and pay period, for pay periods ending January 1, 2021 to December 31, 2023.',
    "Every City department: Police, Fire, the Department of Utilities (water, wastewater and drainage), Public Works (with garbage and recycling collection, streets and parking), Parks and Recreation (with recreation aides, youth aides and lifeguards), Community Development, Convention and Cultural Services, Community Response, Technology (with the 311 call center), Finance, Human Resources, the City Manager's office, the Mayor and Council, and the offices of the City Attorney, City Auditor, City Clerk and City Treasurer.",
  ],
  excludes: [
    'The monthly pension payroll the file lists as a department, "SCERS Pension Payroll" (the Sacramento City Employees\' Retirement System): about 700 to 850 people a month, paid about $2 million a year, whose only lines are pension benefit plan contributions. They are pension payments, not pay to employees, and are left out.',
    "Two earning codes that aren't money paid: comp time accrued (hours banked instead of overtime pay, counted when they are used or paid off) and the value of a City take-home vehicle.",
    "Governments in Sacramento with payrolls of their own, such as Sacramento County, the Sacramento Municipal Utility District, Sacramento Regional Transit and the school districts.",
    "Employer costs that aren't pay, such as pension contributions and health insurance: the file holds only earnings.",
  ],
};

export const SAC_GAPS = [
  {
    topic: "age" as const,
    text: "Age isn't in the City's payroll file, so the site can't show how old the workforce is or how many are near retirement.",
  },
  {
    topic: "benefits" as const,
    text: "Benefits aren't in the payroll file: pension contributions, health insurance and other employer costs come on top of wages.",
  },
  {
    topic: "hours" as const,
    text: "Hours worked aren't published, only the pay for them.",
  },
  {
    topic: "demographics" as const,
    text: "The file doesn't say employees' sex, race or ethnicity.",
  },
  {
    topic: "other" as const,
    text: "The file has no pay rate and no hire date, so full-time salaries and years of service can't be shown; no full-time or part-time field and no appointment type, so neither the schedule nor temporary appointments can be counted; and no date anyone joined or left, so the employees counted are everyone paid regular pay during the year, not those on the payroll on December 31. The City publishes only the last three calendar years, 2021 to 2023, and hasn't updated the file since.",
  },
];

export const SAC_DEFINITIONS = {
  headcount:
    "Employees are everyone the City paid regular pay (salary or hourly wages, paid leave and holidays included) for pay periods ending in the calendar year, each counted once by the file's employee identifier, including people who joined or left during the year and seasonal staff. The file has no date anyone joined or left, so who was on the payroll on December 31 can't be told apart. The file gives each person one department, division and business title, the same on every line in all three years, and each person is counted there.",
  salary:
    "Full-time salaries can't be shown: the City's payroll file has no pay rate or annual salary, only the amounts paid on each earnings line. Tables show the average wages paid instead.",
  wages:
    'Wages are what the City paid for the pay periods ending in the calendar year, by earning code. Regular pay is regular, fire regular and daily pay and paid leave (vacation, holidays, personal time off, paid city leave, comp time used, COVID and emergency leave, jury duty and military leave), with the adjustments for hours reported over or under the standard. Overtime is pay for hours beyond the schedule at any rate, including police and fire overtime, callback, FLSA pay on fire schedules, uncovered additional shifts and overtime with an out-of-class or other premium. Other pay is out-of-class pay, shift differentials, hazardous materials, rescue, paramedic and training premiums, standby and on-call pay, certificate and incentive pay, allowances and flex credits paid through payroll, payoffs of vacation, sick leave, comp time and holiday credit, retroactive pay, bonuses, police supplemental employment, and 13 codes the file describes only as "Other Pay". Comp time accrued and the value of a take-home vehicle, which aren\'t money paid, are left out, as is the pension payroll. Corrections can make a figure negative.',
  tenure: "Years of service can't be shown: the City's payroll file has no hire dates.",
};

/** The City's Open Data Terms of Use, accepted by the site's owner (docs/data-terms.md). */
export const SAC_TERMS =
  "Public record published by the City of Sacramento on its open data portal; no license is attached. The item's license field reads: 'All maps and data provided are subject to Terms of Use identified in the City of Sacramento Open Data Policy at https://www.cityofsacramento.org/transparency. The map and data are provided for informational purposes only.' The City's Open Data Terms of Use (https://www.cityofsacramento.gov/content/dam/portal/it/gis/open-data/OpenDataTermsOfUse.pdf) say that machine-consuming, or downloading and using, the data is acceptance, disclaim all warranties, ask users to indemnify, defend and hold harmless the City and set venue in Sacramento County; they grant no license and reserve the City's rights. The site's owner accepted these terms on December 14, 2026 (data/checkbooks/LICENSES.md). Nothing was clicked or submitted: the data were read through the public query API as counts and sums computed on the City's server.";

/**
 * People paid regular pay in the year / Census ASPEP city-government employees: 1.22 to 1.26 for
 * 2021 to 2023 (run.ts prints them, and stops if the figures quoted below stop holding).
 */
export const SAC_ASPEP_BAND = {
  min: 1.15,
  max: 1.35,
  justification:
    "Census counts the people paid for the one pay period that includes March 12. The City's own file pays 4,401 to 4,580 people for that pay period, 0.97 to 1.00 times Census's count, so the two cover the same government. Over a whole year the file pays more people, because it counts everyone who joined or left during the year and staff who work only part of it: Parks and Recreation alone pays 1,335 to 1,491 people a year, most of them recreation aides, youth aides and lifeguards, against the 729 to 923 parks and recreation employees Census counts in March.",
};

/**
 * The year's wages / Census's one-month March payroll: 11.80 to 12.22 for 2021 to 2023 (run.ts
 * prints them, and stops if the figures quoted below stop holding).
 */
export const SAC_WAGE_BAND = {
  min: 11.4,
  max: 12.6,
  justification:
    "Census's March payroll is the City's gross pay for the month, overtime and other pay included: the file's pay for the biweekly pay period that includes March 12, scaled from its 14 days to March's 31, comes to 0.97 to 1.01 times it. A year of the file is 26 biweekly pay periods (27 in 2021), about twelve months, so its wages come to about 12 times Census's March payroll. The file holds no pension or health insurance costs, and the pension payroll is left out: every figure is pay to an employee.",
};
