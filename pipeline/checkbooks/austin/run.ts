// Austin checkbook: npx tsx pipeline/checkbooks/austin/run.ts [--offline] [--review] [--rules]
// Reads the City's eCheckbook dataset (data.austintexas.gov 8c6z-qnmj) for FY2009 to the latest
// complete fiscal year, summed on the portal, checks each year against the portal's own total for
// the year (by check status), Census city-government general expenditure and the audited
// governmental-funds expenditures in the City's annual financial reports, and writes
// data/checkbooks/4805000.json. Field meanings are in config.ts.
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
import { AUSTIN_CATEGORY_RULES } from "./categories.ts";
import {
  AUSTIN,
  AUSTIN_ACFR,
  AUSTIN_AGENCY_NAMES,
  AUSTIN_MISSING_YEARS,
  AUSTIN_PRIVACY,
  acfrReportFor,
  austinCleanName,
  austinPayeeType,
} from "./config.ts";
import {
  acfrRelPath,
  fetchAcfrs,
  fetchAustinYear,
  politeFetch,
  yearDir,
  type AustinYearData,
} from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

export const paymentsSourceId = (fy: number) => `austin-echeckbook-fy${fy}`;

/** The label for rows published without a department. */
export const NO_DEPARTMENT = "Department not recorded";

/** The check statuses the dataset uses; every one is counted. */
export const CHECK_STATUSES = ["Escheat", "Outstanding", "Paid"] as const;

export const agencyName = (raw: string): string => {
  const name = raw.replace(/\s+/g, " ").trim();
  if (name === "") return NO_DEPARTMENT;
  return AUSTIN_AGENCY_NAMES[name] ?? name;
};

/** What a payee is, for the category rules only: person, government, organization or unknown. */
export function payeeKind(raw: string): string {
  const type = austinPayeeType(raw);
  const cls = classifyPayee(austinCleanName(raw), type ? [type] : [], AUSTIN_PRIVACY);
  if (cls.bucket === "individual") return "person";
  if (cls.bucket === "candidate")
    return cls.kind === "government" ? "government" : cls.verified ? "organization" : "unknown";
  return "unknown";
}

/** Calendar month of an accounting period: 1 = October ... 12 = September. */
export const periodMonth = (fy: number, period: number): string =>
  fiscalPeriodMonth(fy, period, AUSTIN.fiscalYearStartMonth);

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

/** "2024-10-01" → "October 1, 2024": dates a reader sees are written in words. */
export function dateInWords(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) throw new Error(`Not an ISO date: ${iso}`);
  return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}`;
}

interface Built {
  year: CheckbookYear;
  redaction: ReturnType<typeof assembleYear>["redaction"];
  portal: { cents: number; records: number; byStatus: Map<string, number> };
}

const millions = (cents: number) =>
  `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 1e8).toLocaleString("en-US", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} million`;

function buildYear(d: AustinYearData): Built {
  const fy = d.fiscalYear;
  const totalCents = d.ledger.reduce((s, r) => s + r.cents, 0);
  const records = d.ledger.reduce((s, r) => s + r.records, 0);

  // The portal's own total: one fiscal-year label, summed by check status.
  if (
    d.total.length === 0 ||
    d.total.some(
      (t) => t.label !== String(fy) || !(CHECK_STATUSES as readonly string[]).includes(t.status),
    )
  )
    throw new Error(`FY${fy}: the total query returned ${JSON.stringify(d.total)}`);
  const byStatus = new Map(d.total.map((t) => [t.status, t.cents]));
  const portal = {
    cents: d.total.reduce((s, t) => s + t.cents, 0),
    records: d.total.reduce((s, t) => s + t.records, 0),
    byStatus,
  };
  if (portal.records !== records)
    throw new Error(`FY${fy}: ${records} rows in the ledger query, ${portal.records} in the total`);
  const payeeCents = d.payees.reduce((s, p) => s + p.cents, 0);
  const payeeRecords = d.payees.reduce((s, p) => s + p.records, 0);
  if (payeeCents !== totalCents || payeeRecords !== records)
    throw new Error(
      `FY${fy}: the payee query sums to ${payeeCents} cents, the ledger ${totalCents}`,
    );
  const monthCents = d.monthly.reduce((s, m) => s + m.cents, 0);
  const monthRecords = d.monthly.reduce((s, m) => s + m.records, 0);
  if (monthCents !== totalCents || monthRecords !== records)
    throw new Error(`FY${fy}: periods sum to ${monthCents} cents, total ${totalCents}`);
  for (const m of d.monthly) {
    const expected = periodMonth(fy, m.period);
    if (`${m.year}-${String(m.month).padStart(2, "0")}` !== expected)
      throw new Error(`FY${fy}: period ${m.period} is ${m.year}-${m.month}, expected ${expected}`);
  }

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
    const mapped = mapCategory(AUSTIN_CATEGORY_RULES, {
      code: r.code,
      name: r.codeName,
      agency: agencyName(r.dept),
      program: austinCleanName(r.payee),
      payeeType: kindOf(r.payee),
    });
    categories.push({ code: r.code, name: r.codeName, ...mapped, cents: r.cents });
  }
  const unmapped = categories
    .filter((c) => c.rule === UNMAPPED_RULE)
    .reduce((s, c) => s + Math.abs(c.cents), 0);
  if (unmapped > MAX_UNMAPPED_SHARE * totalCents)
    throw new Error(
      `FY${fy}: ${(unmapped / totalCents).toFixed(4)} of dollars are in unmapped objects: ${[
        ...new Set(
          categories.filter((c) => c.rule === UNMAPPED_RULE).map((c) => `${c.code} ${c.name}`),
        ),
      ].join(", ")}`,
    );

  const payees = buildPayees(
    d.payees.map((p) => ({ name: p.payee, cents: p.cents, stateType: austinPayeeType(p.payee) })),
    totalCents,
    AUSTIN_PRIVACY,
    AUSTIN.topPayees,
    (spelling) => austinCleanName(spelling),
  );
  printHeldForReview(fy, payees.heldForReview);

  const monthly = d.monthly.map((m) => ({ month: periodMonth(fy, m.period), cents: m.cents }));
  const first = d.monthly.map((m) => m.firstPaid).sort()[0]!;
  const last = d.monthly
    .map((m) => m.lastPaid)
    .sort()
    .at(-1)!;

  const negative = d.ledger.filter((r) => r.cents < 0).reduce((s, r) => s + r.cents, 0);
  const receipt = (query: string, note?: string) => ({
    sourceId: paymentsSourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const statusText = CHECK_STATUSES.filter((s) => byStatus.has(s))
    .map((s) => `${s} ${millions(byStatus.get(s)!)}`)
    .join(", ");
  const notes: string[] = [
    `Counts are accounting lines as published (${records.toLocaleString("en-US")} this year), not checks: a payment charged to several objects or departments is one line for each.`,
    `By check status: ${statusText}. Every status is counted: "Outstanding" checks and electronic payments were issued but had not cleared when the data was published, and "Escheat" checks were never cashed and went to the State as unclaimed property.`,
    `Lines with a negative amount (credits) are netted in every figure; summed by department, object and payee they come to ${millions(negative)}.`,
    `Months are the City's accounting periods (period 1 is October). Check and payment dates run from ${dateInWords(first)} to ${dateInWords(last)}.`,
  ];
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: AUSTIN.fiscalYearStartMonth,
    kind: "City",
    complete: fy <= AUSTIN.lastYear,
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
        `Every line with fy_dc '${fy}', amount summed by check status (Paid, Outstanding, Escheat).`,
      ),
      byAgency: receipt(
        d.receipts.ledger,
        "Summed by department (dept_nm), object and payee (lgl_nm).",
      ),
      byCategory: receipt(
        d.receipts.ledger,
        "Objects (obj_cd and obj_nm) are mapped by the rules in pipeline/checkbooks/austin/categories.ts; grants and rebates are split by payee.",
      ),
      payees: receipt(d.receipts.payees, "Summed by lgl_nm."),
      monthly: receipt(d.receipts.monthly, "Summed by accounting period (per_cd; 1 = October)."),
    },
    notes,
  });
  return { year, redaction, portal };
}

const saveManifest = (manifest: Parameters<typeof sortedManifest>[0]) =>
  writeJsonIfChanged(
    join(REPO_ROOT, "data", "raw-manifests", `checkbooks-${AUSTIN.code}.json`),
    sortedManifest(manifest),
  );

async function main(): Promise<void> {
  checkRules(AUSTIN_CATEGORY_RULES);
  const options = runOptions(AUSTIN.code);
  options.fetchImpl = politeFetch(AUSTIN.crawlDelayMs);
  // Keep the crawl delay from any request made just before this run (robots.txt is read first).
  if (!options.offline) await new Promise((resolve) => setTimeout(resolve, AUSTIN.crawlDelayMs));
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (let fy = AUSTIN.firstYear; fy <= AUSTIN.lastYear; fy++) {
    const d = await fetchAustinYear(options, fy);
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
      note: `${check.note} The portal's own total for fy_dc '${fy}', summed by check status (${built.portal.records.toLocaleString("en-US")} lines, the same count as the department, object and payee query), from its own SoQL sum: ${d.receipts.total}`,
    });
    sources.push(
      sourceFromManifest(options.manifest, `${yearDir(fy)}/`, {
        id: paymentsSourceId(fy),
        name: "City of Austin, Austin Finance Online eCheckbook",
        dataset: `Austin Finance Online eCheckbook (data.austintexas.gov 8c6z-qnmj), fy_dc '${fy}', summed on the portal by department, object and payee, by payee, by accounting period, and by check status (SoQL queries; the receipts give each URL)`,
        url: AUSTIN.datasetUrl,
        coversYear: fy,
        terms: AUSTIN.terms,
      }),
    );
    console.log(
      `FY${fy}: $${built.year.total.toLocaleString("en-US")} from ${built.portal.records.toLocaleString("en-US")} lines`,
    );
  }

  await fetchAcfrs(options);
  const acfr = new Map<number, { amount: number; sourceId: string }>();
  for (const [key, thousands] of Object.entries(AUSTIN_ACFR.totalExpendituresThousands)) {
    const fy = Number(key);
    acfr.set(fy, { amount: thousands * 1000, sourceId: acfrReportFor(fy)!.id });
  }
  for (const r of AUSTIN_ACFR.reports)
    sources.push(
      sourceFromManifest(options.manifest, acfrRelPath(r.file), {
        id: r.id,
        name: "City of Austin, Annual Comprehensive Financial Report",
        dataset: `${r.title}, ${r.table}, Total expenditures, FY${r.years[0]}-FY${r.years[1]}, in thousands: ${Object.entries(
          AUSTIN_ACFR.totalExpendituresThousands,
        )
          .filter(([fy]) => Number(fy) >= r.years[0] && Number(fy) <= r.years[1])
          .map(([fy, t]) => `FY${fy} $${t.toLocaleString("en-US")}`)
          .join(", ")}`,
        url: r.url,
        coversYear: r.fiscalYear,
        terms: `Public record (City of Austin, Financial Services, ${AUSTIN_ACFR.pageUrl})`,
      }),
    );

  const census = censusStateSpending(REPO_ROOT, AUSTIN.placeId, "city_government");
  reconciliation.push(
    ...ratioChecks("census_ratio", years, census, {
      low: CENSUS_BAND.min,
      high: CENSUS_BAND.max,
      maxDrift: 0.15,
      explanation: CENSUS_JUSTIFICATION,
    }),
    ...ratioChecks("state_ledger_ratio", years, acfr, {
      low: ACFR_BAND.min,
      high: ACFR_BAND.max,
      maxDrift: 0.15,
      explanation: ACFR_JUSTIFICATION,
    }),
  );

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: AUSTIN.placeId,
    state: AUSTIN.state,
    name: AUSTIN.name,
    fiscalYearStartMonth: AUSTIN.fiscalYearStartMonth,
    basis: `The City of Austin's Austin Finance Online eCheckbook dataset on data.austintexas.gov (8c6z-qnmj), every line of fiscal years FY${AUSTIN.firstYear}-FY${AUSTIN.lastYear}, summed on the portal.`,
    coverage: {
      firstYear: AUSTIN.firstYear,
      lastYear: AUSTIN.lastYear,
      latestCompleteYear: AUSTIN.lastYear,
      missingYears: AUSTIN_MISSING_YEARS,
      scope: {
        includes: [
          "Checks and electronic payments to vendors recorded in the City's eCheckbook, by the City's fiscal year (October to September), from FY2009 (October 2008): paid, outstanding and escheated, with the department, fund and object charged.",
          "Enterprise departments: Austin Energy, Austin Water, Aviation, the Convention Center and Austin Resource Recovery, with their construction, land and equipment.",
          "Debt service on general obligation, revenue and other bonds and commercial paper, paid to the paying agents and trustees, and deposits to defease debt.",
          "Grants to nonprofits and public bodies, economic development incentive payments, housing loans, utility rebates, and payments to the Austin Transit Partnership.",
          "Purchasing card payments, recorded as one payment a month to the card bank, and fuel and parts bought for inventory.",
        ],
        excludes: [
          "Wages, salaries and the City's payroll: the dataset holds payments to vendors only.",
          "Certain Austin Energy payments, which the dataset's description says are left out as competitive matters under Texas Government Code section 552.133 and City Council Resolution 20051201-002 (fuel and purchased power do not appear).",
          "Fiscal years before FY2009 (the dataset starts in October 2008) and FY2027, still in progress.",
          "Names of people paid refunds, rebates, reimbursements, assistance and settlements, and of firms paid for a named person: they are counted only as payments to individuals.",
        ],
      },
      censusRatioBand: {
        min: CENSUS_BAND.min,
        max: CENSUS_BAND.max,
        justification: `${CENSUS_JUSTIFICATION} This is the band set in pipeline/checkbooks/austin/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: AUSTIN_NOTES,
  };
  await writeOutputs(AUSTIN.code, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${AUSTIN.placeId}.json: ${years.length} years, ${failed.length} failed checks`,
  );
  if (process.argv.includes("--rules")) {
    // Console only: dollars by rule and object, to check the mapping by hand.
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
const CENSUS_JUSTIFICATION =
  "Census city-government general expenditure counts City payroll, which is not in the vendor payments, and Austin Energy's fuel and purchased power are left out of both; the checkbook holds what general expenditure leaves out: Austin Energy's and Austin Water's purchases and construction, debt principal and housing loans. Payroll is the larger, so the checkbook sits below Census.";

const ACFR_BAND = { min: 1.0, max: 1.5 } as const;
const ACFR_JUSTIFICATION =
  "Expected gap: the checkbook holds the enterprise funds' payments (Austin Energy, Austin Water, Aviation, the Convention Center), their construction and their revenue-bond principal and interest, which are outside the governmental funds; the governmental funds' expenditures hold City payroll, which is not in the checkbook. The enterprise payments are the larger.";

const AUSTIN_NOTES: string[] = [
  "The City's fiscal year runs October to September and is named for the year it ends: FY2025 is October 2024 to September 2025, published as fy_dc '2025'. Each year is every line with that label.",
  "Each line is the part of a check or electronic payment charged to one object of one department and fund. The dataset is the flat file behind the Austin Finance Online eCheckbook, and describes itself as for informational purposes only; the City's annual financial reports hold the audited figures.",
  "Wages and salaries are not in the dataset. Certain Austin Energy payments are left out as competitive matters under Texas Government Code section 552.133, so some lines are less than the check they belong to; fuel and purchased power do not appear.",
  "Debt service is paid to the bond paying agents and trustees (U.S. Bank, the Bank of New York Mellon, Wilmington Trust, BOKF and others) and recorded under General Obligation Debt Service and Enterprise Debt Service, including deposits to defease debt early.",
  "Land is bought through title companies, which hold the money at closing; those payments are counted as land (construction), and housing loans paid through them as loans made.",
  "Purchasing card spending is paid to the card bank in one payment a month and recorded under 'Purch.card costs to reclassify'; it is counted as running the City, and the bank appears as the payee.",
  "Payments to the Austin Transit Partnership, the local government corporation building Project Connect, are counted as aid to local governments. Economic development incentive payments to companies under Chapter 380 agreements are recorded as grants and counted as grants to organizations.",
  "People are listed by name as payees in the City's data (refunds, rebates, reimbursements, settlements, many written 'LAST, FIRST'); they are counted only in payments to individuals, as are settlements paid to a law firm or bank for, in trust for or jointly with a named person.",
  "Amounts are dollars and cents, summed exactly on the portal; negative lines (credits) are netted.",
];

if (import.meta.url === `file://${process.argv[1]}`) await main();
