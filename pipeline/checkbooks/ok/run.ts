// Oklahoma checkbook: npx tsx pipeline/checkbooks/ok/run.ts [--offline] [--review]
// Reads OMES's "State of Oklahoma Vendor Payments" quarterly files on data.ok.gov for the fiscal
// years published in full (FY2017-FY2021), sums them by agency, account, payee and month, checks
// each year against the portal's DataStore sums of the same files, compares the totals with Census
// and with OMES's Expenditure Summary ledger, and writes data/checkbooks/40.json. FY2015 and FY2016
// files are cached as evidence for the coverage notes; FY2022-FY2026 are summed only through the
// DataStore, to state how incomplete their files are.
import type { Source } from "../../../schema/types.ts";
import type { CheckbookFile, CheckbookYear } from "../../../schema/checkbook.ts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { assembleYear, type CategoryInput } from "../lib/assemble.ts";
import { centsToDollars } from "../lib/apportion.ts";
import { checkUnmapped, mapCategory } from "../lib/category-map.ts";
import { printHeldForReview, REPO_ROOT } from "../lib/output.ts";
import { GrantPayees } from "../lib/grant-rows.ts";
import { AgencyPayeeSums, buildPayees, type PayeeInput } from "../lib/privacy.ts";
import { observedRatios, yearChecks, type RatioBand } from "../lib/reconcile.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import type { FetchContext } from "../../lib/fetch/index.ts";
import { OK_CATEGORY_RULES, okPayeeType } from "./categories.ts";
import {
  datasetUrl,
  OK,
  OK_INCOMPLETE,
  OK_LEDGER,
  OK_PRIVACY,
  OK_YEARS,
  okAgencyName,
  resourceUrl,
  type OkYearSource,
} from "./config.ts";
import {
  cacheLedger,
  cacheOkYear,
  datastorePath,
  datastoreSql,
  datastoreUrl,
  incompleteYear,
  ledgerPath,
  ledgerTotals,
  okRows,
  parseDatastore,
  type IncompleteYear,
} from "./fetch.ts";
import { runCheckbookPlace } from "../lib/place-runner.ts";
import { isMain } from "../../lib/cli.ts";
import { stateRatioChecks } from "../lib/city-ratios.ts";
import { must, entryOf } from "../../../shared/must.ts";

export const OK_CENSUS_BAND: RatioBand = {
  low: 0.3,
  high: 0.6,
  maxDrift: 0.1,
  explanation:
    "Expected gap: Census general expenditure counts state payroll (in separate payroll files, not here), Medicaid claims the Health Care Authority pays through its own claims system, and payments agencies make outside OMES from authorized funds, which report only totals to OMES (dataset description); before FY2021 it also counts state aid to school districts, which the files hold from FY2021. The checkbook includes debt principal, purchases of investments, payroll deductions paid on, and transfers between state funds, which Census leaves out.",
};

export const OK_LEDGER_BAND: RatioBand = {
  low: 0.3,
  high: 0.6,
  maxDrift: 0.1,
  explanation:
    "Expected gap: OMES's Expenditure Summary ledger holds every expenditure the state records, including payroll and benefits (about $6.5-8.3 billion a year), Medicaid claims and the totals of payments agencies make outside OMES; the vendor files hold only payments processed through OMES with their payees.",
};

const sourceId = (fy: number) => `ok-vendor-payments-fy${fy}`;
const ledgerSourceId = (fy: number) => `ok-expenditure-summary-fy${fy}`;

interface YearData {
  fiscalYear: number;
  totalCents: number;
  lines: number;
  agencies: Map<string, number>;
  ledger: Map<
    string,
    { account: string; accountName: string; agency: string; type: string; cents: number }
  >;
  /** The ledger's grant rows by agency and payee (data/checkbooks/grants/). */
  grants: GrantPayees;
  payees: Map<string, number>;
  /** Agency and payee, joined by "\u0000": who each agency paid, for the payee ledger. */
  pairs: AgencyPayeeSums;
  months: Map<string, number>;
  store: { lines: number; cents: number };
}

/** "YYYY-MM" months of fiscal year `fy` (July to June). */
function inFiscalYear(month: string, fy: number): boolean {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) return false;
  const y = Number(m[1]);
  const mm = Number(m[2]);
  return mm >= 7 ? y + 1 === fy : y === fy && mm >= 1;
}

function okCategory(account: string, accountName: string, agency: string, type: string) {
  return mapCategory(OK_CATEGORY_RULES, {
    code: account,
    name: accountName,
    agency,
    payeeType: type,
  });
}

const grantKeys = new Map<string, boolean>();
/** Whether a ledger row maps to Grants to organizations, asked once per row key. */
function isGrant(
  key: string,
  account: string,
  accountName: string,
  agency: string,
  type: string,
): boolean {
  let g = grantKeys.get(key);
  if (g === undefined) {
    g = okCategory(account, accountName, agency, type).category === "grants_to_organizations";
    grantKeys.set(key, g);
  }
  return g;
}

async function readYear(
  options: FetchContext,
  src: OkYearSource,
  types: Map<string, string>,
): Promise<YearData> {
  await cacheOkYear(options, src);
  const fy = src.fiscalYear;
  const d: YearData = {
    fiscalYear: fy,
    totalCents: 0,
    lines: 0,
    agencies: new Map(),
    ledger: new Map(),
    grants: new GrantPayees(),
    payees: new Map(),
    pairs: new AgencyPayeeSums(),
    months: new Map(),
    store: { lines: 0, cents: 0 },
  };
  for (const r of src.resources) {
    const quarterMonths = new Set<string>();
    for await (const row of okRows(REPO_ROOT, src, r)) {
      if (!inFiscalYear(row.month, fy))
        throw new Error(`FY${fy} Q${r.quarter}: a line filed under ${row.month}`);
      if (row.paymentDate !== "" && !inFiscalYear(row.paymentDate.slice(0, 7), fy))
        throw new Error(`FY${fy} Q${r.quarter}: a payment dated ${row.paymentDate}`);
      quarterMonths.add(row.month);
      d.totalCents += row.cents;
      d.lines += 1;
      d.agencies.set(row.agency, (d.agencies.get(row.agency) ?? 0) + row.cents);
      d.months.set(row.month, (d.months.get(row.month) ?? 0) + row.cents);
      let type = types.get(row.vendor);
      if (type === undefined) {
        type = okPayeeType(row.vendor);
        types.set(row.vendor, type);
      }
      const key = `${row.account}|${row.accountName}|${row.agency}|${type}`;
      const prev = d.ledger.get(key);
      if (prev) prev.cents += row.cents;
      else
        d.ledger.set(key, {
          account: row.account,
          accountName: row.accountName,
          agency: row.agency,
          type,
          cents: row.cents,
        });
      if (isGrant(key, row.account, row.accountName, row.agency, type))
        d.grants.add(key, row.agency, row.vendor, row.cents);
      d.payees.set(row.vendor, (d.payees.get(row.vendor) ?? 0) + row.cents);
      d.pairs.add(row.agency, row.vendor, row.cents);
    }
    // Each file holds one quarter: its three months, in order.
    const expected = [0, 1, 2].map((i) => {
      const n = 7 + (r.quarter - 1) * 3 + i;
      const year = n > 12 ? fy : fy - 1;
      return `${year}-${String(((n - 1) % 12) + 1).padStart(2, "0")}`;
    });
    if ([...quarterMonths].sort().join() !== expected.join())
      throw new Error(`FY${fy} Q${r.quarter}: months ${[...quarterMonths].sort().join(", ")}`);
    const store = parseDatastore(readFileSync(join(REPO_ROOT, datastorePath(src, r)), "utf8"));
    d.store.lines += store.lines;
    d.store.cents += store.cents;
  }
  if (d.store.lines !== d.lines)
    throw new Error(`FY${fy}: ${d.lines} lines in the files, ${d.store.lines} in the DataStore`);
  return d;
}

function buildYear(src: OkYearSource, d: YearData) {
  const fy = d.fiscalYear;
  const categories: CategoryInput[] = d.grants.split(
    [...d.ledger].map(([key, r]) => ({
      key,
      row: {
        code: r.account,
        name: r.accountName,
        ...okCategory(r.account, r.accountName, r.agency, r.type),
        cents: r.cents,
      },
    })),
  );
  checkUnmapped(`FY${fy}`, categories, d.totalCents);

  const payeeInputs: PayeeInput[] = [...d.payees].map(([name, cents]) => ({ name, cents }));
  const payees = buildPayees(
    payeeInputs,
    d.totalCents,
    OK_PRIVACY,
    OK.topPayees,
    (s) => s,
    d.pairs.rows(),
  );
  printHeldForReview(fy, payees.heldForReview);

  const files = src.resources.map((r) => resourceUrl(src, r)).join(", ");
  const selection = `${files}: every line of the four quarterly files of ${datasetUrl(src)}`;
  const receipt = (query: string, note?: string) => ({
    sourceId: sourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: OK.fiscalYearStartMonth,
    complete: true,
    precision: 1,
    totalCents: d.totalCents,
    paymentCount: null,
    agencies: [...d.agencies].map(([name, cents]) => ({ name, cents, count: null })),
    agencyName: okAgencyName,
    categories,
    payees,
    monthly: [...d.months].map(([month, cents]) => ({ month, cents })),
    receipts: {
      total: receipt(
        src.resources.map((r) => datastoreUrl(r.id)).join(" + "),
        `Sum of the "amount" the portal's DataStore returns for the four files (${datastoreSql("<resource id>")}); it equals the sum of PYMNT_AMT over every line of the files, and its line counts equal the files'.`,
      ),
      byAgency: receipt(
        `${selection}, PYMNT_AMT summed by agency name (${src.layout === "old" ? "OCP_AGNCY_NAME" : "AGENCYNAME"})`,
      ),
      byCategory: receipt(
        `${selection}, PYMNT_AMT summed by ACCOUNT, account name, agency and payee kind`,
        "Accounts mapped to categories by the rules in pipeline/checkbooks/ok/categories.ts; for grant and reimbursement accounts the payee kind is read from the payee's name.",
      ),
      payees: receipt(
        `${selection}, PYMNT_AMT summed by payee name (${src.layout === "old" ? "NAME1" : "VENDOR_NAME"})`,
      ),
      monthly: receipt(
        `${selection}, PYMNT_AMT summed by ${src.layout === "old" ? "OCP_MONTH (with FISCAL_YR_TAS, the calendar year)" : "CALENDAR_YEAR and CALENDAR_MONTH"}`,
        "The month each line is filed under; cancellations fall in the month they were recorded.",
      ),
    },
    notes: [],
  });
  return { year, redaction };
}

const NOTES = [
  "Each line of the files is one voucher line of a payment processed through the Office of Management and Enterprise Services (OMES): the paying agency, the payee, the account, the fund and the amount.",
  "Cancelled payments are recorded as separate negative lines (transaction types C, W, R and H) and are kept, so each year's total is net of cancellations; journal vouchers carry zero amounts.",
  "State payroll is not in these files; OMES publishes it separately as the State of Oklahoma Payroll datasets.",
  "Medicaid claims are paid by the Health Care Authority through its own claims system and are not in these files; the Authority's vendor payments here are about $0.14 billion a year.",
  "Some agencies are authorized to make payments outside OMES from certain funds and report only totals to OMES; those payments are not in these files (dataset description).",
  "From FY2021 the files hold the state's payments to school districts and charter schools (account 555120: $2.75 billion in FY2021, against $0.07-0.14 billion a year in FY2017-FY2020), which is most of the rise from FY2020 to FY2021.",
  "OMES replaces the payee name with 'PROTECTED INFORMATION' for payments related to confidential matters (dataset description). The label covers $2.1-3.1 billion a year across many accounts, including payroll deductions paid on, bond payments, investments and purchases by colleges and universities; following the privacy rules, all of it is counted under payments to individuals, so that total includes organizations whose names the state withheld.",
  "Payroll deductions withheld from employees' pay and paid on (health and cafeteria-plan premiums, retirement contributions, income tax, deferred compensation) are recorded in the files as payments to insurers, retirement systems and others, and are counted by account: insurance, pensions or running agencies.",
  "Payments from one state agency to another, and transfers to Treasury, special-account and investment funds, are counted as transfers between state accounts; purchases of securities and other investments, refunds, settlements, lottery prizes and trust money paid out are counted as other.",
  "The University of Oklahoma records refunds of overpayments and a few other payments under the placeholder payee 'REFUND VENDOR'; these are shown as not itemized, under that label.",
  "Payee names are shown as the files record them.",
];

/** The years summed: from the first year shown. */
const SUMMED = OK_YEARS.filter((y) => y.fiscalYear >= OK.firstYear);

/** The years published but not shown, and why: each incomplete year against the summed ones. */
function okMissingYears(
  years: readonly CheckbookYear[],
  lines: readonly number[],
  incomplete: readonly IncompleteYear[],
): CheckbookFile["coverage"]["missingYears"] {
  const billions = (cents: number) => `$${(cents / 100 / 1e9).toFixed(2)} billion`;
  const thousands = (n: number) => (Math.round(n / 1000) * 1000).toLocaleString("en-US");
  const summary = `${thousands(Math.min(...lines))} to ${thousands(Math.max(...lines))} lines and $${Math.floor(Math.min(...years.map((y) => y.total)) / 1e9)}-${Math.ceil(Math.max(...years.map((y) => y.total)) / 1e9)} billion a year in FY${OK.firstYear}-FY${OK.lastYear}`;
  const fy2015 = must(
    OK_YEARS.find((y) => y.fiscalYear === 2015),
    "FY2015 in OK_YEARS",
  );
  const fy2015Cents = fy2015.resources
    .map((r) => parseDatastore(readFileSync(join(REPO_ROOT, datastorePath(fy2015, r)), "utf8")))
    .reduce((s, d) => s + d.cents, 0);
  return [
    {
      fiscalYear: 2015,
      reason: `Published in full (four quarterly files, ${billions(fy2015Cents)} by the portal's DataStore), but left out because FY2016 is incomplete and a checkbook file covers consecutive years.`,
    },
    {
      fiscalYear: 2016,
      reason:
        "The file published as the fourth quarter holds lines dated January to March 2016, like the third-quarter file, and none from April to June 2016, so the last quarter of the year is not published.",
    },
    ...OK_INCOMPLETE.map((y) => {
      const e = must(
        incomplete.find((i) => i.fiscalYear === y.fiscalYear),
        `FY${y.fiscalYear}'s files`,
      );
      const unread =
        e.unread.length > 0 ? ` (${e.unread.join(", ")} could not be summed by the DataStore)` : "";
      return {
        fiscalYear: y.fiscalYear,
        reason: `Published, but incomplete: its ${e.files} monthly files hold ${e.lines.toLocaleString("en-US")} lines and ${billions(e.cents)}${unread}, against ${summary}. ${y.why}`,
      };
    }),
  ];
}

if (isMain(import.meta))
  await runCheckbookPlace({
    place: OK,
    rules: OK_CATEGORY_RULES,
    years: SUMMED.map((y) => y.fiscalYear),
    async read(ctx) {
      // Evidence years: cached so the tests can show what they hold, but not summed.
      for (const src of OK_YEARS.filter((y) => y.fiscalYear < OK.firstYear))
        await cacheOkYear(ctx, src);
      const types = new Map<string, string>();
      const years = new Map<number, { src: OkYearSource; data: YearData }>();
      for (const src of SUMMED)
        years.set(src.fiscalYear, { src, data: await readYear(ctx, src, types) });
      const incomplete: IncompleteYear[] = [];
      for (const y of OK_INCOMPLETE)
        incomplete.push(await incompleteYear(ctx, y.fiscalYear, y.dataset));
      return { years, incomplete };
    },
    year(fy, read, ctx) {
      const { src, data } = entryOf(read.years, fy);
      const { year, redaction } = buildYear(src, data);
      return {
        year,
        redaction,
        checks: yearChecks(year, sourceId(fy), data.store.cents),
        sources: [
          sourceFromManifest(ctx.manifest, `${OK.rawDir}/fy${fy}/`, {
            id: sourceId(fy),
            name: "Oklahoma Office of Management and Enterprise Services, State of Oklahoma Vendor Payments",
            dataset: `data.ok.gov dataset ${src.dataset} (four quarterly CSV files: ${src.resources.map((r) => r.file).join(", ")}) and the portal's DataStore count and sum of each file (CKAN datastore_search_sql)`,
            url: datasetUrl(src),
            coversYear: fy,
            terms: "Creative Commons Attribution, as licensed on data.ok.gov",
          }),
        ],
        log: `(${data.lines} lines)`,
      };
    },
    async compare(years, _read, ctx) {
      await cacheLedger(ctx);
      const ledger = new Map<number, { amount: number; sourceId: string }>();
      const sources: Source[] = [];
      for (const f of OK_LEDGER.files) {
        if (f.fiscalYear < OK.firstYear) continue;
        const t = await ledgerTotals(REPO_ROOT, f.fiscalYear, f.file);
        ledger.set(f.fiscalYear, {
          amount: centsToDollars(t.cents),
          sourceId: ledgerSourceId(f.fiscalYear),
        });
        sources.push(
          sourceFromManifest(ctx.manifest, ledgerPath(f.fiscalYear, f.file), {
            id: ledgerSourceId(f.fiscalYear),
            name: "Oklahoma Office of Management and Enterprise Services, Expenditure Summary",
            dataset: `data.ok.gov dataset ${OK_LEDGER.dataset}, file ${f.file}: every line's amount (each agency's expenditures by general ledger account, fund and accounting period for fiscal year ${f.fiscalYear}), summed`,
            url: resourceUrl(OK_LEDGER, f),
            coversYear: f.fiscalYear,
            terms: "Published by OMES on data.ok.gov, the State of Oklahoma's open data portal",
          }),
        );
      }
      return {
        sources,
        checks: stateRatioChecks(OK.fips, years, {
          census: OK_CENSUS_BAND,
          ledger: { totals: ledger, band: OK_LEDGER_BAND },
        }),
      };
    },
    describe: (years, data, checks) => ({
      basis: `Every line of OMES's State of Oklahoma Vendor Payments files on data.ok.gov (four quarterly CSV files per fiscal year, FY${OK.firstYear} to FY${OK.lastYear}), summed by fiscal year and checked against the portal's DataStore sums of the same files.`,
      coverage: {
        missingYears: okMissingYears(
          years,
          [...data.years.values()].map((y) => y.data.lines),
          data.incomplete,
        ),
        scope: {
          includes: [
            `Payments processed through the Office of Management and Enterprise Services by state agencies and institutions of higher education, FY${OK.firstYear} to FY${OK.lastYear}: purchases of goods and services, reimbursements and payments to other governments (dataset description), net of cancellations.`,
            "Payments to school districts and charter schools from FY2021, construction contracts, debt service, scholarships, grants, payroll deductions paid on to insurers and retirement systems, purchases of investments, and transfers between state funds.",
            "Payments related to confidential matters, with the payee recorded as 'PROTECTED INFORMATION' (counted with payments to individuals).",
          ],
          excludes: [
            "State payroll, published separately.",
            "Medicaid claims the Health Care Authority pays through its own claims system.",
            "Payments agencies make outside OMES from authorized funds, which report only totals to OMES (dataset description).",
            "State aid to school districts before FY2021, which the files for those years hold almost none of.",
            "FY2015 and FY2016 (April to June 2016 not published), and FY2022 to FY2026, whose published files hold only part of each year's payments; FY2027, still in progress.",
            "Names of people and of payees the state withholds: they are counted together as payments to individuals.",
          ],
        },
        censusRatioBand: {
          min: OK_CENSUS_BAND.low,
          max: OK_CENSUS_BAND.high,
          justification: `${OK_CENSUS_BAND.explanation.replace(/^Expected gap: /, "")} ${observedRatios(checks)} This is the band set in pipeline/checkbooks/ok/run.ts.`,
        },
      },
      notes: NOTES,
    }),
  });
