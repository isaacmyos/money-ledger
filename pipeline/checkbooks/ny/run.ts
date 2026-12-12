// New York checkbook: npx tsx pipeline/checkbooks/ny/run.ts [--offline] [--review]
// Reads Open Book New York's State Payments, one "Entire Fiscal Year" export per year from FY2013
// (the first year published) to the latest complete fiscal year, checks each year's total against
// the Comptroller's own search total, compares totals with Census and the State's ACFRs, and writes
// data/checkbooks/36.json.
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
import { NY_CATEGORY_RULES, nyCategories } from "./categories.ts";
import { NY, nyAcfrUrl, nyAgencyName, nyPrivacy } from "./config.ts";
import {
  acfrGovernmentalExpenditures,
  fetchNyAcfr,
  fetchNyYear,
  nyAcfrPath,
  nyExportFileName,
  nyExportUrl,
  nySummaryUrl,
  readNyYear,
  readSummary,
  type NyYearData,
} from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

const sourceId = (fy: number) => `ny-open-book-payments-fy${fy}`;
const acfrSourceId = (fy: number) => `ny-osc-acfr-fy${fy}`;

function buildYear(d: NyYearData, summaryCents: number) {
  const fy = d.fiscalYear;
  if (d.totalCents !== summaryCents)
    console.log(`FY${fy}: export ${d.totalCents} cents, search total ${summaryCents} cents`);
  const categories = nyCategories(d);
  const unmapped = categories
    .filter((c) => c.rule === UNMAPPED_RULE)
    .reduce((s, c) => s + Math.abs(c.cents), 0);
  if (unmapped > MAX_UNMAPPED_SHARE * d.totalCents)
    throw new Error(
      `FY${fy}: ${(unmapped / d.totalCents).toFixed(4)} of dollars are in unmapped purposes: ${categories
        .filter((c) => c.rule === UNMAPPED_RULE)
        .sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents))
        .slice(0, 10)
        .map((c) => `${c.name} ${c.cents}`)
        .join(", ")}`,
    );

  const payees = buildPayees(
    d.payees.map((p) => ({ name: p.name, cents: p.cents, stateType: p.kind })),
    d.totalCents,
    nyPrivacy(d.pooledNames, d.bulkNames),
    NY.topPayees,
    (s) => s.replace(/\s+/g, " ").trim(),
  );
  printHeldForReview(fy, payees.heldForReview);
  const fileSelection = `${nyExportUrl(fy)} (POST, as the page's "Entire Fiscal Year" export form sends it): the file "${nyExportFileName(fy).replace(/\.zip$/, "")}" in the zip, every payment row`;
  const receipt = (query: string, note?: string) => ({
    sourceId: sourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: NY.fiscalYearStartMonth,
    complete: fy <= NY.lastYear,
    precision: 1,
    totalCents: d.totalCents,
    paymentCount: d.payments,
    agencies: d.ledger.map((r) => ({ name: r.agency, cents: r.cents, count: r.payments })),
    agencyName: nyAgencyName,
    categories,
    payees,
    monthly: d.monthly,
    receipts: {
      total: receipt(`${fileSelection}, summed by Amount`),
      byAgency: receipt(
        `${fileSelection}, summed by "Agency/Business Unit"`,
        "Spellings that differ only in capitals are one agency.",
      ),
      byCategory: receipt(
        `${fileSelection}, summed by Purpose, "Agency/Business Unit" and the payee kind`,
        "Purposes mapped to categories by the rules in pipeline/checkbooks/ny/categories.ts; payee kinds from the Vendor ID prefix and name (pipeline/checkbooks/ny/config.ts).",
      ),
      payees: receipt(`${fileSelection}, summed by "Payee/Vendor"`),
      monthly: receipt(`${fileSelection}, summed by the month of "Payment Date"`),
    },
    notes: [],
  });
  return { year, redaction };
}

async function main(): Promise<void> {
  checkRules(NY_CATEGORY_RULES);
  const options = runOptions(NY.st);
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  const acfr = new Map<number, { amount: number; sourceId: string }>();

  for (let fy = NY.firstYear; fy <= NY.lastYear; fy++) {
    await fetchNyYear(options, fy);
    await fetchNyAcfr(options, fy);
  }
  for (let fy = NY.firstYear; fy <= NY.lastYear; fy++) {
    const data = await readNyYear(REPO_ROOT, fy);
    const summary = readSummary(REPO_ROOT, fy);
    const { year, redaction } = buildYear(data, summary.cents);
    years.push(year);
    redactions.push(redaction);
    reconciliation.push(...internalChecks(year, sourceId(fy)));
    const check = sourceTotalCheck(year, centsToDollars(summary.cents), sourceId(fy));
    reconciliation.push({
      ...check,
      note: `${check.note} The Comptroller's State Payments search, summary by agency, for payment dates ${fy - 1}-04-01 to ${fy}-03-31: "Total Amount" over ${summary.agencies} agency rows (${nySummaryUrl(fy)}, POST).`,
    });
    sources.push(
      sourceFromManifest(options.manifest, `${NY.rawDir}/fy${fy}.txt.zip`, {
        id: sourceId(fy),
        name: "New York State Office of the State Comptroller, Open Book New York State Payments",
        dataset: `State Payments, entire fiscal year ${fy} export ("${nyExportFileName(fy)}", tab-delimited, ${data.payments.toLocaleString("en-US")} payments), summed as each figure's receipt says; the year's total checked against the State Payments search total`,
        url: NY.checkbookUrl,
        coversYear: fy,
        terms:
          "Public information published by the Office of the State Comptroller (Open Book New York)",
      }),
    );
    const millions = acfrGovernmentalExpenditures(REPO_ROOT, fy);
    acfr.set(fy, { amount: millions * 1_000_000, sourceId: acfrSourceId(fy) });
    sources.push(
      sourceFromManifest(options.manifest, nyAcfrPath(fy), {
        id: acfrSourceId(fy),
        name: `New York State Office of the State Comptroller, Annual Comprehensive Financial Report ${fy}`,
        dataset: `Statement of Revenues, Expenditures and Changes in Fund Balances, Governmental Funds, year ended March 31, ${fy}: Total expenditures, Total column ($${millions.toLocaleString("en-US")} million)`,
        url: nyAcfrUrl(fy),
        coversYear: fy,
        terms: "Public information published by the Office of the State Comptroller",
      }),
    );
    console.log(
      `FY${fy}: $${year.total.toLocaleString("en-US")} (ACFR $${millions.toLocaleString("en-US")}M)`,
    );
  }

  const benefits = (fy: number) => {
    const y = years.find((x) => x.fiscalYear === fy);
    const cats = y && Array.isArray(y.byCategory) ? y.byCategory : [];
    const dollars = cats
      .flatMap((c) => c.stateCategories)
      .filter((s) => s.rule === "ny-grants-unemployment-benefits")
      .reduce((sum, s) => sum + s.amount, 0);
    return `$${(dollars / 1e9).toFixed(1)} billion`;
  };
  const uiSurge = `the unemployment benefit run paid by the Labor Department rose from ${benefits(2020)} in fiscal 2020 to ${benefits(2021)} in fiscal 2021 (April 2020 to March 2021) and ${benefits(2022)} in fiscal 2022`;
  const outsideMedicaidPayroll =
    "Open Book's State Payments leave out payments made through other systems: state employee payroll and Medicaid payments to providers through eMedNY, and payments to people protected by statute";
  reconciliation.push(
    ...ratioChecks("census_ratio", years, censusStateSpending(REPO_ROOT, NY.fips), {
      low: NY_CENSUS_BAND.min,
      high: NY_CENSUS_BAND.max,
      maxDrift: 0.12,
      explanation: `Expected gap: ${outsideMedicaidPayroll}. Census general expenditure counts both. The checkbook in turn includes tax refunds, unemployment benefits, employee and retiree health insurance, debt principal and money moved to state accounts and public authorities, which Census general expenditure leaves out or counts elsewhere.`,
      explainedYears: {
        2021: `In this checkbook ${uiSurge}. Census counts unemployment benefits as insurance trust expenditure, outside general expenditure, so the ratio rose for that year. The usual gap: ${outsideMedicaidPayroll}.`,
      },
    }),
    ...ratioChecks("state_ledger_ratio", years, acfr, {
      low: 0.5,
      high: 0.85,
      maxDrift: 0.15,
      explanation: `Expected gap: the ACFR's governmental funds expenditures count payroll, fringe benefits and Medicaid on an accrual basis; ${outsideMedicaidPayroll}. The checkbook includes payments from funds outside the governmental funds (unemployment benefits, the health insurance fund) and tax refunds, which the ACFR nets against revenue.`,
      explainedYears: {
        2021: `In this checkbook ${uiSurge}. Unemployment benefits are paid from the Unemployment Insurance enterprise fund, outside the ACFR's governmental funds, so the ratio rose for that year.`,
      },
    }),
  );

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: NY.fips,
    state: NY.postal,
    name: NY.name,
    fiscalYearStartMonth: NY.fiscalYearStartMonth,
    basis: `Every payment in Open Book New York's State Payments "Entire Fiscal Year" exports (Office of the State Comptroller), FY${NY.firstYear}-FY${NY.lastYear}, summed by fiscal year; each year's total checked against the Comptroller's State Payments search.`,
    coverage: {
      firstYear: NY.firstYear,
      lastYear: NY.lastYear,
      latestCompleteYear: NY.lastYear,
      missingYears: [],
      scope: NY_SCOPE,
      censusRatioBand: NY_CENSUS_BAND,
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: NY_NOTES,
  };
  await writeOutputs(NY.st, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${NY.fips}.json: ${years.length} years, ${failed.length} failed checks`,
  );
}

/** The checkbook-to-Census ratio declared in the file and used for the census_ratio checks. */
export const NY_CENSUS_BAND = {
  min: 0.585,
  max: 1.085,
  justification:
    "Open Book New York's State Payments leave out state payroll and Medicaid payments to providers (both paid through other systems, by the Comptroller's statement), which Census general expenditure counts; they include tax refunds, unemployment benefits, the State Health Insurance Program's premiums and claims, debt principal and money moved to state accounts and public authorities, which Census general expenditure leaves out or counts elsewhere. Observed FY2013-FY2024: 0.59-0.76 in ordinary years, and 1.08 in FY2021, when the pandemic unemployment benefit run ($72.1 billion, insurance trust spending in Census terms) was paid through this checkbook. The band is that observed range, 0.5 wide, the most the shared test allows; a year outside it needs its cause found. FY2021 is also flagged in its check as far from the usual ratio, with that reason.",
};

export const NY_SCOPE = {
  includes: [
    "Every payment in the Office of the State Comptroller's Open Book New York State Payments, fiscal 2013 (from April 1, 2012) to fiscal 2026, as published in its Entire Fiscal Year exports: payments by state agencies.",
    "School aid, aid to New York City and the counties (including public assistance paid through them), and grants to organizations.",
    "Premiums and claims of the State Health Insurance Program for state and participating local employees and retirees, the State's pension contributions, and debt service paid to bond trustees.",
    "Tax refunds paid by the Department of Taxation and Finance, and unemployment insurance benefits, each recorded as bulk lines without individual payees.",
    "Money moved to state accounts, trustees and state public authorities (the Urban Development Corporation, the Dormitory Authority, the MTA), which spend it again outside this checkbook.",
  ],
  excludes: [
    "State employee payroll, paid through the payroll system (the Comptroller's statement).",
    "Medicaid payments to providers, paid through eMedNY (the Comptroller's statement).",
    "Payments to people whose confidentiality is protected by statute, such as crime victims, jurors and tax refund recipients, and payments from funds held in a fiduciary capacity such as payroll withholdings (the Comptroller's statement).",
    "Spending by public authorities and the State's other units from their own accounts.",
    "Fiscal 2027 (April 2026 to March 2027), still in progress.",
  ],
};

export const NY_NOTES = [
  "Open Book New York publishes State Payments from April 1, 2012 (fiscal 2013). Fiscal 2027 (April 2026 to March 2027) is in progress and not included.",
  "Payroll and Medicaid payments to providers are not in this checkbook: the Comptroller says State Payments leave out payments made through other systems, such as payroll to state employees and Medicaid payments to providers (eMedNY), and payments to people whose confidentiality is protected by statute, such as crime victims, jurors and tax refund recipients. Health Department payments here are the Medicaid share paid through the State's own accounts (for example the federal Medicare Part D payment) and other health programs.",
  "Payees the Comptroller lists as 'CONFIDENTIAL', and pools of one-time payees named for the pool (Vendor ID prefix 01, such as 'UCS JURORS - ONLY' or 'SUNY STUDENT CLAIMS'), are counted with payments to individuals.",
  "Tax refund accounts (Vendor ID prefix 02, such as 'RFND DTF PASS THROUGH ENTITY TAX') and the Labor Department's unemployment benefit run ('UNEMPLOYMENT INSURANCE BENEFITS') are one line each for many recipients; they are shown as not itemized under their own labels.",
  "Money the Labor Department moves to its unemployment insurance clearing account, and money moved to debt service and dedicated accounts held by trustees, is recorded under 'Transfers between state accounts'. So is money passed to state public authorities (the Urban Development Corporation, the Dormitory Authority, the MTA, the Housing Finance Agency), whose own payments are not in this checkbook.",
  "Purchasing card bills paid to 'JP MORGAN - P CARD' and its travel and network cards (about $0.7 billion in fiscal 2026) are read as a person's name by the privacy detector and counted with payments to individuals; the cards pay for agencies' supplies and travel.",
  "Purposes are the Statewide Financial System's account descriptions; a voucher charged to several accounts lists them together, and is shown under 'Several purposes' within the category of the first rule any of its accounts matches.",
  "Negative amounts (about 9,000 a year, under 0.1% of dollars) are corrections recorded by the Comptroller and are kept, as the Comptroller's own totals keep them. The export has no canceled or voided payments.",
];

await main();
