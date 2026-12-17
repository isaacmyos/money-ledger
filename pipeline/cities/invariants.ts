// Rules every city place file must meet. The run fails on any problem, and the tests check the
// committed files with the same rules.
import {
  FUNCTION_SERVICE,
  REVENUE_SOURCES,
  SERVICES,
  SPENDING_FUNCTIONS,
  type Amount,
  type PlaceFile,
} from "../../schema/types.ts";
import { isMissingNote } from "../../shared/missing.ts";
import { REVENUE_FIELDS, SPENDING_FIELDS, type CityField } from "./mapping.ts";

function parts<K extends string>(
  label: string,
  total: Amount,
  amounts: Record<K, Amount>,
  keys: readonly K[],
  fields: Record<K, CityField>,
  notApplicableAllowed: (key: K) => boolean,
  noteOf: (key: K) => string | undefined,
  totalNote: string | undefined,
): string[] {
  const problems: string[] = [];
  // A year Census has no record for: the total and every part it covers are not reported.
  if (total.kind === "not_reported" && isMissingNote(totalNote)) {
    for (const key of keys) {
      const want = fields[key].outsideBasis ? "outside_basis" : "not_reported";
      if (amounts[key].kind !== want) problems.push(`${label}.${key} is ${amounts[key].kind}`);
      if (want === "not_reported" && !isMissingNote(noteOf(key)))
        problems.push(`${label}.${key} is not_reported without a reason`);
    }
    return problems;
  }
  if (total.kind !== "value") return [`${label} total is ${total.kind}`];
  let sum = 0;
  for (const key of keys) {
    const a = amounts[key];
    const outside = fields[key].outsideBasis;
    if (outside !== (a.kind === "outside_basis")) problems.push(`${label}.${key} is ${a.kind}`);
    // Not reported only by the missing-value rule, which says why on the receipt.
    if (a.kind === "not_reported" && !isMissingNote(noteOf(key)))
      problems.push(`${label}.${key} is not_reported without a reason`);
    if (a.kind === "not_applicable" && !notApplicableAllowed(key))
      problems.push(`${label}.${key} is not_applicable for a service the city runs`);
    if (a.kind === "value") {
      if (!Number.isSafeInteger(a.amount)) problems.push(`${label}.${key} is not whole dollars`);
      sum += a.amount;
    }
  }
  if (sum !== total.amount) problems.push(`${label} parts sum to ${sum}, total is ${total.amount}`);
  return problems;
}

export function checkCityFile(file: PlaceFile): string[] {
  const where = `${file.place.id} ${file.place.name}`;
  const problems: string[] = [];
  const resp = file.responsibilities;
  if (file.place.kind !== "city") problems.push("kind is not city");
  if (!resp || resp.placeId !== file.place.id) problems.push("responsibilities are missing");
  if (file.records.length === 0) problems.push("has no records");
  // One record per survey year, oldest first: each survey year is a different fiscal year.
  file.records.forEach((r, i) => {
    const before = file.records[i - 1];
    if (before && before.fiscalYear >= r.fiscalYear)
      problems.push(`records are not in fiscal-year order at ${r.fiscalYear}`);
  });
  for (const service of SERVICES) {
    if (!resp) break;
    const known = resp.services[service] !== "unknown";
    if (known !== (resp.receipts[service] !== null))
      problems.push(`${service}: a receipt is required exactly when the status is known`);
  }
  for (const r of file.records) {
    const own: string[] = [];
    if (r.scope !== "city_government" || r.basis !== "census_general") own.push("scope or basis");
    if (r.placeId !== file.place.id) own.push("placeId");
    if (!file.place.population[String(r.fiscalYear)]) own.push(`no ${r.fiscalYear} population`);
    own.push(
      ...parts(
        "revenue",
        r.revenue.total,
        r.revenue.bySource,
        REVENUE_SOURCES,
        REVENUE_FIELDS,
        () => false,
        (k) => r.receipts[`revenue.bySource.${k}`]?.note,
        r.receipts["revenue.total"]?.note,
      ),
      ...parts(
        "spending",
        r.spending.total,
        r.spending.byFunction,
        SPENDING_FUNCTIONS,
        SPENDING_FIELDS,
        (key) => {
          const service = FUNCTION_SERVICE[key];
          return service !== undefined && resp?.services[service] !== "direct";
        },
        (k) => r.receipts[`spending.byFunction.${k}`]?.note,
        r.receipts["spending.total"]?.note,
      ),
    );
    const debt = r.debtOutstanding.kind;
    if (
      debt !== "value" &&
      !(debt === "not_reported" && isMissingNote(r.receipts.debtOutstanding?.note))
    )
      own.push(`debt is ${debt}`);
    const paths = [
      "revenue.total",
      "spending.total",
      "debtOutstanding",
      "population",
      ...REVENUE_SOURCES.map((k) => `revenue.bySource.${k}`),
      ...SPENDING_FUNCTIONS.map((k) => `spending.byFunction.${k}`),
    ];
    for (const p of paths) if (!r.receipts[p]) own.push(`missing receipt for ${p}`);
    problems.push(...own.map((p) => `fiscal ${r.fiscalYear}: ${p}`));
  }
  return problems.map((p) => `${where}: ${p}`);
}
