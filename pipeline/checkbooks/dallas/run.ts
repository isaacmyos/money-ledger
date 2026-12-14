// Dallas checkbook: npx tsx pipeline/checkbooks/dallas/run.ts [--offline] [--review] [--rules]
// Reads the City's Vendor Payments dataset (www.dallasopendata.com x5ih-idh7) for FY2016 to the
// latest complete fiscal year, summed on the portal, checks each year against the portal's own
// total for the year (by payment document type), Census city-government general expenditure and the
// audited governmental-funds expenditures in the City's Annual Comprehensive Financial Report, and
// writes data/checkbooks/4819000.json. Field meanings are in config.ts.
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
import { DALLAS_CATEGORY_RULES } from "./categories.ts";
import {
  DALLAS,
  DALLAS_ACFR,
  DALLAS_AGENCY_NAMES,
  DALLAS_MISSING_YEARS,
  DALLAS_PRIVACY,
  acfrReportFor,
  dallasCleanName,
  dallasPayeeType,
} from "./config.ts";
import {
  acfrRelPath,
  fetchAcfrs,
  fetchDallasYear,
  politeFetch,
  yearDir,
  type DallasYearData,
} from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

export const paymentsSourceId = (fy: number) => `dallas-vendor-payments-fy${fy}`;

/** The label for rows published without a department. */
export const NO_DEPARTMENT = "Department not recorded";

/** Payment document types: the first two letters of docid. */
export const DOC_TYPES: Readonly<Record<string, string>> = {
  AD: "automated disbursements (checks)",
  EF: "electronic funds transfers",
  MD: "manual disbursements",
  "": "lines without a document",
};

export const agencyName = (raw: string): string => {
  const name = raw.replace(/\s+/g, " ").trim();
  if (name === "") return NO_DEPARTMENT;
  return DALLAS_AGENCY_NAMES[name] ?? name;
};

/** What a payee is, for the category rules only: person, government, organization or unknown. */
export function payeeKind(raw: string, vcode: string): string {
  const type = dallasPayeeType(raw, vcode);
  const cls = classifyPayee(dallasCleanName(raw), type ? [type] : [], DALLAS_PRIVACY);
  if (cls.bucket === "individual") return "person";
  if (cls.bucket === "candidate")
    return cls.kind === "government" ? "government" : cls.verified ? "organization" : "unknown";
  return "unknown";
}

/** Calendar month of a fiscal month: 1 = October ... 12 = September; 13 (year-end adjustments) is
 *  counted in September. */
export const periodMonth = (fy: number, period: number): string =>
  fiscalPeriodMonth(fy, Math.min(period, 12), DALLAS.fiscalYearStartMonth);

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
  portal: { cents: number; records: number; byDocType: Map<string, number> };
}

const millions = (cents: number) =>
  `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 1e8).toLocaleString("en-US", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} million`;

const dollarsText = (cents: number) =>
  `${cents < 0 ? "-" : ""}$${Math.round(Math.abs(cents) / 100).toLocaleString("en-US")}`;

function buildYear(d: DallasYearData): Built {
  const fy = d.fiscalYear;
  const totalCents = d.ledger.reduce((s, r) => s + r.cents, 0);
  const records = d.ledger.reduce((s, r) => s + r.records, 0);

  // The portal's own total: one fiscal year, summed by payment document type.
  if (
    d.total.length === 0 ||
    d.total.some((t) => t.label !== String(fy) || !(t.docType in DOC_TYPES))
  )
    throw new Error(`FY${fy}: the total query returned ${JSON.stringify(d.total)}`);
  const byDocType = new Map(d.total.map((t) => [t.docType, t.cents]));
  const portal = {
    cents: d.total.reduce((s, t) => s + t.cents, 0),
    records: d.total.reduce((s, t) => s + t.records, 0),
    byDocType,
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
    throw new Error(`FY${fy}: fiscal months sum to ${monthCents} cents, total ${totalCents}`);
  if (d.monthly.some((m) => m.period < 1 || m.period > 13))
    throw new Error(`FY${fy}: fiscal months ${d.monthly.map((m) => m.period).join(", ")}`);

  const kinds = new Map<string, string>();
  const kindOf = (payee: string, vcode: string) => {
    const key = `${payee}\u0000${vcode}`;
    let k = kinds.get(key);
    if (k === undefined) kinds.set(key, (k = payeeKind(payee, vcode)));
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
    const code = r.code === "" ? "(none)" : r.code;
    const codeName = r.codeName === "" ? "(none)" : r.codeName;
    const mapped = mapCategory(DALLAS_CATEGORY_RULES, {
      code,
      name: codeName,
      agency: agencyName(r.dept),
      program: r.group,
      payeeType: kindOf(r.payee, r.payeeCode),
    });
    categories.push({ code, name: codeName, ...mapped, cents: r.cents });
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
    d.payees.map((p) => ({
      name: p.payee,
      cents: p.cents,
      stateType: dallasPayeeType(p.payee, p.payeeCode),
    })),
    totalCents,
    DALLAS_PRIVACY,
    DALLAS.topPayees,
    (spelling) => dallasCleanName(spelling),
  );
  printHeldForReview(fy, payees.heldForReview);

  const monthCentsBy = new Map<string, number>();
  for (const m of d.monthly) {
    const month = periodMonth(fy, m.period);
    monthCentsBy.set(month, (monthCentsBy.get(month) ?? 0) + m.cents);
  }
  const monthly = [...monthCentsBy.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, cents]) => ({ month, cents }));
  const first = d.monthly.map((m) => m.firstRun).sort()[0]!;
  const last = d.monthly
    .map((m) => m.lastRun)
    .sort()
    .at(-1)!;
  const period13 = d.monthly.find((m) => m.period === 13);

  const negative = d.ledger.filter((r) => r.cents < 0).reduce((s, r) => s + r.cents, 0);
  const receipt = (query: string, note?: string) => ({
    sourceId: paymentsSourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const docText = Object.keys(DOC_TYPES)
    .filter((t) => byDocType.has(t))
    .map((t) => `${DOC_TYPES[t]} ${millions(byDocType.get(t)!)}`)
    .join(", ");
  const notes: string[] = [
    `Counts are accounting lines as published (${records.toLocaleString("en-US")} this year), not payments: a payment charged to several objects or departments is one line for each.`,
    `By payment document: ${docText}.`,
    `Lines with a negative amount (credits and reversals) are netted in every figure; summed by department, object and payee they come to ${millions(negative)}.`,
    `Months are the City's fiscal months (month 1 is October). Payment run dates run from ${dateInWords(first)} to ${dateInWords(last)}.`,
  ];
  if (period13)
    notes.push(
      `Fiscal month 13 (year-end adjustments, ${period13.records.toLocaleString("en-US")} lines, ${dollarsText(period13.cents)}) is counted in September.`,
    );
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: DALLAS.fiscalYearStartMonth,
    kind: "City",
    complete: fy <= DALLAS.lastYear,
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
        `Every line with fy ${fy}, chksubtot summed by payment document type (the first two letters of docid).`,
      ),
      byAgency: receipt(
        d.receipts.ledger,
        "Summed by department (dpt and department), object group, object and payee (vendor and vcode).",
      ),
      byCategory: receipt(
        d.receipts.ledger,
        "Objects (obj and object) are mapped by the rules in pipeline/checkbooks/dallas/categories.ts, with the object group (ogrp); grants are split by payee.",
      ),
      payees: receipt(d.receipts.payees, "Summed by vendor and vcode."),
      monthly: receipt(
        d.receipts.monthly,
        "Summed by fiscal month (fm; 1 = October, 13 = year-end adjustments, counted in September).",
      ),
    },
    notes,
  });
  return { year, redaction, portal };
}

const saveManifest = (manifest: Parameters<typeof sortedManifest>[0]) =>
  writeJsonIfChanged(
    join(REPO_ROOT, "data", "raw-manifests", `checkbooks-${DALLAS.code}.json`),
    sortedManifest(manifest),
  );

async function main(): Promise<void> {
  checkRules(DALLAS_CATEGORY_RULES);
  const options = runOptions(DALLAS.code);
  options.fetchImpl = politeFetch(DALLAS.crawlDelayMs);
  // Keep the crawl delay from any request made just before this run (robots.txt is read first).
  if (!options.offline) await new Promise((resolve) => setTimeout(resolve, DALLAS.crawlDelayMs));
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (let fy = DALLAS.firstYear; fy <= DALLAS.lastYear; fy++) {
    const d = await fetchDallasYear(options, fy);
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
      note: `${check.note} The portal's own total for fy ${fy}, summed by payment document type (${built.portal.records.toLocaleString("en-US")} lines, the same count as the department, object and payee query), from its own SoQL sum: ${d.receipts.total}`,
    });
    sources.push(
      sourceFromManifest(options.manifest, `${yearDir(fy)}/`, {
        id: paymentsSourceId(fy),
        name: "City of Dallas, Vendor Payments",
        dataset: `Vendor Payments for Fiscal Year 2019 - Present (www.dallasopendata.com x5ih-idh7), fy ${fy}, summed on the portal by department, object and payee, by payee, by fiscal month, and by payment document type (SoQL queries; the receipts give each URL)`,
        url: DALLAS.datasetUrl,
        coversYear: fy,
        terms: DALLAS.terms,
      }),
    );
    console.log(
      `FY${fy}: $${built.year.total.toLocaleString("en-US")} from ${built.portal.records.toLocaleString("en-US")} lines`,
    );
  }

  await fetchAcfrs(options);
  if (!options.offline) await saveManifest(options.manifest);
  const acfr = new Map<number, { amount: number; sourceId: string }>();
  for (const [key, thousands] of Object.entries(DALLAS_ACFR.totalExpendituresThousands)) {
    const fy = Number(key);
    acfr.set(fy, { amount: thousands * 1000, sourceId: acfrReportFor(fy)!.id });
  }
  for (const r of DALLAS_ACFR.reports)
    sources.push(
      sourceFromManifest(options.manifest, acfrRelPath(r.file), {
        id: r.id,
        name: "City of Dallas, Annual Comprehensive Financial Report",
        dataset: `${r.title}, ${r.table}, Total expenditures, FY${r.years[0]}-FY${r.years[1]}, in thousands: ${Object.entries(
          DALLAS_ACFR.totalExpendituresThousands,
        )
          .filter(([fy]) => Number(fy) >= r.years[0] && Number(fy) <= r.years[1])
          .map(([fy, t]) => `FY${fy} $${t.toLocaleString("en-US")}`)
          .join(", ")}`,
        url: r.url,
        coversYear: r.fiscalYear,
        terms: `Public record (City of Dallas, Financial Transparency, ${DALLAS_ACFR.pageUrl})`,
      }),
    );

  const census = censusStateSpending(REPO_ROOT, DALLAS.placeId, "city_government");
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
    placeId: DALLAS.placeId,
    state: DALLAS.state,
    name: DALLAS.name,
    fiscalYearStartMonth: DALLAS.fiscalYearStartMonth,
    basis: `The City of Dallas's Vendor Payments dataset on Dallas OpenData (x5ih-idh7), every line of fiscal years FY${DALLAS.firstYear}-FY${DALLAS.lastYear}, summed on the portal.`,
    coverage: {
      firstYear: DALLAS.firstYear,
      lastYear: DALLAS.lastYear,
      latestCompleteYear: DALLAS.lastYear,
      missingYears: DALLAS_MISSING_YEARS,
      scope: {
        includes: [
          "Checks, electronic funds transfers and manual disbursements to vendors recorded in the City's financial system, by the City's fiscal year (October to September), from FY2016 (October 2015), with the department, fund, object and payee.",
          "Enterprise departments: Dallas Water Utilities, Aviation, Convention and Event Services, Sanitation Services and Stormwater Drainage Management, with their construction, land and equipment.",
          "Economic development grants and incentives, housing loans and assistance, Public Improvement District payments, and payments to the appraisal districts and Dallas Area Rapid Transit.",
          "Employee reimbursements and purchasing-card purchases, and employee and retiree insurance premiums paid to insurers.",
        ],
        excludes: [
          "Wages, salaries and the City's payroll: the dataset holds payments to vendors only.",
          "Transactions the dataset's description says are withheld because vendors must stay anonymous.",
          "Most debt service and the City's contributions to its pension systems, which are paid by wire; the City publishes wire payments separately, for FY2024 and FY2025 only and without payees, and they are not included.",
          "Fiscal years before FY2016 (the dataset starts in October 2015) and FY2027, still in progress.",
          "Names of people paid reimbursements, refunds, claims and settlements, of purchasing-card holders, and of firms paid for a named person: they are counted only as payments to individuals.",
        ],
      },
      censusRatioBand: {
        min: CENSUS_BAND.min,
        max: CENSUS_BAND.max,
        justification: `${CENSUS_JUSTIFICATION} This is the band set in pipeline/checkbooks/dallas/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: DALLAS_NOTES,
  };
  await writeOutputs(DALLAS.code, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${DALLAS.placeId}.json: ${years.length} years, ${failed.length} failed checks`,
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

const CENSUS_BAND = { min: 0.2, max: 0.5 } as const;
const CENSUS_JUSTIFICATION =
  "Census city-government general expenditure counts City payroll and benefits, debt interest and the City's pension contributions, none of which is in the vendor payments (payroll is not in the dataset, and debt service and pension contributions are paid by wire), as well as transactions withheld for vendor anonymity; the checkbook holds what general expenditure leaves out (Dallas Water Utilities' purchases and construction, loans made). Payroll, benefits and debt service are the larger, so the checkbook sits at about a third of Census.";

const ACFR_BAND = { min: 0.4, max: 0.8 } as const;
const ACFR_JUSTIFICATION =
  "Expected gap: the governmental funds' expenditures hold City payroll and benefits (police, fire and the general government), debt service and pension contributions, which are not in the vendor payments; the checkbook holds the enterprise funds' payments (Dallas Water Utilities, Aviation, Convention and Event Services, Sanitation), which are outside the governmental funds. Payroll and debt service are the larger, so the checkbook sits below the governmental funds.";

const DALLAS_NOTES: string[] = [
  "The City's fiscal year runs October to September and is named for the year it ends: FY2025 is October 2024 to September 2025, published as fy 2025. Each year is every line with that fiscal year.",
  "Each line is the part of a payment charged to one object of one department and fund. The dataset describes itself as point-in-time raw data from the City's financial system that may change, and says certain transactions are withheld for vendor anonymity, so its totals will not match the budget or the Annual Comprehensive Financial Report, which holds the audited figures.",
  'Despite its title ("Fiscal Year 2019 - Present"), the dataset holds every fiscal year from FY2016. The City\'s archived dataset for FY2016-FY2018 (awax-wfz9, last updated in June 2020) holds the same years with slightly smaller totals; this file uses the current dataset for every year.',
  "Wages and salaries are not in the dataset. Debt service and the City's pension contributions are mostly paid by wire, outside this register; the few debt lines in it are loan payments, arbitrage rebates, bond fees and master-lease payments.",
  "Inventory Purchase is the central stores account: supplies and parts bought for the warehouse before departments draw them, recorded as its own department.",
  "Public Improvement District management fees are paid to the nonprofit corporations that run the districts (such as Downtown Dallas, Inc.) and counted as contracted services.",
  "People are listed by name as payees in the City's data (employee reimbursements, purchasing-card holders, claims, refunds and settlements); they are counted only in payments to individuals, as are settlements paid to a law firm or insurer for, in trust for or jointly with a named person.",
  "Amounts are dollars and cents, summed exactly on the portal; negative lines (credits and reversals) are netted.",
];

if (import.meta.url === `file://${process.argv[1]}`) await main();
