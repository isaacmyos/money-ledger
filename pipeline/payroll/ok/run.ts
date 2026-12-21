// Oklahoma payroll: npx tsx pipeline/payroll/ok/run.ts [--offline]
// Sums the State of Oklahoma's payroll files on data.ok.gov (config.ts, fetch.ts) into fiscal years
// (July to June) and writes data/payroll/40.json and data/sources/payroll/40.json. Every year read is
// checked for missing agency-months; a published year must pass and a held-back year must still
// fail, or the run stops. --offline builds from the cached answers only and rewrites nothing when
// nothing changed.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import { validateWorkforceFile, type FunctionLine } from "../../../schema/workforce.ts";
import { aggregateYear, yearPeriod, type YearResult } from "../lib/aggregate.ts";
import {
  aspepChecks,
  aspepFigures,
  type AspepYear,
  ratio4,
  sourceTotalCheck,
  treeSumCheck,
  wageSplitCheck,
} from "../lib/reconcile.ts";
import type { YearBasis } from "../lib/types.ts";
import {
  OK,
  OK_ASPEP_BAND,
  OK_COVERAGE,
  OK_DEFINITIONS,
  OK_GAPS,
  OK_HELD_BACK_FIXED,
  OK_LAST_YEAR,
  OK_LICENSE,
  OK_NO_LICENSE,
  OK_PUBLISHED,
  OK_ROUTE,
  okPayKind,
  OK_SCOPE_BREAK,
  OK_WAGE_BAND,
  OK_YEARS,
  type OkYear,
} from "./config.ts";
import { fetchOk } from "./fetch.ts";
import {
  okYearRows,
  primaryCategory,
  panelTotals,
  readMonths,
  readPanel,
  readPeople,
  readPersons,
  type MonthRow,
  type PanelRow,
  type PersonRow,
} from "./read.ts";
import { MONTHS } from "../../../shared/months.ts";
import {
  addAt,
  entryOf,
  firstOf,
  getOrInsert,
  itemAt,
  lastOf,
  must,
} from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";
import { runPayrollPlace } from "../lib/place-runner.ts";

const BASIS: YearBasis = { kind: "fiscal", startMonth: 7 };
/** The fiscal year's months, July first. */
const FISCAL_MONTHS = [...MONTHS.slice(6), ...MONTHS.slice(0, 6)];
/** "June 2026" for month index 11 of fiscal 2026. */
const monthName = (fy: number, i: number) => `${FISCAL_MONTHS[i]} ${i < 6 ? fy - 1 : fy}`;
const f = (n: number) => Math.round(n).toLocaleString("en-US");
const millions = (cents: number) => `$${f(cents / 1e8)} million`;
const pct = (x: number, digits = 1) => `${(x * 100).toFixed(digits)} percent`;
const range = (xs: number[], digits = 2) =>
  `${Math.min(...xs).toFixed(digits)} to ${Math.max(...xs).toFixed(digits)}`;

/** An agency whose typical month pays at least this much (cents) counts in the completeness check. */
export const CHECK_FLOOR = 30_000_000;
/** A month below this share of the agency's typical month counts as missing. */
export const MISSING_SHARE = 0.5;
/** A year passes when the estimated pay of its missing agency-months is under this share. */
export const SHORTFALL_LIMIT = 0.01;
/** A month above this multiple of the year's typical month looks doubled. */
export const DOUBLED = 1.6;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  return n === 0
    ? 0
    : n % 2
      ? itemAt(s, (n - 1) / 2)
      : (itemAt(s, n / 2 - 1) + itemAt(s, n / 2)) / 2;
};

export interface Completeness {
  fy: number;
  wages: number;
  /** Estimated cents missing: each missing agency-month's shortfall from the agency's median. */
  shortfall: number;
  /** Missing agency-months: inside the span of months the agency appears in. */
  missing: { month: number; agency: string; name: string; cents: number; typical: number }[];
  /** Agencies paid every month to May but not in June (the headcount month). */
  juneMissing: { agency: string; name: string }[];
  doubled: number[];
  monthsPresent: number;
  passes: boolean;
}

/** The check every year read must answer: are its agency-months all there? */
export function completeness(fy: number, rows: readonly PanelRow[]): Completeness {
  const byAgency = new Map<string, { name: string; months: number[] }>();
  const byMonth = Array.from({ length: 12 }, () => 0);
  for (const r of rows) {
    const a = getOrInsert(byAgency, r.agency, () => ({
      name: r.agencyName,
      months: Array<number>(12).fill(0),
    }));
    addAt(a.months, r.month, r.cents);
    if (r.agencyName !== "") a.name = r.agencyName;
    addAt(byMonth, r.month, r.cents);
  }
  const t = panelTotals(rows);
  const wages = t.regular + t.overtime + t.other;
  const missing: Completeness["missing"] = [];
  const juneMissing: Completeness["juneMissing"] = [];
  let shortfall = 0;
  for (const [agency, a] of byAgency) {
    const present = a.months.flatMap((v, i) => (v > 0 ? [i] : []));
    if (present.length === 0) continue;
    const first = firstOf(present);
    const last = lastOf(present);
    const typical = median(a.months.slice(first, last + 1));
    if (typical < CHECK_FLOOR) continue;
    for (let i = first; i <= last; i++)
      if (itemAt(a.months, i) < MISSING_SHARE * typical) {
        missing.push({ month: i, agency, name: a.name, cents: itemAt(a.months, i), typical });
        shortfall += typical - itemAt(a.months, i);
      }
    if (last === 10) juneMissing.push({ agency, name: a.name });
  }
  const typicalMonth = median(byMonth);
  const doubled = byMonth.flatMap((v, i) => (v > DOUBLED * typicalMonth ? [i] : []));
  const monthsPresent = byMonth.filter((v) => v > 0).length;
  return {
    fy,
    wages,
    shortfall,
    missing: missing.sort((x, y) => x.month - y.month || y.typical - x.typical),
    juneMissing,
    doubled,
    monthsPresent,
    passes:
      monthsPresent === 12 &&
      shortfall < SHORTFALL_LIMIT * wages &&
      juneMissing.length === 0 &&
      doubled.length === 0,
  };
}

/** Each table holds the months config.ts reads from it; a month read twice must be the same. */
function checkMonths(y: OkYear, months: readonly MonthRow[]): void {
  const at = new Map<string, MonthRow>();
  for (const [ti, t] of y.tables.entries())
    for (const m of t.months) {
      const row = months.find((r) => r.table === ti && r.report === m);
      if (row === undefined) throw new Error(`Fiscal ${y.fy}: ${t.file} has no ${m} lines`);
      at.set(m, row);
    }
  for (const r of months) {
    const read = at.get(r.report);
    if (read === undefined)
      throw new Error(`Fiscal ${y.fy}: table ${r.table} holds ${r.report}, which isn't read`);
    if (read !== r && (read.lines !== r.lines || read.cents !== r.cents))
      throw new Error(`Fiscal ${y.fy}: ${r.report} differs between two files`);
  }
}

/** The agency's name in the latest month of the year it was paid. */
function agencyNames(rows: readonly PanelRow[]): Map<string, string> {
  const out = new Map<string, { month: number; name: string }>();
  for (const r of rows) {
    const cur = out.get(r.agency);
    if (r.agencyName !== "" && (cur === undefined || r.month >= cur.month))
      out.set(r.agency, { month: r.month, name: r.agencyName });
  }
  return new Map([...out].map(([k, v]) => [k, v.name]));
}

interface CensusLines {
  employees: number;
  marchPayroll: number;
  higherEd: number;
}
function censusLines(repoRoot: string): Map<number, CensusLines> {
  const path = join(repoRoot, "data", "workforce", `${OK.placeId}.json`);
  const file = validateWorkforceFile(JSON.parse(readFileSync(path, "utf8")), path);
  const out = new Map<number, CensusLines>();
  for (const r of file.records) {
    if (r.scope !== "state_government" || r.byFunction.kind !== "value") continue;
    const e = r.totals.totalEmployees;
    const p = r.totals.totalMarchPayroll;
    if (e.kind !== "value" || p.kind !== "value") continue;
    const lines: Readonly<Record<string, FunctionLine | undefined>> = r.byFunction.lines;
    const he = ["higher_education_instruction", "higher_education_other"].reduce(
      (s, k) => s + (lines[k]?.ft ?? 0) + (lines[k]?.pt ?? 0),
      0,
    );
    out.set(r.year, { employees: e.amount, marchPayroll: p.amount, higherEd: he });
  }
  return out;
}

function heldBackReason(c: Completeness): string {
  const parts: string[] = [];
  if (c.juneMissing.length > 0)
    parts.push(
      `June ${c.fy}, the headcount month, has no lines from ${c.juneMissing.map((a) => a.name).join(", ")}`,
    );
  const big = c.missing.filter((m) => m.typical >= 100_000_000);
  if (c.shortfall >= SHORTFALL_LIMIT * c.wages)
    parts.push(
      `agency-months are missing or cut short worth about ${millions(c.shortfall)} (${pct(c.shortfall / c.wages)} of the year's pay)${
        big.length > 0
          ? `, among them ${big
              .slice(0, 6)
              .map((m) => `${m.name} in ${monthName(c.fy, m.month)}`)
              .join(", ")}`
          : ""
      }`,
    );
  if (c.doubled.length > 0)
    parts.push(`${c.doubled.map((i) => monthName(c.fy, i)).join(" and ")} looks doubled`);
  return `Fiscal ${c.fy} is held back: ${parts.join("; ")}.`.replace(/\.\.$/, ".");
}

/** Census's figures for a payroll year: its own March when out, else the latest survey before. */
function censusFor(
  aspep: ReadonlyMap<number, AspepYear>,
  fy: number,
): { a: AspepYear; own: boolean } | undefined {
  const own = aspep.get(fy);
  if (own !== undefined) return { a: own, own: true };
  const before = [...aspep.keys()].filter((y) => y < fy);
  if (before.length === 0) return undefined;
  return { a: entryOf(aspep, Math.max(...before)), own: false };
}

/**
 * Headcount and wages against Census (reconcile.ts aspepChecks' wording), with the latest survey
 * standing in when the payroll year's own March isn't out yet, as its note says.
 */
function censusChecks(
  years: readonly YearResult[],
  aspep: ReadonlyMap<number, AspepYear>,
): PayrollReconciliation[] {
  const out: PayrollReconciliation[] = [];
  for (const y of years) {
    const c = censusFor(aspep, y.period.year);
    if (c === undefined) continue;
    if (c.own) {
      out.push(...aspepChecks([y], aspep, OK_ASPEP_BAND, OK_WAGE_BAND, "state government"));
      continue;
    }
    const { a } = c;
    const latest = `March ${a.year}, Census's latest survey (March ${y.period.year} isn't out yet)`;
    const r = ratio4(y.headcount, a.employees);
    const ok = r >= OK_ASPEP_BAND.min && r <= OK_ASPEP_BAND.max;
    out.push({
      check: "aspep_headcount",
      year: y.period.year,
      ours: y.headcount,
      theirs: a.employees,
      ratio: r,
      status: ok ? "explained" : "fail",
      note: `Ratio ${r.toFixed(2)} (${ok ? "within" : "outside"} the expected ${OK_ASPEP_BAND.min}–${OK_ASPEP_BAND.max}): ${f(y.headcount)} people on the payroll against Census's ${f(a.employees)} state government employees in ${latest}. ${OK_ASPEP_BAND.justification}`,
      sourceId: a.sourceId,
    });
    const w = ratio4(y.wages.total, a.marchPayroll);
    const wok = w >= OK_WAGE_BAND.min && w <= OK_WAGE_BAND.max;
    out.push({
      check: "aspep_payroll",
      year: y.period.year,
      ours: y.wages.total,
      theirs: a.marchPayroll,
      ratio: w,
      status: wok ? "explained" : "fail",
      note: `The year's wages are ${w.toFixed(2)} times Census's one-month payroll for ${latest} (${wok ? "within" : "outside"} the expected ${OK_WAGE_BAND.min}–${OK_WAGE_BAND.max}). ${OK_WAGE_BAND.justification}`,
      sourceId: a.sourceId,
    });
  }
  return out;
}

const words = (xs: readonly (string | number)[]) =>
  xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;

if (isMain(import.meta))
  await runPayrollPlace({
    place: OK,
    read: fetchOk,
    pageSourceId: OK.pageSourceId,
    async build(raw, o) {
      const checks = new Map<number, Completeness>();
      const panels = new Map<number, PanelRow[]>();
      const people = new Map<number, { month: number; agency: string; people: number }[]>();
      for (const r of raw) {
        checkMonths(r.year, await readMonths(r.months.path));
        const rows = await readPanel(r.panel.path);
        panels.set(r.year.fy, rows);
        people.set(r.year.fy, await readPeople(r.people.path));
        const c = completeness(r.year.fy, rows);
        checks.set(r.year.fy, c);
        console.log(
          `FY${r.year.fy}: ${c.monthsPresent} months, pay $${(c.wages / 1e8).toFixed(1)}M, shortfall ${pct(c.shortfall / c.wages, 2)}, June missing ${c.juneMissing.map((a) => a.agency).join(" ") || "none"}, doubled ${c.doubled.join(" ") || "none"}: ${c.passes ? "complete" : "incomplete"}`,
        );
        if (r.year.status !== "check" && !c.passes)
          throw new Error(`Fiscal ${r.year.fy} is meant to be complete: ${heldBackReason(c)}`);
        if (r.year.status === "check" && c.passes)
          throw new Error(
            `Fiscal ${r.year.fy} is held back but now passes the checks: publish it?`,
          );
      }

      // The break: each university lists far fewer people from its month than a year before.
      const uniPeople = (fy: number, code: string, month: number) =>
        people.get(fy)?.find((p) => p.agency === code && p.month === month)?.people ?? 0;
      const breaks = OK_SCOPE_BREAK.map((b) => ({
        ...b,
        before: uniPeople(b.fy - 1, b.code, b.month),
        after: uniPeople(b.fy, b.code, b.month),
      }));
      for (const b of breaks)
        if (!(b.after < 0.8 * b.before))
          throw new Error(`${b.name}'s listed staff no longer fall where the notes say`);

      const built: YearResult[] = [];
      const persons = new Map<number, PersonRow[]>();
      for (const r of raw.filter((x) => x.year.status !== "check")) {
        const fy = r.year.fy;
        const rows = await readPersons(r.persons.map((p) => p.path));
        persons.set(fy, rows);
        const period = yearPeriod(BASIS, fy);
        const { positions, earnings } = okYearRows(rows, agencyNames(entryOf(panels, fy)));
        const y = aggregateYear({
          period,
          headcountDate: period.periodEnd,
          positions,
          earnings,
          // One row per person key and agency, already summed on the portal.
          dedupe: "sum",
          detail: fy === OK_LAST_YEAR,
        });
        built.push(y);
        // The person list must add up to the panel, account kind by kind.
        const t = panelTotals(entryOf(panels, fy));
        const sum = (k: "regular" | "overtime" | "other" | "notPay") =>
          rows.reduce((s, p) => s + p[k], 0);
        for (const k of ["regular", "overtime", "other", "notPay"] as const)
          if (sum(k) !== t[k])
            throw new Error(`Fiscal ${fy}: person list ${k} differs from the panel`);
        console.log(
          `FY${fy} (${r.year.status}): ${rows.length} keys, ${y.headcount} on June 30, ${y.peoplePaid} paid, wages $${(y.wages.total / 1e6).toFixed(1)}M (reg ${(y.wages.regular / 1e6).toFixed(1)}, ot ${(y.wages.overtime / 1e6).toFixed(1)}, other ${(y.wages.other / 1e6).toFixed(1)}), median paid $${y.medianWagesPaid}, ${y.agencies.length} agencies`,
        );
      }
      const years = built.filter((y) => OK_PUBLISHED.includes(y.period.year));
      const before = built.filter((y) => !OK_PUBLISHED.includes(y.period.year));

      const reconciliation: PayrollReconciliation[] = [];
      for (const y of years) {
        const fy = y.period.year;
        const t = panelTotals(entryOf(panels, fy));
        reconciliation.push(
          wageSplitCheck(y, OK.sourceId(fy)),
          sourceTotalCheck(
            y,
            Math.round((t.regular + t.overtime + t.other) / 100),
            OK.sourceId(fy),
            "the files' amounts on every pay account for the twelve report months, summed by the portal",
          ),
          treeSumCheck(y, OK.sourceId(fy)),
        );
      }
      const aspep = aspepFigures(o.repoRoot, OK.placeId);
      reconciliation.push(...censusChecks(years, aspep));

      // ---- Notes, measured from the files ----
      const census = censusLines(o.repoRoot);
      const last = lastOf(years);
      const ly = last.period.year;
      const lastPersons = entryOf(persons, ly);
      const detail = must(last.detail, "last.detail");
      // Name keys paid regular pay in June by two agencies or more, and those paid $2,000 or more by
      // each (two full monthly salaries: more likely two people than one).
      const juneAgencies = new Map<string, number[]>();
      for (const p of lastPersons)
        if (p.juneRegular > 0)
          juneAgencies.set(p.key, [...(juneAgencies.get(p.key) ?? []), p.juneRegular]);
      const multi = [...juneAgencies.values()].filter((v) => v.length > 1);
      const multiBig = multi.filter((v) => v.filter((c) => c >= 200_000).length > 1).length;
      // If names fell on agencies at random, the share of name pairs inside one agency would be the
      // sum of the agencies' squared shares; scale the pairs seen across agencies by it.
      const sizes = [
        ...detail.agencies.map((a) => a.n),
        ...(detail.otherAgencies ? [detail.otherAgencies.n] : []),
      ];
      const share = sizes.reduce((s, n) => s + (n / last.headcount) ** 2, 0);
      const withinEstimate = Math.round((multiBig * share) / (1 - share));

      const lc = must(censusFor(aspep, ly), "censusFor(aspep, ly)");
      const lcl = entryOf(census, lc.a.year);
      const panelMarch = (fy: number) =>
        entryOf(panels, fy)
          .filter((r) => r.month === 8 && okPayKind(r.account))
          .reduce((s, r) => s + r.cents, 0);
      const marchPeople = (fy: number) =>
        (people.get(fy) ?? []).filter((p) => p.month === 8).reduce((s, p) => s + p.people, 0);
      const uniMarch = (fy: number) =>
        OK_SCOPE_BREAK.reduce((s, u) => s + uniPeople(fy, u.code, 8), 0);
      const uniDrop = uniMarch(2023) - uniMarch(2025);
      // The universities' lines and pay on the higher-education non-professional account in March.
      const nonProf = (fy: number) =>
        entryOf(panels, fy)
          .filter(
            (r) =>
              r.month === 8 &&
              r.account === "511160" &&
              OK_SCOPE_BREAK.some((u) => u.code === r.agency),
          )
          .reduce((s, r) => ({ lines: s.lines + r.lines, cents: s.cents + r.cents }), {
            lines: 0,
            cents: 0,
          });
      const np23 = nonProf(2023);
      const np25 = nonProf(2025);
      const c23 = entryOf(census, 2023);
      const beforeRatios = before.map((y) => {
        const a = entryOf(aspep, y.period.year);
        return {
          fy: y.period.year,
          head: y.headcount,
          ratio: y.headcount / a.employees,
          wages: y.wages.total / a.marchPayroll,
        };
      });
      const heldBack = [
        ...Object.entries(OK_HELD_BACK_FIXED).map(([fy, text]) => ({ fy: Number(fy), text })),
        ...[...checks.values()]
          .filter((c) => !c.passes)
          .map((c) => ({ fy: c.fy, text: heldBackReason(c) })),
      ].sort((a, b) => a.fy - b.fy);
      const lastCheck = entryOf(checks, ly);
      const catCount = new Map<string, number>();
      for (const p of lastPersons)
        if (p.juneRegular > 0) {
          const cat = primaryCategory(p.byAccount);
          catCount.set(cat, (catCount.get(cat) ?? 0) + 1);
        }
      const [ou, osu] = breaks;

      const notes = [
        `OMES publishes the State's payroll as pay lines: each check's amount by agency, account (the kind of pay) and report month, with the employee's last name and initials and no employee ID, job, pay rate or hire date. This layer sums the lines on the portal and never downloads a name. A person is a last name, first initial and middle initial within an agency, so two employees of one agency with the same name and initials count as one, and someone paid by two agencies counts in each: in June ${ly}, ${f(multi.length)} name keys were paid regular pay by two agencies or more, ${f(multiBig)} of them $2,000 or more by each, which points to different people with one name more often than to one person with two jobs. Namesakes inside one agency are rarer, since each agency is a small part of the State: scaling the pairs seen across agencies by the agencies' sizes puts them at about ${f(withinEstimate)}.`,
        `The years are fiscal years, July to June, the State's own. OMES files its datasets by calendar year to 2020 and by fiscal year from fiscal 2021; the layer reads the calendar-year datasets' quarterly files by report month (July to December from one year's dataset, January to June from the next), so no year mixes the two. At the switch nothing changes: the fiscal 2021 dataset's first two files hold the same lines as calendar 2020's last two, and the same agencies and accounts run on both sides.`,
        `The files list fewer university staff from fiscal 2024. In ${monthName(must(ou, "ou").fy, must(ou, "ou").month)} the University of Oklahoma paid regular pay to ${f(must(ou, "ou").after)} people in the files, against ${f(must(ou, "ou").before)} a year earlier; in ${monthName(must(osu, "osu").fy, must(osu, "osu").month)} Oklahoma State University paid ${f(must(osu, "osu").after)}, against ${f(must(osu, "osu").before)}. The lines that went are on the higher-education non-professional pay account (511160), where the two universities had ${f(np23.lines)} lines for ${millions(np23.cents)} in March 2023 and ${f(np25.lines)} for ${millions(np25.cents)} in March 2025: the people no longer listed were paid small monthly amounts, as part-time and student workers are. OMES doesn't say why. Census counts no such drop: its state government employees were ${f(c23.employees)} in March 2023 and ${f(lcl.employees)} in March ${lc.a.year}, while the people the files paid regular pay in March went from ${f(marchPeople(2023))} to ${f(marchPeople(2025))}, ${f(uniDrop)} fewer at the two universities alone. Fiscal ${ly}'s headcount therefore can't be set beside earlier years'.`,
        `So the layer shows fiscal ${ly} alone. Fiscal ${words(beforeRatios.map((b) => b.fy))} pass every completeness check below, but they come from before the change: on June 30 the files listed ${words(beforeRatios.map((b) => f(b.head)))} people, ${range(beforeRatios.map((b) => b.ratio))} times Census's count for the same March (wages ${range(
          beforeRatios.map((b) => b.wages),
          1,
        )} times its March payroll), against ${f(last.headcount)} in fiscal ${ly}. They are held back so that the drop isn't read as fewer state employees.`,
        `A year is published only when all of it is there. Every year read is checked agency by agency: an agency with no lines, or under half its usual monthly pay, in a month between its first and last months of the year counts as missing that month, and a year is held back when its missing agency-months come to 1 percent of its pay or more, when an agency is missing from June (the month the headcount is taken), or when a month looks doubled. ${lastCheck.missing.length === 0 ? `No agency-month of fiscal ${ly} is missing.` : `Fiscal ${ly}'s missing agency-months come to ${pct(lastCheck.shortfall / lastCheck.wages, 2)} of its pay.`} ${heldBack.map((h) => h.text).join(" ")}`,
        `The files don't say what job anyone holds. The pay account stands in for the job: each person is counted under the regular-pay account that paid them the most in the year, as the files name it, for example "Sals-Regular Pay" for state employees, "Sals-H.Ed Teaching Pay" and "Sals-H.Ed Prof.(Non-Teach) Pay" at the universities and colleges, and "Sals-Non-Reg Pay" for non-regular (hourly) staff. On June 30, ${ly}: ${[
          ...catCount,
        ]
          .sort((a, b) => b[1] - a[1])
          .map(([c, n]) => `${c} ${f(n)}`)
          .join(", ")}.`,
        `Census counts the public universities and colleges as part of the state government (${f(lcl.higherEd)} of its ${f(lcl.employees)} Oklahoma state employees in March ${lc.a.year}), and so do OMES's files. Census's survey for March ${ly} isn't out yet, so fiscal ${ly} is set against March ${lc.a.year}: the headcount on June 30 is ${(last.headcount / lc.a.employees).toFixed(2)} times Census's count, below one because June is the universities' and colleges' quiet month (the files paid ${f(marchPeople(2025))} people regular pay in March ${lc.a.year}) and because the files no longer list the university staff above. The year's wages are ${(last.wages.total / lc.a.marchPayroll).toFixed(2)} times Census's March ${lc.a.year} payroll; the files' own March ${lc.a.year} report month pays ${millions(panelMarch(2025))}, ${(panelMarch(2025) / 100 / lc.a.marchPayroll).toFixed(2)} of Census's ${millions(lc.a.marchPayroll * 100)}, so a year of the files' pay comes to fewer than twelve of Census's months.`,
        `The largest agencies on June 30, ${ly}: ${detail.agencies
          .slice(0, 4)
          .map((a) => `${a.name} (${f(a.n)} people, $${f(a.wages / 1e6)} million in wages)`)
          .join(
            ", ",
          )}. Agencies are keyed by their agency number; the files write names in capitals and abbreviated ("UNIV. OF OKLA. HEALTH SCIENCES CENTER"), and the layer shows them as written.`,
      ];

      const tableNames = (fy: number) =>
        must(
          OK_YEARS.find((y) => y.fy === fy),
          "OK_YEARS.find(…)",
        )
          .tables.map((t) => t.file)
          .join(", ");

      const terms = (fy: number) => `${fy >= 2025 ? OK_NO_LICENSE : OK_LICENSE} ${OK_ROUTE}`;
      const name =
        "Oklahoma Office of Management and Enterprise Services, State of Oklahoma Payroll (data.ok.gov)";
      const sources: Source[] = [
        {
          id: OK.pageSourceId,
          name,
          dataset:
            "The State of Oklahoma Payroll datasets on data.ok.gov: one a calendar year for 2010 to 2020 (a CSV file a quarter), then one a fiscal year (a file a quarter for fiscal 2021, a file a month from fiscal 2022), with the description of what they hold",
          url: OK.page,
          coversYear: OK_LAST_YEAR,
          retrieved: o.today,
          sha256: null,
          terms: `${OK_LICENSE} ${OK_NO_LICENSE} ${OK_ROUTE}`,
        },
        ...raw
          .filter((r) => r.year.status === "publish")
          .map((r) => {
            const fy = r.year.fy;
            const datasets = [...new Set(r.year.tables.map((t) => t.dataset))];
            return {
              id: OK.sourceId(fy),
              name,
              dataset: `State of Oklahoma payroll, fiscal ${fy} (July 1, ${fy - 1} to June 30, ${fy}): the report months July ${fy - 1} to June ${fy} of ${r.year.tables.length} files (${tableNames(fy)}), summed by the portal's DataStore by month, agency and account, and by person key, without names`,
              url: `${OK.portal}/dataset/${datasets.at(-1)}`,
              coversYear: fy,
              retrieved: r.panel.entry.retrieved,
              sha256: null,
              terms: terms(fy),
            };
          }),
      ];

      for (const r of reconciliation.filter((c) => c.check.startsWith("aspep")))
        console.log(`${r.check} ${r.year}: ${r.ratio} (${f(r.ours)} / ${f(r.theirs)})`);
      for (const n of notes) console.log(`NOTE: ${n}`);
      return {
        meta: {
          placeId: OK.placeId,
          name: OK.name,
          kind: "state",
          publisher: OK.publisher,
          yearBasis: BASIS,
          definitions: OK_DEFINITIONS,
          coverage: OK_COVERAGE,
          gaps: OK_GAPS,
          aspepBand: OK_ASPEP_BAND,
          // No full- or part-time field and no appointment type.
          fields: { schedule: { kind: "none" }, temporary: false },
          labels: { job: { one: "pay account", many: "pay accounts" } },
          notes,
        },
        years,
        receipts: (y) => ({
          headcount: {
            sourceId: OK.sourceId(y.period.year),
            query: `State of Oklahoma Payroll, fiscal ${y.period.year} (${tableNames(y.period.year)}) in data.ok.gov's DataStore: person keys (a salted hash of the name, computed by the portal) and agency numbers with regular-pay lines summing above zero in the June report month, each pair counted once`,
          },
          wages: {
            sourceId: OK.sourceId(y.period.year),
            query: `The same files, July to June report months: AMOUNT summed on every pay account (config.ts OK_PAY_TYPES), everyone paid in the year`,
          },
        }),
        reconciliation,
        sources,
      };
    },
  });
