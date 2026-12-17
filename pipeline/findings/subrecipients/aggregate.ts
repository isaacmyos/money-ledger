// From one audit year's FAC rows to each covered government's subrecipient counts. Pure: run.ts
// reads the rows and writes the files, the tests feed it small cached samples.
import type {
  PassThroughName,
  SubFindingCounts,
  Subrecipient,
  SubrecipientYear,
} from "../../../schema/subrecipients.ts";
import type { PassRow, SubFindingRow, SubGeneralRow } from "./fetch.ts";
import { type How, type Matcher, normalize } from "./match.ts";
import type { Target } from "./targets.ts";

const FAC = "https://app.fac.gov/dissemination/summary";
export const LARGEST = 10;
export const NAMES = 40;

const ENTITY = new Set(["local", "non-profit", "higher-ed", "tribal", "state"]);

/**
 * A name of two words, or two with a middle initial, and no word an organization uses: kept out
 * of the lists, in case it is a person's. FAC's auditees are entities; this is a second guard.
 */
const ORG_WORDS =
  /\b(inc|llc|corp|corporation|company|co|center|centre|council|county|city|town|village|township|district|school|schools|university|college|academy|institute|foundation|association|society|services?|church|ministries|hospital|health|clinic|authority|agency|department|board|commission|tribe|tribal|nation|community|program|project|partnership|alliance|coalition|network|house|homes?|housing|league|club|fund|trust|cooperative|union|federation|group|organization|area|region|regional|state|county's|partners|outreach|care|ymca|ywca)\b/i;
export function looksLikePerson(name: string): boolean {
  return /^[A-Z][a-z]+(?: [A-Z]\.?)? [A-Z][a-z]+$/.test(name.trim()) && !ORG_WORDS.test(name);
}

interface Finding {
  key: string; // report_id + reference number
  awards: Set<string>;
  mw: boolean;
  sd: boolean;
  qc: boolean;
  repeat: boolean;
}

const zero = (): SubFindingCounts => ({
  findings: 0,
  materialWeaknesses: 0,
  significantDeficiencies: 0,
  questionedCosts: 0,
  repeatFindings: 0,
});

function countOf(findings: Iterable<Finding>): SubFindingCounts {
  const c = zero();
  for (const f of findings) {
    c.findings++;
    if (f.mw) c.materialWeaknesses++;
    if (f.sd) c.significantDeficiencies++;
    if (f.qc) c.questionedCosts++;
    if (f.repeat) c.repeatFindings++;
  }
  return c;
}

const dollars = (v: string | number | null): number =>
  v === null || v === "" ? 0 : Math.round(Number(v));

/** The report ids FAC still serves as the filing in force (resubmissions replace earlier ones). */
export function inForce(general: readonly SubGeneralRow[]): Map<string, SubGeneralRow> {
  return new Map(
    general
      .filter((g) => !(g.resubmission_status ?? "").startsWith("deprecated"))
      .map((g) => [g.report_id, g]),
  );
}

export interface YearInput {
  year: number;
  pass: readonly PassRow[];
  general: readonly SubGeneralRow[];
  findings: readonly SubFindingRow[];
}

export interface Exclusions {
  /** Each place's own single audits (its primary government's reports). */
  ownReports: ReadonlyMap<string, ReadonlySet<string>>;
}

/** A name that starts like a place's but wasn't accepted, for the review report. */
export interface Unmatched {
  placeId: string;
  key: string;
  name: string;
  reports: number;
}

export interface YearResult {
  byPlace: Map<string, SubrecipientYear>;
  unmatched: Unmatched[];
  /** Rows matched, by how. */
  how: Record<How, number>;
}

/** Whether a place leaves an auditee out: its own audits, and a state's own agencies filing apart. */
function excluded(t: Target, g: SubGeneralRow, ex: Exclusions): boolean {
  if (ex.ownReports.get(t.placeId)?.has(g.report_id) === true) return true;
  return t.kind === "state" && g.entity_type === "state" && g.auditee_state === t.postal;
}

export function aggregateYear(
  input: YearInput,
  all: readonly Target[],
  m: Matcher,
  ex: Exclusions,
): YearResult {
  const general = inForce(input.general);
  // Findings by report, one per reference number, flags from any of its rows.
  const findingsByReport = new Map<string, Map<string, Finding>>();
  for (const r of input.findings) {
    if (!general.has(r.report_id)) continue;
    const byRef = findingsByReport.get(r.report_id) ?? new Map<string, Finding>();
    findingsByReport.set(r.report_id, byRef);
    const f = byRef.get(r.reference_number) ?? {
      key: `${r.report_id} ${r.reference_number}`,
      awards: new Set<string>(),
      mw: false,
      sd: false,
      qc: false,
      repeat: false,
    };
    f.awards.add(r.award_reference);
    f.mw ||= r.is_material_weakness === "Y";
    f.sd ||= r.is_significant_deficiency === "Y";
    f.qc ||= r.is_questioned_costs === "Y";
    f.repeat ||= r.is_repeat_finding === "Y";
    byRef.set(r.reference_number, f);
  }

  // place -> auditee UEI -> its reports and the awards that came through the place, by name key.
  interface Sub {
    reports: Map<string, SubGeneralRow>;
    awards: Map<string, Set<string>>; // report_id -> award refs
    byKey: Map<string, Map<string, Set<string>>>; // name key -> report_id -> award refs
  }
  const places = new Map<string, Map<string, Sub>>();
  const spellings = new Map<string, Map<string, Map<string, number>>>(); // place -> key -> raw -> n
  const hows = new Map<string, Map<string, How>>(); // place -> key -> how
  const how: Record<How, number> = { normalized: 0, alias: 0 };
  const near = new Map<string, Map<string, { name: string; reports: Set<string> }>>();
  const starts = all.map((t) => ({
    t,
    heads: t.kind === "state" ? [t.name.toLowerCase()] : [`city of ${t.name.toLowerCase()}`],
  }));

  for (const r of input.pass) {
    const g = general.get(r.report_id);
    if (g === undefined || r.passthrough_name === null) continue;
    const hits = m.match(r.passthrough_name, g.auditee_state);
    const key = normalize(r.passthrough_name).name;
    if (hits.length === 0) {
      for (const s of starts)
        if (s.heads.some((h) => key === h || key.startsWith(`${h} `))) {
          const byKey = near.get(s.t.placeId) ?? new Map();
          near.set(s.t.placeId, byKey);
          const e = byKey.get(key) ?? { name: r.passthrough_name, reports: new Set<string>() };
          e.reports.add(r.report_id);
          byKey.set(key, e);
        }
      continue;
    }
    for (const { target, how: h } of hits) {
      if (excluded(target, g, ex)) continue;
      how[h]++;
      const subs = places.get(target.placeId) ?? new Map<string, Sub>();
      places.set(target.placeId, subs);
      const uei = g.auditee_uei || g.report_id;
      const sub = subs.get(uei) ?? { reports: new Map(), awards: new Map(), byKey: new Map() };
      subs.set(uei, sub);
      sub.reports.set(g.report_id, g);
      const awards = sub.awards.get(g.report_id) ?? new Set<string>();
      awards.add(r.award_reference);
      sub.awards.set(g.report_id, awards);
      const k = sub.byKey.get(key) ?? new Map<string, Set<string>>();
      const ka = k.get(g.report_id) ?? new Set<string>();
      ka.add(r.award_reference);
      k.set(g.report_id, ka);
      sub.byKey.set(key, k);
      const sp = spellings.get(target.placeId) ?? new Map<string, Map<string, number>>();
      spellings.set(target.placeId, sp);
      const raw = sp.get(key) ?? new Map<string, number>();
      raw.set(r.passthrough_name, (raw.get(r.passthrough_name) ?? 0) + 1);
      sp.set(key, raw);
      const hk = hows.get(target.placeId) ?? new Map<string, How>();
      if (hk.get(key) !== "normalized") hk.set(key, h);
      hows.set(target.placeId, hk);
    }
  }

  /** The findings of a set of reports that touch the given awards. */
  const touching = (awardsByReport: Map<string, Set<string>>): Finding[] =>
    [...awardsByReport].flatMap(([reportId, awards]) =>
      [...(findingsByReport.get(reportId)?.values() ?? [])].filter((f) =>
        [...f.awards].some((a) => awards.has(a)),
      ),
    );

  const byPlace = new Map<string, SubrecipientYear>();
  for (const t of all) {
    const subs = places.get(t.placeId);
    if (subs === undefined) continue;
    const allFindings: Finding[] = [];
    let withFindings = 0;
    const listed: Subrecipient[] = [];
    let notListed = 0;
    for (const sub of subs.values()) {
      const fs = touching(sub.awards);
      if (fs.length === 0) continue;
      withFindings++;
      allFindings.push(...fs);
      // The subrecipient's largest report in the year names it and gives its federal spending.
      const g = [...sub.reports.values()].sort(
        (a, b) => dollars(b.total_amount_expended) - dollars(a.total_amount_expended),
      )[0]!;
      // Another state's government spends billions under one audit: its size says nothing
      // about the money that came through this place, so it is counted but not listed.
      if (g.is_public === false || g.entity_type === "state" || looksLikePerson(g.auditee_name)) {
        notListed++;
        continue;
      }
      listed.push({
        name: g.auditee_name.trim(),
        state: g.auditee_state === null || g.auditee_state === "" ? null : g.auditee_state,
        entityType: (ENTITY.has(g.entity_type ?? "")
          ? g.entity_type
          : "unknown") as Subrecipient["entityType"],
        reportId: g.report_id,
        reportUrl: `${FAC}/${g.report_id}`,
        totalFederalExpended: dollars(g.total_amount_expended),
        counts: countOf(fs),
      });
    }
    listed.sort(
      (a, b) => b.totalFederalExpended - a.totalFederalExpended || a.name.localeCompare(b.name),
    );
    const names: PassThroughName[] = [...(spellings.get(t.placeId) ?? new Map())].map(
      ([key, raw]) => {
        const usedBy = [...subs.values()].filter((s) => s.byKey.has(key));
        const fs = usedBy.flatMap((s) => touching(s.byKey.get(key)!));
        const spelled = [...(raw as Map<string, number>)].sort(
          (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
        )[0]![0];
        return {
          name: spelled.trim(),
          key,
          how: hows.get(t.placeId)?.get(key) ?? "normalized",
          subrecipients: usedBy.length,
          withFindings: usedBy.filter((s) => touching(s.byKey.get(key)!).length > 0).length,
          counts: countOf(new Map(fs.map((f) => [f.key, f])).values()),
        };
      },
    );
    names.sort((a, b) => b.subrecipients - a.subrecipients || a.key.localeCompare(b.key));
    byPlace.set(t.placeId, {
      auditYear: input.year,
      subrecipients: subs.size,
      withFindings,
      counts: countOf(new Map(allFindings.map((f) => [f.key, f])).values()),
      largest: listed.slice(0, LARGEST),
      notListed,
      byPassThrough: names.slice(0, NAMES),
      otherNames: Math.max(0, names.length - NAMES),
    });
  }
  const unmatched: Unmatched[] = [...near].flatMap(([placeId, byKey]) =>
    [...byKey].map(([key, e]) => ({ placeId, key, name: e.name, reports: e.reports.size })),
  );
  return { byPlace, unmatched, how };
}
