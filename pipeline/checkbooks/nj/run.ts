// New Jersey checkbook: npx tsx pipeline/checkbooks/nj/run.ts [--offline] [--review]
// Reads YourMoney Agency Expenditures (data.nj.gov apet-rp2i) for FY2003 to the latest complete
// fiscal year, summed on the server, compares it with Census and the State's FY2025 ACFR, and
// writes data/checkbooks/34.json.
import type {
  CheckbookFile,
  CheckbookReconciliation,
  CheckbookYear,
} from "../../../schema/checkbook.ts";
import type { Source } from "../../../schema/types.ts";
import { centsToDollars } from "../lib/apportion.ts";
import { assembleYear, type CategoryInput } from "../lib/assemble.ts";
import { checkRules, mapCategory, UNMAPPED_RULE } from "../lib/category-map.ts";
import { GrantPayees } from "../lib/grant-rows.ts";
import { censusStateSpending } from "../lib/census.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees } from "../lib/privacy.ts";
import { internalChecks, ratioChecks, sourceTotalCheck, type RatioBand } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { cacheFile } from "../lib/stream-download.ts";
import { NJ_CATEGORY_RULES, njCodedRow } from "./categories.ts";
import {
  NJ,
  NJ_ACFR,
  NJ_ACFR_EXPENSES_MILLIONS,
  NJ_COVERAGE_SCOPE,
  NJ_NOTES,
  NJ_PRIVACY,
  NJ_YEAR_NOTES,
  njAgencyName,
} from "./config.ts";
import {
  fetchNjGrantPayees,
  fetchNjYear,
  njYearDir,
  type NjGrantPayeeRow,
  type NjLedgerRow,
  type NjYearData,
} from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

const ACFR_SOURCE = "nj-acfr-fy2025";

const sourceId = (fy: number) => `nj-yourmoney-expenditures-fy${fy}`;

const MONTHS_NOTE =
  "Not published: the dataset gives each year's totals as of the end of the fiscal year (FY_THROUGH_DATE June 30), not payments by month.";

/** Census general expenditure against this checkbook (docs/checkbooks-adding-a-state.md, step 6). */
export const NJ_CENSUS_BAND: RatioBand = {
  low: 0.9,
  high: 1.4,
  maxDrift: 0.15,
  explanation:
    "Expected gap: this checkbook holds nearly all of the state's own spending, including payroll, as Census does; it also holds the state's pension contributions, debt principal, unemployment, disability and family leave benefits paid from the state's trust funds, lottery prizes and money moved between state funds, which Census general expenditure leaves out; and it leaves out what the state colleges and universities and the independent authorities spend from their own accounts, which Census counts in part.",
  explainedYears: {
    2013: "Expected gap, larger this year: Superstorm Sandy recovery payments, $3.3 billion recorded under the Community Development Block Grant Disaster Recovery program and $1.8 billion of grants to municipalities and counties paid through the State Police (against $0.2 billion in FY2012).",
    2020: "Expected gap, larger this year: unemployment insurance benefits paid from the state's trust fund rose to $11.3 billion with the start of the pandemic (from $1.9 billion in FY2019); Census general expenditure leaves unemployment benefits out.",
    2021: "Expected gap, larger this year: unemployment insurance benefits paid from the state's trust fund were $21.4 billion in FY2021, against $1.9 billion in FY2019, with the federal pandemic programs; Census general expenditure leaves unemployment benefits out. The rest of the checkbook stands at its usual ratio to Census.",
  },
};

/** The ACFR's primary government expenses against this checkbook. */
const NJ_ACFR_BAND: RatioBand = {
  low: 0.8,
  high: 1.3,
  maxDrift: 0.2,
  explanation:
    "Expected gap: the ACFR's expenses are on the accrual basis and include the state's pension and retiree health costs as earned, depreciation, the Lottery's prizes and the Schools Development Authority's spending, while the checkbook holds amounts spent in the year, including debt principal, capital spending the ACFR records as assets, and money moved between state funds. The ratio moves with the accrual pension expense, which the ACFR reports under 'government direction, management, and control' ($15.3-18.9 billion in FY2016-FY2018, $5.6-6.7 billion in FY2023-FY2025), hence the wider drift allowed.",
};

const keyOf = (r: Omit<NjLedgerRow, "rows" | "cents">) =>
  [r.agency, r.organization, r.program, r.funding, r.expenditureCategory, r.expenditureDesc].join(
    "\u0000",
  );

function ledgerCategories(d: NjYearData): { key: string; row: CategoryInput }[] {
  return d.ledger.map((r) => {
    const { row, code, name } = njCodedRow(r);
    return {
      key: keyOf(r),
      row: { code, name, ...mapCategory(NJ_CATEGORY_RULES, row), cents: r.cents },
    };
  });
}

/** The expenditure descriptions of the ledger rows mapped to Grants to organizations. */
function grantDescs(d: NjYearData): string[] {
  const keys = new Set(
    ledgerCategories(d)
      .filter((c) => c.row.category === "grants_to_organizations")
      .map((c) => c.key),
  );
  return [...new Set(d.ledger.filter((r) => keys.has(keyOf(r))).map((r) => r.expenditureDesc))];
}

function buildYear(d: NjYearData, grantRows: readonly NjGrantPayeeRow[]) {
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
  const payeeRows = d.payees.reduce((s, r) => s + r.rows, 0);
  if (ledgerRows !== d.total.rows || payeeRows !== d.total.rows)
    throw new Error(
      `FY${fy}: ledger counts ${ledgerRows} rows, payees ${payeeRows}, the total query ${d.total.rows}`,
    );
  const expectedThrough = `${fy}-06-30`;
  if (d.total.throughDate !== expectedThrough)
    throw new Error(`FY${fy}: data runs through ${d.total.throughDate}, not ${expectedThrough}`);

  // The grant rows by agency and payee (data/checkbooks/grants/); the categories still sum by code.
  const rows = ledgerCategories(d);
  const grantKeys = new Set(
    rows.filter((r) => r.row.category === "grants_to_organizations").map((r) => r.key),
  );
  const grants = new GrantPayees();
  for (const g of grantRows)
    if (grantKeys.has(keyOf(g))) grants.add(keyOf(g), g.agency, g.payee, g.cents);
  const categories: CategoryInput[] = grants.split(rows);
  const unmapped = categories
    .filter((c) => c.rule === UNMAPPED_RULE)
    .reduce((s, c) => s + Math.abs(c.cents), 0);
  if (unmapped > MAX_UNMAPPED_SHARE * totalCents)
    throw new Error(`FY${fy}: ${(unmapped / totalCents).toFixed(4)} of dollars are unmapped`);

  const payees = buildPayees(
    d.payees.map((p) => ({ name: p.payee, cents: p.cents })),
    totalCents,
    NJ_PRIVACY,
    NJ.topPayees,
    (s) => s,
  );
  printHeldForReview(fy, payees.heldForReview);

  const receipt = (query: string, note?: string) => ({
    sourceId: sourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: NJ.fiscalYearStartMonth,
    complete: fy <= NJ.lastYear,
    precision: 1,
    totalCents,
    // Rows are payee totals within an agency, program and object, not payments.
    paymentCount: null,
    agencies: d.ledger.map((r) => ({ name: r.agency, cents: r.cents, count: null })),
    agencyName: njAgencyName,
    categories,
    payees,
    monthly: { note: MONTHS_NOTE },
    receipts: {
      total: receipt(d.receipts.total, "EXPENDED_AMT summed over every row of the fiscal year."),
      byAgency: receipt(d.receipts.ledger, "Summed by IBNO_AGENCY over the other columns."),
      byCategory: receipt(
        d.receipts.ledger,
        "Expenditure objects mapped to categories by object, agency and division with the rules in pipeline/checkbooks/nj/categories.ts.",
      ),
      payees: receipt(
        d.receipts.payees,
        "Payee names are cut to 30 characters in the source; '*' marks lines recorded without a payee.",
      ),
    },
    notes: NJ_YEAR_NOTES[fy] ? [NJ_YEAR_NOTES[fy]] : [],
  });
  return { year, redaction };
}

async function main(): Promise<void> {
  checkRules(NJ_CATEGORY_RULES);
  const options = runOptions(NJ.st);
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (let fy = NJ.firstYear; fy <= NJ.lastYear; fy++) {
    const data = await fetchNjYear(options, fy);
    const grantRows = await fetchNjGrantPayees(options, fy, grantDescs(data));
    const { year, redaction } = buildYear(data, grantRows);
    years.push(year);
    redactions.push(redaction);
    reconciliation.push(...internalChecks(year, sourceId(fy)));
    reconciliation.push(sourceTotalCheck(year, centsToDollars(data.total.cents), sourceId(fy)));
    sources.push(
      sourceFromManifest(options.manifest, `${njYearDir(fy)}/`, {
        id: sourceId(fy),
        name: "New Jersey Office of Management and Budget, YourMoney Agency Expenditures",
        dataset: `YourMoney Agency Expenditures (data.nj.gov ${NJ.dataset}), budget fiscal year ${fy} as of June 30, ${fy}: EXPENDED_AMT summed by the SoQL queries in each figure's receipt (obligations left out)`,
        url: NJ.datasetUrl,
        coversYear: fy,
        terms:
          "Open data published by the State of New Jersey on data.nj.gov; no license stated on the dataset, reused as a public record with attribution",
      }),
    );
    console.log(`FY${fy}: $${year.total.toLocaleString("en-US")}`);
  }

  await cacheFile(options, NJ_ACFR.url, NJ_ACFR.path, "ACFR FY2025");
  sources.push(
    sourceFromManifest(options.manifest, NJ_ACFR.path, {
      id: ACFR_SOURCE,
      name: "New Jersey Office of Management and Budget, Annual Comprehensive Financial Report FY2025",
      dataset: `Statistical section, "Changes in Net Position (Continued)" (printed pages 378-379, PDF pages ${NJ_ACFR.pdfPages.join("-")}), row "Total Primary Government: Expenses", FY2016-FY2025, in millions`,
      url: NJ_ACFR.url,
      coversYear: 2025,
      terms: "Public record of the State of New Jersey",
    }),
  );

  reconciliation.push(
    ...ratioChecks("census_ratio", years, censusStateSpending(REPO_ROOT, NJ.fips), NJ_CENSUS_BAND),
    ...ratioChecks(
      "state_ledger_ratio",
      years,
      new Map(
        Object.entries(NJ_ACFR_EXPENSES_MILLIONS).map(([fy, millions]) => [
          Number(fy),
          { amount: Math.round(millions * 10) * 100_000, sourceId: ACFR_SOURCE },
        ]),
      ),
      NJ_ACFR_BAND,
    ),
  );

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: NJ.fips,
    state: NJ.postal,
    name: NJ.name,
    fiscalYearStartMonth: NJ.fiscalYearStartMonth,
    basis: `Amounts expended in New Jersey's YourMoney Agency Expenditures (data.nj.gov ${NJ.dataset}), summed by budget fiscal year as of June 30: each payee's year-to-date total by agency, division, program, funding source and expenditure object; obligations left out.`,
    coverage: {
      firstYear: NJ.firstYear,
      lastYear: NJ.lastYear,
      latestCompleteYear: NJ.lastYear,
      missingYears: [],
      scope: NJ_COVERAGE_SCOPE,
      censusRatioBand: {
        min: NJ_CENSUS_BAND.low,
        max: NJ_CENSUS_BAND.high,
        justification:
          "This checkbook holds nearly all of the state's own spending, including payroll, as Census does. It also holds the state's pension contributions, debt principal, unemployment, disability and family leave benefits paid from trust funds, lottery prizes and money moved between state funds, which Census general expenditure leaves out, and it leaves out what the state colleges and universities and the independent authorities spend from their own accounts. Observed FY2012-FY2024: 0.94-1.17, except FY2021 at 1.51, when pandemic unemployment benefits ($21.4 billion, against $1.9 billion in FY2019) sat outside Census general expenditure; that year is outside this band and listed as an exception. This is the band set in pipeline/checkbooks/nj/run.ts.",
        exceptions: [
          {
            fiscalYear: 2021,
            ratio: 1.51,
            reason:
              "Unemployment insurance benefits paid from the state's trust fund were $21.4 billion in FY2021 (against $1.9 billion in FY2019) with the federal pandemic programs; Census general expenditure leaves unemployment benefits out.",
          },
        ],
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: NJ_NOTES,
  };
  await writeOutputs(NJ.st, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${NJ.fips}.json: ${years.length} years, ${failed.length} failed checks`,
  );
}

await main();
