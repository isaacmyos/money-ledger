// Read Virginia Beach's cached pages (fetch.ts) into the shared row shapes (lib/types.ts). Every row
// of the table is one position and its holder; the table has no employee key and no names, so each
// row is its own person, keyed by its place in the table (kept in memory, never written). A missing
// column, a blank department, title or hire date, a date that isn't M/D/YYYY or a Base Pay that is
// neither an hourly rate nor a biweekly one stops the run.
import { readFileSync } from "node:fs";
import type { PositionRow } from "../lib/types.ts";
import { ROW_FIELDS, VB_PAY_FORMS } from "./config.ts";

/** One row of the table as read (Position_ID is never fetched). */
export interface VbRow {
  department: string;
  organization: string;
  title: string;
  /** ISO date the employee first began employment with the City. */
  hired: string;
  /** ISO date the employee began in the current title. */
  inTitle: string;
  /** Base Pay in cents, as written. */
  payCents: number;
  /** Base Pay's form, by size: an hourly rate, a biweekly rate, or 0. */
  form: "hourly" | "biweekly" | "zero";
}

const MONTH_DAY_YEAR = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

/** "8/20/2021" -> "2021-08-20". */
export function isoDate(s: string | null | undefined, where: string): string {
  const m = MONTH_DAY_YEAR.exec((s ?? "").trim());
  if (m === null) throw new Error(`${where}: not a date: "${s}"`);
  const [, mm, dd, yyyy] = m;
  const iso = `${yyyy}-${mm!.padStart(2, "0")}-${dd!.padStart(2, "0")}`;
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso)
    throw new Error(`${where}: not a date: "${s}"`);
  return iso;
}

/** "5,029.60" -> 502960 (cents). */
export function payCents(s: string | null | undefined, where: string): number {
  const t = (s ?? "").trim();
  if (!/^(\d{1,3}(,\d{3})+|\d+)(\.\d{1,2})?$/.test(t)) throw new Error(`${where}: Base_Pay "${s}"`);
  const [whole = "0", frac = ""] = t.replace(/,/g, "").split(".");
  return Number(whole) * 100 + Number((frac + "00").slice(0, 2));
}

/** Base Pay's form, by size (config.ts VB_PAY_FORMS); a value between the ranges stops the run. */
export function payForm(cents: number, where: string): VbRow["form"] {
  const d = cents / 100;
  if (cents === 0) return "zero";
  if (d < VB_PAY_FORMS.hourlyMax) return "hourly";
  if (d >= VB_PAY_FORMS.biweeklyMin && d < VB_PAY_FORMS.biweeklyMax) return "biweekly";
  // The City's dictionary also names annual salaries; the table has none (see run.ts).
  throw new Error(`${where}: Base_Pay ${d} is neither an hourly nor a biweekly rate`);
}

const text = (s: unknown) => (typeof s === "string" ? s.trim().replace(/\s+/g, " ") : "");

/** Every cached page, in order, to rows. */
export function readVbPages(paths: readonly string[]): VbRow[] {
  const out: VbRow[] = [];
  paths.forEach((path, p) => {
    const d = JSON.parse(readFileSync(path, "utf8")) as {
      error?: unknown;
      fields?: { name: string }[];
      features?: { attributes: Record<string, unknown> }[];
    };
    if (d.error !== undefined) throw new Error(`${path}: ${JSON.stringify(d.error)}`);
    if (!Array.isArray(d.features)) throw new Error(`${path}: no features`);
    const names = new Set((d.fields ?? []).map((f) => f.name));
    for (const c of ROW_FIELDS) if (!names.has(c)) throw new Error(`${path}: no ${c} column`);
    if (names.has("Position_ID")) throw new Error(`${path}: Position_ID must not be fetched`);
    d.features.forEach((f, i) => {
      const a = f.attributes;
      const where = `page ${p + 1} row ${i + 1}`;
      const department = text(a.Department);
      const title = text(a.Position_Title);
      if (department === "" || title === "") throw new Error(`${where}: no department or title`);
      const cents = payCents(a.Base_Pay as string, where);
      out.push({
        department,
        organization: text(a.Supervisory_Organization),
        title,
        hired: isoDate(a.Initial_Hire_Date as string, `${where} Initial_Hire_Date`),
        inTitle: isoDate(a.Date_in_Title as string, `${where} Date_in_Title`),
        payCents: cents,
        form: payForm(cents, where),
      });
    });
  });
  return out;
}

/**
 * Rows to positions. Rows with a Base Pay of zero are left out (no City pay rate: Board of
 * Equalization members, contingent workers and a few positions in the Health Department and
 * Juvenile Probation; run.ts lists them in the notes). Base Pay is not passed as a rate: the table
 * has no full- or part-time field, and its hourly and biweekly rates follow FLSA pay practice, not
 * the schedule (every police officer is hourly, every firefighter past recruit biweekly), so full-time salaries
 * can't be told apart (request 24's `ratesWithoutSchedule`).
 */
export function vbPositions(rows: readonly VbRow[]): PositionRow[] {
  const out: PositionRow[] = [];
  rows.forEach((r, i) => {
    if (r.form === "zero") return;
    out.push({
      person: `row:${i}`,
      active: true,
      agency: { code: null, name: r.department },
      division: r.organization === "" ? null : r.organization,
      job: r.title,
      schedule: "other",
      temporary: false,
      annualRate: null,
      fte: null,
      hired: r.hired,
    });
  });
  return out;
}
