// Los Angeles checkbook: npx tsx pipeline/checkbooks/la/run.ts [--offline] [--review] [--rules]
// Reads the Controller's Checkbook L.A. Data (controllerdata.lacity.org pggv-e4fn) for FY2018 to the
// latest complete fiscal year, summed on the portal, checks each year against the portal's own
// total for the year, Census city-government general expenditure and the audited governmental-funds
// expenditures in the FY2025 ACFR, and writes data/checkbooks/0644000.json. Field meanings are in
// config.ts.
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import type {
  CheckbookFile,
  CheckbookReconciliation,
  CheckbookYear,
} from "../../../schema/checkbook.ts";
import type { Source } from "../../../schema/types.ts";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { sortedManifest } from "../../lib/manifest.ts";
import { centsToDollars } from "../lib/apportion.ts";
import { assembleYear, type AgencyInput, type CategoryInput } from "../lib/assemble.ts";
import { censusStateSpending } from "../lib/census.ts";
import { checkRules, mapCategory, UNMAPPED_RULE } from "../lib/category-map.ts";
import { fiscalPeriodMonth, readableAgencyName } from "../lib/normalize.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees, classifyPayee } from "../lib/privacy.ts";
import { internalChecks, ratioChecks, sourceTotalCheck } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { LA_CATEGORY_RULES } from "./categories.ts";
import {
  LA,
  LA_ACFR,
  LA_AGENCY_NAMES,
  LA_MISSING_YEARS,
  LA_PRIVACY,
  NO_DEPARTMENT,
  laCleanName,
} from "./config.ts";
import {
  acfrRelPath,
  fetchAcfr,
  fetchLaYear,
  politeFetch,
  yearDir,
  type LaYearData,
} from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

export const paymentsSourceId = (fy: number) => `la-checkbook-fy${fy}`;
export const ACFR_SOURCE = "la-acfr-fy2025";

/** Acronyms kept in capitals in department names. */
const ACRONYMS = new Set(["LA", "LAWA", "ADA"]);

export const agencyName = (raw: string): string => {
  const name = raw.replace(/\s+/g, " ").trim();
  if (name === "") return NO_DEPARTMENT;
  return LA_AGENCY_NAMES[name] ?? readableAgencyName(name.replace(/_/g, "-"), ACRONYMS);
};

/** What a payee is, for the category rules only: person, government, organization or unknown. */
export function payeeKind(raw: string): string {
  const cls = classifyPayee(laCleanName(raw), [], LA_PRIVACY);
  if (cls.bucket === "individual") return "person";
  if (cls.bucket === "candidate")
    return cls.kind === "government" ? "government" : cls.verified ? "organization" : "unknown";
  return "unknown";
}

/** The class the rules read: expenditure_type, or the account name where Harbor leaves it blank. */
export function lineClass(system: string, etype: string, account: string): string {
  if (etype !== "") return etype;
  if (system === "HARBOR-ERP" && account !== "") return account;
  return NO_CLASS;
}

/** Class and system labels for the two blank FY2024 lines (no system, class, payee or amount). */
export const NO_CLASS = "(no class recorded)";
export const NO_SYSTEM = "(no system recorded)";

/** Calendar month of a fiscal month: 1 = July ... 12 = June. */
export const periodMonth = (fy: number, period: number): string =>
  fiscalPeriodMonth(fy, period, LA.fiscalYearStartMonth);

const millions = (cents: number) =>
  `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 1e8).toLocaleString("en-US", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} million`;

interface Built {
  year: CheckbookYear;
  redaction: ReturnType<typeof assembleYear>["redaction"];
  portal: { cents: number; records: number };
}

const SYSTEM_NAMES: Readonly<Record<string, string>> = {
  FMS: "FMS (City departments)",
  LADWP: "Water and Power",
  "HARBOR-ERP": "Harbor",
  "LAWA-SAP": "Airports",
};

export function buildYear(d: LaYearData): Built {
  const fy = d.fiscalYear;
  const totalCents = d.ledger.reduce((s, r) => s + r.cents, 0);
  const records = d.ledger.reduce((s, r) => s + r.records, 0);

  // The portal's own total: every line of the fiscal year, by payment system and status.
  const portal = {
    cents: d.total.reduce((s, t) => s + t.cents, 0),
    records: d.total.reduce((s, t) => s + t.records, 0),
  };
  if (portal.records !== records)
    throw new Error(`FY${fy}: ${records} rows in the ledger query, ${portal.records} in the total`);
  const statuses = new Set(d.total.map((t) => t.status.toUpperCase()));
  for (const s of statuses)
    if (!["PAID", "CANCELLED", ""].includes(s)) throw new Error(`FY${fy}: payment status ${s}`);
  const payeeCents = d.payees.reduce((s, p) => s + p.cents, 0);
  const payeeRecords = d.payees.reduce((s, p) => s + p.records, 0);
  if (payeeCents !== totalCents || payeeRecords !== records)
    throw new Error(
      `FY${fy}: the payee query sums to ${payeeCents} cents, the ledger ${totalCents}`,
    );
  const monthCents = d.monthly.reduce((s, m) => s + m.cents, 0);
  if (monthCents !== totalCents)
    throw new Error(`FY${fy}: months sum to ${monthCents} cents, total ${totalCents}`);
  // Lines without a fiscal month: only the blank lines of FY2024, with no amount.
  const noMonth = d.monthly.filter((m) => m.period < 1 || m.period > 12);
  if (noMonth.some((m) => m.cents !== 0))
    throw new Error(`FY${fy}: ${JSON.stringify(noMonth)} lines without a fiscal month carry money`);

  const kinds = new Map<string, string>();
  const kindOf = (payee: string) => {
    let k = kinds.get(payee);
    if (k === undefined) kinds.set(payee, (k = payeeKind(payee)));
    return k;
  };
  const agencies: AgencyInput[] = [];
  const categories: CategoryInput[] = [];
  const bySystem = new Map<string, number>();
  for (const r of d.ledger) {
    agencies.push({ name: r.dept, cents: r.cents, count: r.records });
    bySystem.set(r.system, (bySystem.get(r.system) ?? 0) + r.cents);
    const name = lineClass(r.system, r.etype, r.account);
    const code = r.system === "" ? NO_SYSTEM : r.system;
    const mapped = mapCategory(LA_CATEGORY_RULES, {
      code,
      name,
      agency: agencyName(r.dept),
      program: r.account,
      payeeType: kindOf(r.payee),
    });
    categories.push({ code, name, ...mapped, cents: r.cents });
  }
  const unmapped = categories
    .filter((c) => c.rule === UNMAPPED_RULE)
    .reduce((s, c) => s + Math.abs(c.cents), 0);
  if (unmapped > MAX_UNMAPPED_SHARE * totalCents)
    throw new Error(
      `FY${fy}: ${(unmapped / totalCents).toFixed(4)} of dollars are in unmapped classes: ${[
        ...new Set(
          categories.filter((c) => c.rule === UNMAPPED_RULE).map((c) => `${c.code} ${c.name}`),
        ),
      ].join(", ")}`,
    );

  const payees = buildPayees(
    d.payees.map((p) => ({ name: p.payee, cents: p.cents })),
    totalCents,
    LA_PRIVACY,
    LA.topPayees,
    (spelling) => spelling,
  );
  printHeldForReview(fy, payees.heldForReview);

  const monthly = d.monthly
    .filter((m) => m.period >= 1 && m.period <= 12)
    .map((m) => ({ month: periodMonth(fy, m.period), cents: m.cents }));

  const negative = d.ledger.filter((r) => r.cents < 0).reduce((s, r) => s + r.cents, 0);
  const cancelled = d.total
    .filter((t) => t.status.toUpperCase() === "CANCELLED")
    .reduce((s, t) => s + t.cents, 0);
  const receipt = (query: string, note?: string) => ({
    sourceId: paymentsSourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const systems = ["FMS", "LADWP", "HARBOR-ERP", "LAWA-SAP"]
    .filter((s) => bySystem.has(s))
    .map((s) => `${SYSTEM_NAMES[s]} ${millions(bySystem.get(s)!)}`)
    .join(", ");
  const notes: string[] = [
    `Counts are payment lines as published (${records.toLocaleString("en-US")} this year), not checks: a payment charged to several accounts is one line per account.`,
    `By payment system: ${systems}.`,
    `Cancelled payments are published as negative lines matching the paid ones (${millions(cancelled)} this year) and are netted in every figure; summed by department, class, account and payee, negative amounts come to ${millions(negative)}.`,
  ];
  if (fy === 2022)
    notes.push(
      "Los Angeles World Airports' own payment system (LAWA-SAP) stops on October 28, 2021: this year holds four months of its lines, and later years none.",
    );
  if (fy > 2022)
    notes.push(
      "Los Angeles World Airports' own payment system (LAWA-SAP) has no lines this year: they stop on October 28, 2021. The few Airports lines that remain come from the City's FMS.",
    );
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: LA.fiscalYearStartMonth,
    kind: "City",
    complete: fy <= LA.lastYear,
    precision: 1,
    totalCents,
    paymentCount: records,
    agencies,
    agencyName,
    categories,
    payees,
    monthly,
    receipts: {
      total: receipt(
        d.receipts.total,
        `Every line with fiscal_year ${fy}, dollar_amount summed by data_source and payment_status.`,
      ),
      byAgency: receipt(
        d.receipts.ledger,
        "Summed by payment system, department, expenditure class, account and vendor; departments as published.",
      ),
      byCategory: receipt(
        d.receipts.ledger,
        "Payment system and expenditure class (or, for Harbor lines without one, the account) mapped by the rules in pipeline/checkbooks/la/categories.ts, which also read the account and what the payee is.",
      ),
      payees: receipt(d.receipts.payees, "Summed by vendor_name."),
      monthly: receipt(d.receipts.monthly, "Summed by fiscal_month_number (1 = July)."),
    },
    notes,
  });
  return { year, redaction, portal };
}

/** Throw unless the cached ACFR prints every governmental-funds total used here. */
function checkAcfr(path: string): void {
  const text = execFileSync("pdftotext", ["-layout", path, "-"], {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
  if (!/Changes in Fund Balances - Governmental Funds/.test(text))
    throw new Error("ACFR: the ten-year governmental funds table was not found");
  for (const [fy, t] of Object.entries(LA_ACFR.totalExpendituresThousands))
    if (!text.includes(t.toLocaleString("en-US")))
      throw new Error(`ACFR: total expenditures ${t} for FY${fy} not found in the PDF`);
}

const saveManifest = (manifest: Parameters<typeof sortedManifest>[0]) =>
  writeJsonIfChanged(
    join(REPO_ROOT, "data", "raw-manifests", `checkbooks-${LA.code}.json`),
    sortedManifest(manifest),
  );

async function main(): Promise<void> {
  checkRules(LA_CATEGORY_RULES);
  const options = runOptions(LA.code);
  options.fetchImpl = politeFetch(LA.crawlDelayMs);
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (let fy = LA.firstYear; fy <= LA.lastYear; fy++) {
    const d = await fetchLaYear(options, fy);
    if (!options.offline) await saveManifest(options.manifest);
    const built = buildYear(d);
    years.push(built.year);
    redactions.push(built.redaction);
    reconciliation.push(...internalChecks(built.year, paymentsSourceId(fy)));
    const check = sourceTotalCheck(
      built.year,
      centsToDollars(built.portal.cents),
      paymentsSourceId(fy),
    );
    reconciliation.push({
      ...check,
      note: `${check.note} The portal's own total for fiscal_year ${fy} (${built.portal.records.toLocaleString("en-US")} lines, the same count as the department and account query), summed by payment system and status: ${d.receipts.total}`,
    });
    sources.push(
      sourceFromManifest(options.manifest, `${yearDir(fy)}/`, {
        id: paymentsSourceId(fy),
        name: "Los Angeles City Controller, Checkbook L.A. Data",
        dataset: `Checkbook L.A. Data (controllerdata.lacity.org pggv-e4fn), fiscal_year ${fy}, summed on the portal by payment system, department, expenditure class, account and vendor, by vendor, by fiscal month, and by payment system and status (SoQL queries; the receipts give each URL)`,
        url: LA.datasetUrl,
        coversYear: fy,
        terms: LA.terms,
      }),
    );
    console.log(
      `FY${fy}: $${built.year.total.toLocaleString("en-US")} from ${built.portal.records.toLocaleString("en-US")} lines`,
    );
  }

  const acfrPath = await fetchAcfr(options);
  checkAcfr(acfrPath);
  const acfr = new Map<number, { amount: number; sourceId: string }>();
  for (const [key, thousands] of Object.entries(LA_ACFR.totalExpendituresThousands))
    acfr.set(Number(key), { amount: thousands * 1000, sourceId: ACFR_SOURCE });
  sources.push(
    sourceFromManifest(options.manifest, acfrRelPath(), {
      id: ACFR_SOURCE,
      name: "Los Angeles City Controller, Annual Comprehensive Financial Report",
      dataset: `FY2025 ACFR, ${LA_ACFR.pages}, "Changes in Fund Balances - Governmental Funds, Modified Accrual Basis of Accounting, Last Ten Fiscal Years", Total Expenditures, FY2016-FY2025, in thousands: ${Object.entries(
        LA_ACFR.totalExpendituresThousands,
      )
        .map(([fy, t]) => `FY${fy} $${t.toLocaleString("en-US")}`)
        .join(", ")}`,
      url: LA_ACFR.url,
      coversYear: 2025,
      terms: `Public record (City of Los Angeles Controller, linked from ${LA_ACFR.pageUrl})`,
    }),
  );

  const census = censusStateSpending(REPO_ROOT, LA.placeId, "city_government");
  reconciliation.push(
    ...ratioChecks("census_ratio", years, census, {
      low: CENSUS_BAND.min,
      high: CENSUS_BAND.max,
      maxDrift: CENSUS_MAX_DRIFT,
      explanation: CENSUS_JUSTIFICATION,
      explainedYears: CENSUS_EXPLAINED,
    }),
    ...ratioChecks("state_ledger_ratio", years, acfr, {
      low: ACFR_BAND.min,
      high: ACFR_BAND.max,
      maxDrift: ACFR_MAX_DRIFT,
      explanation: ACFR_JUSTIFICATION,
      explainedYears: ACFR_EXPLAINED,
    }),
  );

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: LA.placeId,
    state: LA.state,
    name: LA.name,
    fiscalYearStartMonth: LA.fiscalYearStartMonth,
    basis: `The Los Angeles City Controller's Checkbook L.A. Data on controllerdata.lacity.org (pggv-e4fn), every line of fiscal years FY${LA.firstYear}-FY${LA.lastYear}, summed on the portal.`,
    coverage: {
      firstYear: LA.firstYear,
      lastYear: LA.lastYear,
      latestCompleteYear: LA.lastYear,
      missingYears: LA_MISSING_YEARS,
      scope: {
        includes: [
          "Payments recorded in the City's Financial Management System (the Council-controlled departments, the pension departments and the City's trust funds) and in the payment systems of the Department of Water and Power and the Harbor Department, by the City's fiscal year (July to June), from FY2018 (July 2017).",
          "Payments from Los Angeles World Airports' own payment system from July 2017 to October 28, 2021, its last line in the dataset, and the Airports lines recorded in the City's FMS (about $1-2 million a year after that).",
          "Power, water and fuel bought by the Department of Water and Power, its construction and bond payments, and its employee health plans.",
          "Amounts withheld from City employees' pay and passed on (income taxes, deferred compensation, dues, insurance), the pension departments' transfers to their investment custodian, and school fees and deposits the City collects for others.",
          "Liability payouts and settlements, refunds, and money passed to other public bodies (the Los Angeles Homeless Services Authority, Metro, the County) and to nonprofits.",
        ],
        excludes: [
          "Wages and salaries: the dataset holds payments to vendors and others, not payroll (only amounts withheld from pay and passed on).",
          "Payments from Los Angeles World Airports' own payment system after October 28, 2021: the dataset holds none after that date.",
          "Pension and retiree health benefits paid by the City's pension systems to retirees.",
          "Fiscal years before FY2018 (the dataset starts in July 2017) and FY2027, still in progress.",
          "Names the City withholds for privacy ('PRIVACY-' with the department), and names of people paid refunds, reimbursements, assistance and settlements: they are counted only as payments to individuals.",
        ],
      },
      censusRatioBand: {
        min: CENSUS_BAND.min,
        max: CENSUS_BAND.max,
        justification: `${CENSUS_JUSTIFICATION} This is the band set in pipeline/checkbooks/la/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: LA_NOTES,
  };
  await writeOutputs(LA.code, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${LA.placeId}.json: ${years.length} years, ${failed.length} failed checks`,
  );
  for (const r of reconciliation.filter((c) => c.ratio !== null))
    console.log(`${r.check} FY${r.fiscalYear}: ${r.ratio} ${r.status}`);
  if (process.argv.includes("--rules")) {
    // Console only: dollars by rule and class, to check the mapping by hand.
    for (const y of years)
      if (Array.isArray(y.byCategory))
        for (const cat of y.byCategory)
          for (const s of cat.stateCategories)
            console.log(
              `FY${y.fiscalYear}\t${cat.category}\t${s.rule}\t${s.code}\t${s.name}\t${s.amount}`,
            );
  }
}

const CENSUS_BAND = { min: 0.6, max: 1.1 } as const;
const CENSUS_MAX_DRIFT = 0.2;
const CENSUS_JUSTIFICATION =
  "Census city-government general expenditure counts City payroll, which is not in the checkbook, and the Airports' spending, which the checkbook holds only until October 2021; it leaves out what the checkbook holds beyond general spending: the Department of Water and Power's purchases and construction (a utility), amounts withheld from pay and passed on, the pension departments' transfers to their investment custodian, debt principal and money collected for others. As Census spending grew from $9.8 billion (FY2018) to $17.9 billion (FY2024) with payroll and Airports construction, the ratio fell.";
const CENSUS_EXPLAINED: Readonly<Record<number, string>> = {
  2018: "FY2018: Census general expenditure was $9.8 billion, before it grew to $12.0-17.9 billion in FY2020-FY2024 with payroll, pandemic relief and Airports construction, while the checkbook held a full year of Airports payments ($1.6 billion) and $3.4 billion of Water and Power payments, which Census counts as utility spending rather than general spending. So the ratio sits above the later years.",
  2019: "FY2019: Census general expenditure was $10.7 billion, before it grew to $12.0-17.9 billion in FY2020-FY2024 with payroll, pandemic relief and Airports construction, while the checkbook held a full year of Airports payments ($1.5 billion) and $3.3 billion of Water and Power payments, which Census counts as utility spending rather than general spending. So the ratio sits above the later years.",
};

const ACFR_BAND = { min: 0.85, max: 1.45 } as const;
const ACFR_MAX_DRIFT = 0.25;
const ACFR_JUSTIFICATION =
  "Expected gap: the checkbook holds the Department of Water and Power's and the Harbor Department's payments, the Airports' payments until October 2021 (enterprise funds, outside the governmental funds), amounts withheld from pay and passed on, and the pension departments' transfers to their investment custodian (fiduciary funds); the governmental funds' expenditures hold City payroll, which is not in the checkbook.";
const ACFR_EXPLAINED: Readonly<Record<number, string>> = {};

const LA_NOTES: string[] = [
  "The City's fiscal year runs July to June and is named for the year it ends: FY2025 is July 2024 to June 2025. Each year is every line with that fiscal_year.",
  "The dataset joins four payment systems: the City's Financial Management System (FMS), the Department of Water and Power (LADWP), the Harbor Department (HARBOR-ERP, a new system from FY2025) and Los Angeles World Airports (LAWA-SAP). The Airports system's lines stop on October 28, 2021, so FY2022 holds four months of them and FY2023-FY2026 none (only about $1-2 million a year of Airports lines from FMS); totals before and after are not comparable for that reason.",
  "Wages and salaries are not in the dataset. Amounts withheld from City employees' pay are, as payments to the bank that takes federal tax deposits, the City Treasurer's state tax account, the deferred compensation plan, relief associations and unions: $1.3-1.9 billion a year, counted as running agencies and never by person.",
  "The City Employees' Retirement System and Fire and Police Pensions record their transfers of trust money to their investment custodian (The Northern Trust Company), $1.3-1.7 billion a year, as payments; they are counted as transfers between City accounts. Pension benefits to retirees are not in the dataset.",
  "The Department of Water and Power's purchases of power, water and generating fuel ($0.8-2.0 billion a year) are counted as running agencies; its 'Other Directs and Rebates' class, which the dataset does not break down, is counted as other.",
  "Water and Power lines number 53,000-75,000 in FY2020-FY2022, against 85,000-122,000 in the other years, and their dollars fall to $1.7-2.5 billion from $3.0-5.3 billion; the dataset does not say why.",
  "Airports lines are published under one class and account, Supplies and Other Services, so they are counted as other.",
  "The City publishes some payees as 'PRIVACY-' followed by the department ('PRIVACY-LOS ANGELES HOUSING', 'PRIVACY-POLICE'); they are counted with payments to individuals, as withheld names.",
  "People are listed by name as payees in the City's data (refunds, reimbursements, settlements, assistance); they are counted only in payments to individuals.",
  "Amounts are dollars and cents, summed exactly on the portal; cancelled payments (negative lines) are netted.",
];

if (import.meta.url === `file://${process.argv[1]}`) await main();
