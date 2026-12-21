// Assemble one fiscal year of a checkbook file from a state's summed rows: agencies, categories,
// payees and months, in whole dollars that add up to the year's total. Every state's run.ts ends
// here, so the shape, the rounding and the privacy buckets are the same for all of them.
import {
  CHECKBOOK_CATEGORIES,
  INDIVIDUALS_LABEL,
  type CheckbookCategory,
  type CheckbookReceipt,
  type CheckbookRedactionYear,
  type CheckbookYear,
} from "../../../schema/checkbook.ts";
import { apportion, centsToDollars } from "./apportion.ts";
import { fiscalYearLabel } from "./normalize.ts";
import { nameKey, slug } from "../../../shared/names.ts";
import type { PayeeTotals } from "./privacy.ts";
import { collectLedgerYear, type LedgerYear } from "./ledger.ts";
import { collectGrantRows } from "./grant-rows.ts";
import { getOrInsert, itemAt } from "../../../shared/must.ts";

export interface AgencyInput {
  /** The state's own agency label. */
  name: string;
  cents: number;
  count: number | null;
}

export interface CategoryInput {
  code: string;
  name: string;
  category: CheckbookCategory;
  rule: string;
  cents: number;
  /** The row's payee and agency label, from a run that maps categories row by row: the rows
   *  mapped to grants to organizations then feed data/checkbooks/grants/ (grant-rows.ts). */
  payee?: string;
  agency?: string;
}

export interface YearInput {
  fiscalYear: number;
  startMonth: number;
  /** Whose fiscal year the label names; "State" when omitted. */
  kind?: "State" | "City";
  complete: boolean;
  /** 1 for exact sources; otherwise the rounding step the source published (100000 = $0.1M). */
  precision: number;
  totalCents: number;
  paymentCount: number | null;
  agencies: readonly AgencyInput[];
  /** Readable, normalized agency name for a state label; labels with the same result combine. */
  agencyName: (raw: string) => string;
  categories: readonly CategoryInput[] | { note: string };
  payees: PayeeTotals | { note: string };
  monthly: readonly { month: string; cents: number }[] | { note: string };
  receipts: {
    total: CheckbookReceipt;
    byAgency: CheckbookReceipt;
    byCategory?: CheckbookReceipt;
    payees?: CheckbookReceipt;
    monthly?: CheckbookReceipt;
  };
  notes: string[];
}

/** Dollars for rows that must add up to `total`: exact sources are apportioned to the dollar;
 *  rounded sources keep their published values (the schema allows their rounding gap). */
function toDollars(cents: readonly number[], total: number, precision: number): number[] {
  return precision === 1 ? apportion(cents, total) : cents.map(centsToDollars);
}

function agencies(input: YearInput, total: number): CheckbookYear["byAgency"] {
  const groups = new Map<
    string,
    { name: string; originals: Map<string, number>; cents: number; count: number | null }
  >();
  for (const a of input.agencies) {
    const name = input.agencyName(a.name);
    const key = nameKey(name);
    const g = getOrInsert(groups, key, () => ({
      name,
      originals: new Map(),
      cents: 0,
      count: 0,
    }));
    g.cents += a.cents;
    g.originals.set(a.name, (g.originals.get(a.name) ?? 0) + a.cents);
    g.count = g.count === null || a.count === null ? null : g.count + a.count;
  }
  const list = [...groups.values()].sort(
    (a, b) => b.cents - a.cents || a.name.localeCompare(b.name),
  );
  const dollars = toDollars(
    list.map((g) => g.cents),
    total,
    input.precision,
  );
  const ids = new Set<string>();
  return list.map((g, i) => {
    let id = slug(g.name);
    while (ids.has(id)) id = `${id}-2`;
    ids.add(id);
    return {
      id,
      name: g.name,
      originalNames: [...g.originals.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n),
      amount: itemAt(dollars, i),
      paymentCount: g.count,
    };
  });
}

function categories(input: YearInput, total: number): CheckbookYear["byCategory"] {
  if (!Array.isArray(input.categories))
    return { kind: "not_reported", note: (input.categories as { note: string }).note };
  const all = input.categories as readonly CategoryInput[];
  const byCategory = CHECKBOOK_CATEGORIES.map((category) => {
    const rows = new Map<string, CategoryInput>();
    for (const c of all.filter((x) => x.category === category)) {
      const key = `${c.code}\u0000${c.name}\u0000${c.rule}`;
      const prev = rows.get(key);
      rows.set(key, prev ? { ...prev, cents: prev.cents + c.cents } : { ...c });
    }
    const list = [...rows.values()].sort(
      (a, b) => b.cents - a.cents || a.code.localeCompare(b.code),
    );
    return { category, list, cents: list.reduce((s, r) => s + r.cents, 0) };
  });
  const dollars = toDollars(
    byCategory.map((c) => c.cents),
    total,
    input.precision,
  );
  return byCategory.map((c, i) => {
    const inner =
      input.precision === 1
        ? apportion(
            c.list.map((r) => r.cents),
            dollars[i],
          )
        : null;
    return {
      category: c.category,
      amount: itemAt(dollars, i),
      // A rounded source's own categories are kept only when they add up to the shared one.
      stateCategories:
        inner === null && c.list.length > 1
          ? []
          : c.list.map((r, j) => ({
              code: r.code,
              name: r.name,
              amount: inner ? itemAt(inner, j) : itemAt(dollars, i),
              rule: r.rule,
            })),
    };
  });
}

function payees(input: YearInput, total: number): CheckbookYear["payees"] {
  if (!("rows" in input.payees)) return { kind: "not_reported", note: input.payees.note };
  const p = input.payees;
  const cents = [...p.rows.map((r) => r.cents), p.individualsCents, p.notItemizedCents];
  const rounded =
    input.precision === 1 ? apportion([...cents, p.otherCents], total) : cents.map(centsToDollars);
  const rows = p.rows.map((r, i) => ({
    rank: i + 1,
    name: r.name,
    originalNames: r.originalNames,
    kind: r.kind,
    amount: itemAt(rounded, i),
  }));
  const individuals = itemAt(rounded, p.rows.length);
  const notItemized = itemAt(rounded, p.rows.length + 1);
  const listed = rows.reduce((s, r) => s + r.amount, 0);
  return {
    rows,
    individuals: { label: INDIVIDUALS_LABEL, amount: individuals, payees: p.individualsCount },
    notItemized: { amount: notItemized, labels: p.notItemizedLabels },
    other: total - listed - individuals - notItemized,
    total,
  };
}

function monthly(input: YearInput, total: number): CheckbookYear["monthly"] {
  if (!Array.isArray(input.monthly))
    return { kind: "not_reported", note: (input.monthly as { note: string }).note };
  const months = [...(input.monthly as { month: string; cents: number }[])].sort((a, b) =>
    a.month.localeCompare(b.month),
  );
  const dollars = toDollars(
    months.map((m) => m.cents),
    total,
    input.precision,
  );
  return {
    kind: "value",
    months: months.map((m, i) => ({ month: m.month, amount: itemAt(dollars, i) })),
  };
}

/** sha256 of the empty string: no names withheld because no payee names were read. */
const EMPTY_DIGEST = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

/**
 * The payee ledger's view of the year (lib/ledger.ts): every listed organization in whole
 * dollars, the top rows exactly as the checkbook file has them, and who each agency paid.
 */
function ledgerYear(input: YearInput, year: CheckbookYear): LedgerYear | null {
  if (!("rows" in input.payees) || !("rows" in year.payees)) return null;
  const p = input.payees;
  const yp = year.payees;
  const top = new Map<string, number>();
  p.rows.forEach((r, i) => {
    if (r.key !== undefined) top.set(r.key, itemAt(yp.rows, i).amount);
  });
  const dollarsOf = (key: string, cents: number) => top.get(key) ?? centsToDollars(cents);
  // An agency label to the id the year's agency rows give it.
  const ids = new Map(year.byAgency.map((a) => [nameKey(a.name), a]));
  const agencies =
    p.ledger.byAgency === null
      ? null
      : [...p.ledger.byAgency.entries()].map(([label, a]) => {
          const row = ids.get(nameKey(input.agencyName(label)));
          return {
            id: row?.id ?? slug(input.agencyName(label)),
            name: row?.name ?? input.agencyName(label),
            payees: new Map([...a.payees].map(([k, c]) => [k, centsToDollars(c)])),
            individuals: centsToDollars(a.individualsCents),
            notItemized: centsToDollars(a.notItemizedCents),
            held: centsToDollars(a.heldCents),
            other: centsToDollars(a.otherCents),
          };
        });
  return {
    fiscalYear: year.fiscalYear,
    label: year.label,
    complete: year.complete,
    precision: year.precision,
    total: yp.total,
    rows: p.ledger.rows.map((r) => ({
      key: r.key,
      name: r.name,
      originalNames: r.originalNames,
      kind: r.kind,
      amount: dollarsOf(r.key, r.cents),
    })),
    individuals: yp.individuals.amount,
    individualsPayees: yp.individuals.payees,
    notItemized: yp.notItemized.amount,
    held: centsToDollars(p.ledger.heldCents),
    heldPayees: p.ledger.heldCount,
    personKeys: p.ledger.personKeys,
    agencies,
  };
}

/** The year's grant rows by payee, when the run gave payees with its categories. */
function collectGrants(input: YearInput): void {
  if (!Array.isArray(input.categories)) return;
  const all = input.categories as readonly CategoryInput[];
  if (!all.some((c) => c.payee !== undefined)) return;
  // A row without a payee (an account the source sums without payees) is counted as not named.
  const grants = all.filter((c) => c.category === "grants_to_organizations");
  collectGrantRows(
    input.fiscalYear,
    grants.map((c) => ({
      code: c.code,
      name: c.name,
      rule: c.rule,
      agency: input.agencyName(c.agency ?? "") || "Agency not recorded",
      payee: c.payee ?? "",
      cents: c.cents,
    })),
  );
}

export function assembleYear(input: YearInput): {
  year: CheckbookYear;
  redaction: CheckbookRedactionYear;
} {
  if ("rows" in input.payees && input.payees.totalCents !== input.totalCents)
    throw new Error(`FY${input.fiscalYear}: payees were built against another total`);
  const total =
    input.precision === 1
      ? centsToDollars(input.totalCents)
      : Math.round(input.totalCents / 100 / input.precision) * input.precision;
  const year: CheckbookYear = {
    fiscalYear: input.fiscalYear,
    label: fiscalYearLabel(input.fiscalYear, input.startMonth, input.kind),
    complete: input.complete,
    precision: input.precision,
    total,
    paymentCount: input.paymentCount,
    byAgency: agencies(input, total),
    byCategory: categories(input, total),
    payees: payees(input, total),
    monthly: monthly(input, total),
    receipts: input.receipts,
    notes: input.notes,
  };
  const p = "rows" in input.payees ? input.payees : null;
  const redaction: CheckbookRedactionYear = {
    fiscalYear: input.fiscalYear,
    byReason: (p?.redaction ?? []).map((r) => ({
      reason: r.reason,
      payees: r.payees,
      amount: centsToDollars(r.cents),
      ...(r.rules ? { rules: r.rules } : {}),
    })),
    namesDigest: p?.namesDigest ?? EMPTY_DIGEST,
  };
  const ledger = ledgerYear(input, year);
  if (ledger !== null) collectLedgerYear(ledger);
  collectGrants(input);
  return { year, redaction };
}
