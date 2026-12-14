// Sacramento checkbook: npx tsx pipeline/checkbooks/sacramento/run.ts [--offline] [--review]
// Reads the City's Checks Issued table (ArcGIS item d9db8b64ad22495dbc13cc18279fffad) for FY2023 to
// the latest complete fiscal year, summed on the feature service; checks each year against the
// service's own total, Census city-government general expenditure and the audited
// governmental-funds expenditures in the FY2025 ACFR, and writes data/checkbooks/0664000.json.
// Field meanings are in config.ts.
import type {
  CheckbookFile,
  CheckbookReconciliation,
  CheckbookYear,
} from "../../../schema/checkbook.ts";
import type { Source } from "../../../schema/types.ts";
import { centsToDollars } from "../lib/apportion.ts";
import { assembleYear } from "../lib/assemble.ts";
import { censusStateSpending } from "../lib/census.ts";
import { fiscalPeriodMonth } from "../lib/normalize.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees } from "../lib/privacy.ts";
import { internalChecks, ratioChecks, sourceTotalCheck } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import {
  SAC,
  SAC_ACFR,
  SAC_AGENCY,
  SAC_FIRST_CHECK,
  SAC_MISSING_YEARS,
  SAC_PRIVACY,
  fiscalMonthRange,
  sacPayeeType,
} from "./config.ts";
import {
  acfrRelPath,
  fetchAcfr,
  fetchItem,
  fetchSacYear,
  itemRelPath,
  saveManifest,
  yearDir,
  type SacYearData,
} from "./fetch.ts";

export const checksSourceId = (fy: number) => `sacramento-checks-issued-fy${fy}`;
export const ACFR_SOURCE = "sacramento-acfr-fy2025";

/** CalPERS, the City's pension system, under any spelling the City's system might use. */
export const PENSION_PAYEE = /\bCAL ?PERS\b|PUBLIC EMPLOYEES'? RETIREMENT/i;
/** The notes say checks to CalPERS come to under this much a year (in cents: $10,000). */
export const PENSION_CEILING_CENTS = 1_000_000;

/** The twelve months of a fiscal year, July first: 2025 → "2024-07" ... "2025-06". */
export const fiscalMonths = (fy: number): string[] =>
  Array.from({ length: 12 }, (_, i) => fiscalPeriodMonth(fy, i + 1, SAC.fiscalYearStartMonth));

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "2024-07-01" → "July 1, 2024". */
export function dateInWords(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTH_NAMES[m! - 1]} ${d}, ${y}`;
}

interface Built {
  year: CheckbookYear;
  redaction: ReturnType<typeof assembleYear>["redaction"];
}

/** Check that the queries agree with each other, then build the year. */
export function buildYear(d: SacYearData): Built {
  const fy = d.fiscalYear;
  const { total } = d;

  // Every check date is local midnight (07:00 or 08:00 UTC), so its UTC month is the local month.
  const timeChecks = d.times.reduce((s, t) => s + t.checks, 0);
  if (
    timeChecks !== total.checks ||
    d.times.some((t) => t.minute !== 0 || (t.hour !== 7 && t.hour !== 8))
  )
    throw new Error(`FY${fy}: check times other than local midnight: ${JSON.stringify(d.times)}`);

  const { from, to } = fiscalMonthRange(fy);
  const firstOk = total.first.replace(/-/g, "").slice(0, 6) >= String(from);
  const lastOk = total.last.replace(/-/g, "").slice(0, 6) <= String(to);
  if (!firstOk || !lastOk)
    throw new Error(`FY${fy}: checks dated ${total.first} to ${total.last} fall outside the year`);

  const months = d.monthly.map((m) => `${m.year}-${String(m.month).padStart(2, "0")}`);
  if (JSON.stringify(months) !== JSON.stringify(fiscalMonths(fy)))
    throw new Error(`FY${fy}: months ${months.join(", ")}`);
  const monthCents = d.monthly.reduce((s, m) => s + m.cents, 0);
  const monthChecks = d.monthly.reduce((s, m) => s + m.checks, 0);

  const payeeCents = d.payees.reduce((s, p) => s + p.cents, 0);
  const payeeChecks = d.payees.reduce((s, p) => s + p.checks, 0);
  const names = new Set(d.payees.map((p) => p.payee));
  if (names.size !== d.payees.length || d.payees.length !== d.payeeCount)
    throw new Error(
      `FY${fy}: ${d.payees.length} payee groups (${names.size} distinct) in the pages, ${d.payeeCount} distinct payees`,
    );
  if (payeeChecks !== total.checks || monthChecks !== total.checks)
    throw new Error(
      `FY${fy}: ${payeeChecks} checks by payee, ${monthChecks} by month, ${total.checks} in total`,
    );
  // Our total is the sum of the payee groups; months and the year's own sum must equal it.
  const totalCents = payeeCents;
  if (monthCents !== totalCents)
    throw new Error(`FY${fy}: months sum to ${monthCents} cents, payees ${totalCents}`);

  const payees = buildPayees(
    d.payees.map((p) => ({
      // "DELL MARKETING LP., C/O DELL USA LP": show the payee, not the mailing line.
      name: p.payee.replace(/^"(.*)"$/, "$1").replace(/,?\s+C\/O\s.*$/i, ""),
      cents: p.cents,
      stateType: sacPayeeType(p.payee),
    })),
    totalCents,
    SAC_PRIVACY,
    SAC.topPayees,
    (spelling) => spelling,
  );
  printHeldForReview(fy, payees.heldForReview);

  const receipt = (query: string, note?: string) => ({
    sourceId: checksSourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const notes: string[] = [
    `Counts are checks: ${total.checks.toLocaleString("en-US")} this year, dated ${dateInWords(total.first)} to ${dateInWords(total.last)}, to ${d.payeeCount.toLocaleString("en-US")} payee names as written.`,
    `${d.zeroChecks.toLocaleString("en-US")} checks this year carry a zero amount and add nothing; they are counted as checks.`,
  ];
  // The scope says checks to CalPERS come to under $10,000 a year: keep that true.
  const pension = d.payees
    .filter((p) => PENSION_PAYEE.test(p.payee))
    .reduce((s, p) => s + p.cents, 0);
  if (pension >= PENSION_CEILING_CENTS)
    throw new Error(`FY${fy}: ${pension} cents to CalPERS; revise the scope notes`);
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: SAC.fiscalYearStartMonth,
    kind: "City",
    complete: fy <= SAC.lastYear,
    precision: 1,
    totalCents,
    paymentCount: total.checks,
    agencies: [{ name: SAC_AGENCY, cents: totalCents, count: total.checks }],
    agencyName: (raw) => raw,
    categories: {
      note: "The Checks Issued table has no department, fund, account or purchase description: only the check date, number, payee and amount. What the money bought cannot be read from it.",
    },
    payees,
    monthly: d.monthly.map((m) => ({
      month: `${m.year}-${String(m.month).padStart(2, "0")}`,
      cents: m.cents,
    })),
    receipts: {
      total: receipt(
        d.receipts.total,
        "Every check whose date falls in the fiscal year's twelve months; count and sum of Check_Amount.",
      ),
      byAgency: receipt(
        d.receipts.total,
        "The table has no department column, so the whole year is one row for the City.",
      ),
      payees: receipt(
        d.receipts.payees,
        `Summed by Payee_Name, ordered by name, in pages of ${SAC.pageSize.toLocaleString("en-US")} groups (resultOffset 0, ${SAC.pageSize}, ...; ${d.payeePages} pages this year).`,
      ),
      monthly: receipt(d.receipts.monthly, "Summed by the year and month of Check_Date."),
    },
    notes,
  });
  return { year, redaction };
}

async function main(): Promise<void> {
  const options = runOptions(SAC.code);
  const item = await fetchItem(options);
  if (!/Accounts Payable \(Commercial\) checks/.test(item.description))
    throw new Error(`The item's description changed: ${item.description}`);
  const years: CheckbookYear[] = [];
  const redactions: Built["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (let fy = SAC.firstYear; fy <= SAC.lastYear; fy++) {
    const d = await fetchSacYear(options, fy);
    if (!options.offline) await saveManifest(options.manifest);
    const built = buildYear(d);
    years.push(built.year);
    redactions.push(built.redaction);
    reconciliation.push(...internalChecks(built.year, checksSourceId(fy)));
    const check = sourceTotalCheck(built.year, centsToDollars(d.total.cents), checksSourceId(fy));
    reconciliation.push({
      ...check,
      note: `${check.note} The service's own count and sum for the year (${d.total.checks.toLocaleString("en-US")} checks, the same count as the payee and month queries), from its statistics query: ${d.receipts.total}`,
    });
    sources.push(
      sourceFromManifest(options.manifest, `${yearDir(fy)}/`, {
        id: checksSourceId(fy),
        name: "City of Sacramento, Checks Issued",
        dataset: `Checks Issued (ArcGIS item ${SAC.item}, issuedchecks/FeatureServer/0), checks dated in fiscal year ${fy} (July ${fy - 1} to June ${fy}), summed on the feature service in total, by month, by payee and by time of day, with the number of distinct payees (statistics queries; the receipts give each URL)`,
        url: SAC.pageUrl,
        coversYear: fy,
        terms: SAC.terms,
      }),
    );
    console.log(
      `FY${fy}: $${built.year.total.toLocaleString("en-US")} from ${d.total.checks.toLocaleString("en-US")} checks`,
    );
  }
  // The item record is kept with the sources: it holds the description and license quoted above.
  sources.push(
    sourceFromManifest(options.manifest, itemRelPath, {
      id: "sacramento-checks-issued-item",
      name: "City of Sacramento, Checks Issued",
      dataset: `ArcGIS Online item record of Checks Issued (${SAC.item}): title, description ("${item.description}") and license text`,
      url: SAC.pageUrl,
      coversYear: SAC.lastYear,
      terms: SAC.terms,
    }),
  );

  await fetchAcfr(options);
  if (!options.offline) await saveManifest(options.manifest);
  const acfr = new Map<number, { amount: number; sourceId: string }>();
  for (const [key, thousands] of Object.entries(SAC_ACFR.totalExpendituresThousands))
    acfr.set(Number(key), { amount: thousands * 1000, sourceId: ACFR_SOURCE });
  sources.push(
    sourceFromManifest(options.manifest, acfrRelPath, {
      id: ACFR_SOURCE,
      name: "City of Sacramento, Annual Comprehensive Financial Report",
      dataset: `FY2025 ACFR, Statistical Section, "Changes in Fund Balances, Governmental Funds, Last Ten Fiscal Years", Total Expenditures, FY2016-FY2025 (${SAC_ACFR.pages}), in thousands: ${Object.entries(
        SAC_ACFR.totalExpendituresThousands,
      )
        .map(([fy, t]) => `FY${fy} $${t.toLocaleString("en-US")}`)
        .join(", ")}`,
      url: SAC_ACFR.url,
      coversYear: 2025,
      terms: `Public record (City of Sacramento, Department of Finance, Financial Reporting: ${SAC_ACFR.pageUrl}); no license stated`,
    }),
  );

  const census = censusStateSpending(REPO_ROOT, SAC.placeId, "city_government");
  reconciliation.push(
    ...ratioChecks("census_ratio", years, census, {
      low: CENSUS_BAND.min,
      high: CENSUS_BAND.max,
      maxDrift: 0.1,
      explanation: CENSUS_JUSTIFICATION,
    }),
    ...ratioChecks("state_ledger_ratio", years, acfr, {
      low: ACFR_BAND.min,
      high: ACFR_BAND.max,
      maxDrift: 0.1,
      explanation: ACFR_JUSTIFICATION,
    }),
  );

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: SAC.placeId,
    state: SAC.state,
    name: SAC.name,
    fiscalYearStartMonth: SAC.fiscalYearStartMonth,
    basis: `The City of Sacramento's Checks Issued table (ArcGIS item ${SAC.item}), every check dated in fiscal years FY${SAC.firstYear}-FY${SAC.lastYear}, summed on the feature service.`,
    coverage: {
      firstYear: SAC.firstYear,
      lastYear: SAC.lastYear,
      latestCompleteYear: SAC.lastYear,
      missingYears: SAC_MISSING_YEARS,
      scope: {
        includes: [
          "Accounts-payable checks issued by the City of Sacramento (the table's own description: 'Accounts Payable (Commercial) checks issued by the City of Sacramento'), by the City's fiscal year (July to June), from FY2023 (July 2022): check date, check number, payee and amount.",
          "Payments to companies, nonprofits, other governments and people, including employee health plan premiums, insurance and claims administrators, contractors, refunds, reimbursements and settlements.",
        ],
        excludes: [
          "Payroll: the table holds accounts-payable checks only.",
          "Payments not issued as accounts-payable checks. Judging by the payees, these include the City's pension contributions (checks to CalPERS, its pension system, come to under $10,000 a year) and most debt service and utility bills.",
          "Departments, funds, accounts and what was bought: the table has no such columns, so agencies are one row for the City and categories are not reported.",
          `Fiscal years before FY2023: the table starts with checks dated ${SAC_FIRST_CHECK.words}, so FY2022 is only partly in it. FY2027 is still in progress.`,
          "Names of people paid refunds, reimbursements, settlements and other payments: they are counted only as payments to individuals.",
        ],
      },
      censusRatioBand: {
        min: CENSUS_BAND.min,
        max: CENSUS_BAND.max,
        justification: `${CENSUS_JUSTIFICATION} This is the band set in pipeline/checkbooks/sacramento/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: SAC_NOTES,
  };
  await writeOutputs(SAC.code, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${SAC.placeId}.json: ${years.length} years, ${failed.length} failed checks`,
  );
}

const CENSUS_BAND = { min: 0.15, max: 0.45 } as const;
const CENSUS_JUSTIFICATION =
  "Census city-government general expenditure counts City payroll and the payments the City makes other than by accounts-payable check (pension contributions, most debt service, utility bills), none of which are in the Checks Issued table; the checks hold mostly purchases, contracts, health plan premiums and refunds. So the checks come to about a third of Census spending or less.";

const ACFR_BAND = { min: 0.3, max: 0.75 } as const;
const ACFR_JUSTIFICATION =
  "Expected gap: the governmental funds' expenditures hold City payroll and the payments made other than by accounts-payable check (pension contributions, most debt service), which are not in the Checks Issued table; the checks also hold the enterprise funds' purchases (water, wastewater, solid waste, parking), which are outside the governmental funds.";

const SAC_NOTES: string[] = [
  "The City's fiscal year runs July to June and is named for the year it ends: FY2025 is July 2024 to June 2025. Each year is every check dated in its twelve months.",
  "The Checks Issued table lists accounts-payable checks: date, check number, payee and amount, one row per check. It has no department, fund or account, so agencies are shown as one row for the City and categories are not reported.",
  "Payroll is not in the table, and neither, judging by the payees, are most payments the City makes other than by check: checks to CalPERS, the City's pension system, come to under $10,000 a year, a small part of the City's pension contributions.",
  "Amounts are dollars and cents, summed exactly on the feature service. No amount is negative; checks with a zero amount (some numbered with a 'Z' prefix) add nothing and are counted as checks.",
  "Names are shown as the City's system writes them, cut at 50 characters; the double quotes its export puts around names with a comma are taken off.",
  "People are listed by name in the City's data (refunds, reimbursements, settlements). The City marks no payee as a person, so people are found by the name detector and counted only in payments to individuals; some businesses named for a person are counted there too.",
  "The name detector reads some organizations as people, so they are counted with payments to individuals: McGuire and Hester, a construction contractor ($0.4-10.0 million a year), and law firms named for their partners. One FY2026 check of $65 has no readable payee name and is counted there too.",
  "Settlements paid to a law firm are listed under the firm's name, as the check is written.",
];

if (import.meta.url === `file://${process.argv[1]}`) await main();
