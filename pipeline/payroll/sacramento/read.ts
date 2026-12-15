// Read Sacramento's cached pages (fetch.ts: a year's pay summed on the City's server by employee
// identifier, department, division, title and earning code) into the shared row shapes
// (lib/types.ts), and the server's totals. Fields are found by name; a missing field, a name
// field, a non-numeric amount or an unmapped earning code stops the run. The employee identifier
// stays in memory.
import { readFileSync } from "node:fs";
import { earningsFromPayLines } from "../lib/aggregate.ts";
import type { EarningsRow, PayKind, PayLine, PositionRow } from "../lib/types.ts";
import { GROUP_FIELDS, SAC, sacPayKind } from "./config.ts";

/** One group of the file: a person's pay under one department, division, title and code. */
export interface SacGroup {
  person: string;
  department: string;
  division: string;
  title: string;
  code: string;
  /** Earnings lines summed into the group. */
  lines: number;
  /** Dollars. */
  paid: number;
  /** The latest pay period end date (ISO) among the lines. */
  lastPaid: string;
}

const text = (v: unknown, where: string): string => {
  if (typeof v !== "string") throw new Error(`${where}: not text: ${JSON.stringify(v)}`);
  const t = v.replace(/\s+/g, " ").trim();
  if (t === "") throw new Error(`${where}: blank`);
  return t;
};

const num = (v: unknown, where: string): number => {
  if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`${where}: not a number`);
  return v;
};

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** One cached page to groups, and whether more pages follow. */
export function readPage(path: string): { groups: SacGroup[]; more: boolean } {
  const d = JSON.parse(readFileSync(path, "utf8")) as {
    error?: unknown;
    exceededTransferLimit?: boolean;
    features?: { attributes: Record<string, unknown> }[];
  };
  if (d.error !== undefined) throw new Error(`${path}: ${JSON.stringify(d.error)}`);
  if (!Array.isArray(d.features)) throw new Error(`${path}: no features`);
  const groups: SacGroup[] = [];
  for (const [i, f] of d.features.entries()) {
    const a = f.attributes;
    const where = `${path} row ${i}`;
    for (const k of Object.keys(a))
      if (/name/i.test(k) && !/^(Department|Division)_Name$/.test(k))
        throw new Error(`${where}: a name field (${k})`);
    for (const k of [...GROUP_FIELDS, "lines", "paid", "last_paid"])
      if (!(k in a)) throw new Error(`${where}: no ${k} field`);
    groups.push({
      person: text(a.KEY1, where),
      department: text(a.Department_Name, where),
      division: text(a.Division_Name, where),
      title: text(a.Business_Title, where),
      code: text(a.Earning_Code, where),
      lines: num(a.lines, where),
      paid: num(a.paid, where),
      lastPaid: isoDay(num(a.last_paid, where)),
    });
  }
  return { groups, more: d.exceededTransferLimit === true };
}

/** A year's pages, in order; the last must end the year and no group may repeat. */
export function readYearPages(paths: readonly string[]): SacGroup[] {
  const out: SacGroup[] = [];
  const seen = new Set<string>();
  for (const [i, p] of paths.entries()) {
    const { groups, more } = readPage(p);
    if (more !== i < paths.length - 1) throw new Error(`${p}: unexpected page end`);
    for (const g of groups) {
      const k = [g.person, g.department, g.division, g.title, g.code].join("\u0000");
      if (seen.has(k)) throw new Error(`${p}: a group twice`);
      seen.add(k);
      out.push(g);
    }
  }
  return out;
}

export interface SacYear {
  positions: PositionRow[];
  earnings: EarningsRow[];
  /** Earnings lines read (pension payroll included). */
  lines: number;
  /** Dollars by kind, and left out (not pay), and the pension payroll, as read. */
  cents: { regular: number; overtime: number; other: number; notPay: number; pension: number };
  /** Distinct employee identifiers outside the pension payroll, with any line. */
  people: number;
  /** People paid regular pay (more than zero) in the year: the headcount. */
  regularPeople: Set<string>;
  /** Pension payroll identifiers that also have an employee's line in the year. */
  pensionAlsoEmployees: number;
}

const cents = (d: number) => Math.round(d * 100);

/**
 * A year's groups to positions and earnings. The pension payroll is left out. A person's positions
 * are the department, division and title they were paid under; the one that paid them regular pay
 * last comes first (then the most regular pay), and the shared rule keeps that order, as every
 * position has the same schedule and no rate. `active` is whether the person was paid regular pay.
 */
export function toShared(groups: readonly SacGroup[]): SacYear {
  const c = { regular: 0, overtime: 0, other: 0, notPay: 0, pension: 0 };
  let lines = 0;
  const pensionKeys = new Set<string>();
  const lineList: PayLine[] = [];
  type Pos = {
    department: string;
    division: string;
    title: string;
    lastRegular: string;
    regular: number;
    last: string;
  };
  const byPerson = new Map<string, Map<string, Pos>>();
  const regular = new Map<string, number>();
  const unknown = new Set<string>();
  for (const g of groups) {
    lines += g.lines;
    if (g.department === SAC.pensionDepartment) {
      if (sacPayKind(g.code) !== null)
        throw new Error(`The pension payroll has a pay code: ${g.code}`);
      c.pension += cents(g.paid);
      pensionKeys.add(g.person);
      continue;
    }
    const kind: PayKind | null | undefined = sacPayKind(g.code);
    if (kind === undefined) {
      unknown.add(g.code);
      continue;
    }
    if (kind === null) c.notPay += cents(g.paid);
    else c[kind] += cents(g.paid);
    lineList.push({ person: g.person, payType: g.code, amount: g.paid });
    const positions = byPerson.get(g.person) ?? new Map<string, Pos>();
    byPerson.set(g.person, positions);
    const pk = [g.department, g.division, g.title].join("\u0000");
    const pos = positions.get(pk) ?? {
      department: g.department,
      division: g.division,
      title: g.title,
      lastRegular: "",
      regular: 0,
      last: "",
    };
    positions.set(pk, pos);
    if (g.lastPaid > pos.last) pos.last = g.lastPaid;
    if (kind === "regular") {
      pos.regular += cents(g.paid);
      regular.set(g.person, (regular.get(g.person) ?? 0) + cents(g.paid));
      if (g.paid > 0 && g.lastPaid > pos.lastRegular) pos.lastRegular = g.lastPaid;
    }
  }
  if (unknown.size > 0)
    throw new Error(`Earning codes with no mapping: ${[...unknown].sort().join(", ")}`);
  const regularPeople = new Set([...regular].filter(([, v]) => v > 0).map(([k]) => k));
  const positions: PositionRow[] = [];
  for (const [person, ps] of byPerson) {
    const sorted = [...ps.values()].sort(
      (a, b) =>
        (a.lastRegular < b.lastRegular ? 1 : a.lastRegular > b.lastRegular ? -1 : 0) ||
        b.regular - a.regular ||
        (a.last < b.last ? 1 : a.last > b.last ? -1 : 0) ||
        (a.department + a.division + a.title < b.department + b.division + b.title ? -1 : 1),
    );
    const active = regularPeople.has(person);
    for (const p of sorted)
      positions.push({
        person,
        active,
        agency: { code: null, name: p.department },
        division: p.division,
        job: p.title,
        schedule: "other",
        temporary: false,
        annualRate: null,
        fte: null,
        hired: null,
      });
  }
  const earnings = earningsFromPayLines(lineList, sacPayKind);
  return {
    positions,
    earnings,
    lines,
    cents: c,
    people: byPerson.size,
    regularPeople,
    pensionAlsoEmployees: [...pensionKeys].filter((k) => byPerson.has(k)).length,
  };
}

// ---------- The server's totals ----------

type Features = { attributes: Record<string, unknown> }[];

function features(path: string): Features {
  const d = JSON.parse(readFileSync(path, "utf8")) as {
    error?: unknown;
    exceededTransferLimit?: boolean;
    features?: Features;
  };
  if (d.error !== undefined) throw new Error(`${path}: ${JSON.stringify(d.error)}`);
  if (!Array.isArray(d.features)) throw new Error(`${path}: no features`);
  if (d.exceededTransferLimit === true) throw new Error(`${path}: cut off by the server`);
  return d.features;
}

export interface CodeTotal {
  year: number;
  code: string;
  description: string;
  lines: number;
  /** Cents, as the server sums the amounts. */
  cents: number;
}

/** Lines and amount by year and earning code (totals-codes.json). */
export function readCodeTotals(path: string): CodeTotal[] {
  return features(path).map(({ attributes: a }, i) => ({
    year: Number(text(a.Year, `${path} ${i}`)),
    code: text(a.Earning_Code, `${path} ${i}`),
    description: text(a.Description, `${path} ${i}`),
    lines: num(a.lines, `${path} ${i}`),
    cents: cents(num(a.paid, `${path} ${i}`)),
  }));
}

/** Lines and amount by year and department (totals-departments.json). */
export function readDepartmentTotals(
  path: string,
): { year: number; department: string; lines: number; cents: number }[] {
  return features(path).map(({ attributes: a }, i) => ({
    year: Number(text(a.Year, `${path} ${i}`)),
    department: text(a.Department_Name, `${path} ${i}`),
    lines: num(a.lines, `${path} ${i}`),
    cents: cents(num(a.paid, `${path} ${i}`)),
  }));
}

/** Employees' lines and pay by pay period end date (totals-periods.json). */
export function readPeriodTotals(
  path: string,
): { year: number; end: string; lines: number; cents: number }[] {
  return features(path).map(({ attributes: a }, i) => ({
    year: Number(text(a.Year, `${path} ${i}`)),
    end: isoDay(num(a.Pay_End_Date, `${path} ${i}`)),
    lines: num(a.lines, `${path} ${i}`),
    cents: cents(num(a.paid, `${path} ${i}`)),
  }));
}
