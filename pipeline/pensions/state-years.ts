// A state's figures for each survey year, by level, as Census published them in GS00PENSION.
//
// Missing is never zero:
// - a level with no systems at all (Census flags the count X, or gives no rows) is not_applicable;
// - a figure Census doesn't give (flag N, or no row) is not_reported;
// - a reported zero is not_reported, with a note, when the same figure held at least
//   MATERIAL_SHARE of the state's total the year before (South Dakota's state systems show no
//   active members in 2021, after 41,325 in 2020). The state-and-local figure that includes it is
//   then not_reported too.
import {
  PENSION_COUNT_MEASURES,
  PENSION_DOLLAR_MEASURES,
  PENSION_LEVELS,
  type PensionAmount,
  type PensionCount,
  type PensionLevel,
  type StatePensionFile,
} from "../../schema/pensions.ts";
import { MATERIAL_SHARE } from "../../shared/missing.ts";
import { bulkKey, type Bulk } from "./bulk.ts";
import { LEVEL_CODES, MEASURES, type Measure } from "./items.ts";
import { CENSUS_OF_GOVERNMENTS_YEARS, periodLabel } from "./sources.ts";
import { itemAt } from "../../shared/must.ts";

type StateYear = StatePensionFile["years"][number];
type Level = StateYear["levels"][PensionLevel];
type Figure = PensionAmount | PensionCount;

const VALUE_MEASURES = [...PENSION_DOLLAR_MEASURES, ...PENSION_COUNT_MEASURES] as const;
const LEVEL_WORDS: Readonly<Record<PensionLevel, string>> = {
  state_and_local: "all systems in the state",
  state: "state-administered systems",
  local: "locally administered systems",
};
const MEASURE_WORDS: Readonly<Record<Measure, string>> = {
  assets: "cash and investments",
  employeeContributions: "employee contributions",
  governmentContributions: "government contributions",
  benefitsPaid: "benefits paid",
  activeMembers: "active members",
  beneficiaries: "people receiving benefits",
  systems: "number of systems",
};
export const measureWords = (m: Measure) => MEASURE_WORDS[m];
export const levelWords = (l: PensionLevel) => LEVEL_WORDS[l];

const ratio4 = (n: number) => Math.round(n * 10_000) / 10_000;

function figure(m: Measure, n: number | null, noSystems: boolean): Figure {
  if (noSystems) return { kind: "not_applicable" };
  if (n === null) return { kind: "not_reported" };
  return MEASURES[m].dollars ? { kind: "value", amount: n } : { kind: "value", count: n };
}

const numberOf = (f: Figure): number | null =>
  f.kind !== "value" ? null : "amount" in f ? f.amount : f.count;

function buildLevel(bulk: Bulk, year: number, fips: string, level: PensionLevel): Level {
  const cell = (m: Measure) => bulk.get(bulkKey(year, fips, MEASURES[m].line, LEVEL_CODES[level]));
  const systems = cell("systems");
  const noSystems = systems === undefined || systems.flag === "X" || systems.amount === 0;
  const out = {
    systems: figure("systems", systems?.amount ?? null, noSystems),
    cvPercent: {},
  } as Level;
  for (const m of VALUE_MEASURES) {
    const c = cell(m);
    (out as Record<Measure, Figure>)[m] = figure(m, c?.amount ?? null, noSystems);
    out.cvPercent[m] = c?.cvPercent ?? null;
  }
  return out;
}

function administration(levels: StateYear["levels"]): StateYear["administration"] {
  // A level with no systems counts as zero here: Hawaii's systems are all state-run.
  const n = (f: Figure) => (f.kind === "not_applicable" ? 0 : numberOf(f));
  const share = (part: number | null, whole: number | null) =>
    part === null || whole === null || whole <= 0 ? null : ratio4(part / whole);
  return {
    stateShareOfSystems: share(n(levels.state.systems), n(levels.state_and_local.systems)),
    stateShareOfAssets: share(n(levels.state.assets), n(levels.state_and_local.assets)),
  };
}

export function buildStateYears(
  bulk: Bulk,
  fips: string,
  years: readonly number[],
  sourceId: (year: number) => string,
): StateYear[] {
  const out: StateYear[] = years.map((year) => {
    const levels = Object.fromEntries(
      PENSION_LEVELS.map((l) => [l, buildLevel(bulk, year, fips, l)]),
    ) as StateYear["levels"];
    const blank = PENSION_LEVELS.flatMap((l) =>
      (["systems", ...VALUE_MEASURES] as const)
        .filter((m) => levels[l][m].kind === "not_reported")
        .map((m) => `${measureWords(m)} of ${levelWords(l)}`),
    );
    return {
      surveyYear: year,
      period: periodLabel(year),
      censusOfGovernments: CENSUS_OF_GOVERNMENTS_YEARS.includes(year),
      sourceId: sourceId(year),
      levels,
      administration: administration(levels),
      notes:
        blank.length > 0
          ? [`Not reported: Census's table gives no figure for ${blank.join("; ")} in ${year}.`]
          : [],
    };
  });
  applyZeroRule(out);
  for (const y of out) y.administration = administration(y.levels);
  return out;
}

/** Reported zeros that follow a material figure become not_reported (see the file comment). */
function applyZeroRule(years: StateYear[]): void {
  for (let i = 1; i < years.length; i++) {
    const [before, here] = [itemAt(years, i - 1), itemAt(years, i)];
    for (const level of ["state", "local"] as const) {
      for (const m of VALUE_MEASURES) {
        const now = here.levels[level][m];
        const then = numberOf(before.levels[level][m]);
        const base = numberOf(before.levels.state_and_local[m]);
        if (numberOf(now) !== 0 || then === null || base === null || base <= 0) continue;
        if (then < MATERIAL_SHARE * base) continue;
        here.levels[level][m] = { kind: "not_reported" };
        here.levels.state_and_local[m] = { kind: "not_reported" };
        const shown = MEASURES[m].dollars
          ? `$${then.toLocaleString("en-US")}`
          : then.toLocaleString("en-US");
        here.notes.push(
          `Not reported: Census shows ${measureWords(m)} of ${levelWords(level)} as zero in ${here.surveyYear}, after ${shown} in ${before.surveyYear}. A figure that size doesn't drop to nothing in a year, so we show it, and the state-and-local total that includes it, as not reported rather than zero.`,
        );
      }
    }
  }
}
