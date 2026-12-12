// Groups for a map: breaks near the quantiles, rounded to plain round numbers so the legend reads
// "Under $9,000" rather than "Under $8,937.41". Groups describe amounts, never good or bad.
import { money } from "../ui/format.ts";

export interface Buckets {
  /** Lower bounds of groups 2..n; group 1 is everything below the first. */
  breaks: number[];
  labels: string[];
  of: (value: number) => number;
}

/** A round number (1, 2 or 5 times a power of ten) at or above `rough`. */
function nice(rough: number): number {
  const power = 10 ** Math.floor(Math.log10(Math.max(rough, 1)));
  return ([1, 2, 5, 10].find((s) => rough / power <= s) ?? 10) * power;
}

function breaksAt(sorted: readonly number[], groups: number, unit: number): number[] {
  const breaks: number[] = [];
  for (let i = 1; i < groups; i++) {
    const q = sorted[Math.floor((i * sorted.length) / groups)] ?? 0;
    const b = Math.round(q / unit) * unit;
    if (b > (breaks.at(-1) ?? -Infinity) && b > (sorted[0] ?? 0)) breaks.push(b);
  }
  return breaks;
}

export function buckets(values: readonly number[], groups: number): Buckets {
  if (values.length === 0) throw new RangeError("No values to group");
  const sorted = [...values].sort((a, b) => a - b);
  // The roundest unit near a tenth of the median that still gives every group its own break,
  // so one outlier can't swallow the groups.
  const median = sorted[Math.floor(sorted.length / 2)] ?? 1;
  const units = [nice(median / 10), nice(median / 20), nice(median / 50)];
  const breaks =
    units.map((u) => breaksAt(sorted, groups, u)).find((b) => b.length === groups - 1) ??
    breaksAt(sorted, groups, units.at(-1) ?? 1);
  const whole = (n: number) => money(n, { style: "exact" });
  const labels = [
    `Under ${whole(breaks[0] ?? 0)}`,
    ...breaks.slice(1).map((b, i) => `${whole(breaks[i] ?? 0)} to ${whole(b - 1)}`),
    `${whole(breaks.at(-1) ?? 0)} or more`,
  ];
  const of = (v: number) => {
    let group = 0;
    for (const b of breaks) if (v >= b) group++;
    return group;
  };
  return { breaks, labels, of };
}
