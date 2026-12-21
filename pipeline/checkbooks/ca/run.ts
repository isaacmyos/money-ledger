// California checkbook: npx tsx pipeline/checkbooks/ca/run.ts [--offline] [--review] [--concurrency 4]
// Reads Open FI$Cal's monthly spending files (every spending transaction, without vendor names)
// for agencies, categories, months and the total, and its monthly vendor files (the payment lines
// that carry a vendor name) for payees, through the cached aggregates written by fetch.ts. Compares
// the totals with the department files for three years, with Census and with the State
// Controller's ACFR, and writes data/checkbooks/06.json.
import { join } from "node:path";
import type {
  CheckbookFile,
  CheckbookReconciliation,
  CheckbookYear,
} from "../../../schema/checkbook.ts";
import type { Source } from "../../../schema/types.ts";
import type { RawFileEntry } from "../../lib/manifest.ts";
import { centsToDollars } from "../lib/apportion.ts";
import { assembleYear, type CategoryInput } from "../lib/assemble.ts";
import { checkRules, mapCategory, checkUnmapped } from "../lib/category-map.ts";
import { censusStateSpending } from "../lib/census.ts";
import { csvFileRecords } from "../lib/csv-stream.ts";
import { fiscalPeriodMonth, readableAgencyName } from "../lib/normalize.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees } from "../lib/privacy.ts";
import { ratioChecks, sourceTotalCheck, internalChecks } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { filesDigest } from "../lib/sources.ts";
import { CA_CATEGORY_RULES } from "./categories.ts";
import {
  CA,
  CA_ACFR,
  CA_ACFR_BAND,
  CA_ACRONYMS,
  CA_AGENCY_NAMES,
  CA_CENSUS_BAND,
  CA_NOTES,
  CA_SCOPE,
  CA_PRIVACY,
  NOT_ITEMIZED_LABEL,
  caAgencyLabel,
  fileYear,
} from "./config.ts";
import { ensureAllAggregates, sidecarPath, sidecarSchema, type Sidecar } from "./fetch.ts";
import { readJson } from "../../../shared/read-json.ts";
import { entryOf, firstOf, must } from "../../../shared/must.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

const sourceId = (fy: number) => `ca-open-fiscal-fy${fy}`;
const deptSourceId = (fy: number) => `ca-open-fiscal-department-files-fy${fy}`;
const ACFR_SOURCE = "ca-sco-acfr-fy2025";

interface SpendingYear {
  fiscalYear: number;
  totalCents: number;
  /** Line-level sum of every file, from the sidecars (summed apart from the grouping). */
  sidecarCents: number;
  lines: number;
  /** Department label → business unit, cents, lines. */
  agencies: Map<string, { bu: string; cents: number; lines: number }>;
  categories: Map<
    string,
    { code: string; name: string; agency: string; program: string; cents: number }
  >;
  periods: Map<number, number>;
}

function sidecarOf(entry: RawFileEntry): Sidecar {
  return readJson(join(REPO_ROOT, sidecarPath(entry.path)), sidecarSchema);
}

async function readSpending(fy: number, files: readonly RawFileEntry[]): Promise<SpendingYear> {
  const y: SpendingYear = {
    fiscalYear: fy,
    totalCents: 0,
    sidecarCents: 0,
    lines: 0,
    agencies: new Map(),
    categories: new Map(),
    periods: new Map(),
  };
  for (const f of files) {
    const side = sidecarOf(f);
    y.sidecarCents += side.cents;
    y.lines += side.lines;
    const period = Number(/P(\d{2})\.csv$/.exec(side.file)![1]);
    let fileCents = 0;
    for await (const r of csvFileRecords(join(REPO_ROOT, f.path))) {
      if (r.fiscal_year_begin !== String(fy - 1) || Number(r.accounting_period) !== period)
        throw new Error(
          `${side.file}: a row of fiscal year ${r.fiscal_year_begin} period ${r.accounting_period}`,
        );
      const cents = Number(r.cents);
      const lines = Number(r.lines);
      fileCents += cents;
      y.totalCents += cents;
      y.periods.set(period, (y.periods.get(period) ?? 0) + cents);
      const dept = r.department_name || `Business unit ${r.business_unit}`;
      const a = y.agencies.get(dept) ?? {
        bu: must(r.business_unit, "r.business_unit"),
        cents: 0,
        lines: 0,
      };
      a.cents += cents;
      a.lines += lines;
      y.agencies.set(dept, a);
      const program = `${r.budget_reference_category} | ${r.program_description}`;
      const key = [r.account, r.account_description, dept, program].join("\u0000");
      const c = y.categories.get(key) ?? {
        code: r.account || "(none)",
        name: r.account_description || r.account_category || "(no account name)",
        agency: dept,
        program,
        cents: 0,
      };
      c.cents += cents;
      y.categories.set(key, c);
    }
    if (fileCents !== side.cents)
      throw new Error(`${side.file}: aggregate sums to ${fileCents}, its lines to ${side.cents}`);
  }
  return y;
}

async function readVendors(files: readonly RawFileEntry[]): Promise<{
  byName: Map<string, number>;
  cents: number;
}> {
  const byName = new Map<string, number>();
  let cents = 0;
  for (const f of files)
    for await (const r of csvFileRecords(join(REPO_ROOT, f.path))) {
      const c = Number(r.cents);
      cents += c;
      byName.set(
        must(r.VENDOR_NAME, "r.VENDOR_NAME"),
        (byName.get(must(r.VENDOR_NAME, "r.VENDOR_NAME")) ?? 0) + c,
      );
    }
  return { byName, cents };
}

/** One readable name per business unit: the label with the most dollars over all years. */
function agencyNamer(years: readonly SpendingYear[]): (raw: string) => string {
  const labels = new Map<string, Map<string, number>>();
  const buOf = new Map<string, string>();
  for (const y of years)
    for (const [label, a] of y.agencies) {
      buOf.set(label, a.bu);
      const m = labels.get(a.bu) ?? new Map<string, number>();
      m.set(label, (m.get(label) ?? 0) + Math.abs(a.cents));
      labels.set(a.bu, m);
    }
  return (raw) => {
    const bu = buOf.get(raw);
    const m = bu ? labels.get(bu) : undefined;
    const label = m
      ? firstOf([...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])))[0]
      : raw;
    return CA_AGENCY_NAMES[label] ?? readableAgencyName(caAgencyLabel(label), CA_ACRONYMS);
  };
}

const fileList = (entries: readonly RawFileEntry[]) => {
  const names = entries.map((e) => sidecarOf(e).file).sort();
  return `${names[0]} to ${names.at(-1)}`;
};

function buildYear(
  y: SpendingYear,
  vendors: { byName: Map<string, number>; cents: number },
  spendingFiles: readonly RawFileEntry[],
  vendorFiles: readonly RawFileEntry[],
  agencyName: (raw: string) => string,
) {
  const fy = y.fiscalYear;
  if (y.totalCents !== y.sidecarCents)
    throw new Error(
      `FY${fy}: aggregates sum to ${y.totalCents}, the files' lines to ${y.sidecarCents}`,
    );
  if (y.periods.size !== 12) throw new Error(`FY${fy}: ${y.periods.size} periods`);

  const categories: CategoryInput[] = [...y.categories.values()].map((c) => {
    const mapped = mapCategory(CA_CATEGORY_RULES, {
      code: c.code,
      name: c.name,
      agency: c.agency,
      program: c.program,
    });
    return { code: c.code, name: c.name, ...mapped, cents: c.cents };
  });
  checkUnmapped(`FY${fy}`, categories, y.totalCents, MAX_UNMAPPED_SHARE);

  // Vendor lines are payments with a vendor name; the rest of the year's spending (payroll,
  // accruals, journal entries, transfers and other entries without a vendor) is not itemized.
  const payees = buildPayees(
    [
      ...[...vendors.byName].map(([name, cents]) => ({ name, cents })),
      { name: NOT_ITEMIZED_LABEL, cents: y.totalCents - vendors.cents },
    ],
    y.totalCents,
    CA_PRIVACY,
    CA.topPayees,
    (s) => s.replace(/\s+/g, " ").trim(),
  );
  printHeldForReview(fy, payees.heldForReview);

  const spendingUrl = CA.pointers.spending.replace(
    /MonthlySpendingTransactionPointer\/.*$/,
    "MonthlySpendingTransactionFiles/",
  );
  const vendorUrl = CA.pointers.vendor.replace(
    /MonthlyVendorTransactionPointer\/.*$/,
    "MonthlyVendorTransactionFiles/",
  );
  const files = `${spendingUrl}{${fileList(spendingFiles)}} (12 monthly spending files, all rows)`;
  const receipt = (query: string, note?: string) => ({
    sourceId: sourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const vendorShare = vendors.cents / y.totalCents;
  return assembleYear({
    fiscalYear: fy,
    startMonth: CA.fiscalYearStartMonth,
    complete: fy <= CA.lastYear,
    precision: 1,
    totalCents: y.totalCents,
    paymentCount: null,
    agencies: [...y.agencies].map(([name, a]) => ({ name, cents: a.cents, count: null })),
    agencyName,
    categories,
    payees,
    monthly: [...y.periods].map(([period, cents]) => ({
      month: fiscalPeriodMonth(fy, period, CA.fiscalYearStartMonth),
      cents,
    })),
    receipts: {
      total: receipt(`${files}: sum of monetary_amount`),
      byAgency: receipt(
        `${files}: sum of monetary_amount by department_name`,
        "Labels of one business unit are combined under one readable name.",
      ),
      byCategory: receipt(
        `${files}: sum of monetary_amount by account, account_description_1, department_name, budget_reference_category_1 and program_description`,
        "Accounts mapped to categories by the rules in pipeline/checkbooks/ca/categories.ts.",
      ),
      payees: receipt(
        `${vendorUrl}{${fileList(vendorFiles)}} (12 monthly vendor files): sum of monetary_amount by VENDOR_NAME; the year's total less the vendor lines is shown as not itemized`,
        `Vendor lines hold ${(vendorShare * 100).toFixed(1)}% of the year's spending total.`,
      ),
      monthly: receipt(
        `${files}: sum of monetary_amount by accounting_period`,
        "Period 1 is July.",
      ),
    },
    notes: [
      `Payees: lines with a vendor name come to $${Math.round(vendors.cents / 1e11) / 1000} billion, ${(vendorShare * 100).toFixed(1)}% of the spending total; the rest is shown as not itemized.`,
    ],
  });
}

function fileSource(
  id: string,
  entries: readonly RawFileEntry[],
  base: Omit<Source, "id" | "retrieved" | "sha256">,
): Source {
  return {
    id,
    ...base,
    dataset: `${base.dataset}; sha256 is of the sorted "<sha256>  <path>" lines of its ${entries.length} files in data/raw-manifests/checkbooks/06.json (the sha256 of each source file as downloaded)`,
    retrieved: firstOf(entries.map((e) => e.retrieved).sort()),
    sha256: filesDigest(entries),
  };
}

async function main(): Promise<void> {
  checkRules(CA_CATEGORY_RULES);
  const options = runOptions(CA);
  const i = process.argv.indexOf("--concurrency");
  const files = await ensureAllAggregates(options, i > 0 ? Number(process.argv[i + 1]) : 4);

  const spending: SpendingYear[] = [];
  for (let fy = CA.firstFileYear; fy <= CA.lastYear; fy++)
    spending.push(await readSpending(fy, entryOf(files.spending, fy)));
  const shown = spending.filter((y) => y.fiscalYear >= CA.firstYear);
  const agencyName = agencyNamer(shown);

  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  const terms = `Open FI$Cal terms of use (${CA.termsUrl}): public information of the State of California`;
  for (const y of shown) {
    const fy = y.fiscalYear;
    const vendors = await readVendors(entryOf(files.vendor, fy));
    const { year, redaction } = buildYear(
      y,
      vendors,
      entryOf(files.spending, fy),
      entryOf(files.vendor, fy),
      agencyName,
    );
    years.push(year);
    redactions.push(redaction);
    reconciliation.push(...internalChecks(year, sourceId(fy)));
    sources.push(
      fileSource(sourceId(fy), [...entryOf(files.spending, fy), ...entryOf(files.vendor, fy)], {
        name: "California Department of FI$Cal, Open FI$Cal expenditure downloads",
        dataset: `Monthly Spending Transaction Files and Monthly Vendor Transaction Files, fiscal year ${fy} (FY${fileYear(fy)}, periods P01 to P12), uploaded 2026-08-01; each file summed while streaming (pipeline/checkbooks/ca/fetch.ts)`,
        url: CA.downloadPage,
        coversYear: fy,
        terms,
      }),
    );
    console.log(
      `FY${fy}: $${year.total.toLocaleString("en-US")}, ${year.byAgency.length} departments, vendor lines ${((vendors.cents / y.totalCents) * 100).toFixed(1)}%`,
    );
  }

  // The independent total: the same spending published again as one file per department.
  for (const fy of CA.deptTotalYears) {
    const dept = entryOf(files.dept, fy);
    const cents = dept.reduce((s, e) => s + sidecarOf(e).cents, 0);
    const year = years.find((y) => y.fiscalYear === fy)!;
    reconciliation.push(sourceTotalCheck(year, centsToDollars(cents), deptSourceId(fy)));
    sources.push(
      fileSource(deptSourceId(fy), dept, {
        name: "California Department of FI$Cal, Open FI$Cal department spending files",
        dataset: `Department Spending Transaction Files for fiscal year ${fy} (FY${fileYear(fy)}): ${dept.length} files, one per department, every row's monetary_amount summed (the same spending published by department rather than by month)`,
        url: CA.pointerPages.dept,
        coversYear: fy,
        terms,
      }),
    );
  }

  // Census general expenditure and the ACFR's governmental activities both leave out unemployment
  // and disability insurance benefits, which this checkbook holds (the Employment Development
  // Department's benefit lines, rule ca-edd-benefits). Both comparisons are made without them, so
  // the pandemic years' benefit runs do not swamp the ratio; each note gives the amount.
  const benefits = new Map(
    years.map((y) => [
      y.fiscalYear,
      Array.isArray(y.byCategory)
        ? y.byCategory
            .flatMap((c) => c.stateCategories)
            .filter((s) => s.rule === "ca-edd-benefits")
            .reduce((sum, s) => sum + s.amount, 0)
        : 0,
    ]),
  );
  const comparable = years.map((y) => ({ ...y, total: y.total - entryOf(benefits, y.fiscalYear) }));
  const withBenefitsNote = (checks: CheckbookReconciliation[], why: string) =>
    checks.map((c) => {
      const year = years.find((y) => y.fiscalYear === c.fiscalYear)!;
      return {
        ...c,
        note: `${c.note} Compared without the Employment Development Department's benefit payments ($${(entryOf(benefits, c.fiscalYear) / 1e9).toFixed(1)} billion of the checkbook's $${(year.total / 1e9).toFixed(1)} billion), since ${why}.`,
      };
    });
  reconciliation.push(
    ...withBenefitsNote(
      ratioChecks(
        "census_ratio",
        comparable,
        censusStateSpending(REPO_ROOT, CA.fips),
        CA_CENSUS_BAND,
      ),
      "Census counts them as insurance trust spending, outside general expenditure",
    ),
    ...withBenefitsNote(
      ratioChecks(
        "state_ledger_ratio",
        comparable,
        new Map(
          Object.entries(CA_ACFR.governmentalExpenses).map(([fy, thousands]) => [
            Number(fy),
            { amount: thousands * 1000, sourceId: ACFR_SOURCE },
          ]),
        ),
        CA_ACFR_BAND,
      ),
      "the ACFR reports the unemployment programs as business-type activities, outside governmental activities",
    ),
  );
  sources.push({
    id: ACFR_SOURCE,
    name: "California State Controller's Office, Annual Comprehensive Financial Report FY2025",
    dataset: CA_ACFR.dataset,
    url: CA_ACFR.url,
    coversYear: 2025,
    retrieved: CA_ACFR.retrieved,
    sha256: CA_ACFR.sha256,
    terms: "Public record of the State of California",
  });

  const early = spending.filter((y) => y.fiscalYear < CA.firstYear);
  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: CA.fips,
    state: CA.postal,
    name: CA.name,
    fiscalYearStartMonth: CA.fiscalYearStartMonth,
    basis: `Every spending transaction in Open FI$Cal's monthly spending files (the Department of FI$Cal's expenditure downloads, uploaded 2026-08-01), summed by fiscal year from the files' own fiscal year and accounting period; payees from its monthly vendor files.`,
    coverage: {
      firstYear: CA.firstYear,
      lastYear: CA.lastYear,
      latestCompleteYear: CA.lastYear,
      missingYears: [
        ...[2015, 2016].map((fiscalYear) => ({
          fiscalYear,
          reason:
            "Not published: Open FI$Cal's expenditure files start in July 2016 (fiscal year 2017), when departments began to move onto the FI$Cal accounting system.",
        })),
        ...early.map((y) => ({
          fiscalYear: y.fiscalYear,
          reason: `Published only for the ${y.agencies.size} departments then on FI$Cal ($${(y.totalCents / 1e11).toFixed(1)} billion in all), before Health Care Services, Education, Social Services and the other large departments moved onto the system in fiscal year 2020; not comparable with later years, so not shown.`,
        })),
        {
          fiscalYear: CA.lastYear + 1,
          reason:
            "Not complete: the files for fiscal year 2026 end at period 11 (May 2026) as uploaded on 2026-08-01.",
        },
      ],
      scope: CA_SCOPE,
      censusRatioBand: {
        min: CA_CENSUS_BAND.low,
        max: CA_CENSUS_BAND.high,
        justification: CA_CENSUS_BAND.explanation,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: CA_NOTES,
  };
  await writeOutputs(CA, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${CA.fips}.json: ${years.length} years, ${failed.length} failed checks`,
  );
}

await main();
