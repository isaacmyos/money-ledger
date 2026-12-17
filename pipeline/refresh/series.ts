// The figures a refresh compares before and after: one series per place and measure. Each layer's
// outputs are turned into series by the summarize functions in summaries/, and the change summary
// (summary.ts) and the status command (status.ts) read only these.

/** One period of a series: a fiscal year, a survey year, a month or a budget stage. */
export interface Point {
  /** As readers see it: "FY2026", "2025", "2026-11", "FY2027 adopted". */
  period: string;
  /** The year the period is named for (a fiscal year is named for the year it ends). */
  year: number;
  /** The last day of the period, YYYY-MM-DD, where the data says it. */
  ends?: string;
  value: number;
  /** False for a period still being reported, whose value is expected to move. */
  settled: boolean;
}

export type Unit = "dollars" | "count" | "index";

export interface Series {
  placeId: string;
  /** Stable within a place: "spending-state_government", "checkbook-total". */
  key: string;
  label: string;
  unit: Unit;
  points: readonly Point[];
  /** When the latest value rises, the change summary lists this under "Needs a look". */
  reviewWhenRising?: string;
}

/** A dataset's period named for the year it ends: the last day of that fiscal year. */
export function fiscalYearEnds(year: number, startMonth: number): string {
  const month = startMonth === 1 ? 12 : startMonth - 1;
  const day = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Marks every point but the latest as settled: for series whose newest year can still move. */
export function settledButLatest(points: readonly Omit<Point, "settled">[]): Point[] {
  const latest = Math.max(...points.map((p) => p.year));
  return points.map((p) => ({ ...p, settled: p.year < latest }));
}

/** A series, or nothing when it has no points (a summary never shows an empty line). */
export function series(
  placeId: string,
  key: string,
  label: string,
  points: readonly Point[],
  unit: Unit = "dollars",
): Series[] {
  return points.length === 0 ? [] : [{ placeId, key, label, unit, points }];
}
