// Reconcile records against Census's per-year published state tables and the unit files' state
// rows. Shared by the pipeline run and the raw-file tests.
import {
  TOTAL_LINE,
  WORKFORCE_FUNCTION_INFO,
  WORKFORCE_FUNCTIONS,
  type WorkforceRecord,
} from "../../schema/workforce.ts";
import {
  knownRevision,
  lineValues,
  PAYROLL_ROUNDING,
  publishedProblems,
  totalsValues,
} from "./checks.ts";
import type { PublishedScope } from "./config.ts";
import type { PublishedLine } from "./figures.ts";
import { STATE_ROW_MISMATCH_YEARS, type PublishedRevision } from "./known.ts";
import type { PublishedTableLines } from "./published.ts";
import type { UnitLine } from "./units.ts";

export interface TableReconciliation {
  problems: string[];
  /** Known revisions the table showed, with the record each belongs to. */
  revisions: { record: WorkforceRecord; revision: PublishedRevision }[];
  /** Lines compared (totals and functions). */
  compared: number;
  /** The table's total line, by scope and state FIPS. */
  totals: Map<PublishedScope, Map<string, PublishedLine>>;
}

export function reconcileTable(
  year: number,
  keyedBy: "item" | "label",
  table: PublishedTableLines,
  recordOf: (scope: PublishedScope, fips: string) => WorkforceRecord | undefined,
): TableReconciliation {
  const out: TableReconciliation = { problems: [], revisions: [], compared: 0, totals: new Map() };
  for (const [key, lines] of table) {
    const [scope, fips] = key.split(" ") as [PublishedScope, string];
    const record = recordOf(scope, fips);
    const where = `${year} ${key}`;
    if (!record) {
      out.problems.push(`${where}: no record`);
      continue;
    }
    const total = lines.get(keyedBy === "item" ? TOTAL_LINE.item : TOTAL_LINE.label);
    if (!total) {
      out.problems.push(`${where}: no total line`);
      continue;
    }
    if (record.byFunction.kind === "not_applicable") {
      if (total.totalEmployees !== 0)
        out.problems.push(`${where}: Census publishes employees for a not-applicable record`);
      continue;
    }
    if (record.byFunction.kind !== "value") {
      out.problems.push(`${where}: the record has no function lines`);
      continue;
    }
    const accept =
      (line: PublishedRevision["line"]) =>
      (field: keyof PublishedLine, ours: number | null, published: number) => {
        const revision =
          ours === null
            ? undefined
            : knownRevision({ year, fips, scope, line, field, ours, published });
        if (revision) out.revisions.push({ record, revision });
        return revision !== undefined;
      };
    out.problems.push(
      ...publishedProblems(where, totalsValues(record.totals), total, { accept: accept("totals") }),
    );
    for (const f of WORKFORCE_FUNCTIONS) {
      const info = WORKFORCE_FUNCTION_INFO[f];
      const line = lines.get(keyedBy === "item" ? info.item : info.label);
      if (!line) out.problems.push(`${where}: no ${info.label} line`);
      else
        out.problems.push(
          ...publishedProblems(`${where} ${f}`, lineValues(record.byFunction.lines[f]), line, {
            accept: accept(f),
          }),
        );
      out.compared++;
    }
    const totals = out.totals.get(scope) ?? new Map<string, PublishedLine>();
    totals.set(fips, total);
    out.totals.set(scope, totals);
    out.compared++;
  }
  return out;
}

/**
 * A state government's row in the unit files against its record (from the published table):
 * employees exactly, payroll within rounding. Full-time equivalents aren't compared: Census
 * estimates the published total separately. Years in STATE_ROW_MISMATCH_YEARS are skipped.
 */
export function stateRowProblems(
  where: string,
  year: number,
  own: UnitLine,
  record: WorkforceRecord,
): string[] {
  if (STATE_ROW_MISMATCH_YEARS.includes(year)) return [];
  return publishedProblems(
    where,
    totalsValues(record.totals),
    {
      fullTimeEmployees: own.fullTimeEmployees,
      fullTimeMarchPayroll: own.fullTimeMarchPayroll,
      partTimeEmployees: own.partTimeEmployees,
      partTimeMarchPayroll: own.partTimeMarchPayroll,
    },
    {
      tolerance: { fullTimeMarchPayroll: PAYROLL_ROUNDING, partTimeMarchPayroll: PAYROLL_ROUNDING },
    },
  );
}
