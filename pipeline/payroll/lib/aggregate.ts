// Shared aggregation: a year of row-level payroll records (types.ts) into the aggregates of
// schema/payroll.ts. Every place's adapter ends here, so the rules are the same everywhere:
//
// - People are counted once, on the headcount date, in their primary position: the active
//   position with the largest full-time equivalent, then full-time before part-time before other,
//   then the higher pay rate, then the publisher's order. Their whole year's wages go with them.
// - Salaries are per position: every active full-time position with a pay rate, made yearly.
// - Wages for the year are everyone paid, including people who left; the tree's wages are the
//   current staff's.
// - Any group (agency, division, job title) with fewer than MIN_GROUP people is folded into
//   "Other". Names and the person keys never leave this module.
// - Breakdowns (county, bargaining unit, tier) follow the same rules: each person in their
//   primary position's value, salaries by position, values under MIN_GROUP people folded.
import {
  binIndex,
  MIN_DIVISION,
  MIN_GROUP,
  SALARY_BINS,
  TENURE_BINS,
  type PayrollAgency,
  type PayrollDivision,
  type PayrollFolded,
  type PayrollGroup,
  type PayrollJobTitle,
  type PayrollLeaf,
  type SalaryStats,
  BREAKDOWN_KINDS,
  type BreakdownKind,
  type PayrollBreakdownRest,
  type PayrollBreakdownRow,
} from "../../../schema/payroll.ts";
import type {
  EarningsDedupe,
  EarningsRow,
  PayKind,
  PayLine,
  PositionRow,
  Schedule,
  YearBasis,
} from "./types.ts";
import { MONTHS } from "../../../shared/months.ts";
import { dollarsToCents } from "../../lib/money.ts";
import { entryOf, firstOf, getOrInsert, itemAt, must } from "../../../shared/must.ts";

// ---------- Years ----------

export interface YearPeriod {
  year: number;
  label: string;
  periodStart: string;
  periodEnd: string;
}

const iso = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/**
 * A year's span and label. A fiscal year is named for the calendar year it ends in: with a July
 * start, fiscal 2026 runs from July 1, 2025 to June 30, 2026.
 */
export function yearPeriod(basis: YearBasis, year: number): YearPeriod {
  if (basis.kind === "calendar")
    return {
      year,
      label: `calendar ${year}`,
      periodStart: iso(year, 1, 1),
      periodEnd: iso(year, 12, 31),
    };
  const s = basis.startMonth;
  if (s === 1)
    return {
      year,
      label: `fiscal ${year} (January to December ${year})`,
      periodStart: iso(year, 1, 1),
      periodEnd: iso(year, 12, 31),
    };
  const endMonth = s - 1;
  return {
    year,
    label: `fiscal ${year} (${MONTHS[s - 1]} ${year - 1} to ${MONTHS[endMonth - 1]} ${year})`,
    periodStart: iso(year - 1, s, 1),
    periodEnd: iso(year, endMonth, lastDay(year, endMonth)),
  };
}

// ---------- Earnings ----------

export interface PersonPay {
  /** Cents. */
  regular: number;
  overtime: number;
  other: number;
  /** The publisher's total in cents, or the parts' sum when it has none. */
  total: number;
  /** Whether `total` is the publisher's own. */
  published: boolean;
}

/**
 * One pay record per person. With "identical-repeats" an exact copy of a person's row is dropped
 * (counted in `repeats`) and a row that differs is added (counted in `merged`); with "sum" every
 * row is a part and is added up.
 */
export function personEarnings(
  rows: readonly EarningsRow[],
  dedupe: EarningsDedupe,
): { pay: Map<string, PersonPay>; repeats: number; merged: number } {
  const pay = new Map<string, PersonPay>();
  const seen = new Map<string, Set<string>>();
  let repeats = 0;
  let merged = 0;
  for (const r of rows) {
    const parts = {
      regular: dollarsToCents(r.regular),
      overtime: dollarsToCents(r.overtime),
      other: dollarsToCents(r.other),
    };
    const sum = parts.regular + parts.overtime + parts.other;
    const next: PersonPay = {
      ...parts,
      total: r.total === null ? sum : dollarsToCents(r.total),
      published: r.total !== null,
    };
    const prev = pay.get(r.person);
    const sig = `${next.regular} ${next.overtime} ${next.other} ${next.total}`;
    if (prev === undefined) {
      pay.set(r.person, next);
      seen.set(r.person, new Set([sig]));
      continue;
    }
    if (dedupe === "identical-repeats" && entryOf(seen, r.person).has(sig)) {
      repeats++;
      continue;
    }
    if (dedupe === "identical-repeats") merged++;
    entryOf(seen, r.person).add(sig);
    {
      pay.set(r.person, {
        regular: prev.regular + next.regular,
        overtime: prev.overtime + next.overtime,
        other: prev.other + next.other,
        total: prev.total + next.total,
        published: prev.published && next.published,
      });
    }
  }
  return { pay, repeats, merged };
}

/**
 * Earnings rows from pay lines, for publishers that list each pay type separately. `map` is the
 * place's hook: a pay type to regular, overtime or other, or null to leave it out (a reimbursement
 * that isn't pay). An unmapped pay type stops the run with the list of them.
 */
export function earningsFromPayLines(
  lines: readonly PayLine[],
  map: (payType: string) => PayKind | null | undefined,
): EarningsRow[] {
  const by = new Map<string, EarningsRow>();
  const unknown = new Set<string>();
  for (const l of lines) {
    const kind = map(l.payType);
    if (kind === undefined) {
      unknown.add(l.payType);
      continue;
    }
    if (kind === null) continue;
    const row = by.get(l.person) ?? {
      person: l.person,
      regular: 0,
      overtime: 0,
      other: 0,
      total: null,
    };
    row[kind] += l.amount;
    by.set(l.person, row);
  }
  if (unknown.size > 0)
    throw new Error(`Pay types with no mapping: ${[...unknown].sort().join(", ")}`);
  return [...by.values()];
}

// ---------- Groups ----------

const median = (sorted: readonly number[]): number => {
  const n = sorted.length;
  if (n === 0) return 0;
  return n % 2 === 1
    ? itemAt(sorted, (n - 1) / 2)
    : (itemAt(sorted, n / 2 - 1) + itemAt(sorted, n / 2)) / 2;
};

export function salaryStats(rates: readonly number[]): SalaryStats | null {
  if (rates.length === 0) return null;
  const s = [...rates].sort((a, b) => a - b);
  return {
    count: s.length,
    average: Math.round(s.reduce((a, b) => a + b, 0) / s.length),
    median: Math.round(median(s)),
  };
}

/** Lowercase hyphenated id: "Mn Management & Budget" -> "mn-management-and-budget". */
export function slugify(name: string): string {
  return (
    name
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "unnamed"
  );
}

/** Ids unique among siblings, in the order given: a repeat gets "-2", "-3". */
export function uniqueIds(names: readonly string[]): string[] {
  const used = new Set<string>();
  return names.map((n) => {
    const base = slugify(n);
    let id = base;
    for (let i = 2; used.has(id); i++) id = `${base}-${i}`;
    used.add(id);
    return id;
  });
}

interface Person {
  primary: PositionRow;
  pay: PersonPay | null;
  tenure: number | null;
}

class Acc {
  n = 0;
  wages = 0; // cents
  overtime = 0; // cents
  rates: number[] = [];
  tenureHist = new Array<number>(TENURE_BINS.length).fill(0);
  tenureSum = 0;
  tenureN = 0;
  schedule: Record<Schedule, number> = { full_time: 0, part_time: 0, other: 0 };
  temporary = 0;
  constructor(readonly name: string) {}

  addPerson(p: Person): void {
    this.n++;
    this.wages += p.pay?.total ?? 0;
    this.overtime += p.pay?.overtime ?? 0;
    this.schedule[p.primary.schedule]++;
    if (p.primary.temporary) this.temporary++;
    if (p.tenure !== null) {
      this.tenureHist[binIndex(TENURE_BINS, p.tenure)]!++;
      this.tenureSum += p.tenure;
      this.tenureN++;
    }
  }

  leaf(id: string): PayrollLeaf {
    const { salaryHist: _s, tenureHist: _t, ...rest } = this.group(id);
    return rest;
  }

  group(id: string): PayrollGroup {
    const hist = new Array<number>(SALARY_BINS.length).fill(0);
    for (const r of this.rates) hist[binIndex(SALARY_BINS, r)]!++;
    return {
      id,
      name: this.name,
      n: this.n,
      wages: Math.round(this.wages / 100),
      overtime: Math.round(this.overtime / 100),
      salary: salaryStats(this.rates),
      salaryHist: hist,
      tenureHist: [...this.tenureHist],
      averageTenure:
        this.tenureN === 0 ? null : Math.round((this.tenureSum / this.tenureN) * 10) / 10,
      schedule: {
        fullTime: this.schedule.full_time,
        partTime: this.schedule.part_time,
        other: this.schedule.other,
      },
      temporary: this.temporary,
    };
  }
}

/** Splits groups into those listed (`under` or more people, largest first) and the folded rest. */
function split<T extends { acc: Acc }>(
  items: Iterable<T>,
  under: number = MIN_GROUP,
): { kept: T[]; folded: PayrollFolded | null } {
  const all = [...items].filter((i) => i.acc.n > 0);
  const kept = all
    .filter((i) => i.acc.n >= under)
    .sort((a, b) => b.acc.n - a.acc.n || (a.acc.name < b.acc.name ? -1 : 1));
  const small = all.filter((i) => i.acc.n < under);
  return {
    kept,
    folded:
      small.length === 0
        ? null
        : {
            groups: small.length,
            n: small.reduce((s, i) => s + i.acc.n, 0),
            wages: Math.round(small.reduce((s, i) => s + i.acc.wages, 0) / 100),
            under,
          },
  };
}

const SCHEDULE_RANK: Record<Schedule, number> = { full_time: 0, part_time: 1, other: 2 };

/** The position a person is counted in (see the header). */
export function primaryPosition(positions: readonly PositionRow[]): PositionRow {
  return firstOf(
    [...positions]
      .map((p, i) => ({ p, i }))
      .sort(
        (a, b) =>
          (b.p.fte ?? 0) - (a.p.fte ?? 0) ||
          SCHEDULE_RANK[a.p.schedule] - SCHEDULE_RANK[b.p.schedule] ||
          (b.p.annualRate ?? 0) - (a.p.annualRate ?? 0) ||
          a.i - b.i,
      ),
  ).p;
}

const DAY = 86_400_000;
function yearsBetween(from: string, to: string): number {
  const d = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY / 365.2425;
  return Math.max(0, d);
}

const agencyKey = (p: PositionRow) => p.agency.code ?? `name:${p.agency.name}`;

export interface YearInput {
  period: YearPeriod;
  headcountDate: string;
  positions: readonly PositionRow[];
  earnings: readonly EarningsRow[];
  dedupe: EarningsDedupe;
  /** Build the org tree and job titles (the latest year). */
  detail: boolean;
}

export interface YearAgencyAgg {
  key: string;
  code: string | null;
  name: string;
  n: number;
  wages: number;
  overtime: number;
  medianSalary: number | null;
}

/** One breakdown before it gets its labels (assemble.ts): rows largest first, and the rest. */
export interface BreakdownAgg {
  rows: PayrollBreakdownRow[];
  other: PayrollBreakdownRest | null;
  unknown: PayrollBreakdownRest | null;
}

export interface YearDetail {
  /** By the facets the rows carry (PositionRow.facets); a kind no row has is left out. */
  breakdowns: Partial<Record<BreakdownKind, BreakdownAgg>>;
  place: PayrollGroup;
  /** Agencies, with the key the year summaries use (code, or name when there is none). */
  agencies: (PayrollAgency & { key: string })[];
  otherAgencies: PayrollFolded | null;
  jobs: PayrollJobTitle[];
  otherJobs: PayrollFolded | null;
}

export interface YearResult {
  period: YearPeriod;
  headcountDate: string;
  headcount: number;
  fte: number | null;
  peoplePaid: number;
  wages: { total: number; regular: number; overtime: number; other: number };
  /** Sum of the parts, and of the publisher's own totals (dollars), for the wage_split check. */
  partsTotal: number;
  publishedTotal: number | null;
  fullTimeSalary: SalaryStats | null;
  medianWagesPaid: number;
  paid100k: number;
  paid150k: number;
  schedule: { fullTime: number; partTime: number; other: number };
  temporary: number;
  agencies: YearAgencyAgg[];
  otherAgencies: PayrollFolded | null;
  /** People active on the headcount date with no earnings row (reported, should be 0 or few). */
  activeWithoutPay: number;
  earningsRepeats: number;
  /** Rows added to a person's earlier row because they differed (see EarningsDedupe). */
  earningsMerged: number;
  detail: YearDetail | null;
}

interface AgencyAcc {
  acc: Acc;
  key: string;
  code: string | null;
  divisions: Map<string, { acc: Acc; jobs: Map<string, { acc: Acc }> }>;
  jobs: Map<string, { acc: Acc }>;
}

export function aggregateYear(input: YearInput): YearResult {
  const { pay, repeats, merged } = personEarnings(input.earnings, input.dedupe);
  const byPerson = new Map<string, PositionRow[]>();
  for (const p of input.positions) {
    if (!p.active) continue;
    const list = byPerson.get(p.person);
    if (list === undefined) byPerson.set(p.person, [p]);
    else list.push(p);
  }

  const place = new Acc("");
  const agencies = new Map<string, AgencyAcc>();
  const jobs = new Map<string, { acc: Acc; agencies: Map<string, number> }>();
  const agencyOf = (p: PositionRow): AgencyAcc => {
    const key = agencyKey(p);
    let a = agencies.get(key);
    if (a === undefined) {
      a = {
        acc: new Acc(p.agency.name),
        key,
        code: p.agency.code,
        divisions: new Map(),
        jobs: new Map(),
      };
      agencies.set(key, a);
    }
    return a;
  };
  const divisionOf = (a: AgencyAcc, p: PositionRow) =>
    p.division === null
      ? null
      : getOrInsert(a.divisions, p.division, () => ({
          acc: new Acc(must(p.division, "p.division")),
          jobs: new Map(),
        }));
  const jobOf = (p: PositionRow) =>
    getOrInsert(jobs, p.job, () => ({ acc: new Acc(p.job), agencies: new Map<string, number>() }));
  // Each breakdown's values; "" is the people with no value.
  const facets = new Map<BreakdownKind, Map<string, Acc>>();
  const facetOf = (kind: BreakdownKind, p: PositionRow): Acc | null => {
    const value = p.facets?.[kind];
    if (value === undefined) return null;
    const name = (value ?? "").trim();
    return getOrInsert(
      getOrInsert(facets, kind, () => new Map<string, Acc>()),
      name,
      () => new Acc(name),
    );
  };

  let activeWithoutPay = 0;
  let fte = 0;
  let fteSeen = false;
  for (const [person, positions] of byPerson) {
    const primary = primaryPosition(positions);
    const pp = pay.get(person) ?? null;
    if (pp === null) activeWithoutPay++;
    const p: Person = {
      primary,
      pay: pp,
      tenure: primary.hired === null ? null : yearsBetween(primary.hired, input.headcountDate),
    };
    place.addPerson(p);
    const a = agencyOf(primary);
    a.acc.addPerson(p);
    if (input.detail)
      for (const kind of BREAKDOWN_KINDS)
        if (primary.facets?.[kind] !== undefined) facetOf(kind, primary)!.addPerson(p);
    if (input.detail) {
      const d = divisionOf(a, primary);
      if (d !== null) {
        d.acc.addPerson(p);
        getOrInsert(d.jobs, primary.job, () => ({ acc: new Acc(primary.job) })).acc.addPerson(p);
      }
      getOrInsert(a.jobs, primary.job, () => ({ acc: new Acc(primary.job) })).acc.addPerson(p);
      const j = jobOf(primary);
      j.acc.addPerson(p);
      j.agencies.set(a.key, (j.agencies.get(a.key) ?? 0) + 1);
    }
    for (const pos of positions) {
      if (pos.fte !== null) {
        fte += pos.fte;
        fteSeen = true;
      }
      if (pos.schedule !== "full_time" || pos.annualRate === null || pos.annualRate <= 0) continue;
      const r = pos.annualRate;
      place.rates.push(r);
      if (input.detail)
        for (const kind of BREAKDOWN_KINDS)
          if (pos.facets?.[kind] !== undefined) facetOf(kind, pos)!.rates.push(r);
      const pa = agencyOf(pos);
      pa.acc.rates.push(r);
      if (input.detail) {
        const d = divisionOf(pa, pos);
        if (d !== null) {
          d.acc.rates.push(r);
          getOrInsert(d.jobs, pos.job, () => ({ acc: new Acc(pos.job) })).acc.rates.push(r);
        }
        getOrInsert(pa.jobs, pos.job, () => ({ acc: new Acc(pos.job) })).acc.rates.push(r);
        jobOf(pos).acc.rates.push(r);
      }
    }
  }

  // The year's wages: everyone paid.
  let regular = 0;
  let overtime = 0;
  let other = 0;
  let published = 0;
  let allPublished = true;
  const totals: number[] = [];
  for (const p of pay.values()) {
    regular += p.regular;
    overtime += p.overtime;
    other += p.other;
    published += p.total;
    if (!p.published) allPublished = false;
    if (p.total > 0) totals.push(p.total / 100);
  }
  totals.sort((a, b) => a - b);
  const partsTotal = regular + overtime + other;
  const total = allPublished ? published : partsTotal;

  const agencySplit = split(agencies.values());
  const result: YearResult = {
    period: input.period,
    headcountDate: input.headcountDate,
    headcount: place.n,
    fte: fteSeen ? Math.round(fte * 10) / 10 : null,
    peoplePaid: totals.length,
    wages: {
      total: Math.round(total / 100),
      regular: Math.round(regular / 100),
      overtime: Math.round(overtime / 100),
      other: Math.round(other / 100),
    },
    partsTotal: Math.round(partsTotal / 100),
    publishedTotal: allPublished ? Math.round(published / 100) : null,
    fullTimeSalary: salaryStats(place.rates),
    medianWagesPaid: Math.round(median(totals)),
    paid100k: totals.filter((t) => t >= 100_000).length,
    paid150k: totals.filter((t) => t >= 150_000).length,
    schedule: {
      fullTime: place.schedule.full_time,
      partTime: place.schedule.part_time,
      other: place.schedule.other,
    },
    temporary: place.temporary,
    agencies: agencySplit.kept.map((a) => ({
      key: a.key,
      code: a.code,
      name: a.acc.name,
      n: a.acc.n,
      wages: Math.round(a.acc.wages / 100),
      overtime: Math.round(a.acc.overtime / 100),
      medianSalary: salaryStats(a.acc.rates)?.median ?? null,
    })),
    otherAgencies: agencySplit.folded,
    activeWithoutPay,
    earningsRepeats: repeats,
    earningsMerged: merged,
    detail: null,
  };
  if (!input.detail) return result;

  const leavesOf = (m: Map<string, { acc: Acc }>) => {
    const s = split(m.values());
    const ids = uniqueIds(s.kept.map((x) => x.acc.name));
    return { list: s.kept.map((x, i) => x.acc.leaf(itemAt(ids, i))), folded: s.folded };
  };
  const agencyNames = new Map([...agencies.values()].map((a) => [a.key, a.acc.name]));
  const keptIds = uniqueIds(agencySplit.kept.map((x) => x.acc.name));
  const agencyIds = new Map(agencySplit.kept.map((a, i) => [a.key, itemAt(keptIds, i)]));
  const detailAgencies = agencySplit.kept.map((a) => {
    const j = leavesOf(a.jobs);
    // Divisions only when the agency has more than one, and at least one big enough to list.
    const named = [...a.divisions.values()].filter((d) => d.acc.n > 0);
    let divisions: PayrollDivision[] | null = null;
    let otherDivisions: PayrollFolded | null = null;
    const s = split(a.divisions.values(), MIN_DIVISION);
    if (named.length > 1 && s.kept.length > 0) {
      const ids = uniqueIds(s.kept.map((x) => x.acc.name));
      divisions = s.kept.map((d, i) => {
        const dj = leavesOf(d.jobs);
        return { ...d.acc.group(itemAt(ids, i)), jobs: dj.list, otherJobs: dj.folded };
      });
      otherDivisions = s.folded;
    }
    return {
      ...a.acc.group(entryOf(agencyIds, a.key)),
      key: a.key,
      code: a.code,
      divisions,
      otherDivisions,
      jobs: j.list,
      otherJobs: j.folded,
    };
  });
  const jobSplit = split(jobs.values());
  const jobIds = uniqueIds(jobSplit.kept.map((x) => x.acc.name));
  const jobList: PayrollJobTitle[] = jobSplit.kept.map((x, i) => {
    const listed = [...x.agencies]
      .filter(([k, n]) => n >= MIN_GROUP && agencyIds.has(k))
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
      .slice(0, 8)
      .map(([k, n]) => ({ id: entryOf(agencyIds, k), name: entryOf(agencyNames, k), n }));
    return {
      ...x.acc.group(itemAt(jobIds, i)),
      agencies: listed,
      agencyCount: x.agencies.size,
      otherAgencies: x.acc.n - listed.reduce((s, a) => s + a.n, 0),
    };
  });
  result.detail = {
    breakdowns: Object.fromEntries([...facets].map(([kind, m]) => [kind, breakdownOf(m)])),
    place: place.group("all"),
    agencies: detailAgencies,
    otherAgencies: agencySplit.folded,
    jobs: jobList,
    otherJobs: jobSplit.folded,
  };
  return result;
}

/** A remainder in a breakdown: its wages only when it has MIN_GROUP people or more. */
function rest(groups: number, accs: readonly Acc[]): PayrollBreakdownRest | null {
  const n = accs.reduce((t, a) => t + a.n, 0);
  if (n === 0) return null;
  const wages = Math.round(accs.reduce((t, a) => t + a.wages, 0) / 100);
  return { groups, n, wages: n < MIN_GROUP ? null : wages };
}

/** One breakdown's values: listed from MIN_GROUP people up, largest first; the rest counted together. */
function breakdownOf(values: ReadonlyMap<string, Acc>): BreakdownAgg {
  const named = [...values].filter(([name, a]) => name !== "" && a.n > 0).map(([, a]) => a);
  const kept = named
    .filter((a) => a.n >= MIN_GROUP)
    .sort((a, b) => b.n - a.n || (a.name < b.name ? -1 : 1));
  const small = named.filter((a) => a.n < MIN_GROUP);
  const blank = values.get("");
  return {
    rows: kept.map((a) => ({
      name: a.name,
      n: a.n,
      wages: Math.round(a.wages / 100),
      medianSalary: salaryStats(a.rates)?.median ?? null,
    })),
    other: rest(small.length, small),
    unknown: blank === undefined ? null : rest(0, [blank]),
  };
}
