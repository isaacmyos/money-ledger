// The payee ledger, data/checkbooks/payees/<place id>.json (schema/checkbook-payees.ts): every
// organization a checkbook paid, year by year, and who each agency paid. assembleYear collects
// each year's view as the run goes (one run writes one place), and writeOutputs joins the years
// and writes the file beside the checkbook file. Nothing here reads a raw file: the rows are the
// ones the run already summed, so a run with --offline rebuilds the ledger from the cache.
//
// Privacy: rows are organizations confirmed by the same rules as the checkbook's top payees
// (privacy.ts). A name withheld as a person in any year is kept out of every year: its amounts
// join the held line, so a person is never listed by a year where their name slipped through.
import {
  AGENCY_PAYEE_YEARS,
  PAYEE_LEDGER_MAX_BYTES,
  PAYEE_LEDGER_SCHEMA_VERSION,
  THRESHOLD_STEPS,
  type PayeeLedgerFile,
} from "../../../schema/checkbook-payees.ts";
import type { CheckbookFile } from "../../../schema/checkbook.ts";
import { nameKey } from "../../../shared/names.ts";
import { entryOf, itemAt, addAt } from "../../../shared/must.ts";

/** One year of the ledger, in whole dollars, as assembleYear builds it. */
export interface LedgerYear {
  fiscalYear: number;
  label: string;
  complete: boolean;
  precision: number;
  total: number;
  /** Read once, in order: a collected year rebuilds each row as it is read. */
  rows: Iterable<LedgerRow>;
  individuals: number;
  individualsPayees: number | null;
  notItemized: number;
  held: number;
  heldPayees: number;
  /** Never written: keys withheld as people this year (emptied once collected). */
  personKeys: ReadonlySet<string>;
  /** Set by takeLedgerYears on the first year: hashes of every year's person keys. */
  personHashes?: ReadonlySet<number>;
  agencies:
    | {
        id: string;
        name: string;
        payees: Map<string, number>;
        individuals: number;
        notItemized: number;
        held: number;
        other: number;
      }[]
    | null;
}

export interface LedgerRow {
  key: string;
  /** The key years join by: nameKey of the name the year shows (the key, unless it differs). */
  joinKey?: string;
  name: string;
  originalNames: string[];
  kind: "organization" | "government";
  amount: number;
}

const collected = new Map<number, LedgerYear>();
/** Each key's name, kind and spellings, once for every year (the latest year collected leads): a
 *  large checkbook lists hundreds of thousands of payees a year, so the years keep only keys and
 *  amounts. */
const meta = new Map<string, Omit<LedgerRow, "key" | "amount"> & { plain?: string }>();
/** Every year's person keys, as 52-bit hashes: a large state withholds hundreds of thousands of
 *  people a year, and one set for all years is what the join needs. A collision can only hold an
 *  organization back, never list a person. */
const people = new Set<number>();

/** A 52-bit hash of a key (two 32-bit FNV-1a passes with different seeds). */
export function keyHash(key: string): number {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < key.length; i++) {
    const c = key.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x01000193 + 2) >>> 0;
  }
  return a * 0x100000 + (b & 0xfffff);
}

/** Called by assembleYear for every year with payees; a year assembled twice keeps the last. */
export function collectLedgerYear(y: LedgerYear): void {
  for (const k of y.personKeys) people.add(keyHash(k));
  // Only what the file needs is kept: keys and amounts by year, a few spellings once per key,
  // and no per-year person keys.
  const keys: string[] = [];
  const amounts: number[] = [];
  /** The year's own name, kept only where it reads as another key than the row's. */
  const shown = new Map<number, string>();
  for (const r of y.rows) {
    const own = nameKey(r.name) || r.key;
    if (own !== r.key) shown.set(keys.length, r.name);
    // Spellings of every year, the latest first, as the join reads them.
    const before = meta.get(r.key)?.originalNames ?? [];
    const originalNames = [...new Set([...r.originalNames.slice(0, 4), ...before])];
    const plain = own === r.key ? r.name : meta.get(r.key)?.plain;
    meta.set(r.key, { name: r.name, kind: r.kind, originalNames, ...(plain ? { plain } : {}) });
    keys.push(r.key);
    amounts.push(r.amount);
  }
  const rows: Iterable<LedgerRow> = {
    *[Symbol.iterator]() {
      for (let i = 0; i < keys.length; i++) {
        const { plain, ...m } = entryOf(meta, itemAt(keys, i));
        const name = shown.get(i);
        yield {
          ...m,
          key: itemAt(keys, i),
          amount: itemAt(amounts, i),
          name: name ?? plain ?? m.name,
          joinKey: name === undefined ? itemAt(keys, i) : nameKey(name) || itemAt(keys, i),
        };
      }
    },
  };
  collected.set(y.fiscalYear, { ...y, rows, personKeys: new Set() });
}

/** The years collected so far, ascending, with the person keys of all of them, and forgets them. */
export function takeLedgerYears(): LedgerYear[] {
  const out = [...collected.values()].sort((a, b) => a.fiscalYear - b.fiscalYear);
  const hashes = new Set(people);
  collected.clear();
  people.clear();
  // The years' rows still read `meta` through their iterators; a new run starts a new map.
  // The join reads person keys through `isPerson` on the first year.
  if (out[0] !== undefined) out[0] = { ...out[0], personHashes: hashes };
  return out;
}

/** Spellings worth keeping beside a name: those that differ by more than case and spacing. */
function otherSpellings(name: string, originals: readonly string[]): string[] {
  const key = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  const seen = new Set([key(name)]);
  const out: string[] = [];
  for (const o of originals) {
    const k = key(o);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(o.replace(/\s+/g, " ").trim());
    if (out.length === 3) break;
  }
  return out;
}

interface Joined {
  key: string;
  name: string;
  kind: "o" | "g";
  spellings: string[];
  amounts: number[];
  max: number;
}

/**
 * The ledger file for a checkbook, from the collected years; null when no year has payees. The
 * threshold is the lowest step whose file fits PAYEE_LEDGER_MAX_BYTES.
 */
export function buildLedgerFile(
  file: CheckbookFile,
  collectedYears: readonly LedgerYear[],
  options: { basisNote?: string; sourceThreshold?: number } = {},
): PayeeLedgerFile | null {
  const inFile = new Set(file.years.map((y) => y.fiscalYear));
  const years = collectedYears.filter((y) => inFile.has(y.fiscalYear));
  if (years.length === 0) return null;
  const n = years.length;
  // A key withheld as a person in any year is never listed.
  const hashes = new Set<number>(collectedYears[0]?.personHashes ?? []);
  for (const y of years) for (const k of y.personKeys) hashes.add(keyHash(k));
  const isPerson = (key: string) => hashes.has(keyHash(key));

  // Years join by the name a payee is shown with: two spellings the run shows as one name
  // ("FARGO CITY OF" and "CITY OF FARGO") are one row, and so are their agency pairs.
  const joined = new Map<string, Joined>();
  const joinKeys = years.map(() => new Map<string, string>());
  const heldExtra = new Array<number>(n).fill(0);
  const heldExtraPayees = new Array<number>(n).fill(0);
  years.forEach((y, i) => {
    for (const r of y.rows) {
      if (isPerson(r.key)) {
        addAt(heldExtra, i, r.amount);
        addAt(heldExtraPayees, i, 1);
        continue;
      }
      const jk = r.joinKey ?? (nameKey(r.name) || r.key);
      itemAt(joinKeys, i).set(r.key, jk);
      let j = joined.get(jk);
      if (j === undefined) {
        j = {
          key: jk,
          name: r.name,
          kind: "o",
          spellings: [],
          amounts: new Array<number>(n).fill(0),
          max: 0,
        };
        joined.set(r.key, j);
      }
      // The latest year's name and kind lead.
      j.name = r.name;
      j.kind = r.kind === "government" ? "g" : "o";
      j.spellings = [...new Set([...r.originalNames, ...j.spellings])];
      addAt(j.amounts, i, r.amount);
      j.max = Math.max(j.max, itemAt(j.amounts, i));
    }
  });
  let latest = -1;
  years.forEach((y, i) => {
    if (y.complete) latest = i;
  });
  const lead = latest < 0 ? n - 1 : latest;
  const sorted = [...joined.values()].sort(
    (a, b) =>
      itemAt(b.amounts, lead) - itemAt(a.amounts, lead) ||
      b.amounts.reduce((s, x) => s + x, 0) - a.amounts.reduce((s, x) => s + x, 0) ||
      a.key.localeCompare(b.key),
  );

  const withAgencies = years
    .filter((y) => y.agencies !== null && y.agencies.length > 0)
    .map((y) => y.fiscalYear);

  const build = (threshold: number, agencyYearCount: number): PayeeLedgerFile => {
    const agencyYears = withAgencies.slice(-agencyYearCount);
    const listed = sorted.filter((p) => p.max >= threshold && p.max > 0);
    const index = new Map(listed.map((p, i) => [p.key, i]));
    const below = new Array<number>(n).fill(0);
    const belowPayees = new Array<number>(n).fill(0);
    for (const p of sorted)
      if (!index.has(p.key))
        p.amounts.forEach((a, i) => {
          if (a === 0) return;
          addAt(below, i, a);
          addAt(belowPayees, i, 1);
        });
    const ledgerYears = years.map((y, i) => {
      const rows = listed.reduce((s, p) => s + itemAt(p.amounts, i), 0);
      const held = y.held + itemAt(heldExtra, i);
      const other = y.total - rows - y.individuals - y.notItemized - held - itemAt(below, i);
      return {
        fiscalYear: y.fiscalYear,
        label: y.label,
        complete: y.complete,
        precision: y.precision,
        total: y.total,
        listed: listed.filter((p) => p.amounts[i] !== 0).length,
        individuals: y.individuals,
        individualsPayees: y.individualsPayees,
        notItemized: y.notItemized,
        held,
        heldPayees: y.heldPayees + itemAt(heldExtraPayees, i),
        below: itemAt(below, i),
        belowPayees: itemAt(belowPayees, i),
        other,
      };
    });
    // Agencies: one row per id across the agency years, largest in the latest first.
    const agencies = new Map<string, PayeeLedgerFile["agencies"][number]>();
    for (const fy of agencyYears) {
      const yi = years.findIndex((x) => x.fiscalYear === fy);
      const y = itemAt(years, yi);
      for (const a of y.agencies ?? []) {
        const pairs: [number, number][] = [];
        let other = a.other;
        let held = a.held;
        const byPayee = new Map<number, number>();
        for (const [key, amount] of a.payees) {
          const jk = itemAt(joinKeys, yi).get(key);
          const i = jk === undefined ? undefined : index.get(jk);
          if (isPerson(key)) held += amount;
          else if (i === undefined) other += amount;
          else byPayee.set(i, (byPayee.get(i) ?? 0) + amount);
        }
        for (const [i, amount] of byPayee) if (amount !== 0) pairs.push([i, amount]);
        pairs.sort((p, q) => q[1] - p[1] || p[0] - q[0]);
        const total =
          pairs.reduce((s, p) => s + p[1], 0) + a.individuals + a.notItemized + held + other;
        const row = agencies.get(a.id) ?? { id: a.id, name: a.name, years: [] };
        row.name = a.name;
        const prior = row.years.find((x) => x.fiscalYear === fy);
        if (prior !== undefined) {
          // Two labels that read as one agency: their pairs are added together.
          const merged = new Map(prior.payees);
          for (const [i, v] of pairs) merged.set(i, (merged.get(i) ?? 0) + v);
          prior.payees = [...merged].sort((p, q) => q[1] - p[1] || p[0] - q[0]);
          prior.individuals += a.individuals;
          prior.notItemized += a.notItemized;
          prior.held += held;
          prior.other += other;
          prior.total += total;
        } else
          row.years.push({
            fiscalYear: fy,
            total,
            payees: pairs,
            individuals: a.individuals,
            notItemized: a.notItemized,
            held,
            other,
          });
        agencies.set(a.id, row);
      }
    }
    const lastAgencyYear = agencyYears.at(-1);
    const agencyTotal = (a: PayeeLedgerFile["agencies"][number]) =>
      a.years.find((x) => x.fiscalYear === lastAgencyYear)?.total ?? 0;
    const reason = thresholdReason(threshold, options.sourceThreshold ?? 0);
    return {
      schemaVersion: PAYEE_LEDGER_SCHEMA_VERSION,
      placeId: file.placeId,
      state: file.state,
      name: file.name,
      fiscalYearStartMonth: file.fiscalYearStartMonth,
      threshold: { dollars: Math.max(threshold, 0), reason },
      years: ledgerYears,
      payees: listed.map(
        (p) =>
          [p.name, p.kind, p.amounts, ...otherSpellings(p.name, p.spellings)] as [
            string,
            "o" | "g",
            number[],
            ...string[],
          ],
      ),
      agencyYears,
      agencies: [...agencies.values()].sort(
        (a, b) => agencyTotal(b) - agencyTotal(a) || a.id.localeCompare(b.id),
      ),
      notes: options.basisNote === undefined ? [] : [options.basisNote],
    };
  };

  return fitLedger(build(0, AGENCY_PAYEE_YEARS), options.sourceThreshold ?? 0);
}

function thresholdReason(threshold: number, source: number): string {
  return threshold === 0
    ? source > 0
      ? `Every organization in the source's payee list, which itself lists only payees paid $${source.toLocaleString("en-US")} or more in a year.`
      : "Every organization paid in any of these years."
    : `Organizations paid $${threshold.toLocaleString("en-US")} or more in at least one of these years; a lower threshold would make the list too large to serve. Smaller payees are one line per year.`;
}

/**
 * The same ledger with only the payees paid at least `threshold` in some year (the rest join each
 * year's `below` line, and each agency's `other`) and who-paid-whom for the latest
 * `agencyYearCount` years.
 */
export function restrictLedger(
  f: PayeeLedgerFile,
  threshold: number,
  agencyYearCount: number,
  sourceThreshold = 0,
): PayeeLedgerFile {
  const keep = f.payees.map((r) => Math.max(...r[2]) >= threshold);
  const index = new Map<number, number>();
  f.payees.forEach((_, i) => {
    if (keep[i]) index.set(i, index.size);
  });
  const years = f.years.map((y, k) => {
    let below = y.below;
    let belowPayees = y.belowPayees;
    let listed = 0;
    f.payees.forEach((r, i) => {
      const a = itemAt(r[2], k);
      if (a === 0) return;
      if (keep[i]) listed++;
      else {
        below += a;
        belowPayees++;
      }
    });
    return { ...y, listed, below, belowPayees };
  });
  const agencyYears = f.agencyYears.slice(-agencyYearCount);
  const last = agencyYears.at(-1);
  const agencies = f.agencies
    .map((a) => ({
      ...a,
      years: a.years
        .filter((y) => agencyYears.includes(y.fiscalYear))
        .map((y) => {
          let other = y.other;
          const payees: [number, number][] = [];
          for (const [i, v] of y.payees) {
            const j = index.get(i);
            if (j === undefined) other += v;
            else payees.push([j, v]);
          }
          return { ...y, payees, other };
        }),
    }))
    .filter((a) => a.years.length > 0);
  const total = (a: (typeof agencies)[number]) =>
    a.years.find((y) => y.fiscalYear === last)?.total ?? 0;
  return {
    ...f,
    threshold: { dollars: threshold, reason: thresholdReason(threshold, sourceThreshold) },
    years,
    payees: f.payees.filter((_, i) => keep[i]),
    agencyYears,
    agencies: agencies.sort((a, b) => total(b) - total(a) || a.id.localeCompare(b.id)),
  };
}

/**
 * The ledger within PAYEE_LEDGER_MAX_BYTES: every payee first; a file too large keeps
 * who-paid-whom for the latest year only, then raises the threshold step by step.
 */
export function fitLedger(f: PayeeLedgerFile, sourceThreshold = 0): PayeeLedgerFile {
  let out = f;
  for (const t of THRESHOLD_STEPS) {
    if (t < f.threshold.dollars || (t > 0 && t < sourceThreshold)) continue;
    for (const n of new Set([AGENCY_PAYEE_YEARS, 1])) {
      out = restrictLedger(f, t, Math.min(n, f.agencyYears.length), sourceThreshold);
      if (ledgerText(out).length <= PAYEE_LEDGER_MAX_BYTES) return out;
    }
  }
  return out;
}

/**
 * The file's text: one payee, and one agency year, to a line, so a rerun's diff reads by payee
 * and the file stays compact. Prettier skips the folder (.prettierignore).
 */
export function ledgerText(f: PayeeLedgerFile): string {
  const head = { ...f, payees: [], agencies: [] } as Record<string, unknown>;
  const lines = (xs: readonly unknown[]) =>
    xs.length === 0 ? "[]" : `[\n${xs.map((x) => JSON.stringify(x)).join(",\n")}\n]`;
  const top = JSON.stringify(head, null, 1)
    .replace('"payees": []', `"payees": ${lines(f.payees)}`)
    .replace('"agencies": []', `"agencies": ${lines(f.agencies)}`);
  return `${top}\n`;
}
