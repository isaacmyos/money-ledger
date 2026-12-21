// Following one government across Census's two ID schemes.
//
// From 2017 the finance files key a government by a 12-digit ID: FIPS state (2), type (1),
// county area (3) and a 6-digit unit number. Before 2017 they used a 14-digit ID that numbers the
// states alphabetically (pipeline/cities/units.ts). ASPEP's unit files and F-33 before 2022 use
// the 14-digit scheme in every year, and from 2021 ASPEP adds the 6-digit unit number beside it,
// so its 2021-2025 directories are a crosswalk from the old ID to the new one. A government the
// crosswalk misses (ASPEP lists only governments with employees) is matched by type, county area
// and name, and only when exactly one government fits. One the crosswalk and the name both miss
// keeps its 14-digit ID: it was dissolved or merged before 2017.

import { titleCase } from "../cities/names.ts";

/**
 * Census's capitals, readably, with its abbreviations spelled out:
 * "AITKIN IND SCH DIST 1" -> "Aitkin Independent School District 1".
 */
export function displayName(name: string): string {
  const spelled = name
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase()
    .replace(/\bIND SCH DIST\b/g, "INDEPENDENT SCHOOL DISTRICT")
    .replace(/\bSPL SCH DIST\b/g, "SPECIAL SCHOOL DISTRICT")
    .replace(/\bSCH DIST\b/g, "SCHOOL DISTRICT")
    .replace(/\bSPEC ED COOP\b/g, "SPECIAL EDUCATION COOPERATIVE")
    .replace(/\bHGHTS\b/g, "HEIGHTS")
    .replace(/\bTWP\b/g, "TOWNSHIP")
    .replace(/\bJT\b/g, "JOINT");
  return titleCase(spelled)
    .replace(/\b(Isd|Ssd|Usd|Isd)\b/g, (w) => w.toUpperCase())
    .replace(/\bMc([a-z])/g, (_, c: string) => `Mc${c.toUpperCase()}`);
}

export interface Known {
  /** 12-digit ID. */
  id: string;
  name: string;
  countyName: string;
}

/** Census's names, compared without case, punctuation or spacing. */
export const nameKey = (name: string): string => name.toUpperCase().replace(/[^A-Z0-9]/g, "");

export class Crosswalk {
  /** 14-digit ID -> 12-digit ID. */
  private readonly old = new Map<string, string>();
  /** "<fips state><type><6-digit unit>" -> 12-digit ID. */
  private readonly bySix = new Map<string, string>();
  /** "<fips state><type>|<county>|<name>" -> 12-digit IDs. */
  private readonly byName = new Map<string, string[]>();

  constructor(known: Iterable<Known>) {
    for (const k of known) {
      this.bySix.set(k.id.slice(0, 3) + k.id.slice(6), k.id);
      const key = `${k.id.slice(0, 3)}|${nameKey(k.countyName)}|${nameKey(k.name)}`;
      this.byName.set(key, [...(this.byName.get(key) ?? []), k.id]);
    }
  }

  /** The 12-digit ID for a 6-digit unit number in a state and type, if known. */
  fromSix(fipsState: string, type: string, six: string): string | undefined {
    return this.bySix.get(fipsState + type + six);
  }

  /** Record an ASPEP directory line that carries both IDs (2021 on). */
  learn(oldId: string, fipsState: string, six: string): void {
    // Lines with a supplement or sub code are agencies of a government, not governments.
    if (!oldId.endsWith("00000")) return;
    const id = this.fromSix(fipsState, oldId.charAt(2), six);
    if (id !== undefined) this.old.set(oldId, id);
  }

  /** The 12-digit ID for a 14-digit one: by the crosswalk, then by a unique name match. */
  resolve(oldId: string, fipsState: string, name: string, countyName: string): string | undefined {
    const hit = this.old.get(oldId);
    if (hit !== undefined) return hit;
    const key = `${fipsState}${oldId[2]}|${nameKey(countyName)}|${nameKey(name)}`;
    const ids = this.byName.get(key);
    return ids?.length === 1 ? ids[0] : undefined;
  }
}
