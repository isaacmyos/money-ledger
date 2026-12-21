// One payroll place, run the same way for every place:
//
//   npx tsx pipeline/payroll/<folder>/run.ts [--offline]
//
// A place's run.ts says only what is its own: what it downloads, how its rows become positions and
// pay (read.ts), what it is checked against, and what the file says about itself. This opens the
// fetch context, reads the place's files (saving the raw-file manifest even when reading fails),
// assembles the file from the place's years, checks and description, and writes
// data/payroll/<id>.json with its receipts, each only when it changed. --offline builds from the
// cached files only.
import type { PayrollReceipt, PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import type { YearResult } from "./aggregate.ts";
import { assemblePayroll, keepPageSource, writePayroll, type PlaceMeta } from "./assemble.ts";
import {
  payrollRunOptions,
  writeManifest,
  type PayrollFetchOptions,
  type PayrollPlace,
} from "./fetch.ts";

/** A place's file, before it is assembled. */
export interface PayrollBuild {
  meta: PlaceMeta;
  /** Oldest first; the latest is built with detail. */
  years: readonly YearResult[];
  /** Where a year's headcount and wages were read. */
  receipts: (y: YearResult) => { headcount: PayrollReceipt; wages: PayrollReceipt };
  reconciliation: PayrollReconciliation[];
  sources: Source[];
}

export interface PayrollRun<R> {
  place: PayrollPlace;
  /** Downloads the place's files, or finds them in the cache. */
  read(o: PayrollFetchOptions): Promise<R>;
  build(raw: R, o: PayrollFetchOptions): PayrollBuild | Promise<PayrollBuild>;
  /**
   * The publisher's page, when it is the first source: it keeps its first retrieval date, so a
   * rerun doesn't rewrite the receipts.
   */
  pageSourceId?: string;
}

export async function runPayrollPlace<R>(
  run: PayrollRun<R>,
  argv: readonly string[] = process.argv,
): Promise<void> {
  const { place } = run;
  const o = payrollRunOptions(place, argv);
  const raw = await run.read(o).finally(() => writeManifest(o, place));
  const { meta, years, receipts, reconciliation, sources } = await run.build(raw, o);
  const file = assemblePayroll(meta, years, receipts, reconciliation);
  if (run.pageSourceId !== undefined) keepPageSource(o.repoRoot, place, run.pageSourceId, sources);
  await writePayroll(o.repoRoot, place, file, sources);
  const failed = file.reconciliation.filter((r) => r.status === "fail").length;
  const jobs = file.latest.jobs.length === 0 ? "" : `, ${file.latest.jobs.length} job titles`;
  console.log(
    `Wrote data/payroll/${file.placeId}.json: ${file.years.length} years, ${file.latest.agencies.length} agencies${jobs}; ${file.reconciliation.length} checks, ${failed} failed`,
  );
}
