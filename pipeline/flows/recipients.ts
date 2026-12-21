// Split a city's federal money by who received it, so a city is credited only with what went to
// its own government. A state capital's place-of-performance total includes state agencies that
// run statewide programs (Austin: $10 billion of grants), which says nothing about the city.
//
// - city_government: obligations to the city government, whatever business categories the
//   transactions carry. A recipient is the city government when either
//   (1) its UEI is in the city's SAM family: the UEI of the city's own single audit in the Federal
//       Audit Clearinghouse, that UEI's SAM parent, and every UEI registered under either; or
//   (2) its name is the city government's legal name from that audit ("CITY OF HOUSTON", also
//       written "HOUSTON, CITY OF"), alone or followed by a department ("CITY OF PHOENIX AVIATION
//       DEPARTMENT"), but never a name that adds an authority, district, commission or
//       corporation, which are separate bodies. SAM's hierarchy is incomplete (Houston's
//       departments are registered on their own), so names fill the gaps.
//   Each matched recipient is listed in the file with how it matched, so the headline can be
//   checked line by line.
// - other_local_public: the rest of the money to recipients tagged as local, tribal, territorial
//   or regional governments or authorities and commissions (school districts, counties, housing
//   and transit authorities).
// - state_government: the rest of the money to recipients tagged as state government (state
//   agencies located in the city).
// - everyone_else: the remainder of the place-of-performance total (universities, which
//   USAspending tags as higher education rather than government, nonprofits, businesses and
//   individuals).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FLOW_TYPES, RECIPIENT_SPLIT, type RecipientSplit } from "../../schema/flows.ts";
import { sha256Hex } from "../lib/hash.ts";
import {
  childUeis,
  type Filters,
  filtersFor,
  geography,
  recipientIds,
  recipientParent,
  recipients,
} from "./api.ts";
import { AWARD_TYPE_CODES, GOVERNMENT_TAGS } from "./awardTypes.ts";
import { ROOT } from "./config.ts";
import type { RecordedContext } from "../lib/fetch/index.ts";
import type { PlaceRef } from "./places.ts";
import { apportionTo, sumOf } from "./rounding.ts";
import { facFileSchema } from "../../schema/transparency-fac.ts";
import { parseJson } from "../../shared/read-json.ts";
import { itemAt } from "../../shared/must.ts";

export const FAC_FILE = "data/transparency/fac-single-audit.json";

/** Every award type counted for a place (direct payments are national only). */
const ALL_CODES = FLOW_TYPES.flatMap((type) => AWARD_TYPE_CODES[type]);
const STATE_TAG = GOVERNMENT_TAGS.state_government;
const OTHER_PUBLIC_TAGS = Object.values(GOVERNMENT_TAGS).filter((tag) => tag !== STATE_TAG);
/** UEIs per search: USAspending answers 503 to longer text searches. The searches are disjoint, so they add. */
const SEARCH_CHUNK = 5;

/** State capitals among the cities (place IDs): their totals carry statewide programs. */
export const STATE_CAPITALS: ReadonlySet<string> = new Set([
  "0455000", // Phoenix
  "0541000", // Little Rock
  "0664000", // Sacramento
  "0820000", // Denver
  "1304000", // Atlanta
  "1517000", // Honolulu
  "1608830", // Boise
  "1836000", // Indianapolis
  "1921000", // Des Moines
  "2507000", // Boston
  "2836000", // Jackson
  "3755000", // Raleigh
  "3918000", // Columbus
  "4055000", // Oklahoma City
  "4459000", // Providence
  "4752004", // Nashville
  "4805000", // Austin
  "4967000", // Salt Lake City
  "5414600", // Charleston, WV
  "5613900", // Cheyenne
]);

export interface FacUeis {
  /** "<postal>|<city name as FAC lists it>" -> the city government's UEIs and auditee names */
  byCity: Map<string, { ueis: string[]; names: string[] }>;
  sha256: string;
  retrieved: string;
}

export function readFacUeis(path = join(ROOT, FAC_FILE)): FacUeis {
  const bytes = readFileSync(path);
  const parsed = parseJson(bytes.toString("utf8"), facFileSchema, path);
  const byCity = new Map<string, { ueis: string[]; names: string[] }>();
  for (const e of parsed.entries) {
    if (e.placeKind !== "city" || !e.state || !e.cityName) continue;
    const key = `${e.state}|${e.cityName}`;
    const city = byCity.get(key) ?? { ueis: [], names: [] };
    if (!city.ueis.includes(e.uei)) city.ueis.push(e.uei);
    if (!city.names.includes(e.auditeeName)) city.names.push(e.auditeeName);
    city.ueis.sort();
    city.names.sort();
    byCity.set(key, city);
  }
  return { byCity, sha256: sha256Hex(bytes), retrieved: parsed.retrieved };
}

export interface CityRecipient {
  name: string;
  uei: string | null;
  cents: number;
  matchedBy: "uei" | "name";
}

export interface RecipientSplitResult {
  dollars: Record<RecipientSplit, number>;
  /** The single-audit UEIs and their SAM parents. */
  cityGovernmentUeis: string[];
  /** Every UEI counted as the city government. */
  family: string[];
  /** The government's names matched against recipient names. */
  names: string[];
  /** Family members left out because their names don't name the city. */
  skipped: string[];
  /** Recipients counted as the city government, and how each was matched. */
  cityRecipients: CityRecipient[];
}

/** Upper case, "&" as AND, punctuation as spaces, no leading THE. */
export const normalizeName = (name: string): string =>
  name
    .toUpperCase()
    .replace(/&/g, " AND ")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .replace(/^THE /, "");

/**
 * The city government's names from its single-audit auditee names: the part before the state
 * ("City of Phoenix, Arizona" -> "CITY OF PHOENIX"), plus the inverted form Census and SAM also
 * use ("PHOENIX CITY OF").
 */
export function governmentNames(auditeeNames: string[], stateName: string, postal: string) {
  const names = new Set<string>();
  for (const raw of auditeeNames) {
    let name = normalizeName(raw);
    for (const state of [normalizeName(stateName), postal]) {
      const at = name.indexOf(` ${state}`);
      if (at > 0 && name.slice(0, at).includes(" OF ")) name = name.slice(0, at);
    }
    names.add(name);
    const m = /^(CITY AND COUNTY|CITY|MUNICIPALITY) OF (.+)$/.exec(name);
    if (m) names.add(`${m[2]} ${m[1]} OF`);
  }
  return [...names].sort();
}

const SEPARATE_BODY = /\b(AUTHORITY|DISTRICT|COMMISSION|CORPORATION|INC|LLC|FOUNDATION)\b/;

/**
 * Never the city government, however it was matched: a firm, a hospital, a housing authority, a
 * university or a trust. (Other authorities can be city agencies: Census counts the Wichita
 * Airport Authority's airport in the city's record. Municipal corporations such as Salt Lake City
 * Corporation are the city, and a single audit's own UEI always counts.) SAM's hierarchy files some under a city (Tucson's SAM
 * parent is a hospital company; Burlington's family holds its housing authority), and the name
 * rule took "City of Philadelphia Trustee under the Will of ..." (review round 2, R2-M1).
 */
const NOT_GOVERNMENT =
  /\b(HOUSING AUTHORITY|INC|LLC|LLP|FOUNDATION|HOSPITALS?|MEDICAL CENTER|UNIVERSITY|TRUSTEES?|TRUST)\b/;
export const isSeparateBody = (recipient: string): boolean =>
  NOT_GOVERNMENT.test(normalizeName(recipient));

const DEPARTMENT = /\b(DEPARTMENT|DEPT|OFFICE|OFC|MAYOR|MAYORS|BUREAU|ADMINISTRATION)\b/;

/**
 * A city department named with another form of the city's name ("NYC CONSUMER AFFAIRS DEPT",
 * "NEW YORK CITY DEPARTMENT OF CITYWIDE ADMINISTRATIVE SERVICES"; review round 2, R2-I6): the
 * prefix, then words that name a department, and nothing that makes it a separate body.
 */
export function isCityDepartment(recipient: string, prefixes: readonly string[]): boolean {
  const n = normalizeName(recipient);
  return prefixes.some((p) => {
    if (!n.startsWith(`${p} `)) return false;
    const rest = n.slice(p.length);
    return DEPARTMENT.test(rest) && !SEPARATE_BODY.test(rest) && !isSeparateBody(n);
  });
}

export function isGovernmentName(recipient: string, names: string[]): boolean {
  const n = normalizeName(recipient);
  return names.some((name) => {
    if (n === name) return true;
    if (!n.startsWith(`${name} `)) return false;
    return !SEPARATE_BODY.test(n.slice(name.length));
  });
}

const chunks = <T>(items: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size),
  );

/**
 * The city government's UEIs: its single-audit UEIs, their SAM parents, and their children. A SAM
 * parent that is plainly not a government (SAM lists a hospital company as the City of Tucson's
 * parent; review round 2, R2-M1) is still searched, so the cached requests stay the same, but it
 * and its children are `excluded`: they never count as the city.
 */
async function cityFamily(ctx: RecordedContext, city: PlaceRef, ueis: string[]) {
  const roots = new Set(ueis);
  const excluded = new Set<string>();
  for (const uei of ueis) {
    const ids = await recipientIds(ctx, uei, `recipient search ${uei} (${city.name} single audit)`);
    // The child-level record carries the SAM parent; a recipient-level record is the fallback.
    const record = ids.find((r) => r.level === "C") ?? ids.find((r) => r.level === "R");
    if (!record) continue;
    const profile = await recipientParent(ctx, record.id, `recipient profile ${uei}`);
    if (!profile.parentUei) continue;
    roots.add(profile.parentUei);
    if (isSeparateBody(profile.parentName ?? "") && !ueis.includes(profile.parentUei))
      excluded.add(profile.parentUei);
  }
  const family = new Set(roots);
  for (const root of roots) {
    // Only a parent-level UEI has children; asking for others is an error.
    const ids = await recipientIds(ctx, root, `recipient search ${root} (${city.name} family)`);
    if (!ids.some((r) => r.level === "P")) continue;
    for (const child of await childUeis(ctx, root, `children of ${root} (${city.name})`)) {
      family.add(child);
      if (excluded.has(root) && !ueis.includes(child)) excluded.add(child);
    }
  }
  return { roots: [...roots].sort(), family: [...family].sort(), excluded };
}

export async function splitByRecipient(
  ctx: RecordedContext,
  city: PlaceRef,
  location: NonNullable<Filters["place_of_performance_locations"]>,
  audit: { ueis: string[]; names: string[] },
  stateName: string,
  /** Words that name the city in recipient names ("MINNEAPOLIS", "NEW YORK", "NYC"). */
  cityWords: string[],
  /** Forms of the city's name that, followed by a department, name the city government. */
  departmentPrefixes: string[],
  totalCents: number,
  totalDollars: number,
): Promise<RecipientSplitResult> {
  if (audit.ueis.length === 0) throw new Error(`${city.name}: no single audit in ${FAC_FILE}`);
  const { roots, family, excluded } = await cityFamily(ctx, city, audit.ueis);
  const members = new Set(family.filter((u) => !excluded.has(u)));
  const names = governmentNames(audit.names, stateName, city.stateCode);
  const label = `all awards to ${city.name}`;
  const where = { place_of_performance_locations: location };

  // Candidate rows: searches by the family's UEIs and by the government's names. Each search is
  // repeated with the public and state tags, so the city's money can be taken out of those
  // categories exactly.
  const searches = [...chunks(family, SEARCH_CHUNK), ...names.map((n) => [n])];
  const matched = new Map<string, CityRecipient>();
  const skipped = new Set<string>();
  const taggedCents = { public: new Map<string, number>(), state: new Map<string, number>() };
  for (const [i, text] of searches.entries()) {
    const search = { ...where, recipient_search_text: text };
    const tagLabel = `${label}: city government search ${i + 1} (${text.join(" ")})`;
    for (const row of await recipients(ctx, filtersFor(ALL_CODES, search), tagLabel)) {
      const key = row.recipientId ?? `${row.uei}|${row.name}`;
      if (matched.has(key)) continue;
      // SAM's hierarchy has errors (Raleigh's family includes a state department), so a family
      // member counts only if its name names the city.
      const normalized = ` ${normalizeName(row.name)} `;
      const namesCity = cityWords.some((w) => normalized.includes(` ${w} `));
      const separate = isSeparateBody(row.name) && !audit.ueis.includes(row.uei ?? "");
      const byUei = row.uei !== null && members.has(row.uei) && namesCity && !separate;
      const byName =
        (isGovernmentName(row.name, names) && !separate) ||
        isCityDepartment(row.name, departmentPrefixes);
      if (!byUei && !byName) {
        if (row.uei !== null && members.has(row.uei)) skipped.add(`${row.name} (${row.uei})`);
        continue;
      }
      matched.set(key, {
        name: row.name,
        uei: row.uei,
        cents: row.cents,
        matchedBy: byUei ? "uei" : "name",
      });
    }
    for (const [group, tags] of [
      ["public", OTHER_PUBLIC_TAGS],
      ["state", [STATE_TAG]],
    ] as const) {
      const rows = await recipients(
        ctx,
        filtersFor(ALL_CODES, { ...search, recipient_type_names: [...tags] }),
        `${tagLabel}, tagged ${group}`,
      );
      for (const row of rows)
        taggedCents[group].set(row.recipientId ?? `${row.uei}|${row.name}`, row.cents);
    }
  }
  const cityRecipients = [...matched.values()].sort(
    (a, b) => b.cents - a.cents || a.name.localeCompare(b.name),
  );
  const cityCents = sumOf(cityRecipients.map((r) => r.cents));
  const cityTagged = (group: "public" | "state") =>
    sumOf([...matched.keys()].map((key) => taggedCents[group].get(key) ?? 0));

  const total = async (tags: string[], what: string) =>
    sumOf([
      ...(
        await geography(
          ctx,
          filtersFor(ALL_CODES, { ...where, recipient_type_names: tags }),
          "state",
          `${label}: ${what} recipients`,
        )
      ).values(),
    ]);
  const publicCents =
    (await total(OTHER_PUBLIC_TAGS, "local, tribal, regional and authority")) -
    cityTagged("public");
  const stateCents = (await total([STATE_TAG], "state government")) - cityTagged("state");

  const cents: Record<RecipientSplit, number> = {
    city_government: cityCents,
    other_local_public: publicCents,
    state_government: stateCents,
    everyone_else: totalCents - cityCents - publicCents - stateCents,
  };
  const apportioned = apportionTo(
    RECIPIENT_SPLIT.map((k) => cents[k]),
    totalDollars,
  );
  const dollars = Object.fromEntries(
    RECIPIENT_SPLIT.map((k, i) => [k, itemAt(apportioned, i)]),
  ) as Record<RecipientSplit, number>;
  return {
    dollars,
    cityGovernmentUeis: roots.filter((u) => !excluded.has(u)),
    family: family.filter((u) => !excluded.has(u)),
    names,
    cityRecipients,
    skipped: [...skipped].sort(),
  };
}
