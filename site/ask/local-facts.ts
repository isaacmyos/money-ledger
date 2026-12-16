// The compact table of a state's local governments in its Ask AI file (data/local/,
// pages/local.ts), for get_local (local.ts). Built at build time; the tool reads only this.
import { E, F, S } from "../../schema/local.ts";
import type { PlaceFile } from "../../schema/types.ts";
import type { SiteData } from "../pages/data.ts";
import { localFile, localPlan, TYPE_LETTER } from "../pages/local.ts";

/** A state's local governments, for get_local. Amounts in thousands of dollars, as in the file. */
export interface AskLocal {
  /** The state's id. */
  id: string;
  href: string;
  lead: number;
  years: number[];
  complete: number[];
  /** [year, revenue, spending, debt]: Census's total for every local government in the state. */
  published: number[][];
  names: string;
  /** One letter per unit (pages/local.ts TYPE_LETTER). */
  types: string;
  counties: string;
  /** [unit index, page]. */
  links: [number, string][];
  /** Per unit: [year, residents, revenue, spending, debt] for each year Census lists it. */
  f: number[][][];
  /** Per unit: its latest [year, full-time, part-time] employees, or []. */
  e: number[][];
  /** Per unit: its latest [year, students, current spending per student] (school districts), or []. */
  s: number[][];
  /** Per unit: its three largest functions in its latest year, [label key, amount]. */
  top: [string, number][][];
}

export function askLocal(data: SiteData, file: PlaceFile): AskLocal | null {
  if (file.place.kind !== "state") return null;
  const f = localFile(data, file.place.id);
  if (f === null) return null;
  const plan = localPlan(data, f);
  return {
    id: file.place.id,
    href: `/${file.place.slug}/local/`,
    lead: plan.lead,
    years: f.financeYears,
    complete: f.censusYears,
    published: f.totals.map((t) => [
      t.year,
      t.published.revenue,
      t.published.spending,
      t.published.debt,
    ]),
    names: f.units.map((u) => u.name).join("\n"),
    types: f.units.map((u) => TYPE_LETTER[u.type]).join(""),
    counties: f.units.map((u) => u.county).join("\n"),
    links: [...plan.links].sort((a, b) => a[0] - b[0]),
    f: f.units.map((u) =>
      u.f.map((r) => [r[F.year]!, r[F.population]!, r[F.revenue]!, r[F.spending]!, r[F.debt]!]),
    ),
    e: f.units.map((u) => {
      const r = u.e.at(-1);
      return r === undefined ? [] : [r[E.year]!, r[E.fullTime]!, r[E.partTime]!];
    }),
    s: f.units.map((u) => {
      const r = u.s.at(-1);
      return r === undefined ? [] : [r[S.year]!, r[S.enrollment]!, r[S.perPupil]!];
    }),
    top: f.units.map((u) => {
      const r = u.f.at(-1);
      if (r === undefined) return [];
      return f.spendingKeys
        .map((key, j) => [key, r[F.sources + f.revenueKeys.length + j]!] as [string, number])
        .filter((x) => x[1] > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3);
    }),
  };
}
