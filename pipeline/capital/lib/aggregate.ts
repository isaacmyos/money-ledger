// From a source's lines to one period of a capital dataset (schema/capital.ts): lines of the same
// project (same agency, code and name) are added in cents, each project is then rounded to whole
// dollars once, and every total is the sum of those rounded projects, so the file adds up exactly.
// The publisher's own totals are checked against the cents (checkTotal).
import {
  CAPITAL_AGENCY_PROJECTS,
  CAPITAL_PROJECT_ROWS,
  type CapitalPeriod,
  type CapitalProject,
} from "../../../schema/capital.ts";

export interface CapitalLine {
  agency: string;
  code: string | null;
  name: string;
  cents: number;
  /** The second figure in cents, where the dataset has one. */
  second: number | null;
}

const dollars = (cents: number): number => Math.round(cents / 100);
const clean = (s: string): string => s.replace(/\s+/g, " ").trim();

/** Lines summed by project, whole dollars, the largest first (ties by name, for stable output). */
export function projectsOf(lines: readonly CapitalLine[], hasSecond: boolean): CapitalProject[] {
  const by = new Map<string, { p: CapitalLine; cents: number; second: number }>();
  for (const l of lines) {
    const agency = clean(l.agency) || "Not recorded";
    const name = clean(l.name) || "Not named";
    const key = `${agency}\u0000${l.code ?? ""}\u0000${name}`;
    const hit = by.get(key) ?? { p: { ...l, agency, name }, cents: 0, second: 0 };
    hit.cents += l.cents;
    hit.second += l.second ?? 0;
    by.set(key, hit);
  }
  return [...by.values()]
    .map(({ p, cents, second }) => ({
      name: p.name,
      code: p.code,
      agency: p.agency,
      amount: dollars(cents),
      second: hasSecond ? dollars(second) : null,
    }))
    .sort(
      (a, b) =>
        b.amount - a.amount || a.agency.localeCompare(b.agency) || a.name.localeCompare(b.name),
    );
}

export function periodOf(
  o: { year: number; label: string; planned: boolean },
  lines: readonly CapitalLine[],
  hasSecond: boolean,
): CapitalPeriod {
  const projects = projectsOf(lines, hasSecond);
  if (projects.length === 0) throw new Error(`${o.label}: no lines`);
  const sum = (xs: readonly CapitalProject[]) => xs.reduce((s, x) => s + x.amount, 0);
  const sum2 = (xs: readonly CapitalProject[]) => xs.reduce((s, x) => s + (x.second ?? 0), 0);
  const agencies = new Map<string, CapitalProject[]>();
  for (const p of projects) agencies.set(p.agency, [...(agencies.get(p.agency) ?? []), p]);
  const byAgency = [...agencies]
    .map(([name, ps]) => ({
      name,
      amount: sum(ps),
      second: hasSecond ? sum2(ps) : null,
      count: ps.length,
      projects: ps.slice(0, CAPITAL_AGENCY_PROJECTS),
    }))
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
  const top = projects.slice(0, CAPITAL_PROJECT_ROWS);
  const rest = projects.slice(CAPITAL_PROJECT_ROWS);
  return {
    year: o.year,
    label: o.label,
    planned: o.planned,
    count: projects.length,
    total: sum(projects),
    second: hasSecond ? sum2(projects) : null,
    byAgency,
    projects: top,
    otherProjects: { amount: sum(rest), count: rest.length, second: hasSecond ? sum2(rest) : null },
  };
}

/** The lines' cents against the publisher's own sum: equal to the cent, or the run stops. */
export function checkTotal(
  what: string,
  lines: readonly CapitalLine[],
  publisherCents: number,
): void {
  const got = lines.reduce((s, l) => s + l.cents, 0);
  if (got !== publisherCents)
    throw new Error(
      `${what}: the lines give ${got} cents; the publisher's own sum is ${publisherCents}`,
    );
}
