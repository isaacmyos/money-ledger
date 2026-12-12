// Two checks that the figures are Census's own:
// - the unit files, weighted and summed as Census's file layout says, equal the state totals in
//   GS00PENSION to the dollar (every year 2017-2025);
// - the state totals equal Census's summary tables, as first published, to the thousand (2012,
//   2017 and 2021, the years Census hasn't revised since). For revised years the differences are
//   listed instead, for the notes.
import { PENSION_LEVELS, type PensionLevel } from "../../schema/pensions.ts";
import { STATES } from "../census/states.ts";
import { bulkKey, type Bulk } from "./bulk.ts";
import { LEVEL_CODES, MEASURES, MEASURE_NAMES, type Measure } from "./items.ts";
import type { SummaryYear } from "./summary.ts";
import type { UnitSystem } from "./units.ts";

const FIPS_BY_POSTAL = new Map(STATES.map((s) => [s.postal, s.fips]));

/**
 * Values (a few have cents) and weights (up to three decimals) are read as millionths, so the
 * weighted sums are exact: in floating point, Missouri's 2024 active members, which sum to
 * exactly 280,719.5, would round the wrong way.
 */
const MILLIONTHS = 1_000_000n;
const SCALE = MILLIONTHS * MILLIONTHS;

function millionths(text: string, what: string): bigint {
  const fixed = Number(text).toFixed(6);
  if (!/^-?\d+\.\d{6}$/.test(fixed)) throw new Error(`${what}: unreadable number ${text}`);
  return BigInt(fixed.replace(".", ""));
}

/** Half away from zero, as Census rounds. */
function roundScaled(n: bigint): number {
  const half = SCALE / 2n;
  return Number(n >= 0n ? (n + half) / SCALE : -((-n + half) / SCALE));
}

/** Weighted unit-file sums: "fips|level|measure" -> dollars or persons, rounded. */
export function unitSums(year: number, units: readonly UnitSystem[]): Map<string, number> {
  const sums = new Map<string, bigint>();
  const add = (key: string, v: bigint) => sums.set(key, (sums.get(key) ?? 0n) + v);
  for (const u of units) {
    const fips = FIPS_BY_POSTAL.get(u.state);
    if (!fips) throw new Error(`Unit ${u.pid} has unknown state ${u.state}`);
    const level: PensionLevel = u.type === 0 ? "state" : "local";
    for (const m of MEASURE_NAMES) {
      const codes = MEASURES[m].unitItems?.(year, u.type === 0);
      if (!codes) continue;
      let v = 0n;
      for (const c of codes) {
        const item = u.items.get(c);
        if (item?.value == null) continue;
        const what = `${year} ${u.pid} ${c}`;
        v += millionths(item.valueText, what) * millionths(item.weightText, what);
      }
      add(`${fips}|${level}|${m}`, v);
      add(`${fips}|state_and_local|${m}`, v);
    }
  }
  return new Map([...sums].map(([k, v]) => [k, roundScaled(v)]));
}

/** Lines where the weighted unit sums differ from GS00PENSION (empty when they all agree). */
export function unitSumProblems(year: number, units: readonly UnitSystem[], bulk: Bulk): string[] {
  const sums = unitSums(year, units);
  const problems: string[] = [];
  for (const s of STATES) {
    for (const level of PENSION_LEVELS) {
      for (const m of MEASURE_NAMES) {
        if (!MEASURES[m].unitItems) continue;
        const ours = sums.get(`${s.fips}|${level}|${m}`) ?? 0;
        const published = bulk.get(bulkKey(year, s.fips, MEASURES[m].line, LEVEL_CODES[level]));
        if (ours !== (published?.amount ?? 0))
          problems.push(
            `${year} ${s.postal} ${level} ${m}: units ${ours} vs published ${published?.amount ?? "none"}`,
          );
      }
    }
  }
  return problems;
}

/** GS00PENSION's figure in the summary table's unit: thousands for dollars, else as is. */
export function inSummaryUnits(measure: Measure, amount: number): number {
  return MEASURES[measure].dollars ? Math.round(amount / 1000) : amount;
}

export interface SummaryDifference {
  fips: string;
  level: PensionLevel;
  measure: Measure;
  /** Summary table (thousands or count) and GS00PENSION (dollars or count, or null). */
  summary: number;
  bulk: number | null;
}

/** Every summary-table figure that GS00PENSION doesn't match (to the thousand). */
export function summaryDifferences(
  year: number,
  summary: SummaryYear,
  bulk: Bulk,
): SummaryDifference[] {
  const out: SummaryDifference[] = [];
  for (const [fips, levels] of Object.entries(summary)) {
    for (const level of PENSION_LEVELS) {
      for (const [m, value] of Object.entries(levels[level])) {
        const measure = m as Measure;
        const cell = bulk.get(bulkKey(year, fips, MEASURES[measure].line, LEVEL_CODES[level]));
        const ours = cell?.amount ?? null;
        // The 2021 table prints 0 systems where the time series flags the level X (none exist).
        const noneEither =
          measure === "systems" && value === 0 && (cell === undefined || cell.flag === "X");
        if (noneEither) continue;
        if (ours === null || inSummaryUnits(measure, ours) !== value)
          out.push({ fips, level, measure, summary: value, bulk: ours });
      }
    }
  }
  return out;
}
