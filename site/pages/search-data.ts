// /data/search.json: what the header's instant search reads on first focus. One row per place
// (name, a short line saying what it is, its headline figure with its year, and its address) plus
// the national pages. Rows are arrays to keep the file small; the header's search reads them as
// [name, sub, value, href], with "s" after a national page (site/ui/search-rank.ts). A place's
// pages add the place's own index (place-search.ts).
import { money } from "../ui/format.ts";
import type { SiteEntry } from "../ui/search-rank.ts";
import { cities, federalFile, states, type SiteData } from "./data.ts";
import { headline, scopesOf } from "./place.ts";

export type SearchEntry = SiteEntry;

const NATIONAL: SearchEntry[] = [
  ["Every state and city", "All places", "", "/places/", "s"],
  ["Compare states", "Side by side, per resident", "", "/compare/", "s"],
  ["Transparency", "What each state publishes", "", "/transparency/", "s"],
  ["What auditors found", "Single audits, every state and city", "", "/audit-findings/", "s"],
  ["How we count", "Methods", "", "/methods/", "s"],
  ["Glossary", "Words used on this site", "", "/glossary/", "s"],
  ["Corrections", "What we fixed", "", "/corrections/", "s"],
  ["Data downloads", "Every figure as JSON", "", "/data/", "s"],
  ["About", "Who makes this and why", "", "/about/", "s"],
];

export function searchIndex(data: SiteData): SearchEntry[] {
  const stateNames = new Map(states(data).map((s) => [s.place.id, s.place.name]));
  const lead = (file: Parameters<typeof scopesOf>[0]): string => {
    const [scope] = scopesOf(file);
    const h = scope === undefined ? null : headline(file, scope);
    if (h === null || h.perResident === null) return "";
    return `${money(h.perResident)}${h.estimated ? " (Census estimate)" : ""} · fiscal ${h.year}`;
  };
  const federal = federalFile(data);
  return [
    ...(federal === undefined ? [] : [["Federal government", "United States", "", "/federal/"]]),
    ...states(data).map((s): SearchEntry => [
      s.place.name,
      "State · spent per resident",
      lead(s),
      `/${s.place.slug}/`,
    ]),
    ...cities(data).map((c): SearchEntry => [
      c.place.name,
      `City · ${stateNames.get(c.place.stateId ?? "") ?? ""}`,
      lead(c),
      `/${c.place.slug}/`,
    ]),
    ...NATIONAL,
  ] as SearchEntry[];
}
