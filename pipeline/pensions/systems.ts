// One record per pension system from the unit files: Census's figures for each year it appears,
// the GASB 67 funded status the plan reported, and what Census estimated.
import {
  GOVERNMENT_TYPES,
  PENSION_COUNT_MEASURES,
  PENSION_DOLLAR_MEASURES,
  type PensionAmount,
  type PensionCount,
  type PensionSystem,
} from "../../schema/pensions.ts";
import {
  GASB_ITEMS,
  IMPUTED_EDIT_CODES,
  IMPUTED_SOURCE_CODE,
  MEASURES,
  type Measure,
} from "./items.ts";
import type { UnitItem, UnitSystem } from "./units.ts";
import { itemAt, lastOf, must } from "../../shared/must.ts";

type SystemYear = PensionSystem["years"][number];
type Estimated = SystemYear["estimated"][number];

/** A plan's fiduciary net position this far from its cash and investments is likely a units slip. */
const NET_POSITION_TOLERANCE = 0.5;
/** No public plan holds twice its liability; a higher ratio means one of the two figures is off. */
const MAX_FUNDED_RATIO = 2;
/** A system's assets this many times larger or smaller than on both sides of a year are flagged. */
const JUMP_FACTOR = 5;

const ratio4 = (n: number) => Math.round(n * 10_000) / 10_000;
const isImputed = (i: UnitItem) =>
  IMPUTED_EDIT_CODES.has(i.edit) || i.source === IMPUTED_SOURCE_CODE;

/** Whole dollars or persons: a few systems report cents, which are rounded off. */
function wholeNumber(value: number, what: string): number {
  const n = Math.round(value);
  if (!Number.isSafeInteger(n)) throw new Error(`${what} is out of range: ${value}`);
  return n;
}

/** Sum of the measure's items; null when Census left every one of them blank. */
function measureSum(u: UnitSystem, measure: Measure): { total: number | null; imputed: boolean } {
  const codes = MEASURES[measure].unitItems?.(u.year, u.type === 0) ?? [];
  const present = codes.map((c) => u.items.get(c)).filter((i) => i?.value != null) as UnitItem[];
  if (present.length === 0) return { total: null, imputed: false };
  const total = present.reduce((s, i) => s + must(i.value, "i.value"), 0);
  return {
    total: wholeNumber(total, `${u.year} ${u.pid} ${measure}`),
    imputed: present.some(isImputed),
  };
}

const amount = (n: number | null): PensionAmount =>
  n === null ? { kind: "not_reported" } : { kind: "value", amount: n };
const count = (n: number | null): PensionCount =>
  n === null ? { kind: "not_reported" } : { kind: "value", count: n };

/** GASB figures: a zero liability, or a zero net position beside real assets, means not reported. */
function gasbFigures(u: UnitSystem, assets: number | null) {
  const get = (code: string) => u.items.get(code)?.value ?? null;
  const fnpRaw = get(GASB_ITEMS.fiduciaryNetPosition);
  const tplRaw = get(GASB_ITEMS.totalPensionLiability);
  const tpl = tplRaw !== null && tplRaw > 0 ? Math.round(tplRaw) : null;
  const fnp = fnpRaw === null || (fnpRaw === 0 && (assets ?? 0) > 0) ? null : Math.round(fnpRaw);
  const notes: string[] = [];
  let usable = fnp !== null && tpl !== null;
  if (fnp !== null && tpl !== null) {
    if (assets !== null && assets > 0 && Math.abs(fnp - assets) > NET_POSITION_TOLERANCE * assets) {
      notes.push(
        `The fiduciary net position the plan reported ($${fnp.toLocaleString("en-US")}) is far from its cash and investments ($${assets.toLocaleString("en-US")}); one of them may be in the wrong units, so this year's funded status is left out of the totals.`,
      );
      usable = false;
    }
    if (usable && fnp / tpl > MAX_FUNDED_RATIO) {
      notes.push(
        `The reported figures give a funded ratio above ${MAX_FUNDED_RATIO * 100}%, which no public plan has; this year's funded status is left out of the totals.`,
      );
      usable = false;
    }
  }
  const imputed = (code: string) => {
    const i = u.items.get(code);
    return i !== undefined && i.value !== null && isImputed(i);
  };
  return {
    gasb: {
      fiduciaryNetPosition: amount(fnp),
      totalPensionLiability: amount(tpl),
      fundedRatio: fnp !== null && tpl !== null ? ratio4(fnp / tpl) : null,
    },
    usable,
    notes,
    estimated: [
      ...(imputed(GASB_ITEMS.fiduciaryNetPosition) ? (["fiduciaryNetPosition"] as const) : []),
      ...(imputed(GASB_ITEMS.totalPensionLiability) ? (["totalPensionLiability"] as const) : []),
    ],
  };
}

export interface BuiltSystemYear {
  year: SystemYear;
  /** Whether the GASB figures can go into a funded-status total. */
  fundedUsable: boolean;
}

export function systemYear(u: UnitSystem): BuiltSystemYear {
  const estimated: Estimated[] = [];
  const dollars = {} as Record<(typeof PENSION_DOLLAR_MEASURES)[number], PensionAmount>;
  for (const m of PENSION_DOLLAR_MEASURES) {
    const { total, imputed } = measureSum(u, m);
    dollars[m] = amount(total);
    if (imputed) estimated.push(m);
  }
  const counts = {} as Record<(typeof PENSION_COUNT_MEASURES)[number], PensionCount>;
  for (const m of PENSION_COUNT_MEASURES) {
    const { total, imputed } = measureSum(u, m);
    counts[m] = count(total);
    if (imputed) estimated.push(m);
  }
  const assets = dollars.assets.kind === "value" ? dollars.assets.amount : null;
  const g = gasbFigures(u, assets);
  return {
    year: {
      surveyYear: u.year,
      weight: u.weight,
      ...dollars,
      ...counts,
      gasb: g.gasb,
      estimated: [...estimated, ...g.estimated],
      notes: g.notes,
    },
    fundedUsable: g.usable,
  };
}

/** Flags a year whose assets jump far from both neighbours (Census's figure is kept as is). */
function flagJumps(years: SystemYear[]): void {
  const assets = (y: SystemYear | undefined) =>
    y?.assets.kind === "value" && y.assets.amount > 0 ? y.assets.amount : null;
  for (let i = 1; i < years.length - 1; i++) {
    const [before, here, after] = [assets(years[i - 1]), assets(years[i]), assets(years[i + 1])];
    if (before === null || here === null || after === null) continue;
    const low = here * JUMP_FACTOR < before && here * JUMP_FACTOR < after;
    const high = here > before * JUMP_FACTOR && here > after * JUMP_FACTOR;
    if (low || high) {
      itemAt(years, i).notes.push(
        `Census's cash and investments figure for this year is ${low ? "less than a fifth" : "more than five times"} of the system's figures in ${itemAt(years, i - 1).surveyYear} and ${itemAt(years, i + 1).surveyYear}; it may be a reporting or keying error. We show it as Census has it.`,
      );
    }
  }
}

export interface BuiltSystem {
  system: PensionSystem;
  /** survey year -> whether its funded status can be summed. */
  fundedUsable: Map<number, boolean>;
  /** survey year -> id of the system this one repeats that year (duplicates.ts). */
  duplicateOf: Map<number, string>;
}

/** A system across the years it appears in (`units` sorted by year, all one PID). */
export function buildSystem(units: readonly UnitSystem[]): BuiltSystem {
  const latest = lastOf(units);
  const built = units.map(systemYear);
  const years = built.map((b) => b.year);
  flagJumps(years);
  return {
    system: {
      censusId: latest.pid,
      name: latest.name,
      state: latest.state,
      governmentType: must(GOVERNMENT_TYPES[latest.type], `government type ${latest.type}`),
      administeredBy: latest.type === 0 ? "state" : "local",
      years,
    },
    fundedUsable: new Map(built.map((b) => [b.year.surveyYear, b.fundedUsable])),
    duplicateOf: new Map(),
  };
}
