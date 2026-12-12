// El Paso's adopted budget books end with Schedule A (revenue and expenditure changes the Council
// made to the City Manager's proposed budget) and Schedule B (staffing changes). Read together with
// the adopted tables, they give the proposed budget as filed: proposed = adopted minus the change.
import { figureValue } from "../lib/layout.ts";

export type ScheduleASection = "gf-revenue" | "gf-spending" | "other-revenue" | "other-spending";

export interface ScheduleAChange {
  section: ScheduleASection;
  department: string;
  division: string;
  account: string;
  description: string;
  amount: number;
  page: number;
}

export interface ScheduleA {
  changes: ScheduleAChange[];
  /** "Total Revisions to the ..." as printed, by section. */
  revisions: Record<ScheduleASection, number>;
}

const SECTION_STARTS: [RegExp, ScheduleASection][] = [
  [/Beginning Proposed General Fund Revenue/, "gf-revenue"],
  [/Beginning Proposed General Fund Expenditures/, "gf-spending"],
  [/Beginning Proposed Non-General Fund Revenue/, "other-revenue"],
  [/Beginning Proposed Non-General Fund Expenditures/, "other-spending"],
];

const ROW =
  /^\s*(?:([A-Z][A-Z&' -]*[A-Z])\s{2,})?(\d{5})\s+(\d{6})\s+(.+?)\s{2,}(\(?[\d,]+\)?)\s*$/;

/** Every change row of Schedule A, by section; each section's rows must add up to its printed total. */
export function parseScheduleA(pages: { page: number; text: string }[]): ScheduleA {
  const changes: ScheduleAChange[] = [];
  const revisions: Partial<Record<ScheduleASection, number>> = {};
  let section: ScheduleASection | null = null;
  let department = "";
  for (const { page, text } of pages)
    for (const line of text.split("\n")) {
      const start = SECTION_STARTS.find(([re]) => re.test(line));
      if (start) {
        section = start[1];
        department = "";
        continue;
      }
      const total = /Total Revisions to the/.exec(line);
      if (total && section) {
        const words = line.trim().split(/\s+/);
        revisions[section] = figureValue(words.at(-1) ?? "") ?? 0;
        section = null;
        continue;
      }
      const row = ROW.exec(line);
      if (!row || !section) continue;
      if (row[1]) department = row[1].trim();
      if (!department) throw new Error(`Schedule A row without a department: ${line.trim()}`);
      changes.push({
        section,
        department,
        division: row[2] ?? "",
        account: row[3] ?? "",
        description: (row[4] ?? "").trim(),
        amount: figureValue(row[5] ?? "") ?? 0,
        page,
      });
    }
  for (const [, s] of SECTION_STARTS) {
    const stated = revisions[s];
    if (stated === undefined) throw new Error(`Schedule A: no "Total Revisions" for ${s}`);
    const sum = changes.filter((c) => c.section === s).reduce((a, c) => a + c.amount, 0);
    if (sum !== stated)
      throw new Error(`Schedule A ${s}: rows add up to ${sum}, the printed total is ${stated}`);
  }
  return { changes, revisions: revisions as Record<ScheduleASection, number> };
}

/** Net change by department in the given sections. */
export function changeByDepartment(
  schedule: ScheduleA,
  sections: ScheduleASection[],
): Map<string, number> {
  const out = new Map<string, number>();
  for (const c of schedule.changes)
    if (sections.includes(c.section))
      out.set(c.department, (out.get(c.department) ?? 0) + c.amount);
  return out;
}

export interface ScheduleBChange {
  department: string;
  jobCode: string;
  title: string;
  action: "Add" | "Delete";
  fte: number;
}

/** Schedule B's position changes, checked against its printed total of revisions. */
export function parseScheduleB(text: string): { changes: ScheduleBChange[]; revisions: number } {
  const changes: ScheduleBChange[] = [];
  let department = "";
  let revisions: number | null = null;
  for (const line of text.split("\n")) {
    const row = /^\s*([A-Z]\d{4})\s+(.+?)\s{2,}(Add|Delete)\s+(\(?[\d.]+\)?)\s*$/.exec(line);
    if (row) {
      if (!department) throw new Error(`Schedule B row without a department: ${line.trim()}`);
      changes.push({
        department,
        jobCode: row[1] ?? "",
        title: (row[2] ?? "").trim(),
        action: row[3] === "Add" ? "Add" : "Delete",
        fte: figureValue(row[4] ?? "") ?? 0,
      });
      continue;
    }
    const total = /^\s*TOTAL REVISIONS\s+(\S+)\s*$/.exec(line);
    if (total) {
      revisions = figureValue(total[1] ?? "") ?? 0;
      continue;
    }
    const heading = /^\s*([A-Z][A-Z&' -]+[A-Z])\s*$/.exec(line);
    const name = heading?.[1];
    if (name && !/SCHEDULE|STAFFING|CHANGES|PROPOSED|DEPARTMENT/.test(name)) department = name;
  }
  if (revisions === null) throw new Error("Schedule B: no TOTAL REVISIONS line");
  const sum = changes.reduce((a, c) => a + c.fte, 0);
  if (Math.abs(sum - revisions) > 1e-9)
    throw new Error(`Schedule B: rows add up to ${sum}, the printed total is ${revisions}`);
  return { changes, revisions };
}
