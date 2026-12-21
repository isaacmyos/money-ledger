// A city government's systems added up by year. A total is given only when every system expected
// that year is in Census's unit file and reports the figure; otherwise it is not_reported, and
// the year's notes name what is missing.
import {
  PENSION_COUNT_MEASURES,
  PENSION_DOLLAR_MEASURES,
  type CityPensionFile,
  type PensionAmount,
  type PensionCount,
} from "../../schema/pensions.ts";
import { fundedYear, type GroupMember } from "./funded.ts";
import type { BuiltSystem } from "./systems.ts";
import { measureWords } from "./state-years.ts";
import { CENSUS_OF_GOVERNMENTS_YEARS, UNIT_YEARS } from "./sources.ts";
import { entryOf, must } from "../../shared/must.ts";

type CityYear = CityPensionFile["years"][number];

const LAST_CENSUS_YEAR = Math.max(...CENSUS_OF_GOVERNMENTS_YEARS);

/**
 * Years a system should be in the unit file: from its first to its last appearance, and through
 * the latest year if it was in the last Census of Governments (which lists every system then in
 * existence). A gap inside that span is Census's file missing it, or a sample that left it out.
 */
export function expectedYears(present: readonly number[]): number[] {
  const first = Math.min(...present);
  const last = present.includes(LAST_CENSUS_YEAR) ? Math.max(...UNIT_YEARS) : Math.max(...present);
  return UNIT_YEARS.filter((y) => y >= first && y <= last);
}

export function buildCityYears(systems: readonly BuiltSystem[]): CityYear[] {
  const expected = new Map(
    systems.map((b) => [b, new Set(expectedYears(b.system.years.map((y) => y.surveyYear)))]),
  );
  const out: CityYear[] = [];
  for (const year of UNIT_YEARS) {
    const due = systems.filter((b) => entryOf(expected, b).has(year));
    if (due.length === 0) continue;
    const rows = due.map((b) => ({ b, y: b.system.years.find((x) => x.surveyYear === year) }));
    const missing = rows.filter((r) => r.y === undefined).map((r) => r.b.system);
    const present = rows.flatMap((r) => (r.y ? [r.y] : []));
    const complete = missing.length === 0;
    const dollars = {} as Record<(typeof PENSION_DOLLAR_MEASURES)[number], PensionAmount>;
    for (const m of PENSION_DOLLAR_MEASURES) {
      const values = present.map((y) => y[m]);
      dollars[m] =
        complete && values.every((v) => v.kind === "value")
          ? {
              kind: "value",
              amount: values.reduce((s, v) => s + (v.kind === "value" ? v.amount : 0), 0),
            }
          : { kind: "not_reported" };
    }
    const counts = {} as Record<(typeof PENSION_COUNT_MEASURES)[number], PensionCount>;
    for (const m of PENSION_COUNT_MEASURES) {
      const values = present.map((y) => y[m]);
      counts[m] =
        complete && values.every((v) => v.kind === "value")
          ? {
              kind: "value",
              count: values.reduce((s, v) => s + (v.kind === "value" ? v.count : 0), 0),
            }
          : { kind: "not_reported" };
    }
    const members: GroupMember[] = rows.map((r) =>
      r.y ? { built: r.b } : { built: r.b, missing: true },
    );
    const notes = missing.map(
      (s) =>
        `Not reported: ${s.name} (Census id ${s.censusId}) is not in Census's ${year} unit file, though it is there in other years, so the city's totals for ${year} are not reported.`,
    );
    if (complete) {
      for (const r of rows) {
        const blank = [...PENSION_DOLLAR_MEASURES, ...PENSION_COUNT_MEASURES].filter(
          (m) => must(r.y, "r.y")[m].kind !== "value",
        );
        if (blank.length > 0)
          notes.push(
            `Not reported: Census's ${year} file has no ${blank.map(measureWords).join(", ")} for ${r.b.system.name}, so the city's ${blank.length === 1 ? "total for it is" : "totals for them are"} not reported.`,
          );
      }
    }
    out.push({
      surveyYear: year,
      systemsExpected: due.length,
      systemsInFile: present.length,
      ...dollars,
      ...counts,
      funded: fundedYear(year, members),
      notes,
    });
  }
  return out;
}
