// Arizona checkbook: npx tsx pipeline/checkbooks/az/run.ts [--offline] [--review]
// Reads the Arizona Financial Transparency Portal's Fiscal Year Downloads (every AFIS transaction,
// FY2017-FY2026) through the aggregates fetch.ts writes, keeps the expenditure lines, and builds
// agencies, categories, payees and months. Compares each year with the portal's own explorer
// totals, with Census and with the ACFR, and writes data/checkbooks/04.json.
import { join } from "node:path";
import type {
  CheckbookFile,
  CheckbookReconciliation,
  CheckbookYear,
} from "../../../schema/checkbook.ts";
import type { Source } from "../../../schema/types.ts";
import { centsToDollars } from "../lib/apportion.ts";
import { assembleYear, type CategoryInput } from "../lib/assemble.ts";
import { checkRules, mapCategory, checkUnmapped } from "../lib/category-map.ts";
import { censusStateSpending } from "../lib/census.ts";
import { csvFileRecords } from "../lib/csv-stream.ts";
import { readableAgencyName } from "../lib/normalize.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees } from "../lib/privacy.ts";
import { sourceTotalCheck, internalChecks, ratioChecks } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { filesDigest } from "../lib/sources.ts";
import { cacheFile } from "../../lib/fetch/index.ts";
import { AZ_CATEGORY_RULES } from "./categories.ts";
import {
  AZ,
  AZ_ACFR,
  AZ_ACFR_BAND,
  AZ_ACRONYMS,
  AZ_AGENCY_NAMES,
  AZ_CENSUS_BAND,
  AZ_EXPLORER,
  AZ_MISSING_YEARS,
  AZ_NOTES,
  AZ_PRIVACY,
  AZ_SCOPE,
  AZ_TERMS,
  EMPTY_PAYEE_LABEL,
} from "./config.ts";
import { ensureAll, type AzFile, type Sidecar } from "./fetch.ts";
import { firstOf, must } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;
/** Largest gap allowed between a year's total and the explorer's, as a share of the total. */
export const EXPLORER_TOLERANCE = 0.0001;

const sourceId = (fy: number) => `az-openbooks-fy${fy}`;
const EXPLORER_SOURCE = "az-openbooks-explorer";
const ACFR_SOURCE = "az-gao-acfr-fy2024";

export interface YearData {
  fiscalYear: number;
  files: { file: AzFile; side: Sidecar }[];
  totalCents: number;
  lines: number;
  agencies: Map<string, { cents: number; lines: number }>;
  /** Key: code, level 1, 2 and 3 names, agency. */
  categories: Map<
    string,
    { code: string; cat1: string; cat2: string; cat3: string; agency: string; cents: number }
  >;
  months: Map<string, number>;
  /** Dollars posted outside the fiscal year's months, folded into its first or last month. */
  foldedCents: number;
  payees: Map<string, number>;
  /** Rows whose code came from the same names in other years, and rows left without a code. */
  codesFilled: number;
  codesMissingCents: number;
}

const fyStart = (fy: number) => `${fy - 1}-07`;
const fyEnd = (fy: number) => `${fy}-06`;

/** Read one fiscal year's aggregates. */
export async function readYear(
  fy: number,
  files: { file: AzFile; side: Sidecar }[],
): Promise<YearData> {
  const y: YearData = {
    fiscalYear: fy,
    files,
    totalCents: 0,
    lines: 0,
    agencies: new Map(),
    categories: new Map(),
    months: new Map(),
    foldedCents: 0,
    payees: new Map(),
    codesFilled: 0,
    codesMissingCents: 0,
  };
  for (const { file, side } of files) {
    const years = Object.keys(side.expenditureByYear);
    if (years.length !== 1 || years[0] !== String(fy))
      throw new Error(`${file.name}: expenditure lines of fiscal years ${years.join(", ")}`);
    let fileCents = 0;
    for await (const r of csvFileRecords(join(REPO_ROOT, side.aggregates.ledger.path))) {
      const cents = Number(r.cents);
      const lines = Number(r.lines);
      fileCents += cents;
      y.lines += lines;
      const agency = must(r.agency, "r.agency");
      const a = y.agencies.get(agency) ?? { cents: 0, lines: 0 };
      a.cents += cents;
      a.lines += lines;
      y.agencies.set(agency, a);
      const code = must(r.category_level_3_code, "r.category_level_3_code");
      const key = [
        code,
        r.category_level_1_name,
        r.category_level_2_name,
        r.category_level_3_name,
        agency,
      ].join("\u0000");
      const c = y.categories.get(key) ?? {
        code,
        cat1: must(r.category_level_1_name, "r.category_level_1_name"),
        cat2: must(r.category_level_2_name, "r.category_level_2_name"),
        cat3: must(r.category_level_3_name, "r.category_level_3_name"),
        agency,
        cents: 0,
      };
      c.cents += cents;
      y.categories.set(key, c);
    }
    if (fileCents !== must(side.byType.EX, "side.byType.EX").cents)
      throw new Error(
        `${file.name}: ledger aggregate sums to ${fileCents}, its lines to ${must(side.byType.EX, "side.byType.EX").cents}`,
      );
    let periodCents = 0;
    for await (const r of csvFileRecords(join(REPO_ROOT, side.aggregates.periods.path))) {
      const cents = Number(r.cents);
      periodCents += cents;
      let month = must(r.posting_month, "r.posting_month");
      if (!/^\d{4}-\d{2}$/.test(month)) throw new Error(`${file.name}: posting month "${month}"`);
      if (month < fyStart(fy) || month > fyEnd(fy)) {
        y.foldedCents += cents;
        month = month < fyStart(fy) ? fyStart(fy) : fyEnd(fy);
      }
      y.months.set(month, (y.months.get(month) ?? 0) + cents);
    }
    let payeeCents = 0;
    for await (const r of csvFileRecords(join(REPO_ROOT, side.aggregates.payees.path))) {
      const cents = Number(r.cents);
      payeeCents += cents;
      const payee = r.payee === "" ? EMPTY_PAYEE_LABEL : must(r.payee, "r.payee");
      y.payees.set(payee, (y.payees.get(payee) ?? 0) + cents);
    }
    if (periodCents !== fileCents || payeeCents !== fileCents)
      throw new Error(`${file.name}: aggregates disagree`);
    y.totalCents += fileCents;
  }
  return y;
}

/** Object codes by their three names, from the years whose files carry codes (when unique). */
function codeLookup(years: readonly YearData[]): Map<string, string> {
  const seen = new Map<string, Set<string>>();
  for (const y of years)
    for (const c of y.categories.values()) {
      if (c.code === "") continue;
      const k = [c.cat1, c.cat2, c.cat3].join("\u0000");
      const s = seen.get(k) ?? new Set<string>();
      s.add(c.code);
      seen.set(k, s);
    }
  const out = new Map<string, string>();
  for (const [k, s] of seen) if (s.size === 1) out.set(k, firstOf([...s]));
  return out;
}

function fillCodes(y: YearData, lookup: ReadonlyMap<string, string>): void {
  for (const c of y.categories.values()) {
    if (c.code !== "") continue;
    const code = lookup.get([c.cat1, c.cat2, c.cat3].join("\u0000"));
    if (code) {
      c.code = code;
      y.codesFilled += 1;
    } else y.codesMissingCents += Math.abs(c.cents);
  }
}

export function agencyName(raw: string): string {
  return AZ_AGENCY_NAMES[raw] ?? readableAgencyName(raw, AZ_ACRONYMS);
}

export function categoryInputs(y: YearData): CategoryInput[] {
  return [...y.categories.values()].map((c) => {
    const mapped = mapCategory(AZ_CATEGORY_RULES, {
      code: c.code,
      name: c.cat3,
      agency: c.agency,
      program: `${c.cat1} | ${c.cat2}`,
    });
    return {
      code: c.code === "" ? "(no code)" : c.code,
      name: c.cat3 || c.cat2 || c.cat1 || "(no object name)",
      ...mapped,
      cents: c.cents,
    };
  });
}

function fileList(y: YearData): string {
  return y.files.map((f) => f.file.url).join(" and ");
}

function buildYear(y: YearData) {
  const fy = y.fiscalYear;
  const categories = categoryInputs(y);
  checkUnmapped(`FY${fy}`, categories, y.totalCents, MAX_UNMAPPED_SHARE);
  if (y.months.size !== 12) throw new Error(`FY${fy}: ${y.months.size} months`);

  const payees = buildPayees(
    [...y.payees].map(([name, cents]) => ({ name, cents })),
    y.totalCents,
    AZ_PRIVACY,
    AZ.topPayees,
    (s) => s.replace(/\s+/g, " ").trim(),
  );
  printHeldForReview(fy, payees.heldForReview);

  const files = fileList(y);
  const ex = "rows with transaction_type EX";
  const receipt = (query: string, note?: string) => ({
    sourceId: sourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const noCodes = y.files.some((f) => f.side.missingColumns.includes("category_level_3_code"));
  return assembleYear({
    fiscalYear: fy,
    startMonth: AZ.fiscalYearStartMonth,
    complete: fy <= AZ.lastYear,
    precision: 1,
    totalCents: y.totalCents,
    // Entries, not payments: payroll, cost allocation and adjustment lines are counted too.
    paymentCount: null,
    agencies: [...y.agencies].map(([name, a]) => ({ name, cents: a.cents, count: null })),
    agencyName,
    categories,
    payees,
    monthly: [...y.months].map(([month, cents]) => ({ month, cents })),
    receipts: {
      total: receipt(`${files}: ${ex}, sum of amount`),
      byAgency: receipt(`${files}: ${ex}, sum of amount by organization_level_1_name`),
      byCategory: receipt(
        `${files}: ${ex}, sum of amount by category_level_3_code, category_level_1_name, category_level_2_name, category_level_3_name and organization_level_1_name`,
        noCodes
          ? "This year's file has no code columns: each row takes the code its three category names carry in the other years (pipeline/checkbooks/az/run.ts), then the rules in pipeline/checkbooks/az/categories.ts."
          : "Codes mapped to categories by the rules in pipeline/checkbooks/az/categories.ts.",
      ),
      payees: receipt(`${files}: ${ex}, sum of amount by payee_customer_vendor_name`),
      monthly: receipt(
        `${files}: ${ex}, sum of amount by the month of posting_date`,
        "Entries posted after June (the year-end close) are counted in June, and any posted before July in July.",
      ),
    },
    notes: [
      ...(y.foldedCents !== 0
        ? [
            `Months: $${(Math.abs(y.foldedCents) / 1e8).toFixed(1)} million (net${y.foldedCents < 0 ? ", negative" : ""}) of entries posted after the year ended (the year-end close and adjustments) is counted in June.`,
          ]
        : []),
      ...(noCodes
        ? [
            `This year's download has no object code, department code or fiscal period columns; ${y.codesFilled} category rows took their code from the same names in other years.`,
          ]
        : []),
    ],
  });
}

function fileSource(y: YearData): Source {
  const entries = y.files.map((f) => ({ path: f.file.id, sha256: f.side.sha256 }));
  const names = y.files.map((f) => f.file.name).join(", ");
  return {
    id: sourceId(y.fiscalYear),
    name: "Arizona Department of Administration, General Accounting Office, Arizona Financial Transparency Portal Fiscal Year Downloads",
    dataset: `${names} (every AFIS transaction of fiscal year ${y.fiscalYear}; expenditure lines used), each file summed while streaming (pipeline/checkbooks/az/fetch.ts)${entries.length > 1 ? `; sha256 is of the sorted "<sha256>  <id>" lines of its ${entries.length} files (each file's sha256 as downloaded is in data/raw-manifests/checkbooks/04.json)` : "; sha256 of the file as downloaded"}`,
    url: AZ.datasetPage,
    coversYear: y.fiscalYear,
    retrieved: firstOf(y.files.map((f) => f.side.retrieved).sort()),
    sha256: entries.length === 1 ? firstOf(entries).sha256 : filesDigest(entries),
    terms: AZ_TERMS,
  };
}

/**
 * Our total against the expenditure (EX) total the portal's explorer shows for the year: the
 * source's own total, computed by the portal from the same ledger. Equal to the dollar it is the
 * year's source_total check; otherwise a published cross-check, explained while the gap stays
 * within EXPLORER_TOLERANCE with the cause in AZ_EXPLORER.gaps, and failed beyond that.
 */
export function explorerCheck(y: CheckbookYear): CheckbookReconciliation | null {
  const theirsCents = AZ_EXPLORER.expenditureCents[y.fiscalYear];
  if (theirsCents === undefined) return null;
  const theirs = centsToDollars(theirsCents);
  if (theirs === y.total) {
    const check = sourceTotalCheck(y, theirs, EXPLORER_SOURCE);
    return {
      ...check,
      note: "The total equals, to the dollar, the expenditure (EX) total the portal's explorer shows for the year.",
    };
  }
  const gap = y.total - theirs;
  const share = Math.abs(gap) / Math.abs(theirs);
  const known = AZ_EXPLORER.gaps[y.fiscalYear];
  return {
    check: "published_crosscheck",
    fiscalYear: y.fiscalYear,
    ours: y.total,
    theirs,
    ratio: Math.round((y.total / theirs) * 10_000) / 10_000,
    status: known && share <= EXPLORER_TOLERANCE ? "explained" : "fail",
    note: `Differs from the expenditure (EX) total the portal's explorer shows for the year by $${gap.toLocaleString("en-US")} (${(share * 100).toFixed(4)}%). ${known ?? "No reason is known."}`,
    sourceId: EXPLORER_SOURCE,
  };
}

async function main(): Promise<void> {
  checkRules(AZ_CATEGORY_RULES);
  const options = runOptions(AZ);
  const all = await ensureAll(options);

  const data: YearData[] = [];
  for (let fy = AZ.firstYear; fy <= AZ.lastYear; fy++) {
    const files = all.filter((f) => f.file.fiscalYear === fy);
    if (files.length === 0) throw new Error(`FY${fy}: no files`);
    data.push(await readYear(fy, files));
  }
  const lookup = codeLookup(data);
  for (const y of data) fillCodes(y, lookup);

  // The ACFR the comparison figures were read from (see AZ_ACFR).
  const acfr = await cacheFile(
    options,
    AZ_ACFR.url,
    `${AZ.rawDir}/acfr/acfr-fy2024.pdf`,
    AZ_ACFR.label,
  );
  if (acfr.sha256 !== AZ_ACFR.sha256)
    throw new Error(
      `The ACFR at ${AZ_ACFR.url} changed (sha256 ${acfr.sha256}); read its figures again`,
    );

  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (const y of data) {
    const { year, redaction } = buildYear(y);
    years.push(year);
    redactions.push(redaction);
    reconciliation.push(...internalChecks(year, sourceId(y.fiscalYear)));
    const cross = explorerCheck(year);
    if (cross) reconciliation.push(cross);
    sources.push(fileSource(y));
    console.log(
      `FY${y.fiscalYear}: $${year.total.toLocaleString("en-US")}, ${year.byAgency.length} agencies, ${y.lines} lines${cross ? `, explorer gap $${(cross.ours - cross.theirs).toLocaleString("en-US")}` : ""}`,
    );
  }

  reconciliation.push(
    ...ratioChecks("census_ratio", years, censusStateSpending(REPO_ROOT, AZ.fips), AZ_CENSUS_BAND),
    ...ratioChecks(
      "state_ledger_ratio",
      years,
      new Map(
        Object.entries(AZ_ACFR.governmentalExpenses).map(([fy, thousands]) => [
          Number(fy),
          { amount: thousands * 1000, sourceId: ACFR_SOURCE },
        ]),
      ),
      AZ_ACFR_BAND,
    ),
  );
  sources.push(
    {
      id: EXPLORER_SOURCE,
      name: "Arizona Department of Administration, General Accounting Office, Arizona Financial Transparency Portal explorer",
      dataset: AZ_EXPLORER.dataset,
      url: AZ.explorer,
      coversYear: AZ.lastYear,
      retrieved: AZ_EXPLORER.retrieved,
      sha256: null,
      terms: AZ_TERMS,
    },
    {
      id: ACFR_SOURCE,
      name: "Arizona Department of Administration, General Accounting Office, Annual Comprehensive Financial Report FY2024",
      dataset: AZ_ACFR.dataset,
      url: AZ_ACFR.url,
      coversYear: 2024,
      retrieved: acfr.retrieved,
      sha256: acfr.sha256,
      terms: "Public record of the State of Arizona",
    },
  );

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: AZ.fips,
    state: AZ.postal,
    name: AZ.name,
    fiscalYearStartMonth: AZ.fiscalYearStartMonth,
    basis:
      "Every expenditure transaction (transaction_type EX) in the Arizona Financial Transparency Portal's Fiscal Year Downloads for FY2017-FY2026 (the state accounting system AFIS), summed by the files' own fiscal year; payees by payee_customer_vendor_name.",
    coverage: {
      firstYear: AZ.firstYear,
      lastYear: AZ.lastYear,
      latestCompleteYear: AZ.lastYear,
      missingYears: AZ_MISSING_YEARS,
      scope: AZ_SCOPE,
      censusRatioBand: {
        min: AZ_CENSUS_BAND.low,
        max: AZ_CENSUS_BAND.high,
        justification: AZ_CENSUS_BAND.explanation,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: AZ_NOTES,
  };
  await writeOutputs(AZ, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${AZ.fips}.json: ${years.length} years, ${failed.length} failed checks`,
  );
}

if (isMain(import.meta)) await main();
