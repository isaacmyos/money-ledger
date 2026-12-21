// Read Charlotte's cached answers (fetch.ts) into the shared row shapes (lib/types.ts). Each answer
// row is a group of n rows of the City's table that share department, division, title, annual
// rate, schedule and appointment; it becomes n employees, keyed by the group's place in the
// answers (kept in memory, never written). The answers hold no names, and the table has no employee
// key. A missing column, a name column, a blank department, division or title, a schedule other
// than F or P, an appointment other than R, T or blank, a negative rate or a department code not in
// CLT_DEPARTMENTS stops the run.
import type { PositionRow } from "../lib/types.ts";
import { readAnswer } from "./fetch.ts";
import { CLT_DEPARTMENTS, GROUP_FIELDS } from "./config.ts";
import { must } from "../../../shared/must.ts";

/** One group of identical rows (no names). */
export interface CltGroup {
  /** The department code (the table's Unit). */
  unit: string;
  /** The division (the table's Dept, "Department"). */
  dept: string;
  title: string;
  /** Annual_Rt in dollars as written; null when zero. */
  rate: number | null;
  schedule: "F" | "P";
  /** R regular, T temporary, "" not given. */
  appointment: "R" | "T" | "";
  n: number;
}

const text = (s: unknown) => (typeof s === "string" ? s.trim().replace(/\s+/g, " ") : "");

/** "F" or "P", as written. */
export function scheduleOf(s: unknown, where: string): "F" | "P" {
  const t = text(s);
  if (t !== "F" && t !== "P") throw new Error(`${where}: Full_or_Part_Time "${String(s)}"`);
  return t;
}

/** "R", "T", or "" for a blank (null or empty), as written. */
export function appointmentOf(s: unknown, where: string): "R" | "T" | "" {
  const t = s === null || s === undefined ? "" : text(s);
  if (t !== "R" && t !== "T" && t !== "")
    throw new Error(`${where}: Regular_or_Temp "${String(s)}"`);
  return t;
}

/** The annual rate in dollars, or null for zero. */
export function rateOf(s: unknown, where: string): number | null {
  if (typeof s !== "number" || !Number.isFinite(s) || s < 0)
    throw new Error(`${where}: Annual_Rt "${String(s)}"`);
  return s === 0 ? null : s;
}

/** Every whole answer, in order, to groups. */
export function readCltGroups(paths: readonly string[]): CltGroup[] {
  const out: CltGroup[] = [];
  for (const path of paths) {
    const a = readAnswer(path);
    if (a.cut) throw new Error(`${path}: the answer may be cut short`);
    // An empty answer has no fields to check.
    if (a.features.length > 0)
      for (const c of GROUP_FIELDS)
        if (!a.fields.includes(c)) throw new Error(`${path}: no ${c} column`);
    if (a.fields.some((f) => /name/i.test(f))) throw new Error(`${path}: a name column`);
    a.features.forEach((r, i) => {
      const where = `${path} group ${i + 1}`;
      for (const k of Object.keys(r))
        if (/name/i.test(k)) throw new Error(`${where}: a name column`);
      const unit = text(r.Unit);
      const dept = text(r.Dept);
      const title = text(r.Job_Title);
      if (unit === "" || dept === "" || title === "")
        throw new Error(`${where}: no department, division or title`);
      if (CLT_DEPARTMENTS[unit] === undefined)
        throw new Error(`${where}: unknown department ${unit}`);
      const n = r.n ?? r.N;
      if (typeof n !== "number" || !Number.isInteger(n) || n < 1)
        throw new Error(`${where}: count`);
      out.push({
        unit,
        dept,
        title,
        rate: rateOf(r.Annual_Rt, where),
        schedule: scheduleOf(r.Full_or_Part_Time, where),
        appointment: appointmentOf(r.Regular_or_Temp, where),
        n,
      });
    });
  }
  return out;
}

/**
 * Groups to positions: n employees each, active in the snapshot. Full_or_Part_Time gives the
 * schedule; a T appointment is temporary (a blank one is not counted as temporary); every
 * employee's annual rate is passed, and the shared aggregation reads full-time ones only. The table
 * has no hire dates and no FTE.
 */
export function cltPositions(groups: readonly CltGroup[]): PositionRow[] {
  const out: PositionRow[] = [];
  groups.forEach((g, gi) => {
    for (let k = 0; k < g.n; k++)
      out.push({
        person: `g${gi}:${k}`,
        active: true,
        agency: { code: g.unit, name: must(CLT_DEPARTMENTS[g.unit], `CLT_DEPARTMENTS[${g.unit}]`) },
        division: g.dept,
        job: g.title,
        schedule: g.schedule === "F" ? "full_time" : "part_time",
        temporary: g.appointment === "T",
        annualRate: g.rate,
        fte: null,
        hired: null,
      });
  });
  return out;
}
