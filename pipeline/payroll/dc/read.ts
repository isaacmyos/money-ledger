// Read the District's cached answers (fetch.ts) into the shared row shapes (lib/types.ts). Each
// answer row is a group of n rows of DCHR's table that share agency, title, grade, rate, hire date
// and appointment; it becomes n employees, keyed by the group's place in the answers (kept in
// memory, never written). The table has no names here and no employee key. A missing column, a
// blank agency, title or appointment, a hire date that isn't YYYY-MM-DD, a rate that isn't a plain
// amount or an appointment type outside DC_APPOINTMENTS stops the run.
import { readFileSync } from "node:fs";
import type { PositionRow } from "../lib/types.ts";
import { GROUP_FIELDS } from "./config.ts";

/** One group of identical rows (no names). */
export interface DcGroup {
  agency: string;
  title: string;
  grade: string | null;
  /** COMPRATE in cents, as written. */
  rateCents: number;
  /** ISO date, as written. */
  hired: string;
  appointment: string;
  n: number;
}

/**
 * The table's types of appointment: the personnel service ("CS" Career Service, "Ed" Educational
 * Service, "ExS" Excepted Service, "Exe" Executive Service, "LS" Legal Service, "MSS" Management
 * Supervisory Service) and the appointment: "Reg" regular, "Term" a term (limited-term)
 * appointment, "Temp" temporary. "Acting" stands alone. Term and temporary appointments count as
 * temporary.
 */
export const DC_SERVICES = ["CS", "Ed", "ExS", "Exe", "LS", "MSS"] as const;
export function appointmentKind(
  a: string,
  where: string,
): "regular" | "term" | "temporary" | "acting" {
  if (a === "Acting") return "acting";
  const m = /^([A-Za-z]+) - (Reg|Term|Temp)$/.exec(a);
  if (m === null || !(DC_SERVICES as readonly string[]).includes(m[1]!))
    throw new Error(`${where}: unknown appointment "${a}"`);
  return m[2] === "Reg" ? "regular" : m[2] === "Term" ? "term" : "temporary";
}

/**
 * COMPRATE's forms. The University's adjunct faculty (a title with "adjunct") are paid by the
 * course or the credit hour, whatever the amount (about $200 to $7,100 on December 15, 2026).
 * Otherwise, under $1,000 is a rate by the hour (or, for a few other faculty, the class hour; the
 * highest was $741.23) and $1,000 or more a yearly rate (the lowest was $1,040, an intern's).
 */
export const DC_YEARLY_MIN = 1000;
export type RateForm = "yearly" | "hourly" | "course" | "none";
export function rateForm(g: Pick<DcGroup, "title" | "rateCents">): RateForm {
  if (g.rateCents === 0) return "none";
  if (/adjunct/i.test(g.title)) return "course";
  return g.rateCents >= DC_YEARLY_MIN * 100 ? "yearly" : "hourly";
}

/** "135017.00" -> 13501700 (cents). */
export function rateCents(s: unknown, where: string): number {
  const t = typeof s === "string" ? s.trim() : "";
  if (!/^\d+(\.\d{1,2})?$/.test(t)) throw new Error(`${where}: COMPRATE "${String(s)}"`);
  const [whole = "0", frac = ""] = t.split(".");
  return Number(whole) * 100 + Number((frac + "00").slice(0, 2));
}

/** "2017-09-05", checked to be a real day. */
export function isoDate(s: unknown, where: string): string {
  const t = typeof s === "string" ? s.trim() : "";
  const d = new Date(`${t}T00:00:00Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(t) ||
    Number.isNaN(d.getTime()) ||
    d.toISOString().slice(0, 10) !== t
  )
    throw new Error(`${where}: not a date: "${String(s)}"`);
  return t;
}

const text = (s: unknown) => (typeof s === "string" ? s.trim().replace(/\s+/g, " ") : "");

/** Every whole answer, in order, to groups. */
export function readDcGroups(paths: readonly string[]): DcGroup[] {
  const out: DcGroup[] = [];
  for (const path of paths) {
    const d = JSON.parse(readFileSync(path, "utf8")) as {
      error?: unknown;
      fields?: { name: string }[];
      features?: { attributes: Record<string, unknown> }[];
    };
    if (d.error !== undefined) throw new Error(`${path}: ${JSON.stringify(d.error)}`);
    if (!Array.isArray(d.features)) throw new Error(`${path}: no features`);
    const names = new Set((d.fields ?? []).map((f) => f.name.toUpperCase()));
    // An empty answer has no fields to check.
    if (d.features.length > 0)
      for (const c of GROUP_FIELDS) if (!names.has(c)) throw new Error(`${path}: no ${c} column`);
    for (const n of ["FIRST_NAME", "LAST_NAME"])
      if (names.has(n)) throw new Error(`${path}: ${n} must not be fetched`);
    d.features.forEach((f, i) => {
      const a = f.attributes;
      const where = `${path} group ${i + 1}`;
      for (const k of Object.keys(a))
        if (/NAME/i.test(k)) throw new Error(`${where}: a name column`);
      const agency = text(a.DESCRSHORT);
      const title = text(a.JOBTITLE);
      const appointment = text(a.GVT_TYPE_OF_APPT);
      if (agency === "" || title === "" || appointment === "")
        throw new Error(`${where}: no agency, title or appointment`);
      appointmentKind(appointment, where);
      const n = a.N ?? a.n;
      if (typeof n !== "number" || !Number.isInteger(n) || n < 1)
        throw new Error(`${where}: count`);
      const grade = text(a.GRADE);
      out.push({
        agency,
        title,
        grade: grade === "" ? null : grade,
        rateCents: rateCents(a.COMPRATE, where),
        hired: isoDate(a.HIREDATE_STRING, where),
        appointment,
        n,
      });
    });
  }
  return out;
}

/**
 * Groups to positions: n employees each. The rate's form stands in for the schedule (a yearly rate
 * as "full_time"; an hourly or per-course one, or none, as "other": the table has no full- or
 * part-time field), and only yearly rates are passed as annual rates: nothing says how many hours
 * or courses the others are for. Term and temporary appointments are temporary. `names` gives each agency code its name.
 */
export function dcPositions(
  groups: readonly DcGroup[],
  names: ReadonlyMap<string, string>,
): PositionRow[] {
  const out: PositionRow[] = [];
  groups.forEach((g, gi) => {
    const kind = appointmentKind(g.appointment, `group ${gi + 1}`);
    const yearly = rateForm(g) === "yearly";
    const name = names.get(g.agency);
    if (name === undefined) throw new Error(`No name for agency ${g.agency}`);
    for (let k = 0; k < g.n; k++)
      out.push({
        person: `g${gi}:${k}`,
        active: true,
        agency: { code: g.agency, name },
        division: null,
        job: g.title,
        schedule: yearly ? "full_time" : "other",
        temporary: kind === "term" || kind === "temporary",
        annualRate: yearly ? g.rateCents / 100 : null,
        fte: null,
        hired: g.hired,
      });
  });
  return out;
}
