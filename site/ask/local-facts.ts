// The compact table of a state's local governments in its Ask AI file (data/local/,
// pages/local.ts), for get_local (local.ts). Built at build time; the tool reads only this.
import { E, F, S } from "../../schema/local.ts";
import type { PlaceFile } from "../../schema/types.ts";
import type { SiteData } from "../pages/data.ts";
import { localFile, localPlan, TYPE_LETTER } from "../pages/local.ts";
import { entryOf, itemAt } from "../../shared/must.ts";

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
  /** County area names, each once; `county` gives each unit's index into them. */
  counties: string;
  county: number[];
  /** [unit index, page]. */
  links: [number, string][];
  /**
   * Each finance year's rows, by column (as the Local tab's y<year>.json): unit indices as gaps
   * from the one before, residents (Census's count for the year, 0 when none), revenue, spending
   * and debt in thousands of dollars. local.ts turns them back into rows per unit.
   */
  y: { year: number; i: number[]; p: number[]; r: number[]; x: number[]; d: number[] }[];
  /** Per unit: its latest [year, full-time, part-time] employees, or []. */
  e: number[][];
  /** Per unit: its latest [year, students, current spending per student] (school districts), or []. */
  s: number[][];
  /** The spending functions `top` points into. */
  keys: string[];
  /** Per unit: its three largest functions in its latest year, [index into keys, amount]. */
  top: [number, number][][];
}

export function askLocal(data: SiteData, file: PlaceFile): AskLocal | null {
  if (file.place.kind !== "state") return null;
  const f = localFile(data, file.place.id);
  if (f === null) return null;
  const plan = localPlan(data, f);
  const counties = [...new Set(f.units.map((u) => u.county))].sort();
  const at = new Map(counties.map((c, i) => [c, i]));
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
    counties: counties.join("\n"),
    county: f.units.map((u) => entryOf(at, u.county)),
    links: [...plan.links].sort((a, b) => a[0] - b[0]),
    y: f.financeYears.map((year) => {
      const col = {
        year,
        i: [] as number[],
        p: [] as number[],
        r: [] as number[],
        x: [] as number[],
        d: [] as number[],
      };
      let before = 0;
      f.units.forEach((u, i) => {
        const r = u.f.find((x) => x[F.year] === year);
        if (r === undefined) return;
        col.i.push(i - before);
        before = i;
        col.p.push(itemAt(r, F.population));
        col.r.push(itemAt(r, F.revenue));
        col.x.push(itemAt(r, F.spending));
        col.d.push(itemAt(r, F.debt));
      });
      return col;
    }),
    keys: [...f.spendingKeys],
    e: f.units.map((u) => {
      const r = u.e.at(-1);
      return r === undefined
        ? []
        : [itemAt(r, E.year), itemAt(r, E.fullTime), itemAt(r, E.partTime)];
    }),
    s: f.units.map((u) => {
      const r = u.s.at(-1);
      return r === undefined
        ? []
        : [itemAt(r, S.year), itemAt(r, S.enrollment), itemAt(r, S.perPupil)];
    }),
    top: f.units.map((u) => {
      const r = u.f.at(-1);
      if (r === undefined) return [];
      return f.spendingKeys
        .map((_, j) => [j, itemAt(r, F.sources + f.revenueKeys.length + j)] as [number, number])
        .filter((x) => x[1] > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3);
    }),
  };
}
