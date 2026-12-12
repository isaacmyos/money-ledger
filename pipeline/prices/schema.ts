// Shape of data/prices/cpi-u.json, and the one rule for turning it into a fiscal-year price level:
// the average of the twelve monthly index values in that fiscal year. Pure, so the site uses it.
import { z } from "zod";
import { ValidationError } from "../../schema/validate.ts";

const month = z.strictObject({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), // "2024-06"
  /** Index, 1982-84 = 100. null: BLS published no value for that month, and says why. */
  value: z.number().positive().nullable(),
  note: z.string().min(1).optional(),
});

const cpiFile = z.strictObject({
  series: z.string().min(1),
  title: z.string().min(1),
  sourceIds: z.array(z.string().min(1)).min(1),
  /** Every month from the first to the latest, oldest first, with no gaps. */
  months: z.array(month).min(12),
  notes: z.array(z.string()),
});

export type CpiFile = z.infer<typeof cpiFile>;

export function validateCpi(input: unknown, label = "CPI file"): CpiFile {
  const result = cpiFile.safeParse(input);
  if (!result.success) throw new ValidationError(label, result.error);
  const months = result.data.months.map((m) => m.month);
  for (let i = 1; i < months.length; i++) {
    const [y, m] = (months[i - 1] as string).split("-").map(Number) as [number, number];
    const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
    if (months[i] !== next) throw new Error(`${label}: expected ${next} after ${months[i - 1]}`);
  }
  return result.data;
}

export interface FiscalYearShape {
  startMonth: number;
  endMonth: number;
}

export interface FiscalIndex {
  /** Average index over the fiscal year's published months. */
  value: number;
  /** Months BLS never published (value null in the file), left out of the average. */
  skipped: string[];
}

/** Most months a fiscal year may lack and still get a price level. */
export const MAX_SKIPPED = 1;

/**
 * The average index over a fiscal year's twelve months (named for the year it ends). Fiscal 2024
 * for a July start is July 2023 to June 2024. A month BLS never published is left out of the
 * average (at most one); a month not yet published, or any other gap, gives null.
 */
export function fiscalYearIndex(
  cpi: CpiFile,
  year: number,
  fy: FiscalYearShape,
): FiscalIndex | null {
  // The site asks for the same few years thousands of times while building pages.
  let cache = memo.get(cpi);
  if (cache === undefined) {
    cache = new Map();
    memo.set(cpi, cache);
  }
  const key = `${year}:${fy.startMonth}`;
  if (!cache.has(key)) cache.set(key, computeIndex(cpi, year, fy));
  return cache.get(key) ?? null;
}

const memo = new WeakMap<CpiFile, Map<string, FiscalIndex | null>>();
const monthMaps = new WeakMap<CpiFile, Map<string, number | null>>();

function computeIndex(cpi: CpiFile, year: number, fy: FiscalYearShape): FiscalIndex | null {
  let byMonth = monthMaps.get(cpi);
  if (byMonth === undefined) {
    byMonth = new Map(cpi.months.map((m) => [m.month, m.value]));
    monthMaps.set(cpi, byMonth);
  }
  const startYear = fy.startMonth === 1 ? year : year - 1;
  let sum = 0;
  let count = 0;
  const skipped: string[] = [];
  for (let i = 0; i < 12; i++) {
    const offset = fy.startMonth - 1 + i; // months after January of the start year
    const key = `${startYear + Math.floor(offset / 12)}-${String((offset % 12) + 1).padStart(2, "0")}`;
    const value = byMonth.get(key);
    if (value === undefined) return null;
    if (value === null) skipped.push(key);
    else {
      sum += value;
      count++;
    }
  }
  return skipped.length > MAX_SKIPPED ? null : { value: sum / count, skipped };
}
