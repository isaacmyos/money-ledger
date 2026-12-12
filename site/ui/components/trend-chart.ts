// A line over the years, drawn in SVG on an exact zero-based scale, with a table of the same
// numbers one tap away. Missing years break the line; they never drop it to zero.
//
// Layout trick: the plot SVG has a fixed pixel height and every x position in it is a percentage,
// so text never stretches. Only the line itself sits in an inner SVG that stretches horizontally,
// with non-scaling strokes. The value labels sit in their own narrow SVG in a gutter to the left,
// so the line never runs through them. No inline styles are needed, which the site's
// Content-Security-Policy requires.
import type { Amount } from "../../../schema/types.ts";
import { money, show, surfaceText, type Display } from "../format.ts";
import { cx, esc, heading, num, pct, stableId, type HeadingLevel } from "../html.ts";
import { icon } from "../icons.ts";
import { linearScale, position } from "../scale.ts";

export const PLOT_HEIGHT = 200;
const TOP = 28; // room for the end label above the highest point
const AXIS = 32; // room for year labels below
const INNER_WIDTH = 1000;
/** The share of the plot's width an end label covers, at most, on a phone. */
const LABEL_ZONE = 0.2;

export interface TrendPoint {
  year: number;
  amount: Amount;
}

/**
 * A note on one or more years of a chart, such as a change in what Census counts. The years are
 * ringed on the chart, flagged in its table and read out by the keyboard reader, and the note is
 * listed under the chart (chartNotes).
 */
export interface ChartNote {
  years: readonly number[];
  /** Trusted HTML: the note in words. */
  html: string;
}

export interface TrendChartProps {
  /** Unique on the page. */
  id: string;
  title: string;
  description?: string | undefined;
  points: readonly TrendPoint[];
  /** Column heading for the table: "Spending". */
  valueLabel: string;
  /** How a year is written in labels; defaults to the bare year. */
  yearLabel?: ((year: number) => string) | undefined;
  level?: HeadingLevel;
  /** Notes on years shown; their years are marked on the chart. */
  notes?: readonly ChartNote[] | undefined;
  /** Trusted HTML of a table to show instead of the one-column table (the hero's three series). */
  table?: string | undefined;
  /** Label the first point too (MN's hero charts). */
  firstLabel?: boolean;
  /** "number" for counts and rates (employees per 1,000 residents); money by default. */
  format?: "money" | "number";
}

/** "2022", "2020 to 2023", "2017 and 2019": the years a note is about. */
export function noteYears(years: readonly number[]): string {
  const sorted = [...new Set(years)].sort((a, b) => a - b);
  const first = sorted[0];
  const last = sorted.at(-1);
  if (first === undefined || last === undefined) return "";
  if (sorted.length > 2 && last - first === sorted.length - 1) return `${first} to ${last}`;
  return listYears(sorted.map(String));
}

/** The notes under a chart, each led by its years, with a key to the ringed points. */
export function chartNotes(notes: readonly ChartNote[] | undefined): string {
  if (notes === undefined || notes.length === 0) return "";
  const items = notes
    .map(
      (n) => `<li><span class="chart-note-year">${esc(noteYears(n.years))}</span> ${n.html}</li>`,
    )
    .join("");
  return `<div class="chart-notes"><p class="chart-notes-key"><svg class="chart-notes-ring" width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="5"/></svg><span>A ringed year on the chart has a note:</span></p><ul class="notes">${items}</ul></div>`;
}

interface Plotted {
  year: number;
  x: number; // 0..1
  value: number | null;
  y: number | null; // px from the top of the SVG
}

/** Years to label: both ends, plus every fifth year that isn't crowding an end. */
function labelledYears(first: number, last: number): number[] {
  const years = [first];
  for (let y = first + 1; y < last; y++) {
    if (y % 5 === 0 && y - first >= 3 && last - y >= 3) years.push(y);
  }
  if (last !== first) years.push(last);
  return years;
}

function segments(points: readonly Plotted[]): Plotted[][] {
  const runs: Plotted[][] = [];
  let run: Plotted[] = [];
  points.forEach((p, i) => {
    const prev = points[i - 1];
    const contiguous = prev !== undefined && prev.year === p.year - 1 && prev.y !== null;
    if (p.y === null) {
      if (run.length > 0) runs.push(run);
      run = [];
      return;
    }
    if (!contiguous && run.length > 0) {
      runs.push(run);
      run = [];
    }
    run.push(p);
  });
  if (run.length > 0) runs.push(run);
  return runs;
}

/** Every year from the first to the last; a year with no point at all is a gap, never skipped over. */
function everyYear(points: readonly TrendPoint[]): TrendPoint[] {
  const sorted = [...points].sort((a, b) => a.year - b.year);
  const first = sorted[0]?.year;
  const last = sorted.at(-1)?.year;
  if (first === undefined || last === undefined) return sorted;
  const byYear = new Map(sorted.map((pt) => [pt.year, pt]));
  return Array.from(
    { length: last - first + 1 },
    (_, i) => byYear.get(first + i) ?? { year: first + i, amount: { kind: "not_reported" } },
  );
}

/** Gutter widths for the value labels, by the longest label: "$0" … "$15,000" … "-$150,000". */
export function gutterClass(labels: readonly string[]): string {
  const longest = Math.max(0, ...labels.map((l) => l.length));
  return longest <= 4 ? "chart--gutter-s" : longest <= 7 ? "chart--gutter-m" : "chart--gutter-l";
}

/**
 * The line's heights (y) from x0 up to the last point: every point in that stretch, plus where
 * the line crosses x0 itself, so a long segment entering the stretch counts too.
 */
function lineHeightsFrom(points: readonly Plotted[], x0: number, end: Plotted): number[] {
  const drawn = points.filter((pt): pt is Plotted & { y: number } => pt.y !== null);
  const heights = drawn.filter((pt) => pt !== end && pt.x >= x0).map((pt) => pt.y);
  const after = drawn.findIndex((pt) => pt.x >= x0);
  const a = drawn[after - 1];
  const b = drawn[after];
  if (a !== undefined && b !== undefined && b.year === a.year + 1 && b.x > a.x)
    heights.push(a.y + ((b.y - a.y) * (x0 - a.x)) / (b.x - a.x));
  return heights;
}

function listYears(years: readonly string[]): string {
  return years.length === 1
    ? (years[0] ?? "")
    : `${years.slice(0, -1).join(", ")} and ${years.at(-1)}`;
}

function missingNote(points: readonly TrendPoint[], yearLabel: (y: number) => string): string {
  const of = (kind: Amount["kind"]) =>
    points.filter((p) => p.amount.kind === kind).map((p) => yearLabel(p.year));
  const notes: string[] = [];
  const missing = of("not_reported");
  if (missing.length > 0) {
    notes.push(
      `<p class="block-note">${icon("gap", "icon")}<span>No figure reported for ${esc(listYears(missing))}. The line breaks there instead of dropping to zero.</span></p>`,
    );
  }
  const outside = of("outside_basis");
  if (outside.length > 0) {
    notes.push(
      `<p class="block-note">${icon("outside", "icon")}<span>Not counted in this measure for ${esc(listYears(outside))}, so the line breaks there.</span></p>`,
    );
  }
  return notes.join("\n");
}

// One formatter for counts, made once: toLocaleString builds a new one on every call.
const COUNT = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

export function trendChart(p: TrendChartProps): string {
  const yearLabel = p.yearLabel ?? ((y: number) => String(y));
  const sorted = everyYear(p.points);
  const values = sorted.flatMap((pt) => (pt.amount.kind === "value" ? [pt.amount.amount] : []));
  if (values.length === 0) throw new RangeError(`"${p.title}" has no values to draw`);
  const first = sorted[0]?.year ?? 0;
  const last = sorted.at(-1)?.year ?? first;
  const span = last - first;
  const scale = linearScale(values);
  const yOf = (v: number) => TOP + PLOT_HEIGHT - position(scale, v) * PLOT_HEIGHT;
  const plotted: Plotted[] = sorted.map((pt) => {
    const value = pt.amount.kind === "value" ? pt.amount.amount : null;
    return {
      year: pt.year,
      x: span === 0 ? 0.5 : (pt.year - first) / span,
      value,
      y: value === null ? null : yOf(value),
    };
  });

  const grid = scale.ticks
    .map((t) => {
      const y = num(yOf(t));
      return `<line class="${cx("grid", t === 0 && "grid--zero")}" x1="0" x2="100%" y1="${y}" y2="${y}"/>`;
    })
    .join("");
  // Value labels sit in the gutter on the right, as on MN, centered on their grid line.
  const isNumber = p.format === "number";
  const fmt = (n: number, words = false): string =>
    isNumber ? COUNT.format(n) : money(n, words ? { words: true } : {});
  const tickTexts = scale.ticks.map((t) => fmt(t));
  const tickLabels = scale.ticks
    .map(
      (t, i) =>
        `<text class="tick" x="0" dx="10" y="${num(yOf(t) + 4)}" text-anchor="start">${esc(tickTexts[i] ?? "")}</text>`,
    )
    .join("");
  const years = labelledYears(first, last)
    .map((y) => {
      const x = span === 0 ? 0.5 : (y - first) / span;
      const anchor = span === 0 ? "middle" : y === first ? "start" : y === last ? "end" : "middle";
      return `<text class="tick" x="${pct(x)}" y="${TOP + PLOT_HEIGHT + 22}" text-anchor="${anchor}">${esc(yearLabel(y))}</text>`;
    })
    .join("");
  const runs = segments(plotted);
  const gradient = stableId("grad", p.id);
  // The area fills down to the bottom of the plot (its lowest gridline).
  const base = num(PLOT_HEIGHT);
  // The soft area under each run of years, fading from the accent to nothing (MN).
  const areas = runs
    .filter((run) => run.length > 1)
    .map((run) => {
      const top = run
        .map(
          (pt, i) => `${i === 0 ? "M" : "L"}${num(pt.x * INNER_WIDTH)} ${num((pt.y ?? 0) - TOP)}`,
        )
        .join("");
      const last = run.at(-1)?.x ?? 0;
      const first = run[0]?.x ?? 0;
      return `<path class="area" d="${top}L${num(last * INNER_WIDTH)} ${base}L${num(first * INNER_WIDTH)} ${base}Z" fill="url(#${gradient})"/>`;
    })
    .join("");
  const paths = runs
    .filter((run) => run.length > 1)
    .map((run) => {
      const d = run
        .map(
          (pt, i) => `${i === 0 ? "M" : "L"}${num(pt.x * INNER_WIDTH)} ${num((pt.y ?? 0) - TOP)}`,
        )
        .join("");
      return `<path class="line" d="${d}" vector-effect="non-scaling-stroke"/>`;
    })
    .join("");
  const lone = runs
    .filter((run) => run.length === 1)
    .map(([pt]) =>
      pt === undefined
        ? ""
        : `<circle class="dot" cx="${pct(pt.x)}" cy="${num(pt.y ?? 0)}" r="3"/>`,
    )
    .join("");
  const noted = new Set((p.notes ?? []).flatMap((n) => n.years));
  const rings = plotted
    .filter((pt) => noted.has(pt.year) && pt.y !== null)
    .map(
      (pt) =>
        `<circle class="dot-noted" cx="${pct(pt.x)}" cy="${num(pt.y ?? 0)}" r="7"><title>${esc(`${yearLabel(pt.year)}: see the note under the chart`)}</title></circle>`,
    )
    .join("");
  const end = [...plotted].reverse().find((pt) => pt.value !== null);
  // The end label goes above the last point, unless the line passes above the point in the
  // stretch the label covers (the last fifth of the width, roughly a label's length on a phone):
  // then the line would run through it, so it goes below, when nothing there is below the point
  // and there is room above the axis.
  const endY = end?.y ?? null;
  const zone = end === undefined ? [] : lineHeightsFrom(plotted, end.x - LABEL_ZONE, end);
  const fromAbove =
    endY !== null &&
    zone.some((y) => y < endY - 6) &&
    !zone.some((y) => y > endY + 6) &&
    endY + 26 < TOP + PLOT_HEIGHT;
  const endMark =
    end === undefined || end.value === null || end.y === null
      ? ""
      : `<circle class="dot dot--end" cx="${pct(end.x)}" cy="${num(end.y)}" r="6"/><text class="end-label" x="${pct(end.x)}" y="${num(fromAbove ? end.y + 24 : end.y - 14)}" text-anchor="${end.x > 0.5 ? "end" : "start"}">${esc(fmt(end.value))}</text>`;
  const height = TOP + PLOT_HEIGHT + AXIS;
  // The first point, labeled on MN's hero charts: below it when the line rises away from it (and
  // there is room above the axis), otherwise above.
  const start = plotted.find((pt) => pt.value !== null);
  const next =
    start === undefined ? undefined : plotted.find((pt) => pt.year > start.year && pt.y !== null);
  const firstMark =
    p.firstLabel !== true ||
    start === undefined ||
    start === end ||
    start.y === null ||
    start.value === null
      ? ""
      : (() => {
          const sy = start.y;
          const below = (next?.y ?? sy) <= sy && sy + 24 < TOP + PLOT_HEIGHT;
          return `<circle class="dot dot--first" cx="${pct(start.x)}" cy="${num(sy)}" r="4"/><text class="first-label" x="${pct(start.x)}" dx="2" y="${num(below ? sy + 22 : sy - 12)}" text-anchor="start">${esc(fmt(start.value))}</text>`;
        })();

  const firstValue = plotted.find((pt) => pt.value !== null);
  const notedYears = [...noted].filter((y) => y >= first && y <= last).sort((a, b) => a - b);
  const notedWords =
    notedYears.length === 0
      ? ""
      : ` ${notedYears.length === 1 ? "One year has" : "Some years have"} a note under the chart: ${listYears(notedYears.map(yearLabel))}.`;
  const summary = `${
    firstValue === undefined || end === undefined || firstValue === end
      ? `${p.title}: ${fmt(values[0] ?? 0, true)} in ${yearLabel(end?.year ?? first)}.`
      : `${p.title}: went from ${fmt(firstValue.value ?? 0, true)} in ${yearLabel(firstValue.year)} to ${fmt(end.value ?? 0, true)} in ${yearLabel(end.year)}.`
  }${notedWords}`;
  const readings = plotted.map((pt, i) => {
    const amount = sorted[i]?.amount ?? { kind: "not_reported" as const };
    return {
      x: pt.x,
      y: pt.y,
      label: noted.has(pt.year) ? `${yearLabel(pt.year)} (note below)` : yearLabel(pt.year),
      value: amount.kind === "value" ? fmt(amount.amount) : surfaceText(show(amount)),
    };
  });
  const tableRows = sorted
    .map((pt) => {
      const d: Display =
        isNumber && pt.amount.kind === "value"
          ? {
              kind: "value",
              text: fmt(pt.amount.amount),
              exact: fmt(pt.amount.amount),
              spoken: fmt(pt.amount.amount),
            }
          : show(pt.amount);
      const cell =
        d.kind === "value" ? esc(d.exact) : `<span class="muted">${esc(surfaceText(d))}</span>`;
      const flag = noted.has(pt.year)
        ? ` <span class="note-flag">(note)</span><span class="sr"> under the chart</span>`
        : "";
      return `<tr><th scope="row">${esc(yearLabel(pt.year))}${flag}</th><td>${cell}</td></tr>`;
    })
    .join("");
  const titleId = `${p.id}-title`;
  const sub = p.description === undefined ? "" : `<p class="block-sub">${esc(p.description)}</p>`;

  return `<figure class="block chart-figure" id="${esc(p.id)}" data-view="chart">
<figcaption class="chart-head">
<div class="block-head">${heading(p.level ?? 3, p.title, "block-title", titleId)}${sub}</div>
<div class="toggle js-only" role="group" aria-label="Show as"><button type="button" data-show="chart" aria-pressed="true">Chart</button><button type="button" data-show="table" aria-pressed="false">Table</button></div>
</figcaption>
<div class="chart ${gutterClass(tickTexts)}" role="group" tabindex="0" aria-label="${esc(`${summary} Use the arrow keys to read each year, or switch to the table.`)}" data-readings="${esc(JSON.stringify(readings))}">
<svg class="chart-ticks" width="1" height="${height}" aria-hidden="true">${tickLabels}</svg>
<svg class="chart-svg" width="100%" height="${height}" role="img" aria-label="${esc(summary)}">
${grid}${years}
<defs><linearGradient id="${gradient}" x1="0" y1="0" x2="0" y2="1"><stop class="stop-top" offset="0"/><stop class="stop-bottom" offset="1"/></linearGradient></defs>
<svg x="0" y="${TOP}" width="100%" height="${PLOT_HEIGHT}" viewBox="0 0 ${INNER_WIDTH} ${PLOT_HEIGHT}" preserveAspectRatio="none" overflow="visible"><g class="areas">${areas}</g><g class="drawn">${paths}</g></svg>
${lone}${rings}<g class="marks">${firstMark}${endMark}</g>
<line class="cross" x1="0" x2="0" y1="${TOP}" y2="${TOP + PLOT_HEIGHT}"/><circle class="cross-dot" cx="0" cy="0" r="4"/>
</svg>
<div class="readout" aria-live="polite"></div>
</div>
<div class="chart-table">
${
  p.table ??
  `<table>
<caption class="sr">${esc(p.title)}</caption>
<thead><tr><th scope="col">Year</th><th scope="col">${esc(p.valueLabel)}</th></tr></thead>
<tbody>${tableRows}</tbody>
</table>`
}
</div>
${missingNote(sorted, yearLabel)}
</figure>`;
}
