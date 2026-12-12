// Groups for a map: breaks near the quantiles, rounded to plain round numbers so the legend reads
// "Under $9,000" rather than "Under $8,937.41". Groups describe amounts, never good or bad.
import { money } from "../ui/format.ts";

export interface Buckets {
  /** Lower bounds of groups 2..n; group 1 is everything below the first. */
  breaks: number[];
  labels: string[];
  of: (value: number) => number;
}

/** A round unit near a tenth of the median, so one outlier can't swallow the groups. */
function step(sorted: readonly number[]): number {
  const rough = (sorted[Math.floor(sorted.length / 2)] ?? 1) / 10;
  const power = 10 ** Math.floor(Math.log10(Math.max(rough, 1)));
  const nice = [1, 2, 5, 10].find((s) => rough / power <= s) ?? 10;
  return nice * power;
}

export function buckets(values: readonly number[], groups: number): Buckets {
  if (values.length === 0) throw new RangeError("No values to group");
  const sorted = [...values].sort((a, b) => a - b);
  const unit = step(sorted);
  const breaks: number[] = [];
  for (let i = 1; i < groups; i++) {
    const q = sorted[Math.floor((i * sorted.length) / groups)] ?? 0;
    const b = Math.round(q / unit) * unit;
    if (b > (breaks.at(-1) ?? -Infinity) && b > (sorted[0] ?? 0)) breaks.push(b);
  }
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
