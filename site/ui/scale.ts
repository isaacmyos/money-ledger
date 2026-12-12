// Exact linear scales for hand-drawn charts. Ticks land on 1, 2, 2.5 or 5 times a power of ten,
// and the domain always includes zero so bars and lines are never exaggerated by a cut axis.

export interface Scale {
  min: number;
  max: number;
  ticks: number[];
}

const STEPS = [1, 2, 2.5, 5, 10] as const;

function niceStep(rough: number): number {
  const power = 10 ** Math.floor(Math.log10(rough));
  const fraction = rough / power;
  const step = STEPS.find((s) => fraction <= s) ?? 10;
  return step * power;
}

/** A zero-based scale covering every value, with about `target` ticks. */
export function linearScale(values: readonly number[], target = 4): Scale {
  for (const v of values) {
    if (!Number.isFinite(v)) throw new RangeError(`Chart values must be finite, got ${v}`);
  }
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  if (low === high) return { min: 0, max: 1, ticks: [0, 1] };
  const step = niceStep((high - low) / target);
  const min = Math.floor(low / step) * step;
  const max = Math.ceil(high / step) * step;
  const ticks: number[] = [];
  // Counting steps, not adding them, keeps float error out of tick values.
  const count = Math.round((max - min) / step);
  for (let i = 0; i <= count; i++) ticks.push(Number((min + i * step).toPrecision(12)));
  return { min, max, ticks };
}

/** Position of a value within a scale, 0 at the minimum and 1 at the maximum. */
export function position(scale: Scale, value: number): number {
  return (value - scale.min) / (scale.max - scale.min);
}
