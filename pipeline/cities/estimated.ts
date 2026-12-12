// How much of a city record Census estimated (item flag I) because it had no survey response from
// the city for those items. Stored on the record (FinanceRecord.imputedShare) so a page can say up
// front when a year is mostly Census's estimate (site review round 2, I1 and B2).
import type { ImputedShare } from "../../schema/types.ts";
import { isGeneralExpenditureItem, isGeneralRevenueItem } from "./mapping.ts";

interface Item {
  amount: number;
  flag: string;
}

const round4 = (x: number): number => Math.round(x * 10_000) / 10_000;

export function imputedShare(items: ReadonlyMap<string, Item>): ImputedShare {
  const all = [...items];
  const imputedItems = all.filter(([, i]) => i.flag === "I").length;
  const flows = all.filter(([c]) => isGeneralRevenueItem(c) || isGeneralExpenditureItem(c));
  const dollars = flows.reduce((s, [, i]) => s + Math.abs(i.amount), 0);
  const estimated = flows
    .filter(([, i]) => i.flag === "I")
    .reduce((s, [, i]) => s + Math.abs(i.amount), 0);
  const itemShare = all.length === 0 ? 0 : round4(imputedItems / all.length);
  const dollarShare = dollars === 0 ? 0 : round4(estimated / dollars);
  return {
    imputedItems,
    totalItems: all.length,
    itemShare,
    dollarShare,
    mostlyEstimated: itemShare >= 0.5 || dollarShare >= 0.5,
  };
}
