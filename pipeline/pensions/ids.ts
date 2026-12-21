// Which government runs each local system. Census's 2019 pension id file gives each system's
// 14-digit government code in the pre-2017 code system (alphabetical state code, type, county,
// unit, then a supplement for the dependent agency); its first nine digits name the parent
// government. Census's 2016 finance directory (Fin_GID_2016.txt) uses the same codes and names
// every government, so a city's nine-digit code finds its pension systems.
import { fipsFromCensusAlphaCode } from "../census/states.ts";
import { findEntry, readZip } from "../lib/zip.ts";
import { capture, firstOf } from "../../shared/must.ts";

/** PID6 -> the nine-digit code of the government that sponsors the system. */
export type ParentIds = ReadonlyMap<string, string>;

export function parseIdFile(bytes: Buffer): ParentIds {
  const out = new Map<string, string>();
  for (const line of bytes.toString("latin1").split(/\r?\n/)) {
    if (line.trim() === "") continue;
    const m = /^\d{3}(\d{6}) (\d{14}) \S/.exec(line);
    if (!m) throw new Error(`Unexpected 2019 pension id row: ${line}`);
    out.set(capture(m, 1), capture(m, 2).slice(0, 9));
  }
  return out;
}

export interface Government {
  /** Nine-digit code: alphabetical state code, type, county, unit. */
  parentId: string;
  name: string;
  /** Two-digit state FIPS code. */
  stateFips: string;
  /** Five-digit FIPS place code, or "" for governments that aren't places. */
  placeFips: string;
}

/** Fin_GID_2016.txt, positions as in the 2016 public-use technical documentation. */
export function parseGovernmentDirectory(zip: Buffer): Government[] {
  const text = findEntry(readZip(zip), /^Fin_GID_2016\.txt$/)
    .read()
    .toString("latin1");
  const out: Government[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === "") continue;
    const id = line.slice(0, 14);
    if (!/^\d{14}$/.test(id)) throw new Error(`Unexpected Fin_GID row: ${line}`);
    const stateFips = fipsFromCensusAlphaCode(id.slice(0, 2));
    if (!stateFips) throw new Error(`Unknown Census state code in ${id}`);
    out.push({
      parentId: id.slice(0, 9),
      name: line.slice(14, 78).trim(),
      stateFips,
      placeFips: line.slice(118, 123).trim(),
    });
  }
  return out;
}

/**
 * The city government's directory entry: by the name Census's finance files use for it, else by
 * its FIPS place code. Only county (1) and municipal (2) governments qualify, so a city and its
 * housing authority or school district are never confused.
 */
export function findCityGovernment(
  directory: readonly Government[],
  cityId: string,
  financeName: string,
): Government {
  const general = directory.filter(
    (g) => g.stateFips === cityId.slice(0, 2) && (g.parentId[2] === "1" || g.parentId[2] === "2"),
  );
  const byName = general.filter((g) => g.name === financeName);
  const matches =
    byName.length > 0 ? byName : general.filter((g) => g.placeFips === cityId.slice(2));
  if (matches.length !== 1)
    throw new Error(`${cityId} ${financeName}: ${matches.length} matches in Fin_GID_2016`);
  return firstOf(matches);
}
