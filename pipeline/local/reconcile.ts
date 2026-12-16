// Ties a state's units back to Census's own published totals for its local governments: the
// "state by level of government" file in each year's Individual Unit File zip (<yy>statetypepu.txt),
// the same file the site's state-and-local figures come from (pipeline/census/).
//
// Level 3 is every local government in the state together. Census counts money one local
// government pays another once there, so the units are compared net of it: revenue less what came
// from other local governments (D items), spending less what was paid to them (M and Q items).
// In Census of Governments years the file also has each type (levels 5-9: counties, cities and
// towns, townships, special districts, school districts), and the units must match both to within
// RECONCILE_TOLERANCE. In the years between, the unit file is a sample and level 3 is Census's
// estimate for every government, so the check records the share the listed units cover.
import {
  CENSUS_TYPE_CODE,
  LOCAL_TYPES,
  RECONCILE_TOLERANCE,
  T,
  TYPE_WORDS,
  type LocalCheck,
  type LocalType,
  type LocalYearTotals,
} from "../../schema/local.ts";
import { DEBT_ITEMS, isGeneralExpenditureItem, isGeneralRevenueItem } from "../cities/mapping.ts";
import { isFromLocal, isToLocal } from "./rows.ts";

export interface Measures {
  revenue: number;
  spending: number;
  debt: number;
}

/** General revenue and spending net of transfers between local governments, and debt. */
export function netMeasures(items: ReadonlyMap<string, number>): Measures {
  let revenue = 0;
  let spending = 0;
  let debt = 0;
  for (const [code, amount] of items) {
    if (DEBT_ITEMS.includes(code)) debt += amount;
    if (isGeneralRevenueItem(code)) {
      if (!isFromLocal(code)) revenue += amount;
    } else if (isGeneralExpenditureItem(code) && !isToLocal(code)) spending += amount;
  }
  return { revenue, spending, debt };
}

/** General revenue and spending including transfers, and debt: what the totals card shows. */
export function grossMeasures(items: ReadonlyMap<string, number>): Measures {
  let revenue = 0;
  let spending = 0;
  let debt = 0;
  for (const [code, amount] of items) {
    if (DEBT_ITEMS.includes(code)) debt += amount;
    if (isGeneralRevenueItem(code)) revenue += amount;
    else if (isGeneralExpenditureItem(code)) spending += amount;
  }
  return { revenue, spending, debt };
}

/** Census's level code in statetypepu for each type (Census of Governments years only). */
export const TYPE_LEVEL: Readonly<Record<LocalType, string>> = Object.fromEntries(
  LOCAL_TYPES.map((t) => [t, String(Number(CENSUS_TYPE_CODE[t]) + 4)]),
) as Record<LocalType, string>;

const ratio = (ours: number, theirs: number): number =>
  theirs === 0 ? (ours === 0 ? 1 : 0) : Math.round((ours / theirs) * 10_000) / 10_000;
const close = (ours: number, theirs: number): boolean =>
  Math.abs(ours - theirs) <= Math.max(1, Math.abs(theirs) * RECONCILE_TOLERANCE);

/** The units' own totals, net of transfers between local governments. */
export function unitNet(t: LocalYearTotals, types: readonly LocalType[] = LOCAL_TYPES): Measures {
  const out = { revenue: 0, spending: 0, debt: 0 };
  for (const type of types) {
    const v = t.byType[type];
    if (v === undefined) continue;
    out.revenue += v[T.revenue]! - v[T.fromLocal]!;
    out.spending += v[T.spending]! - v[T.toLocal]!;
    out.debt += v[T.debt]!;
  }
  return out;
}

const MEASURE_WORDS: Record<keyof Measures, string> = {
  revenue: "general revenue less revenue from other local governments",
  spending: "general spending less payments to other local governments",
  debt: "debt outstanding",
};

/** Checks for one finance year. `levels` maps statetypepu level codes to their items. */
export function yearChecks(
  t: LocalYearTotals,
  levels: ReadonlyMap<string, ReadonlyMap<string, number>>,
): LocalCheck[] {
  const checks: LocalCheck[] = [];
  const local = levels.get("3");
  if (local === undefined) throw new Error(`${t.year}: no local-government level in statetypepu`);
  const theirs = netMeasures(local);
  const ours = unitNet(t);
  if (t.complete) {
    for (const m of ["revenue", "spending", "debt"] as const)
      checks.push({
        kind: "local_total",
        year: t.year,
        what: `all ${m}`,
        ours: ours[m],
        theirs: theirs[m],
        ratio: ratio(ours[m], theirs[m]),
        ok: close(ours[m], theirs[m]),
        note: `Every local government's ${MEASURE_WORDS[m]}, against Census's published total for the state's local governments.`,
      });
    for (const type of LOCAL_TYPES) {
      const items = levels.get(TYPE_LEVEL[type]);
      const mine = unitNet(t, [type]);
      if (items === undefined) {
        if ((t.byType[type]?.[T.units] ?? 0) > 0)
          throw new Error(`${t.year}: units of type ${type} but no published level`);
        continue;
      }
      const pub = netMeasures(items);
      for (const m of ["revenue", "spending", "debt"] as const)
        checks.push({
          kind: "type_total",
          year: t.year,
          what: `${type} ${m}`,
          ours: mine[m],
          theirs: pub[m],
          ratio: ratio(mine[m], pub[m]),
          ok: close(mine[m], pub[m]),
          note: `The ${TYPE_WORDS[type].many}' ${MEASURE_WORDS[m]}, against Census's published total for them.`,
        });
    }
  } else {
    const r = ratio(ours.spending, theirs.spending);
    checks.push({
      kind: "coverage",
      year: t.year,
      what: "all spending",
      ours: ours.spending,
      theirs: theirs.spending,
      ratio: r,
      // A sample can't exceed the whole: past it the year's file and its estimate disagree.
      ok: r > 0 && r <= 1 + RECONCILE_TOLERANCE,
      note: `Census's file for this year lists a sample of local governments; the listed units cover this share of Census's estimate of every local government's ${MEASURE_WORDS.spending}.`,
    });
  }
  return checks;
}

/**
 * Employees in a complete year against the site's Workforce figures: state and local minus the
 * state government, from Census's published tables (data/workforce/<fips>.json). Both count the
 * pay period that includes March 12. The published tables carry Census's later revisions, so the
 * units must come within EMPLOYEE_TOLERANCE.
 */
export const EMPLOYEE_TOLERANCE = 0.02;
export function employeeCheck(year: number, ours: number, local: number): LocalCheck {
  return {
    kind: "employees",
    year,
    what: "all employees",
    ours,
    theirs: local,
    ratio: ratio(ours, local),
    ok: Math.abs(ours - local) <= local * EMPLOYEE_TOLERANCE,
    note: "Full- and part-time employees of every local government in March, against the site's Workforce figures (state and local governments less the state government).",
  };
}
