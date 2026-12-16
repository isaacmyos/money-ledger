// Read Memphis's cached answers (fetch.ts) into the shared row shapes (lib/types.ts). Each answer
// row is a group of n rows of the City's table that share division, job title, category, annual
// salary and hourly rate; it becomes n employees, keyed by the group's place in the answers (kept
// in memory, never written). The answers hold no names and the table no employee key. A missing
// column, a name column, a blank division or title, a category outside MEM_CATEGORIES, a regular
// row without an annual salary or with a rate, or a part-time row with a salary or without a rate
// stops the run.
import { readFileSync } from "node:fs";
import type { PositionRow } from "../lib/types.ts";
import { GROUP_FIELDS, MEM_CATEGORIES } from "./config.ts";

/** One group of identical rows (no names). */
export interface MemGroup {
  division: string;
  title: string;
  category: keyof typeof MEM_CATEGORIES;
  /** Annual_Salary in dollars (regular rows), or null. */
  salary: number | null;
  /** Hourly_or_Per_Event_Rate in dollars (part-time rows), or null. */
  rate: number | null;
  n: number;
}

const text = (s: unknown) => (typeof s === "string" ? s.trim().replace(/\s+/g, " ") : "");

const money = (v: unknown, where: string): number | null => {
  if (v === null || v === undefined) return null;
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0)
    throw new Error(`${where}: not an amount: ${String(v)}`);
  return Math.round(v * 100) / 100;
};

export function isCategory(s: string): s is MemGroup["category"] {
  return Object.hasOwn(MEM_CATEGORIES, s);
}

/** Every answer, in order, to groups. */
export function readMemGroups(paths: readonly string[]): MemGroup[] {
  const out: MemGroup[] = [];
  for (const path of paths) {
    const d = JSON.parse(readFileSync(path, "utf8")) as {
      error?: unknown;
      fields?: { name: string }[];
      features?: { attributes: Record<string, unknown> }[];
    };
    if (d.error !== undefined) throw new Error(`${path}: ${JSON.stringify(d.error)}`);
    if (!Array.isArray(d.features)) throw new Error(`${path}: no features`);
    const names = new Set((d.fields ?? []).map((f) => f.name));
    for (const c of GROUP_FIELDS) if (!names.has(c)) throw new Error(`${path}: no ${c} column`);
    if (names.has("Person_Name")) throw new Error(`${path}: Person_Name must not be fetched`);
    d.features.forEach((f, i) => {
      const a = f.attributes;
      const where = `${path} group ${i + 1}`;
      if ("Person_Name" in a) throw new Error(`${where}: a name column`);
      const division = text(a.Division_Name);
      const title = text(a.Job_Title);
      const category = text(a.Category);
      if (division === "" || title === "") throw new Error(`${where}: no division or title`);
      if (!isCategory(category)) throw new Error(`${where}: unknown category "${category}"`);
      const salary = money(a.Annual_Salary, `${where} Annual_Salary`);
      const rate = money(a.Hourly_or_Per_Event_Rate, `${where} Hourly_or_Per_Event_Rate`);
      if (
        category === "Regular" ? salary === null || rate !== null : salary !== null || rate === null
      )
        throw new Error(`${where}: a ${category} row with salary ${salary} and rate ${rate}`);
      const n = a.n ?? a.N;
      if (typeof n !== "number" || !Number.isInteger(n) || n < 1)
        throw new Error(`${where}: count`);
      out.push({ division, title, category, salary, rate, n });
    });
  }
  return out;
}

/**
 * Groups to positions: n employees each. The City's divisions are its departments (Police
 * Services, Fire Services), so they are the agencies, with no level between them and the job
 * title. Category gives the schedule, in the dictionary's words "Regular (full time) or part
 * time"; only regular employees' annual salaries are passed as annual rates, since a part-time
 * hourly or per-event rate comes with no hours. The table has no appointment type and no hire date.
 */
export function memPositions(groups: readonly MemGroup[]): PositionRow[] {
  const out: PositionRow[] = [];
  groups.forEach((g, gi) => {
    for (let k = 0; k < g.n; k++)
      out.push({
        person: `g${gi}:${k}`,
        active: true,
        agency: { code: null, name: g.division },
        division: null,
        job: g.title,
        schedule: MEM_CATEGORIES[g.category],
        temporary: false,
        annualRate: g.category === "Regular" ? g.salary : null,
        fte: null,
        hired: null,
      });
  });
  return out;
}
