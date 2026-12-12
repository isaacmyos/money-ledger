// Rules every Census record must meet, used by the run (the build fails) and by the tests.
import {
  REVENUE_SOURCES,
  SPENDING_FUNCTIONS,
  type Amount,
  type FinanceRecord,
} from "../../schema/types.ts";
import {
  REVENUE_MAPPING,
  SPENDING_MAPPING,
  type CensusScope,
  type FieldMapping,
} from "./mapping.ts";

function partsProblems(
  label: string,
  total: Amount,
  parts: [string, Amount][],
  mapping: Record<string, FieldMapping>,
  scope: CensusScope,
): string[] {
  const problems: string[] = [];
  for (const [key, amount] of parts) {
    const m = mapping[key]!;
    const structurallyAbsent = m.outsideBasis || (m.notApplicableIn ?? []).includes(scope);
    if (structurallyAbsent && amount.kind !== "not_applicable" && total.kind !== "not_reported") {
      problems.push(`${label}.${key} should be not_applicable`);
    }
    if (amount.kind === "value" && !Number.isSafeInteger(amount.amount)) {
      problems.push(`${label}.${key} is not whole dollars`);
    }
  }
  if (total.kind === "value") {
    const sum = parts.reduce((s, [, a]) => s + (a.kind === "value" ? a.amount : 0), 0);
    if (sum !== total.amount)
      problems.push(`${label} parts sum to ${sum}, total is ${total.amount}`);
    const unreported = parts.filter(([, a]) => a.kind === "not_reported").map(([k]) => k);
    if (unreported.length > 0)
      problems.push(`${label} has a total but unreported parts: ${unreported}`);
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
    ),
    ...partsProblems(
      "spending",
      record.spending.total,
      SPENDING_FUNCTIONS.map((k) => [k, record.spending.byFunction[k]]),
      SPENDING_MAPPING,
      record.scope,
    ),
  ];
  if (record.basis !== "census_general") problems.push("basis must be census_general");
  if (record.revenue.total.kind === "value") {
    for (const path of ["revenue.total", "spending.total", "debtOutstanding", "population"]) {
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
