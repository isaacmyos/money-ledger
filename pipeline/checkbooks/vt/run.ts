// Vermont checkbook: npx tsx pipeline/checkbooks/vt/run.ts [--offline] [--review]
// Reads the Department of Finance and Management's Vermont Vendor Payments (data.vermont.gov
// 786x-sbp3) for FY2010 to the latest complete fiscal year, summed on the server; checks each
// year's total against the dataset's own quarterly total, Census and the FY2025 ACFR; and writes
// data/checkbooks/50.json.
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
import { readableAgencyName } from "../lib/normalize.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees } from "../lib/privacy.ts";
import { internalChecks, ratioChecks, sourceTotalCheck } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { cacheFile } from "../lib/stream-download.ts";
import { VT_CATEGORY_RULES, vtPayeeStateType, vtPayeeType } from "./categories.ts";
import {
  VT,
  VT_ACFR,
  VT_ACFR_EXPENDITURES,
  VT_PARTIAL_QUARTER,
  VT_PAYEE_ACCOUNTS,
  VT_PRIVACY,
  VT_UNIT_NAMES,
  vtQuarters,
} from "./config.ts";
import { fetchVtYear, vtYearDir, type VtYearData } from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

const ACFR_SOURCE = "vt-fm-acfr-fy2025";
const sourceId = (fy: number) => `vt-vendor-payments-fy${fy}`;

const PAYEE_ACCOUNTS = new Set<string>(VT_PAYEE_ACCOUNTS);

const CENSUS_EXPLANATION =
  "Expected gap: Census general expenditure counts the pay and benefits of state employees, which the vendor payments leave out, and spending recorded in financial systems other than VISION (the Department of Finance and Management puts these at about 19% of all expenditures: 1% of governmental funds, 44% of enterprise funds and 97% of component units). The vendor payments in turn include money Census leaves out or counts differently: retirement contributions and payroll deductions passed on, debt principal, loans, and charges between state accounts.";

const PARTIAL_YEAR_NOTE = `FY2020 is low because ${VT_PARTIAL_QUARTER.note.charAt(0).toLowerCase()}${VT_PARTIAL_QUARTER.note.slice(1)}`;

const CENSUS_BAND = {
  low: 0.6,
  high: 0.9,
  maxDrift: 0.1,
  explanation: CENSUS_EXPLANATION,
  explainedYears: { [VT_PARTIAL_QUARTER.fiscalYear]: PARTIAL_YEAR_NOTE },
};

const ACFR_BAND = {
  low: 0.7,
  high: 1.0,
  maxDrift: 0.1,
  explanation:
    "Expected gap: the ACFR's governmental funds expenditures (modified accrual basis) include state employees' pay and benefits, which the vendor payments leave out, and leave out the enterprise, internal service, pension and other trust funds, whose payments through VISION (employee health plan claims, retirement contributions passed on, liquor and lottery) are in the vendor payments.",
  explainedYears: { [VT_PARTIAL_QUARTER.fiscalYear]: PARTIAL_YEAR_NOTE },
};

/** Business unit code of every department name the dataset uses, from all years read. */
const unitOfName = new Map<string, string>();

function agencyName(raw: string): string {
  const unit = unitOfName.get(raw);
  return (unit && VT_UNIT_NAMES[unit]) ?? readableAgencyName(raw);
}

function buildYear(d: VtYearData): {
  year: CheckbookYear;
  redaction: ReturnType<typeof assembleYear>["redaction"];
  sourceCents: number;
} {
  const fy = d.fiscalYear;
  const expected = vtQuarters(fy).map((q) => q.slice(0, 10));
  const got = d.quarters.map((q) => q.quarterEnd);
  if (got.join() !== expected.join())
    throw new Error(`FY${fy}: quarters ${got.join(", ")}, expected ${expected.join(", ")}`);
  const sourceCents = d.quarters.reduce((s, q) => s + q.cents, 0);
  const totalCents = d.ledger.reduce((s, r) => s + r.cents, 0);
  if (totalCents !== sourceCents)
    throw new Error(`FY${fy}: ledger sums to ${totalCents} cents, the quarters to ${sourceCents}`);
  const payeeCents = d.payees.reduce((s, r) => s + r.cents, 0);
  if (payeeCents !== totalCents)
    throw new Error(`FY${fy}: payees sum to ${payeeCents} cents, the ledger to ${totalCents}`);
  // The grant query must hold exactly the ledger's dollars for each of its accounts.
  const byAccount = (rows: { account: string; cents: number }[]) => {
    const m = new Map<string, number>();
    for (const r of rows)
      if (PAYEE_ACCOUNTS.has(r.account)) m.set(r.account, (m.get(r.account) ?? 0) + r.cents);
    return m;
  };
  const ledgerAccounts = byAccount(d.ledger);
  const grantAccounts = byAccount(d.grants);
  for (const code of PAYEE_ACCOUNTS)
    if ((ledgerAccounts.get(code) ?? 0) !== (grantAccounts.get(code) ?? 0))
      throw new Error(`FY${fy}: account ${code} differs between the ledger and payee queries`);

  const categories: CategoryInput[] = [
    ...d.ledger
      .filter((r) => !PAYEE_ACCOUNTS.has(r.account))
      .map((r) => {
        const mapped = mapCategory(VT_CATEGORY_RULES, {
          code: r.account,
          name: r.accountName,
          agency: r.unitName,
          program: r.fundName,
          payeeType: "",
        });
        return { code: r.account, name: r.accountName, ...mapped, cents: r.cents };
      }),
    ...d.grants.map((r) => {
      const mapped = mapCategory(VT_CATEGORY_RULES, {
        code: r.account,
        name: r.accountName,
        agency: r.unitName,
        program: r.fundName,
        payeeType: vtPayeeType(r.payee),
      });
      return { code: r.account, name: r.accountName, ...mapped, cents: r.cents };
    }),
  ];
  const unmapped = categories
    .filter((c) => c.rule === UNMAPPED_RULE)
    .reduce((s, c) => s + Math.abs(c.cents), 0);
  if (unmapped > MAX_UNMAPPED_SHARE * totalCents)
    throw new Error(
      `FY${fy}: ${(unmapped / totalCents).toFixed(4)} of dollars are in unmapped accounts`,
    );

  const payees = buildPayees(
    d.payees.map((p) => ({
      name: p.payee,
      cents: p.cents,
      stateType: vtPayeeStateType(p.payee),
    })),
    totalCents,
    VT_PRIVACY,
    VT.topPayees,
    (s) => s.replace(/\s+/g, " ").trim(),
  );
  printHeldForReview(fy, payees.heldForReview);
  const receipt = (query: string, note?: string) => ({
    sourceId: sourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const notes: string[] = [];
  if (fy === VT_PARTIAL_QUARTER.fiscalYear) notes.push(VT_PARTIAL_QUARTER.note);
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: VT.fiscalYearStartMonth,
    complete: fy <= VT.lastYear,
    precision: 1,
    totalCents,
    paymentCount: d.quarters.reduce((s, q) => s + q.payments, 0),
    agencies: d.ledger.map((r) => ({ name: r.unitName, cents: r.cents, count: r.payments })),
    agencyName,
    categories,
    payees,
    monthly: {
      note: "Not published by month: the dataset gives only the quarter of each payment (the last day of the quarter), not its date.",
    },
    receipts: {
      total: receipt(d.receipts.quarters, "The four quarters of the fiscal year, added."),
      byAgency: receipt(
        d.receipts.ledger,
        "Departments are VISION business units (unitno); summed over the other columns, one name per unit code.",
      ),
      byCategory: receipt(
        `${d.receipts.ledger} ; ${d.receipts.grants}`,
        `Accounts mapped to categories by the rules in pipeline/checkbooks/vt/categories.ts; accounts ${VT_PAYEE_ACCOUNTS.join(", ")} are taken from the second query (by payee) instead of the first.`,
      ),
      payees: receipt(d.receipts.payees),
    },
    notes,
  });
  return { year, redaction, sourceCents };
}

async function main(): Promise<void> {
  checkRules(VT_CATEGORY_RULES);
  const options = runOptions(VT.st);
  const data: VtYearData[] = [];
  for (let fy = VT.firstYear; fy <= VT.lastYear; fy++) data.push(await fetchVtYear(options, fy));
  for (const d of data)
    for (const r of d.ledger) {
      const known = unitOfName.get(r.unitName);
      if (known !== undefined && known !== r.unit)
        throw new Error(`Department name ${r.unitName} is used by units ${known} and ${r.unit}`);
      unitOfName.set(r.unitName, r.unit);
    }

  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (const d of data) {
    const fy = d.fiscalYear;
    const { year, redaction, sourceCents } = buildYear(d);
    years.push(year);
    redactions.push(redaction);
    reconciliation.push(...internalChecks(year, sourceId(fy)));
    reconciliation.push(sourceTotalCheck(year, centsToDollars(sourceCents), sourceId(fy)));
    sources.push(
      sourceFromManifest(options.manifest, `${vtYearDir(fy)}/`, {
        id: sourceId(fy),
        name: "Vermont Department of Finance and Management, Vermont Vendor Payments",
        dataset: `Vermont Vendor Payments (data.vermont.gov ${VT.dataset}), the four quarters of state fiscal year ${fy}, summed by the SoQL queries in each figure's receipt`,
        url: VT.datasetUrl,
        coversYear: fy,
        terms: VT.terms,
      }),
    );
    console.log(`FY${fy}: $${year.total.toLocaleString("en-US")}`);
  }

  await cacheFile(options, VT_ACFR.url, VT_ACFR.path, "ACFR FY2025");
  sources.push(
    sourceFromManifest(options.manifest, VT_ACFR.path, {
      id: ACFR_SOURCE,
      name: "Vermont Department of Finance and Management, Annual Comprehensive Financial Report",
      dataset: `FY2025 ACFR, Statistical Section Table 4, "Changes in Fund Balances - Governmental Funds, Last Ten Fiscal Years" (printed pages ${VT_ACFR.printedPages}, PDF pages ${VT_ACFR.pdfPages.join(" and ")}), row "Total expenditures", FY2016-FY2025, in thousands`,
      url: VT_ACFR.url,
      coversYear: 2025,
      terms: "Public record of the State of Vermont",
    }),
  );
  reconciliation.push(
    ...ratioChecks("census_ratio", years, censusStateSpending(REPO_ROOT, VT.fips), CENSUS_BAND),
    ...ratioChecks(
      "state_ledger_ratio",
      years,
      new Map(
        Object.entries(VT_ACFR_EXPENDITURES).map(([fy, thousands]) => [
          Number(fy),
          { amount: thousands * 1000, sourceId: ACFR_SOURCE },
        ]),
      ),
      ACFR_BAND,
    ),
  );

  const censusChecks = reconciliation.filter((r) => r.check === "census_ratio");
  const ratios = censusChecks.map((r) => r.ratio!);
  const observed = `${Math.min(...ratios).toFixed(2)}-${Math.max(...ratios).toFixed(2)}`;
  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: VT.fips,
    state: VT.postal,
    name: VT.name,
    fiscalYearStartMonth: VT.fiscalYearStartMonth,
    basis: `Payments in the Vermont Vendor Payments dataset (data.vermont.gov ${VT.dataset}), payments made through VISION, the state's accounting system, summed by state fiscal year from the quarter of payment.`,
    coverage: {
      firstYear: VT.firstYear,
      lastYear: VT.lastYear,
      latestCompleteYear: VT.lastYear,
      missingYears: [],
      scope: {
        includes: [
          "Payments to vendors made through VISION, the state's accounting system, from July 2009 (FY2010) to June 2026 (FY2026), by quarter; refunds and corrections are included as recorded, with negative amounts.",
          "Medicaid, paid as large payments to the fiscal agent (Gainwell Technologies; earlier EDS, HP Enterprise Services and DXC), not by provider.",
          "Grants to school districts, towns, colleges, nonprofits and community agencies, and the state's contributions to the teachers' retirement system.",
          "Payroll deductions and employer payroll taxes passed on (retirement contributions, taxes withheld, deferred compensation, union dues), and claims of the state employee health plan.",
          "Child support, Reach Up and SNAP cash-out payments made through the departments' own disbursing accounts, as one payment each, not by family.",
          "Debt service, loans, and charges between state departments.",
        ],
        excludes: [
          "Direct payments to state employees for salaries and benefits, and (before May 2013) employees' reimbursed expenses.",
          "Payments deemed confidential by state or federal law, or because of who receives them, such as direct program benefit payments (about 1% of non-employee payments, by the state's estimate).",
          "Payments made through financial systems other than VISION: about 19% of all expenditures, including 44% of enterprise funds and 97% of component units, by the state's estimate.",
          "Payments of most departments in October-December 2019, which the dataset does not hold (FY2020 is incomplete).",
          "FY2027, still in progress (one quarter published), and years before FY2010, which the dataset does not hold by department and account.",
          "Names of people: they are counted together as payments to individuals.",
        ],
      },
      censusRatioBand: {
        min: CENSUS_BAND.low,
        max: CENSUS_BAND.high,
        justification: `${CENSUS_EXPLANATION.replace(/^Expected gap: /, "")} Observed FY2012-FY2024: ${observed}, lowest in FY2020, when the dataset lacks most departments' October-December 2019 payments. This is the band set in pipeline/checkbooks/vt/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: [
      "The vendor payments come from VISION, the state's principal accounting system; the Department of Finance and Management says payments through other systems are about 19% of all expenditures, mostly enterprise funds and component units, and that its Annual Comprehensive Financial Report includes them.",
      "Payments by the Office of the State Treasurer, the Department of Taxes, the Department of Labor and the Agency of Human Services may be one payment to a disbursing account that is then paid out to many people (the state's own note). Lines paid to the departments' satellite and cash-out accounts are shown as not itemized, under the state's labels.",
      "Medicaid claims are paid through the fiscal agent, so the checkbook records them as large payments to the fiscal agent (Gainwell Technologies; earlier EDS, HP Enterprise Services and DXC, as the payee names show), not by provider.",
      "Transfers between state accounts are charges and grants one department pays to another (space fees, digital services, the State Treasurer), which spends the money again; the receiving department's payments are in this checkbook too.",
      "Payees whose names VISION records in its person form (LAST,FIRST,MIDDLE) are counted with payments to individuals, as are names that read as a person's.",
      "Grant accounts that mix recipients (Other Grants, Grants, scholarships and awards) and Agency Fund Payments are split into categories by the kind of payee read from its name: school, town, college, retirement system, state account, person or organization.",
      "The dataset also holds two rows with no quarter: one of $1,445,153,228.60 with no department, payee or account (equal to the total of the quarter ending 2024-03-31) and one of $58. Neither falls in a fiscal year, so neither is counted.",
      "The quarterly dataset begins in the quarter ending 2009-09-30. An older dataset (46p3-uzzp, calendar 2008-2012) lists payments by payee and date but not by department or account, so it is not used.",
    ],
  };
  await writeOutputs(VT.st, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${VT.fips}.json: ${years.length} years, ${failed.length} failed checks`,
  );
}

await main();
