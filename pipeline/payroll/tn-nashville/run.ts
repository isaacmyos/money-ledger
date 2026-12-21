// Nashville payroll: npx tsx pipeline/payroll/tn-nashville/run.ts [--offline]
// Reads Metro Government Employee Earnings (config.ts) for fiscal 2015 to 2025, less the years held
// back (NSH_HELD_BACK), and writes data/payroll/4752004.json and data/sources/payroll/4752004.json.
// --offline builds from the cached files only and rewrites nothing when nothing changed.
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
  NSH,
  NSH_ASPEP_BAND,
  NSH_COVERAGE,
  NSH_DEFINITIONS,
  NSH_GAPS,
  NSH_HELD_BACK,
  NSH_TERMS,
  NSH_WAGE_BAND,
  NSH_YEARS,
  PERSON_KEY_ANALYTIC,
  SUM_FIELDS,
  totalsStatistics,
} from "./config.ts";
import { fetchNashville, readCount } from "./fetch.ts";
import { readAllRows, toShared, type NshRow } from "./read.ts";
import { arcgisNumberRows, readArcgis } from "../../lib/arcgis.ts";
import { entryOf, firstOf, lastOf } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";
import { runPayrollPlace } from "../lib/place-runner.ts";
import { employeesOf, marchPayrollOf } from "../lib/census-lines.ts";

const BASIS: YearBasis = { kind: "fiscal", startMonth: 7 };
const NAME =
  "Metropolitan Government of Nashville and Davidson County, Metro Government Employee Earnings";
const f = (n: number) => n.toLocaleString("en-US");
const millions = (dollars: number) => `$${f(Math.round(dollars / 1e6))} million`;

type ServerTotals = Map<number, { rows: number } & Record<(typeof SUM_FIELDS)[number], number>>;

/** The server's sums by fiscal year (totals.json). */
export function readTotals(path: string): ServerTotals {
  const d = readArcgis(path, arcgisNumberRows);
  const out: ServerTotals = new Map();
  for (const { attributes: a } of d.features) {
    const y = a.Fiscal_Year;
    if (typeof y !== "number") throw new Error(`${path}: a row with no fiscal year`);
    const sums = Object.fromEntries(SUM_FIELDS.map((k) => [k, a[k] ?? 0])) as Record<
      (typeof SUM_FIELDS)[number],
      number
    >;
    out.set(y, { rows: a.rows ?? 0, ...sums });
  }
  return out;
}

/** Census functions in Nashville's city government whose employees have payrolls of their own. */
const NOT_IN_FILE = ["electric_power", "transit", "hospitals"] as const;
const K12 = ["k12_instruction", "k12_other"] as const;

if (isMain(import.meta))
  await runPayrollPlace({
    place: NSH,
    read: fetchNashville,
    build(raw, o) {
      const count = readCount(raw.count.path);
      const byYear = readAllRows(
        raw.pages.map((p) => p.path),
        count,
      );
      const totals = readTotals(raw.totals.path);
      const people = new Map(raw.people.map((p) => [p.year, readCount(p.path)]));

      // Every year's rows must match the server's count, and the held-back years must still have the
      // problem that holds them back (if Metro fixes the file, publish the year).
      for (const [y, rows] of byYear)
        if (rows.length !== totals.get(y)?.rows)
          throw new Error(
            `Fiscal ${y}: ${rows.length} rows read, the server counts ${totals.get(y)?.rows}`,
          );
      const blankTotals = (byYear.get(2023) ?? []).filter((r) => r.total === null).length;
      if (NSH_HELD_BACK.has(2023) && blankTotals !== 1578)
        throw new Error(
          `Fiscal 2023 now has ${blankTotals} blank totals: look again at NSH_HELD_BACK`,
        );
      const blankUnits = (byYear.get(2024) ?? []).filter((r) => r.unit === null).length;
      if (NSH_HELD_BACK.has(2024) && blankUnits !== 31_499)
        throw new Error(
          `Fiscal 2024 now has ${blankUnits} blank units: look again at NSH_HELD_BACK`,
        );

      const years: YearResult[] = [];
      const mnps = new Map<number, { n: number; wages: number }>();
      for (const year of NSH_YEARS) {
        const rows = byYear.get(year);
        if (rows === undefined) throw new Error(`No rows for fiscal ${year}`);
        const regular = new Map<string, number>();
        for (const r of rows) regular.set(r.person, (regular.get(r.person) ?? 0) + r.regular);
        const shared = toShared(rows, (p) => (regular.get(p) ?? 0) > 0);
        if (shared.totalMismatches > 0)
          throw new Error(
            `Fiscal ${year}: ${shared.totalMismatches} rows whose pay doesn't add up`,
          );
        const period = yearPeriod(BASIS, year);
        const y = aggregateYear({
          period,
          headcountDate: period.periodEnd,
          positions: shared.positions,
          earnings: shared.earnings,
          // A person's rows are parts of their year (one per business unit and job class).
          dedupe: "sum",
          detail: year === NSH_YEARS.at(-1),
        });
        years.push(y);
        const s = y.agencies.find((a) => a.code === "MNPS");
        if (s !== undefined) mnps.set(year, { n: s.n, wages: s.wages });
        console.log(
          `${year}: ${f(rows.length)} rows, ${f(shared.people)} people, ${f(y.headcount)} paid regular pay, ${f(y.peoplePaid)} paid, wages ${millions(y.wages.total)} (regular ${millions(y.wages.regular)}, OT ${millions(y.wages.overtime)}, other ${millions(y.wages.other)}), schools ${f(s?.n ?? 0)}, election workers ${f(y.agencies.find((a) => a.code === "ADM")?.n ?? 0)}, rows per person ${(rows.length / shared.people).toFixed(3)}`,
        );
      }

      const reconciliation: PayrollReconciliation[] = [];
      for (const y of years) {
        const yr = y.period.year;
        const t = entryOf(totals, yr);
        const cents = (x: number) => Math.round(x * 100) / 100;
        reconciliation.push(
          wageSplitCheck(y, NSH.rowsSourceId),
          sourceTotalCheck(
            y,
            Math.round(t.Total_Pay),
            NSH.totalsSourceId,
            "the Total_Pay column as Metro's server sums it for the fiscal year",
          ),
          treeSumCheck(y, NSH.rowsSourceId),
          publishedCheck(
            yr,
            y.wages.regular,
            Math.round(cents(t.Regular_Pay)),
            1,
            "Regular pay against Metro's figure for the Regular_Pay column, summed on its server",
            NSH.totalsSourceId,
          ),
          publishedCheck(
            yr,
            y.wages.overtime,
            Math.round(cents(t.Overtime_Pay)),
            1,
            "Overtime against Metro's figure for the Overtime_Pay column, summed on its server",
            NSH.totalsSourceId,
          ),
          publishedCheck(
            yr,
            y.peoplePaid,
            entryOf(people, yr),
            0,
            "People paid against Metro's count of distinct employee names in the year, on its server",
            NSH.namesSourceId,
          ),
        );
      }

      // Census: the city government record, and the part of it the file covers (less Nashville
      // Electric Service, the Hospital Authority and WeGo transit), which the bands' justifications use.
      const aspep = aspepFigures(o.repoRoot, NSH.placeId);
      const wf = validateWorkforceFile(
        JSON.parse(readFileSync(`${o.repoRoot}/data/workforce/${NSH.placeId}.json`, "utf8")),
      );
      const ranges = {
        head: new Array<number>(),
        wage: new Array<number>(),
        restHead: new Array<number>(),
        restWage: new Array<number>(),
        dept: new Array<number>(),
        school: new Array<number>(),
      };
      for (const y of years) {
        const yr = y.period.year;
        const a = aspep.get(yr);
        const r = wf.records.find((x) => x.year === yr && x.scope === "city_government");
        if (a === undefined || r === undefined || r.byFunction.kind !== "value") continue;
        const emp = (ks: readonly string[]) => employeesOf(r, ks);
        const pay = (ks: readonly string[]) => marchPayrollOf(r, ks);
        const restHead = y.headcount / (a.employees - emp(NOT_IN_FILE));
        const restWage = y.wages.total / (a.marchPayroll - pay(NOT_IN_FILE));
        const s = entryOf(mnps, yr);
        // Schools against Census's elementary and secondary education; the rest against the rest.
        const school = s.wages / pay(K12);
        const dept = (y.wages.total - s.wages) / (a.marchPayroll - pay(NOT_IN_FILE) - pay(K12));
        ranges.head.push(y.headcount / a.employees);
        ranges.wage.push(y.wages.total / a.marchPayroll);
        ranges.restHead.push(restHead);
        ranges.restWage.push(restWage);
        ranges.dept.push(dept);
        ranges.school.push(school);
        console.log(
          `${yr} ASPEP: headcount ${(y.headcount / a.employees).toFixed(4)} (less NES, hospital, transit ${restHead.toFixed(4)}), wages ${(y.wages.total / a.marchPayroll).toFixed(4)} (less those ${restWage.toFixed(4)}; departments ${dept.toFixed(2)}, schools ${school.toFixed(2)}); Census not in file ${f(emp(NOT_IN_FILE))} people, ${((pay(NOT_IN_FILE) / a.marchPayroll) * 100).toFixed(1)}% of March pay; schools ${f(s.n)} vs Census K-12 ${f(emp(K12))}`,
        );
      }
      // The bands' justifications quote these ranges; stop if they stop holding.
      const within = (xs: number[], lo: number, hi: number) => xs.every((x) => x >= lo && x <= hi);
      if (!within(ranges.restHead, 1.11, 1.235))
        throw new Error(`Census less NES etc.: ${ranges.restHead.join(",")}`);
      if (!within(ranges.restWage, 10.4, 11.85))
        throw new Error(`Wages less NES etc.: ${ranges.restWage.join(",")}`);
      if (!within(ranges.dept, 11.4, 12.9))
        throw new Error(`Departments: ${ranges.dept.join(",")}`);
      if (!within(ranges.school, 8.9, 11.15))
        throw new Error(`Schools: ${ranges.school.join(",")}`);
      reconciliation.push(
        ...aspepChecks(years, aspep, NSH_ASPEP_BAND, NSH_WAGE_BAND, "city government"),
      );

      const last = lastOf(years);
      const ly = last.period.year;
      const a25 = aspep.get(ly);
      const s25 = entryOf(mnps, ly);
      const multi = (yr: number) => {
        const rows = entryOf(byYear, yr);
        const n = new Set(rows.map((r: NshRow) => r.person)).size;
        return rows.length - n;
      };
      const early = [2015, 2016, 2017, 2018, 2019].map(multi);
      const notes = [
        ...(a25 === undefined
          ? []
          : [
              `In March ${ly} Census counted ${f(a25.employees)} employees of the Metropolitan Government, the schools included, paid ${millions(a25.marchPayroll)} for the month. The ${f(last.headcount)} people Metro paid regular pay in fiscal ${ly} are ${Math.round((last.headcount / a25.employees) * 100)} percent of that: the file counts everyone paid during the year, while Census's count takes in Nashville Electric Service, the Hospital Authority and WeGo Public Transit, which aren't in the file. The year's wages, ${millions(last.wages.total)}, are ${(last.wages.total / a25.marchPayroll).toFixed(1)} times Census's March payroll.`,
            ]),
        `Metro Nashville Public Schools are on Metro's payroll and in the file: ${f(s25.n)} of the ${f(last.headcount)} people in fiscal ${ly}, paid ${millions(s25.wages)}. Census counts the schools as part of the city government too.`,
        `The file has no date anyone joined or left, so the employees counted are everyone paid regular pay during the fiscal year, not those on the payroll on June 30: in fiscal ${ly}, ${f(last.peoplePaid)} people were paid anything and ${f(last.headcount)} were paid regular pay. Election day and early voting workers (${f(last.agencies.find((a) => a.code === "ADM")?.n ?? 0)} in fiscal ${ly}), substitutes and seasonal staff are among them.`,
        `The file names employees and gives them no ID. We never download the names: Metro's server works out, for each row, the lowest row number among the rows with the same name, and only that number comes back, to tie a person's rows together within a year. Until fiscal 2019 the file has one row a person; from fiscal 2020 a person paid in more than one business unit or job class during the year has a row for each (${f(multi(ly))} extra rows in fiscal ${ly}), and is counted once, in the unit and job class that paid them the most regular pay. Two people with the same name in a year count as one; before fiscal 2020, when rows and people should match, ${f(Math.min(...early))} to ${f(Math.max(...early))} rows a year share a name with another.`,
        "Agencies are the departments whose code begins each business unit's name (POL for the Police Department, MNPS for the schools); divisions are the business units within them. The file writes only the codes, so the names are Metro's department names as its Human Resources department writes them. Public Works (to fiscal 2022) and the Nashville Department of Transportation and Multimodal Infrastructure (from fiscal 2023), and the Waste Management division of Water Services (fiscal 2022) and Nashville Waste Services (from fiscal 2025), are shown as the file codes them, separately.",
        ...[...NSH_HELD_BACK.values()],
        "The Department of Finance says the data come from Oracle R12, the system behind Metro's audited financial statements, and are updated once a year at the end of a fiscal year. It describes the business unit as the employee's home business unit as of the date the data were generated.",
      ];

      const sources: Source[] = [
        {
          id: NSH.itemSourceId,
          name: NAME,
          dataset:
            "The dataset's ArcGIS item (data.nashville.gov): its description, license and the link to the Department of Finance's metadata document",
          url: raw.item.entry.url,
          coversYear: NSH.lastYear,
          retrieved: raw.item.entry.retrieved,
          sha256: raw.item.entry.sha256,
          terms: NSH_TERMS,
        },
        {
          id: NSH.metadataSourceId,
          name: NAME,
          dataset:
            "Metro Government Employee Earnings Metadata (Department of Finance, version 2.0, last updated June 13, 2023): what the data hold, where they come from and what each column means",
          url: raw.metadata.entry.url,
          coversYear: NSH.lastYear,
          retrieved: raw.metadata.entry.retrieved,
          sha256: raw.metadata.entry.sha256,
          terms: NSH_TERMS,
        },
        {
          id: NSH.rowsSourceId,
          name: NAME,
          dataset: `Every row of the table, fiscal ${NSH.firstYear} to ${NSH.lastYear}, without names, in ${raw.pages.length} pages of ${f(NSH.pageSize)} rows by OBJECTID (resultOffset 0 to ${f((raw.pages.length - 1) * NSH.pageSize)}; this is the first page's address), with a person key computed on Metro's server: the lowest OBJECTID among the rows with the same name. data/raw-manifests/payroll/4752004.json lists each page's SHA-256.`,
          url: firstOf(raw.pages).entry.url,
          coversYear: NSH.lastYear,
          retrieved: lastOf(raw.pages.map((p) => p.entry.retrieved).sort()),
          sha256: null,
          terms: NSH_TERMS,
        },
        {
          id: NSH.totalsSourceId,
          name: NAME,
          dataset: `Rows and pay columns summed by fiscal year on Metro's server (outStatistics ${totalsStatistics}, grouped by Fiscal_Year)`,
          url: raw.totals.entry.url,
          coversYear: NSH.lastYear,
          retrieved: raw.totals.entry.retrieved,
          sha256: raw.totals.entry.sha256,
          terms: NSH_TERMS,
        },
        {
          id: NSH.namesSourceId,
          name: NAME,
          dataset: `The number of distinct employee names in each fiscal year, counted on Metro's server (returnDistinctValues with returnCountOnly, one query a year, ${NSH.firstYear} to ${NSH.lastYear}; this is the last year's address): a count only, no name`,
          url: lastOf(raw.people).entry.url,
          coversYear: NSH.lastYear,
          retrieved: lastOf(raw.people).entry.retrieved,
          sha256: lastOf(raw.people).entry.sha256,
          terms: NSH_TERMS,
        },
      ];

      for (const r of reconciliation.filter((c) => c.check.startsWith("aspep")))
        console.log(`${r.check} ${r.year}: ${r.ratio} (${f(r.ours)} / ${f(r.theirs)})`);
      for (const n of notes) console.log(`NOTE: ${n}`);
      return {
        meta: {
          placeId: NSH.placeId,
          name: NSH.name,
          kind: "city",
          publisher: NSH.publisher,
          yearBasis: BASIS,
          definitions: NSH_DEFINITIONS,
          coverage: NSH_COVERAGE,
          gaps: NSH_GAPS,
          aspepBand: NSH_ASPEP_BAND,
          // No full- or part-time field and no appointment type (a job class named
          // "Seasonal/Part-time/Temporary" is a title, not an appointment type). No date anyone joined
          // or left: the headcount is everyone paid regular pay during the year.
          fields: { schedule: { kind: "none" }, temporary: false, headcount: { kind: "year" } },
          notes,
        },
        years,
        receipts: () => ({
          headcount: {
            sourceId: NSH.rowsSourceId,
            query: `Metro Government Employee Earnings, queryAnalytic, every row without Employee_Name, with outAnalytics ${PERSON_KEY_ANALYTIC}; people (person_key) in the fiscal year whose Regular_Pay sums to more than zero, each counted once`,
          },
          wages: {
            sourceId: NSH.rowsSourceId,
            query:
              "The same rows: Regular_Pay as regular pay, Overtime_Pay as overtime, and Supplemental_Pay, Longevity, Bonuses, Payouts and Other_Pay as other pay; they equal Total_Pay on every row",
          },
        }),
        reconciliation,
        sources,
      };
    },
  });
