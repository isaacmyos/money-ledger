// Virginia checkbook: npx tsx pipeline/checkbooks/va/run.ts [--offline] [--review]
// Reads the Auditor of Public Accounts' Commonwealth Data Point expenditure files, FY2015-FY2019,
// checks each Cardinal year (FY2017 on) against the expenditure dashboard's own total, compares the
// totals with Census, measures the later years' files against the dashboard (they do not match, so
// they are listed as missing years), and writes data/checkbooks/51.json.
import type { Source } from "../../../schema/types.ts";
import type {
  CheckbookFile,
  CheckbookReconciliation,
  CheckbookYear,
} from "../../../schema/checkbook.ts";
import { assembleYear } from "../lib/assemble.ts";
import { centsToDollars } from "../lib/apportion.ts";
import { checkRules, UNMAPPED_RULE } from "../lib/category-map.ts";
import { censusStateSpending } from "../lib/census.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees } from "../lib/privacy.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { internalChecks, ratioChecks, sourceTotalCheck } from "../lib/reconcile.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { VA_CATEGORY_RULES, vaCategories } from "./categories.ts";
import {
  VA,
  VA_GAP_CAUSE,
  VA_GAP_YEARS,
  VA_IN_PROGRESS,
  VA_PRIVACY,
  vaAgencyName,
} from "./config.ts";
import {
  fetchVaDashboard,
  fetchVaYear,
  readDashboardTotal,
  readVaYear,
  sumVaYear,
  vaDashboardPath,
  vaDashboardUrl,
  vaFileName,
  vaRawPath,
  vaUrl,
  type VaYearData,
} from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

const sourceId = (fy: number) => `va-datapoint-expenditures-fy${fy}`;
const dashboardSourceId = (fy: number) => `va-datapoint-dashboard-fy${fy}`;
const TERMS =
  "Public records published by the Virginia Auditor of Public Accounts on Commonwealth Data Point; no license is attached. The site's privacy statement disclaims any warranty of completeness or fitness and says public records are open under the Virginia Freedom of Information Act (read on December 14, 2026; no terms to accept).";

const usd = (cents: number) =>
  `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const billions = (cents: number) => `$${(cents / 1e11).toFixed(1)} billion`;

function buildYear(d: VaYearData) {
  const fy = d.fiscalYear;
  const categories = vaCategories(d);
  const unmapped = categories
    .filter((c) => c.rule === UNMAPPED_RULE)
    .reduce((s, c) => s + Math.abs(c.cents), 0);
  if (unmapped > MAX_UNMAPPED_SHARE * d.totalCents)
    throw new Error(
      `FY${fy}: ${(unmapped / d.totalCents).toFixed(4)} of dollars are in unmapped objects: ${categories
        .filter((c) => c.rule === UNMAPPED_RULE)
        .sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents))
        .slice(0, 10)
        .map((c) => `${c.name} ${c.cents}`)
        .join(", ")}`,
    );
  if (d.monthly.length !== 12) throw new Error(`FY${fy}: ${d.monthly.length} months`);

  const payees = buildPayees(
    d.payees.map((p) => ({ name: p.name, cents: p.cents, stateType: p.kind })),
    d.totalCents,
    VA_PRIVACY,
    VA.topPayees,
    (s) => s,
  );
  printHeldForReview(fy, payees.heldForReview);
  const legacy = d.stats.format === "legacy";
  const fileSelection = `${vaUrl(fy)} ("${vaFileName(fy)}"): every line of its ${d.stats.files.length} monthly CSV files`;
  const object = legacy ? "OBJECT_NAME" : "CATEGORY_NAME and EXPENSE_TYPE";
  const receipt = (query: string, note?: string) => ({
    sourceId: sourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const notes: string[] = [];
  if (d.stats.fixedWidthFiles > 0)
    notes.push(
      `${d.stats.fixedWidthFiles} of this year's monthly files are fixed-width SQL*Plus output rather than quoted CSV; they were read by field width, and ${d.stats.skippedLines} SQL*Plus message lines were skipped.`,
    );
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: VA.fiscalYearStartMonth,
    complete: true,
    precision: 1,
    totalCents: d.totalCents,
    paymentCount: d.payments,
    agencies: aggregateAgencies(d),
    agencyName: vaAgencyName,
    categories,
    payees,
    monthly: d.monthly,
    receipts: {
      total: receipt(`${fileSelection}, summed by AMOUNT`),
      byAgency: receipt(
        `${fileSelection}, summed by AGENCY_NAME`,
        "Abbreviations in Cardinal's agency names are expanded (pipeline/checkbooks/va/config.ts, vaAgencyName).",
      ),
      byCategory: receipt(
        `${fileSelection}, summed by ${object}, AGENCY_NAME and the payee kind`,
        "Expense objects mapped to categories by the rules in pipeline/checkbooks/va/categories.ts; payee kinds read from VENDOR_NAME (pipeline/checkbooks/va/config.ts, vaPayeeKind).",
      ),
      payees: receipt(`${fileSelection}, summed by VENDOR_NAME`),
      monthly: receipt(
        `${fileSelection}, summed by the month of ${legacy ? "VOUCHER_DATE" : "TRANS_DATE"}`,
      ),
    },
    notes,
  });
  return { year, redaction };
}

function aggregateAgencies(d: VaYearData) {
  const m = new Map<string, { name: string; cents: number; count: number }>();
  for (const r of d.ledger) {
    const a = m.get(r.agency) ?? { name: r.agency, cents: 0, count: 0 };
    a.cents += r.cents;
    a.count += r.payments;
    m.set(r.agency, a);
  }
  return [...m.values()];
}

async function main(): Promise<void> {
  checkRules(VA_CATEGORY_RULES);
  const options = runOptions(VA.st);
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];

  for (let fy = VA.firstYear; fy <= VA.lastYear; fy++) {
    await fetchVaYear(options, fy);
    if (fy >= VA.firstDashboardYear) await fetchVaDashboard(options, fy);
  }
  for (const fy of VA_GAP_YEARS) {
    await fetchVaYear(options, fy);
    await fetchVaDashboard(options, fy);
  }

  for (let fy = VA.firstYear; fy <= VA.lastYear; fy++) {
    const data = await readVaYear(REPO_ROOT, fy);
    const { year, redaction } = buildYear(data);
    years.push(year);
    redactions.push(redaction);
    reconciliation.push(...internalChecks(year, sourceId(fy)));
    sources.push(
      sourceFromManifest(options.manifest, vaRawPath(fy), {
        id: sourceId(fy),
        name: "Virginia Auditor of Public Accounts, Commonwealth Data Point expenditures",
        dataset: `"${vaFileName(fy)}" (${data.stats.files.length} monthly CSV files, ${data.payments.toLocaleString("en-US")} lines, ${data.stats.format === "legacy" ? "from the Commonwealth's former accounting system and the universities' systems" : "from Cardinal and the universities' systems"}), summed as each figure's receipt says`,
        url: vaUrl(fy),
        coversYear: fy,
        terms: TERMS,
      }),
    );
    if (fy >= VA.firstDashboardYear) {
      const dash = readDashboardTotal(REPO_ROOT, fy);
      const check = sourceTotalCheck(year, centsToDollars(dash.cents), dashboardSourceId(fy));
      reconciliation.push({
        ...check,
        note: `${check.note} Data Point's expenditure dashboard for fiscal year ${fy}, expenditures by branch of government: the sum of its ${dash.rows} branch amounts (${vaDashboardUrl(fy)}, the file the dashboard page reads).`,
      });
      sources.push(
        sourceFromManifest(options.manifest, vaDashboardPath(fy), {
          id: dashboardSourceId(fy),
          name: "Virginia Auditor of Public Accounts, Commonwealth Data Point expenditure dashboard",
          dataset: `Expenditures by branch of government, fiscal year ${fy} (the dashboard's first view, ${usd(dash.cents)} over ${dash.rows} branches)`,
          url: vaDashboardUrl(fy),
          coversYear: fy,
          terms: TERMS,
        }),
      );
    }
    console.log(`FY${fy}: ${usd(data.totalCents)}, ${data.payments} lines`);
  }

  // The later years: downloaded and summed, but their files do not equal the dashboard's total.
  const missingYears: { fiscalYear: number; reason: string }[] = [];
  for (const fy of VA_GAP_YEARS) {
    const file = await sumVaYear(REPO_ROOT, fy);
    const dash = readDashboardTotal(REPO_ROOT, fy);
    const gap = file.cents - dash.cents;
    if (gap === 0) throw new Error(`FY${fy}: the file now equals the dashboard; build the year`);
    missingYears.push({
      fiscalYear: fy,
      reason: `Not built: Data Point's file for the year ("${vaFileName(fy)}", ${file.payments.toLocaleString("en-US")} lines) sums to ${usd(file.cents)}, while the expenditure dashboard's own total for the year is ${usd(dash.cents)}, a difference of ${usd(gap)} (${((gap / dash.cents) * 100).toFixed(4)}%). The year is left out until the file and the dashboard agree. ${VA_GAP_CAUSE}`,
    });
    console.log(`FY${fy}: file ${usd(file.cents)}, dashboard ${usd(dash.cents)}, gap ${usd(gap)}`);
  }
  missingYears.push({
    fiscalYear: VA_IN_PROGRESS,
    reason: `Fiscal year ${VA_IN_PROGRESS} (July 2026 to June 2027) is in progress.`,
  });

  reconciliation.push(
    ...ratioChecks("census_ratio", years, censusStateSpending(REPO_ROOT, VA.fips), {
      low: VA_CENSUS_BAND.min,
      high: VA_CENSUS_BAND.max,
      maxDrift: 0.1,
      explanation: `Expected gap: ${CENSUS_GAP}`,
    }),
  );

  const medicaid = (fy: number) => {
    const y = years.find((x) => x.fiscalYear === fy);
    const cats = y && Array.isArray(y.byCategory) ? y.byCategory : [];
    return cats.find((c) => c.category === "medical_care")?.amount ?? 0;
  };

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: VA.fips,
    state: VA.postal,
    name: VA.name,
    fiscalYearStartMonth: VA.fiscalYearStartMonth,
    basis: `Every line of the Auditor of Public Accounts' Commonwealth Data Point expenditure files, FY${VA.firstYear}-FY${VA.lastYear} (the legacy download files for FY${VA.firstYear}-FY${VA.lastLegacyYear}, the dashboard's yearly export files from FY${VA.firstDashboardYear}), summed by fiscal year; each year from FY${VA.firstDashboardYear} checked against the expenditure dashboard's own total.`,
    coverage: {
      firstYear: VA.firstYear,
      lastYear: VA.lastYear,
      latestCompleteYear: VA.lastYear,
      missingYears,
      scope: VA_SCOPE,
      censusRatioBand: VA_CENSUS_BAND,
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: [
      ...VA_NOTES,
      `Medicaid (the Department of Medical Assistance Services' claims and managed care premiums) is counted under People's medical care: ${billions(medicaid(2015) * 100)} in fiscal year 2015 and ${billions(medicaid(2019) * 100)} in fiscal year 2019.`,
    ],
  };
  await writeOutputs(VA.st, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${VA.fips}.json: ${years.length} years, ${failed.length} failed checks`,
  );
}

const CENSUS_GAP =
  "Data Point's expenditure files hold every expenditure line of the state agencies and the universities, payroll included, so they sit close to Census general expenditure. They also hold what Census leaves out of general expenditure or counts elsewhere: the Alcoholic Beverage Control Authority's purchases of goods for resale and the Lottery's prizes, unemployment benefits (insurance trust spending in Census terms), bond principal, employer contributions and charges between state agencies; and they net out recoveries and corrections. Census in turn counts spending of state units that keep their own books outside Data Point.";

/** The checkbook-to-Census ratio declared in the file and used for the census_ratio checks. */
export const VA_CENSUS_BAND = {
  min: 0.9,
  max: 1.3,
  justification: `${CENSUS_GAP} Observed FY2015-FY2019: 1.06-1.10. The band starts from the recipe's 0.9-1.4 for a full checkbook, narrowed above to 1.3; a year outside it needs its cause found.`,
};

export const VA_SCOPE = {
  includes: [
    "Every expenditure line in the Auditor of Public Accounts' Commonwealth Data Point files for fiscal years 2015 to 2019 (July 2014 to June 2019): the payments of the executive, legislative, judicial and independent agencies and of the public universities and colleges, from the Commonwealth's accounting systems (the former system to fiscal 2016, Cardinal from fiscal 2017) and the universities' own systems.",
    "Payroll, as lines without a payee: salaries, wages, the employer's health insurance, retirement and Social Security contributions (payroll runs such as 'PAYROLL', 'CIPPS' and the universities' 'HR Payroll' runs).",
    "Medicaid claims and managed care premiums paid by the Department of Medical Assistance Services, recorded from fiscal 2017 as lines without a payee ('MISCELLANEOUS ADJUSTMENT').",
    "Aid to school divisions and localities, grants to organizations, construction, debt service, the Alcoholic Beverage Control Authority's purchases for resale and the Lottery's prizes.",
    "Journal entries, internal cost distributions, recoveries and corrections, including negative amounts, as Data Point records them.",
  ],
  excludes: [
    "Payee names the agencies withhold as confidential under the Virginia Freedom of Information Act, FERPA, HIPAA and other laws: Data Point's About page says these items are excluded or redacted. Withheld lines appear under labels such as '** CONTACT AGENCY FOR MORE INFO **'.",
    "Fiscal years 2020 to 2026: Data Point's files for these years do not add up to its own dashboard totals, so they are not built (see the missing years).",
    "Fiscal year 2027 (July 2026 to June 2027), still in progress.",
    "Revenue, budgets and salaries by person, which Data Point publishes separately.",
  ],
};

export const VA_NOTES = [
  "Source: the Virginia Auditor of Public Accounts' Commonwealth Data Point. Fiscal years 2015 and 2016 come from the files on its legacy download page (the Commonwealth's former accounting system and the universities' systems); fiscal years 2017 to 2019 from the dashboard's yearly export files (Cardinal and the universities' systems). Each Cardinal year equals the dashboard's own total for the year to the cent. The dashboard holds only part of fiscal year 2016, so the two legacy years have no independent total; they are checked by their own sums and against Census.",
  "This is an expenditure ledger, not only a list of checks: besides payments to vendors, governments and people it holds payroll, journal entries, internal cost distributions and recoveries, recorded under the accounting system's own labels instead of a payee. Those lines are shown as not itemized under their labels; negative corrections and recoveries are kept, as Data Point's totals keep them. The files carry no payment status, so there are no canceled or voided payments to leave out.",
  "Data Point's files for fiscal years 2020 to 2026 were downloaded and summed on December 14, 2026, but none equals the expenditure dashboard's own total for its year (the gaps run from $0.2 million in fiscal 2026 to $5.2 billion in fiscal 2020, mostly in the universities' data), so they are listed as missing years with both totals. No comparison with the Commonwealth's Annual Comprehensive Financial Report is made: the Department of Accounts publishes it only on www.doa.virginia.gov, whose robots.txt disallows all agents but a few named search engines, and the copy filed with the MSRB's EMMA could not be read (emma.msrb.org answers with HTTP 403).",
  "Payee names withheld by the agencies ('** CONTACT AGENCY FOR MORE INFO **', '*****', 'Contact George Mason University for payee information') are counted with payments to individuals, as are payees whose names read as a person's, such as employees reimbursed for travel.",
  "Cardinal records the Alcoholic Beverage Control Authority, the Lottery and some other agencies under business units ('Lottery Wire Business Unit', 'DMAS Wire Business Unit', 'DOA Transfers PayOps'); they are listed as Data Point names them.",
];

await main();
