// Where an agency's joined page is (/<place>/agencies/<slug>/, pages/agencies.ts) and which page a
// row of another layer leads to: a checkbook row id, a budget line key or a payroll agency id, by
// the place's crosswalk (data/agencies/<id>.json). Kept apart from the page so the Payees,
// Budget and Workforce tabs can link to it without importing the page.
import {
  AGENCY_LAYERS,
  MIN_LAYERS,
  type AgencyCrosswalk,
  type AgencyLayer,
} from "../../schema/agencies.ts";
import type { PlaceFile } from "../../schema/types.ts";
import type { SiteData } from "./data.ts";
import { layersWithData, placeAgencies } from "./agency-join.ts";
import { extraData } from "./extras-data.ts";

export function agencyCrosswalk(data: SiteData, placeId: string): AgencyCrosswalk | null {
  return extraData(data).agencies?.get(placeId) ?? null;
}

export const agencyPageHref = (c: { file: PlaceFile }, slug: string): string =>
  `/${c.file.place.slug}/agencies/${slug}/`;

type Lookup = Record<AgencyLayer, Map<string, string>>;
const lookups = new WeakMap<AgencyCrosswalk, Lookup>();

/** Only the agencies with a page: figures in two or more layers once joined (agency-join.ts). */
function lookup(c: { file: PlaceFile; data: SiteData }, x: AgencyCrosswalk): Lookup {
  const hit = lookups.get(x);
  if (hit !== undefined) return hit;
  const out: Lookup = { checkbook: new Map(), budget: new Map(), payroll: new Map() };
  const paged = new Set(
    placeAgencies(c.data, c.file)
      .filter((a) => layersWithData(a) >= MIN_LAYERS)
      .map((a) => a.entry.slug),
  );
  for (const a of x.agencies.filter((e) => paged.has(e.slug)))
    for (const layer of AGENCY_LAYERS) {
      const ref = a[layer];
      if (ref !== null)
        for (const id of "ids" in ref ? ref.ids : ref.keys) out[layer].set(id, a.slug);
    }
  lookups.set(x, out);
  return out;
}

/** The agency page a layer's row belongs to, or null when the crosswalk doesn't list it. */
export function agencyPageFor(
  c: { file: PlaceFile; data: SiteData },
  layer: AgencyLayer,
  id: string,
): string | null {
  const x = agencyCrosswalk(c.data, c.file.place.id);
  const slug = x === null ? undefined : lookup(c, x)[layer].get(id);
  return slug === undefined ? null : agencyPageHref(c, slug);
}
