// Read one MMB payroll workbook into the shared row shapes (lib/types.ts). Columns are found by
// header name, so a reordered year still reads; a missing column stops the run. EMPLOYEE_NAME is
// never read: no column of it is touched below.
import { excelDate, xlsxRows } from "../../checkbooks/lib/xlsx.ts";
import type { EarningsRow, PositionRow, Schedule } from "../lib/types.ts";
import { MN, MN_TEMPORARY } from "./config.ts";
import { itemAt } from "../../../shared/must.ts";

export interface MnYearRows {
  positions: PositionRow[];
  earnings: EarningsRow[];
  /** Sum of the earnings sheet's TOTAL_WAGES column as written, in cents: the source_total check. */
  totalColumnCents: number;
  /** The sheets read, for the receipts. */
  hrSheet: string;
  earningsSheet: string;
  activeColumn: string;
  /** Rows skipped because they were blank. */
  blankRows: number;
  branches: Map<string, number>;
}

const HR_COLUMNS = [
  "TEMPORARY_ID",
  "AGENCY_NBR",
  "AGENCY_NAME",
  "DEPARTMENT_NAME",
  "BRANCH_NAME",
  "JOB_TITLE",
  "REG_TEMP_DESC",
  "ORIGINAL_HIRE_DATE",
  "LAST_HIRE_DATE",
  "FULL_PART_TIME_DESC",
  "COMPENSATION_RATE",
  "COMP_FREQUENCY_DESC",
  "POSITION_FTE",
] as const;
/**
 * Columns for the breakdowns (schema/payroll.ts BREAKDOWN_KINDS), read where a year has them:
 * fiscal 2016's file has a postal code instead of the county. "-" or blank is no value.
 */
export const MN_FACET_COLUMNS = {
  county: "LOCATION_COUNTY_NAME",
  union: "BARGAINING_UNIT_NAME",
  tier: "BRANCH_NAME",
} as const;

const EARN_COLUMNS = [
  "TEMPORARY_ID",
  "REGULAR_WAGES",
  "OVERTIME_WAGES",
  "OTHER_WAGES",
  "TOTAL_WAGES",
] as const;

const SCHEDULES: Record<string, Schedule> = {
  "Full-Time": "full_time",
  "Part-Time": "part_time",
  Intermittent: "other",
};

function indexOf<const K extends readonly string[]>(
  header: readonly string[],
  names: K,
  where: string,
): Record<K[number], number> {
  const out = {} as Record<K[number], number>;
  for (const n of names) {
    const i = header.indexOf(n);
    if (i < 0) throw new Error(`${where}: no ${n} column (columns: ${header.join(", ")})`);
    out[n as K[number]] = i;
  }
  return out;
}

/** A wage cell: blank or "-" is no pay of that kind (some years leave zeros blank or dashed). */
const money = (s: string, where: string): number => {
  if (s.trim() === "" || s.trim() === "-") return 0;
  const v = Number(s);
  if (!Number.isFinite(v)) throw new Error(`${where}: not a number: "${s}"`);
  return v;
};

/** An Excel serial date or "-" (none). */
const dateOf = (s: string): string | null => (/^\d+(\.\d+)?$/.test(s) ? excelDate(s) : null);

/** The yearly pay rate of a position (MMB's hours and pay periods). */
export function mnAnnualRate(rate: string, frequency: string): number | null {
  const r = Number(rate);
  if (rate.trim() === "" || !Number.isFinite(r) || r <= 0) return null;
  if (frequency === "Hourly") return r * MN.hoursPerYear;
  if (frequency === "Biweekly") return r * MN.payPeriodsPerYear;
  throw new Error(`Unknown pay frequency "${frequency}"`);
}

export async function readMnYear(path: string, fy: number): Promise<MnYearRows> {
  const out: MnYearRows = {
    positions: [],
    earnings: [],
    totalColumnCents: 0,
    hrSheet: "",
    earningsSheet: "",
    activeColumn: "",
    blankRows: 0,
    branches: new Map(),
  };
  let hr: Record<(typeof HR_COLUMNS)[number], number> | null = null;
  let facetAt: [keyof typeof MN_FACET_COLUMNS, number][] = [];
  let active = -1;
  let earn: Record<(typeof EARN_COLUMNS)[number], number> | null = null;
  for await (const row of xlsxRows(path)) {
    const c = row.cells;
    const cell = (i: number) => (c[i] ?? "").trim();
    if (/HR INFO/i.test(row.sheet)) {
      if (row.row === 1) {
        out.hrSheet = row.sheet;
        hr = indexOf(c, HR_COLUMNS, `FY${fy} ${row.sheet}`);
        active = c.findIndex((h) => h.startsWith("ACTIVE_ON_"));
        if (active < 0) throw new Error(`FY${fy}: no ACTIVE_ON_ column`);
        out.activeColumn = itemAt(c, active);
        facetAt = (Object.entries(MN_FACET_COLUMNS) as [keyof typeof MN_FACET_COLUMNS, string][])
          .map(([kind, name]): [keyof typeof MN_FACET_COLUMNS, number] => [kind, c.indexOf(name)])
          .filter(([, i]) => i >= 0);
        continue;
      }
      if (hr === null) throw new Error(`FY${fy}: HR rows before the header`);
      if (cell(hr.TEMPORARY_ID) === "" && cell(hr.AGENCY_NAME) === "") {
        out.blankRows++;
        continue;
      }
      const where = `FY${fy} ${row.sheet} row ${row.row}`;
      const sched = SCHEDULES[cell(hr.FULL_PART_TIME_DESC)];
      if (sched === undefined)
        throw new Error(`${where}: schedule "${cell(hr.FULL_PART_TIME_DESC)}"`);
      const flag = cell(active).toUpperCase();
      if (flag !== "YES" && flag !== "NO" && flag !== "Y" && flag !== "N")
        throw new Error(`${where}: active flag "${cell(active)}"`);
      const fte = Number(cell(hr.POSITION_FTE));
      const branch = cell(hr.BRANCH_NAME) || "Unknown";
      out.branches.set(branch, (out.branches.get(branch) ?? 0) + (flag.startsWith("Y") ? 1 : 0));
      out.positions.push({
        person: cell(hr.TEMPORARY_ID),
        active: flag.startsWith("Y"),
        agency: { code: cell(hr.AGENCY_NBR) || null, name: cell(hr.AGENCY_NAME) },
        division: cell(hr.DEPARTMENT_NAME) || null,
        job: cell(hr.JOB_TITLE).replace(/\s+/g, " ") || "Title not given",
        schedule: sched,
        temporary: MN_TEMPORARY.has(cell(hr.REG_TEMP_DESC)),
        annualRate: mnAnnualRate(cell(hr.COMPENSATION_RATE), cell(hr.COMP_FREQUENCY_DESC)),
        fte: cell(hr.POSITION_FTE) === "" || !Number.isFinite(fte) ? null : fte,
        hired: dateOf(cell(hr.LAST_HIRE_DATE)) ?? dateOf(cell(hr.ORIGINAL_HIRE_DATE)),
        facets: Object.fromEntries(
          facetAt.map(([kind, i]) => [kind, cell(i) === "" || cell(i) === "-" ? null : cell(i)]),
        ),
      });
    } else if (/EARNINGS/i.test(row.sheet)) {
      if (row.row === 1) {
        out.earningsSheet = row.sheet;
        earn = indexOf(c, EARN_COLUMNS, `FY${fy} ${row.sheet}`);
        continue;
      }
      if (earn === null) throw new Error(`FY${fy}: earnings rows before the header`);
      if (cell(earn.TEMPORARY_ID) === "") {
        out.blankRows++;
        continue;
      }
      const where = `FY${fy} ${row.sheet} row ${row.row}`;
      const total = money(cell(earn.TOTAL_WAGES), where);
      out.totalColumnCents += Math.round(total * 100);
      out.earnings.push({
        person: cell(earn.TEMPORARY_ID),
        regular: money(cell(earn.REGULAR_WAGES), where),
        overtime: money(cell(earn.OVERTIME_WAGES), where),
        other: money(cell(earn.OTHER_WAGES), where),
        total,
      });
    }
  }
  if (out.positions.length === 0 || out.earnings.length === 0)
    throw new Error(`FY${fy}: no HR or earnings rows`);
  return out;
}
