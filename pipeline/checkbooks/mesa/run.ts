// Mesa checkbook: npx tsx pipeline/checkbooks/mesa/run.ts [--offline] [--review] [--rules]
// Reads the City's Vendor Payments dataset (data.mesaaz.gov j7s9-qiuq) for FY2016 to the latest
// complete fiscal year, summed on the portal, checks each year against the portal's own total for
// the year, Census city-government general expenditure and the audited governmental-funds
// expenditures in the FY2025 ACFR, and writes data/checkbooks/0446000.json. Field meanings are in
// config.ts.
import type {
  CheckbookFile,
  CheckbookReconciliation,
  CheckbookYear,
} from "../../../schema/checkbook.ts";
import type { Source } from "../../../schema/types.ts";
import { join } from "node:path";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { sortedManifest } from "../../lib/manifest.ts";
import { centsToDollars } from "../lib/apportion.ts";
import { assembleYear, type AgencyInput, type CategoryInput } from "../lib/assemble.ts";
import { censusStateSpending } from "../lib/census.ts";
import { checkRules, mapCategory, UNMAPPED_RULE } from "../lib/category-map.ts";
import { fiscalPeriodMonth } from "../lib/normalize.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees, classifyPayee } from "../lib/privacy.ts";
import { internalChecks, ratioChecks, sourceTotalCheck } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { MESA_CATEGORY_RULES } from "./categories.ts";
import {
  MESA,
  MESA_ACFR,
  MESA_AGENCY_NAMES,
  MESA_MISSING_YEARS,
  MESA_PRIVACY,
  fiscalYearText,
  mesaCleanName,
  mesaPayeeType,
} from "./config.ts";
import {
  acfrRelPath,
  fetchAcfr,
  fetchMesaYear,
  politeFetch,
  yearDir,
  type MesaYearData,
} from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

export const paymentsSourceId = (fy: number) => `mesa-vendor-payments-fy${fy}`;
export const ACFR_SOURCE = "mesa-acfr-fy2025";

/** The label for rows published without a department. */
export const NO_DEPARTMENT = "Department not recorded";

export const agencyName = (raw: string): string => {
  const name = raw.replace(/\s+/g, " ").trim();
  if (name === "") return NO_DEPARTMENT;
  return MESA_AGENCY_NAMES[name] ?? name;
};

/** What a payee is, for the category rules only: person, government, organization or unknown. */
export function payeeKind(raw: string): string {
  const type = mesaPayeeType(raw);
  const cls = classifyPayee(mesaCleanName(raw), type ? [type] : [], MESA_PRIVACY);
  if (cls.bucket === "individual") return "person";
  if (cls.bucket === "candidate")
    return cls.kind === "government" ? "government" : cls.verified ? "organization" : "unknown";
  return "unknown";
}

/** Calendar month of an accounting period: 1 = July ... 12 = June; 13 (year-end) is June. */
export const periodMonth = (fy: number, period: number): string =>
  fiscalPeriodMonth(fy, Math.min(period, 12), MESA.fiscalYearStartMonth);

interface Built {
  year: CheckbookYear;
  redaction: ReturnType<typeof assembleYear>["redaction"];
  portal: { cents: number; records: number };
}

const millions = (cents: number) =>
  `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 1e8).toLocaleString("en-US", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} million`;

function buildYear(d: MesaYearData): Built {
  const fy = d.fiscalYear;
  const label = fiscalYearText(fy);
  const totalCents = d.ledger.reduce((s, r) => s + r.cents, 0);
  const records = d.ledger.reduce((s, r) => s + r.records, 0);

  // The portal's own total: one Fiscal Year label, with the matching Accounting Fiscal Year.
  if (
    d.total.length !== 1 ||
    d.total[0]!.label !== label ||
    d.total[0]!.accountingYear !== String(fy)
  )
    throw new Error(`FY${fy}: the total query returned ${JSON.stringify(d.total)}`);
  const portal = { cents: d.total[0]!.cents, records: d.total[0]!.records };
  if (portal.records !== records)
    throw new Error(`FY${fy}: ${records} rows in the ledger query, ${portal.records} in the total`);
  const payeeCents = d.payees.reduce((s, p) => s + p.cents, 0);
  const payeeRecords = d.payees.reduce((s, p) => s + p.records, 0);
  if (payeeCents !== totalCents || payeeRecords !== records)
    throw new Error(
      `FY${fy}: the payee query sums to ${payeeCents} cents, the ledger ${totalCents}`,
    );
  const monthCents = d.monthly.reduce((s, m) => s + m.cents, 0);
  if (monthCents !== totalCents || d.monthly.some((m) => m.period < 1 || m.period > 13))
    throw new Error(`FY${fy}: periods sum to ${monthCents} cents, total ${totalCents}`);

  const kinds = new Map<string, string>();
  const kindOf = (payee: string) => {
    let k = kinds.get(payee);
    if (k === undefined) kinds.set(payee, (k = payeeKind(payee)));
    return k;
  };
  const agencies: AgencyInput[] = [];
  const categories: CategoryInput[] = [];
  for (const r of d.ledger) {
    agencies.push({
      name: r.dept === "" ? NO_DEPARTMENT : r.dept,
      cents: r.cents,
      count: r.records,
    });
    const mapped = mapCategory(MESA_CATEGORY_RULES, {
      code: r.code,
      name: r.codeName,
      agency: agencyName(r.dept),
      program: mesaCleanName(r.payee),
      payeeType: kindOf(r.payee),
    });
    categories.push({ code: r.code, name: r.codeName, ...mapped, cents: r.cents });
  }
  const unmapped = categories
    .filter((c) => c.rule === UNMAPPED_RULE)
    .reduce((s, c) => s + Math.abs(c.cents), 0);
  if (unmapped > MAX_UNMAPPED_SHARE * totalCents)
    throw new Error(
      `FY${fy}: ${(unmapped / totalCents).toFixed(4)} of dollars are in unmapped accounts: ${[
        ...new Set(
          categories.filter((c) => c.rule === UNMAPPED_RULE).map((c) => `${c.code} ${c.name}`),
        ),
      ].join(", ")}`,
    );

  const payees = buildPayees(
    d.payees.map((p) => ({ name: p.payee, cents: p.cents, stateType: mesaPayeeType(p.payee) })),
    totalCents,
    MESA_PRIVACY,
    MESA.topPayees,
    (spelling) => spelling,
  );
  printHeldForReview(fy, payees.heldForReview);

  const byMonth = new Map<string, number>();
  for (const m of d.monthly) {
    const month = periodMonth(fy, m.period);
    byMonth.set(month, (byMonth.get(month) ?? 0) + m.cents);
  }
  const monthly = [...byMonth.entries()].map(([month, cents]) => ({ month, cents }));
  const p13 = d.monthly.find((m) => m.period === 13);

  const negative = d.ledger.filter((r) => r.cents < 0).reduce((s, r) => s + r.cents, 0);
  const receipt = (query: string, note?: string) => ({
    sourceId: paymentsSourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const notes: string[] = [
    `Counts are payment records as published (${records.toLocaleString("en-US")} this year), not checks: a payment charged to several accounts is one record per account.`,
    `Records with a negative amount (voids and corrections) are netted in every figure; summed by department, account and payee they come to ${millions(negative)}.`,
  ];
  if (p13)
    notes.push(
      `Months are the City's accounting periods (period 1 is July). Period 13, the year-end period (${millions(p13.cents)}, paid ${p13.firstPaid === p13.lastPaid ? `on ${p13.firstPaid}` : `${p13.firstPaid} to ${p13.lastPaid}`}), is counted with June.`,
    );
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: MESA.fiscalYearStartMonth,
    kind: "City",
    complete: fy <= MESA.lastYear,
    precision: 1,
    totalCents,
    paymentCount: records,
    agencies,
    agencyName,
    categories,
    payees,
    monthly,
    receipts: {
      total: receipt(d.receipts.total, `Every record with fiscal_year '${label}', amount summed.`),
      byAgency: receipt(
        d.receipts.ledger,
        "Summed by department, expense account and vendor; departments are the department that benefited.",
      ),
      byCategory: receipt(
        d.receipts.ledger,
        "Expense accounts (code and name) are mapped by the rules in pipeline/checkbooks/mesa/categories.ts; contributions from Centralized Appropriations are split by payee.",
      ),
      payees: receipt(d.receipts.payees, "Summed by vendor_name."),
      monthly: receipt(
        d.receipts.monthly,
        "Summed by accounting_period (1 = July); period 13 is counted with June.",
      ),
    },
    notes,
  });
  return { year, redaction, portal };
}

const saveManifest = (manifest: Parameters<typeof sortedManifest>[0]) =>
  writeJsonIfChanged(
    join(REPO_ROOT, "data", "raw-manifests", `checkbooks-${MESA.code}.json`),
    sortedManifest(manifest),
  );

async function main(): Promise<void> {
  checkRules(MESA_CATEGORY_RULES);
  const options = runOptions(MESA.code);
  options.fetchImpl = politeFetch(MESA.crawlDelayMs);
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (let fy = MESA.firstYear; fy <= MESA.lastYear; fy++) {
    const d = await fetchMesaYear(options, fy);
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
      note: `${check.note} The portal's own total for fiscal_year '${fiscalYearText(fy)}' (${built.portal.records.toLocaleString("en-US")} records, the same count as the department and account query), from its own SoQL sum: ${d.receipts.total}`,
    });
    sources.push(
      sourceFromManifest(options.manifest, `${yearDir(fy)}/`, {
        id: paymentsSourceId(fy),
        name: "City of Mesa, Vendor Payments",
        dataset: `Vendor Payments (data.mesaaz.gov j7s9-qiuq), fiscal_year '${fiscalYearText(fy)}', summed on the portal by department, expense account and vendor, by vendor, by accounting period, and in total (SoQL queries; the receipts give each URL)`,
        url: MESA.datasetUrl,
        coversYear: fy,
        terms: MESA.terms,
      }),
    );
    console.log(
      `FY${fy}: $${built.year.total.toLocaleString("en-US")} from ${built.portal.records.toLocaleString("en-US")} records`,
    );
  }

  await fetchAcfr(options);
  const acfr = new Map<number, { amount: number; sourceId: string }>();
  for (const [key, thousands] of Object.entries(MESA_ACFR.totalExpendituresThousands))
    acfr.set(Number(key), { amount: thousands * 1000, sourceId: ACFR_SOURCE });
  sources.push(
    sourceFromManifest(options.manifest, acfrRelPath(), {
      id: ACFR_SOURCE,
      name: "City of Mesa, Annual Comprehensive Financial Report",
      dataset: `FY2025 ACFR, Statistical Section, Table 4, "Changes in Fund Balance, Governmental Funds, Last Ten Fiscal Years", Total Expenditures, FY2016-FY2025 (${MESA_ACFR.pages}), in thousands: ${Object.entries(
        MESA_ACFR.totalExpendituresThousands,
      )
        .map(([fy, t]) => `FY${fy} $${t.toLocaleString("en-US")}`)
        .join(", ")}`,
      url: MESA_ACFR.url,
      coversYear: 2025,
      terms: `Public record (City of Mesa, Financial Services, ${MESA_ACFR.pageUrl}); City of Mesa web content is under Creative Commons Attribution-NonCommercial-ShareAlike 3.0 United States`,
    }),
  );

  const census = censusStateSpending(REPO_ROOT, MESA.placeId, "city_government");
  reconciliation.push(
    ...ratioChecks("census_ratio", years, census, {
      low: CENSUS_BAND.min,
      high: CENSUS_BAND.max,
      maxDrift: 0.2,
      explanation: CENSUS_JUSTIFICATION,
      explainedYears: CENSUS_EXPLAINED,
    }),
    ...ratioChecks("state_ledger_ratio", years, acfr, {
      low: ACFR_BAND.min,
      high: ACFR_BAND.max,
      maxDrift: 0.2,
      explanation: ACFR_JUSTIFICATION,
      explainedYears: ACFR_EXPLAINED,
    }),
  );

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: MESA.placeId,
    state: MESA.state,
    name: MESA.name,
    fiscalYearStartMonth: MESA.fiscalYearStartMonth,
    basis: `The City of Mesa's Vendor Payments dataset on data.mesaaz.gov (j7s9-qiuq), every record of fiscal years FY${MESA.firstYear}-FY${MESA.lastYear}, summed on the portal.`,
    coverage: {
      firstYear: MESA.firstYear,
      lastYear: MESA.lastYear,
      latestCompleteYear: MESA.lastYear,
      missingYears: MESA_MISSING_YEARS,
      scope: {
        includes: [
          "Payments to vendors recorded in the City's Vendor Payments dataset, by the City's fiscal year (July to June), from FY2016 (July 2015): checks and wires, with the department, fund and expense account that benefited.",
          "Enterprise funds: the City's electric, gas, water, wastewater and solid waste utilities, the airport and transit, with their construction and their revenue-bond principal and interest.",
          "Debt service on general obligation, utility revenue, highway revenue and special improvement district bonds, paid to the bond paying agents.",
          "Employee and retiree health, dental and workers' compensation claims paid from the City's self-insurance funds, pension contributions paid by check to the Public Safety Personnel Retirement System, and amounts withheld from pay and passed on.",
          "Housing Choice Voucher and other housing assistance, refunds of utility deposits and credit balances, and court surcharges and restitution passed on.",
        ],
        excludes: [
          "Wages and salaries: the dataset holds payments to vendors, and its description says payments recorded as Personal Services are payroll-related benefits, not wages.",
          "Payments to the Arizona State Retirement System and utility payments that are not made by check, which the dataset's description says are not recorded in it.",
          "Fiscal years before FY2016 (the dataset starts in July 2015) and FY2027, still in progress.",
          "Names the City redacted for confidentiality and safety ('REDACTED' with the expense name), and names of people paid refunds, restitution, reimbursements, assistance and settlements: they are counted only as payments to individuals.",
        ],
      },
      censusRatioBand: {
        min: CENSUS_BAND.min,
        max: CENSUS_BAND.max,
        justification: `${CENSUS_JUSTIFICATION} This is the band set in pipeline/checkbooks/mesa/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: MESA_NOTES,
  };
  await writeOutputs(MESA.code, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${MESA.placeId}.json: ${years.length} years, ${failed.length} failed checks`,
  );
  if (process.argv.includes("--rules")) {
    // Console only: dollars by rule and account, to check the mapping by hand.
    for (const y of years)
      if (Array.isArray(y.byCategory))
        for (const cat of y.byCategory)
          for (const s of cat.stateCategories)
            console.log(
              `FY${y.fiscalYear}\t${cat.category}\t${s.rule}\t${s.code}\t${s.name}\t${s.amount}`,
            );
  }
}

const CENSUS_BAND = { min: 0.75, max: 1.25 } as const;
const CENSUS_JUSTIFICATION =
  "Census city-government general expenditure counts City payroll, which is not in the vendor payments, and leaves out what the checkbook holds beyond general spending: the electric and gas utilities' purchases and construction, debt principal, refunds and money collected for others. The two roughly offset.";
/** Bond payments due July 1 are paid in late June and recorded in the fiscal year that ends then,
 *  except in 2019: the July 1, 2019 payments were made in July 2019, in FY2020. */
const JULY_2019 =
  "The bond payments due July 1, 2019 ($94.7 million to the paying agents) were paid in July 2019 and recorded in FY2020, while the City pays its July 1 installments in late June in every other year ($100.3 million in June 2018, $117.8 million in June 2020). So FY2019 records $49.6 million of debt service, against $124-304 million in every other year";
const CENSUS_EXPLAINED: Readonly<Record<number, string>> = {
  2019: `FY2019: ${JULY_2019}; with that payment the ratio would be 0.93.`,
};

const ACFR_BAND = { min: 0.8, max: 1.3 } as const;
const ACFR_JUSTIFICATION =
  "Expected gap: the checkbook holds the utilities' (enterprise funds') payments and their revenue-bond principal and interest, and the self-insurance funds' claims, which are outside the governmental funds; the governmental funds' expenditures hold City payroll, which is not in the checkbook.";

const ACFR_EXPLAINED: Readonly<Record<number, string>> = {
  2018: "FY2018: the checkbook holds $95.3 million of water-system construction (an enterprise fund, outside the governmental funds), against $4-41 million a year in FY2016-FY2017 and FY2019-FY2024, and a $45.0 million principal payment on non-utility bonds (July 2017). Otherwise the gap is the usual one: utility and self-insurance payments in the checkbook, payroll outside it.",
  2020: "FY2020 holds two July bond installments: those due July 1, 2019 ($94.7 million), paid in July 2019 rather than in late June as in other years, and those due July 1, 2020 ($117.8 million), paid in June 2020. It also holds a $54.2 million refunding advance to the paying agent (September 2019) and $67.8 million of wastewater-system construction (an enterprise fund).",
};

const MESA_NOTES: string[] = [
  "The City's fiscal year runs July to June and is named for the year it ends: FY2025 is July 2024 to June 2025, published as fiscal_year 'FY24-25'. Each year is every record with that label.",
  "Each record is a payment charged to one expense account of one department and fund; departments are the department that benefited. The dataset describes itself as unaudited and possibly with omissions, and points to the ACFR for audited figures.",
  "Wages and salaries are not in the dataset. Pension contributions paid by check to the Public Safety Personnel Retirement System appear in FY2016-FY2018 ($10-50 million a year) and from FY2022 ($16-24 million a year); in FY2019-FY2021 the dataset holds under $0.4 million a year of them.",
  "Debt service is paid to the bond paying agents (UMB Bank, U.S. Bank) and recorded under Centralized Appropriations II. The installments due July 1 are paid in late June, except those due July 1, 2019, paid in July 2019: FY2019 records $49.6 million of debt service and FY2020 $304 million, against $124-208 million in the other years.",
  "Water treatment bought from the City of Phoenix, light rail operations from Valley Metro Rail and bus service from the Regional Public Transportation Authority are recorded as Other Contractual Services and counted as contractors; Mesa's capital share of jointly owned plants (Joint Equity Multi-City Assets, paid to Phoenix) is counted as construction.",
  "Contributions from Centralized Appropriations to charities, nonprofits and school districts (including payments through its cash clearing account) are counted as grants to organizations and aid to schools; other payments recorded under the same accounts stay with contractors.",
  "The City publishes some names as 'REDACTED' followed by the expense name ('REDACTED Housing Assistance Payments', 'REDACTED Workers Comp Claims'), for confidentiality and safety; they are counted with payments to individuals, as withheld names: $36-60 million a year, mostly housing assistance paid to landlords and, through FY2022, health and workers' compensation claims.",
  "Vendor names are published with their spaces removed. Word breaks are restored where the letter case shows them ('UMBBankNA' is shown as 'UMB Bank NA'); names written in capitals alone stay as published, and are listed only when reviewed as organizations.",
  "People are listed by name as payees in the City's data (refunds of utility deposits, court restitution, reimbursements, settlements, many written 'LAST,FIRST'); they are counted only in payments to individuals, as are settlements paid to a law firm in trust for, or jointly with, a named person.",
  "The name detector reads some organizations as people, so they are counted with payments to individuals: M.R. Tanner Development and Construction (published 'MRTannerDevelopmentandConstructionInc', read as the honorific 'MR'), $2.3-9.7 million a year in FY2023-FY2026, and Kinder Morgan Operating LP 'A' (gas supply), $1.4-3.2 million a year in FY2019-FY2026.",
  "Amounts are dollars and cents, summed exactly on the portal; negative records (voids and corrections) are netted.",
];

if (import.meta.url === `file://${process.argv[1]}`) await main();
