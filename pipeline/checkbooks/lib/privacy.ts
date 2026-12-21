// The privacy rules, in one place:
// 1. People are never named. A payee is counted among "Payments to individuals (names not shown)" when the state's own data
//    marks it as a person, when the state withheld the name, or when the name reads as a person's.
// 2. Organizations can be named as recorded payees, but only on positive evidence: a legal form or
//    institutional word in the name, the state's own entity type, or a reviewed list per state.
//    A top payee without that evidence is held back and logged ("unverified_name_held").
// 3. No salaries of individuals: payroll is not a checkbook payment, and any payment to a person,
//    whatever its category, is only ever part of the individuals total.
// 4. Every withheld payee is counted in the year's redaction log, by reason and rule.
import { createHash } from "node:crypto";
import type { RedactionReason } from "../../../schema/checkbook.ts";
import { classifyName, looksGovernmental } from "./person.ts";
import { nameKey } from "../../../shared/names.ts";
import { firstOf, getOrInsert } from "../../../shared/must.ts";

export interface PrivacyConfig {
  /** Names the state uses in place of a withheld payee ("Undisclosed"). Compared by nameKey. */
  redactedLabels: readonly string[];
  /** Bulk lines recorded without a payee ("Payments from Agency Sub-systems"). */
  bulkLabels: readonly string[];
  /** The state's entity type marks a person (e.g. "Individual - Sole Proprietor"). */
  isIndividualType: (stateType: string) => boolean;
  /** The state's entity type marks an organization (e.g. "Corporation", "Governmental"). */
  isOrganizationType: (stateType: string) => boolean;
  /** The state's entity type marks a government. */
  isGovernmentType: (stateType: string) => boolean;
  /** Reviewed organization names (nameKey form) that carry no evidence in their words. */
  knownOrganizations: ReadonlySet<string>;
  /** Reviewed government payees (nameKey form) whose names carry no evidence. */
  knownGovernments?: ReadonlySet<string>;
  /** Strip state-specific noise from a raw name (codes, padding) before anything else. */
  cleanName?: (raw: string) => string;
}

export interface PayeeInput {
  /** The payee name as the state records it. */
  name: string;
  /** Whole cents (or whole dollars × 100 for sources published in dollars). */
  cents: number;
  /** The state's entity type for this payee, when it records one. */
  stateType?: string | null;
  /**
   * The agency that paid, as the state labels it (the same label the run passes to assembleYear's
   * agencies): rows with one give the payee ledger its agency × payee totals.
   */
  agency?: string;
}

/** One payee in the payee ledger (data/checkbooks/payees/): an organization, by name. */
export interface LedgerCandidate {
  key: string;
  name: string;
  originalNames: string[];
  kind: "organization" | "government";
  cents: number;
}

/** What one agency paid, by payee key and by bucket, for the payee ledger. */
export interface AgencyPayeeCents {
  /** Listed organizations: payee key → cents. */
  payees: Map<string, number>;
  individualsCents: number;
  notItemizedCents: number;
  /** Payees held back as not confirmed organizations. */
  heldCents: number;
  /** Organizations the year's payee totals don't list (a source that publishes agency pairs
   *  below its payee threshold). */
  otherCents: number;
}

/**
 * The payee ledger's view of the same year: every verified organization (not only the top
 * rows), the payees held back as unverified, and, where the run gave agencies, who paid whom.
 * Privacy is the same: people are only ever in `individualsCents`.
 */
export interface PayeeLedgerCents {
  rows: LedgerCandidate[];
  heldCents: number;
  heldCount: number;
  /** Keys withheld as people this year: the ledger keeps a key out in every year if it is one
   *  in any. Never written to a file. */
  personKeys: ReadonlySet<string>;
  /** By the state's agency label; null when the run gave no agencies. */
  byAgency: Map<string, AgencyPayeeCents> | null;
}

export type PayeeClass =
  | { bucket: "individual"; reason: RedactionReason; rule: string }
  | { bucket: "not_itemized"; label: string }
  | { bucket: "candidate"; kind: "organization" | "government"; verified: boolean; rule: string };

/** Decide what one payee is. A key with any person signal on any record is a person. */
export function classifyPayee(
  name: string,
  stateTypes: readonly string[],
  config: PrivacyConfig,
): PayeeClass {
  const key = nameKey(name);
  if (key === "" || config.redactedLabels.some((l) => nameKey(l) === key))
    return { bucket: "individual", reason: "state_redacted", rule: "state_label" };
  if (stateTypes.some((t) => config.isIndividualType(t)))
    return { bucket: "individual", reason: "state_flag_individual", rule: "state_type" };
  const bulk = config.bulkLabels.find((l) => nameKey(l) === key);
  if (bulk !== undefined) return { bucket: "not_itemized", label: bulk };
  const verdict = classifyName(name);
  // A name the state's own records mark as a government is not a person by a guessed given name
  // or initial ("LONG TERM CARE OMBUDSMAN"); an estate or honorific still is.
  const governmentByList =
    (config.knownGovernments?.has(key) ?? false) &&
    (verdict.rule === "given_name" || verdict.rule === "initial");
  if (verdict.kind === "person" && !governmentByList)
    return { bucket: "individual", reason: "person_like_name", rule: verdict.rule };
  const reviewed =
    config.knownOrganizations.has(key) || (config.knownGovernments?.has(key) ?? false);
  // A reviewed organization is an organization by its review, not by the words in its name.
  const government =
    stateTypes.some((t) => config.isGovernmentType(t)) ||
    (config.knownGovernments?.has(key) ?? false) ||
    (!config.knownOrganizations.has(key) &&
      verdict.kind === "organization" &&
      looksGovernmental(name));
  const verified =
    verdict.kind === "organization" ||
    reviewed ||
    stateTypes.some((t) => config.isOrganizationType(t) || config.isGovernmentType(t));
  return {
    bucket: "candidate",
    kind: government ? "government" : "organization",
    verified,
    rule: reviewed ? "reviewed_list" : verdict.rule,
  };
}

export interface PayeeTotals {
  rows: {
    /** The grouping key (nameKey of the cleaned name): never written to a file. */
    key?: string;
    name: string;
    originalNames: string[];
    kind: "organization" | "government";
    cents: number;
  }[];
  individualsCents: number;
  individualsCount: number;
  notItemizedCents: number;
  notItemizedLabels: string[];
  otherCents: number;
  totalCents: number;
  redaction: {
    reason: RedactionReason;
    payees: number;
    cents: number;
    rules?: Record<string, number>;
  }[];
  namesDigest: string;
  /** Names held back as unverified: printed by `run.ts --review` for a person to check, and never
   *  written to any file. */
  heldForReview: { name: string; cents: number }[];
  /** Every organization and the agency pairs, for the payee ledger (lib/ledger.ts). */
  ledger: PayeeLedgerCents;
}

interface Group {
  key: string;
  spellings: Map<string, number>;
  types: Set<string>;
  cents: number;
}

/** Spellings with the most dollars first; that one names the row. */
function spellingsByAmount(g: Group): string[] {
  return [...g.spellings.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([s]) => s);
}

/** What each agency paid each payee: buildPayees's `pairs`, summed row by row. */
export class AgencyPayeeSums {
  readonly #sums = new Map<string, { name: string; cents: number; agency: string }>();

  add(agency: string, name: string, cents: number): void {
    const key = `${agency}\u0000${name}`;
    const sum = this.#sums.get(key);
    if (sum) sum.cents += cents;
    else this.#sums.set(key, { name, cents, agency });
  }

  /** One row per agency and payee, in the order first seen. */
  rows(): PayeeInput[] {
    return [...this.#sums.values()].map((s) => ({ ...s }));
  }
}

/**
 * Sum payees by normalized name, withhold people, and list the `topN` largest verified
 * organizations. `totalCents` is the year's checkbook total; payees the source does not itemize
 * (below a publishing threshold, for example) fall in `otherCents`.
 */
export function buildPayees(
  inputs: readonly PayeeInput[],
  totalCents: number,
  config: PrivacyConfig,
  topN: number,
  displayName: (spelling: string) => string,
  /**
   * Agency × payee rows, for a source that publishes them apart from the payee totals (Minnesota).
   * Without it, the inputs' own `agency` labels are used, when they have them.
   */
  pairs?: readonly PayeeInput[],
): PayeeTotals {
  const groups = new Map<string, Group>();
  const clean = config.cleanName ?? ((s: string) => s.trim());
  for (const p of inputs) {
    const name = clean(p.name);
    const key = nameKey(name);
    const g = getOrInsert(groups, key, () => ({
      key,
      spellings: new Map(),
      types: new Set<string>(),
      cents: 0,
    }));
    g.cents += p.cents;
    g.spellings.set(name, (g.spellings.get(name) ?? 0) + p.cents);
    if (p.stateType) g.types.add(p.stateType);
  }

  const withheld: { key: string; reason: RedactionReason; rule: string; cents: number }[] = [];
  const candidates: { g: Group; cls: Extract<PayeeClass, { bucket: "candidate" }> }[] = [];
  let notItemizedCents = 0;
  const notItemizedLabels = new Set<string>();
  /** What each key is, for the agency pairs: a person, a bulk line, listed or held. */
  const status = new Map<string, "person" | "bulk" | "listed" | "held" | "other">();
  for (const g of groups.values()) {
    // Any spelling that reads as a person's makes the whole group a person.
    const classes = [...g.spellings.keys()].map((s) => classifyPayee(s, [...g.types], config));
    const person = classes.find((c) => c.bucket === "individual");
    const bulk = classes.find((c) => c.bucket === "not_itemized");
    if (person) {
      withheld.push({ key: g.key, reason: person.reason, rule: person.rule, cents: g.cents });
      status.set(g.key, "person");
    } else if (bulk) {
      notItemizedCents += g.cents;
      notItemizedLabels.add(bulk.label);
      status.set(g.key, "bulk");
    } else {
      // Neither a person nor a bulk line: every spelling is a candidate.
      const named = classes.filter(
        (c): c is Extract<PayeeClass, { bucket: "candidate" }> => c.bucket === "candidate",
      );
      const cls = firstOf(named);
      const verified = named.length === classes.length && named.every((c) => c.verified);
      candidates.push({ g, cls: { ...cls, verified } });
    }
  }

  candidates.sort((a, b) => b.g.cents - a.g.cents || a.g.key.localeCompare(b.g.key));
  const rows: PayeeTotals["rows"] = [];
  const heldForReview: PayeeTotals["heldForReview"] = [];
  for (const { g, cls } of candidates) {
    if (rows.length >= topN || g.cents <= 0) break;
    if (!cls.verified) {
      withheld.push({ key: g.key, reason: "unverified_name_held", rule: cls.rule, cents: g.cents });
      heldForReview.push({ name: firstOf(spellingsByAmount(g)), cents: g.cents });
      continue;
    }
    const spellings = spellingsByAmount(g);
    rows.push({
      key: g.key,
      name: displayName(firstOf(spellings)),
      originalNames: spellings,
      kind: cls.kind,
      cents: g.cents,
    });
  }

  // The payee ledger: every verified organization, and every unverified one held back. The top
  // rows above are its first rows, in the same order.
  const ledgerRows: LedgerCandidate[] = [];
  let heldCents = 0;
  let heldCount = 0;
  for (const { g, cls } of candidates) {
    if (!cls.verified) {
      heldCents += g.cents;
      heldCount += 1;
      status.set(g.key, "held");
      continue;
    }
    if (g.cents === 0) {
      status.set(g.key, "other");
      continue;
    }
    const spellings = spellingsByAmount(g);
    ledgerRows.push({
      key: g.key,
      name: displayName(firstOf(spellings)),
      originalNames: spellings,
      kind: cls.kind,
      cents: g.cents,
    });
    status.set(g.key, "listed");
  }
  const personKeys = new Set(
    withheld.filter((w) => w.reason !== "unverified_name_held").map((w) => w.key),
  );
  const agencyRows = pairs ?? inputs.filter((p) => p.agency !== undefined);
  let byAgency: Map<string, AgencyPayeeCents> | null = null;
  if (agencyRows.length > 0) {
    byAgency = new Map();
    for (const p of agencyRows) {
      const label = p.agency ?? "";
      const a = byAgency.get(label) ?? {
        payees: new Map<string, number>(),
        individualsCents: 0,
        notItemizedCents: 0,
        heldCents: 0,
        otherCents: 0,
      };
      byAgency.set(label, a);
      const name = clean(p.name);
      const key = nameKey(name);
      let s = status.get(key);
      if (s === undefined) {
        // A pair whose payee the year's totals don't have: classified on its own.
        const cls = classifyPayee(name, p.stateType ? [p.stateType] : [], config);
        s =
          cls.bucket === "individual" ? "person" : cls.bucket === "not_itemized" ? "bulk" : "other";
      } else if (s === "listed" && pairs !== undefined) {
        // A separate file may spell a listed payee another way: a spelling that reads as a
        // person's is counted as one, whatever the totals said.
        if (classifyPayee(name, p.stateType ? [p.stateType] : [], config).bucket === "individual") {
          s = "person";
          personKeys.add(key);
        }
      }
      if (s === "listed") a.payees.set(key, (a.payees.get(key) ?? 0) + p.cents);
      else if (s === "person") a.individualsCents += p.cents;
      else if (s === "bulk") a.notItemizedCents += p.cents;
      else if (s === "held") a.heldCents += p.cents;
      else a.otherCents += p.cents;
    }
  }

  const individuals = withheld.filter((w) => w.reason !== "unverified_name_held");
  const individualsCents = individuals.reduce((s, w) => s + w.cents, 0);
  const rowCents = rows.reduce((s, r) => s + r.cents, 0);
  const otherCents = totalCents - rowCents - individualsCents - notItemizedCents;

  const byReason = new Map<
    RedactionReason,
    { payees: number; cents: number; rules: Map<string, number> }
  >();
  for (const w of withheld) {
    const r = getOrInsert(byReason, w.reason, () => ({ payees: 0, cents: 0, rules: new Map() }));
    r.payees += 1;
    r.cents += w.cents;
    r.rules.set(w.rule, (r.rules.get(w.rule) ?? 0) + 1);
  }
  const redaction = [...byReason.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([reason, r]) => ({
      reason,
      payees: r.payees,
      cents: r.cents,
      ...(reason === "person_like_name" || reason === "unverified_name_held"
        ? {
            rules: Object.fromEntries(
              [...r.rules.entries()].sort((a, b) => a[0].localeCompare(b[0])),
            ),
          }
        : {}),
    }));
  const digestText = withheld
    .map((w) => w.key)
    .sort()
    .join("\n");

  return {
    rows,
    individualsCents,
    individualsCount: individuals.length,
    notItemizedCents,
    notItemizedLabels: [...notItemizedLabels].sort(),
    otherCents,
    totalCents,
    redaction,
    namesDigest: createHash("sha256").update(digestText).digest("hex"),
    heldForReview,
    ledger: { rows: ledgerRows, heldCents, heldCount, personKeys, byAgency },
  };
}
