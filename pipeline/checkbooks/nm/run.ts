// New Mexico checkbook: npx tsx pipeline/checkbooks/nm/run.ts [--offline] [--review]
// Reads the Sunshine Portal's purchase-order exports (https://ssp.nm.gov/data-download) for FY2022,
// the first year published line by line, to FY2026, the latest complete year; sums the amount paid
// against each line (`Expended`) by agency and payee; checks each year's total against the three
// branch files, Census and the FY2025 ACFR; and writes data/checkbooks/35.json.
import type {
  CheckbookFile,
  CheckbookReconciliation,
  CheckbookYear,
} from "../../../schema/checkbook.ts";
import type { Source } from "../../../schema/types.ts";
import { centsToDollars } from "../lib/apportion.ts";
import { assembleYear } from "../lib/assemble.ts";
import { censusStateSpending } from "../lib/census.ts";
import { readableAgencyName } from "../lib/normalize.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees } from "../lib/privacy.ts";
import { internalChecks, ratioChecks, sourceTotalCheck } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { cacheFile } from "../../lib/fetch/index.ts";
import {
  NM,
  NM_ACFR,
  NM_ACFR_EXPENDITURES,
  NM_ACRONYMS,
  NM_AGENCY_NAMES,
  NM_BRANCHES,
  NM_MISSING_YEARS,
  NM_PRIVACY,
  nmYearDir,
} from "./config.ts";
import { fetchNmYear, type NmYearData } from "./fetch.ts";
import { must } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";

const ACFR_SOURCE = "nm-dfa-acfr-fy2025";
const sourceId = (fy: number) => `nm-ssp-purchases-fy${fy}`;

export const nmAgencyName = (raw: string): string =>
  NM_AGENCY_NAMES[raw] ?? readableAgencyName(raw, NM_ACRONYMS);

const billions = (cents: number) => `$${(cents / 1e11).toFixed(2)} billion`;

const CATEGORIES_NOTE =
  "Not published: the Sunshine Portal's purchase-order export has no account, object or commodity code, only a free-text line description, so what was bought cannot be mapped to the shared categories from the state's own codes.";
const MONTHLY_NOTE =
  "Not published: the export dates each purchase order (PO Date), not the payments made against it, so payments cannot be placed in months.";

export const NM_CENSUS_BAND = {
  low: 0.2,
  high: 0.4,
  maxDrift: 0.05,
  explanation:
    "Expected gap: the Sunshine Portal export holds only payments made against purchase orders in SHARE, the state's accounting system. Census state general expenditure also counts state payroll, Medicaid and other payments made without a purchase order (the Health Care Authority's purchase-order lines are $1.4-1.5 billion a year from FY2025, a small part of its spending), the public universities' own spending (no university is among the export's agencies), and debt interest; so the checkbook sits far below Census.",
};

export const NM_ACFR_BAND = {
  low: 0.25,
  high: 0.5,
  maxDrift: 0.05,
  explanation:
    "Expected gap: the ACFR's governmental funds expenditures (modified accrual basis) count payroll, Medicaid and other payments made without a purchase order, debt principal and interest, which are not in the purchase-order export; the export, in turn, includes purchases by enterprise and trust funds (such as the Retiree Health Care Authority's health plan payments) that governmental funds leave out.",
};

function buildYear(d: NmYearData) {
  const fy = d.fiscalYear;
  if (d.datesOutsideYear !== 0)
    throw new Error(`FY${fy}: ${d.datesOutsideYear} PO dates fall outside the fiscal year`);
  const branchLines = NM_BRANCHES.reduce((s, b) => s + d.branches[b].lines, 0);
  if (branchLines !== d.lines)
    throw new Error(
      `FY${fy}: branch files hold ${branchLines} lines, the all-branches file ${d.lines}`,
    );

  const payees = buildPayees(
    [...d.vendors.entries()].map(([name, cents]) => ({ name, cents })),
    d.totalCents,
    NM_PRIVACY,
    NM.topPayees,
    (s) => s,
    // Who each agency paid, for the payee ledger.
    [...d.pairs].map(([k, cents]) => {
      const [agency = "", name = ""] = k.split("\u0000");
      return { name, cents, agency };
    }),
  );
  printHeldForReview(fy, payees.heldForReview);

  const all = d.files.all;
  const receipt = (query: string, note?: string) => ({
    sourceId: sourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: NM.fiscalYearStartMonth,
    complete: fy <= NM.lastYear,
    precision: 1,
    totalCents: d.totalCents,
    // Rows are purchase-order lines, not payments: the export does not count payments.
    paymentCount: null,
    agencies: [...d.agencies.entries()].map(([name, a]) => ({
      name,
      cents: a.cents,
      count: null,
    })),
    agencyName: nmAgencyName,
    categories: { note: CATEGORIES_NOTE },
    payees,
    monthly: { note: MONTHLY_NOTE },
    receipts: {
      total: receipt(
        `${all.url}: every row, column "Expended" summed`,
        "The amount paid against each purchase-order line of the fiscal year, as of the export (data as of October 31, 2026).",
      ),
      byAgency: receipt(`${all.url}: every row, column "Expended" summed by column "Agency"`),
      payees: receipt(`${all.url}: every row, column "Expended" summed by column "Vendor"`),
    },
    notes: [
      `${d.lines.toLocaleString("en-US")} purchase-order lines on ${d.orders.toLocaleString("en-US")} purchase orders; ${billions(d.orderedCents)} ordered, of which ${billions(d.totalCents)} had been paid when the export was made.`,
      `${d.negative.lines} lines carry negative amounts paid (credits and discounts, $${Math.round(-d.negative.cents / 100).toLocaleString("en-US")} in all); they are kept as recorded.`,
    ],
  });
  return { year, redaction };
}

async function main(): Promise<void> {
  const options = runOptions(NM);
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (let fy = NM.firstYear; fy <= NM.lastYear; fy++) {
    const data = await fetchNmYear(options, fy);
    const { year, redaction } = buildYear(data);
    years.push(year);
    redactions.push(redaction);
    reconciliation.push(...internalChecks(year, sourceId(fy)));
    const branchCents = NM_BRANCHES.reduce((s, b) => s + data.branches[b].cents, 0);
    const check = sourceTotalCheck(year, centsToDollars(branchCents), sourceId(fy));
    reconciliation.push({
      ...check,
      note: `${check.note} The source's own total is the sum of its Executive, Judicial and Legislative branch files (column "Expended"), published separately from the all-branches file.`,
    });
    sources.push(
      sourceFromManifest(options.manifest, `${nmYearDir(fy)}/`, {
        id: sourceId(fy),
        name: "New Mexico Department of Information Technology, Sunshine Portal purchase orders",
        dataset: `Sunshine Portal bulk purchase exports for fiscal year ${fy} (all branches, and the Executive, Judicial and Legislative branch files), purchase-order lines from SHARE, the state's accounting system, data as of October 31, 2026; linked from ${NM.downloadPage}`,
        url: NM.downloadPage,
        coversYear: fy,
        terms: NM.terms,
      }),
    );
    console.log(`FY${fy}: $${year.total.toLocaleString("en-US")}`);
  }

  await cacheFile(options, NM_ACFR.url, NM_ACFR.path, "ACFR FY2025");
  sources.push(
    sourceFromManifest(options.manifest, NM_ACFR.path, {
      id: ACFR_SOURCE,
      name: "New Mexico Department of Finance and Administration, Annual Comprehensive Financial Report",
      dataset: `State of New Mexico FY2025 financial statements and ACFR, statistical section, Schedule A-4 "Changes in Fund Balances - Governmental Funds, Last Ten Fiscal Years" (printed page ${NM_ACFR.printedPage}, PDF page ${NM_ACFR.pdfPage}), row "Total Expenditures", FY2016-FY2025, in thousands`,
      url: NM_ACFR.url,
      coversYear: 2025,
      terms: "Public record of the State of New Mexico",
    }),
  );

  reconciliation.push(
    ...ratioChecks("census_ratio", years, censusStateSpending(REPO_ROOT, NM.fips), NM_CENSUS_BAND),
    ...ratioChecks(
      "state_ledger_ratio",
      years,
      new Map(
        Object.entries(NM_ACFR_EXPENDITURES).map(([fy, thousands]) => [
          Number(fy),
          { amount: thousands * 1000, sourceId: ACFR_SOURCE },
        ]),
      ),
      NM_ACFR_BAND,
    ),
  );
  const censusRatios = reconciliation
    .filter((r) => r.check === "census_ratio")
    .map((r) => must(r.ratio, "r.ratio").toFixed(2));

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: NM.fips,
    state: NM.postal,
    name: NM.name,
    fiscalYearStartMonth: NM.fiscalYearStartMonth,
    basis: `Amounts paid against purchase-order lines in the Sunshine Portal's bulk purchase exports (${NM.downloadPage}), FY${NM.firstYear}-FY${NM.lastYear}, summed by agency and payee from the cached files.`,
    coverage: {
      firstYear: NM.firstYear,
      lastYear: NM.lastYear,
      latestCompleteYear: NM.lastYear,
      missingYears: NM_MISSING_YEARS,
      scope: {
        includes: [
          `Every purchase-order line the Sunshine Portal publishes for FY${NM.firstYear} (the first year published line by line) to FY${NM.lastYear}, for all three branches of state government: 118 agencies a year, from the Public Education Department to the district courts and the Legislative Council Service.`,
          "The amount paid against each line so far (the export's 'Expended' column), not the amount ordered; credits recorded as negative amounts are kept.",
          "Payments to school districts, counties, cities and other public bodies when an agency paid them against a purchase order, such as the Public Education Department's payments to school districts.",
        ],
        excludes: [
          "State payroll: employees are a separate section of the portal and are not in the purchase-order export.",
          "Payments made without a purchase order, such as most Medicaid payments to providers and managed care organizations, pension benefits and debt service.",
          "The public universities' and colleges' own spending: none is among the export's agencies.",
          `Fiscal years before FY${NM.firstYear}, which the portal publishes only as amounts ordered by agency and vendor, and FY2027, which is in progress.`,
          "What was bought (categories) and payment months: the export has no account code and no payment dates.",
          "Names of people: payees whose names read as a person's are counted together as payments to individuals.",
        ],
      },
      censusRatioBand: {
        min: NM_CENSUS_BAND.low,
        max: NM_CENSUS_BAND.high,
        justification: `${NM_CENSUS_BAND.explanation.replace(/^Expected gap: /, "")} Observed FY2022-FY2024: ${censusRatios.join(", ")}. This is the band set in pipeline/checkbooks/nm/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: [
      "New Mexico's Sunshine Portal publishes purchase orders, not a register of every payment: each row is a purchase-order line with the amount ordered and the amount paid against it so far. This file counts the amount paid. Payments the state makes without a purchase order (payroll, most Medicaid, pensions, debt service) are not in it, so its totals are far below the state's spending.",
      "A fiscal year here is the budget year of the purchase order (its PO date falls between July and June); payments against an order can be made after June 30, and the export (data as of October 31, 2026) counts them with the order's year.",
      "The Public Education Department's purchase orders hold most of the dollars ($3.9-5.2 billion a year), largely payments to school districts.",
      "The Human Services Department became the Health Care Authority in FY2024; both names appear, as the export records them.",
      "The export records no payee type and never withholds a name, so people are found by their names (pipeline/checkbooks/lib/person.ts) and counted together as payments to individuals.",
      "The Sunshine Portal is run by the Department of Information Technology with the Department of Finance and Administration, from SHARE, the state's accounting system.",
    ],
  };
  await writeOutputs(NM, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${NM.fips}.json: ${years.length} years, ${failed.length} failed checks`,
  );
}

if (isMain(import.meta)) await main();
