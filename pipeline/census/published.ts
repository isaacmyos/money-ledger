// A compact copy of the Census published totals each record was reconciled against
// (data/census/published-lines.json). Raw files are not committed, so this lets the
// reconciliation test run on a fresh clone; when raw files are present the test also re-reads
// them and checks this extract against them.
import type { BuiltRecord, YearData } from "./build.ts";
import { LINES, type CensusScope } from "./mapping.ts";

export interface PublishedTotals {
  sourceId: string;
  /** The published lines used, by Table 1 line number or GS00 code. */
  lines: { generalRevenue: string[]; generalExpenditure: string[]; debtOutstanding: string[] };
  /** Thousands of dollars, as published. */
  generalRevenue: number | null;
  generalExpenditure: number | null;
  debtOutstanding: number | null;
}

/** year -> state FIPS -> scope -> totals */
export type PublishedExtract = Record<
  string,
  Record<string, Partial<Record<CensusScope, PublishedTotals>>>
>;

export function publishedExtractEntry(
  extract: PublishedExtract,
  data: YearData,
  fips: string,
  scope: CensusScope,
  totals: BuiltRecord["totals"],
): void {
  if (totals.generalRevenue === null && totals.generalExpenditure === null && totals.debt === null)
    return;
  const gs00 = data.year.summary.kind === "gs00";
  const code = (l: { table: number; gs00: string }) => (gs00 ? l.gs00 : `Line ${l.table}`);
  const byYear = (extract[String(data.year.year)] ??= {});
  const byState = (byYear[fips] ??= {});
  byState[scope] = {
    sourceId: data.summarySourceId(fips),
    lines: {
      generalRevenue: [code(LINES.generalRevenue)],
      generalExpenditure: [
        code(LINES.intergovernmentalExpenditure),
        code(LINES.directGeneralExpenditure),
      ],
      debtOutstanding: [code(LINES.debtOutstanding)],
    },
    generalRevenue: totals.generalRevenue,
    generalExpenditure: totals.generalExpenditure,
    debtOutstanding: totals.debt,
  };
}
