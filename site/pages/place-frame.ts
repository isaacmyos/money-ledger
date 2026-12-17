// The frame every page of a place shares: its title, its tab bar with the current tab, Ask AI's
// suggestions for the tab, and the "data through" stamp on the tabs built from Census finances.
import { page } from "../ui/components/frame.ts";
import { dataStamp } from "../ui/components/stamp.ts";
import { placeLabel } from "./data.ts";
import { extras } from "./extras-data.ts";
import { SCOPE_LABELS } from "./labels.ts";
import type { Context } from "./place.ts";
import { placeScopes, placeTabs, scopeBase, tabsFor, type TabKey } from "./tabs.ts";

/** Tabs whose figures are the Census finances that c.fy dates. */
const CENSUS_TABS: ReadonlySet<TabKey> = new Set([
  "overview",
  "revenue",
  "spending",
  "debt",
  "cities",
]);

export function frame(
  c: Context,
  key: TabKey,
  title: string,
  description: string,
  body: string,
): string {
  const label = placeLabel(c.data, c.file);
  const scopes = placeScopes(c.file);
  const scopeWords =
    c.file.place.kind === "city" ? c.govNoun : SCOPE_LABELS[c.scope].short.toLowerCase();
  const where =
    scopes.length > 1 &&
    key !== "federal-money" &&
    key !== "cities" &&
    key !== "local" &&
    key !== "sources"
      ? `${c.name}, ${scopeWords}`
      : label;
  return page({
    title: key === "overview" ? where : `${title} · ${where}`,
    description,
    body,
    current: "places",
    // The footer's "data through" names the Census year, so only the tabs built from Census
    // finances carry it; the others state their own year in their heads.
    stamp: CENSUS_TABS.has(key)
      ? dataStamp({ through: c.fy, updated: c.data.updated, href: "/corrections/" })
      : undefined,
    tabs: placeTabs(c.data, c.file, c.scope, key),
    // Ask AI suggests questions about the tab being read: its workforce, or its payees where the
    // place has a checkbook (a tab that says why there is none keeps the place's questions).
    ask:
      key === "workforce"
        ? "workforce"
        : key === "agencies" && extras(c.data, c.file).checkbook !== null
          ? "payees"
          : undefined,
  });
}

/** Where a tab lives for this place and scope ("/mn/state-and-local/spending/"). */
export function tabHref(c: Context, key: TabKey): string {
  const tab = tabsFor(c.data, c.file, c.scope).find((t) => t.key === key);
  return tab === undefined ? `/${scopeBase(c.file, c.scope)}/` : `/${tab.path}/`;
}

export function asof(c: Context): string {
  return dataStamp({ through: c.fy, updated: c.data.updated, href: "/corrections/" });
}
