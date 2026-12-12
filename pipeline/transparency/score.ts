// Scores what each state publishes, from the normalized evidence, and writes
// data/transparency/scores.json. Simple on purpose, so it can be explained in plain words:
// - every criterion is worth 1 point: yes = 1, partial = 0.5, no = 0; numbers are banded (BANDS);
// - Volcker Alliance values (FY2019, stale) count at half weight;
// - unknowns are left out of both the points earned and the points possible, so a state isn't
//   marked down for our gaps; coverage says how much is known, and under 85% (14 of 16) there is no rank.
// Each state's score depends only on its own evidence; only the rank compares states.
// Usage: npx tsx pipeline/transparency/score.ts
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { writeJsonIfChanged } from "../lib/json.ts";
import { latestStateAudit, validateFacFile, type FacEntry, type FacFile } from "./audits.ts";
import {
  CATEGORIES,
  CRITERION_COUNT,
  isVolcker,
  readEvidenceDir,
  type Evidence,
} from "./evidence.ts";
import { SCORE_BANDS, type PlaceScore, type ScoresFile } from "./scores-schema.ts";

/**
 * Below this share of criteria with evidence, a state gets a score but no rank: unknowns are left
 * out rather than counted against it, so a fair rank needs most of the criteria checked.
 */
export const MIN_COVERAGE = 0.85;
export const VOLCKER_WEIGHT = 0.5 as const;

/** Bands for the measured criteria: at or under the first limit is 1 point, the second 0.5. */
export const BANDS = {
  /** 3: days behind. Within a month, within a quarter. */
  3: { full: 31, half: 92 },
  /** 8: days to the audited report. GFOA's standard is 180 days; 270 is nine months. */
  8: { full: 180, half: 270 },
  /** 11: days to the single audit, when late. Within a year of year end earns half. */
  11: { half: 365 },
  /** 4: years of payment history, at least. Ten years earns full, five half. */
  4: { full: 10, half: 5 },
} as const;

const WORD_POINTS = { yes: 1, partial: 0.5, no: 0 } as const;

/** Points for one entry, 0 to 1, or null when unknown. */
export function points(e: Evidence, audit?: FacEntry): number | null {
  const v = e.value;
  if (v === "unknown") return null;
  if (typeof v === "number") {
    if (e.criterion === 4) return v >= BANDS[4].full ? 1 : v >= BANDS[4].half ? 0.5 : 0;
    const band = e.criterion === 3 ? BANDS[3] : BANDS[8];
    return v <= band.full ? 1 : v <= band.half ? 0.5 : 0;
  }
  if (e.criterion === 11 && v === "no") {
    // Late, but filed within a year and with no later audit overdue: half a point.
    if (audit === undefined || audit.nextAuditOverdueNotFiled) return 0;
    return audit.days <= BANDS[11].half ? 0.5 : 0;
  }
  return WORD_POINTS[v];
}

export const weightOf = (e: Evidence): 1 | 0.5 => (isVolcker(e) ? VOLCKER_WEIGHT : 1);

const round1 = (n: number): number => Math.round(n * 10) / 10;

interface Tally {
  earned: number;
  possible: number;
  known: number;
}

function tally(entries: readonly Evidence[], audit: FacEntry | undefined): Tally {
  let earned = 0;
  let possible = 0;
  let known = 0;
  for (const e of entries) {
    const p = points(e, audit);
    if (p === null) continue;
    const w = weightOf(e);
    earned += w * p;
    possible += w;
    known += 1;
  }
  return { earned, possible, known };
}

const pct = (t: Tally): number | null =>
  t.possible === 0 ? null : round1((100 * t.earned) / t.possible);

/** The band index (0 lowest) for a score: the highest band whose floor it reaches. */
export function bandOf(score: number): number {
  let band = 0;
  SCORE_BANDS.forEach((b, i) => {
    if (score >= b.min) band = i;
  });
  return band;
}

/** One state's score, from its own evidence and audit alone. Rank is filled in by scoreAll. */
export function scorePlace(fips: string, entries: readonly Evidence[], fac: FacFile): PlaceScore {
  const audit = latestStateAudit(fac, fips);
  const all = tally(entries, audit);
  const coverage = all.known / CRITERION_COUNT;
  const score = pct(all);
  const ranked = score !== null && coverage >= MIN_COVERAGE;
  return {
    fips,
    score,
    coverage: round1(coverage * 100) / 100,
    known: all.known,
    rank: null,
    band: ranked ? bandOf(score) : null,
    categories: CATEGORIES.map((c) => {
      const t = tally(
        entries.filter((e) => c.criteria.includes(e.criterion)),
        audit,
      );
      return { id: c.id, score: pct(t), known: t.known, total: c.criteria.length };
    }),
    criteria: entries.map((e) => ({
      criterion: e.criterion,
      points: points(e, audit),
      weight: weightOf(e),
    })),
  };
}

/** Every state's score, sorted by FIPS code, with ranks (ties share a rank). */
export function scoreAll(
  evidence: ReadonlyMap<string, readonly Evidence[]>,
  fac: FacFile,
): ScoresFile {
  const places = [...evidence.keys()]
    .sort()
    .map((fips) => scorePlace(fips, evidence.get(fips) ?? [], fac));
  const ranked = places.filter((p) => p.band !== null && p.score !== null);
  for (const p of ranked) {
    const score = p.score ?? 0;
    p.rank = 1 + ranked.filter((q) => (q.score ?? 0) > score).length;
  }
  const checked = [...evidence.values()].flatMap((list) => list.map((e) => e.checked)).sort();
  return {
    checkedFrom: checked[0] ?? "",
    checkedTo: checked.at(-1) ?? "",
    auditsRetrieved: fac.retrieved,
    rankedCount: ranked.length,
    places,
  };
}

async function main(): Promise<void> {
  const dir = join(import.meta.dirname, "..", "..", "data", "transparency");
  const fac = validateFacFile(
    JSON.parse(readFileSync(join(dir, "fac-single-audit.json"), "utf8")),
    "data/transparency/fac-single-audit.json",
  );
  const scores = scoreAll(readEvidenceDir(dir), fac);
  const changed = await writeJsonIfChanged(join(dir, "scores.json"), scores);
  console.log(
    `${scores.places.length} places, ${scores.rankedCount} ranked; scores.json ${changed ? "written" : "unchanged"}`,
  );
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await main();
