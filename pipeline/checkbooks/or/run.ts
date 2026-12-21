// Oregon checkbook: npx tsx pipeline/checkbooks/or/run.ts [--offline] [--review]
// Reads the Agency Expenditures reports on data.oregon.gov (historical 38au-apzn for FY2014-FY2018,
// current y9g9-xsxs from FY2019) and the Lottery's own report (anxj-teqh, from FY2019), compares
// the totals with Census and the State's FY2025 ACFR, and writes data/checkbooks/41.json.
import type {
  CheckbookFile,
  CheckbookReconciliation,
  CheckbookYear,
} from "../../../schema/checkbook.ts";
import type { Source } from "../../../schema/types.ts";
import { centsToDollars } from "../lib/apportion.ts";
import { assembleYear, type AgencyInput, type CategoryInput } from "../lib/assemble.ts";
import { checkRules, mapCategory, UNMAPPED_RULE } from "../lib/category-map.ts";
import { censusStateSpending } from "../lib/census.ts";
import { nameKey } from "../../../shared/names.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { classifyName } from "../lib/person.ts";
import { GrantPayees } from "../lib/grant-rows.ts";
import { buildPayees, type PayeeInput } from "../lib/privacy.ts";
import { internalChecks, ratioChecks, sourceTotalCheck, type RatioBand } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { cacheFile } from "../../lib/fetch/index.ts";
import { OR_CATEGORY_RULES, orCodedRow } from "./categories.ts";
import {
  OR,
  OR_ACFR,
  OR_ACFR_EXPENSES,
  OR_AGENCY_NAMES,
  OR_COVERAGE_SCOPE,
  OR_EMPLOYEE_TYPE,
  OR_GOVERNMENT_CLASSES,
  OR_GOVERNMENT_TYPE,
  OR_NOT_PUBLIC_BODY,
  OR_NOTES,
  OR_PRIVACY,
  orSfmaDataset,
} from "./config.ts";
import { fetchOrYear, orYearDir, type OrRow, type OrYearData } from "./fetch.ts";
import { must } from "../../../shared/must.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

const ACFR_SOURCE = "or-acfr-fy2025";

const sourceId = (fy: number) => `or-agency-expenditures-fy${fy}`;

const MONTHS_NOTE =
  "Not published: each row is a vendor's total for the fiscal year, with no payment dates.";

/** Census general expenditure against this checkbook (docs/checkbooks-adding-a-state.md, step 6). */
export const OR_CENSUS_BAND: RatioBand = {
  low: 0.5,
  high: 0.85,
  maxDrift: 0.12,
  explanation:
    "Expected gap: the checkbook holds the state agencies' payments to vendors and other governments, but not state payroll (paid through the separate payroll system), not Medicaid claims and managed-care payments made through the Oregon Health Authority's own claims system, not pension checks paid from the PERS trust fund, not unemployment benefits, and not what the public universities spend from their own accounts; all of these except pensions and unemployment are in Census general expenditure. In the other direction the checkbook holds the Department of Education's transfer to the State School Fund (about a fifth of the total, paid out again to school districts), other transfers between agencies, debt principal and loans made, which Census leaves out.",
};

/** The ACFR's primary government expenses against this checkbook. */
export const OR_ACFR_BAND: RatioBand = {
  low: 0.55,
  high: 0.9,
  maxDrift: 0.1,
  explanation:
    "Expected gap: the ACFR's total expenses for the primary government are on the accrual basis and include payroll, Medicaid paid through the Oregon Health Authority's claims system, unemployment benefits and the Lottery's prizes, none of which is in the checkbook; the checkbook holds cash paid to vendors and other governments, including transfers between agencies, debt principal and loans made, which are not expenses in the ACFR.",
  explainedYears: {
    2021: "Expected gap, larger this year: the ACFR's unemployment compensation expenses were $5.4 billion in FY2021 (against $0.5 billion in FY2019) with the pandemic programs; unemployment benefits are not in the checkbook.",
  },
};

/** A payee's state type: blank mailing state marks a state employee, unless the name is plainly an
 *  organization's (hospitals and agencies also appear with a blank state) or a reviewed one; a
 *  payee paid under a distribution class to school districts, counties, cities, community colleges
 *  or universities is a public body. */
function payeeStateType(r: OrRow, name: string): string | null {
  if (r.system !== "sfma") return null;
  if (r.vendorState !== "")
    return OR_GOVERNMENT_CLASSES.has(r.expendClass) && !OR_NOT_PUBLIC_BODY.test(name.toUpperCase())
      ? OR_GOVERNMENT_TYPE
      : null;
  const key = nameKey(name);
  if (OR_PRIVACY.knownOrganizations.has(key) || OR_PRIVACY.knownGovernments?.has(key)) return null;
  return classifyName(name).kind === "organization" ? null : OR_EMPLOYEE_TYPE;
}

/** Agency number for each spelling of an agency's name, filled as rows are read. */
const agencyCodes = new Map<string, string>();

function agencyName(raw: string): string {
  const code = agencyCodes.get(raw);
  const name = code === undefined ? undefined : OR_AGENCY_NAMES[code];
  if (!name) throw new Error(`No readable name for agency ${code ?? "?"} "${raw}"`);
  return name;
}

function buildYear(d: OrYearData) {
  const fy = d.fiscalYear;
  const totalCents = d.rows.reduce((s, r) => s + r.cents, 0);
  const serverCents = d.totals.reduce((s, t) => s + t.cents, 0);
  const serverRows = d.totals.reduce((s, t) => s + t.rows, 0);
  if (totalCents !== serverCents)
    throw new Error(
      `FY${fy}: rows sum to ${totalCents} cents, the total queries to ${serverCents}`,
    );
  if (d.rows.length + d.emptyRows !== serverRows)
    throw new Error(
      `FY${fy}: read ${d.rows.length + d.emptyRows} rows, the source has ${serverRows}`,
    );

  const agencies = new Map<string, number>();
  const categories = new Map<string, CategoryInput>();
  // The grant rows by agency and payee (data/checkbooks/grants/).
  const grants = new GrantPayees();
  const payees = new Map<string, PayeeInput>();
  const pairs = new Map<string, number>();
  let unmapped = 0;
  for (const r of d.rows) {
    if (!r.agencyCode) throw new Error(`FY${fy}: a row has no agency number`);
    const known = agencyCodes.get(r.agency);
    if (known !== undefined && known !== r.agencyCode)
      throw new Error(`Agency name "${r.agency}" has numbers ${known} and ${r.agencyCode}`);
    agencyCodes.set(r.agency, r.agencyCode);
    agencies.set(r.agency, (agencies.get(r.agency) ?? 0) + r.cents);

    const coded = orCodedRow(r);
    const mapped = mapCategory(OR_CATEGORY_RULES, coded);
    if (mapped.rule === UNMAPPED_RULE) unmapped += Math.abs(r.cents);
    const code = r.expendClass || "(none)";
    const name = r.expendClassName || "(no class name)";
    const ck = `${code}\u0000${name}\u0000${mapped.rule}`;
    const c = categories.get(ck) ?? { code, name, ...mapped, cents: 0 };
    c.cents += r.cents;
    categories.set(ck, c);

    const vendor = must(OR_PRIVACY.cleanName, "OR_PRIVACY.cleanName")(r.vendor);
    const stateType = payeeStateType(r, vendor);
    const pk = `${vendor}\u0000${stateType ?? ""}`;
    const p = payees.get(pk) ?? { name: vendor, cents: 0, stateType };
    p.cents += r.cents;
    payees.set(pk, p);
    const pair = `${r.agency}\u0000${vendor}`;
    pairs.set(pair, (pairs.get(pair) ?? 0) + r.cents);
    if (mapped.category === "grants_to_organizations") grants.add(ck, r.agency, vendor, r.cents);
  }
  if (unmapped > MAX_UNMAPPED_SHARE * totalCents)
    throw new Error(
      `FY${fy}: ${(unmapped / totalCents).toFixed(4)} of dollars are in unmapped classes`,
    );

  const payeeTotals = buildPayees(
    [...payees.values()],
    totalCents,
    OR_PRIVACY,
    OR.topPayees,
    (s) => s,
    // Who each agency paid, for the payee ledger.
    [...pairs].map(([k, cents]) => {
      const [agency = "", name = ""] = k.split("\u0000");
      return { name, cents, agency };
    }),
  );
  printHeldForReview(fy, payeeTotals.heldForReview);

  const receipt = (query: string, note?: string) => ({
    sourceId: sourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const lottery = d.receipts.lotteryRows
    ? ` Plus the Lottery's rows (${OR.lotteryDataset}): ${d.receipts.lotteryRows}`
    : "";
  const notes: string[] = [];
  if (d.emptyRows > 0)
    notes.push(
      `${d.emptyRows.toLocaleString("en-US")} rows are published with no amount (and most with no vendor or class); they are left out.`,
    );
  if (fy < OR.currentFirstYear)
    notes.push(
      "From the historical report (FY2014-FY2018), which includes the Oregon State Lottery's payments and has no budget classes.",
    );
  else
    notes.push(
      "State agencies from the current report; the Oregon State Lottery's payments from its own report, added as one more agency.",
    );
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: OR.fiscalYearStartMonth,
    complete: fy <= OR.lastYear,
    precision: 1,
    totalCents,
    paymentCount: null,
    agencies: [...agencies.entries()].map(([name, cents]): AgencyInput => ({
      name,
      cents,
      count: null,
    })),
    agencyName,
    categories: grants.split([...categories].map(([key, row]) => ({ key, row }))),
    payees: payeeTotals,
    monthly: { note: MONTHS_NOTE },
    receipts: {
      total: receipt(
        d.receipts.sfmaTotal,
        d.receipts.lotteryTotal
          ? `Plus the Lottery's total (${OR.lotteryDataset}): ${d.receipts.lotteryTotal}`
          : undefined,
      ),
      byAgency: receipt(
        d.receipts.sfmaRows,
        `Every row of the year, summed by agency_1 (agency number in 'agency').${lottery}`,
      ),
      byCategory: receipt(
        d.receipts.sfmaRows,
        `Every row of the year, summed by expend_class and mapped to categories by the rules in pipeline/checkbooks/or/categories.ts.${lottery}`,
      ),
      payees: receipt(d.receipts.sfmaRows, `Every row of the year, summed by vendor.${lottery}`),
    },
    notes,
  });
  return { year, redaction, serverCents };
}

async function main(): Promise<void> {
  checkRules(OR_CATEGORY_RULES);
  const options = runOptions(OR);
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (let fy = OR.firstYear; fy <= OR.lastYear; fy++) {
    const data = await fetchOrYear(options, fy);
    const { year, redaction, serverCents } = buildYear(data);
    years.push(year);
    redactions.push(redaction);
    reconciliation.push(...internalChecks(year, sourceId(fy)));
    reconciliation.push(sourceTotalCheck(year, centsToDollars(serverCents), sourceId(fy)));
    const historical = fy < OR.currentFirstYear;
    sources.push(
      sourceFromManifest(options.manifest, `${orYearDir(fy)}/`, {
        id: sourceId(fy),
        name: "Oregon Department of Administrative Services, Agency Expenditures Multi-Year Report",
        dataset: historical
          ? `Historical Agency Expenditures – Multi-Year Report (2014 - 2018) (data.oregon.gov ${orSfmaDataset(fy)}), fiscal year ${fy}: every row, and its sum queried separately`
          : `Agency Expenditures – Multi-Year Report (data.oregon.gov ${orSfmaDataset(fy)}) and Lottery Expenditures - Multi-Year Report (data.oregon.gov ${OR.lotteryDataset}), fiscal year ${fy}: every row of each, and their sums queried separately`,
        url: historical ? OR.historicalUrl : OR.currentUrl,
        coversYear: fy,
        terms: OR.terms,
      }),
    );
    console.log(`FY${fy}: $${year.total.toLocaleString("en-US")}`);
  }

  await cacheFile(options, OR_ACFR.url, OR_ACFR.path, "ACFR FY2025");
  sources.push(
    sourceFromManifest(options.manifest, OR_ACFR.path, {
      id: ACFR_SOURCE,
      name: "Oregon Department of Administrative Services, Annual Comprehensive Financial Report FY2025",
      dataset: `Statistical section, Schedule 2 "Changes in Net Position, Last Ten Fiscal Years" (printed pages ${OR_ACFR.printedPages}, PDF pages ${OR_ACFR.pdfPages}), row "Total primary government expenses", FY2016–FY2025, in thousands`,
      url: OR_ACFR.url,
      coversYear: 2025,
      terms: "Public record of the State of Oregon",
    }),
  );
  reconciliation.push(
    ...ratioChecks("census_ratio", years, censusStateSpending(REPO_ROOT, OR.fips), OR_CENSUS_BAND),
    ...ratioChecks(
      "state_ledger_ratio",
      years,
      new Map(
        Object.entries(OR_ACFR_EXPENSES).map(([fy, thousands]) => [
          Number(fy),
          { amount: thousands * 1000, sourceId: ACFR_SOURCE },
        ]),
      ),
      OR_ACFR_BAND,
    ),
  );

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: OR.fips,
    state: OR.postal,
    name: OR.name,
    fiscalYearStartMonth: OR.fiscalYearStartMonth,
    basis: `Each vendor's yearly payments in Oregon's Agency Expenditures reports (data.oregon.gov ${OR.historicalDataset} for FY2014-FY2018, ${OR.currentDataset} from FY2019) and the Lottery's report (${OR.lotteryDataset}, from FY2019), summed by fiscal year.`,
    coverage: {
      firstYear: OR.firstYear,
      lastYear: OR.lastYear,
      latestCompleteYear: OR.lastYear,
      missingYears: [],
      scope: OR_COVERAGE_SCOPE,
      censusRatioBand: {
        min: OR_CENSUS_BAND.low,
        max: OR_CENSUS_BAND.high,
        justification: `${OR_CENSUS_BAND.explanation} Observed FY2014-FY2024: 0.60-0.69. This is the band set in pipeline/checkbooks/or/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: OR_NOTES,
  };
  await writeOutputs(OR, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${OR.fips}.json: ${years.length} years, ${failed.length} failed checks`,
  );
}

await main();
