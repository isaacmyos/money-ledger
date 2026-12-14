// Providence checkbook: npx tsx pipeline/checkbooks/providence/run.ts [--offline] [--review] [--rules]
// Reads the City of Providence Expenditures dataset (data.providenceri.gov u4ks-kiwa) for FY2017 to
// the latest complete fiscal year, summed on the portal, checks each year against the portal's own
// total for the year (by entry type, payment method and status), Census city-government general
// expenditure and the audited governmental-funds expenditures in the City's Annual Comprehensive
// Financial Report, and writes data/checkbooks/4459000.json. Field meanings are in config.ts.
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
import { PROVIDENCE_CATEGORY_RULES } from "./categories.ts";
import {
  PROVIDENCE,
  PROVIDENCE_ACFR,
  PROVIDENCE_AGENCY_NAMES,
  PROVIDENCE_MISSING_YEARS,
  PROVIDENCE_PRIVACY,
  acfrReportFor,
  providenceCleanName,
  providencePayeeType,
} from "./config.ts";
import {
  acfrRelPath,
  fetchAcfrs,
  fetchProvidenceYear,
  politeFetch,
  yearDir,
  type ProvidenceYearData,
} from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

export const paymentsSourceId = (fy: number) => `providence-expenditures-fy${fy}`;

/** The label for rows published without a service. */
export const NO_SERVICE = "Service not recorded";

/** The published service without its "(Alt-fund)" mark, spacing tidied. */
const bareService = (raw: string) =>
  raw
    .replace(/\s+/g, " ")
    .replace(/\s*\(Alt-fund\)\s*$/i, "")
    .trim();

export const agencyName = (raw: string): string => {
  const name = bareService(raw);
  if (name === "") return NO_SERVICE;
  return PROVIDENCE_AGENCY_NAMES[name] ?? name;
};

/** "Tuition to Charter Schools (55660)" → code "55660", name "Tuition to Charter Schools". */
export function splitExpense(label: string): { code: string; name: string } {
  const tidy = label.replace(/\s+/g, " ").trim();
  if (tidy === "") return { code: "(none)", name: "(none)" };
  const m = /^(.*?)\s*\((\d+)\)$/.exec(tidy);
  return m ? { code: m[2]!, name: m[1]! } : { code: "(none)", name: tidy };
}

/** What a payee is, for the category rules only: person, government, organization or unknown. */
export function payeeKind(raw: string): string {
  const type = providencePayeeType(raw);
  const cls = classifyPayee(providenceCleanName(raw), type ? [type] : [], PROVIDENCE_PRIVACY);
  if (cls.bucket === "individual") return "person";
  if (cls.bucket === "candidate")
    return cls.kind === "government" ? "government" : cls.verified ? "organization" : "unknown";
  return "unknown";
}

/** Calendar month of a fiscal period: 1 = July ... 12 = June. */
export const periodMonth = (fy: number, period: number): string =>
  fiscalPeriodMonth(fy, period, PROVIDENCE.fiscalYearStartMonth);

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "2024-07-01" → "July 1, 2024": dates a reader sees are written in words. */
export function dateInWords(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) throw new Error(`Not an ISO date: ${iso}`);
  return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}`;
}

/** Entry types as published. */
export const ENTRY_TYPES: Readonly<Record<string, string>> = {
  "AP/": "entry type AP/",
  "AP/AD": "entry type AP/AD",
};

interface Built {
  year: CheckbookYear;
  redaction: ReturnType<typeof assembleYear>["redaction"];
  portal: { cents: number; records: number; byMethod: Map<string, number> };
}

const millions = (cents: number) =>
  `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 1e8).toLocaleString("en-US", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} million`;

const dollarsText = (cents: number) =>
  `${cents < 0 ? "-" : ""}$${Math.round(Math.abs(cents) / 100).toLocaleString("en-US")}`;

function buildYear(d: ProvidenceYearData): Built {
  const fy = d.fiscalYear;
  const totalCents = d.ledger.reduce((s, r) => s + r.cents, 0);
  const records = d.ledger.reduce((s, r) => s + r.records, 0);

  // The portal's own total: one fiscal year, summed by entry type, payment method and status.
  if (
    d.total.length === 0 ||
    d.total.some((t) => t.label !== String(fy) || !(t.entry in ENTRY_TYPES))
  )
    throw new Error(`FY${fy}: the total query returned ${JSON.stringify(d.total)}`);
  const byMethod = new Map<string, number>();
  for (const t of d.total) byMethod.set(t.method, (byMethod.get(t.method) ?? 0) + t.cents);
  const portal = {
    cents: d.total.reduce((s, t) => s + t.cents, 0),
    records: d.total.reduce((s, t) => s + t.records, 0),
    byMethod,
  };
  if (portal.records !== records)
    throw new Error(`FY${fy}: ${records} rows in the ledger query, ${portal.records} in the total`);
  const statuses = [...new Set(d.total.map((t) => t.status))];
  const payeeCents = d.payees.reduce((s, p) => s + p.cents, 0);
  const payeeRecords = d.payees.reduce((s, p) => s + p.records, 0);
  if (payeeCents !== totalCents || payeeRecords !== records)
    throw new Error(
      `FY${fy}: the payee query sums to ${payeeCents} cents, the ledger ${totalCents}`,
    );
  const monthCents = d.monthly.reduce((s, m) => s + m.cents, 0);
  const monthRecords = d.monthly.reduce((s, m) => s + m.records, 0);
  if (monthCents !== totalCents || monthRecords !== records)
    throw new Error(`FY${fy}: fiscal periods sum to ${monthCents} cents, total ${totalCents}`);
  if (d.monthly.some((m) => m.period < 1 || m.period > 12))
    throw new Error(`FY${fy}: fiscal periods ${d.monthly.map((m) => m.period).join(", ")}`);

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
      name: r.service === "" ? NO_SERVICE : r.service,
      cents: r.cents,
      count: r.records,
    });
    const { code, name } = splitExpense(r.expense);
    const mapped = mapCategory(PROVIDENCE_CATEGORY_RULES, {
      code,
      name,
      agency: agencyName(r.service),
      program: r.dept,
      payeeType: kindOf(r.payee),
    });
    categories.push({ code, name, ...mapped, cents: r.cents });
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
    d.payees.map((p) => ({
      name: p.payee,
      cents: p.cents,
      stateType: providencePayeeType(p.payee),
    })),
    totalCents,
    PROVIDENCE_PRIVACY,
    PROVIDENCE.topPayees,
    (spelling) => providenceCleanName(spelling),
  );
  printHeldForReview(fy, payees.heldForReview);

  const monthly = d.monthly
    .map((m) => ({ month: periodMonth(fy, m.period), cents: m.cents }))
    .sort((a, b) => a.month.localeCompare(b.month));
  const first = d.monthly.map((m) => m.firstDate).sort()[0]!;
  const last = d.monthly
    .map((m) => m.lastDate)
    .sort()
    .at(-1)!;

  const negative = d.ledger.filter((r) => r.cents < 0).reduce((s, r) => s + r.cents, 0);
  const receipt = (query: string, note?: string) => ({
    sourceId: paymentsSourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const methodText = [...byMethod.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([m, c]) => `${m === "" ? "no method recorded" : m} ${millions(c)}`)
    .join(", ");
  const notes: string[] = [
    `Counts are invoice lines as published (${records.toLocaleString("en-US")} this year), not payments: a payment for several invoices or accounts is one line for each.`,
    `By payment method: ${methodText}. Every line's payment status is ${statuses.map((s) => `"${s}"`).join(" or ")}.`,
    `Lines with a negative amount (credits) are netted in every figure; summed by service, department, account and payee they come to ${dollarsText(negative)}.`,
    `Months are the City's fiscal periods (period 1 is July). Payment dates run from ${dateInWords(first)} to ${dateInWords(last)}: invoices charged to the year can be paid after June 30, and each line is counted in its fiscal year.`,
  ];
  const claims = d.ledger.filter((r) => /^PAY OF CLAIMS & DAMAGES \(/i.test(r.expense));
  if (claims.length > 0)
    notes.push(
      `Claims and damages (account ${splitExpense(claims[0]!.expense).code}): ${claims.reduce((s, r) => s + r.records, 0).toLocaleString("en-US")} lines to ${new Set(claims.map((r) => r.payee)).size.toLocaleString("en-US")} payees, ${millions(claims.reduce((s, r) => s + r.cents, 0))}; payees who are people are counted only in payments to individuals.`,
    );
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: PROVIDENCE.fiscalYearStartMonth,
    kind: "City",
    complete: fy <= PROVIDENCE.lastYear,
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
        `Every line with fiscal_year ${fy}, amount summed by entry type, payment method and payment status.`,
      ),
      byAgency: receipt(
        d.receipts.ledger,
        "Summed by service, department, expense account and payee (vendor_name); agencies are the services.",
      ),
      byCategory: receipt(
        d.receipts.ledger,
        "Expense accounts (expense_category) are mapped by their names with the rules in pipeline/checkbooks/providence/categories.ts; grants are split by payee.",
      ),
      payees: receipt(d.receipts.payees, "Summed by vendor_name."),
      monthly: receipt(
        d.receipts.monthly,
        "Summed by fiscal period (fiscal_period; 1 = July, 12 = June).",
      ),
    },
    notes,
  });
  return { year, redaction, portal };
}

const saveManifest = (manifest: Parameters<typeof sortedManifest>[0]) =>
  writeJsonIfChanged(
    join(REPO_ROOT, "data", "raw-manifests", `checkbooks-${PROVIDENCE.code}.json`),
    sortedManifest(manifest),
  );

async function main(): Promise<void> {
  checkRules(PROVIDENCE_CATEGORY_RULES);
  const options = runOptions(PROVIDENCE.code);
  options.fetchImpl = politeFetch(PROVIDENCE.crawlDelayMs);
  // Keep the crawl delay from any request made just before this run (robots.txt is read first).
  if (!options.offline)
    await new Promise((resolve) => setTimeout(resolve, PROVIDENCE.crawlDelayMs));
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (let fy = PROVIDENCE.firstYear; fy <= PROVIDENCE.lastYear; fy++) {
    const d = await fetchProvidenceYear(options, fy);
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
      note: `${check.note} The portal's own total for fiscal_year ${fy}, summed by entry type, payment method and payment status (${built.portal.records.toLocaleString("en-US")} lines, the same count as the service, account and payee query), from its own SoQL sum: ${d.receipts.total}`,
    });
    sources.push(
      sourceFromManifest(options.manifest, `${yearDir(fy)}/`, {
        id: paymentsSourceId(fy),
        name: "City of Providence, Expenditures",
        dataset: `City of Providence Expenditures (data.providenceri.gov u4ks-kiwa), fiscal_year ${fy}, summed on the portal by service, department, expense account and payee, by payee, by fiscal period, and by entry type, payment method and status (SoQL queries; the receipts give each URL; the invoice description is never read)`,
        url: PROVIDENCE.datasetUrl,
        coversYear: fy,
        terms: PROVIDENCE.terms,
      }),
    );
    console.log(
      `FY${fy}: $${built.year.total.toLocaleString("en-US")} from ${built.portal.records.toLocaleString("en-US")} lines`,
    );
  }

  await fetchAcfrs(options);
  if (!options.offline) await saveManifest(options.manifest);
  const acfr = new Map<number, { amount: number; sourceId: string }>();
  for (const [key, thousands] of Object.entries(PROVIDENCE_ACFR.totalExpendituresThousands)) {
    const fy = Number(key);
    acfr.set(fy, { amount: thousands * 1000, sourceId: acfrReportFor(fy)!.id });
  }
  for (const r of PROVIDENCE_ACFR.reports)
    sources.push(
      sourceFromManifest(options.manifest, acfrRelPath(r.file), {
        id: r.id,
        name: "City of Providence, Annual Comprehensive Financial Report",
        dataset: `${r.title}, ${r.table}, Total Expenditures, FY${r.years[0]}-FY${r.years[1]}, in thousands: ${Object.entries(
          PROVIDENCE_ACFR.totalExpendituresThousands,
        )
          .filter(([fy]) => Number(fy) >= r.years[0] && Number(fy) <= r.years[1])
          .map(([fy, t]) => `FY${fy} $${t.toLocaleString("en-US")}`)
          .join(", ")}`,
        url: r.url,
        coversYear: r.fiscalYear,
        terms: `Public record (City of Providence, Controller's Office, Financial Reports, ${PROVIDENCE_ACFR.pageUrl})`,
      }),
    );

  const census = censusStateSpending(REPO_ROOT, PROVIDENCE.placeId, "city_government");
  reconciliation.push(
    ...ratioChecks("census_ratio", years, census, {
      low: CENSUS_BAND.min,
      high: CENSUS_BAND.max,
      maxDrift: 0.1,
      explanation: CENSUS_JUSTIFICATION,
    }),
    ...ratioChecks("state_ledger_ratio", years, acfr, {
      low: ACFR_BAND.min,
      high: ACFR_BAND.max,
      maxDrift: 0.1,
      explanation: ACFR_JUSTIFICATION,
    }),
  );

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: PROVIDENCE.placeId,
    state: PROVIDENCE.state,
    name: PROVIDENCE.name,
    fiscalYearStartMonth: PROVIDENCE.fiscalYearStartMonth,
    basis: `The City of Providence Expenditures dataset on Providence Open Data (u4ks-kiwa), every line of fiscal years FY${PROVIDENCE.firstYear}-FY${PROVIDENCE.lastYear}, summed on the portal.`,
    coverage: {
      firstYear: PROVIDENCE.firstYear,
      lastYear: PROVIDENCE.lastYear,
      latestCompleteYear: PROVIDENCE.lastYear,
      missingYears: PROVIDENCE_MISSING_YEARS,
      scope: {
        includes: [
          "Checks and electronic payments (Epayables) to vendors recorded in the City's financial system, by the City's fiscal year (July to June), from FY2017 (July 2016), with the service, department, expense account, fund and payee.",
          "The Providence Public School District's vendor payments: tuition to charter schools, other districts and private special-education schools, student transportation, food service and custodial contracts.",
          "Special funds: Community Development Block Grant and other grant programs, the retiree and active employee benefit funds (health plan premiums and fees), the Employees' Retirement Fund's annuity payments and rollovers, and the City's trust and revolving funds.",
          "Claims and settlements, workers' compensation medical payments, election officials and police and fire details.",
        ],
        excludes: [
          "Wages, salaries and the City's and schools' payroll: the dataset holds payments to vendors.",
          "Most debt service, which the governmental funds pay outside this register (a few master-lease and debt lines are in it), and the City's monthly pension benefit payroll.",
          "Fiscal years before FY2017 (the dataset starts in July 2016) and FY2027, still in progress.",
          "Invoice descriptions, which can name people: they are never read.",
          "Names of people paid claims, refunds, reimbursements, rollovers or fees: they are counted only as payments to individuals.",
        ],
      },
      censusRatioBand: {
        min: CENSUS_BAND.min,
        max: CENSUS_BAND.max,
        justification: `${CENSUS_JUSTIFICATION} This is the band set in pipeline/checkbooks/providence/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: PROVIDENCE_NOTES,
  };
  await writeOutputs(PROVIDENCE.code, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${PROVIDENCE.placeId}.json: ${years.length} years, ${failed.length} failed checks`,
  );
  for (const r of reconciliation.filter((c) => c.ratio !== null))
    console.log(`${r.check} FY${r.fiscalYear}: ${r.ratio} ${r.status}`);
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

const CENSUS_BAND = { min: 0.15, max: 0.45 } as const;
const CENSUS_JUSTIFICATION =
  "Census city-government general expenditure counts the City's and the School Department's payroll and benefits (teachers, police and fire), pension contributions and debt interest, none of which is in the vendor payments; the checkbook holds what general expenditure leaves out (retirees' annuity payments and rollovers, health premiums paid from the benefit funds, money moved between funds). Payroll is by far the larger, so the checkbook sits at about a quarter of Census.";

const ACFR_BAND = { min: 0.15, max: 0.4 } as const;
const ACFR_JUSTIFICATION =
  "Expected gap: the governmental funds' expenditures hold the City's and the School Department's payroll and benefits, debt service principal and interest and pension contributions, which are not in the vendor payments; the checkbook holds the benefit, retirement and other fiduciary and internal service funds' payments, which are outside the governmental funds. Payroll is the larger, so the checkbook sits at about a quarter of the governmental funds.";

const PROVIDENCE_NOTES: string[] = [
  "The City's fiscal year runs July to June and is named for the year it ends: FY2025 is July 2024 to June 2025, published as fiscal_year 2025. Each year is every line with that fiscal year.",
  "Each line is an invoice line of a payment, charged to one expense account of one department and fund. The dataset's description says it lists vendor payments made since FY2017; the Annual Comprehensive Financial Report holds the audited figures.",
  "Agencies are the dataset's services: the City's departments and, for special funds, the fund (marked \"(Alt-fund)\" in the data; the mark is dropped from the name shown). The Providence Public Schools are one service, with their schools and offices as departments.",
  "The School Department's accounts follow the Rhode Island Uniform Chart of Accounts and the City's departments use the City's own; a few account numbers appear in both charts with different names, so accounts are mapped to categories by name.",
  "Wages and salaries are not in the dataset. Health plan premiums for employees and retirees are paid from the benefit funds (891 and 892) and the Employees' Retirement Fund's annuity payments are mostly rollovers to retirees' custodians; both are in it.",
  "The invoice description field can name people, so it is never read. People are listed by name as payees (claims and settlements, refunds, reimbursements, retirees' rollovers, election officials); they are counted only in payments to individuals.",
  "Amounts are dollars and cents, summed exactly on the portal; negative lines (credits) are netted. Payee names are cut at 30 characters in the data.",
];

if (import.meta.url === `file://${process.argv[1]}`) await main();
