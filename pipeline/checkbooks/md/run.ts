// Maryland checkbook: npx tsx pipeline/checkbooks/md/run.ts [--offline] [--review]
// Reads the State of Maryland Payments Data (opendata.maryland.gov 7syw-q4cy) for FY2008 to the
// latest complete fiscal year, summed on the server, compares it with Census and the Comptroller's
// ACFR, and writes data/checkbooks/24.json.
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
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees } from "../lib/privacy.ts";
import { internalChecks, ratioChecks, sourceTotalCheck } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { cacheFile } from "../lib/stream-download.ts";
import { mdCodedRow, MD_CATEGORY_RULES } from "./categories.ts";
import {
  MD,
  MD_ACFR,
  MD_ACFR_EXPENSES,
  MD_PRIVACY,
  MD_YEAR_NOTES,
  mdAgencyName,
} from "./config.ts";
import { fetchMdYear, mdYearDir, type MdYearData } from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

const ACFR_SOURCE = "md-comptroller-acfr-fy2025";

const sourceId = (fy: number) => `md-dbm-payments-fy${fy}`;

const MONTHS_NOTE =
  "Not published: Maryland's payments data gives each payee's total for the fiscal year (every row is fiscal period 1, dated January 1), so payments by month are not available.";

function buildYear(d: MdYearData) {
  const fy = d.fiscalYear;
  const totalCents = d.ledger.reduce((s, r) => s + r.cents, 0);
  if (totalCents !== d.total.cents)
    throw new Error(
      `FY${fy}: ledger sums to ${totalCents} cents, the total query to ${d.total.cents}`,
    );
  const payeeCents = d.payees.reduce((s, r) => s + r.cents, 0);
  if (payeeCents !== totalCents)
    throw new Error(`FY${fy}: payees sum to ${payeeCents} cents, the ledger to ${totalCents}`);
  const ledgerRows = d.ledger.reduce((s, r) => s + r.rows, 0);
  if (ledgerRows !== d.total.rows)
    throw new Error(`FY${fy}: ledger counts ${ledgerRows} rows, the total query ${d.total.rows}`);

  const categories: CategoryInput[] = d.ledger.map((r) => {
    const { row, code, name } = mdCodedRow(r);
    return { code, name, ...mapCategory(MD_CATEGORY_RULES, row), cents: r.cents };
  });
  const unmapped = categories
    .filter((c) => c.rule === UNMAPPED_RULE)
    .reduce((s, c) => s + Math.abs(c.cents), 0);
  if (unmapped > MAX_UNMAPPED_SHARE * totalCents)
    throw new Error(`FY${fy}: ${(unmapped / totalCents).toFixed(4)} of dollars are unmapped`);

  const payees = buildPayees(
    d.payees.map((p) => ({ name: p.vendor, cents: p.cents })),
    totalCents,
    MD_PRIVACY,
    MD.topPayees,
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
    startMonth: MD.fiscalYearStartMonth,
    complete: fy <= MD.lastYear,
    precision: 1,
    totalCents,
    // Rows are payee totals by agency and ZIP code, not payments, so no payment count is given.
    paymentCount: null,
    agencies: d.ledger.map((r) => ({ name: r.agency, cents: r.cents, count: null })),
    agencyName: mdAgencyName,
    categories,
    payees,
    monthly: { note: MONTHS_NOTE },
    receipts: {
      total: receipt(d.receipts.total, "Every row of the fiscal year, summed."),
      byAgency: receipt(d.receipts.ledger, "Summed by agency name over the other columns."),
      byCategory: receipt(
        d.receipts.ledger,
        "Rows mapped to categories by agency and by the kind of payee read from its name, with the rules in pipeline/checkbooks/md/categories.ts.",
      ),
      payees: receipt(
        d.receipts.payees,
        "A payee recorded together with a person ('NAME/COMPANY') is counted as that person.",
      ),
    },
    notes: MD_YEAR_NOTES[fy] ? [MD_YEAR_NOTES[fy]] : [],
  });
  return { year, redaction };
}

async function main(): Promise<void> {
  checkRules(MD_CATEGORY_RULES);
  const options = runOptions(MD.st);
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (let fy = MD.firstYear; fy <= MD.lastYear; fy++) {
    const data = await fetchMdYear(options, fy);
    const { year, redaction } = buildYear(data);
    years.push(year);
    redactions.push(redaction);
    reconciliation.push(...internalChecks(year, sourceId(fy)));
    reconciliation.push(sourceTotalCheck(year, centsToDollars(data.total.cents), sourceId(fy)));
    sources.push(
      sourceFromManifest(options.manifest, `${mdYearDir(fy)}/`, {
        id: sourceId(fy),
        name: "Maryland Department of Budget and Management, State of Maryland Payments Data",
        dataset: `State of Maryland Payments Data (opendata.maryland.gov ${MD.dataset}), fiscal year ${fy}: payees paid $25,000 or more, by agency, summed by the SoQL queries in each figure's receipt`,
        url: MD.datasetUrl,
        coversYear: fy,
        terms: "Public domain (as marked on opendata.maryland.gov)",
      }),
    );
    console.log(`FY${fy}: $${year.total.toLocaleString("en-US")}`);
  }

  await cacheFile(options, MD_ACFR.url, MD_ACFR.path, "ACFR FY2025");
  sources.push(
    sourceFromManifest(options.manifest, MD_ACFR.path, {
      id: ACFR_SOURCE,
      name: "Comptroller of Maryland, Annual Comprehensive Financial Report FY2025",
      dataset: `Statistical section, "Changes in Net Position – Last Ten Fiscal Years" (printed page 223, PDF page ${MD_ACFR.pdfPage}), row "Governmental activities: Expenses", FY2016–FY2025, in thousands`,
      url: MD_ACFR.url,
      coversYear: 2025,
      terms: "Public record of the State of Maryland",
    }),
  );

  reconciliation.push(
    ...ratioChecks("census_ratio", years, censusStateSpending(REPO_ROOT, MD.fips), {
      low: 0.55,
      high: 0.9,
      maxDrift: 0.1,
      explanation:
        "Expected gap: this checkbook is narrower than most. It leaves out the University System of Maryland, Morgan State University, St. Mary's College, the Judiciary and the Legislature, which pay from their own systems and which Census counts (the universities alone spend several billion dollars a year); state payroll, paid outside it, which Census counts; and every payee paid less than $25,000 in a year. It includes debt principal, the state's pension contributions and payments between state agencies, which Census general expenditure leaves out.",
    }),
    ...ratioChecks(
      "state_ledger_ratio",
      years,
      new Map(
        Object.entries(MD_ACFR_EXPENSES).map(([fy, thousands]) => [
          Number(fy),
          { amount: thousands * 1000, sourceId: ACFR_SOURCE },
        ]),
      ),
      {
        low: 0.6,
        high: 0.95,
        maxDrift: 0.1,
        explanation:
          "Expected gap: the ACFR's governmental activities expenses are on the accrual basis (depreciation, pension and retiree health costs as earned) and include state payroll, the Judiciary and the Legislature, and aid to the universities; the checkbook holds cash payments of $25,000 or more a year to each payee by the executive agencies, including debt principal and capital spending that the ACFR records as assets.",
      },
    ),
  );

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: MD.fips,
    state: MD.postal,
    name: MD.name,
    fiscalYearStartMonth: MD.fiscalYearStartMonth,
    basis: `Payee totals by agency in the Maryland Department of Budget and Management's State of Maryland Payments Data (opendata.maryland.gov ${MD.dataset}), summed by fiscal year: every payee paid $25,000 or more in the year.`,
    coverage: {
      firstYear: MD.firstYear,
      lastYear: MD.lastYear,
      latestCompleteYear: MD.lastYear,
      missingYears: [],
      scope: {
        includes: [
          "Each payee's total for the year from each executive agency, in the Department of Budget and Management's State of Maryland Payments Data, only for payees paid $25,000 or more in the fiscal year.",
          "State aid to the bodies listed below as not in the data, and their capital projects paid by the state.",
          "Medicaid, paid by the health department to managed care organizations, hospitals and other providers.",
          "Debt principal, the state's contributions to the State Retirement and Pension System, and payments between state agencies.",
        ],
        excludes: [
          "Every payee paid less than $25,000 in a fiscal year.",
          "State payroll, which is paid outside the data.",
          "The University System of Maryland, Morgan State University, St. Mary's College of Maryland, the Judiciary and the Legislature, which pay from their own systems.",
          "Pension checks to retirees, which the retirement system pays from its own trust fund.",
        ],
      },
      censusRatioBand: {
        min: 0.55,
        max: 0.9,
        justification:
          "This checkbook is narrower than most: it leaves out the University System of Maryland, Morgan State University, St. Mary's College, the Judiciary and the Legislature (which Census counts; the universities alone spend several billion dollars a year), state payroll, and every payee paid less than $25,000 in a year. It includes debt principal, the state's pension contributions and payments between state agencies, which Census general expenditure leaves out. Observed FY2012-FY2024: 0.66-0.74. This is the band set in pipeline/checkbooks/md/run.ts.",
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: [
      "Maryland publishes each payee's total for the year from each agency, not single payments, and only payees paid $25,000 or more in the fiscal year; smaller payees are not in the data or in these totals.",
      "According to the vendor payments site (vendorpayments.maryland.gov), the data leaves out the Judiciary, the Legislature, the University System of Maryland, Morgan State University and St. Mary's College of Maryland, which pay from their own systems; state aid to them, and their capital projects paid by the state, are included.",
      "Payroll is not in the data: state employees' pay is paid outside it.",
      "The data has no object or account codes, so categories are assigned by the paying agency and by the kind of payee read from its name (a school system, a county, a health plan, a bond paying agent); they are approximate within an agency. Until FY2019 the column labeled 'category' holds only 'Vendor Payment'; from FY2020 it holds the agency's budget code.",
      "Medicaid is paid by the health department to managed care organizations, hospitals and other providers, which appear among the payees by name.",
      "Payments to the State Retirement and Pension System are the state's contributions to it (including teachers' pensions paid for the county school systems), not pension checks to retirees, which the system pays from its own trust fund.",
      "Payments to another state agency or authority, which spends the money again, are shown as transfers between state accounts.",
      "Maryland records no payee type and withholds no names, so payments to people are found by the name detector. A payee recorded together with a person ('NAME/COMPANY', as for housing rehabilitation loans) is counted as that person.",
      "No amount is negative; the data holds payments made, with no refunds or corrections shown.",
      "FY2027 (July 2026 to June 2027) is in the data but still in progress, so it is left out.",
    ],
  };
  await writeOutputs(MD.st, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${MD.fips}.json: ${years.length} years, ${failed.length} failed checks`,
  );
}

await main();
