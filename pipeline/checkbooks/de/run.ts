// Delaware checkbook: npx tsx pipeline/checkbooks/de/run.ts [--offline] [--review]
// Reads the State of Delaware Checkbook (data.delaware.gov 5s6n-7hpx) for FY2015 to the latest
// complete fiscal year, summed on the server; checks each year's total against the Expenditure
// Details dataset (7bip-nb4g, FY2021 on), Census and the FY2025 ACFR; and writes
// data/checkbooks/10.json.
import type {
  CheckbookFile,
  CheckbookReconciliation,
  CheckbookYear,
} from "../../../schema/checkbook.ts";
import type { Source } from "../../../schema/types.ts";
import { centsToDollars } from "../lib/apportion.ts";
import { assembleYear, type CategoryInput } from "../lib/assemble.ts";
import { checkRules, mapCategory, UNMAPPED_RULE } from "../lib/category-map.ts";
import { censusStateSpending } from "../lib/census.ts";
import { fiscalPeriodMonth, readableAgencyName } from "../lib/normalize.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees } from "../lib/privacy.ts";
import { internalChecks, ratioChecks, sourceTotalCheck } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { cacheFile } from "../lib/stream-download.ts";
import { DE_CATEGORY_RULES, dePayeeType } from "./categories.ts";
import {
  DE,
  DE_ACFR,
  DE_ACFR_EXPENDITURES,
  DE_ACRONYMS,
  DE_AGENCY_NAMES,
  DE_GRANT_CATEGORIES,
  DE_PRIVACY,
} from "./config.ts";
import {
  deYearDir,
  fetchDeDetailTotals,
  fetchDeYear,
  millsToCents,
  type DeYearData,
} from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

const ACFR_SOURCE = "de-dof-acfr-fy2025";
const DETAIL_SOURCE = "de-checkbook-expenditure-details";

const sourceId = (fy: number) => `de-checkbook-fy${fy}`;

const agencyName = (raw: string) => DE_AGENCY_NAMES[raw] ?? readableAgencyName(raw, DE_ACRONYMS);

const GRANT_SET = new Set<string>(DE_GRANT_CATEGORIES);

const CENSUS_BAND = {
  low: 0.9,
  high: 1.4,
  maxDrift: 0.15,
  explanation:
    "Expected gap: the checkbook holds payments Census leaves out of state general expenditure or counts once: everything school districts and charter schools pay through the state's accounting system, including from their local funds (Census counts the state's aid to them, not what they pay from local funds); employee health costs recorded twice, as agencies' employer premiums into the state health plan and as the plan's payments to insurers and pharmacy managers; pension and retiree health trust money sent to the trusts' custodian for investment; employees' own deductions passed on to retirement plans; and loans. Most general obligation debt service is not recorded in the checkbook, and Census counts it.",
};

const ACFR_BAND = {
  low: 1.0,
  high: 1.5,
  maxDrift: 0.15,
  explanation:
    "Expected gap: the ACFR's governmental funds expenditures (modified accrual basis) include the local school district funds but leave out the Department of Transportation, the Lottery and other enterprise funds and the pension and retiree health trusts, whose payments are in the checkbook; the checkbook also records employee health costs twice (employer premiums and the health plan's claim payments) and employees' deductions passed on. Most general obligation debt service, in the ACFR, is not in the checkbook.",
};

function buildYear(d: DeYearData) {
  const fy = d.fiscalYear;
  // Sums are compared exactly, in thousandths of a dollar (see parseMills).
  const sum = (rows: readonly { mills: number }[]) => rows.reduce((s, r) => s + r.mills, 0);
  const totalMills = d.total.mills;
  const same = (what: string, mills: number) => {
    if (mills !== totalMills)
      throw new Error(
        `FY${fy}: ${what} sum to ${mills} thousandths, the total query to ${totalMills}`,
      );
  };
  same("ledger rows", sum(d.ledger));
  same("payees", sum(d.payees));
  same("months", sum(d.monthly));
  const ledgerPayments = d.ledger.reduce((s, r) => s + r.payments, 0);
  if (ledgerPayments !== d.total.payments)
    throw new Error(
      `FY${fy}: ledger counts ${ledgerPayments} payments, the total query ${d.total.payments}`,
    );
  const grantLedger = sum(d.ledger.filter((r) => GRANT_SET.has(r.category)));
  if (sum(d.grants) !== grantLedger)
    throw new Error(
      `FY${fy}: grants by payee sum to ${sum(d.grants)}, the ledger's to ${grantLedger}`,
    );
  const totalCents = millsToCents(totalMills);

  // Grant accounts come from the grants query (by payee); every other account from the ledger.
  const categories: CategoryInput[] = [
    ...d.ledger
      .filter((r) => !GRANT_SET.has(r.category))
      .map((r) => ({
        code: r.category,
        name: r.category,
        ...mapCategory(DE_CATEGORY_RULES, {
          code: r.category,
          name: r.category,
          agency: r.department,
          program: r.division,
          payeeType: "",
        }),
        cents: millsToCents(r.mills),
        agency: r.department,
      })),
    ...d.grants.map((r) => ({
      code: r.category,
      name: r.category,
      ...mapCategory(DE_CATEGORY_RULES, {
        code: r.category,
        name: r.category,
        agency: r.department,
        program: r.division,
        payeeType: dePayeeType(r.vendor),
      }),
      cents: millsToCents(r.mills),
      payee: r.vendor,
      agency: r.department,
    })),
  ];
  const unmapped = categories
    .filter((c) => c.rule === UNMAPPED_RULE)
    .reduce((s, c) => s + Math.abs(c.cents), 0);
  if (unmapped > MAX_UNMAPPED_SHARE * totalCents)
    throw new Error(`FY${fy}: ${(unmapped / totalCents).toFixed(4)} of dollars are unmapped`);

  const payees = buildPayees(
    d.payees.map((p) => ({ name: p.vendor, cents: millsToCents(p.mills) })),
    totalCents,
    DE_PRIVACY,
    DE.topPayees,
    (s) => s.replace(/\s+/g, " ").trim(),
  );
  printHeldForReview(fy, payees.heldForReview);

  const receipt = (query: string, note?: string) => ({
    sourceId: sourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: DE.fiscalYearStartMonth,
    complete: fy <= DE.lastYear,
    precision: 1,
    totalCents,
    paymentCount: d.total.payments,
    agencies: d.ledger.map((r) => ({
      name: r.department,
      cents: millsToCents(r.mills),
      count: r.payments,
    })),
    agencyName,
    categories,
    payees,
    monthly: d.monthly.map((m) => ({
      month: fiscalPeriodMonth(fy, m.period, DE.fiscalYearStartMonth),
      cents: millsToCents(m.mills),
    })),
    receipts: {
      total: receipt(
        d.receipts.total,
        "Every payment of the fiscal year, summed with no grouping.",
      ),
      byAgency: receipt(
        d.receipts.ledger,
        "Agency is the 'department' column; summed over division, account name and fund type.",
      ),
      byCategory: receipt(
        d.receipts.ledger,
        `Account names mapped to categories by the rules in pipeline/checkbooks/de/categories.ts; the grant accounts (${DE_GRANT_CATEGORIES.join(", ")}) are taken by payee from this query instead: ${d.receipts.grants}`,
      ),
      payees: receipt(d.receipts.payees),
      monthly: receipt(d.receipts.monthly, "Fiscal period 1 is July."),
    },
    notes: [],
  });
  return { year, redaction };
}

/** Our total against the Expenditure Details dataset's total for the same year. */
function detailCrosscheck(y: CheckbookYear, theirsMills: number): CheckbookReconciliation {
  const theirs = centsToDollars(millsToCents(theirsMills));
  const ok = theirs === y.total;
  return {
    check: "published_crosscheck",
    fiscalYear: y.fiscalYear,
    ours: y.total,
    theirs,
    ratio: null,
    status: ok ? "pass" : "fail",
    note: ok
      ? "Equals the total of the Delaware Checkbook Expenditure Details dataset (7bip-nb4g), the same payments published with their fund, account and program chartfields."
      : `Differs from the Expenditure Details dataset (7bip-nb4g) by $${(y.total - theirs).toLocaleString("en-US")}.`,
    sourceId: DETAIL_SOURCE,
  };
}

async function main(): Promise<void> {
  checkRules(DE_CATEGORY_RULES);
  const options = runOptions(DE.st);
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (let fy = DE.firstYear; fy <= DE.lastYear; fy++) {
    const data = await fetchDeYear(options, fy);
    const { year, redaction } = buildYear(data);
    years.push(year);
    redactions.push(redaction);
    reconciliation.push(...internalChecks(year, sourceId(fy)));
    reconciliation.push(
      sourceTotalCheck(year, centsToDollars(millsToCents(data.total.mills)), sourceId(fy)),
    );
    sources.push(
      sourceFromManifest(options.manifest, `${deYearDir(fy)}/`, {
        id: sourceId(fy),
        name: "Delaware Department of Finance, State of Delaware Checkbook",
        dataset: `State of Delaware Checkbook (data.delaware.gov ${DE.dataset}), fiscal year ${fy}, summed by the SoQL queries in each figure's receipt; every payment, negative corrections included`,
        url: DE.datasetUrl,
        coversYear: fy,
        terms: DE.terms,
      }),
    );
    console.log(`FY${fy}: $${year.total.toLocaleString("en-US")}`);
  }

  const detail = await fetchDeDetailTotals(options);
  sources.push(
    sourceFromManifest(options.manifest, `${DE.rawDir}/details/`, {
      id: DETAIL_SOURCE,
      name: "Delaware Department of Finance, Delaware Checkbook Expenditure Details",
      dataset: `Delaware Checkbook Expenditure Details (data.delaware.gov ${DE.detailDataset}): payments summed by fiscal year (query: ${detail.receipt})`,
      url: DE.detailUrl,
      coversYear: DE.lastYear,
      terms: DE.terms,
    }),
  );
  for (const y of years) {
    const theirs = detail.byYear.get(y.fiscalYear);
    if (theirs !== undefined) reconciliation.push(detailCrosscheck(y, theirs));
  }

  await cacheFile(options, DE_ACFR.url, DE_ACFR.path, "ACFR FY2025");
  sources.push(
    sourceFromManifest(options.manifest, DE_ACFR.path, {
      id: ACFR_SOURCE,
      name: "Delaware Department of Finance, Annual Comprehensive Financial Report",
      dataset: `FY2025 ACFR, statistical section, "Changes in Fund Balances, Governmental Funds - Last Ten Fiscal Years" (printed page ${DE_ACFR.printedPage}, PDF page ${DE_ACFR.pdfPage}), row "Total Expenditures", FY2016-FY2025, in thousands`,
      url: DE_ACFR.url,
      coversYear: 2025,
      terms: "Public record of the State of Delaware",
    }),
  );

  reconciliation.push(
    ...ratioChecks("census_ratio", years, censusStateSpending(REPO_ROOT, DE.fips), CENSUS_BAND),
    ...ratioChecks(
      "state_ledger_ratio",
      years,
      new Map(
        Object.entries(DE_ACFR_EXPENDITURES).map(([fy, thousands]) => [
          Number(fy),
          { amount: thousands * 1000, sourceId: ACFR_SOURCE },
        ]),
      ),
      ACFR_BAND,
    ),
  );

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: DE.fips,
    state: DE.postal,
    name: DE.name,
    fiscalYearStartMonth: DE.fiscalYearStartMonth,
    basis: `Payments in the State of Delaware Checkbook (data.delaware.gov ${DE.dataset}), summed by fiscal year on the server; every payment, negative corrections included.`,
    coverage: {
      firstYear: DE.firstYear,
      lastYear: DE.lastYear,
      latestCompleteYear: DE.lastYear,
      missingYears: [],
      scope: {
        includes: [
          "Every payment in the State of Delaware Checkbook from FY2015 (the first year published) to FY2026, by every department, including refunds and corrections recorded as negative amounts.",
          "State payroll, recorded as one bulk line ('EMPLOYEE COMPENSATION') per payment run, and employer pension, health and other benefit payments ('OTHER EMPLOYMENT COSTS BENEFITS'), not by employee.",
          "Everything Delaware's school districts and charter schools pay through the state's accounting system, from state, federal and local funds.",
          "Delaware Technical Community College's payments, and money sent to the University of Delaware and Delaware State University.",
          "Medicaid payments through the fiscal agent, the state employee health plan's payments to insurers and pharmacy managers, pension and retiree health trust money sent for investment, and money passed between state accounts.",
        ],
        excludes: [
          "Pension benefits paid to retirees, which the checkbook does not record.",
          "Most general obligation debt service, which is not recorded in the checkbook.",
          "The University of Delaware's and Delaware State University's own spending, except what the checkbook pays to or for them.",
          "FY2027, which is in progress.",
          "Names of people and of payees the state withholds (confidential settlements): they are counted together as payments to individuals.",
        ],
      },
      censusRatioBand: {
        min: CENSUS_BAND.low,
        max: CENSUS_BAND.high,
        justification: `${CENSUS_BAND.explanation.replace(/^Expected gap: /, "")} Observed FY2015-FY2024: 1.10-1.15. This is the band set in pipeline/checkbooks/de/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: [
      "Delaware's checkbook includes payroll, as bulk lines ('EMPLOYEE COMPENSATION' and 'OTHER EMPLOYMENT COSTS BENEFITS') shown as not itemized; no employee is named.",
      "Delaware's school districts and charter schools pay through the state's accounting system, as divisions of the Department of Education, so their payments (teachers, buses, buildings, from state, federal and local funds) are in this checkbook and counted as aid to schools.",
      "Medicaid is paid through the state's fiscal agent (Gainwell Technologies, earlier HP Enterprise Services and DXC Technology), so the agent appears as the largest payee; the money pays for care.",
      "The state employee health plan's payments to insurers and pharmacy managers are in the checkbook, and so are agencies' employer premium payments into the plan: employee health costs can be counted twice.",
      "'INVESTMENTS' (about $0.8 billion in FY2025) is pension and retiree health trust money sent to the trusts' custodian bank for investment; it is shown with transfers between state accounts.",
      "The dataset records no payee type, so people are found by their names (pipeline/checkbooks/lib/person.ts); confidential settlements are recorded as 'SETTLEMENT PAYMENT' and counted with payments to individuals.",
      "Grants are split by who received them, read from the payee's name: a county, city or town; a state unit or public corporation; a university; a person; or an organization.",
    ],
  };
  await writeOutputs(DE.st, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${DE.fips}.json: ${years.length} years, ${failed.length} failed checks`,
  );
}

await main();
