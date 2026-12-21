// Builds one place's crosswalk from its layers' names, its alias file and the previous crosswalk
// (for stable slugs). The rules, in order (docs/agencies-method.md):
//
// 1. Every name gets its key (normalize.ts). Two names of one layer with the same key are one
//    agency only in the checkbook, and only when they never appear in the same year (a renamed
//    agency); otherwise they are ambiguous and matched only through the alias file.
// 2. Each alias group is one agency: its names are looked up exactly as the layer spells them, and
//    any name the group lists that its layer doesn't have is an error.
// 3. A layer the group doesn't name joins it when one of its names has the key of one of the
//    group's names.
// 4. Every other key found in two or more layers is one agency.
// 5. Names left in one layer are listed as unmatched; excluded names are dropped with their reason.
import {
  AGENCIES_SCHEMA_VERSION,
  AGENCY_LAYERS,
  MIN_LAYERS,
  type AgencyCrosswalk,
  type AgencyEntry,
  type AgencyLayer,
  type AliasFile,
} from "../../schema/agencies.ts";
import { readableAgencyName } from "../checkbooks/lib/normalize.ts";
import { slug as slugOf } from "../../shared/names.ts";
import { findingRefs } from "./findings.ts";
import type { LayerName, PlaceLayers } from "./layers.ts";
import { agencyKey } from "../../shared/agency-key.ts";
import { firstOf, lastOf, must } from "../../shared/must.ts";

/** Slugs taken by the Payees tab's own pages under /<place>/agencies/. */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set(["payees", "payee", "data"]);

interface Named extends LayerName {
  layer: AgencyLayer;
  key: string;
}

interface Group {
  name?: string;
  ids: Record<AgencyLayer, Set<string>>;
  how: Record<AgencyLayer, "normalized" | "alias">;
}

const emptyIds = (): Record<AgencyLayer, Set<string>> => ({
  checkbook: new Set(),
  budget: new Set(),
  payroll: new Set(),
});

/** Names as written, but with any run of spaces (a double space, a PDF's private-use space) as one. */
const spaced = (s: string): string => s.replace(/[\s\uE000-\uF8FF]+/g, " ").trim();
const same = (a: string, b: string): boolean => spaced(a) === spaced(b);

export interface MatchResult {
  crosswalk: AgencyCrosswalk;
  /** Alias names that no layer has: the build of this place fails on any. */
  unresolved: string[];
}

export function buildCrosswalk(
  layers: PlaceLayers,
  aliases: AliasFile | null,
  previous: AgencyCrosswalk | null,
): MatchResult {
  const place = { names: layers.words };
  const key = (name: string) => agencyKey(name, place);
  const strips = (aliases?.strip ?? []).map((x) => ({ layer: x.layer, re: new RegExp(x.pattern) }));
  const all: Named[] = [];
  const add = (layer: AgencyLayer, names: readonly LayerName[] | undefined) => {
    for (const n of names ?? []) {
      const bare = strips
        .filter((x) => x.layer === layer)
        .reduce((t, x) => t.replace(x.re, ""), n.name);
      all.push({ ...n, layer, key: key(bare) });
    }
  };
  /** A layer's row by id: every id a group or row names came from `all`. */
  const lookup = (layer: AgencyLayer, id: string) =>
    must(
      all.find((n) => n.layer === layer && n.id === id),
      `${layer} row ${id}`,
    );
  // A checkbook whose rows aren't agencies (Kansas City's cost centers, `agencyUnit`) isn't joined:
  // a cost center named like a department is only part of it.
  const unit = layers.checkbook?.file.agencyUnit;
  const notes: string[] = [];
  if (unit !== undefined)
    notes.push(
      `The checkbook records ${unit.many}, not ${layers.kind === "city" ? "departments" : "agencies"}, so its payments aren't joined to them here. ${unit.why}`,
    );
  // A layer the alias file skips (a budget by program area, not by agency) isn't joined either.
  for (const x of aliases?.skip ?? []) notes.push(x.reason);
  const skipped = new Set((aliases?.skip ?? []).map((x) => x.layer));
  if (unit !== undefined) skipped.add("checkbook");
  if (!skipped.has("checkbook")) add("checkbook", layers.checkbook?.names);
  if (!skipped.has("budget")) add("budget", layers.budget?.names);
  if (!skipped.has("payroll")) add("payroll", layers.payroll?.names);
  const byLayer = (layer: AgencyLayer) => all.filter((n) => n.layer === layer);

  // Excluded names: not agencies, never matched, never listed as unmatched.
  const excluded = new Set(
    (aliases?.exclude ?? []).map((e) => `${e.layer}\u0000${spaced(e.name)}`),
  );
  const unresolved: string[] = [];
  for (const e of aliases?.exclude ?? [])
    if (!byLayer(e.layer).some((n) => same(n.name, e.name)))
      unresolved.push(`exclude ${e.layer}: "${e.name}"`);
  const live = all.filter((n) => !excluded.has(`${n.layer}\u0000${spaced(n.name)}`));

  // 1. Same key within a layer.
  const ambiguous: AgencyCrosswalk["ambiguous"] = [];
  const blocked = new Set<string>(); // "<layer> <id>" not auto-matched
  for (const layer of AGENCY_LAYERS) {
    const byKey = new Map<string, Named[]>();
    for (const n of live.filter((x) => x.layer === layer))
      byKey.set(n.key, [...(byKey.get(n.key) ?? []), n]);
    for (const [k, ns] of byKey) {
      if (ns.length < 2 || k === "") {
        if (k === "") for (const n of ns) blocked.add(`${layer} ${n.id}`);
        continue;
      }
      const together =
        layer === "payroll" ||
        ns.some((a, i) =>
          ns
            .slice(i + 1)
            .some((b) =>
              must(a.years, "a.years").some((y) => must(b.years, "b.years").includes(y)),
            ),
        );
      if (together) {
        ambiguous.push({ layer, key: k, names: [...new Set(ns.map((n) => n.name))].sort() });
        for (const n of ns) blocked.add(`${layer} ${n.id}`);
      }
    }
  }

  // 2. Alias groups.
  const groups: Group[] = [];
  const used = new Set<string>(); // "<layer> <id>" placed in a group
  for (const g of aliases?.groups ?? []) {
    const group: Group = {
      ids: emptyIds(),
      how: { checkbook: "normalized", budget: "normalized", payroll: "normalized" },
      ...(g.name === undefined ? {} : { name: g.name }),
    };
    for (const layer of AGENCY_LAYERS)
      for (const name of g[layer] ?? []) {
        const hits = byLayer(layer).filter((n) => same(n.name, name));
        if (hits.length === 0) unresolved.push(`${layer}: "${name}"`);
        for (const h of hits) {
          group.ids[layer].add(h.id);
          group.how[layer] = "alias";
          used.add(`${layer} ${h.id}`);
        }
      }
    groups.push(group);
  }

  // 3. Layers a group doesn't name join it by key.
  const free = (n: Named) => !used.has(`${n.layer} ${n.id}`) && !blocked.has(`${n.layer} ${n.id}`);
  for (const group of groups) {
    const keys = new Set(
      AGENCY_LAYERS.flatMap((l) => [...group.ids[l]].map((id) => lookup(l, id).key)),
    );
    for (const layer of AGENCY_LAYERS) {
      if (group.how[layer] === "alias") continue;
      for (const n of live)
        if (n.layer === layer && free(n) && keys.has(n.key)) {
          group.ids[layer].add(n.id);
          used.add(`${layer} ${n.id}`);
        }
    }
  }

  // 4. Keys in two or more layers.
  const byKey = new Map<string, Named[]>();
  for (const n of live) if (free(n)) byKey.set(n.key, [...(byKey.get(n.key) ?? []), n]);
  for (const ns of byKey.values()) {
    const layersHit = new Set(ns.map((n) => n.layer));
    if (layersHit.size < MIN_LAYERS) continue;
    const group: Group = {
      ids: emptyIds(),
      how: { checkbook: "normalized", budget: "normalized", payroll: "normalized" },
    };
    for (const n of ns) {
      group.ids[n.layer].add(n.id);
      used.add(`${n.layer} ${n.id}`);
    }
    groups.push(group);
  }

  // A checkbook row of an earlier year joins its agency when its key is one of the agency's.

  // Entries, with names, display name and slug.
  const prevBy = new Map<string, string>();
  for (const a of previous?.agencies ?? [])
    for (const layer of AGENCY_LAYERS) {
      const ref = a[layer];
      if (ref !== null)
        for (const id of "ids" in ref ? ref.ids : ref.keys) prevBy.set(`${layer} ${id}`, a.slug);
    }
  const taken = new Set<string>(RESERVED_SLUGS);
  const entries: (AgencyEntry & { order: number })[] = [];
  const listed = groups.filter(
    (g) => AGENCY_LAYERS.filter((l) => g.ids[l].size > 0).length >= MIN_LAYERS,
  );
  // Slugs kept from the previous file are claimed first, so a new agency can't take one.
  const kept = listed.map((g) => {
    const old = new Set(
      AGENCY_LAYERS.flatMap((l) => [...g.ids[l]].map((id) => prevBy.get(`${l} ${id}`))).filter(
        (s): s is string => s !== undefined,
      ),
    );
    return old.size === 1 ? firstOf([...old]) : null;
  });
  const keptCount = new Map<string, number>();
  for (const s of kept) if (s !== null) keptCount.set(s, (keptCount.get(s) ?? 0) + 1);
  kept.forEach((s, i) => {
    if (s !== null && keptCount.get(s) === 1) taken.add(s);
    else kept[i] = null;
  });

  listed.forEach((g, i) => {
    const names = (layer: AgencyLayer) => [
      ...new Set([...g.ids[layer]].map((id) => lookup(layer, id).name)),
    ];
    const ref = <K extends "ids" | "keys">(layer: AgencyLayer, field: K) =>
      g.ids[layer].size === 0
        ? null
        : ({ [field]: [...g.ids[layer]].sort(), names: names(layer), how: g.how[layer] } as Record<
            K,
            string[]
          > & { names: string[]; how: "normalized" | "alias" });
    const name = g.name ?? displayName(layers, g);
    let s = kept[i] ?? null;
    if (s === null) {
      const base = slugOf(name).slice(0, 70).replace(/-+$/, "") || "agency";
      s = base;
      for (let k = 2; taken.has(s); k++) s = `${base}-${k}`;
      taken.add(s);
    }
    entries.push({
      slug: s,
      name,
      checkbook: ref("checkbook", "ids"),
      budget: ref("budget", "keys"),
      payroll: ref("payroll", "ids"),
      findings: [],
      order: i,
    });
  });

  // Findings whose text names an agency.
  const attributed = findingRefs(layers, entries, key);
  for (const e of entries) e.findings = attributed.byAgency.get(e.slug) ?? [];

  // 5. Unmatched: names in one layer only (the checkbook's recent rows only).
  const placed = new Set<string>();
  for (const e of entries)
    for (const layer of AGENCY_LAYERS) {
      const r = e[layer];
      if (r !== null) for (const id of "ids" in r ? r.ids : r.keys) placed.add(`${layer} ${id}`);
    }
  const unmatched = (layer: AgencyLayer) =>
    [
      ...new Set(
        live
          .filter(
            (n) =>
              n.layer === layer &&
              !placed.has(`${layer} ${n.id}`) &&
              (layer !== "checkbook" ||
                must(layers.checkbook, "layers.checkbook").recent.has(n.id)),
          )
          .map((n) => n.name),
      ),
    ].sort();

  const cb = skipped.has("checkbook") ? null : layers.checkbook;
  const crosswalk: AgencyCrosswalk = {
    schemaVersion: AGENCIES_SCHEMA_VERSION,
    placeId: layers.placeId,
    name: layers.name,
    kind: layers.kind,
    unit:
      layers.kind === "city"
        ? { one: "department", many: "departments" }
        : { one: "agency", many: "agencies" },
    layers: {
      checkbook:
        cb === null
          ? null
          : {
              firstYear: firstOf(cb.file.years).fiscalYear,
              lastYear: lastOf(cb.file.years).fiscalYear,
              names: cb.names.length,
            },
      budget:
        layers.budget === null || skipped.has("budget")
          ? null
          : { cycle: layers.budget.cycle.cycle, names: layers.budget.names.length },
      payroll:
        layers.payroll === null || skipped.has("payroll")
          ? null
          : { year: layers.payroll.file.latest.year, names: layers.payroll.names.length },
      findings: {
        reportIds: (layers.findings?.audits ?? []).map((a) => a.reportId),
        findings: (layers.findings?.audits ?? []).reduce((s, a) => s + a.findings.length, 0),
      },
    },
    aliasFile: aliases === null ? null : `pipeline/agencies/aliases/${layers.placeId}.json`,
    agencies: entries
      .sort((a, b) => a.name.localeCompare(b.name) || a.order - b.order)
      .map(({ order: _o, ...e }) => e),
    unmatched: {
      checkbook: unmatched("checkbook"),
      budget: unmatched("budget"),
      payroll: unmatched("payroll"),
    },
    ambiguous,
    findingsUnattributed: attributed.unattributed,
    notes,
  };
  return { crosswalk, unresolved };
}

const hasLower = (s: string) => /[a-z]/.test(s);

/**
 * The name a page shows when the alias file gives none: the checkbook's (latest spelling) when it
 * is written in mixed case, else the budget's display name, else a readable form of the
 * checkbook's or the payroll's.
 */
function displayName(layers: PlaceLayers, g: Group): string {
  const latest = (layer: AgencyLayer) => {
    const ns =
      (layer === "checkbook"
        ? layers.checkbook?.names
        : layer === "budget"
          ? layers.budget?.names
          : layers.payroll?.names) ?? [];
    const hits = ns.filter((n) => g.ids[layer].has(n.id));
    // The checkbook's row of the latest year first.
    const last = (n: LayerName) =>
      Math.max(0, ...(n.years ?? []).map((y) => (typeof y === "number" ? y : 0)));
    hits.sort((a, b) => last(b) - last(a));
    return hits[0]?.name.replace(/\s+/g, " ").trim();
  };
  const cb = latest("checkbook");
  if (cb !== undefined && hasLower(cb)) return cb;
  const bu = latest("budget");
  if (bu !== undefined) return bu;
  if (cb !== undefined) return readableAgencyName(cb);
  const pr = must(latest("payroll"), "a payroll name, as the agency has no other");
  return hasLower(pr) ? pr : readableAgencyName(pr);
}
