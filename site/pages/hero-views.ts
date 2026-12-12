// The hero's three views of one total over the years (docs/redesign-2026-12.md §3.1, §5.1):
// each year's dollars, after inflation, and per person after inflation, each a trend chart whose
// table shows all three series, with a caption in plain words. Shared by places and the
// federal page.
import type { Amount } from "../../schema/types.ts";
import type { HeroView, HeroViewContent } from "../ui/components/hero.ts";
import { trendChart, type ChartNote } from "../ui/components/trend-chart.ts";
import { money, show, surfaceText, type FiscalYearShape } from "../ui/format.ts";
import { esc } from "../ui/html.ts";
import type { SiteData } from "./data.ts";
import { deflator, wholeAbove } from "./inflation.ts";

export interface HeroPoint {
  year: number;
  total: Amount;
  /** Same-year population, or null when Census hasn't published it. */
  population: number | null;
  /** The year is mostly Census's estimate, or known to be understated: no long change across it. */
  flagged?: boolean;
}

export interface HeroViewsProps {
  id: string;
  fy: FiscalYearShape;
  points: readonly HeroPoint[];
  /** "Spending". */
  noun: string;
  /** "Per resident" or "Per person". */
  perWord?: string;
  notes?: readonly ChartNote[] | undefined;
  yearLabel?: (year: number) => string;
}

export interface HeroViews {
  views: Partial<Record<HeroView, HeroViewContent>>;
  /** Names the no-JavaScript view, for a per-person start. */
  initialLabel: string;
  /** Names each view, for a page that starts on another. */
  labels: Record<HeroView, string>;
  /** The long change per resident after inflation (fraction), or null when it can't be said. */
  longChange: number | null;
  firstYear: number;
  lastYear: number;
}

const whole = (a: Amount): Amount =>
  a.kind === "value" ? { kind: "value", amount: wholeAbove(a.amount) } : a;

/** "up 39% since 2012", "more than doubled since 2012", "about the same as in 2012". */
export function sinceWords(first: number, last: number, firstYear: number): string | null {
  if (first <= 0) return null;
  const r = last / first;
  if (r >= 2) return `more than doubled since ${firstYear}`;
  const pct = Math.round(Math.abs(r - 1) * 100);
  if (Math.abs(r - 1) < 0.01) return `about the same as in ${firstYear}`;
  return `${r > 1 ? "up" : "down"} ${pct}% since ${firstYear}`;
}

function cell(a: Amount): string {
  const d = show(a);
  return d.kind === "value" ? esc(d.exact) : `<span class="muted">${esc(surfaceText(d))}</span>`;
}

export function heroViews(data: SiteData, p: HeroViewsProps): HeroViews | null {
  const pts = [...p.points].sort((a, b) => a.year - b.year);
  const withValue = pts.filter((pt) => pt.total.kind === "value");
  const firstPt = withValue[0];
  const lastPt = withValue.at(-1);
  if (firstPt === undefined || lastPt === undefined || pts.length < 2) return null;
  const yl = p.yearLabel ?? ((y: number) => String(y));
  const per = p.perWord ?? "Per resident";
  const d = deflator(data, p.fy, lastPt.year);
  const perPerson = (pt: HeroPoint): Amount =>
    pt.total.kind !== "value"
      ? pt.total
      : pt.population === null
        ? { kind: "not_reported" }
        : { kind: "value", amount: pt.total.amount / pt.population };
  const adjusted = (pt: HeroPoint, a: Amount): Amount =>
    d === null ? { kind: "not_reported" } : whole(d.adjust(a, pt.year));
  const series = {
    actual: pts.map((pt) => ({ year: pt.year, amount: pt.total })),
    adjusted: pts.map((pt) => ({ year: pt.year, amount: adjusted(pt, pt.total) })),
    perPerson: pts.map((pt) => ({
      year: pt.year,
      amount: d === null ? perPerson(pt) : adjusted(pt, perPerson(pt)),
    })),
  };
  const dollars = d === null ? "each year's dollars" : d.label;
  // A year with a note is flagged in the table, as on every chart (§8.5).
  const noted = new Set((p.notes ?? []).flatMap((n) => n.years));
  const flag = (year: number) =>
    noted.has(year)
      ? ` <span class="note-flag">(note)</span><span class="sr"> in the notes</span>`
      : "";
  const table = `<table><caption class="sr">${esc(p.noun)}, ${yl(firstPt.year)} to ${yl(lastPt.year)}</caption>
<thead><tr><th scope="col">Year</th><th scope="col">Dollars</th>${d === null ? "" : `<th scope="col">After inflation (${esc(d.label)})</th>`}<th scope="col">${esc(per)}${d === null ? "" : ", after inflation"}</th></tr></thead>
<tbody>${pts
    .map(
      (pt, i) =>
        `<tr><th scope="row">${esc(yl(pt.year))}${flag(pt.year)}</th><td>${cell(pt.total)}</td>${d === null ? "" : `<td>${cell(series.adjusted[i]?.amount ?? pt.total)}</td>`}<td>${cell(series.perPerson[i]?.amount ?? pt.total)}</td></tr>`,
    )
    .join("")}</tbody></table>`;
  const chart = (
    id: string,
    title: string,
    points: { year: number; amount: Amount }[],
    label: string,
  ) =>
    points.some((pt) => pt.amount.kind === "value")
      ? trendChart({
          id,
          title,
          points,
          valueLabel: label,
          level: 2,
          notes: p.notes,
          table,
          firstLabel: true,
          yearLabel: p.yearLabel,
        })
      : null;
  const span = `${yl(firstPt.year)} to ${yl(lastPt.year)}`;
  const clean = firstPt.flagged !== true && lastPt.flagged !== true;
  const long = (s: { year: number; amount: Amount }[]): string | null => {
    const a = s.find((x) => x.year === firstPt.year)?.amount;
    const b = s.find((x) => x.year === lastPt.year)?.amount;
    if (!clean || a?.kind !== "value" || b?.kind !== "value") return null;
    return sinceWords(a.amount, b.amount, firstPt.year);
  };
  const views: Partial<Record<HeroView, HeroViewContent>> = {};
  const actualChart = chart(`${p.id}-actual`, `${p.noun}, ${span}`, series.actual, p.noun);
  if (actualChart !== null)
    views.actual = {
      chart: actualChart,
      caption: `In each year's dollars: from ${esc(money((firstPt.total as { amount: number }).amount, { words: true }))} in ${esc(yl(firstPt.year))} to ${esc(money((lastPt.total as { amount: number }).amount, { words: true }))} in ${esc(yl(lastPt.year))}.`,
    };
  if (d !== null) {
    const c = chart(
      `${p.id}-adjusted`,
      `${p.noun}, ${span}, ${d.label}`,
      series.adjusted,
      `${p.noun}, ${d.label}`,
    );
    const words = long(series.adjusted);
    if (c !== null)
      views.adjusted = {
        chart: c,
        caption: `In ${esc(d.label)}${words === null ? "." : `: ${esc(words)}.`}`,
      };
  }
  const pc = chart(
    `${p.id}-per-person`,
    `${p.noun} ${per.toLowerCase()}, ${span}${d === null ? "" : `, ${d.label}`}`,
    series.perPerson,
    `${p.noun} ${per.toLowerCase()}`,
  );
  const perWords = long(series.perPerson);
  if (pc !== null)
    views["per-person"] = {
      chart: pc,
      caption: `${esc(per)}, in ${esc(dollars)}${perWords === null ? "." : `: ${esc(perWords)}.`}`,
    };
  const pf = series.perPerson.find((x) => x.year === firstPt.year)?.amount;
  const pl = series.perPerson.find((x) => x.year === lastPt.year)?.amount;
  return {
    views,
    initialLabel: `${per}, in ${dollars}`,
    labels: {
      actual: "In each year's dollars",
      adjusted: `After inflation, in ${dollars}`,
      "per-person": `${per}, in ${dollars}`,
    },
    longChange:
      clean && pf?.kind === "value" && pl?.kind === "value" && pf.amount > 0
        ? pl.amount / pf.amount - 1
        : null,
    firstYear: firstPt.year,
    lastYear: lastPt.year,
  };
}
