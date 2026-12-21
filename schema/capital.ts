// Shape of a place's capital file, data/capital/<place id>.json: the capital budget, capital plan
// or list of capital projects a state or city publishes as a dataset (docs/capital-method.md).
//
// Each dataset keeps its publisher's own definitions, quoted in the file: what a line is (a
// project, a budget line), what its amount is (an appropriation for one year, a project's total
// budget, a plan's spending over five years), and how a line is placed in a year. Capital amounts
// are plans and authority to spend, not money paid: they are never added to a checkbook's
// payments or to the operating budget, and datasets of one place are never added to each other.
import { z } from "zod";
import { ValidationError } from "./validate.ts";
import { itemAt } from "../shared/must.ts";

export const CAPITAL_SCHEMA_VERSION = 1;

/** Projects listed by name per period, the largest first; the rest are one line. */
export const CAPITAL_PROJECT_ROWS = 30;
/** Projects listed by name under each agency per period. */
export const CAPITAL_AGENCY_PROJECTS = 8;
/** Periods kept per dataset, the latest last. */
export const CAPITAL_PERIODS = 12;

const dollars = z.number().int().refine(Number.isSafeInteger, "amount out of range");
const count = z.number().int().nonnegative();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "an ISO date");

const project = z.strictObject({
  name: z.string().min(1),
  /** The source's own project or budget-line code, if it has one. */
  code: z.string().min(1).nullable(),
  /** The agency or department, as the source names it. */
  agency: z.string().min(1),
  amount: dollars,
  /** The source's second figure (spent to date, actuals), where it has one; else null. */
  second: dollars.nullable(),
});

const agency = z.strictObject({
  name: z.string().min(1),
  amount: dollars,
  second: dollars.nullable(),
  /** Lines (projects or budget lines) counted for the agency. */
  count,
  /** Its largest lines, by name. */
  projects: z.array(project).max(CAPITAL_AGENCY_PROJECTS),
});

const period = z.strictObject({
  /** The fiscal year, or for a plan or a list of active projects, the year of the data's date. */
  year: z.number().int().min(1990).max(2100),
  /** In words: "Fiscal year 2027 (July 2026 to June 2027)", "Five-year plan, fiscal 2027 to 2031". */
  label: z.string().min(4),
  /** Planned years ahead of the budget year, or a year still under way. */
  planned: z.boolean(),
  count,
  total: dollars,
  second: dollars.nullable(),
  /** Every agency, the largest first. */
  byAgency: z.array(agency).min(1),
  /** The largest lines, then everything else in one line. */
  projects: z.array(project).max(CAPITAL_PROJECT_ROWS),
  otherProjects: z.strictObject({ amount: dollars, count, second: dollars.nullable() }),
});

/** A total the publisher prints elsewhere, checked against the lines (or the difference said). */
const check = z.strictObject({
  what: z.string().min(10),
  printed: dollars,
  extracted: dollars,
  tolerance: z.number().int().nonnegative(),
  /** Why they differ, where they do; null when they agree within the tolerance. */
  differs: z.string().min(20).nullable(),
});

const dataset = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(1),
  publisher: z.string().min(1),
  /** The dataset's own page. */
  url: z.url(),
  /** What a line is. */
  record: z.enum(["capital_budget", "capital_plan", "active_projects"]),
  /** The amount column, in a few words for a table head: "Appropriation", "Total project budget". */
  amountLabel: z.string().min(3).max(40),
  /** The publisher's own definition of the amount, quoted. */
  amountDefinition: z.string().min(40),
  /** The second column's head and definition, where there is one. */
  secondLabel: z.string().min(3).max(40).nullable(),
  secondDefinition: z.string().min(40).nullable(),
  /** How a line is placed in a period, in the publisher's words or ours, said as such. */
  yearDefinition: z.string().min(40),
  /** What the dataset covers and leaves out, in words. */
  coverage: z.string().min(40),
  /** The source's agency field, in words ("Department"). */
  agencyField: z.string().min(1),
  /** When the publisher last changed the data. */
  asOf: isoDate,
  periods: z.array(period).min(1).max(CAPITAL_PERIODS),
  checks: z.array(check),
  sourceIds: z.array(z.string().min(1)).min(1),
  notes: z.array(z.string().min(1)),
});

export const capitalFileSchema = z
  .strictObject({
    schemaVersion: z.literal(CAPITAL_SCHEMA_VERSION),
    placeId: z.string().regex(/^(\d{2}|\d{7})$/),
    name: z.string().min(1),
    kind: z.enum(["state", "city"]),
    datasets: z.array(dataset).min(1),
    notes: z.array(z.string().min(1)),
  })
  .superRefine((f, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    const sum = (xs: readonly { amount: number }[]) => xs.reduce((s, x) => s + x.amount, 0);
    const sum2 = (xs: readonly { second: number | null }[]) =>
      xs.reduce((s, x) => s + (x.second ?? 0), 0);
    const ids = new Set<string>();
    for (const d of f.datasets) {
      if (ids.has(d.id)) issue(`two datasets named ${d.id}`);
      ids.add(d.id);
      if ((d.secondLabel === null) !== (d.secondDefinition === null))
        issue(`${d.id}: a second column needs its label and definition`);
      if (d.periods.some((p, i) => i > 0 && p.year <= itemAt(d.periods, i - 1).year))
        issue(`${d.id}: periods must ascend`);
      for (const c of d.checks)
        if (Math.abs(c.printed - c.extracted) > c.tolerance !== (c.differs !== null))
          issue(`${d.id} ${c.what}: printed ${c.printed}, read ${c.extracted}`);
      for (const p of d.periods) {
        const at = `${d.id} ${p.label}`;
        const hasSecond = d.secondLabel !== null;
        if ((p.second === null) === hasSecond) issue(`${at}: second total and column go together`);
        if (sum(p.byAgency) !== p.total) issue(`${at}: agencies sum to ${sum(p.byAgency)}`);
        if (p.byAgency.reduce((s, a) => s + a.count, 0) !== p.count)
          issue(`${at}: agency counts don't sum`);
        const lines = sum(p.projects) + p.otherProjects.amount;
        if (lines !== p.total) issue(`${at}: projects sum to ${lines}, not ${p.total}`);
        if (p.projects.length + p.otherProjects.count !== p.count)
          issue(`${at}: project counts don't sum`);
        if (hasSecond) {
          if (sum2(p.byAgency) !== p.second) issue(`${at}: agencies' second figures don't sum`);
          if (sum2(p.projects) + (p.otherProjects.second ?? 0) !== p.second)
            issue(`${at}: projects' second figures don't sum`);
        }
        if (p.projects.some((r, i) => i > 0 && r.amount > itemAt(p.projects, i - 1).amount))
          issue(`${at}: projects not largest first`);
        if (p.byAgency.some((r, i) => i > 0 && r.amount > itemAt(p.byAgency, i - 1).amount))
          issue(`${at}: agencies not largest first`);
      }
    }
  });

export type CapitalFile = z.infer<typeof capitalFileSchema>;
export type CapitalDataset = z.infer<typeof dataset>;
export type CapitalPeriod = z.infer<typeof period>;
export type CapitalProject = z.infer<typeof project>;
export type CapitalAgency = z.infer<typeof agency>;

export function validateCapitalFile(input: unknown, label = "capital file"): CapitalFile {
  const result = capitalFileSchema.safeParse(input);
  if (!result.success) throw new ValidationError(label, result.error);
  return result.data;
}
