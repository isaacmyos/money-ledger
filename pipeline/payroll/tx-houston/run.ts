// Houston payroll: npx tsx pipeline/payroll/tx-houston/run.ts [--offline]
// Reads the City of Houston's Payroll dataset (config.ts) for calendar 2018 to 2025, publishes 2018
// to 2023 and writes data/payroll/4835000.json and data/sources/payroll/4835000.json. 2024 and 2025
// are read to measure why they are held back (the notes).
// --offline builds from the cached files only and rewrites nothing when nothing changed.
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import { aggregateYear, yearPeriod, type YearResult } from "../lib/aggregate.ts";
import {
  aspepChecks,
  aspepFigures,
  sourceTotalCheck,
  treeSumCheck,
  wageSplitCheck,
} from "../lib/reconcile.ts";
import type { YearBasis } from "../lib/types.ts";
import {
  HOU,
  HOU_ASPEP_BAND,
  HOU_COVERAGE,
  HOU_DEFINITIONS,
  HOU_GAPS,
  HOU_RESOURCES,
  HOU_TERMS,
  HOU_WAGE_BAND,
  HOU_YEARS,
} from "./config.ts";
import { fetchHouston, totalSql } from "./fetch.ts";
import { SEASONAL_GRADE, houstonYearRows, readHoustonFile, type HouYearFile } from "./read.ts";
import { z } from "zod";
import { readCkanRecords } from "../../lib/ckan.ts";
import { entryOf, firstOf, itemAt, lastOf } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";
import { runPayrollPlace } from "../lib/place-runner.ts";

const BASIS: YearBasis = { kind: "calendar" };
const NAME = "City of Houston, Payroll";

/** The portal's sums of one year's resource (datastore_search_sql), in cents. */
export function readPortalTotal(path: string): {
  rows: number;
  gross: number;
  base: number;
  overtime: number;
  other: number;
} {
  const r = readCkanRecords(path, z.record(z.string(), z.union([z.string(), z.number()])))[0];
  if (r === undefined) throw new Error(`${path}: the portal's query failed`);
  const c = (k: string) => Math.round(Number(r[k]) * 100);
  return {
    rows: Number(r.rows),
    gross: c("gross"),
    base: c("base"),
    overtime: c("overtime"),
    other: c("other"),
  };
}

const f = (n: number) => Math.round(n).toLocaleString("en-US");
const usd = (n: number) => `$${f(n)}`;
const millions = (n: number) => `$${f(n / 1e6)} million`;
const plural = (n: number, word: string) => `${f(n)} ${word}${n === 1 ? "" : "s"}`;
/** "a", "a and b", "a, b and c". */
const inList = (xs: string[]) =>
  xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;
const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  return s.length === 0 ? 0 : itemAt(s, Math.floor((s.length - 1) / 2));
};

/**
 * How many biweekly pay periods of base pay a year's file holds: the median, over full-time
 * people with a single Active position open at the year's end, of base pay / (salary / 26). Also
 * the same for City Council members, whose salary is set ($62,983 in every year read).
 */
function payPeriods(file: HouYearFile): { all: number; council: number | null } {
  const rows = new Map<string, HouYearFile["rows"]>();
  for (const r of file.rows) rows.set(r.person, [...(rows.get(r.person) ?? []), r]);
  const all: number[] = [];
  const council: number[] = [];
  for (const list of rows.values()) {
    if (list.length !== 1) continue;
    const r = firstOf(list);
    if (r.type !== "Full Time" || r.status !== "Active" || !r.openAtYearEnd || r.salary === null)
      continue;
    const p = (r.base / 100 / r.salary) * 26;
    all.push(p);
    if (r.deptName === "City Council" && r.salary === 62_983) council.push(p);
  }
  return {
    all: Math.round(median(all) * 10) / 10,
    council: council.length === 0 ? null : Math.round(median(council) * 10) / 10,
  };
}

/** Every year the publisher's files hold, read whether or not it is shown. */
const ALL_YEARS = Object.keys(HOU_RESOURCES).map((y) => Number(y));

if (isMain(import.meta))
  await runPayrollPlace({
    place: HOU,
    read: (o) => fetchHouston(o, ALL_YEARS),
    async build(raw, o) {
      const files = new Map<number, HouYearFile>();
      const portal = new Map<number, ReturnType<typeof readPortalTotal>>();
      for (const r of raw.years) {
        const file = await readHoustonFile(r.csv.path, r.year);
        const t = readPortalTotal(r.total.path);
        if (t.rows !== file.rows.length + file.blankLines)
          throw new Error(`${r.year}: ${file.rows.length} rows read, the portal counts ${t.rows}`);
        for (const k of ["gross", "base", "overtime", "other"] as const)
          if (Math.abs(t[k] - file.sums[k]) > 1)
            throw new Error(`${r.year}: ${k} sums to ${file.sums[k]} cents, the portal ${t[k]}`);
        files.set(r.year, file);
        portal.set(r.year, t);
      }

      // Department names as the latest published year writes them.
      const departments = new Map<string, string>();
      for (let y: number = HOU_YEARS.first; y <= HOU_YEARS.last; y++)
        for (const r of entryOf(files, y).rows) departments.set(r.deptId, r.deptName);

      const years: YearResult[] = [];
      const inactive = new Map<number, number>();
      const seasonalOnly = new Map<number, number>();
      for (let y: number = HOU_YEARS.first; y <= HOU_YEARS.last; y++) {
        const file = entryOf(files, y);
        const period = yearPeriod(BASIS, y);
        const rows = houstonYearRows(file, departments);
        const res = aggregateYear({
          period,
          headcountDate: period.periodEnd,
          positions: rows.positions,
          earnings: rows.earnings,
          // Each row is one position's pay for the year; a person's rows add up.
          dedupe: "sum",
          detail: y === HOU_YEARS.last,
        });
        inactive.set(y, rows.inactiveOnly);
        seasonalOnly.set(y, rows.seasonalOnly);
        years.push(res);
        console.log(
          `${y}: ${file.rows.length} rows, ${res.headcount} employees, ${rows.inactiveOnly} inactive only, ${res.peoplePaid} paid, wages $${(res.wages.total / 1e6).toFixed(1)}M (base $${(res.wages.regular / 1e6).toFixed(1)}M, OT $${(res.wages.overtime / 1e6).toFixed(1)}M, other $${(res.wages.other / 1e6).toFixed(1)}M), median FT salary ${res.fullTimeSalary?.median}, schedule ${JSON.stringify(res.schedule)}, temporary ${res.temporary}, ${res.activeWithoutPay} active without pay, ${file.roundedRows} rounded rows (gap ${file.roundedGap} cents)`,
        );
      }

      const reconciliation: PayrollReconciliation[] = [];
      for (const y of years) {
        const yr = y.period.year;
        const t = entryOf(portal, yr);
        const gross = y.publishedTotal !== null;
        reconciliation.push(
          wageSplitCheck(y, HOU.sourceId(yr)),
          sourceTotalCheck(
            y,
            Math.round((gross ? t.gross : t.base + t.overtime + t.other) / 100),
            HOU.totalsSourceId(yr),
            gross
              ? "the file's Gross Pay column as the City's portal sums it for the year"
              : "the file's Base Pay, Overtime Pay and Other Pay columns as the City's portal sums them for the year (its Gross Pay column is not used this year; see the notes)",
          ),
          treeSumCheck(y, HOU.sourceId(yr)),
        );
      }
      const aspep = aspepFigures(o.repoRoot, HOU.placeId);
      reconciliation.push(
        ...aspepChecks(years, aspep, HOU_ASPEP_BAND, HOU_WAGE_BAND, "city government"),
      );
      // The wage band's justification gives base pay alone as 10.8 to 11.3 times Census's March, and
      // overtime and other pay as 15 to 17 percent of the year's wages.
      const baseRatios = years.map(
        (y) => y.wages.regular / entryOf(aspep, y.period.year).marchPayroll,
      );
      const extra = years.map((y) => (y.wages.overtime + y.wages.other) / y.wages.total);
      if (Math.min(...baseRatios) < 10.75 || Math.max(...baseRatios) >= 11.35)
        throw new Error(
          `Base pay against Census's March: ${baseRatios.join(", ")}; revise the band`,
        );
      if (Math.min(...extra) < 0.145 || Math.max(...extra) >= 0.175)
        throw new Error(`Overtime and other pay shares: ${extra.join(", ")}; revise the band`);

      // ---- Notes, measured from the files ----
      const last = lastOf(years);
      const ly = last.period.year;
      const rounded = years.filter((y) => entryOf(files, y.period.year).roundedRows > 0);
      const periods = new Map([...files].map(([y, file]) => [y, payPeriods(file)]));
      const shown = years.map((y) => entryOf(periods, y.period.year));
      const council = (y: number) => entryOf(periods, y).council;
      const fire = (y: number) => {
        const file = entryOf(files, y);
        return (
          file.rows.filter((r) => r.deptName === "Fire").reduce((s, r) => s + r.other, 0) / 100
        );
      };
      const [h1, h2] = HOU_YEARS.heldBack;
      // Pay grade 03 in the published years: how many positions, how many begin in May to August, their
      // median pay, and how many each file leaves open at the year's end.
      const seasonal = years
        .map((y) => {
          const rows = entryOf(files, y.period.year).rows.filter((r) => r.grade === SEASONAL_GRADE);
          const summer = rows.filter(
            (r) => r.beganMonth !== null && r.beganMonth >= 5 && r.beganMonth <= 8,
          );
          return {
            year: y.period.year,
            n: rows.length,
            summer: summer.length,
            pay: median(rows.map((r) => r.gross / 100)),
            open: entryOf(seasonalOnly, y.period.year),
          };
        })
        .filter((x) => x.n > 0);
      const sn = seasonal.reduce((a, x) => a + x.n, 0);
      const ss = seasonal.reduce((a, x) => a + x.summer, 0);
      if (ss / sn < 0.9)
        throw new Error(`Grade 03 positions begun in May to August: ${ss} of ${sn}`);
      const portalGross = (y: number) => entryOf(portal, y).gross / 100;
      for (const y of [...HOU_YEARS.heldBack, ...years.map((x) => x.period.year)])
        console.log(
          `${y}: pay periods of base pay ${JSON.stringify(periods.get(y))}, Fire other pay ${millions(fire(y))}`,
        );
      for (let y: number = HOU_YEARS.first; y <= HOU_YEARS.last; y++)
        if (council(y) !== 26) throw new Error(`${y}: council pay periods ${council(y)}`);

      const notes = [
        `${h1} and ${h2} are not shown: their files hold less than a year's pay. City Council members, whose salary was $62,983 in every year from ${HOU_YEARS.first} to ${h2}, were paid exactly 26 biweekly pay periods of it in each year from ${HOU_YEARS.first} to ${ly}, but ${council(h1)} in the ${h1} file and ${council(h2)} in the ${h2} file; across full-time employees with one position all year, the files hold ${Math.min(...shown.map((s) => s.all))} to ${Math.max(...shown.map((s) => s.all))} pay periods of base salary in ${HOU_YEARS.first} to ${ly}, ${entryOf(periods, h1).all} in ${h1} and ${entryOf(periods, h2).all} in ${h2}. The City describes the ${h2} file as pay "from January ${h2} to date".`,
        `The ${h1} file also holds most of the City's $650 million settlement with the Houston Professional Fire Fighters' Association, which the City's annual financial report for fiscal 2025 describes as overtime owed to classified fire fighters for July 1, 2017 to June 30, 2024. The file books it as other pay: the Fire Department's other pay is ${millions(fire(h1))} in ${h1}, against ${millions(fire(ly))} in ${ly}, and the year's gross pay comes to ${millions(portalGross(h1))}.`,
        `Houston's file has no job titles. Each position carries one of the eight job categories of the federal EEO-4 report that state and local governments file (such as Protective Service Workers, Professionals or Skilled Craft Workers), which the site shows in place of job titles, and a pay grade, which it doesn't.`,
        `The file names no person: it identifies each one by two hashed codes, and the site reads only the first, to tell one person's positions apart within a year. A person holds more than one position in a year after a promotion or a move; their pay is split among those positions, and they are counted once.`,
        `People whose only open position on December 31 is marked Inactive are not counted among employees (${f(entryOf(inactive, ly))} in ${ly}); the file doesn't say what Inactive means, and their pay counts among the year's wages.`,
        `In ${inList(rounded.map((y) => String(y.period.year)))} the file writes a few pay figures rounded to three digits in scientific notation (such as 1.37E+03): ${inList(rounded.map((y) => `${plural(entryOf(files, y.period.year).roundedRows, "row")} in ${y.period.year}`))}. On those rows gross pay is not the sum of its parts, so for those years total wages are base plus overtime plus other pay, which differs from the sum of the file's Gross Pay column by ${inList(rounded.map((y) => `${usd(Math.abs(entryOf(files, y.period.year).roundedGap) / 100)} in ${y.period.year}`))}.`,
        `Pay grade 03, the City's lowest, appears to hold seasonal summer jobs: it first appears in ${firstOf(seasonal).year}; of its ${f(sn)} positions in ${firstOf(seasonal).year} to ${ly}, ${f(ss)} begin in May to August, and half of each year's were paid no more than ${inList(seasonal.map((x) => `${usd(x.pay)} in ${x.year}`))}. The ${ly} file leaves ${f(lastOf(seasonal).open)} people in such positions open at the year's end (against ${seasonal
          .slice(0, -1)
          .map((x) => `${f(x.open)} in ${x.year}`)
          .join(
            " and ",
          )}), so these positions never count as held on December 31; their pay counts among the year's wages.`,
        `Departments are written as the City writes them ("Housing & Community Devlpmnt.", "Admin. & Regulatory Affairs").`,
      ];

      const sources: Source[] = [
        {
          id: HOU.pageSourceId,
          name: NAME,
          dataset:
            "The City's open data page for the Payroll dataset: its description, the description of each year's file, and its license (read through the portal's CKAN package_show)",
          url: HOU.page,
          coversYear: HOU_YEARS.last,
          retrieved: raw.pkg.entry.retrieved,
          sha256: raw.pkg.entry.sha256,
          terms: HOU_TERMS,
        },
        ...raw.years.flatMap((r) => [
          {
            id: HOU.sourceId(r.year),
            name: NAME,
            dataset: `"Payroll ${r.year}" CSV (resource ${HOU_RESOURCES[r.year]}), calendar ${r.year}: one row per position held in the year, with department, EEO job category, employment type, status, end date, annual base salary and gross, base, overtime and other pay${r.year > HOU_YEARS.last ? "; read only to measure why the year is not shown" : ""}`,
            url: r.csv.entry.url,
            coversYear: r.year,
            retrieved: r.csv.entry.retrieved,
            sha256: r.csv.entry.sha256,
            terms: HOU_TERMS,
          },
          {
            id: HOU.totalsSourceId(r.year),
            name: NAME,
            dataset: `Rows and gross, base, overtime and other pay of the ${r.year} file summed on the City's portal (CKAN datastore_search_sql: ${totalSql(r.year)})`,
            url: r.total.entry.url,
            coversYear: r.year,
            retrieved: r.total.entry.retrieved,
            sha256: r.total.entry.sha256,
            terms: HOU_TERMS,
          },
        ]),
      ];
      for (const r of reconciliation.filter((c) => c.check.startsWith("aspep")))
        console.log(`${r.check} ${r.year}: ${r.ratio} (${f(r.ours)} / ${f(r.theirs)})`);
      console.log(`base pay / Census March: ${baseRatios.map((x) => x.toFixed(2)).join(", ")}`);
      for (const n of notes) console.log(`NOTE: ${n}`);
      return {
        meta: {
          placeId: HOU.placeId,
          name: HOU.name,
          kind: "city",
          publisher: HOU.publisher,
          yearBasis: BASIS,
          definitions: HOU_DEFINITIONS,
          coverage: HOU_COVERAGE,
          gaps: HOU_GAPS,
          aspepBand: HOU_ASPEP_BAND,
          // The job level is the federal EEO-4 job category: the file has no job titles.
          labels: { job: { one: "job category", many: "job categories" } },
          notes,
        },
        years,
        receipts: (y) => ({
          headcount: {
            sourceId: HOU.sourceId(y.period.year),
            query: `Payroll ${y.period.year} CSV (resource ${HOU_RESOURCES[y.period.year]}): people (Hash1) with a row whose Status is Active and whose Date Position Ended is blank or on or after December 31, ${y.period.year}, each counted once`,
          },
          wages: {
            sourceId: HOU.sourceId(y.period.year),
            query: "The same rows: sums of Base Pay, Overtime Pay and Other Pay (and Gross Pay)",
          },
        }),
        reconciliation,
        sources,
      };
    },
  });
