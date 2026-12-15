// Inflation adjustment at display time, with one price index (CPI-U) and each place's own fiscal
// year: an amount from fiscal year Y in fiscal-year-B dollars is amount × price(B) ÷ price(Y),
// where price is the average CPI-U over that fiscal year's months.
import { fiscalYearIndex, type FiscalYearShape } from "../../pipeline/prices/schema.ts";
import type { Amount } from "../../schema/types.ts";
import { dollarsToggle } from "../ui/components/dollars-toggle.ts";
import {
  chartNotes,
  trendChart,
  type ChartNote,
  type TrendPoint,
} from "../ui/components/trend-chart.ts";
import { compare, date, fiscalYear, money, type Comparison, MONTHS } from "../ui/format.ts";
import type { HeadingLevel } from "../ui/html.ts";
import type { SiteData } from "./data.ts";
import { sourceChip } from "./receipts.ts";

export interface Deflator {
  baseYear: number;
  /** "fiscal 2024 dollars" */
  label: string;
  adjust: (amount: Amount, year: number) => Amount;
  /** Plain words about months BLS never published inside the years shown, or null. */
  gapNote: (years: readonly number[]) => string | null;
  /** The same in a few words, for under a chart title: "No October 2025 price index; see prices." */
  gapShort: (years: readonly number[]) => string | null;
  /** A receipt chip for the price index; an extra note (such as gapNote) goes in its receipt. */
  chip: (extra?: string | null) => string;
}

function monthWords(key: string): string {
  const [y, m] = key.split("-");
  return `${MONTHS[Number(m) - 1] ?? key} ${y}`;
}

/**
 * How current the price index is: "Data through November 2026, last updated December 12, 2026."
 * Last updated is the newest retrieval among the index's sources. The scheduled refresh can be
 * paused (pipeline/prices/config.ts), so readers are always told how old the prices are.
 */
export function pricesUpdated(data: SiteData): string | null {
  const cpi = data.cpi;
  if (cpi === null) return null;
  const updated = cpi.sourceIds
    .map((id) => data.sources.get(id)?.retrieved)
    .filter((d) => d !== undefined)
    .sort()
    .at(-1);
  const through = `Data through ${monthWords(cpi.months.at(-1)?.month ?? "")}`;
  return updated === undefined ? `${through}.` : `${through}, last updated ${date(updated)}.`;
}

export function deflator(data: SiteData, fy: FiscalYearShape, baseYear: number): Deflator | null {
  const cpi = data.cpi;
  if (cpi === null) return null;
  const base = fiscalYearIndex(cpi, baseYear, fy);
  if (base === null) return null;
  const latestSource = cpi.sourceIds.at(-1) ?? "";
  // The index comes in more than one download (2009-2018, 2019 on); the chip opens the latest,
  // so its receipt names the others, or an adjusted 2012 figure would cite a 2019-2026 table.
  const earlier = cpi.sourceIds
    .slice(0, -1)
    .map((id) => data.sources.get(id))
    .filter((src) => src !== undefined)
    .map((src) => `${src.dataset}, retrieved ${date(src.retrieved)}`);
  const alsoFrom =
    earlier.length === 0 ? "" : ` Earlier months come from the same series: ${earlier.join("; ")}.`;
  const label = `${fiscalYear(baseYear, fy)} dollars`;
  return {
    baseYear,
    label,
    adjust: (amount, year) => {
      if (amount.kind !== "value") return amount;
      const own = fiscalYearIndex(cpi, year, fy);
      return own === null
        ? { kind: "not_reported" }
        : { kind: "value", amount: (amount.amount * base.value) / own.value };
    },
    gapShort: (years) => {
      const skipped = new Set(years.flatMap((y) => fiscalYearIndex(cpi, y, fy)?.skipped ?? []));
      if (skipped.size === 0) return null;
      const which = [...skipped].sort().map(monthWords).join(" and ");
      return `BLS published no price index for ${which}; the prices source explains.`;
    },
    gapNote: (years) => {
      const skipped = new Set(years.flatMap((y) => fiscalYearIndex(cpi, y, fy)?.skipped ?? []));
      if (skipped.size === 0) return null;
      const which = [...skipped].sort().map(monthWords).join(" and ");
      const why = cpi.months.find((m) => skipped.has(m.month))?.note;
      return `The Bureau of Labor Statistics published no price index for ${which}${
        why === undefined
          ? ""
          : ` (${why
              .replace(/^BLS: /, "")
              .replace(/\.$/, "")
              .toLowerCase()})`
      }, so that fiscal year's prices average its other eleven months.`;
    },
    chip: (extra) =>
      sourceChip(
        data,
        latestSource,
        `Consumer prices (CPI-U) used to adjust for inflation`,
        [],
        `Each fiscal year's price level is the average CPI-U over its months. ${pricesUpdated(data) ?? ""}${alsoFrom}${extra === undefined || extra === null ? "" : ` ${extra}`}`,
        "prices",
      ),
  };
}

export interface TrendPairProps {
  id: string;
  title: string;
  points: readonly TrendPoint[];
  valueLabel: string;
  /** What each point is, before the dollars note: "Each fiscal year's spending divided by that year's population." */
  description?: string;
  fy: FiscalYearShape;
  level?: HeadingLevel;
  /** Notes on years shown: marked on the chart and listed under it. */
  notes?: readonly ChartNote[];
  /** Trusted HTML under the chart in place of the notes list, such as a pointer to it. */
  after?: string;
}

/**
 * One trend, adjusted for inflation by default with the actual dollars one tap away. Falls back
 * to actual dollars alone, labeled, when there are no prices for the base year.
 */
export function trendPair(data: SiteData, p: TrendPairProps): string {
  const years = p.points.map((pt) => pt.year);
  const last = Math.max(...years);
  const lead = p.description === undefined ? "" : `${p.description} `;
  // The two views carry distinct titles, so a page never has two identical headings.
  const actual = trendChart({
    id: `${p.id}-actual`,
    title: `${p.title}, in actual dollars`,
    description: `${lead}In each year's dollars, as reported.`,
    points: p.points,
    valueLabel: p.valueLabel,
    level: p.level ?? 3,
    notes: p.notes,
  });
  const under = p.after ?? chartNotes(p.notes);
  const d = deflator(data, p.fy, last);
  if (d === null) {
    return `${trendChart({
      id: p.id,
      title: p.title,
      description: `${lead}In each year's dollars, not adjusted for inflation.`,
      points: p.points,
      valueLabel: p.valueLabel,
      level: p.level ?? 3,
      notes: p.notes,
    })}${under}`;
  }
  // The full story of a month BLS never published lives in the prices receipt, once; under each
  // chart title it is one short clause, so a page of charts doesn't repeat a paragraph.
  const gap = d.gapShort(years);
  // Years before the price series begins have a figure but no price index: the adjusted view
  // starts at the first priced year and says so, rather than calling those figures unreported.
  const priced = (year: number) => d.adjust({ kind: "value", amount: 1 }, year).kind === "value";
  const firstPriced = p.points.find((pt) => priced(pt.year))?.year ?? last;
  const shown = p.points.filter((pt) => pt.year >= firstPriced);
  const before = p.points.some((pt) => pt.year < firstPriced && pt.amount.kind === "value")
    ? ` Prices begin in ${fiscalYear(firstPriced, p.fy)}, so this view starts there; earlier years are in actual dollars.`
    : "";
  const adjusted = trendChart({
    id: p.id,
    title: `${p.title}, after inflation`,
    description: `${lead}Adjusted for inflation, in ${d.label}.${gap === null ? "" : ` ${gap}`}${before}`,
    points: shown.map((pt) => ({
      year: pt.year,
      amount: rounded(d.adjust(pt.amount, pt.year)),
    })),
    valueLabel: `${p.valueLabel}, ${d.label}`,
    level: p.level ?? 3,
    notes: p.notes,
  });
  return `${dollarsToggle({
    adjusted,
    actual,
    adjustedLabel: `In ${d.label}`,
    note: d.chip(d.gapNote(years)),
  })}${under}`;
}

export interface Dated {
  year: number;
  amount: number;
}

/**
 * A change from one fiscal year to the next on the same basis as the charts: the earlier amount in
 * the later year's dollars. "4.3% more than fiscal 2023, after inflation", with the change in
 * actual dollars on tap. Without prices for both years it compares actual dollars and says so.
 */
export function realChange(
  data: SiteData,
  fy: FiscalYearShape,
  now: Dated,
  before: Dated,
  baselineLabel: string,
  /** What is compared, when the words around it don't say: "per resident". */
  measure?: string,
): Comparison | null {
  const nominal = compare(now.amount, before.amount, baselineLabel, measure);
  const d = deflator(data, fy, now.year);
  const adjusted = d?.adjust({ kind: "value", amount: before.amount }, before.year);
  if (d === null || adjusted?.kind !== "value") {
    return nominal === null ? null : { ...nominal, text: `${nominal.text}, before inflation` };
  }
  return withDetail(compare(now.amount, adjusted.amount, baselineLabel, measure), nominal, {
    baselineLabel,
    now: now.amount,
    before: before.amount,
    adjusted: adjusted.amount,
    dollars: d.label,
  });
}

/**
 * The same for part of a year, such as the first two months of a federal fiscal year against the
 * same months a year earlier: prices are the average CPI-U over the months both years have.
 */
export function realChangeOverMonths(
  data: SiteData,
  months: readonly { now: string; before: string }[],
  now: number,
  before: number,
  baselineLabel: string,
): Comparison | null {
  const nominal = compare(now, before, baselineLabel);
  const byMonth = new Map((data.cpi?.months ?? []).map((m) => [m.month, m.value]));
  const pairs = months.flatMap((m) => {
    const a = byMonth.get(m.now);
    const b = byMonth.get(m.before);
    return typeof a === "number" && typeof b === "number" ? [[a, b] as const] : [];
  });
  if (pairs.length === 0) {
    return nominal === null ? null : { ...nominal, text: `${nominal.text}, before inflation` };
  }
  const ratio = pairs.reduce((s, [a]) => s + a, 0) / pairs.reduce((s, [, b]) => s + b, 0);
  const adjusted = before * ratio;
  const partial =
    pairs.length < months.length
      ? " BLS didn't publish a price index for every one of these months, so prices compare only the months it published in both years."
      : "";
  return withDetail(compare(now, adjusted, baselineLabel), nominal, {
    baselineLabel,
    now,
    before,
    adjusted,
    dollars: "this year's prices for the same months",
    after: partial,
  });
}

function withDetail(
  real: Comparison | null,
  nominal: Comparison | null,
  p: {
    baselineLabel: string;
    now: number;
    before: number;
    adjusted: number;
    dollars: string;
    after?: string;
  },
): Comparison | null {
  if (real === null) return null;
  const exact = (n: number) => money(n, { style: "exact" });
  const actual =
    nominal === null
      ? "In actual dollars"
      : `In actual dollars, ${nominal.text.charAt(0).toLowerCase()}${nominal.text.slice(1)}`;
  return {
    ...real,
    text: `${real.text}, after inflation`,
    detail: {
      label: `Change from ${p.baselineLabel}`,
      text: `${actual}: ${exact(p.before)} then, ${exact(p.now)} now. Adjusted for inflation, the earlier figure is ${exact(wholeAbove(p.adjusted))} in ${p.dollars}.${p.after ?? ""}`,
    },
  };
}

/** An adjusted amount in a chart and its table, to the dollar from $1,000 up (review M2). */
const rounded = (a: Amount): Amount =>
  a.kind === "value" ? { kind: "value", amount: wholeAbove(a.amount) } : a;

/** An inflation-adjusted amount to the dollar: cents on an estimate that large are false precision. */
export function wholeAbove(n: number, threshold = 1000): number {
  return Math.abs(n) >= threshold ? Math.round(n) : n;
}
