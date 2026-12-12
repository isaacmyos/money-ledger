// Inflation adjustment at display time, with one price index (CPI-U) and each place's own fiscal
// year: an amount from fiscal year Y in fiscal-year-B dollars is amount × price(B) ÷ price(Y),
// where price is the average CPI-U over that fiscal year's months.
import { fiscalYearIndex, type FiscalYearShape } from "../../pipeline/prices/schema.ts";
import type { Amount } from "../../schema/types.ts";
import { dollarsToggle } from "../ui/components/dollars-toggle.ts";
import { trendChart, type TrendPoint } from "../ui/components/trend-chart.ts";
import { date, fiscalYear } from "../ui/format.ts";
import type { HeadingLevel } from "../ui/html.ts";
import type { SiteData } from "./data.ts";
import { sourceChip } from "./receipts.ts";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export interface Deflator {
  baseYear: number;
  /** "fiscal 2024 dollars" */
  label: string;
  adjust: (amount: Amount, year: number) => Amount;
  /** Plain words about months BLS never published inside the years shown, or null. */
  gapNote: (years: readonly number[]) => string | null;
  /** A receipt chip for the price index. */
  chip: string;
}

function monthWords(key: string): string {
  const [y, m] = key.split("-");
  return `${MONTHS[Number(m) - 1] ?? key} ${y}`;
}

export function deflator(data: SiteData, fy: FiscalYearShape, baseYear: number): Deflator | null {
  const cpi = data.cpi;
  if (cpi === null) return null;
  const base = fiscalYearIndex(cpi, baseYear, fy);
  if (base === null) return null;
  const latestSource = cpi.sourceIds.at(-1) ?? "";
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
    chip: sourceChip(
      data,
      latestSource,
      `Consumer prices (CPI-U) used to adjust for inflation`,
      [],
      `Each fiscal year's price level is the average CPI-U over its months. Data through ${monthWords(cpi.months.at(-1)?.month ?? "")}, retrieved ${date(data.sources.get(latestSource)?.retrieved ?? "2000-01-01")}.`,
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
}

/**
 * One trend, adjusted for inflation by default with the actual dollars one tap away. Falls back
 * to actual dollars alone, labeled, when there are no prices for the base year.
 */
export function trendPair(data: SiteData, p: TrendPairProps): string {
  const years = p.points.map((pt) => pt.year);
  const last = Math.max(...years);
  const lead = p.description === undefined ? "" : `${p.description} `;
  const actual = trendChart({
    id: `${p.id}-actual`,
    title: p.title,
    description: `${lead}In each year's dollars, as reported.`,
    points: p.points,
    valueLabel: p.valueLabel,
    level: p.level ?? 3,
  });
  const d = deflator(data, p.fy, last);
  if (d === null) {
    return trendChart({
      id: p.id,
      title: p.title,
      description: `${lead}In each year's dollars, not adjusted for inflation.`,
      points: p.points,
      valueLabel: p.valueLabel,
      level: p.level ?? 3,
    });
  }
  const gap = d.gapNote(years);
  const adjusted = trendChart({
    id: p.id,
    title: p.title,
    description: `${lead}Adjusted for inflation, in ${d.label}.${gap === null ? "" : ` ${gap}`}`,
    points: p.points.map((pt) => ({ year: pt.year, amount: d.adjust(pt.amount, pt.year) })),
    valueLabel: `${p.valueLabel}, ${d.label}`,
    level: p.level ?? 3,
  });
  return dollarsToggle({
    adjusted,
    actual,
    adjustedLabel: `In ${d.label}`,
    note: d.chip,
  });
}
