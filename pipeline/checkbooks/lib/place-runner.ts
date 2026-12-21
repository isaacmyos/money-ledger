// One checkbook place, run the same way for every place:
//
//   npx tsx pipeline/checkbooks/<folder>/run.ts [--offline] [--review] [--rules]
//
// A place's run.ts says only what is its own: what it reads, how a year is built from it (field
// mapping, category rules, the source's own totals), what the years are compared with, and what
// the file says about itself. This checks the rules, opens the fetch context (paced to the
// portal's crawl delay where it asks for one), builds the years in order, saving the raw-file
// manifest after each, then writes data/checkbooks/<id>.json with its payee ledger, grant rows,
// receipts and manifest (output.ts).
import { setTimeout as sleep } from "node:timers/promises";
import type {
  CheckbookFile,
  CheckbookReconciliation,
  CheckbookRedactionYear,
  CheckbookYear,
} from "../../../schema/checkbook.ts";
import type { Source } from "../../../schema/types.ts";
import { paced, type FetchContext } from "../../lib/fetch/index.ts";
import { checkRules, type CategoryRule } from "./category-map.ts";
import {
  printRuleTotals,
  runOptions,
  saveManifest,
  writeOutputs,
  type CheckbookPlace,
  type LedgerOptions,
} from "./output.ts";
import { PRIVACY_RULES } from "./rules-text.ts";

/** A place's config, as far as the runner reads it. */
export type CheckbookPlaceConfig = CheckbookPlace & {
  readonly name: string;
  readonly fiscalYearStartMonth: number;
  /** The first and last fiscal years built; the last is the latest complete year. */
  readonly firstYear: number;
  readonly lastYear: number;
} & ({ readonly state: string } | { readonly postal: string });

/** One fiscal year, built. */
export interface BuiltYear {
  year: CheckbookYear;
  redaction: CheckbookRedactionYear;
  /** The year's checks against its own source: its internal sums and the source's total. */
  checks: readonly CheckbookReconciliation[];
  /** Receipts for what the year read. */
  sources?: readonly Source[];
  /** Said in the run's log after the year's total ("from 1,234 lines"). */
  log?: string;
}

/** Totals published elsewhere (Census, an ACFR), the years compared with them, and receipts. */
export interface Compared {
  checks: readonly CheckbookReconciliation[];
  sources?: readonly Source[];
}

type Coverage = CheckbookFile["coverage"];

/** What the file says about itself; its identity and year range come from the place's config. */
export interface CheckbookDescription {
  basis: string;
  agencyUnit?: CheckbookFile["agencyUnit"];
  coverage: Omit<Coverage, "firstYear" | "lastYear" | "latestCompleteYear" | "missingYears"> & {
    missingYears?: Coverage["missingYears"];
  };
  notes: string[];
}

export interface CheckbookRun<D> {
  place: CheckbookPlaceConfig;
  /** The category rules, checked before anything is read. */
  rules?: readonly CategoryRule[];
  /** The portal's crawl delay: every request is paced to it, and the run waits it out first. */
  crawlDelayMs?: number;
  /** What every year is built from, read once before the first (whole-place files, caches). */
  read?(ctx: FetchContext): Promise<D>;
  /** The fiscal years built, in order; firstYear to lastYear when left out. */
  years?: readonly number[];
  year(fiscalYear: number, data: D, ctx: FetchContext): Promise<BuiltYear> | BuiltYear;
  /** After the years: their comparisons with totals published elsewhere. */
  compare(
    years: readonly CheckbookYear[],
    data: D,
    ctx: FetchContext,
  ): Promise<Compared> | Compared;
  /** What the file says about itself, which may quote the years and their checks. */
  describe(
    years: readonly CheckbookYear[],
    data: D,
    checks: readonly CheckbookReconciliation[],
  ): CheckbookDescription;
  ledger?: LedgerOptions;
}

export function runCheckbookPlace<D>(
  run: CheckbookRun<D> & { read(ctx: FetchContext): Promise<D> },
  argv?: readonly string[],
): Promise<void>;
export function runCheckbookPlace(
  run: CheckbookRun<undefined>,
  argv?: readonly string[],
): Promise<void>;
export async function runCheckbookPlace(
  run: CheckbookRun<unknown>,
  argv: readonly string[] = process.argv,
): Promise<void> {
  const { place } = run;
  if (run.rules) checkRules(run.rules);
  const ctx = runOptions(place, argv);
  if (run.crawlDelayMs !== undefined) {
    ctx.transport = paced(run.crawlDelayMs);
    // Keep the crawl delay from any request made just before this run (robots.txt is read first).
    if (!ctx.offline) await sleep(run.crawlDelayMs);
  }
  // The manifest is kept after reading and after each year, so a failure later costs only what
  // is left to download.
  const data = run.read
    ? await run.read(ctx).finally(() => saveManifest(place, ctx.manifest))
    : undefined;

  const built: BuiltYear[] = [];
  for (const fy of run.years ?? yearRange(place.firstYear, place.lastYear)) {
    const b = await run.year(fy, data, ctx);
    await saveManifest(place, ctx.manifest);
    built.push(b);
    const log = b.log === undefined ? "" : ` ${b.log}`;
    console.log(`FY${fy}: $${b.year.total.toLocaleString("en-US")}${log}`);
  }
  const years = built.map((b) => b.year);
  const compared = await run.compare(years, data, ctx);
  const reconciliation = [...built.flatMap((b) => b.checks), ...compared.checks];
  const { coverage, ...about } = run.describe(years, data, reconciliation);

  const placeId = "placeId" in place ? place.placeId : place.fips;
  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId,
    state: "postal" in place ? place.postal : place.state,
    name: place.name,
    fiscalYearStartMonth: place.fiscalYearStartMonth,
    ...about,
    coverage: {
      firstYear: place.firstYear,
      lastYear: place.lastYear,
      latestCompleteYear: place.lastYear,
      missingYears: [],
      ...coverage,
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: built.map((b) => b.redaction) },
    reconciliation,
  };
  const sources = [...built.flatMap((b) => b.sources ?? []), ...(compared.sources ?? [])];
  await writeOutputs(place, file, sources, ctx.manifest, run.ledger);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${placeId}.json: ${years.length} years, ${failed.length} failed checks`,
  );
  printRuleTotals(years, argv);
}

/** firstYear to lastYear, both included. */
export const yearRange = (first: number, last: number): number[] =>
  Array.from({ length: last - first + 1 }, (_, i) => first + i);

/** "38-42": the fewest and most agencies in a year. */
export function agencyRange(years: readonly CheckbookYear[]): string {
  const counts = years.map((y) => y.byAgency.length);
  return `${Math.min(...counts)}-${Math.max(...counts)}`;
}
