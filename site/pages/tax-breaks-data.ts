// A state's tax breaks file (data/tax-breaks/<fips>.json, schema/tax-breaks.ts), its gap entry and
// its page's address, for the page, the Revenue tab's line, search and Ask AI.
import type { Gap } from "../../schema/gaps.ts";
import type { TaxBreakCell, TaxBreaksFile, TaxBreakTable } from "../../schema/tax-breaks.ts";
import type { PlaceFile } from "../../schema/types.ts";
import { money } from "../ui/format.ts";
import type { SiteData } from "./data.ts";
import { layerFile } from "./extras-data.ts";
import { capture } from "../../shared/must.ts";

export function taxBreaksFile(data: SiteData, placeId: string): TaxBreaksFile | null {
  return layerFile(data, "tax-breaks", placeId);
}

export function taxBreaksGap(data: SiteData, placeId: string): Gap | undefined {
  return data.gaps?.get(`${placeId} tax_breaks`);
}

/** Under the state's Revenue tab ("Where it comes from"). */
export const taxBreaksHref = (c: { file: PlaceFile }): string =>
  `/${c.file.place.slug}/revenue/tax-breaks/`;

/** Every line of the report. */
export const taxBreakCount = (f: TaxBreaksFile): number =>
  f.tables.reduce((s, t) => s + t.rows.length, 0);

/** The column a table's lists lead with: its first forecast year, else its latest. */
export function leadColumn(t: TaxBreakTable): number {
  const i = t.columns.findIndex((c) => c.forecast);
  return i < 0 ? t.columns.length - 1 : i;
}

/** The report's floor in a few characters: "Less than $50,000" → "under $50K". */
export function smallWords(f: TaxBreaksFile): string {
  const m = /\$([\d,]+)/.exec(f.report.small ?? "");
  if (m === null) return f.report.small === null ? "small" : "under the floor";
  return `under ${money(Number(capture(m, 1).replace(/,/g, "")))}`;
}

/** A cell as the tables show it; marks in words, never as $0. */
export function cellText(f: TaxBreaksFile, v: TaxBreakCell): string {
  if (typeof v === "number") return money(v);
  if (v === "small") return smallWords(f);
  if (v === "na") return "no estimate";
  if (v === "none") return "not in effect";
  return "in another line";
}

/** A row's id on the page, for links from search and Ask. */
export const rowAnchor = (t: TaxBreakTable, i: number): string => `tb-${t.id}-${i + 1}`;
