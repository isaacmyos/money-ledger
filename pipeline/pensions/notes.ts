// Plain-English notes for the state files: Census's revisions, levels with no systems, and the
// break in Census's count of systems.
import type { PensionLevel, StatePensionFile } from "../../schema/pensions.ts";
import { MEASURES } from "./items.ts";
import type { SummaryDifference } from "./reconcile.ts";
import { SUMMARY_URLS } from "./sources.ts";
import { levelWords, measureWords } from "./state-years.ts";
import { firstOf, lastOf, must } from "../../shared/must.ts";

type StateYear = StatePensionFile["years"][number];

const shown = (d: SummaryDifference, value: number | null, thousands: boolean) => {
  if (value === null) return "none";
  if (!MEASURES[d.measure].dollars) return value.toLocaleString("en-US");
  const dollars = thousands ? value * 1000 : value;
  return `$${dollars.toLocaleString("en-US")}`;
};

/** The note for a state and year whose figures Census changed after its first summary table. */
export function revisionNotes(
  year: number,
  fips: string,
  diffs: readonly SummaryDifference[],
): string[] {
  const mine = diffs.filter((d) => d.fips === fips);
  if (mine.length === 0) return [];
  const gap = (d: SummaryDifference) =>
    Math.abs((d.bulk ?? 0) - d.summary * (MEASURES[d.measure].dollars ? 1000 : 1));
  const example = firstOf([...mine].sort((a, b) => gap(b) - gap(a)));
  const file = decodeURIComponent(
    lastOf(must(SUMMARY_URLS[year], `SUMMARY_URLS[${year}]`).split("/")),
  );
  return [
    `Census revised ${mine.length} of these ${year} figures after first publishing them in its summary table (${file}); for example, ${measureWords(example.measure)} of ${levelWords(example.level)}: ${shown(example, example.summary, true)} first, ${shown(example, example.bulk, false)} now. We show the revised figures, from Census's time series, which match its unit file.`,
  ];
}

export function stateNotes(name: string, years: readonly StateYear[]): string[] {
  const latest = lastOf(years);
  const notes: string[] = [
    "Census counts defined-benefit pension systems run by the state or its local governments. Defined-contribution plans (like 401(k) and 457 plans) and retiree health plans are not included.",
    "Census's count of systems rises from 3,972 nationally in 2014 to 6,299 in 2015, then falls to 5,529 in 2017 and 4,394 in 2022. Census's tables don't explain the change, so compare a state's number of systems across those years with care.",
  ];
  for (const level of ["state", "local"] as const satisfies readonly PensionLevel[]) {
    if (latest.levels[level].systems.kind === "not_applicable")
      notes.push(
        `Census lists no ${levelWords(level)} in ${name === "District of Columbia" ? "the District of Columbia" : name} in ${latest.surveyYear}.`,
      );
  }
  return notes;
}
