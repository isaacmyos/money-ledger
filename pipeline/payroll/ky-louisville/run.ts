// Louisville payroll: npx tsx pipeline/payroll/ky-louisville/run.ts [--offline]
// Reads Louisville Metro KY - Employee Salary Data (config.ts) for calendar 2021 to 2026, less the
// years held back (LOU_HELD_BACK), and writes data/payroll/2148003.json and
// data/sources/payroll/2148003.json. --offline builds from the cached files only and rewrites
// nothing when nothing changed.
import { readFileSync } from "node:fs";
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import { validateWorkforceFile } from "../../../schema/workforce.ts";
import { aggregateYear, yearPeriod, type YearResult } from "../lib/aggregate.ts";
import {
  aspepChecks,
  aspepFigures,
  publishedCheck,
  sourceTotalCheck,
  treeSumCheck,
  wageSplitCheck,
} from "../lib/reconcile.ts";
import type { YearBasis } from "../lib/types.ts";
import {
  LOU,
  LOU_ASPEP_BAND,
  LOU_COVERAGE,
  LOU_DEFINITIONS,
  LOU_GAPS,
  LOU_HELD_BACK,
  LOU_TERMS,
  LOU_WAGE_BAND,
  LOU_YEARS,
  PERSON_KEY_ANALYTIC,
  SUM_FIELDS,
  totalsStatistics,
} from "./config.ts";
import { fetchLouisville, readCount } from "./fetch.ts";
import { readAllRows, readBlankNames, toShared, unlabeled, type LouRow } from "./read.ts";
import { arcgisNumberRows, readArcgis } from "../../lib/arcgis.ts";
import { dollarsToCents } from "../../lib/money.ts";
import { entryOf, firstOf, itemAt, lastOf, must } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";
import { runPayrollPlace } from "../lib/place-runner.ts";
import { employeesOf, marchPayrollOf } from "../lib/census-lines.ts";

const BASIS: YearBasis = { kind: "calendar" };
const NAME =
  "Louisville/Jefferson County Metro Government, Louisville Metro KY - Employee Salary Data";
const f = (n: number) => n.toLocaleString("en-US");
const millions = (dollars: number) => `$${f(Math.round(dollars / 1e6))} million`;
const millions1 = (dollars: number) => `$${(dollars / 1e6).toFixed(1)} million`;

type ServerTotals = Map<number, { rows: number } & Record<(typeof SUM_FIELDS)[number], number>>;

/** The server's sums by calendar year (totals.json). */
export function readTotals(path: string): ServerTotals {
  const d = readArcgis(path, arcgisNumberRows);
  const out: ServerTotals = new Map();
  for (const { attributes: a } of d.features) {
    const y = a.CalYear;
    if (typeof y !== "number") throw new Error(`${path}: a row with no calendar year`);
    const sums = Object.fromEntries(SUM_FIELDS.map((k) => [k, a[k] ?? 0])) as Record<
      (typeof SUM_FIELDS)[number],
      number
    >;
    out.set(y, { rows: a.rows ?? 0, ...sums });
  }
  return out;
}

/** The 80th percentile of regular pay over the annual rate, for rows with a rate of $30,000+. */
export function fullYearShare(rows: readonly LouRow[]): number {
  const xs = rows
    .filter((r) => r.annualRate >= 30_000)
    .map((r) => r.regular / r.annualRate)
    .sort((a, b) => a - b);
  return itemAt(xs, Math.floor(xs.length * 0.8));
}

/** Census functions in Louisville Metro whose employees have payrolls of their own. */
const NOT_IN_FILE = ["transit", "water_supply", "air_transportation"] as const;

if (isMain(import.meta))
  await runPayrollPlace({
    place: LOU,
    read: fetchLouisville,
    build(raw, o) {
      const count = readCount(raw.count.path);
      const blank = readBlankNames(raw.blankNames.path);
      const byYear = readAllRows(
        raw.pages.map((p) => p.path),
        count,
        blank,
      );
      const totals = readTotals(raw.totals.path);
      const names = new Map(raw.people.map((p) => [p.year, readCount(p.path)]));

      for (const [y, rows] of byYear)
        if (rows.length !== totals.get(y)?.rows)
          throw new Error(
            `${y}: ${rows.length} rows read, the server counts ${totals.get(y)?.rows}`,
          );

      // Held back: 2026 while its rows still hold part of a year.
      const shares = new Map([...byYear].map(([y, rows]) => [y, fullYearShare(rows)]));
      console.log(
        `Regular pay / annual rate, 80th percentile: ${[...shares].map(([y, s]) => `${y} ${s.toFixed(3)}`).join(", ")}`,
      );
      for (const y of LOU_YEARS)
        if (entryOf(shares, y) < 0.965 || entryOf(shares, y) > 1.015)
          throw new Error(`${y}: regular pay is ${shares.get(y)} of the annual rate`);
      if (LOU_HELD_BACK.has(2026) && entryOf(shares, 2026) > 0.96)
        throw new Error(`2026 now looks whole (${shares.get(2026)}): look again at LOU_HELD_BACK`);

      const years: YearResult[] = [];
      const extra = new Map<
        number,
        {
          rows: number;
          people: number;
          multi: number;
          unpaid: number;
          settlement: number;
          incentive: number;
          unlabeled: number;
          unlabeledRows: number;
          parks: number;
        }
      >();
      for (const year of LOU_YEARS) {
        const rows = byYear.get(year);
        if (rows === undefined) throw new Error(`No rows for ${year}`);
        const regular = new Map<string, number>();
        for (const r of rows) regular.set(r.person, (regular.get(r.person) ?? 0) + r.regular);
        const shared = toShared(rows, (p) => (regular.get(p) ?? 0) > 0);
        const period = yearPeriod(BASIS, year);
        const y = aggregateYear({
          period,
          headcountDate: period.periodEnd,
          positions: shared.positions,
          earnings: shared.earnings,
          // A person's rows are parts of their year (one per department and job title).
          dedupe: "sum",
          detail: year === LOU_YEARS.at(-1),
        });
        years.push(y);
        const e = {
          rows: rows.length,
          people: shared.people,
          multi: rows.length - shared.people,
          unpaid: rows.filter((r) => r.total === 0).length,
          settlement: rows.filter((r) => r.job === "Fire Settlement").length,
          incentive: rows.reduce((s, r) => s + dollarsToCents(r.incentive), 0) / 100,
          unlabeled: rows.reduce((s, r) => s + dollarsToCents(unlabeled(r)), 0) / 100,
          unlabeledRows: rows.filter((r) => Math.abs(unlabeled(r)) >= 0.005).length,
          parks: y.agencies.find((a) => a.code === "PARKS")?.n ?? 0,
        };
        extra.set(year, e);
        console.log(
          `${year}: ${f(rows.length)} rows, ${f(shared.people)} people (${e.multi} extra rows), ${f(y.headcount)} paid regular pay, ${f(y.peoplePaid)} paid, ${e.unpaid} rows paid nothing (${e.settlement} Fire Settlement), wages ${millions(y.wages.total)} (regular ${millions(y.wages.regular)}, OT ${millions(y.wages.overtime)}, other ${millions(y.wages.other)}: incentive ${millions1(e.incentive)}, unlabeled ${millions1(e.unlabeled)} on ${e.unlabeledRows} rows), median paid ${f(y.medianWagesPaid)}, agencies ${y.agencies.length} + ${y.otherAgencies?.n ?? 0} folded, parks ${e.parks}`,
        );
      }

      const reconciliation: PayrollReconciliation[] = [];
      for (const y of years) {
        const yr = y.period.year;
        const t = entryOf(totals, yr);
        const e = entryOf(extra, yr);
        const blanks = [...blank].filter((id) =>
          entryOf(byYear, yr).some((r) => r.objectId === id),
        );
        reconciliation.push(
          wageSplitCheck(y, LOU.rowsSourceId),
          sourceTotalCheck(
            y,
            Math.round(t.YTD_Total),
            LOU.totalsSourceId,
            "the YTD_Total column as Metro's server sums it for the year",
          ),
          treeSumCheck(y, LOU.rowsSourceId),
          publishedCheck(
            yr,
            y.wages.regular,
            Math.round(dollarsToCents(t.Regular_Rate) / 100),
            1,
            "Regular pay against Metro's figure for the Regular_Rate column, summed on its server",
            LOU.totalsSourceId,
          ),
          publishedCheck(
            yr,
            y.wages.overtime,
            Math.round(dollarsToCents(t.Overtime_Rate) / 100),
            1,
            "Overtime against Metro's figure for the Overtime_Rate column, summed on its server",
            LOU.totalsSourceId,
          ),
          publishedCheck(
            yr,
            Math.round(e.incentive),
            Math.round(dollarsToCents(t.Incentive_Allowance) / 100),
            1,
            "Incentive and allowance pay (part of other pay) against Metro's figure for the Incentive_Allowance column, summed on its server",
            LOU.totalsSourceId,
          ),
          publishedCheck(
            yr,
            e.people,
            entryOf(names, yr) + blanks.length,
            0,
            blanks.length === 0
              ? "People in the file (rows tied together by name on Metro's server) against Metro's count of distinct employee names in the year, on its server"
              : `People in the file (rows tied together by name on Metro's server) against Metro's count of distinct employee names in the year, on its server, plus the ${blanks.length} rows with no name, each counted as one person`,
            blanks.length === 0 ? LOU.namesSourceId : LOU.blankSourceId,
          ),
        );
      }

      // Census: the city government record, and the part of it the file covers (less TARC, Louisville
      // Water and the Airport Authority), which the bands' justifications quote.
      const aspep = aspepFigures(o.repoRoot, LOU.placeId);
      const wf = validateWorkforceFile(
        JSON.parse(readFileSync(`${o.repoRoot}/data/workforce/${LOU.placeId}.json`, "utf8")),
      );
      const ranges = {
        head: new Array<number>(),
        wage: new Array<number>(),
        outPeople: new Array<number>(),
        outShare: new Array<number>(),
        restHead: new Array<number>(),
        restWage: new Array<number>(),
      };
      const censusParks = new Map<number, number>();
      for (const y of years) {
        const yr = y.period.year;
        const a = aspep.get(yr);
        const r = wf.records.find((x) => x.year === yr && x.scope === "city_government");
        if (a === undefined || r === undefined || r.byFunction.kind !== "value") continue;
        const emp = (ks: readonly string[]) => employeesOf(r, ks);
        const pay = (ks: readonly string[]) => marchPayrollOf(r, ks);
        censusParks.set(yr, emp(["parks_recreation"]));
        ranges.head.push(y.headcount / a.employees);
        ranges.wage.push(y.wages.total / a.marchPayroll);
        ranges.outPeople.push(emp(NOT_IN_FILE));
        ranges.outShare.push(pay(NOT_IN_FILE) / a.marchPayroll);
        ranges.restHead.push(y.headcount / (a.employees - emp(NOT_IN_FILE)));
        ranges.restWage.push(y.wages.total / (a.marchPayroll - pay(NOT_IN_FILE)));
        console.log(
          `${yr} ASPEP: headcount ${(y.headcount / a.employees).toFixed(4)} (less TARC, water, airport ${lastOf(ranges.restHead).toFixed(4)}), wages ${(y.wages.total / a.marchPayroll).toFixed(4)} (less those ${lastOf(ranges.restWage).toFixed(4)}); not in file ${f(emp(NOT_IN_FILE))} people, ${((pay(NOT_IN_FILE) / a.marchPayroll) * 100).toFixed(1)}% of March pay; Census parks ${censusParks.get(yr)}, file parks ${entryOf(extra, yr).parks}`,
        );
      }
      // The bands' justifications quote these figures; stop if they stop holding.
      const within = (xs: number[], lo: number, hi: number) => xs.every((x) => x >= lo && x <= hi);
      if (!within(ranges.outPeople, 1_108, 1_154))
        throw new Error(`Not in file: ${ranges.outPeople.join(",")}`);
      if (!within(ranges.outShare, 0.155, 0.17))
        throw new Error(`Share: ${ranges.outShare.join(",")}`);
      if (!within(ranges.restHead, 0.835, 1.015))
        throw new Error(`Less those: ${ranges.restHead.join(",")}`);
      if (!within(ranges.restWage, 9.85, 11.4))
        throw new Error(`Wages less: ${ranges.restWage.join(",")}`);
      if (censusParks.get(2023) !== 1015 || censusParks.get(2024) !== 357)
        throw new Error(`Census parks: ${[...censusParks].join(",")}`);
      const parks = [2023, 2024, 2025].map((yr) => entryOf(extra, yr).parks);
      if (!within(parks, 508, 591)) throw new Error(`File parks: ${parks.join(",")}`);
      const inc = (yr: number) => entryOf(extra, yr).incentive;
      const unl = (yr: number) => entryOf(extra, yr).unlabeled;
      const others = LOU_YEARS.filter((yr) => yr !== 2022);
      if (
        Math.round(inc(2022) / 1e5) !== 225 ||
        Math.round(unl(2022) / 1e5) !== 169 ||
        !within(others.map(inc), 12.65e6, 14.85e6) ||
        !within(others.map(unl), 5.35e6, 5.8e6)
      )
        throw new Error(
          `Incentive and unlabeled pay: ${others.map(inc).join(",")} ${others.map(unl).join(",")}`,
        );
      reconciliation.push(
        ...aspepChecks(years, aspep, LOU_ASPEP_BAND, LOU_WAGE_BAND, "city government"),
      );

      const last = lastOf(years);
      const ly = last.period.year;
      const a25 = aspep.get(ly);
      const e25 = entryOf(extra, ly);
      const lmpd = must(
        last.agencies.find((a) => a.code === "LMPD"),
        "last.agencies.find(…)",
      );
      const police2022 =
        (byYear.get(2022) ?? [])
          .filter((r) => r.department === "Louisville Metro Police Department")
          .reduce((s, r) => s + dollarsToCents(unlabeled(r)), 0) / 100;
      const notes = [
        "Louisville and Jefferson County merged their governments into Louisville/Jefferson County Metro Government, which serves the whole county. Census files the merged government as one municipal government, a city government (its unit is \"Louisville-Jefferson County\", of the municipal type), not as a county, so this file is compared with Census's city government count for Louisville; the county offices on Metro's payroll, such as the County Attorney and the Coroner, are in both.",
        ...(a25 === undefined
          ? []
          : [
              `In March ${ly} Census counted ${f(a25.employees)} employees of Louisville Metro, paid ${millions(a25.marchPayroll)} for the month. The ${f(last.headcount)} people Metro paid regular pay in ${ly} are ${Math.round((last.headcount / a25.employees) * 100)} percent of that: Census's count takes in the Transit Authority of River City, Louisville Water Company and the Louisville Regional Airport Authority, which have payrolls of their own and aren't in the file. The year's wages, ${millions(last.wages.total)}, are ${(last.wages.total / a25.marchPayroll).toFixed(1)} times Census's March payroll.`,
            ]),
        `The file has no date anyone joined or left, so the employees counted are everyone paid regular pay during the calendar year, not those on the payroll on December 31: in ${ly}, ${f(last.peoplePaid)} people were paid anything and ${f(last.headcount)} were paid regular pay. The largest department is the Louisville Metro Police Department, ${f(lmpd.n)} people paid ${millions(lmpd.wages)}.`,
        `Other pay is the file's incentive and allowance pay (${millions1(e25.incentive)} in ${ly}) and what its year-to-date total holds beyond its regular, overtime and incentive columns (${millions1(e25.unlabeled)} on ${f(e25.unlabeledRows)} of ${f(e25.rows)} rows in ${ly}), which the file doesn't label; its Other column is blank on every row. In 2022 both were larger than in any other year: ${millions1(inc(2022))} of incentive pay and ${millions1(unl(2022))} beyond the columns, ${millions1(police2022)} of the latter in the Police Department.`,
        `The file names employees and gives them no ID. We never download the names: Metro's server works out, for each row, the lowest row number among the rows with the same name, and only that number comes back, to tie a person's rows together within a year. A person with rows in more than one department or job title during the year (${f(e25.multi)} extra rows in ${ly}) is counted once, in the one that paid them the most regular pay; two people with the same name in a year count as one. ${blank.size === 2 ? "Two" : f(blank.size)} rows of ${[...new Set([...byYear].filter(([, rs]) => rs.some((r) => blank.has(r.objectId))).map(([y]) => y))].join(" and ")} have no name and count as one person each.`,
        `Rows with nothing paid aren't counted: ${f(e25.unpaid)} in ${ly}, ${f(e25.settlement)} of them titled "Fire Settlement" under Insurance & Risk Management.`,
        'Calendar 2021 writes most departments in an older form ("Louisville Metro Police", "Library", "Finance"); they are shown under the later name where the department is the same. Departments that were reorganized rather than renamed, such as 2021\'s Public Works and Solid Waste Management, keep their own names. In 2022 and 2023 the file calls Emergency Medical Services "Emergency Management Services" and MetroSafe "ES & MetroSafe"; their job titles (EMTs and paramedics, public safety telecommunicators) show which department each is.',
        ...[...LOU_HELD_BACK.values()],
      ];

      const sources: Source[] = [
        {
          id: LOU.itemSourceId,
          name: NAME,
          dataset:
            "The dataset's ArcGIS item (Louisville Metro's open data portal, data.louisvilleky.gov): its description with Human Resources' data dictionary, and its license link",
          url: raw.item.entry.url,
          coversYear: LOU.lastYear,
          retrieved: raw.item.entry.retrieved,
          sha256: raw.item.entry.sha256,
          terms: LOU_TERMS,
        },
        {
          id: LOU.termsSourceId,
          name: "Louisville Metro Government Open Data Platform, Terms Of Use and License",
          dataset:
            "The portal page the dataset's license links (https://louisville-metro-opendata-lojic.hub.arcgis.com/pages/terms-of-use-and-license), read as its ArcGIS Hub page item",
          url: raw.terms.entry.url,
          coversYear: LOU.lastYear,
          retrieved: raw.terms.entry.retrieved,
          sha256: raw.terms.entry.sha256,
          terms: LOU_TERMS,
        },
        {
          id: LOU.rowsSourceId,
          name: NAME,
          dataset: `Every row of the table, calendar ${LOU.firstYear} to ${LOU.lastYear}, without names, in ${raw.pages.length} pages of ${f(LOU.pageSize)} rows by ObjectId (resultOffset 0 to ${f((raw.pages.length - 1) * LOU.pageSize)}; this is the first page's address), with a person key computed on Metro's server: the lowest ObjectId among the rows with the same name. data/raw-manifests/payroll/2148003.json lists each page's SHA-256.`,
          url: firstOf(raw.pages).entry.url,
          coversYear: LOU.lastYear,
          retrieved: lastOf(raw.pages.map((p) => p.entry.retrieved).sort()),
          sha256: null,
          terms: LOU_TERMS,
        },
        {
          id: LOU.totalsSourceId,
          name: NAME,
          dataset: `Rows and pay columns summed by calendar year on Metro's server (outStatistics ${totalsStatistics}, grouped by CalYear)`,
          url: raw.totals.entry.url,
          coversYear: LOU.lastYear,
          retrieved: raw.totals.entry.retrieved,
          sha256: raw.totals.entry.sha256,
          terms: LOU_TERMS,
        },
        {
          id: LOU.namesSourceId,
          name: NAME,
          dataset: `The number of distinct employee names in each calendar year, counted on Metro's server (returnDistinctValues with returnCountOnly, one query a year, ${LOU.firstYear} to ${LOU.lastYear}; this is the last year's address): a count only, no name`,
          url: lastOf(raw.people).entry.url,
          coversYear: LOU.lastYear,
          retrieved: lastOf(raw.people).entry.retrieved,
          sha256: lastOf(raw.people).entry.sha256,
          terms: LOU_TERMS,
        },
        {
          id: LOU.blankSourceId,
          name: NAME,
          dataset:
            "The rows whose name is blank, by ObjectId and calendar year only (no name is returned), with the yearly counts of distinct names (the people source)",
          url: raw.blankNames.entry.url,
          coversYear: LOU.lastYear,
          retrieved: raw.blankNames.entry.retrieved,
          sha256: raw.blankNames.entry.sha256,
          terms: LOU_TERMS,
        },
      ];

      for (const r of reconciliation.filter((c) => c.check.startsWith("aspep")))
        console.log(`${r.check} ${r.year}: ${r.ratio} (${f(r.ours)} / ${f(r.theirs)})`);
      for (const n of notes) console.log(`NOTE: ${n}`);
      return {
        meta: {
          placeId: LOU.placeId,
          name: LOU.name,
          kind: "city",
          publisher: LOU.publisher,
          yearBasis: BASIS,
          definitions: LOU_DEFINITIONS,
          coverage: LOU_COVERAGE,
          gaps: LOU_GAPS,
          aspepBand: LOU_ASPEP_BAND,
          // No full- or part-time field and no appointment type (titles such as "Zoo Crew
          // Leader-Seasonal" are titles, not an appointment type). No date anyone joined or left: the
          // headcount is everyone paid regular pay during the year.
          // Every row has an annual rate, but no full- or part-time field to read salaries by.
          fields: {
            schedule: { kind: "none" },
            temporary: false,
            headcount: { kind: "year" },
            ratesWithoutSchedule: true,
          },
          notes,
        },
        years,
        receipts: () => ({
          headcount: {
            sourceId: LOU.rowsSourceId,
            query: `Louisville Metro KY - Employee Salary Data, queryAnalytic, every row without Employee_Name, with outAnalytics ${PERSON_KEY_ANALYTIC}; people (person_key, or the row itself when the name is blank) in the calendar year whose Regular_Rate sums to more than zero, each counted once`,
          },
          wages: {
            sourceId: LOU.rowsSourceId,
            query:
              "The same rows: YTD_Total as wages, Regular_Rate as regular pay, Overtime_Rate as overtime, and the rest of YTD_Total (Incentive_Allowance and the unlabeled remainder) as other pay",
          },
        }),
        reconciliation,
        sources,
      };
    },
  });
