// Grant payments by code, agency and payee (data/checkbooks/grants/<place id>.json, schema/
// checkbook-grants.ts). A run that maps categories row by row passes each row's payee and agency
// to assembleYear (CategoryInput.payee, .agency); the rows mapped to "Grants to organizations" are
// collected here year by year, and writeOutputs writes the file once the payee ledger is built.
//
// Privacy: a payee is named only when the place's payee ledger lists it (organizations by
// evidence, never a person in any year); every other payee is counted as not named (-1).
import type { PayeeLedgerFile } from "../../../schema/checkbook-payees.ts";
import {
  CHECKBOOK_GRANTS_SCHEMA_VERSION,
  type CheckbookGrantsFile,
} from "../../../schema/checkbook-grants.ts";
import type { CheckbookFile } from "../../../schema/checkbook.ts";
import { apportion } from "./apportion.ts";
import type { CategoryInput } from "./assemble.ts";
import { nameKey } from "../../../shared/names.ts";
import { itemAt } from "../../../shared/must.ts";

export interface GrantRowInput {
  code: string;
  name: string;
  rule: string;
  /** The readable agency name (the run's agencyName of its label). */
  agency: string;
  /** The payee as the run reads it. */
  payee: string;
  cents: number;
}

const collected = new Map<number, GrantRowInput[]>();

/** Called by assembleYear for a year whose category rows carry payees; a year assembled twice
 *  keeps the last. */
export function collectGrantRows(fiscalYear: number, rows: readonly GrantRowInput[]): void {
  collected.set(fiscalYear, [...rows]);
}

/** The years collected so far, and forgets them. */
export function takeGrantRows(): Map<number, GrantRowInput[]> {
  const out = new Map(collected);
  collected.clear();
  return out;
}

const SEP = "\u0000";

/**
 * For a run that sums its source by code without payees: the same rows summed by agency and payee
 * as well, for the summed rows the run maps to Grants to organizations (the run calls add only for
 * those). split() then hands assembleYear one category row per agency and payee, so the grant rows
 * reach this file while the checkbook's own categories, which sum the rows by code, stay exactly
 * as they were.
 */
export class GrantPayees {
  readonly #byKey = new Map<string, Map<string, number>>();

  /** One source row of a grant row: its key, the agency label and payee as the run reads them. */
  add(key: string, agency: string, payee: string, cents: number): void {
    const m = this.#byKey.get(key) ?? new Map<string, number>();
    const k = `${agency}${SEP}${payee}`;
    m.set(k, (m.get(k) ?? 0) + cents);
    this.#byKey.set(key, m);
  }

  /**
   * The run's category rows, each Grants to organizations row split into one row per agency and
   * payee. Fails unless every grant row's parts add up to it, to the cent, and every summed key is
   * a grant row.
   */
  split(rows: readonly { key: string; row: CategoryInput }[]): CategoryInput[] {
    const out: CategoryInput[] = [];
    const used = new Set<string>();
    for (const { key, row } of rows) {
      if (row.category !== "grants_to_organizations") {
        out.push(row);
        continue;
      }
      if (used.has(key)) throw new Error(`grant row ${key} twice`);
      used.add(key);
      const parts = this.#byKey.get(key) ?? new Map<string, number>();
      const sum = [...parts.values()].reduce((s, c) => s + c, 0);
      if (sum !== row.cents)
        throw new Error(
          `grant row ${key}: its payees sum to ${sum} cents, the row to ${row.cents}`,
        );
      // A row of zero cents with nothing summed is kept as it is, so its code stays listed.
      if (parts.size === 0) out.push({ ...row, payee: "" });
      for (const [k, cents] of parts) {
        const [agency = "", payee = ""] = k.split(SEP);
        out.push({ ...row, agency, payee, cents });
      }
    }
    for (const key of this.#byKey.keys())
      if (!used.has(key)) throw new Error(`grant payees for ${key}, which isn't a grant row`);
    return out;
  }
}

/**
 * The run's category rows with each Grants to organizations row split by agency and payee (see
 * GrantPayees), from the source's rows by agency and payee whose key is a grant row's.
 */
export function splitGrantRows<P>(
  rows: readonly { key: string; row: CategoryInput }[],
  parts: readonly P[],
  partOf: (p: P) => { key: string; agency: string; payee: string; cents: number },
): CategoryInput[] {
  const grantKeys = new Set(
    rows.filter((r) => r.row.category === "grants_to_organizations").map((r) => r.key),
  );
  const grants = new GrantPayees();
  for (const p of parts) {
    const { key, agency, payee, cents } = partOf(p);
    if (grantKeys.has(key)) grants.add(key, agency, payee, cents);
  }
  return grants.split(rows);
}

/**
 * The grants file for a checkbook, from the collected rows; null when no year has any. Each
 * year's rows are apportioned to the checkbook file's "Grants to organizations" amount, so they
 * add up to it to the dollar; payees are named only by the payee ledger.
 */
export function buildGrantRowsFile(
  file: CheckbookFile,
  ledger: PayeeLedgerFile | null,
  byYear: ReadonlyMap<number, readonly GrantRowInput[]>,
): CheckbookGrantsFile | null {
  // Every spelling the ledger shows a payee by, to its index in the grants file.
  const listed = new Map<string, { name: string; kind: "o" | "g" }>();
  for (const [name, kind, , ...others] of ledger?.payees ?? [])
    for (const s of [name, ...others]) {
      const k = nameKey(s);
      if (k !== "" && !listed.has(k)) listed.set(k, { name, kind });
    }
  const payees: [string, "o" | "g"][] = [];
  const payeeIndex = new Map<string, number>();
  const payeeOf = (raw: string): number => {
    const hit = listed.get(nameKey(raw));
    if (hit === undefined) return -1;
    let i = payeeIndex.get(hit.name);
    if (i === undefined) {
      i = payees.length;
      payees.push([hit.name, hit.kind]);
      payeeIndex.set(hit.name, i);
    }
    return i;
  };

  const years: CheckbookGrantsFile["years"] = [];
  for (const y of file.years) {
    const rows = byYear.get(y.fiscalYear);
    if (rows === undefined || !Array.isArray(y.byCategory) || y.precision !== 1) continue;
    const category = y.byCategory.find((c) => c.category === "grants_to_organizations");
    if (category === undefined) continue;
    const codes: [string, string, string][] = [];
    const codeIndex = new Map<string, number>();
    const agencies: string[] = [];
    const agencyIndex = new Map<string, number>();
    const grouped = new Map<string, { c: number; a: number; p: number; cents: number }>();
    for (const r of rows) {
      const ck = [r.code, r.name, r.rule].join(SEP);
      let c = codeIndex.get(ck);
      if (c === undefined) {
        c = codes.length;
        codes.push([r.code, r.name, r.rule]);
        codeIndex.set(ck, c);
      }
      let a = agencyIndex.get(r.agency);
      if (a === undefined) {
        a = agencies.length;
        agencies.push(r.agency);
        agencyIndex.set(r.agency, a);
      }
      const p = payeeOf(r.payee);
      const key = [c, a, p].join(SEP);
      const g = grouped.get(key) ?? { c, a, p, cents: 0 };
      g.cents += r.cents;
      grouped.set(key, g);
    }
    const list = [...grouped.values()].sort((x, z) => z.cents - x.cents || x.c - z.c || x.a - z.a);
    const amounts = apportion(
      list.map((g) => g.cents),
      category.amount,
    );
    years.push({
      fiscalYear: y.fiscalYear,
      label: y.label,
      complete: y.complete,
      total: category.amount,
      codes,
      agencies,
      rows: list.map((g, i) => [g.c, g.a, g.p, itemAt(amounts, i)]),
    });
  }
  if (years.length === 0) return null;
  return {
    schemaVersion: CHECKBOOK_GRANTS_SCHEMA_VERSION,
    placeId: file.placeId,
    state: file.state,
    name: file.name,
    payees,
    years,
    notes: [
      "Every checkbook row the run mapped to Grants to organizations, by the source's own code, the paying agency and the payee; the rows of a year add up to the checkbook file's Grants to organizations amount.",
      "A payee is named only when the place's payee ledger (data/checkbooks/payees/) lists it as an organization; every other payee, including every payment to a person, is counted under payee -1, not named.",
    ],
  };
}

/** One row per line, so a year's change reads as a short diff. */
export function grantRowsText(f: CheckbookGrantsFile): string {
  const { years, payees, ...head } = f;
  const lines = [
    JSON.stringify(head).slice(0, -1) + ',"payees":[',
    payees.map((p) => JSON.stringify(p)).join(",\n"),
    '],"years":[',
    years
      .map((y) => {
        const { rows, ...rest } = y;
        return `${JSON.stringify(rest).slice(0, -1)},"rows":[\n${rows.map((r) => JSON.stringify(r)).join(",\n")}\n]}`;
      })
      .join(",\n"),
    "]}",
  ];
  return lines.join("\n") + "\n";
}
