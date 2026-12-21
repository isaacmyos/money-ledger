// Phoenix payroll: npx tsx pipeline/payroll/az-phoenix/run.ts [--offline]
// Reads the City of Phoenix's Employee Compensation files (config.ts) for calendar 2016 to 2025 and
// writes data/payroll/0455000.json and data/sources/payroll/0455000.json. --offline builds from the
// cached files only and rewrites nothing when nothing changed.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import { validateWorkforceFile } from "../../../schema/workforce.ts";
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
  PARKS_AGENCY,
  PHX,
  PHX_ASPEP_BAND,
  PHX_COVERAGE,
  PHX_DEFINITIONS,
  PHX_GAPS,
  PHX_RESOURCES,
  PHX_TERMS,
  PHX_WAGE_BAND,
  PHX_WAGE_BAND_2016,
} from "./config.ts";
import { fetchPhoenix } from "./fetch.ts";
import { phxYearRows, readPhoenixFile, type PhxYearFile } from "./read.ts";
import { entryOf, firstOf, itemAt, lastOf } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";
import { runPayrollPlace } from "../lib/place-runner.ts";

const BASIS: YearBasis = { kind: "calendar" };
const NAME = "City of Phoenix, Employee Compensation";
/** The benefits categories that hold the seasonal and part-time jobs (config.ts header). */
const SEASONAL_CATEGORIES = new Set(["998", "999"]);

const f = (n: number) => Math.round(n).toLocaleString("en-US");
const pct = (x: number) => `${Math.round(x * 100)} percent`;
const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const word = (n: number) => WORDS[n] ?? f(n);
/** "a", "a and b", "a, b and c". */
const inList = (xs: string[]) =>
  xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;
const range = (xs: number[], fmt: (x: number) => string) =>
  `${fmt(Math.min(...xs))} to ${fmt(Math.max(...xs))}`;

/** People paid more than nothing in a year whose row sits in a seasonal benefits category. */
const seasonalRows = (file: PhxYearFile) =>
  file.rows.filter((r) => r.cents > 0 && SEASONAL_CATEGORIES.has(r.category.replace(/^0+/, "")));
const seasonalPeople = (file: PhxYearFile) => seasonalRows(file).length;
const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  const n = s.length;
  return n === 0
    ? 0
    : n % 2 === 1
      ? itemAt(s, (n - 1) / 2)
      : (itemAt(s, n / 2 - 1) + itemAt(s, n / 2)) / 2;
};

/**
 * Census's March payroll per full-time employee, by function, from March 2016 to March 2017, and
 * the share of full-time employees Census imputed in 2015 and 2016 (data/workforce/0455000.json).
 */
function censusStep(repoRoot: string): {
  steps: number[];
  imputed: Record<number, number>;
} {
  const path = join(repoRoot, "data", "workforce", `${PHX.placeId}.json`);
  const file = validateWorkforceFile(JSON.parse(readFileSync(path, "utf8")), path);
  const city = (y: number) => {
    const r = file.records.find((x) => x.scope === "city_government" && x.year === y);
    if (r === undefined) throw new Error(`No Census city government record for ${y}`);
    return r;
  };
  const lines = (y: number) => {
    const b = city(y).byFunction;
    if (b.kind !== "value") throw new Error(`No functions for ${y}`);
    return b.lines;
  };
  const a = lines(2016);
  const b = lines(2017);
  const steps: number[] = [];
  for (const k of Object.keys(a) as (keyof typeof a)[]) {
    const x = a[k];
    const y = b[k];
    if (x.ft < 50 || y.ft < 50) continue;
    steps.push(y.ftPay / y.ft / (x.ftPay / x.ft));
  }
  const imputed: Record<number, number> = {};
  for (const y of [2015, 2016, 2017]) imputed[y] = city(y).censusUnit?.imputedFullTimeShare ?? 0;
  return { steps, imputed };
}

/** Every year the publisher's files hold, read whether or not it is shown. */
const ALL_YEARS = Object.keys(PHX_RESOURCES).map((y) => Number(y));

if (isMain(import.meta))
  await runPayrollPlace({
    place: PHX,
    read: (o) => fetchPhoenix(o, ALL_YEARS),
    async build(raw, o) {
      const files = new Map<number, PhxYearFile>();
      for (const r of raw.years) files.set(r.year, await readPhoenixFile(r.path, r.year));

      const years: YearResult[] = [];
      for (let y: number = PHX.firstYear; y <= PHX.lastYear; y++) {
        const file = entryOf(files, y);
        const period = yearPeriod(BASIS, y);
        const rows = phxYearRows(file);
        const res = aggregateYear({
          period,
          headcountDate: period.periodEnd,
          positions: rows.positions,
          earnings: rows.earnings,
          // Each row is one person's compensation for the year; no two rows are joined.
          dedupe: "sum",
          detail: y === PHX.lastYear,
        });
        if (res.peoplePaid !== res.headcount)
          throw new Error(`${y}: ${res.peoplePaid} paid, ${res.headcount} counted`);
        if (res.wages.total !== Math.round(file.totalCents / 100))
          throw new Error(
            `${y}: wages ${res.wages.total}, the file's column ${file.totalCents} cents`,
          );
        years.push(res);
        console.log(
          `${y}: ${file.rows.length} rows (${file.emptyRows} empty, ${file.zeroRows} zero, ${file.negativeRows} negative, ${file.sharedNameRows} sharing a name), ${res.headcount} people, wages $${(res.wages.total / 1e6).toFixed(1)}M, median paid ${res.medianWagesPaid}, seasonal categories ${seasonalPeople(file)}`,
        );
      }

      const reconciliation: PayrollReconciliation[] = [];
      for (const y of years) {
        const yr = y.period.year;
        reconciliation.push(
          wageSplitCheck(y, PHX.sourceId(yr)),
          sourceTotalCheck(
            y,
            Math.round(entryOf(files, yr).totalCents / 100),
            PHX.sourceId(yr),
            "the file's Compensation column for the year, as written",
          ),
          treeSumCheck(y, PHX.sourceId(yr)),
        );
      }
      const aspep = aspepFigures(o.repoRoot, PHX.placeId);
      // Census's March 2016 figure is an estimate (imputed for want of a response, as in 2015); from
      // March 2017 the City's own response stands, about 30 percent higher per employee. The wage
      // ratio has a band for each.
      reconciliation.push(
        ...aspepChecks(
          years.filter((y) => y.period.year === 2016),
          aspep,
          PHX_ASPEP_BAND,
          PHX_WAGE_BAND_2016,
          "city government",
        ),
        ...aspepChecks(
          years.filter((y) => y.period.year >= 2017),
          aspep,
          PHX_ASPEP_BAND,
          PHX_WAGE_BAND,
          "city government",
        ),
      );
      reconciliation.sort((a, b) => a.year - b.year);

      // ---- Facts the bands and notes state, measured; the run stops if they move ----
      const { steps, imputed } = censusStep(o.repoRoot);
      if (imputed[2015] !== 1 || imputed[2016] !== 1 || imputed[2017] !== 0)
        throw new Error(`Census's imputed full-time shares: ${JSON.stringify(imputed)}`);
      // The wage band's justification says 17 to 44 percent, and 5 percent for the file.
      if (
        Math.round((Math.min(...steps) - 1) * 100) !== 17 ||
        Math.round((Math.max(...steps) - 1) * 100) !== 44
      )
        throw new Error(`Census's step per employee by function: ${steps.join(", ")}`);
      const ratio = (y: YearResult) => y.wages.total / entryOf(aspep, y.period.year).marchPayroll;
      const later = years.filter((y) => y.period.year >= 2017).map(ratio);
      const y16 = firstOf(years);
      const y17 = itemAt(years, 1);
      const growth = y17.wages.total / y16.wages.total - 1;
      const censusGrowth =
        entryOf(aspep, 2017).marchPayroll / entryOf(aspep, 2016).marchPayroll - 1;
      if (Math.round(growth * 100) !== 5) throw new Error(`2016 to 2017 wages: ${growth}`);
      if (Math.min(...later) < 9.25 || Math.max(...later) >= 9.85)
        throw new Error(
          `Wages against Census's March from 2017: ${later.join(", ")}; revise the band`,
        );
      if (Math.abs(ratio(y16) - 12) > 0.05) throw new Error(`2016 wage ratio ${ratio(y16)}`);
      const seasonal = years.map((y) => seasonalPeople(entryOf(files, y.period.year)));
      if (Math.min(...seasonal) < 1_350 || Math.max(...seasonal) > 2_050)
        throw new Error(`People in benefits categories 998 and 999: ${seasonal.join(", ")}`);

      const last = lastOf(years);
      const ly = last.period.year;
      const lf = entryOf(files, ly);
      const titled = (t: string) => lf.rows.filter((r) => r.cents > 0 && r.title === t).length;
      const managers = titled("City Manager (NC)");
      const chiefs = titled("Police Chief (NC)");
      const council = titled("Council Member");
      if (managers !== 2 || chiefs !== 2 || council !== 9)
        throw new Error(
          `${ly}: ${managers} City Managers, ${chiefs} Police Chiefs, ${council} Council Members`,
        );
      const shared = years.map((y) => entryOf(files, y.period.year).sharedNameRows);
      const nonPositive = years.map((y) => {
        const file = entryOf(files, y.period.year);
        return file.zeroRows + file.negativeRows;
      });
      const empty = years.filter((y) => entryOf(files, y.period.year).emptyRows > 0);
      const court = entryOf(files, 2019).rows.filter((r) => r.department === "City Court").length;

      const notes = [
        `Each year's file lists everyone the City paid during the calendar year, one row per employee, with no hire date, end date or active flag, so the site counts the people who held a position at any time in the year, not those on the payroll on December 31. The ${ly} file, for example, lists ${word(managers)} City Managers, ${word(chiefs)} Police Chiefs and ${word(council)} Council Members for eight Council seats.`,
        `The City's file gives each employee's name. The portal's own query service is closed to automated requests by its robots.txt, so names couldn't be left out on the City's side: the files were read as they downloaded and their name column dropped before anything was saved. No name is stored or shown.`,
        `Rows aren't joined by name. ${range(shared, f)} rows a year share a name with another row of the same year, and most of those are plainly different people, each paid a full year's pay in a different job, so each row counts as one person.`,
        `Rows paid nothing or less than nothing (${range(nonPositive, f)} a year, corrections and people with no pay in the year) aren't counted as people; their amounts are in the year's wages.`,
        `The file's benefits category is a code the City doesn't explain in anything that could be read. Categories 998 and 999 hold lifeguards and pool staff, recreation leaders and instructors, library pages and police reserves: ${range(seasonal, f)} people a year, paid a median of $${f(median(seasonalRows(lf).map((r) => r.cents / 100)))} in ${ly}. The site doesn't read the code as part-time or temporary work, since the City doesn't say what it means.`,
        `For March 2015 and March 2016, Census imputed all of the City's full-time employees for want of a survey response; from March 2017 nothing is imputed, and the City's March payroll per full-time employee is ${range(steps, (x) => pct(x - 1))} higher than in March 2016 in every function with 50 or more full-time employees, while the City's own file shows the year's compensation rising ${pct(growth)} from 2016 to 2017 (Census's March total rose ${pct(censusGrowth)}). So the year's wages are 12.0 times Census's March payroll in 2016 and ${range(later, (x) => x.toFixed(1))} times it from 2017.`,
        `The parks department pays its staff through three departments in the file, "Parks and Recreation Dept.", "Parks & Recreation: Aquatics" and "Parks & Rec. Part-time EEs"; the site counts them as one agency, ${PARKS_AGENCY}, with the three as its divisions. The City Court (${f(court)} people in 2019 under that name) is counted as the Municipal Court, its name from 2019.`,
        `Departments and job titles are written as the City writes them, cut short in places ("Information Technology Depart.", "Community & Economic Develop").${empty.length > 0 ? ` The ${inList(empty.map((y) => String(y.period.year)))} file ends with an empty row, which is left out.` : ""}`,
      ];

      const sources: Source[] = raw.years.map((r) => ({
        id: PHX.sourceId(r.year),
        name: NAME,
        dataset: `"Employee Compensation Report ${r.year}" CSV (resource ${PHX_RESOURCES[r.year]}), calendar ${r.year}: one row per employee paid in the year, with benefits category, department, job title and the year's compensation; the name column is dropped as the file downloads, and the fingerprint is of the file without it`,
        url: r.entry.url,
        coversYear: r.year,
        retrieved: r.entry.retrieved,
        sha256: r.entry.sha256,
        terms: PHX_TERMS,
      }));
      for (const r of reconciliation.filter((c) => c.check.startsWith("aspep")))
        console.log(`${r.check} ${r.year}: ${r.ratio} (${f(r.ours)} / ${f(r.theirs)})`);
      console.log(`Census step by function: ${steps.map((x) => x.toFixed(3)).join(", ")}`);
      for (const n of notes) console.log(`NOTE: ${n}`);
      return {
        meta: {
          placeId: PHX.placeId,
          name: PHX.name,
          kind: "city",
          publisher: PHX.publisher,
          yearBasis: BASIS,
          definitions: PHX_DEFINITIONS,
          coverage: PHX_COVERAGE,
          gaps: PHX_GAPS,
          aspepBand: PHX_ASPEP_BAND,
          fields: { schedule: { kind: "none" }, temporary: false, headcount: { kind: "year" } },
          notes,
        },
        years,
        receipts: (y) => ({
          headcount: {
            sourceId: PHX.sourceId(y.period.year),
            query: `Employee Compensation Report ${y.period.year} CSV (resource ${PHX_RESOURCES[y.period.year]}): rows whose Compensation is more than zero, each row one person`,
          },
          wages: {
            sourceId: PHX.sourceId(y.period.year),
            query: "The same file: the Compensation column summed over every row",
          },
        }),
        reconciliation,
        sources,
      };
    },
  });
