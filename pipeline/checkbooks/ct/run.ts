// Connecticut checkbook: npx tsx pipeline/checkbooks/ct/run.ts [--offline]
// Reads the Comptroller's Open Expenditures ledger (data.ct.gov ajdm-rvz7) for FY2020 to the
// latest complete fiscal year, summed on the server, and writes data/checkbooks/09.json.
import type { Source } from "../../../schema/types.ts";
import type {
  CheckbookFile,
  CheckbookYear,
  CheckbookReconciliation,
} from "../../../schema/checkbook.ts";
import { assembleYear, type CategoryInput } from "../lib/assemble.ts";
import { GrantPayees } from "../lib/grant-rows.ts";
import { centsToDollars } from "../lib/apportion.ts";
import { checkRules, mapCategory, UNMAPPED_RULE } from "../lib/category-map.ts";
import { censusStateSpending } from "../lib/census.ts";
import { fiscalPeriodMonth, readableAgencyName } from "../lib/normalize.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees } from "../lib/privacy.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { internalChecks, ratioChecks, sourceTotalCheck } from "../lib/reconcile.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { CT_CATEGORY_RULES } from "./categories.ts";
import {
  CT,
  CT_ACRONYMS,
  CT_AGENCY_NAMES,
  CT_MISSING_YEARS,
  CT_PRIVACY,
  ctAgencyLabel,
} from "./config.ts";
import { fetchCtExpenseLedger, fetchCtYear, type CtLedgerRow, type CtYearData } from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

const agencyName = (raw: string) =>
  CT_AGENCY_NAMES[raw] ?? readableAgencyName(ctAgencyLabel(raw), CT_ACRONYMS);

function sourceId(fy: number): string {
  return `ct-open-expenditures-fy${fy}`;
}

function buildYear(d: CtYearData): {
  year: CheckbookYear;
  redaction: ReturnType<typeof assembleYear>["redaction"];
  paidCents: number;
} {
  const fy = d.fiscalYear;
  const other = d.status.filter((s) => s.status !== "Paid" && s.status !== "Canceled");
  if (other.length > 0) throw new Error(`FY${fy}: unexpected payment status ${other[0]!.status}`);
  const paid = d.status.find((s) => s.status === "Paid");
  if (!paid) throw new Error(`FY${fy}: no paid payments`);
  const totalCents = d.ledger.reduce((s, r) => s + r.cents, 0);
  if (totalCents !== paid.cents)
    throw new Error(
      `FY${fy}: ledger sums to ${totalCents} cents, the status query to ${paid.cents}`,
    );

  const keyOf = (r: Omit<CtLedgerRow, "payments" | "cents">) =>
    [r.agency, r.program, r.account, r.expenseCategory, r.payeeType].join("\u0000");
  const rows = d.ledger.map((r) => {
    const mapped = mapCategory(CT_CATEGORY_RULES, {
      code: r.account,
      name: r.expenseCategory,
      agency: r.agency,
      program: r.program,
      payeeType: r.payeeType,
    });
    return {
      key: keyOf(r),
      row: { code: r.account, name: r.expenseCategory, ...mapped, cents: r.cents },
    };
  });
  // The grant rows by agency and payee (data/checkbooks/grants/); the categories still sum by code.
  const grantKeys = new Set(
    rows.filter((r) => r.row.category === "grants_to_organizations").map((r) => r.key),
  );
  const grants = new GrantPayees();
  for (const g of d.grantPayees)
    if (grantKeys.has(keyOf(g))) grants.add(keyOf(g), g.agency, g.vendor, g.cents);
  const categories: CategoryInput[] = grants.split(rows);
  const unmapped = categories
    .filter((c) => c.rule === UNMAPPED_RULE)
    .reduce((s, c) => s + Math.abs(c.cents), 0);
  if (unmapped > MAX_UNMAPPED_SHARE * totalCents)
    throw new Error(
      `FY${fy}: ${(unmapped / totalCents).toFixed(4)} of dollars are in unmapped accounts`,
    );

  const payees = buildPayees(
    d.payees.map((p) => ({ name: p.vendor, cents: p.cents, stateType: p.vendorType })),
    totalCents,
    CT_PRIVACY,
    CT.topPayees,
    (s) => s.replace(/\s+/g, " ").trim(),
    d.agencyPayees?.map((p) => ({
      name: p.vendor,
      cents: p.cents,
      stateType: p.vendorType,
      agency: p.agency,
    })),
  );
  if (d.agencyPayees !== null) {
    const pairCents = d.agencyPayees.reduce((s, p) => s + p.cents, 0);
    if (pairCents !== totalCents)
      throw new Error(`FY${fy}: agency × payee sums to ${pairCents} cents, not ${totalCents}`);
  }
  printHeldForReview(fy, payees.heldForReview);
  const receipt = (query: string, note?: string) => ({
    sourceId: sourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: CT.fiscalYearStartMonth,
    complete: fy <= CT.lastYear,
    precision: 1,
    totalCents,
    paymentCount: paid.payments,
    agencies: d.ledger.map((r) => ({ name: r.agency, cents: r.cents, count: r.payments })),
    agencyName,
    categories,
    payees,
    monthly: d.monthly.map((m) => ({
      month: fiscalPeriodMonth(fy, m.period, CT.fiscalYearStartMonth),
      cents: m.cents,
    })),
    receipts: {
      total: receipt(d.receipts.status, "The row with status 'Paid'."),
      byAgency: receipt(
        d.receipts.ledger,
        "Agency is the column labeled 'program'; summed over the other columns.",
      ),
      byCategory: receipt(
        d.receipts.ledger,
        "Accounts mapped to categories by the rules in pipeline/checkbooks/ct/categories.ts.",
      ),
      payees: receipt(d.receipts.payees),
      monthly: receipt(d.receipts.monthly, "Fiscal period 1 is July."),
    },
    notes: [],
  });
  return { year, redaction, paidCents: paid.cents };
}

async function main(): Promise<void> {
  checkRules(CT_CATEGORY_RULES);
  const options = runOptions(CT.st);
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (let fy = CT.firstYear; fy <= CT.lastYear; fy++) {
    const data = await fetchCtYear(options, fy);
    const { year, redaction, paidCents } = buildYear(data);
    years.push(year);
    redactions.push(redaction);
    reconciliation.push(...internalChecks(year, sourceId(fy)));
    reconciliation.push(sourceTotalCheck(year, centsToDollars(paidCents), sourceId(fy)));
    sources.push(
      sourceFromManifest(options.manifest, `data/raw/checkbooks/ct/fy${fy}/`, {
        id: sourceId(fy),
        name: "Connecticut Office of the State Comptroller, Open Expenditures ledger",
        dataset: `State of CT: Open Expenditures - Ledger Current (data.ct.gov ${CT.dataset}), fiscal year ${fy}, summed by the SoQL queries in each figure's receipt; payments with status 'Canceled' left out`,
        url: CT.datasetUrl,
        coversYear: fy,
        terms: "Public domain (as marked on data.ct.gov)",
      }),
    );
    console.log(`FY${fy}: $${year.total.toLocaleString("en-US")}`);
  }

  const ledger = await fetchCtExpenseLedger(options);
  sources.push(
    sourceFromManifest(options.manifest, "data/raw/checkbooks/ct/expense-ledger", {
      id: "ct-osc-expense-ledger",
      name: "Connecticut Office of the State Comptroller, Expense Data 2012 – Present",
      dataset: `State of CT Expense Data 2012 – Present (data.ct.gov ${CT.ledgerDataset}): actual expenses, all funds, by fiscal year (query: ${ledger.receipt})`,
      url: CT.ledgerUrl,
      coversYear: CT.lastYear,
      terms: "Public domain (as marked on data.ct.gov)",
    }),
  );
  reconciliation.push(
    ...ratioChecks("census_ratio", years, censusStateSpending(REPO_ROOT, CT.fips), {
      low: 0.9,
      high: 1.4,
      maxDrift: 0.15,
      explanation:
        "Expected gap: Census general expenditure counts state payroll (paid outside the checkbook) and spending UConn and other units record in their own books, and leaves out pension benefits (about $2.5 billion a year in this checkbook), debt principal, loans and money moved between state accounts and trust funds, which the checkbook includes.",
    }),
    ...ratioChecks(
      "state_ledger_ratio",
      years,
      new Map(
        [...ledger.byYear].map(([fy, cents]) => [
          fy,
          { amount: centsToDollars(cents), sourceId: "ct-osc-expense-ledger" },
        ]),
      ),
      {
        low: 0.55,
        high: 0.85,
        maxDrift: 0.1,
        explanation:
          "Expected gap: the Comptroller's expense ledger holds every expense, including salaries and fringe benefits paid through payroll and charges between state funds that are not payments to anyone; the checkbook holds only payments to payees.",
      },
    ),
  );

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: CT.fips,
    state: CT.postal,
    name: CT.name,
    fiscalYearStartMonth: CT.fiscalYearStartMonth,
    basis: `Payments in the Connecticut Comptroller's Open Expenditures ledger (data.ct.gov ${CT.dataset}), summed by fiscal year; canceled payments left out.`,
    coverage: {
      firstYear: CT.firstYear,
      lastYear: CT.lastYear,
      latestCompleteYear: CT.lastYear,
      missingYears: CT_MISSING_YEARS,
      scope: {
        includes: [
          "Payments in the Comptroller's Open Expenditures ledger from FY2020, summed by fiscal year; canceled payments are left out.",
          "Medicaid claims, recorded as payments from the Department of Social Services to itself (about $9 billion a year), not by provider.",
          "Pension payments, recorded as one payment a month to the Teachers' Retirement Board and the Comptroller's retirement payroll, not by retiree.",
          "Debt principal, loans and transfers between state accounts.",
        ],
        excludes: [
          "State payroll, which is paid outside the checkbook.",
          "Spending that UConn and other units record in their own books.",
          "FY2015 to FY2019, which the Comptroller does not publish as payment records.",
          "Names of people and of payees the Comptroller withholds: they are counted together as payments to individuals.",
        ],
      },
      censusRatioBand: {
        min: 0.9,
        max: 1.4,
        justification:
          "Census general expenditure counts state payroll (paid outside the checkbook) and spending UConn and other units record in their own books, and leaves out pension benefits (about $2.5 billion a year in this checkbook), debt principal, loans and money moved between state accounts and trust funds, which the checkbook includes. Observed FY2020-FY2024: 1.06-1.22. This is the band set in pipeline/checkbooks/ct/run.ts.",
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: [
      "Medicaid claims are paid from the Department of Social Services' own payment account, so the checkbook records them as payments from the department to itself (about $9 billion a year), not by provider.",
      "Pension checks are paid as one payment a month to the Teachers' Retirement Board and the Comptroller's retirement payroll, not by retiree.",
      "Transfers between state accounts are money one agency passes to another, which spends it again; the receiving agency's payments are in this checkbook too.",
      "Payees the Comptroller withholds (HIPAA, minors, statutory protections) are recorded as 'Undisclosed' and counted with payments to individuals.",
    ],
  };
  await writeOutputs(CT.st, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${CT.fips}.json: ${years.length} years, ${failed.length} failed checks`,
  );
}

await main();
