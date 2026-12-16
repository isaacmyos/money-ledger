// Which tabs a place has, computed from the data and nothing else (docs/redesign-2026-12.md
// §4.1). A tab appears only when there is data behind it, so no tab is ever empty and none says
// "coming soon"; what isn't there yet is explained on the place's Sources tab. New data lights up
// its tab by existing: no place is named here.
//
// Two exceptions (December 2026): every state and city has a Budget tab and a Payees (Agencies &
// payees) tab. Without the data, the tab says why, from data/gaps.json ("Texas doesn't publish
// its payments as a downloadable file"), or plainly that it hasn't been added yet, so a reader can
// tell a government that doesn't publish from one nobody has read yet (gap-tabs.ts).
import type { PlaceFile, Scope } from "../../schema/types.ts";
import { tabBar } from "../ui/components/tabs.ts";
import { cities, hasFigures, series, type SiteData } from "./data.ts";
import { findingsPath } from "./findings-words.ts";
import { placeSearchPath } from "./place-search-path.ts";
import { extraData, extras } from "./extras-data.ts";

export type TabKey =
  | "overview"
  | "revenue"
  | "spending"
  | "agencies"
  | "workforce"
  | "debt"
  | "federal-money"
  | "audits"
  | "transparency"
  | "cities"
  | "local"
  | "budget"
  | "sources";

export interface Tab {
  key: TabKey;
  label: string;
  /** Path without slashes at either end: "mn/revenue". */
  path: string;
  /** The tab has a state-and-local version at its own path. */
  scoped: boolean;
}

/** Tabs with a page in each scope (§4.1 "Scope"). */
const SCOPED: ReadonlySet<TabKey> = new Set([
  "overview",
  "revenue",
  "spending",
  "workforce",
  "debt",
]);

/** The scopes a place's pages offer, main one first. */
export function placeScopes(file: PlaceFile): Scope[] {
  const order: Scope[] =
    file.place.kind === "city" ? ["city_government"] : ["state_government", "state_and_local"];
  return order.filter((s) => hasFigures(file, s));
}

/** "mn" or "mn/state-and-local": where a scope's pages live. */
export function scopeBase(file: PlaceFile, scope: Scope): string {
  const [main] = placeScopes(file);
  return scope === main ? file.place.slug : `${file.place.slug}/state-and-local`;
}

function latestWithFigures(file: PlaceFile, scope: Scope) {
  return series(file, scope)
    .filter((r) => r.spending.total.kind === "value")
    .at(-1);
}

/**
 * The tabs of a place, in order, for one scope. The scope decides where the scoped tabs point and
 * whether they have data; the others are the same in both scopes.
 */
export function tabsFor(data: SiteData, file: PlaceFile, scope: Scope): Tab[] {
  // Every page of a place asks for its tab bar: worked out once per place and scope.
  let byScope = tabCache.get(data)?.get(file);
  if (byScope === undefined) {
    const forData = tabCache.get(data) ?? new WeakMap<PlaceFile, Map<Scope, Tab[]>>();
    tabCache.set(data, forData);
    byScope = new Map();
    forData.set(file, byScope);
  }
  const hit = byScope.get(scope);
  if (hit !== undefined) return hit;
  const tabs = computeTabs(data, file, scope);
  byScope.set(scope, tabs);
  return tabs;
}

const tabCache = new WeakMap<SiteData, WeakMap<PlaceFile, Map<Scope, Tab[]>>>();

function computeTabs(data: SiteData, file: PlaceFile, scope: Scope): Tab[] {
  const slug = file.place.slug;
  const base = scopeBase(file, scope);
  const latest = latestWithFigures(file, scope);
  const records = series(file, scope);
  const x = extras(data, file);
  const tabs: Tab[] = [];
  const add = (key: TabKey, label: string, when: boolean, path?: string) => {
    if (!when) return;
    const scoped = SCOPED.has(key);
    const at =
      path ?? (key === "overview" ? (scoped ? base : slug) : `${scoped ? base : slug}/${key}`);
    tabs.push({ key, label, path: at, scoped });
  };
  // One order for every government, federal included (polish pass, December 2026): what came in
  // and went out by Census's count, then this year's plan (the federal "This year so far" sits
  // here too), who was paid, who does the work, what is owed, federal money, the auditors, then
  // the state's own pages and Sources. Short labels, so a state's twelve tabs fit at 1280px.
  add("overview", "Overview", true);
  add(
    "revenue",
    "Where it comes from",
    latest !== undefined && Object.values(latest.revenue.bySource).some((a) => a.kind === "value"),
  );
  add(
    "spending",
    "Where it goes",
    latest !== undefined &&
      Object.values(latest.spending.byFunction).some((a) => a.kind === "value"),
  );
  // Always there: with the data, or saying why it isn't (gap-tabs.ts).
  add("budget", "Budget", true, `${slug}/budget`);
  add("agencies", "Payees", true, `${slug}/agencies`);
  add("workforce", "Workforce", x.workforceFor(scope) !== null || x.payrollFor(scope) !== null);
  add(
    "debt",
    x.pensionsFor(scope) === null ? "Debt" : "Pensions & debt",
    records.some((r) => r.debtOutstanding.kind === "value") || x.pensionsFor(scope) !== null,
  );
  add(
    "federal-money",
    "Federal money",
    data.flows.byPlace.has(file.place.id),
    `${slug}/federal-money`,
  );
  add("audits", "Audits", data.findings.byPlace.has(file.place.id), findingsPath(slug));
  add(
    "transparency",
    "Transparency",
    file.place.kind === "state" && x.transparency,
    `${slug}/transparency`,
  );
  // A state with its local-government layer (data/local/) has a Local tab, which lists its cities
  // on this site too; the Cities page stays at its address, under the Local tab.
  // A state held back from the layer (data/gaps.json, dataset "local") has the tab too, saying why.
  const local =
    file.place.kind === "state" &&
    (extraData(data).local?.has(file.place.id) === true ||
      data.gaps?.has(`${file.place.id} local`) === true);
  add("local", "Local", local, `${slug}/local`);
  add(
    "cities",
    "Cities",
    !local &&
      file.place.kind === "state" &&
      cities(data).some((c) => c.place.stateId === file.place.id),
    `${slug}/cities`,
  );
  add("sources", "Sources", true, `${slug}/sources`);
  return tabs;
}

/** The tab bar for a page of a place, with the given tab current. */
export function placeTabs(data: SiteData, file: PlaceFile, scope: Scope, current: TabKey): string {
  const tabs = tabsFor(data, file, scope);
  return tabBar(
    `${file.place.name}: sections`,
    tabs.map((t) => ({ label: t.label, href: `/${t.path}/`, current: t.key === current })),
    placeSearchPath(file.place.id),
  );
}
