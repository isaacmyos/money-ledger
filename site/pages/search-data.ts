// /data/search.json: what the header's instant search reads on first focus. One row per place
// (name, a short line saying what it is, its headline figure with its year, and its address) plus
// the national pages. Rows are arrays to keep the file small; interactions.ts reads them as
// [name, sub, value, href].
import { money } from "../ui/format.ts";
import { cities, federalFile, states, type SiteData } from "./data.ts";
import { headline, scopesOf } from "./place.ts";

export type SearchEntry = [name: string, sub: string, value: string, href: string];

const NATIONAL: SearchEntry[] = [
  ["Every state and city", "All places", "", "/places/"],
  ["Compare states", "Side by side, per resident", "", "/compare/"],
  ["Transparency", "What each state publishes", "", "/transparency/"],
  ["What auditors found", "Single audits, every state and city", "", "/audit-findings/"],
  ["How we count", "Methods", "", "/methods/"],
  ["Glossary", "Words used on this site", "", "/glossary/"],
  ["Corrections", "What we fixed", "", "/corrections/"],
  ["Data downloads", "Every figure as JSON", "", "/data/"],
  ["About", "Who makes this and why", "", "/about/"],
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
