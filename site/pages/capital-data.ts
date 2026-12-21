// A place's capital file (data/capital/<id>.json, schema/capital.ts), its gap entry, its page's
// address, and how its agency names join the place's agency pages: a capital agency joins an
// agency when its key equals one of the agency's keys under the crosswalk's own normalization,
// and no other agency has that key (the rule contracts-data.ts and findings-depth-data.ts use).
// Nothing is fuzzy-matched.
import type { AgencyEntry } from "../../schema/agencies.ts";
import type {
  CapitalAgency,
  CapitalDataset,
  CapitalFile,
  CapitalPeriod,
} from "../../schema/capital.ts";
import type { Gap } from "../../schema/gaps.ts";
import type { PlaceFile } from "../../schema/types.ts";
import type { SiteData } from "./data.ts";
import { layerFile } from "./extras-data.ts";
import { agencyNameMatcher } from "./findings-depth-data.ts";
import { lastOf } from "../../shared/must.ts";

export function capitalFile(data: SiteData, placeId: string): CapitalFile | null {
  return layerFile(data, "capital", placeId);
}

export function capitalGap(data: SiteData, placeId: string): Gap | undefined {
  return data.gaps?.get(`${placeId} capital`);
}

/** Under the place's Budget tab. */
export const capitalHref = (c: { file: PlaceFile }): string =>
  `/${c.file.place.slug}/budget/capital/`;

/** The period a dataset's lists lead with: its latest that isn't planned, else its latest. */
export function leadCapitalPeriod(d: CapitalDataset): CapitalPeriod {
  return [...d.periods].reverse().find((p) => !p.planned) ?? lastOf(d.periods);
}

/** What the page is, by its datasets: "Capital budget", "Capital plan", "Capital projects". */
export function capitalTitle(f: CapitalFile): string {
  const kinds = new Set(f.datasets.map((d) => d.record));
  if (kinds.size === 1 && kinds.has("capital_plan")) return "Capital plan";
  if (kinds.size === 1 && kinds.has("active_projects")) return "Capital projects";
  return "Capital budget";
}

export interface AgencyCapital {
  dataset: CapitalDataset;
  /** The source's own spellings that joined. */
  names: string[];
  periods: { period: CapitalPeriod; rows: CapitalAgency[] }[];
}

/** An agency's lines in each dataset, by the crosswalk's exact keys. */
export function agencyCapital(
  data: SiteData,
  file: PlaceFile,
  entry: AgencyEntry,
  all: readonly AgencyEntry[],
): AgencyCapital[] {
  const f = capitalFile(data, file.place.id);
  if (f === null) return [];
  const isMine = agencyNameMatcher(file, entry, all);
  const out: AgencyCapital[] = [];
  for (const d of f.datasets) {
    const names = new Set<string>();
    const periods: AgencyCapital["periods"] = [];
    for (const p of d.periods) {
      const rows = p.byAgency.filter((a) => isMine(a.name));
      if (rows.length === 0) continue;
      for (const r of rows) names.add(r.name);
      periods.push({ period: p, rows });
    }
    if (periods.length > 0) out.push({ dataset: d, names: [...names], periods });
  }
  return out;
}
