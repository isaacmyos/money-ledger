// North Carolina checkbook: npx tsx pipeline/checkbooks/nc/run.ts [--offline] [--review]
// Reads NC OpenBudget's vendor payment files (Bulk Download Data on
// https://www.nc.gov/government/open-budget) for FY2020-FY2023, the complete years published; sums
// them by agency, account and payee; compares each year with OpenBudget's own budget-and-actual
// ledger for the same budget codes, with Census and with the FY2025 ACFR; and writes
// data/checkbooks/37.json.
import type {
  CheckbookFile,
  CheckbookReconciliation,
  CheckbookYear,
} from "../../../schema/checkbook.ts";
import type { Source } from "../../../schema/types.ts";
import { centsToDollars } from "../lib/apportion.ts";
import { assembleYear } from "../lib/assemble.ts";
import { checkRules } from "../lib/category-map.ts";
import { censusStateSpending } from "../lib/census.ts";
import { nameKey } from "../../../shared/names.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees } from "../lib/privacy.ts";
import { internalChecks, ratioChecks, type RatioBand } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { cacheFile } from "../../lib/fetch/index.ts";
import { NC_CATEGORY_RULES } from "./categories.ts";
import {
  NC,
  NC_ACFR,
  NC_ACFR_EXPENDITURES,
  NC_AGENCY_NAMES,
  NC_BULK_LABELS,
  NC_LATER_YEARS_NOTE,
  NC_MISSING_YEARS,
  NC_NO_AGENCY,
  NC_NO_AGENCY_BY_BUDGET_PREFIX,
  NC_PRIVACY,
  ncBudgetPath,
  ncVendorPath,
} from "./config.ts";
import { fetchNcLedger, fetchNcYear, type NcYearData } from "./fetch.ts";
import { must } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";

const ACFR_SOURCE = "nc-osc-acfr-fy2025";
const sourceId = (fy: number) => `nc-osbm-vendor-payments-fy${fy}`;
const ledgerSourceId = (fy: number) => `nc-osbm-budget-data-fy${fy}`;

/** Largest share of unmapped dollars allowed in a year (docs/checkbooks-adding-a-state.md). */
const MAX_UNMAPPED_SHARE = 0.001;

/** A readable agency name for the state's agency label; rows without one by their budget code. */
export function ncAgencyName(label: string): string {
  if (label.startsWith(`${NC_NO_AGENCY} (`)) {
    const budgetCode = label.slice(NC_NO_AGENCY.length + 2, -1);
    const prefix = Object.keys(NC_NO_AGENCY_BY_BUDGET_PREFIX).find((p) => budgetCode.startsWith(p));
    if (!prefix) throw new Error(`No department for agency-less budget code "${budgetCode}"`);
    return must(NC_NO_AGENCY_BY_BUDGET_PREFIX[prefix], `NC_NO_AGENCY_BY_BUDGET_PREFIX[${prefix}]`);
  }
  const name = NC_AGENCY_NAMES[label];
  if (!name) throw new Error(`Agency label "${label}" has no name in NC_AGENCY_NAMES`);
  return name;
}

const billions = (cents: number) => `$${(cents / 1e11).toFixed(1)} billion`;
const millions = (cents: number) => `$${(cents / 1e8).toFixed(1)} million`;

const CHECKBOOK_GAP =
  "the vendor payment files hold payments to vendors from the state's accounting system by state agencies other than the Department of Transportation, the UNC System's universities and the community colleges, none of which appear in them. They leave out state payroll, and OpenBudget says payments for purposes known to hold private information (public assistance, workers' compensation, legal settlements) are left out entirely; Medicaid appears only as the Medical Assistance budget code's pooled payments ($1.9-4.9 billion a year), against $21.6-32.5 billion of health and human services expenditures in the ACFR, and the Department of Public Instruction's payments ($0.8-1.2 billion) against $12.0-15.5 billion for primary and secondary education. Both comparators also grew by a third or more from FY2020 to FY2023 (the ACFR records $5.5-7.9 billion a year of federal recovery funds in FY2021-FY2023), while the files' totals fell, so the ratio falls each year.";

export const NC_CENSUS_BAND: RatioBand = {
  low: 0.08,
  high: 0.3,
  maxDrift: 0.08,
  explanation: `Expected gap: Census state general expenditure counts the whole state government, while ${CHECKBOOK_GAP}`,
};

export const NC_ACFR_BAND: RatioBand = {
  low: 0.08,
  high: 0.35,
  maxDrift: 0.09,
  explanation: `Expected gap: the ACFR's governmental funds expenditures (modified accrual basis) count payroll, Medicaid, school allotments, transportation and the universities' appropriations, while ${CHECKBOOK_GAP} The files, in turn, include payments from internal service, enterprise and trust funds (the State Health Plan's claims among them), which are not governmental funds.`,
};

function buildYear(d: NcYearData) {
  const fy = d.fiscalYear;
  const payees = buildPayees(
    [...d.vendors.entries()].map(([name, cents]) => ({ name, cents })),
    d.totalCents,
    NC_PRIVACY,
    NC.topPayees,
    (s) => s,
    // Who each agency paid, for the payee ledger.
    [...d.pairs].map(([k, cents]) => {
      const [agency = "", name = ""] = k.split("\u0000");
      return { name, cents, agency };
    }),
  );
  printHeldForReview(fy, payees.heldForReview);

  const categories = [...d.categories.values()];
  const unmapped = categories
    .filter((c) => c.rule === "unmapped")
    .reduce((s, c) => s + Math.abs(c.cents), 0);
  for (const c of categories.filter((x) => x.rule === "unmapped"))
    console.log(`FY${fy} unmapped: ${c.code} | ${c.name}: ${millions(c.cents)}`);
  if (unmapped > d.totalCents * MAX_UNMAPPED_SHARE)
    throw new Error(`FY${fy}: unmapped accounts hold ${millions(unmapped)}`);

  const url = d.file.url;
  const receipt = (query: string, note?: string) => ({
    sourceId: sourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const pooled = NC_BULK_LABELS.map((l) => {
    const cents = [...d.vendors.entries()]
      .filter(([n]) => nameKey(n) === nameKey(l))
      .reduce((s, [, c]) => s + c, 0);
    return `"${l}" ${billions(cents)}`;
  }).join(", ");
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: NC.fiscalYearStartMonth,
    complete: true,
    precision: 1,
    totalCents: d.totalCents,
    // A row is a vendor's yearly total per budget code, fund and account, not a payment.
    paymentCount: null,
    agencies: [...d.agencies.entries()].map(([name, cents]) => ({ name, cents, count: null })),
    agencyName: ncAgencyName,
    categories: d.grants.split(
      [...d.categories].map(([key, c]) => ({
        key,
        row: { code: c.code, name: c.name, category: c.category, rule: c.rule, cents: c.cents },
      })),
    ),
    payees,
    monthly: {
      note: "Not published: the vendor payment files give each vendor's total for the fiscal year by budget code, fund and account, with no payment dates.",
    },
    receipts: {
      total: receipt(
        `${url}: every row, column "payment_amount" summed`,
        `Every row's fiscal_year is ${fy}; file as published on December 14, 2026.`,
      ),
      byAgency: receipt(
        `${url}: every row, column "payment_amount" summed by column "agency" (rows with "${NC_NO_AGENCY}" by column "Budget_code_description"); names from NC_AGENCY_NAMES in pipeline/checkbooks/nc/config.ts`,
      ),
      byCategory: receipt(
        `${url}: every row, column "payment_amount" summed by columns "account_description" and "Major_Category_of_spending", each row mapped by the first matching rule in pipeline/checkbooks/nc/categories.ts (which also reads "Budget_code_description", "Funds" and "vendor")`,
      ),
      payees: receipt(`${url}: every row, column "payment_amount" summed by column "vendor"`),
    },
    notes: [
      `${d.rows.toLocaleString("en-US")} rows, each one vendor's total for the year from one budget code, fund and account; ${d.vendors.size.toLocaleString("en-US")} payee names.`,
      `${d.negative.rows.toLocaleString("en-US")} rows carry negative amounts (refunds and corrections, ${millions(-d.negative.cents)} in all); they are kept as recorded. ${d.residueRows.toLocaleString("en-US")} rows hold floating-point residue below one cent, read as zero.`,
      `Pooled lines under the state's generic payee names, shown as not itemized: ${pooled}.`,
    ],
  });
  return { year, redaction };
}

async function main(): Promise<void> {
  checkRules(NC_CATEGORY_RULES);
  const options = runOptions(NC);
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (let fy = NC.firstYear; fy <= NC.lastYear; fy++) {
    const d = await fetchNcYear(options, fy);
    const { year, redaction } = buildYear(d);
    years.push(year);
    redactions.push(redaction);
    reconciliation.push(...internalChecks(year, sourceId(fy)));
    sources.push(
      sourceFromManifest(options.manifest, ncVendorPath(fy), {
        id: sourceId(fy),
        name: "North Carolina Office of State Budget and Management, NC OpenBudget vendor payment data",
        dataset: `N.C. Vendor Payment Data - FY ${fy} (${d.file.url}), linked under Bulk Download Data on ${NC.page} on December 14, 2026: each vendor's payments for the fiscal year by agency, budget code, fund and account`,
        url: NC.page,
        coversYear: fy,
        terms: NC.terms,
      }),
    );

    // The publisher's own ledger: actual expenditures for the same budget codes.
    const ledger = await fetchNcLedger(options, fy);
    let ours = 0;
    let theirs = 0;
    let codes = 0;
    for (const [code, cents] of d.budgetCodes) {
      const actual = ledger.vendorLikeByCode.get(code);
      if (actual === undefined) continue;
      ours += cents;
      theirs += actual;
      codes += 1;
    }
    const share = ours / d.totalCents;
    if (ours > theirs || codes < 30 || share < 0.5)
      throw new Error(
        `FY${fy}: ledger cross-check out of shape (${codes} codes, ${ours}/${theirs})`,
      );
    const ratio = Math.round((ours / theirs) * 10_000) / 10_000;
    reconciliation.push({
      check: "published_crosscheck",
      fiscalYear: fy,
      ours: centsToDollars(ours),
      theirs: centsToDollars(theirs),
      ratio,
      status: "explained",
      note: `OpenBudget's own budget data file for FY${fy} lists actual expenditures by budget code for the General Fund and Highway Fund. For the ${codes} budget codes in both files (${(share * 100).toFixed(0)}% of this year's vendor payments), vendor payments are ${ratio.toFixed(2)} of the actual expenditures outside personal services, intragovernmental transactions and reserves: a part of them, as expected, since those expenditures also hold payments made outside the vendor files (Medicaid claims, school allotments, public assistance). The ledger's actual expenditures in all are ${billions(ledger.actualCents)}.`,
      sourceId: ledgerSourceId(fy),
    });
    sources.push(
      sourceFromManifest(options.manifest, ncBudgetPath(fy), {
        id: ledgerSourceId(fy),
        name: "North Carolina Office of State Budget and Management, NC OpenBudget budget data",
        dataset: `N.C. Budget Data - FY ${fy} (${ledger.file.url}), linked under Bulk Download Data on ${NC.page} on December 14, 2026: rows with budget_type "Actual", column "Requirement" summed by column "BUD_LONG_TITLE", leaving out account groups Personal Services, Intragovernmental Transactions and Reserves`,
        url: NC.page,
        coversYear: fy,
        terms: NC.terms,
      }),
    );
    console.log(`FY${fy}: $${year.total.toLocaleString("en-US")}`);
  }

  await cacheFile(options, NC_ACFR.url, NC_ACFR.path, "ACFR FY2025");
  sources.push(
    sourceFromManifest(options.manifest, NC_ACFR.path, {
      id: ACFR_SOURCE,
      name: "North Carolina Office of the State Controller, Annual Comprehensive Financial Report",
      dataset:
        'State of North Carolina FY2025 ACFR, statistical section, "Changes in Fund Balances of Governmental Funds, For the Fiscal Years 2016-2025" (Table 4: FY2022-FY2025 on PDF page 356, printed page 354; FY2016-FY2021 on PDF page 357, printed page 355), row "Total expenditures", in thousands (modified accrual basis)',
      url: NC_ACFR.url,
      coversYear: 2025,
      terms: "Public record of the State of North Carolina",
    }),
  );

  const census = ratioChecks(
    "census_ratio",
    years,
    censusStateSpending(REPO_ROOT, NC.fips),
    NC_CENSUS_BAND,
  );
  const acfr = ratioChecks(
    "state_ledger_ratio",
    years,
    new Map(
      Object.entries(NC_ACFR_EXPENDITURES).map(([fy, thousands]) => [
        Number(fy),
        { amount: thousands * 1000, sourceId: ACFR_SOURCE },
      ]),
    ),
    NC_ACFR_BAND,
  );
  reconciliation.push(...census, ...acfr);
  const counts = years.map((y) => y.byAgency.length);
  const agencyRange =
    Math.min(...counts) === Math.max(...counts)
      ? String(counts[0])
      : `${Math.min(...counts)}-${Math.max(...counts)}`;
  const ratios = (rs: CheckbookReconciliation[]) =>
    rs.map((r) => `FY${r.fiscalYear} ${must(r.ratio, "r.ratio").toFixed(2)}`).join(", ");

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: NC.fips,
    state: NC.postal,
    name: NC.name,
    fiscalYearStartMonth: NC.fiscalYearStartMonth,
    basis: `Payments in NC OpenBudget's vendor payment files (Bulk Download Data on ${NC.page}), FY${NC.firstYear}-FY${NC.lastYear}, summed by agency, account and payee from the cached files.`,
    coverage: {
      firstYear: NC.firstYear,
      lastYear: NC.lastYear,
      latestCompleteYear: NC.lastYear,
      missingYears: NC_MISSING_YEARS,
      sourceTotal: {
        kind: "none",
        reason:
          "OpenBudget publishes no total beside the vendor payment files that covers the same lines: its Vendor Payments report is an interactive SAS Visual Analytics dashboard with no bulk download, and its budget data files hold actual expenditures for the General Fund and Highway Fund budget codes only, on a wider basis (recorded as a cross-check). Yearly totals are checked by hand in tests/checkbooks/nc.test.ts.",
      },
      scope: {
        includes: [
          `Every row of OpenBudget's vendor payment files for FY${NC.firstYear}-FY${NC.lastYear}: each vendor's payments for the year by agency, budget code, fund and account, for ${agencyRange} agencies a year, from the Department of Health and Human Services to the occupational licensing boards.`,
          "Payments from every fund type the files hold: the General Fund, special revenue, trust, internal service and enterprise funds (the State Health Plan's claims, the Department of Information Technology's services, Correction Enterprises).",
          "Pooled lines under the state's generic payee names ('BENEFIT RECIPIENT' for Medicaid and other public assistance, 'PENSION AND BENEFIT CLAIMANT' for health plan claims and pensions, 'NON-TRADE VENDOR PAYMENTS'), shown as not itemized.",
          "Refunds and corrections recorded as negative amounts, as published.",
        ],
        excludes: [
          "The Department of Transportation, the UNC System's universities and the community colleges themselves: none appear in the files.",
          "State payroll: employees' pay is not a vendor payment.",
          "Payments OpenBudget leaves out because they hold private information (public assistance, workers' compensation and legal settlement accounts, among others), and most Medicaid and school allotment spending, which is not paid to vendors through these files.",
          `Fiscal years before FY${NC.firstYear}, which are not published as vendor payment files, and FY2024 and later. ${NC_LATER_YEARS_NOTE}`,
          "Payment dates and counts: the files give each vendor's yearly total, so there are no months.",
          "Names of people: payees whose names the state replaced with a generic term, or whose names read as a person's, are counted together as payments to individuals.",
        ],
      },
      censusRatioBand: {
        min: NC_CENSUS_BAND.low,
        max: NC_CENSUS_BAND.high,
        justification: `A partial checkbook, so well below Census: ${CHECKBOOK_GAP} Census ratios: ${ratios(census)}; ACFR ratios: ${ratios(acfr)}. This is the band set in pipeline/checkbooks/nc/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: [
      "North Carolina's vendor payment files list what state agencies paid to vendors through the state's accounting system, summed by vendor for each fiscal year by agency, budget code, fund and account. Payroll, the Department of Transportation, the universities and community colleges, and payments left out for privacy are not in them, so their totals are well below the state's spending.",
      `OpenBudget's Bulk Download Data offers vendor payment files for FY2020 to FY2023 and the first quarter of FY2024. ${NC_LATER_YEARS_NOTE} Fiscal years are July to June.`,
      "Some rows name a division instead of its department: every DHHS budget code is filed under 'CENTRAL ADMINISTRATION', the courts' general fund under 'COURT OF APPEALS', and the Department of Commerce, the State Fair and the NC School of Science and Mathematics under division names. Each is shown under its department, as its budget code says, with the state's label kept.",
      "OpenBudget says that in some cases a payee's name has been replaced with a generic term in place of a specific individual's name. 'EMPLOYEE REIMBURSEMENT', 'BOARD/NON-EMPLOYEE REIMBURSEMENT', 'LEGAL SETTLEMENT RECIPIENT', 'EDUCATIONAL ASSISTANCE RECIPIENT' and 'COURT RELATED SERVICES' (appointed counsel and other court service providers) are counted as payments to individuals; 'BENEFIT RECIPIENT', 'PENSION AND BENEFIT CLAIMANT' and 'NON-TRADE VENDOR PAYMENTS' pool many payees and are shown as not itemized.",
      "The pooled 'BENEFIT RECIPIENT' line of the Medical Assistance (Medicaid) budget code falls from $4.9 billion in FY2020 to $1.9 billion in FY2023; OpenBudget does not explain the change. It accounts for most of the fall in the yearly totals.",
      "The files record no payee type, so people are found by their names (pipeline/checkbooks/lib/person.ts) and counted together as payments to individuals. The detector errs toward privacy, so some organizations are counted among individuals; over FY2020-FY2023 the largest are 'DELL MARKETING, L.P.' ($36.7 million), 'REGION M COG' (a council of governments, $18.6 million), 'UNC CHARLOTTE' ($14.1 million) and 'TIME WARNER CABLE' ($10.4 million), and others are law, engineering and medical practices named for their partners.",
      "Grant accounts are mapped by budget code and by what the payee's name says it is: payments to another state agency are transfers between state accounts, to counties, cities and other public bodies aid to local governments. A few rows carry account numbers instead of titles (such as 53690P, payments to the behavioral health managed care organizations); they are mapped by hand from their budget codes and payees.",
    ],
  };
  await writeOutputs(NC, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${NC.fips}.json: ${years.length} years, ${failed.length} failed checks`,
  );
}

if (isMain(import.meta)) await main();
