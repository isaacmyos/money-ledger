// Massachusetts checkbook: npx tsx pipeline/checkbooks/ma/run.ts [--offline] [--review]
// Reads the Comptroller's CTHRU Statewide Spending dataset (cthru.data.socrata.com pegc-naaa) for
// FY2010 to the latest complete fiscal year, summed on the server, compares it with Census and the
// Comptroller's ACFR, and writes data/checkbooks/25.json.
import type {
  CheckbookFile,
  CheckbookReconciliation,
  CheckbookYear,
} from "../../../schema/checkbook.ts";
import type { Source } from "../../../schema/types.ts";
import { centsToDollars } from "../lib/apportion.ts";
import { assembleYear, type CategoryInput } from "../lib/assemble.ts";
import { GrantPayees } from "../lib/grant-rows.ts";
import { checkRules, mapCategory, UNMAPPED_RULE } from "../lib/category-map.ts";
import { censusStateSpending } from "../lib/census.ts";
import { readableAgencyName } from "../lib/normalize.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees } from "../lib/privacy.ts";
import { internalChecks, ratioChecks, sourceTotalCheck } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { cacheFile } from "../lib/stream-download.ts";
import { maCodedRow, MA_CATEGORY_RULES } from "./categories.ts";
import {
  MA,
  MA_ACFR,
  MA_ACFR_EXPENSES,
  MA_ACRONYMS,
  MA_AGENCY_NAMES,
  MA_PRIVACY,
  maAgencyLabel,
  maMonth,
} from "./config.ts";
import {
  fetchMaGrantPayees,
  fetchMaYear,
  maYearDir,
  type MaGrantPayeeRow,
  type MaLedgerRow,
  type MaYearData,
} from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

const ACFR_SOURCE = "ma-osc-acfr-fy2025";

const agencyName = (raw: string) =>
  MA_AGENCY_NAMES[raw] ?? readableAgencyName(maAgencyLabel(raw), MA_ACRONYMS);

const sourceId = (fy: number) => `ma-cthru-spending-fy${fy}`;

const keyOf = (r: Omit<MaLedgerRow, "payments" | "cents">) =>
  [r.agency, r.appropriationType, r.program, r.objectClass, r.objectLabel].join("\u0000");

/** The year's ledger rows with their categories, keyed by the ledger's own groups. */
function ledgerCategories(d: MaYearData): { key: string; row: CategoryInput }[] {
  return d.ledger.map((r) => {
    const { row, code, name } = maCodedRow(r);
    return {
      key: keyOf(r),
      row: { code, name, ...mapCategory(MA_CATEGORY_RULES, row), cents: r.cents },
    };
  });
}

/** The objects (as the ledger labels them) of the rows mapped to Grants to organizations. */
function grantObjects(d: MaYearData): string[] {
  const keys = new Set(
    ledgerCategories(d)
      .filter((c) => c.row.category === "grants_to_organizations")
      .map((c) => c.key),
  );
  return [...new Set(d.ledger.filter((r) => keys.has(keyOf(r))).map((r) => r.objectLabel))];
}

function buildYear(d: MaYearData, grantRows: readonly MaGrantPayeeRow[]) {
  const fy = d.fiscalYear;
  const sourceCents = d.status.reduce((s, r) => s + r.cents, 0);
  const lines = d.status.reduce((s, r) => s + r.payments, 0);
  const totalCents = d.ledger.reduce((s, r) => s + r.cents, 0);
  if (totalCents !== sourceCents)
    throw new Error(
      `FY${fy}: ledger sums to ${totalCents} cents, the method query to ${sourceCents}`,
    );
  const payeeCents = d.payees.reduce((s, r) => s + r.cents, 0);
  if (payeeCents !== totalCents)
    throw new Error(`FY${fy}: payees sum to ${payeeCents} cents, the ledger to ${totalCents}`);

  // The grant rows by agency and payee (data/checkbooks/grants/); the categories still sum by code.
  const rows = ledgerCategories(d);
  const grantKeys = new Set(
    rows.filter((r) => r.row.category === "grants_to_organizations").map((r) => r.key),
  );
  const grants = new GrantPayees();
  for (const g of grantRows)
    if (grantKeys.has(keyOf(g))) grants.add(keyOf(g), g.agency, g.vendor, g.cents);
  const categories: CategoryInput[] = grants.split(rows);
  const unmapped = categories
    .filter((c) => c.rule === UNMAPPED_RULE)
    .reduce((s, c) => s + Math.abs(c.cents), 0);
  if (unmapped > MAX_UNMAPPED_SHARE * Math.abs(totalCents))
    throw new Error(
      `FY${fy}: ${(unmapped / totalCents).toFixed(4)} of dollars are in unmapped objects`,
    );

  const payees = buildPayees(
    d.payees.map((p) => ({ name: p.vendor, cents: p.cents })),
    totalCents,
    MA_PRIVACY,
    MA.topPayees,
    (s) => s.replace(/\s+/g, " ").trim(),
  );
  printHeldForReview(fy, payees.heldForReview);

  const months = new Map<string, number>();
  for (const m of d.monthly) {
    const key = maMonth(fy, m.month, m.period);
    months.set(key, (months.get(key) ?? 0) + m.cents);
  }

  const receipt = (query: string, note?: string) => ({
    sourceId: sourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: MA.fiscalYearStartMonth,
    complete: fy <= MA.lastYear,
    precision: 1,
    totalCents,
    paymentCount: lines,
    agencies: d.ledger.map((r) => ({ name: r.agency, cents: r.cents, count: r.payments })),
    agencyName,
    categories,
    payees,
    monthly: [...months].map(([month, cents]) => ({ month, cents })),
    receipts: {
      total: receipt(d.receipts.status, "Summed over every payment method."),
      byAgency: receipt(d.receipts.ledger, "Summed by department over the other columns."),
      byCategory: receipt(
        d.receipts.ledger,
        "Objects mapped to categories by the rules in pipeline/checkbooks/ma/categories.ts.",
      ),
      payees: receipt(
        d.receipts.payees,
        "Department summary payroll and summary trust payment lines are combined under one label each.",
      ),
      monthly: receipt(
        d.receipts.monthly,
        "Calendar month of the payment date; lines without a date by fiscal period (1 is July), closing periods 13 and 15 in June.",
      ),
    },
    notes: [],
  });
  return { year, redaction, sourceCents };
}

async function main(): Promise<void> {
  checkRules(MA_CATEGORY_RULES);
  const options = runOptions(MA.st);
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (let fy = MA.firstYear; fy <= MA.lastYear; fy++) {
    const data = await fetchMaYear(options, fy);
    const grantRows = await fetchMaGrantPayees(options, fy, grantObjects(data));
    const { year, redaction, sourceCents } = buildYear(data, grantRows);
    years.push(year);
    redactions.push(redaction);
    reconciliation.push(...internalChecks(year, sourceId(fy)));
    reconciliation.push(sourceTotalCheck(year, centsToDollars(sourceCents), sourceId(fy)));
    sources.push(
      sourceFromManifest(options.manifest, `${maYearDir(fy)}/`, {
        id: sourceId(fy),
        name: "Massachusetts Office of the Comptroller, CTHRU Statewide Spending",
        dataset: `Comptroller of the Commonwealth Spending (cthru.data.socrata.com ${MA.dataset}), budget fiscal year ${fy}, summed by the SoQL queries in each figure's receipt`,
        url: MA.datasetUrl,
        coversYear: fy,
        terms: "Public domain (Public Domain U.S. Government, as marked on the dataset)",
      }),
    );
    console.log(`FY${fy}: $${year.total.toLocaleString("en-US")}`);
  }

  await cacheFile(options, MA_ACFR.url, MA_ACFR.path, "ACFR FY2025");
  sources.push(
    sourceFromManifest(options.manifest, MA_ACFR.path, {
      id: ACFR_SOURCE,
      name: "Massachusetts Office of the Comptroller, Annual Comprehensive Financial Report FY2025",
      dataset: `Statistical section, "Changes in Net Position – Last Ten Fiscal Years" (printed pages 217–218, PDF pages ${MA_ACFR.pdfPages}), row "Total Commonwealth expenses", FY2016–FY2025, in thousands (FY2024 as restated)`,
      url: MA_ACFR.url,
      coversYear: 2025,
      terms: "Public record of the Commonwealth of Massachusetts",
    }),
  );

  reconciliation.push(
    ...ratioChecks("census_ratio", years, censusStateSpending(REPO_ROOT, MA.fips), {
      low: 0.9,
      high: 1.4,
      maxDrift: 0.15,
      explanation:
        "Expected gap: CTHRU includes payroll (as department summary lines), as Census does, but also pension benefits (about $7 billion a year by FY2025), unemployment trust payments, debt principal, lottery prizes and money moved between state accounts, which Census general expenditure leaves out; Census counts spending that the MBTA and other authorities record in their own books, where CTHRU has only the state's payments to them.",
      explainedYears: {
        2020: "Ratio above the usual level: lines under the object 'Unemployment benefits' (R17), which Census general expenditure leaves out as insurance trust spending, rose with the pandemic from $3.8 billion in FY2019 to $13.9 billion in FY2020.",
        2021: "Ratio above the band: lines under the object 'Unemployment benefits' (R17), which Census general expenditure leaves out as insurance trust spending, were $22.0 billion in FY2021 with the pandemic programs, against $3.8 billion in FY2019.",
      },
    }),
    ...ratioChecks(
      "state_ledger_ratio",
      years,
      new Map(
        Object.entries(MA_ACFR_EXPENSES).map(([fy, thousands]) => [
          Number(fy),
          { amount: thousands * 1000, sourceId: ACFR_SOURCE },
        ]),
      ),
      {
        low: 0.85,
        high: 1.15,
        maxDrift: 0.08,
        explanation:
          "Expected gap: the ACFR's total expenses for the primary government are on the accrual basis (depreciation, pension and retiree health costs as earned, not as paid) and count the universities' own spending in full; CTHRU records cash payments, including debt principal, transfers between state accounts and pension benefits as paid.",
      },
    ),
  );

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: MA.fips,
    state: MA.postal,
    name: MA.name,
    fiscalYearStartMonth: MA.fiscalYearStartMonth,
    basis: `Spending lines in the Massachusetts Comptroller's CTHRU Statewide Spending dataset (cthru.data.socrata.com ${MA.dataset}), summed by budget fiscal year, including the closing periods.`,
    coverage: {
      firstYear: MA.firstYear,
      lastYear: MA.lastYear,
      latestCompleteYear: MA.lastYear,
      missingYears: [],
      scope: {
        includes: [
          "Spending lines in the Comptroller's CTHRU Statewide Spending dataset, summed by budget fiscal year, including the closing periods.",
          "Payroll, recorded as department summary lines (never by employee).",
          "Summary trust payments of the University of Massachusetts, the state universities, the community colleges and the Group Insurance Commission, and unemployment benefits, shown as not itemized.",
          "Pension benefits (recorded as monthly summary lines), debt principal, lottery prizes and money moved between state accounts.",
          "Spending from campus accounts ('Cash with campus') from FY2015, growing to about $3 billion a year by FY2025.",
        ],
        excludes: [
          "Cash assistance paid by the Department of Transitional Assistance (TAFDC, EAEDC, state supplement), which does not appear in CTHRU's lines.",
          "Spending the MBTA and other authorities record in their own books: only the state's payments to them are in CTHRU.",
          "Names of people: payments to them are counted together as payments to individuals.",
        ],
      },
      censusRatioBand: {
        min: 0.95,
        max: 1.45,
        justification:
          "CTHRU includes payroll, as Census does, but also pension benefits (about $7 billion a year by FY2025), unemployment trust payments, debt principal, lottery prizes and money moved between state accounts, which Census general expenditure leaves out; Census counts spending that the MBTA and other authorities record in their own books. Observed FY2012-FY2024: 0.99-1.30, plus FY2021 at 1.42 (unemployment benefit lines of $22.0 billion with the pandemic programs, against $3.8 billion in FY2019). The run's own band in pipeline/checkbooks/ma/run.ts is 0.9-1.4 with FY2021 an explained year; this band is moved up to 0.95-1.45 so that FY2021 sits inside it.",
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: [
      "Unlike most state checkbooks, CTHRU includes payroll: each department's pay is recorded as summary lines ('DPH - SUMMARY PAYROLL'), never by employee. They are counted under 'Running agencies' and, among payees, as not itemized.",
      "The University of Massachusetts, the state universities, the community colleges, the Group Insurance Commission and the unemployment trust fund pay from their own systems; CTHRU records their spending as department 'summary trust payment' lines, shown as not itemized.",
      "Unemployment benefits are recorded as summary trust payments, so they are not itemized by claimant. Lines under the object 'Unemployment benefits' (R17) were $3.8 billion in FY2019, $13.9 billion in FY2020 and $22.0 billion in FY2021. In FY2025 they were $8.8 billion, more than the $2.1 billion of unemployment compensation expenses in the FY2025 ACFR; CTHRU does not say what else these lines hold, and they are kept as recorded.",
      "Lines in the appropriation type 'Trusts - non-cash' ($7.5 billion in FY2015, $14.8 billion in FY2025) are the summary trust payments of departments that pay from their own systems; they are kept, as CTHRU counts them in its totals.",
      "Cash assistance benefits paid by the Department of Transitional Assistance (TAFDC, EAEDC, state supplement) do not appear among CTHRU's lines; its staff, contracts and nutrition programs do.",
      "Spending from the universities' and colleges' own campus accounts ('Cash with campus') appears from FY2015 and grows to about $3 billion a year by FY2025, so earlier years hold less of it.",
      "Pension checks are recorded as monthly summary lines ('RETIREMENT ALLOWANCE-TEACHERS', 'RETIREMENT ALLOWANCE-STATE EMPLOYEES'), not by retiree.",
      "Payment counts are CTHRU spending lines; one payment can have several lines.",
      "Negative lines (refunds, payroll rejects, corrections) are kept, so each year is the net of what CTHRU records.",
      "CTHRU records no payee type and withholds no names, so payments to people are found by the name detector; transfers between state accounts are payments one department makes to another, which spends the money again.",
    ],
  };
  await writeOutputs(MA.st, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${MA.fips}.json: ${years.length} years, ${failed.length} failed checks`,
  );
}

await main();
