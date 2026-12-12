// data/index.json, derived from the place files at build time (no pipeline writes it): one entry
// per place for search, the map and the compare tool. States lead with state-and-local spending
// per resident, the measure that doesn't depend on who runs what; cities with their own.
import type { IndexEntry, PlaceFile, PlaceKind, Scope } from "../../schema/types.ts";
import { headline } from "./place.ts";

const SCOPE_FOR: Record<PlaceKind, Scope> = {
  federal: "federal",
  state: "state_and_local",
  city: "city_government",
};

const KIND_ORDER: Record<PlaceKind, number> = { federal: 0, state: 1, city: 2 };

export function deriveIndex(places: readonly PlaceFile[]): IndexEntry[] {
  return places
    .map((file) => {
      const lead = headline(file, SCOPE_FOR[file.place.kind]);
      return {
        id: file.place.id,
        kind: file.place.kind,
        name: file.place.name,
        slug: file.place.slug,
        latestYear: lead?.year ?? null,
        spendingPerResident:
          lead?.perResident === null || lead === null ? null : Math.round(lead.perResident),
      };
    })
    .sort(
      (a, b) =>
        KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
    );
}
