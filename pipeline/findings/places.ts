// Which single audits the findings dataset covers: each state's, DC's and city's primary-government
// audits for its latest two audit years, as already identified in data/transparency/fac-single-audit.json.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { validateFacFile, type FacEntry } from "../../schema/transparency-fac.ts";
import { z } from "zod";
import { readJson } from "../../shared/read-json.ts";
import { cityList } from "../cities/list.ts";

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
  /** What the audits leave out, when they cover only part of the government. */
  scopeNote:
    ((audits: readonly { auditYear: number; totalFederalExpended: number }[]) => string) | null;
}

/** FAC names New York City "New York"; our place files say "New York City". */
const FAC_CITY_NAME: Readonly<Record<string, string>> = { "New York City": "New York" };

/**
 * Resubmissions: the transparency file times an audit from its first filing, and the findings come
 * from the filing in force. Tennessee filed its 2024 audit twice a week apart. Each is the same
 * auditee's audit of the same year (tests/transparency/fac-audits.test.ts checks it).
 */
export const RESUBMISSIONS: Readonly<Record<string, string>> = {
  "2024-06-GSAFAC-0000062368": "2024-06-GSAFAC-0000362954",
};

export const NEW_MEXICO_NOTE =
  "The Federal Audit Clearinghouse has no statewide single audit for New Mexico's state government for fiscal 2024 or 2025; its agencies file separate single audits, which this site doesn't combine.";

/** Millions of dollars in words: 701375734 -> "$701 million". */
const millions = (dollars: number): string =>
  `$${Math.round(dollars / 1e6).toLocaleString("en-US")} million`;

/**
 * Hawaii's state government files no single audit of the whole government: its departments file
 * their own, and the audit filed as the "State of Hawaii" is the Department of Accounting and
 * General Services's (data/raw/transparency/fac-general-entity-state-2023-2025.json lists the
 * others: Human Services F5SRLH4ZQGM4, Education SHCJHF9W2LN7, Health D2U8GUNKCHV7, the
 * Transportation divisions, the Judiciary and more). QA states-a, Hawaii row.
 */
export const PARTIAL_STATE_AUDIT: Readonly<
  Record<string, (audits: readonly { auditYear: number; totalFederalExpended: number }[]) => string>
> = {
  "15": (audits) => {
    const [latest, ...earlier] = audits;
    if (latest === undefined) throw new Error("Hawaii's partial audit note needs an audit");
    const spent = [
      `${millions(latest.totalFederalExpended)} of federal spending in fiscal ${latest.auditYear}`,
      ...earlier.map((a) => `${millions(a.totalFederalExpended)} in fiscal ${a.auditYear}`),
    ].join(" and ");
    return `Hawaii has no single audit of its whole state government: its departments file their own. The one shown here, filed by the Department of Accounting and General Services, covered ${spent}. The Departments of Human Services, Education, Health and Transportation, the Judiciary and other agencies file separate single audits, which this site doesn't combine, so these findings cover only part of the state's federal programs.`;
  },
};

const reportIdOf = (e: FacEntry): string => {
  const id = e.url.split("/").pop() ?? "";
  return RESUBMISSIONS[id] ?? id;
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
      const p = readJson(
        join(ROOT, "data/places", f),
        z.object({ place: z.object({ id: z.string(), name: z.string() }) }),
      );
      return [p.place.id, p.place.name] as [string, string];
    })
    .sort((a, b) => a[0].localeCompare(b[0]));
}

export function placeAudits(): PlaceAudits[] {
  const fac = validateFacFile(
    JSON.parse(readFileSync(join(ROOT, "data/transparency/fac-single-audit.json"), "utf8")),
    "fac-single-audit.json",
  );
  const cities: CityRow[] = readJson(join(ROOT, "data/cities.json"), cityList).cities;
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
      scopeNote: PARTIAL_STATE_AUDIT[fips] ?? null,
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
      scopeNote: null,
    });
  }
  return out;
}

export const allReportIds = (places: PlaceAudits[]): string[] =>
  [...new Set(places.flatMap((p) => p.reportIds))].sort();
