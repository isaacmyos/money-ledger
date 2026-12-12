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
import { nameKey } from "./normalize.ts";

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
): PayeeTotals {
  const groups = new Map<string, Group>();
  const clean = config.cleanName ?? ((s: string) => s.trim());
  for (const p of inputs) {
    const name = clean(p.name);
    const key = nameKey(name);
    const g = groups.get(key) ?? { key, spellings: new Map(), types: new Set(), cents: 0 };
    g.cents += p.cents;
    g.spellings.set(name, (g.spellings.get(name) ?? 0) + p.cents);
    if (p.stateType) g.types.add(p.stateType);
    groups.set(key, g);
  }

  const withheld: { key: string; reason: RedactionReason; rule: string; cents: number }[] = [];
  const candidates: { g: Group; cls: Extract<PayeeClass, { bucket: "candidate" }> }[] = [];
  let notItemizedCents = 0;
  const notItemizedLabels = new Set<string>();
  for (const g of groups.values()) {
    // Any spelling that reads as a person's makes the whole group a person.
    const classes = [...g.spellings.keys()].map((s) => classifyPayee(s, [...g.types], config));
    const person = classes.find((c) => c.bucket === "individual");
    const bulk = classes.find((c) => c.bucket === "not_itemized");
    if (person)
      withheld.push({ key: g.key, reason: person.reason, rule: person.rule, cents: g.cents });
    else if (bulk) {
      notItemizedCents += g.cents;
      notItemizedLabels.add(bulk.label);
    } else {
      const cls = classes[0] as Extract<PayeeClass, { bucket: "candidate" }>;
      const verified = classes.every((c) => c.bucket === "candidate" && c.verified);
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
      heldForReview.push({ name: spellingsByAmount(g)[0]!, cents: g.cents });
      continue;
    }
    const spellings = spellingsByAmount(g);
    rows.push({
      name: displayName(spellings[0]!),
      originalNames: spellings,
      kind: cls.kind,
      cents: g.cents,
    });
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
    const r = byReason.get(w.reason) ?? { payees: 0, cents: 0, rules: new Map() };
    r.payees += 1;
    r.cents += w.cents;
    r.rules.set(w.rule, (r.rules.get(w.rule) ?? 0) + 1);
    byReason.set(w.reason, r);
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
  };
}
