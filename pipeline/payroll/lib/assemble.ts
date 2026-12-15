// Put a place's years together into the file schema/payroll.ts describes, check it, and write
// data/payroll/<placeId>.json and data/sources/payroll-<code>.json. Nothing is written unless the
// file validates, so a failed check never lands in data/.
import { join } from "node:path";
import {
  MIN_GROUP,
  PAYROLL_SCHEMA_VERSION,
  SALARY_BINS,
  TENURE_BINS,
  validatePayrollFile,
  type PayrollFile,
  type PayrollGapTopic,
  type PayrollReconciliation,
  type PayrollYear,
  type PayrollReceipt,
} from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import { validateSources } from "../../../schema/validate.ts";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { uniqueIds, type YearResult } from "./aggregate.ts";
import type { YearBasis } from "./types.ts";

export const SUPPRESSION_NOTE = `Job titles, divisions and agencies with fewer than ${MIN_GROUP} people are never listed by name: they are counted together as "Other". No employee's name or ID is stored or shown; every figure is a total, an average or a count of people.`;

export interface PlaceMeta {
  placeId: string;
  name: string;
  kind: "state" | "city";
  publisher: string;
  yearBasis: YearBasis;
  definitions: PayrollFile["definitions"];
  coverage: PayrollFile["coverage"];
  gaps: { topic: PayrollGapTopic; text: string }[];
  aspepBand: PayrollFile["aspepBand"];
  notes: string[];
}

/** A year's summary in the file's shape; agency ids follow the latest year's where codes match. */
export function yearRecord(
  y: YearResult,
  idForKey: ReadonlyMap<string, string>,
  receipts: { headcount: PayrollReceipt; wages: PayrollReceipt },
): PayrollYear {
  // Agencies that still exist keep the latest year's id; others get their own, unique in the year.
  const taken = new Set(y.agencies.map((a) => idForKey.get(a.key)).filter((x) => x !== undefined));
  const own = uniqueIds(y.agencies.map((a) => a.name));
  const ids = y.agencies.map((a, i) => {
    const latest = idForKey.get(a.key);
    if (latest !== undefined) return latest;
    let id = own[i]!;
    for (let k = 2; taken.has(id); k++) id = `${own[i]}-${k}`;
    taken.add(id);
    return id;
  });
  return {
    year: y.period.year,
    label: y.period.label,
    periodStart: y.period.periodStart,
    periodEnd: y.period.periodEnd,
    headcountDate: y.headcountDate,
    headcount: y.headcount,
    fte: y.fte,
    peoplePaid: y.peoplePaid,
    wages: y.wages,
    fullTimeSalary: y.fullTimeSalary,
    medianWagesPaid: y.medianWagesPaid,
    paid100k: y.paid100k,
    paid150k: y.paid150k,
    schedule: y.schedule,
    temporary: y.temporary,
    agencies: y.agencies.map((a, i) => ({
      id: ids[i]!,
      name: a.name,
      n: a.n,
      wages: a.wages,
      overtime: a.overtime,
      medianSalary: a.medianSalary,
    })),
    otherAgencies: y.otherAgencies,
    receipts,
  };
}

export function assemblePayroll(
  meta: PlaceMeta,
  years: readonly YearResult[],
  receipts: (y: YearResult) => { headcount: PayrollReceipt; wages: PayrollReceipt },
  reconciliation: PayrollReconciliation[],
): PayrollFile {
  const last = years.at(-1);
  if (last?.detail == null) throw new Error("The latest year must be built with detail");
  const d = last.detail;
  const idForKey = new Map(d.agencies.map((a) => [a.key, a.id]));
  return {
    schemaVersion: PAYROLL_SCHEMA_VERSION,
    placeId: meta.placeId,
    name: meta.name,
    kind: meta.kind,
    publisher: meta.publisher,
    yearBasis: meta.yearBasis,
    bins: { salary: [...SALARY_BINS], tenure: [...TENURE_BINS] },
    definitions: meta.definitions,
    coverage: meta.coverage,
    gaps: meta.gaps,
    suppression: { minimum: MIN_GROUP, note: SUPPRESSION_NOTE },
    aspepBand: meta.aspepBand,
    years: years.map((y) => yearRecord(y, idForKey, receipts(y))),
    latest: {
      year: last.period.year,
      place: { ...d.place, name: meta.name },
      agencies: d.agencies.map(({ key: _key, ...a }) => a),
      otherAgencies: d.otherAgencies,
      jobs: d.jobs,
      otherJobs: d.otherJobs,
    },
    reconciliation,
    notes: meta.notes,
  };
}

export async function writePayroll(
  repoRoot: string,
  code: string,
  file: PayrollFile,
  sources: Source[],
): Promise<void> {
  for (const r of file.reconciliation.filter((c) => c.status === "fail"))
    console.error(`FAILED ${r.check} ${r.year}: ours ${r.ours}, theirs ${r.theirs}. ${r.note}`);
  const valid = validatePayrollFile(file, `payroll ${code}`);
  const sorted = validateSources(
    [...sources].sort((a, b) => a.id.localeCompare(b.id)),
    `payroll-${code} sources`,
  );
  await writeJsonIfChanged(join(repoRoot, "data", "payroll", `${valid.placeId}.json`), valid);
  await writeJsonIfChanged(join(repoRoot, "data", "sources", `payroll-${code}.json`), sorted);
}
