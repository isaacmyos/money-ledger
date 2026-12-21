// Tables from the New York State Division of the Budget's appropriation datasets on data.ny.gov
// (Socrata). The datasets hold one row per agency, fund, program and appropriation category, with
// no printed totals, so every table here is two queries the publisher's own server computes: a
// grouped sum (one line per agency, fund type or category) and a plain sum over the same rows (the
// table's total). Each query is its own document with its own URL and sha256, and a reader can open
// the URL to see the figure. The sum check then confirms the grouped lines add up to the
// ungrouped total, which catches a truncated download or a row whose group label is missing.
import type { BudgetTable, BudgetValue } from "../../../schema/budgets.ts";
import type { TableMeta } from "../lib/build.ts";
import type { PlaceContext } from "../lib/place.ts";
import {
  socrataQueryUrl,
  socrataSum as sumOf,
  socrataTable as tableOf,
  sumQuery,
  type SocrataCite,
  type SocrataSumQuery,
} from "../lib/socrata.ts";

export const SOCRATA_HOST = "https://data.ny.gov";

export type { SocrataCite } from "../lib/socrata.ts";

/** The SODA query URL for a sum of `field`, grouped by `group` when given. */
export const socrataUrl = (q: SocrataSumQuery): string =>
  socrataQueryUrl(SOCRATA_HOST, sumQuery(q));

/** A whole-dollar amount as the API returns it ("492163000"); anything else stops the place. */
export function wholeDollars(value: unknown, where: string): number {
  if (typeof value !== "string" || !/^-?\d+$/.test(value))
    throw new Error(`${where}: expected a whole-dollar sum, got ${JSON.stringify(value)}`);
  const amount = Number(value);
  if (!Number.isSafeInteger(amount)) throw new Error(`${where}: ${value} is out of range`);
  return amount;
}

/** The single figure of an ungrouped sum query. */
export const socrataSum = (ctx: PlaceContext, at: SocrataCite): BudgetValue =>
  sumOf(ctx, at, wholeDollars);

/** A grouped sum query's table, its total from the ungrouped query over the same rows. */
export const socrataTable = (
  ctx: PlaceContext,
  meta: TableMeta & { group: string; column: string; total: SocrataCite },
): BudgetTable => tableOf(ctx, meta, wholeDollars);
