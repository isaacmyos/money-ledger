// The two records beside a place's own single audit: its subrecipients' single audits
// (data/subrecipients/) and its state auditor's recent reports (data/auditor-reports/), and how
// each joins a place's agencies. A pass-through name or a report's agency joins an agency when its
// key equals one of the agency's keys under the crosswalk's own normalization
// (pipeline/agencies/normalize.ts): the same exact rule the agency pages use for finding phrases.
import type { AgencyEntry } from "../../schema/agencies.ts";
import type { AuditorReport, AuditorReportsFile } from "../../schema/auditor-reports.ts";
import type { PassThroughName, SubrecipientsFile } from "../../schema/subrecipients.ts";
import type { PlaceFile } from "../../schema/types.ts";
import { agencyKey } from "../../pipeline/agencies/normalize.ts";
import { MONTHS } from "../../pipeline/lib/months.ts";
import type { SiteData } from "./data.ts";
import { extraData } from "./extras-data.ts";

export function subrecipientsOf(data: SiteData, placeId: string): SubrecipientsFile | null {
  return extraData(data).subrecipients?.get(placeId) ?? null;
}

export function auditorReportsOf(data: SiteData, placeId: string): AuditorReportsFile | null {
  return extraData(data).auditorReports?.get(placeId) ?? null;
}

/** "2026-12-10" -> "December 10, 2026"; "2026-11" -> "November 2026"; "2026" stays. */
export function reportDateWords(d: string): string {
  const m = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(d);
  if (m === null) return d;
  const month = m[2] === undefined ? undefined : MONTHS[Number(m[2]) - 1];
  if (month === undefined) return m[1]!;
  return m[3] === undefined ? `${month} ${m[1]}` : `${month} ${Number(m[3])}, ${m[1]}`;
}

/** The words the crosswalk sets aside for a place (pipeline/agencies/layers.ts). */
const placeWords = (file: PlaceFile): { names: string[] } => ({
  names:
    file.place.kind === "state"
      ? [file.place.name, file.place.slug.split("/")[0]!]
      : [file.place.name],
});

const keyCache = new WeakMap<AgencyEntry, Set<string>>();
const ownerCache = new WeakMap<readonly AgencyEntry[], Map<string, number>>();

/** How many of a place's agencies have each key: computed once per crosswalk. */
function keyOwners(all: readonly AgencyEntry[], file: PlaceFile): Map<string, number> {
  const hit = ownerCache.get(all);
  if (hit !== undefined) return hit;
  const out = new Map<string, number>();
  for (const a of all) for (const k of keysOf(a, file)) out.set(k, (out.get(k) ?? 0) + 1);
  ownerCache.set(all, out);
  return out;
}

/** Every key of an agency: its name and each layer's spellings. */
function keysOf(e: AgencyEntry, file: PlaceFile): Set<string> {
  const hit = keyCache.get(e);
  if (hit !== undefined) return hit;
  const keys = computeKeys(e, file);
  keyCache.set(e, keys);
  return keys;
}

function computeKeys(e: AgencyEntry, file: PlaceFile): Set<string> {
  const names = [
    e.name,
    ...(e.checkbook?.names ?? []),
    ...(e.budget?.names ?? []),
    ...(e.payroll?.names ?? []),
  ];
  return new Set(names.map((n) => agencyKey(n, placeWords(file))).filter((k) => k !== ""));
}

export interface AgencyPassThrough {
  auditYear: number;
  name: PassThroughName;
}

export interface AgencyDepth {
  /** The pass-through names that are this agency, each year newest first. */
  passThrough: AgencyPassThrough[];
  /** The state auditor's reports that name it as an audited agency, newest first. */
  reports: AuditorReport[];
}

/**
 * What the two records hold for one agency. A key two agencies share joins neither, as in the
 * crosswalk (pipeline/agencies/findings.ts).
 */
export function agencyDepth(
  data: SiteData,
  file: PlaceFile,
  entry: AgencyEntry,
  all: readonly AgencyEntry[],
): AgencyDepth {
  const sub = subrecipientsOf(data, file.place.id);
  const reports = auditorReportsOf(data, file.place.id);
  if (sub === null && reports === null) return { passThrough: [], reports: [] };
  const owners = keyOwners(all, file);
  const mine = keysOf(entry, file);
  const shared = new Set([...mine].filter((k) => (owners.get(k) ?? 0) > 1));
  const isMine = (name: string): boolean => {
    const k = agencyKey(name, placeWords(file));
    return k !== "" && mine.has(k) && !shared.has(k);
  };
  return {
    passThrough: (sub?.years ?? []).flatMap((y) =>
      y.byPassThrough
        .filter((p) => isMine(p.name))
        .map((name) => ({ auditYear: y.auditYear, name })),
    ),
    reports: (reports?.reports ?? []).filter((r) => r.agencies.some(isMine)),
  };
}

/** The same keys, for the other records joined to agency pages by name (contracts-data.ts). */
export { keysOf as agencyKeysOf, keyOwners as agencyKeyOwners, placeWords };
