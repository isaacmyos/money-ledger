// One local government's Census items for one year, as a finance row (schema/local.ts F): the
// site's revenue sources and spending functions, by the same item table the city pages use
// (pipeline/cities/mapping.ts), so a county's police means what a city's or a state's does.
//
// General revenue and spending are Census's own definitions (isGeneralRevenueItem,
// isGeneralExpenditureItem). Every general item must land in exactly one of the row's sources or
// functions, or the run stops naming the code: nothing is dropped and nothing counted twice.
import {
  F,
  FINANCE_ROW_LENGTH,
  functionsAt,
  LOCAL_REVENUE_KEYS,
  LOCAL_SPENDING_KEYS,
} from "../../schema/local.ts";
import {
  DEBT_ITEMS,
  isGeneralExpenditureItem,
  isGeneralRevenueItem,
  REVENUE_FIELDS,
  SPENDING_FIELDS,
} from "../cities/mapping.ts";
import type { UnitItem } from "../cities/units.ts";
import { addAt } from "../../shared/must.ts";

/** Item code -> row position, for every item of an in-basis source or function. */
const POSITION: ReadonlyMap<string, number> = (() => {
  const m = new Map<string, number>();
  const put = (code: string, pos: number) => {
    const had = m.get(code);
    if (had !== undefined && had !== pos) throw new Error(`Item ${code} is in two local fields`);
    m.set(code, pos);
  };
  LOCAL_REVENUE_KEYS.forEach((k, i) => {
    const f = REVENUE_FIELDS[k];
    if (!f.outsideBasis) for (const c of f.items) put(c, F.sources + i);
  });
  LOCAL_SPENDING_KEYS.forEach((k, i) => {
    const f = SPENDING_FIELDS[k];
    if (!f.outsideBasis) for (const c of f.items) put(c, functionsAt + i);
  });
  return m;
})();

/**
 * General items the city table doesn't list, by Census's own code structure (classification
 * manual): payments to the state (L), to local governments (M) and to school districts (Q) carry
 * the function code of what they pay for, so each goes where that function's own spending (E)
 * goes, or to "other" when the function has no field (L89, general support); aid received carries
 * its giver in the letter, so any federal (B), state (C) or local (D) item goes to that source.
 * Local governments report a few such items cities don't: a county's payments to the state for
 * corrections (L04), a school district's payments to the state (L12) and its revenue from other
 * districts (D11).
 */
function fallback(code: string): number | undefined {
  const giver = { B: "federal_aid", C: "state_aid", D: "local_aid" }[code.charAt(0)];
  if (giver !== undefined) return F.sources + LOCAL_REVENUE_KEYS.indexOf(giver as never);
  if (!/^[LMQ]/.test(code)) return undefined;
  const own = POSITION.get(`E${code.slice(1)}`);
  if (own !== undefined && own >= functionsAt) return own;
  return functionsAt + LOCAL_SPENDING_KEYS.indexOf("other");
}

const DEBT = new Set(DEBT_ITEMS);
/** Revenue from other local governments: Census's D items. */
export const isFromLocal = (code: string): boolean => code.startsWith("D");
/** Spending paid to other local governments: Census's M items (to local governments) and Q
 *  items (to school districts, reported by school districts). */
export const isToLocal = (code: string): boolean => code.startsWith("M") || code.startsWith("Q");

/** Census's flag for an estimated (imputed) item. */
const IMPUTED = "I";

/**
 * A finance row from a unit's items (thousands of dollars), or problems when a general item has
 * no field. `population` is Census's count for the government in that year's file (0 if none).
 */
export function financeRow(
  year: number,
  population: number,
  items: ReadonlyMap<string, UnitItem>,
): { row: number[]; unmapped: string[] } {
  const row = new Array<number>(FINANCE_ROW_LENGTH).fill(0);
  row[F.year] = year;
  row[F.population] = population;
  const unmapped: string[] = [];
  let general = 0;
  let estimated = 0;
  for (const [code, item] of items) {
    if (DEBT.has(code)) addAt(row, F.debt, item.amount);
    const rev = isGeneralRevenueItem(code);
    const exp = !rev && isGeneralExpenditureItem(code);
    if (!rev && !exp) continue;
    const pos = POSITION.get(code) ?? fallback(code);
    const wantRevenue = pos !== undefined && pos < functionsAt;
    if (pos === undefined || wantRevenue !== rev) {
      unmapped.push(code);
      continue;
    }
    addAt(row, pos, item.amount);
    addAt(row, rev ? F.revenue : F.spending, item.amount);
    if (rev && isFromLocal(code)) addAt(row, F.fromLocal, item.amount);
    if (exp && isToLocal(code)) addAt(row, F.toLocal, item.amount);
    general += Math.abs(item.amount);
    if (item.flag === IMPUTED) estimated += Math.abs(item.amount);
  }
  row[F.estimated] = general === 0 ? 0 : Math.round((estimated / general) * 100);
  return { row, unmapped };
}
