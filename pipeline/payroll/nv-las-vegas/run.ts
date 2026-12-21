// Las Vegas payroll: npx tsx pipeline/payroll/nv-las-vegas/run.ts [--offline]
// Reads the City of Las Vegas's Employee Compensation (config.ts) for the calendar years 2016 to
// 2025 and writes data/payroll/3240000.json and data/sources/payroll/3240000.json. --offline
// builds from the cached files only and rewrites nothing when nothing changed.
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
  HOURLY_WORK_GROUP,
  LV,
  LV_ASPEP_BAND,
  LV_COVERAGE,
  LV_DEFINITIONS,
  LV_GAPS,
  LV_TERMS,
  LV_WAGE_BAND,
  LV_YEARS,
  PERSON_KEY_ANALYTIC,
  SUM_FIELDS,
  totalsStatistics,
} from "./config.ts";
import { fetchLasVegas, readCount } from "./fetch.ts";
import { readAllRows, toShared, yearOf, type LvRow } from "./read.ts";
import { arcgisNumberRows, readArcgis } from "../../lib/arcgis.ts";
import { dollarsToCents } from "../../lib/money.ts";
import { entryOf, firstOf, lastOf } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";
import { runPayrollPlace } from "../lib/place-runner.ts";

const BASIS: YearBasis = { kind: "calendar" };
const NAME = "City of Las Vegas, Employee Compensation";
const f = (n: number) => n.toLocaleString("en-US");
const millions = (dollars: number) => `$${f(Math.round(dollars / 1e6))} million`;

type Sums = Record<(typeof SUM_FIELDS)[number], number>;
type ServerTotals = Map<number | null, { rows: number; firstId: number; lastId: number } & Sums>;

/** The server's sums by Year_Ending (totals.json); the placeholder's date gives the key null. */
export function readTotals(path: string): ServerTotals {
  const d = readArcgis(path, arcgisNumberRows);
  const out: ServerTotals = new Map();
  for (const { attributes: a } of d.features) {
    const y = yearOf(a.Year_Ending, path);
    const sums = Object.fromEntries(SUM_FIELDS.map((k) => [k, a[k] ?? 0])) as Sums;
    out.set(y, { rows: a.rows ?? 0, firstId: a.first_id ?? 0, lastId: a.last_id ?? 0, ...sums });
  }
  return out;
}

if (isMain(import.meta))
  await runPayrollPlace({
    place: LV,
    read: fetchLasVegas,
    build(raw, o) {
      const count = readCount(raw.count.path);
      const { byYear, placeholders } = readAllRows(
        raw.pages.map((p) => p.path),
        count,
      );
      const totals = readTotals(raw.totals.path);
      const names = new Map(raw.people.map((p) => [p.year, readCount(p.path)]));

      // One copy of each year (the City's checkbook table on this host holds many): each year is one
      // unbroken run of ObjectIds, the server's row count, and as many person keys as distinct names;
      // no row repeats another in everything but its ObjectId. One placeholder row, and no other year.
      if (placeholders.length !== 1 || totals.get(null)?.rows !== 1)
        throw new Error(`${placeholders.length} placeholder rows: look again at read.ts`);
      if ([...byYear.keys()].sort().join() !== LV_YEARS.join())
        throw new Error(`Years in the table: ${[...byYear.keys()].sort().join(", ")}`);
      for (const [y, rows] of byYear) {
        const t = totals.get(y);
        if (t === undefined || rows.length !== t.rows)
          throw new Error(`${y}: ${rows.length} rows read, the server counts ${t?.rows}`);
        // One load: a run of ObjectIds with at most two missing (rows deleted after loading: two in
        // 2016 and 2019, one in 2023), which no other year's run overlaps.
        if (t.lastId - t.firstId + 1 - t.rows > 2)
          throw new Error(
            `${y}: the rows are not one run of ObjectIds (${t.firstId} to ${t.lastId})`,
          );
        for (const [y2, t2] of totals)
          if (y2 !== y && t2.firstId <= t.lastId && t2.lastId >= t.firstId)
            throw new Error(`${y} and ${y2}: their ObjectId runs overlap`);
        const keys = new Set(rows.map((r) => r.person));
        if (keys.size !== names.get(y))
          throw new Error(`${y}: ${keys.size} person keys, ${names.get(y)} distinct names`);
        const sig = new Set(
          rows.map((r: LvRow) => {
            const { objectId: _o, ...rest } = r;
            return JSON.stringify(rest);
          }),
        );
        if (sig.size !== rows.length)
          throw new Error(`${y}: ${rows.length - sig.size} repeated rows`);
        if (
          Math.abs(
            dollarsToCents(rows.reduce((s, r) => s + r.gross, 0)) - dollarsToCents(t.Gross_Wages),
          ) > 1
        )
          throw new Error(`${y}: Gross_Wages read differ from the server's sum`);
      }

      const years: YearResult[] = [];
      const extra = new Map<
        number,
        {
          hourly: number;
          salaried: number;
          retirement: number;
          erPaid: number;
          multi: number;
        }
      >();
      for (const year of LV_YEARS) {
        const rows = entryOf(byYear, year);
        const base = new Map<string, number>();
        for (const r of rows) base.set(r.person, (base.get(r.person) ?? 0) + r.base);
        const shared = toShared(rows, (p) => (base.get(p) ?? 0) > 0);
        if (shared.grossMismatches > 0)
          throw new Error(`${year}: ${shared.grossMismatches} rows whose pay doesn't add up`);
        const period = yearPeriod(BASIS, year);
        const y = aggregateYear({
          period,
          headcountDate: period.periodEnd,
          positions: shared.positions,
          earnings: shared.earnings,
          // A person's rows are parts of their year (one per organization and job).
          dedupe: "sum",
          detail: year === LV_YEARS.at(-1),
        });
        years.push(y);
        // People paid base pay, by the work group of the row that paid them the most base pay.
        const counted = new Map<string, LvRow>();
        for (const r of rows) {
          if ((base.get(r.person) ?? 0) <= 0) continue;
          const prev = counted.get(r.person);
          if (prev === undefined || r.base > prev.base) counted.set(r.person, r);
        }
        const hourly = [...counted.values()].filter(
          (r) => r.workGroup === HOURLY_WORK_GROUP,
        ).length;
        extra.set(year, {
          hourly,
          salaried: counted.size - hourly,
          retirement: rows.reduce((s, r) => s + r.pers, 0),
          erPaid: rows.reduce((s, r) => s + r.erPaid, 0),
          multi: rows.length - shared.people,
        });
        console.log(
          `${year}: ${f(rows.length)} rows, ${f(shared.people)} people, ${f(y.headcount)} paid base pay (${f(hourly)} hourly), ${f(y.peoplePaid)} paid, wages ${millions(y.wages.total)} (regular ${millions(y.wages.regular)}, OT ${millions(y.wages.overtime)}, other ${millions(y.wages.other)}), median ${f(y.medianWagesPaid)}, agencies ${y.agencies.length}`,
        );
      }

      const reconciliation: PayrollReconciliation[] = [];
      for (const y of years) {
        const yr = y.period.year;
        const t = entryOf(totals, yr);
        const other = t.Longevity_Pay + t.Other + t.Seperation_Pay + t.Annual_Buybacks;
        reconciliation.push(
          wageSplitCheck(y, LV.rowsSourceId),
          sourceTotalCheck(
            y,
            Math.round(t.Gross_Wages),
            LV.totalsSourceId,
            "the Gross_Wages column as the City's server sums it for the year",
          ),
          treeSumCheck(y, LV.rowsSourceId),
          publishedCheck(
            yr,
            y.wages.regular,
            Math.round(t.Base_Salary),
            1,
            "Regular pay against the City's server sum of the Base_Salary column",
            LV.totalsSourceId,
          ),
          publishedCheck(
            yr,
            y.wages.overtime,
            Math.round(t.Overtime),
            1,
            "Overtime against the City's server sum of the Overtime column",
            LV.totalsSourceId,
          ),
          publishedCheck(
            yr,
            y.wages.other,
            Math.round(other),
            2,
            "Other pay against the City's server sums of the Longevity_Pay, Other, Seperation_Pay and Annual_Buybacks columns",
            LV.totalsSourceId,
          ),
          publishedCheck(
            yr,
            new Set(entryOf(byYear, yr).map((r) => r.person)).size,
            entryOf(names, yr),
            0,
            "People in the year against the City's count of distinct employee names in it, on its server",
            LV.namesSourceId,
          ),
        );
      }

      // Census: the city government record. The bands' justifications quote the ranges below.
      const aspep = aspepFigures(o.repoRoot, LV.placeId);
      const wf = validateWorkforceFile(
        JSON.parse(readFileSync(`${o.repoRoot}/data/workforce/${LV.placeId}.json`, "utf8")),
      );
      const ranges = {
        head: new Array<number>(),
        wage: new Array<number>(),
        pt: new Array<number>(),
        ft: new Array<number>(),
        regularOvertime: new Array<number>(),
        otherPay: new Array<number>(),
      };
      for (const y of years) {
        const yr = y.period.year;
        const a = aspep.get(yr);
        const r = wf.records.find((x) => x.year === yr && x.scope === "city_government");
        if (a === undefined || r === undefined) continue;
        const ft = r.totals.fullTimeEmployees;
        const pt = r.totals.partTimeEmployees;
        if (ft.kind !== "value" || pt.kind !== "value")
          throw new Error(`${yr}: no full/part split`);
        const e = entryOf(extra, yr);
        ranges.head.push(y.headcount / a.employees);
        ranges.wage.push(y.wages.total / a.marchPayroll);
        ranges.pt.push(e.hourly / pt.amount);
        ranges.ft.push(e.salaried / ft.amount);
        ranges.regularOvertime.push((y.wages.regular + y.wages.overtime) / a.marchPayroll);
        ranges.otherPay.push(y.wages.other / a.marchPayroll);
        console.log(
          `${yr} ASPEP: headcount ${(y.headcount / a.employees).toFixed(4)}, wages ${(y.wages.total / a.marchPayroll).toFixed(4)}; hourly ${f(e.hourly)} / Census part-time ${f(pt.amount)} = ${(e.hourly / pt.amount).toFixed(2)}; salaried ${f(e.salaried)} / full-time ${f(ft.amount)} = ${(e.salaried / ft.amount).toFixed(3)}; base and overtime ${((y.wages.regular + y.wages.overtime) / a.marchPayroll).toFixed(2)} and other pay ${(y.wages.other / a.marchPayroll).toFixed(2)} times March; retirement ${millions(e.retirement)}, ER_Paid ${millions(e.erPaid)}`,
        );
      }
      const within = (xs: number[], lo: number, hi: number) => xs.every((x) => x >= lo && x <= hi);
      console.log(JSON.stringify(ranges));
      if (!within(ranges.pt, 1.45, 2.5))
        throw new Error(`Hourly / part-time: ${ranges.pt.join(",")}`);
      if (!within(ranges.ft, 1.03, 1.15))
        throw new Error(`Salaried / full-time: ${ranges.ft.join(",")}`);
      if (!within(ranges.regularOvertime, 11.2, 11.75))
        throw new Error(`Base and overtime / March: ${ranges.regularOvertime.join(",")}`);
      if (!within(ranges.otherPay, 0.9, 1.55))
        throw new Error(`Other pay / March: ${ranges.otherPay.join(",")}`);
      reconciliation.push(
        ...aspepChecks(years, aspep, LV_ASPEP_BAND, LV_WAGE_BAND, "city government"),
      );

      const last = lastOf(years);
      const ly = last.period.year;
      const a25 = aspep.get(ly);
      const e25 = entryOf(extra, ly);
      const multis = LV_YEARS.map((y) => entryOf(extra, y).multi);
      const lr = wf.records.find((x) => x.year === ly && x.scope === "city_government");
      const policeCensus =
        lr?.byFunction.kind === "value"
          ? lr.byFunction.lines.police_officers.ft + lr.byFunction.lines.police_officers.pt
          : 0;
      // The City Marshals (DPS - City Marshals) are the file's police; Census's count should match.
      const marshals = entryOf(byYear, ly).filter(
        (r) => r.organization === "DPS - City Marshals",
      ).length;
      if (Math.abs(marshals - policeCensus) > 25)
        throw new Error(
          `City Marshals ${marshals} against Census's police officers ${policeCensus}`,
        );
      const notes = [
        ...(a25 === undefined
          ? []
          : [
              `In March ${ly} Census counted ${f(a25.employees)} employees of the City of Las Vegas, paid ${millions(a25.marchPayroll)} for the month. The ${f(last.headcount)} people the City paid base pay in ${ly} are ${Math.round((last.headcount / a25.employees) * 100)} percent of that, because the file counts everyone paid during the year: ${f(e25.hourly)} of them are in the hourly work group, many of them seasonal or part-time. The year's wages, ${millions(last.wages.total)}, are ${(last.wages.total / a25.marchPayroll).toFixed(1)} times Census's March payroll.`,
            ]),
        `The Las Vegas Metropolitan Police Department isn't in the file: it serves the City and Clark County under the elected Sheriff and has its own payroll. Census leaves it out of the City's employees too: its ${f(policeCensus)} police officers for the City in March ${ly} are about the number of City Marshals in the file.`,
        `The file has no date anyone joined or left, so the employees counted are everyone paid base pay during the calendar year, not those on the payroll on December 31: in ${ly}, ${f(last.peoplePaid)} people were paid anything and ${f(last.headcount)} were paid base pay.`,
        `The file names employees and gives them no ID. We never download the names: the City's server works out, for each row, the lowest row number among the year's rows with the same name, and only that number comes back, to tie a person's rows together within a year. Nearly everyone has one row a year; at most ${f(Math.max(...multis))} people a year have two, in different organizations or jobs, and are counted once. Two people with the same name in a year would count as one.`,
        "The City's checkbook table on the same server holds many copies of the checkbook, so this table was checked for repeats: each year is one load, a run of row numbers that no other year's overlaps, with as many distinct names on the City's server as the people its rows are tied to here, and no row repeating another. Every run checks this again.",
        `Agencies are the departments whose code begins each organization's name (FR for Fire and Rescue, DPS for Public Safety); divisions are the organizations within them. In 2022 the City reorganized its departments and the file's codes follow: Operations and Maintenance (OM), Parks and Recreation (PR), the Office of Cultural Affairs (OA), Planning (PD), Building and Safety (BS) and Community Services (CS) give way to Public Works, Parks, Recreation and Cultural Affairs, Community Development and Neighborhood Services, so earlier years list the departments of their day. In 2021 the file writes most organization names with leading spaces, which are trimmed.`,
        `The work group stands in for the schedule: the hourly work group (${HOURLY_WORK_GROUP}) is shown as paid by the hour, every other work group (bargaining units such as CEA, POA and FIRE56, and the appointed, executive and elected groups) as salaried. In 2023 the file writes the fire work groups as one, FIRE, and has no SCEA or PTAB group; the hourly group is written as in every other year.`,
        `The file also lists the City's retirement contributions to the Public Employees' Retirement System of Nevada (${millions(e25.retirement)} in ${ly}) and a column labeled "ER Paid" (${millions(e25.erPaid)}). Neither is part of gross wages, and the site leaves both out.`,
        "The table holds one more row, dated January 1, 2026, with a dash for its organization, job and work group and no pay: a placeholder, left out.",
      ];

      const sources: Source[] = [
        {
          id: LV.itemSourceId,
          name: NAME,
          dataset:
            "The dataset's ArcGIS item (the City's open data site): its description and the City's disclaimer",
          url: raw.item.entry.url,
          coversYear: LV.lastYear,
          retrieved: raw.item.entry.retrieved,
          sha256: raw.item.entry.sha256,
          terms: LV_TERMS,
        },
        {
          id: LV.rowsSourceId,
          name: NAME,
          dataset: `Every row of the table, the years ending December 31, ${LV.firstYear} to December 31, ${LV.lastYear}, without names, in ${raw.pages.length} pages of ${f(LV.pageSize)} rows by ObjectId (resultOffset 0 to ${f((raw.pages.length - 1) * LV.pageSize)}; this is the first page's address), with a person key computed on the City's server: the lowest ObjectId among the year's rows with the same name. data/raw-manifests/payroll/3240000.json lists each page's SHA-256.`,
          url: firstOf(raw.pages).entry.url,
          coversYear: LV.lastYear,
          retrieved: lastOf(raw.pages.map((p) => p.entry.retrieved).sort()),
          sha256: null,
          terms: LV_TERMS,
        },
        {
          id: LV.totalsSourceId,
          name: NAME,
          dataset: `Rows, their ObjectId span and every pay column summed by year on the City's server (outStatistics ${totalsStatistics}, grouped by Year_Ending)`,
          url: raw.totals.entry.url,
          coversYear: LV.lastYear,
          retrieved: raw.totals.entry.retrieved,
          sha256: raw.totals.entry.sha256,
          terms: LV_TERMS,
        },
        {
          id: LV.namesSourceId,
          name: NAME,
          dataset: `The number of distinct employee names in each year, counted on the City's server (returnDistinctValues with returnCountOnly, one query a year, ${LV.firstYear} to ${LV.lastYear}; this is the last year's address): a count only, no name`,
          url: lastOf(raw.people).entry.url,
          coversYear: LV.lastYear,
          retrieved: lastOf(raw.people).entry.retrieved,
          sha256: lastOf(raw.people).entry.sha256,
          terms: LV_TERMS,
        },
      ];

      for (const r of reconciliation.filter((c) => c.check.startsWith("aspep")))
        console.log(`${r.check} ${r.year}: ${r.ratio} (${f(r.ours)} / ${f(r.theirs)})`);
      for (const n of notes) console.log(`NOTE: ${n}`);
      return {
        meta: {
          placeId: LV.placeId,
          name: LV.name,
          kind: "city",
          publisher: LV.publisher,
          yearBasis: BASIS,
          definitions: LV_DEFINITIONS,
          coverage: LV_COVERAGE,
          gaps: LV_GAPS,
          aspepBand: LV_ASPEP_BAND,
          // No full- or part-time field: the work group stands in. No appointment type (a job titled
          // "Seasonal" is a title). No date anyone joined or left: the headcount is everyone paid base
          // pay during the year.
          fields: {
            schedule: {
              kind: "proxy",
              from: "the work group: the hourly work group (HRLY) or a salaried one (bargaining units such as CEA, POA and FIRE56, appointed, executive, elected)",
              labels: {
                fullTime: "Salaried work groups",
                partTime: null,
                other: "Hourly work group",
              },
            },
            temporary: false,
            headcount: { kind: "year" },
          },
          notes,
        },
        years,
        receipts: () => ({
          headcount: {
            sourceId: LV.rowsSourceId,
            query: `Employee Compensation, queryAnalytic, every row without Person_Name, with outAnalytics ${PERSON_KEY_ANALYTIC}; people (person_key) in the year whose Base_Salary sums to more than zero, each counted once`,
          },
          wages: {
            sourceId: LV.rowsSourceId,
            query:
              "The same rows: Base_Salary as regular pay, Overtime as overtime, and Longevity_Pay, Other, Seperation_Pay and Annual_Buybacks as other pay; they equal Gross_Wages on every row. PERS_Contributions and ER_Paid are left out.",
          },
        }),
        reconciliation,
        sources,
      };
    },
  });
