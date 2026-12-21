// A place's contracts file (data/contracts/<id>.json, schema/contracts.ts), its gap entry, and how
// its agency names join the place's agency pages: a contracts agency joins an agency when its key
// equals one of the agency's keys under the crosswalk's own normalization, and no other agency has
// that key (the rule findings-depth-data.ts uses for pass-through names). Nothing is fuzzy-matched.
import type { AgencyEntry } from "../../schema/agencies.ts";
import type { ContractDataset, ContractPeriod, ContractsFile } from "../../schema/contracts.ts";
import type { Gap } from "../../schema/gaps.ts";
import type { PlaceFile } from "../../schema/types.ts";
import type { SiteData } from "./data.ts";
import { layerFile } from "./extras-data.ts";
import { agencyNameMatcher } from "./findings-depth-data.ts";
import { lastOf } from "../../shared/must.ts";

export function contractsFile(data: SiteData, placeId: string): ContractsFile | null {
  return layerFile(data, "contracts", placeId);
}

export function contractsGap(data: SiteData, placeId: string): Gap | undefined {
  return data.gaps?.get(`${placeId} contracts`);
}

export const contractsHref = (c: { file: PlaceFile }): string =>
  `/${c.file.place.slug}/agencies/contracts/`;

/** The period a dataset's lists lead with: its latest complete one, else its latest. */
export function leadPeriod(d: ContractDataset): ContractPeriod {
  return [...d.periods].reverse().find((p) => p.complete) ?? lastOf(d.periods);
}

/** The record in words: "contracts", "purchasing". */
export const recordWord = (d: ContractDataset): string =>
  d.record === "purchasing"
    ? "purchasing"
    : d.record === "purchase_orders"
      ? "purchase orders"
      : "contracts";

/** The page's title: "Contracts", or what all its datasets are ("Purchasing", "Purchase orders"). */
export function contractsTitle(f: ContractsFile): string {
  const kinds = new Set(f.datasets.map((d) => d.record));
  if (kinds.size === 1 && kinds.has("purchasing")) return "Purchasing";
  if (kinds.size === 1 && kinds.has("purchase_orders")) return "Purchase orders";
  return "Contracts";
}

/** The amount in words, for a column head. */
export const valueWord = (d: ContractDataset): string =>
  d.value === "ceiling"
    ? "Most it may pay"
    : d.value === "committed"
      ? d.record === "purchase_orders"
        ? "Ordered"
        : "Purchasing"
      : "Awarded";

export interface AgencyContractYear {
  label: string;
  year: number;
  complete: boolean;
  amount: number;
  count: number;
}

export interface AgencyContracts {
  dataset: ContractDataset;
  /** The source's own spellings that joined. */
  names: string[];
  years: AgencyContractYear[];
}

/** An agency's rows in each dataset, by the crosswalk's exact keys. */
export function agencyContracts(
  data: SiteData,
  file: PlaceFile,
  entry: AgencyEntry,
  all: readonly AgencyEntry[],
): AgencyContracts[] {
  const f = contractsFile(data, file.place.id);
  if (f === null) return [];
  const isMine = agencyNameMatcher(file, entry, all);
  const out: AgencyContracts[] = [];
  for (const d of f.datasets) {
    const names = new Set<string>();
    const years: AgencyContractYear[] = [];
    for (const p of d.periods) {
      const rows = (p.byAgency ?? []).filter((a) => isMine(a.name));
      if (rows.length === 0) continue;
      for (const r of rows) names.add(r.name);
      years.push({
        label: p.label,
        year: p.year,
        complete: p.complete,
        amount: rows.reduce((s, r) => s + r.amount, 0),
        count: rows.reduce((s, r) => s + r.count, 0),
      });
    }
    if (years.length > 0) out.push({ dataset: d, names: [...names], years });
  }
  return out;
}
