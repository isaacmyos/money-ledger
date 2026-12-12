// Which single audits the findings dataset covers: each state's, DC's and city's primary-government
// audits for its latest two audit years, as already identified in data/transparency/fac-single-audit.json.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { validateFacFile, type FacEntry } from "../transparency/audits.ts";

const ROOT = join(import.meta.dirname, "..", "..");

export interface PlaceAudits {
  placeId: string;
  kind: "state" | "city";
  name: string;
  state: string | null;
  /** FAC report IDs, newest audit year first. */
  reportIds: string[];
  /** Why a place has no audit in the dataset, when it has none. */
  missingNote: string | null;
}

/** FAC names New York City "New York"; our place files say "New York City". */
const FAC_CITY_NAME: Readonly<Record<string, string>> = { "New York City": "New York" };

/**
 * Report replacements. Des Moines's Municipal Housing Agency files under the city's UEI, and the
 * transparency file kept its earlier filing; the city's own audits are these. Tennessee filed its
 * 2024 audit twice a week apart; the later filing is the one in force.
 */
const REPLACE: Readonly<Record<string, string>> = {
  "2025-06-GSAFAC-0000405292": "2025-06-GSAFAC-0000422829",
  "2024-06-GSAFAC-0000359773": "2024-06-GSAFAC-0000367481",
  "2024-06-GSAFAC-0000062368": "2024-06-GSAFAC-0000362954",
};

export const NEW_MEXICO_NOTE =
  "The Federal Audit Clearinghouse has no statewide single audit for New Mexico for these years; its state agencies file separate single audits, which this dataset does not combine.";

const reportIdOf = (e: FacEntry): string => {
  const id = e.url.split("/").pop() ?? "";
  return REPLACE[id] ?? id;
};

interface CityRow {
  id: string;
  name: string;
  state: string;
}

/** The 50 states and DC: two-digit place files under data/places/. */
function states(): [string, string][] {
  return readdirSync(join(ROOT, "data/places"))
    .filter((f) => /^\d{2}\.json$/.test(f))
    .map((f) => {
      const p = JSON.parse(readFileSync(join(ROOT, "data/places", f), "utf8")) as {
        place: { id: string; name: string };
      };
      return [p.place.id, p.place.name] as [string, string];
    })
    .sort((a, b) => a[0].localeCompare(b[0]));
}

export function placeAudits(): PlaceAudits[] {
  const fac = validateFacFile(
    JSON.parse(readFileSync(join(ROOT, "data/transparency/fac-single-audit.json"), "utf8")),
    "fac-single-audit.json",
  );
  const cities = (
    JSON.parse(readFileSync(join(ROOT, "data/cities.json"), "utf8")) as { cities: CityRow[] }
  ).cities;
  const byYear = (a: FacEntry, b: FacEntry): number => b.auditYear - a.auditYear;
  const out: PlaceAudits[] = [];
  for (const [fips, name] of states()) {
    const entries = fac.entries.filter((e) => e.placeKind === "state" && e.fips === fips);
    out.push({
      placeId: fips,
      kind: "state",
      name,
      state: null,
      reportIds: entries.sort(byYear).map(reportIdOf),
      missingNote:
        entries.length === 0 ? (fips === "35" ? NEW_MEXICO_NOTE : "No audit found.") : null,
    });
  }
  for (const c of cities) {
    const facName = FAC_CITY_NAME[c.name] ?? c.name;
    const entries = fac.entries.filter(
      (e) => e.placeKind === "city" && e.cityName === facName && e.state === c.state,
    );
    if (entries.length === 0) throw new Error(`${c.name}, ${c.state}: no FAC audit identified`);
    out.push({
      placeId: c.id,
      kind: "city",
      name: c.name,
      state: c.state,
      reportIds: entries.sort(byYear).map(reportIdOf),
      missingNote: null,
    });
  }
  return out;
}

export const allReportIds = (places: PlaceAudits[]): string[] =>
  [...new Set(places.flatMap((p) => p.reportIds))].sort();
