// Rules every Census record must meet, used by the run (the build fails) and by the tests.
import {
  REVENUE_SOURCES,
  SPENDING_FUNCTIONS,
  type Amount,
  type FinanceRecord,
} from "../../schema/types.ts";
import {
  fieldTreatment,
  MAPPING_ID,
  REVENUE_MAPPING,
  SPENDING_MAPPING,
  type CensusScope,
  type FieldMapping,
} from "./mapping.ts";
import { isMissingNote } from "../../shared/missing.ts";
import { must } from "../../shared/must.ts";

function partsProblems(
  label: string,
  total: Amount,
  parts: [string, Amount][],
  mapping: Record<string, FieldMapping>,
  scope: CensusScope,
  noteOf: (key: string) => string | undefined,
): string[] {
  const problems: string[] = [];
  // Not reported inside a reported total only by the missing-value rule, which says why.
  const ruled = (key: string, amount: Amount) =>
    amount.kind === "not_reported" && isMissingNote(noteOf(key));
  for (const [key, amount] of parts) {
    const m = must(mapping[key], `mapping[${key}]`);
    const treatment = fieldTreatment(m, scope);
    // Records without a total (DC's state government, or no Census figures) are uniform.
    if (total.kind === "value") {
      if (treatment !== "in_basis" && amount.kind !== treatment) {
        problems.push(`${label}.${key} should be ${treatment}`);
      }
      if (treatment === "in_basis" && amount.kind !== "value" && !ruled(key, amount)) {
        problems.push(`${label}.${key} is ${amount.kind} but is part of the basis`);
      }
    } else if (amount.kind !== total.kind) {
      problems.push(`${label}.${key} is ${amount.kind} but the total is ${total.kind}`);
    }
    if (amount.kind === "value" && !Number.isSafeInteger(amount.amount)) {
      problems.push(`${label}.${key} is not whole dollars`);
    }
  }
  if (total.kind === "value") {
    const sum = parts.reduce((s, [, a]) => s + (a.kind === "value" ? a.amount : 0), 0);
    if (sum !== total.amount)
      problems.push(`${label} parts sum to ${sum}, total is ${total.amount}`);
    const unreported = parts.filter(([k, a]) => a.kind === "not_reported" && !ruled(k, a));
    const keys = unreported.map(([k]) => k);
    if (keys.length > 0)
      problems.push(`${label} has a total but unreported parts: ${keys.join(",")}`);
  }
  return problems;
}

export function checkRecordInvariants(record: FinanceRecord): string[] {
  const where = `${record.fiscalYear} ${record.placeId} ${record.scope}`;
  if (record.scope !== "state_government" && record.scope !== "state_and_local") {
    return [`${where}: unexpected scope`];
  }
  const problems = [
    ...partsProblems(
      "revenue",
      record.revenue.total,
      REVENUE_SOURCES.map((k) => [k, record.revenue.bySource[k]]),
      REVENUE_MAPPING,
      record.scope,
      (k) => record.receipts[`revenue.bySource.${k}`]?.note,
    ),
    ...partsProblems(
      "spending",
      record.spending.total,
      SPENDING_FUNCTIONS.map((k) => [k, record.spending.byFunction[k]]),
      SPENDING_MAPPING,
      record.scope,
      (k) => record.receipts[`spending.byFunction.${k}`]?.note,
    ),
  ];
  if (record.basis !== "census_general") problems.push("basis must be census_general");
  if (!record.receipts.population) problems.push("missing receipt for population");
  for (const [path, ref] of Object.entries(record.receipts)) {
    if (ref.mapping !== undefined && ref.mapping !== MAPPING_ID) {
      problems.push(`receipt ${path} points to unknown mapping ${ref.mapping}`);
    }
    if (ref.items.length === 0 && ref.mapping === undefined)
      problems.push(`receipt ${path} is empty`);
  }
  if (record.revenue.total.kind === "value") {
    for (const path of ["revenue.total", "spending.total", "debtOutstanding"]) {
      if (!record.receipts[path]) problems.push(`missing receipt for ${path}`);
    }
    for (const k of REVENUE_SOURCES) {
      if (!record.receipts[`revenue.bySource.${k}`])
        problems.push(`missing receipt for revenue.bySource.${k}`);
    }
    for (const k of SPENDING_FUNCTIONS) {
      if (!record.receipts[`spending.byFunction.${k}`])
        problems.push(`missing receipt for spending.byFunction.${k}`);
    }
  }
  return problems.map((p) => `${where}: ${p}`);
}
