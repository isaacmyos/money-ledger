// Boston payroll: npx tsx pipeline/payroll/ma-boston/run.ts [--offline]
// Reads the City of Boston's Employee Earnings Report (config.ts) for calendar 2011 to 2025 and
// writes data/payroll/2507000.json and data/sources/payroll/2507000.json. --offline builds from the
// cached files only and rewrites nothing when nothing changed.
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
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
  BOS,
  BOS_ASPEP_BAND,
  BOS_COVERAGE,
  BOS_DEFINITIONS,
  BOS_FILE_CHECK,
  BOS_GAPS,
  BOS_TERMS,
  BOS_WAGE_BAND,
  BPS_AGENCY,
  fileUrl,
  resourceOf,
  rowsQuery,
  totalsQuery,
} from "./config.ts";
import { fetchBoston } from "./fetch.ts";
import { bosYearRows, readBosFile, type BosYearFile, type BosYearRows } from "./read.ts";
import { z } from "zod";
import { readJson } from "../../../shared/read-json.ts";
import { entryOf, firstOf, itemAt, lastOf, must } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";
import { runPayrollPlace } from "../lib/place-runner.ts";

const BASIS: YearBasis = { kind: "calendar" };

/** The portal's own counts by year (totals.json). */
export function readBosTotals(
  path: string,
): Map<number, { rows: number; named: number; names: number }> {
  const json = readJson(
    path,
    z.object({
      success: z.boolean(),
      result: z.object({
        records: z.array(
          z.object({ year: z.number(), rows: z.number(), named: z.number(), names: z.number() }),
        ),
      }),
    }),
  );
  if (!json.success) throw new Error("The totals query failed");
  return new Map(
    json.result.records.map((r) => [r.year, { rows: r.rows, named: r.named, names: r.names }]),
  );
}

const f = (n: number) => Math.round(n).toLocaleString("en-US");
const usd = (n: number) => `$${f(n)}`;
const millions = (n: number) => `$${f(n / 1e6)} million`;
const list = (xs: string[]) =>
  xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;

if (isMain(import.meta))
  await runPayrollPlace({
    place: BOS,
    read: fetchBoston,
    pageSourceId: BOS.pageSourceId,
    build(raw, o) {
      const totals = readBosTotals(raw.totals.path);
      const files: BosYearFile[] = [];
      for (const r of raw.years) {
        const file = readBosFile(r.path, r.year);
        const portal = totals.get(r.year);
        // The datastore answers at most 32,000 rows a query: the answer must hold every row.
        if (portal === undefined || portal.rows !== file.answered)
          throw new Error(
            `${r.year}: ${file.answered} rows answered, the portal counts ${portal?.rows ?? "none"}`,
          );
        files.push(file);
      }

      const years: YearResult[] = [];
      const meta = new Map<number, Omit<BosYearRows, "positions" | "earnings">>();
      for (const file of files) {
        const y = file.year;
        const period = yearPeriod(BASIS, y);
        const rows = bosYearRows(file);
        const res = aggregateYear({
          period,
          headcountDate: period.periodEnd,
          positions: rows.positions,
          earnings: rows.earnings,
          // Each row is one department and title's pay for the year; a person's rows add up.
          dedupe: "sum",
          detail: y === BOS.lastYear,
        });
        meta.set(y, { multiRow: rows.multiRow, paidOnlyOther: rows.paidOnlyOther });
        years.push(res);
        console.log(
          `${y}: ${file.rows.length} rows, ${res.headcount} held a position, ${res.peoplePaid} paid, wages $${(res.wages.total / 1e6).toFixed(1)}M (OT $${(res.wages.overtime / 1e6).toFixed(1)}M, other $${(res.wages.other / 1e6).toFixed(1)}M), median paid $${res.medianWagesPaid}, ${rows.paidOnlyOther} paid only other pay, ${rows.multiRow} with two rows or more, ${file.offRows} totals off by $${(file.offCents / 100).toFixed(2)}, ${file.negatives} negatives`,
        );
      }

      const reconciliation: PayrollReconciliation[] = [];
      for (const [i, y] of years.entries()) {
        const yr = y.period.year;
        const file = itemAt(files, i);
        const check = BOS_FILE_CHECK[yr];
        if (check === undefined) throw new Error(`${yr}: no file check recorded`);
        reconciliation.push(
          wageSplitCheck(y, BOS.sourceId(yr)),
          sourceTotalCheck(
            y,
            Math.round(file.totalCents / 100),
            BOS.sourceId(yr),
            "the file's total earnings column, as written",
          ),
          treeSumCheck(y, BOS.sourceId(yr)),
          publishedCheck(
            yr,
            file.rows.length + file.headerRows,
            check.rows,
            0,
            `Rows in the City's published file for ${yr}${file.headerRows > 0 ? ", counting its repeated header lines" : ""}, against the rows read from the portal's table`,
            BOS.fileSourceId(yr),
          ),
          publishedCheck(
            yr,
            y.wages.total,
            Math.round(check.totalCents / 100),
            1,
            `The City's published file for ${yr}, its total earnings column summed, against total wages`,
            BOS.fileSourceId(yr),
          ),
        );
      }
      const aspep = aspepFigures(o.repoRoot, BOS.placeId);
      reconciliation.push(
        ...aspepChecks(years, aspep, BOS_ASPEP_BAND, BOS_WAGE_BAND, "city government"),
      );

      // ---- Notes, measured from the files ----
      const last = lastOf(years);
      const ly = last.period.year;
      const lm = entryOf(meta, ly);
      const lastFile = lastOf(files);
      const detail = must(last.detail, "last.detail");
      const portal = entryOf(totals, ly);
      const bps = must(
        detail.agencies.find((a) => a.name === BPS_AGENCY),
        "detail.agencies.find(…)",
      );
      const bpsUnits = new Set(
        lastFile.rows.filter((r) => r.side === "schools").map((r) => r.department),
      );
      const cityDepartments = new Set(
        lastFile.rows.filter((r) => r.side === "city").map((r) => r.department),
      );
      const head = reconciliation.filter((r) => r.check === "aspep_headcount");
      const wageRatios = reconciliation
        .filter((r) => r.check === "aspep_payroll")
        .map((r) => must(r.ratio, "r.ratio"));
      const ratios = head.map((r) => must(r.ratio, "r.ratio"));
      const off = files.filter((x) => x.offRows > 0);
      const onlyOther = [...meta.entries()].sort((a, b) => b[1].paidOnlyOther - a[1].paidOnlyOther);
      const police = detail.agencies.find((a) => a.name === "Boston Police Department");
      const otherShare = (y: YearResult) => y.wages.other / y.wages.total;
      const detailCents = lastFile.rows.reduce((s, r) => s + r.pay.detail, 0);
      const retroCents = lastFile.rows.reduce((s, r) => s + r.pay.retro, 0);
      const quinnCents = lastFile.rows.reduce((s, r) => s + r.pay.quinn, 0);
      const firstAspep = Math.min(...head.map((r) => r.year));

      const notes = [
        `The file gives each person's pay for the whole year and has no active flag or end date, so the headcount is everyone who held a position during the year: everyone paid regular or injured pay in it. Of the ${f(last.peoplePaid)} people paid in ${ly}, ${f(last.headcount)} were; the other ${f(lm.paidOnlyOther)} were paid only back pay, buybacks or other pay, mostly people who had left. That number rises in years when new contracts pay retroactive raises to former employees too (${f(firstOf(onlyOther)[1].paidOnlyOther)} in ${firstOf(onlyOther)[0]}, ${f(itemAt(onlyOther, 1)[1].paidOnlyOther)} in ${itemAt(onlyOther, 1)[0]}). Their pay is in the year's wages either way.`,
        `The file has no employee ID: a person's rows are tied together by name within a year. That is done on the City's portal, and only a row number comes back; no name is read or stored. Two employees with the same name are counted as one: the ${ly} file has ${f(portal.rows)} rows and ${f(portal.names)} distinct names, and ${f(lm.multiRow)} names have two rows or more, which may be one person with two jobs or two people. A person paid in two departments is counted once, in the one that paid them the most regular pay, with all their pay.`,
        `The file lists each Boston Public Schools school and central office as a department of its own, and from 2011 to 2013 lists them all as one department, "Boston Public Schools". They are put together here as one agency, ${BPS_AGENCY} (${f(bps.n)} people in ${ly}), with each school or office as a division: ${f(bpsUnits.size)} in ${ly}. Which departments are the schools' is decided from their names and job titles (teachers, paraprofessionals, bus monitors, cafeteria and custodial staff, school police), since the file doesn't say. Every other department, ${f(cityDepartments.size)} in ${ly}, is an agency of its own.`,
        `Departments and titles are written as the file writes them each year, so a department the City renamed (the Elderly Commission became Age Strong in 2019; most schools and offices lost their "BPS" prefix in 2023) appears under each name in the years it was used.`,
        `Pay follows the City's Payroll Categories. Regular pay is the file's regular and injured columns. Overtime is its overtime column. Other pay is everything else: retroactive pay (${millions(retroCents / 100)} in ${ly}), police paid details (${millions(detailCents / 100)}), the police education incentive under the Quinn Bill (${millions(quinnCents / 100)}) and the file's other column, which also holds uniform, mileage and tool allowances the City pays through the payroll. Other pay was ${Math.round(otherShare(last) * 100)} percent of ${ly}'s wages${police === undefined ? "" : `; the Police Department's ${f(police.n)} people were paid ${millions(police.wages)}, ${millions(police.overtime)} of it overtime`}.`,
        off.length === 0
          ? "Each row's total earnings equal the sum of its pay columns."
          : `In a few rows the file's total earnings aren't the sum of its pay columns: ${list(off.map((x) => `${x.offRows} ${x.offRows === 1 ? "row" : "rows"} in ${x.year} (${x.offCents < 0 ? "minus " : ""}${usd(Math.abs(x.offCents) / 100)})`))}. The City's total stands and the difference is counted as other pay, so each year's wages equal the file's own total.`,
        `The portal's tables were checked against the City's published files, read once and not kept: every year has the same rows and the same total. 2018's file repeats its header line twice in the middle and 2021's table ends with six empty rows; both are left out. Negative amounts are corrections and are counted as written (${f(lastFile.negatives)} rows in ${ly}).`,
        `Census counts the Boston Public Schools as part of the City's government, and their staff are on the City's payroll and in this file, so the comparison covers the same government. People who held a position during the year run from ${Math.min(...ratios).toFixed(2)} to ${Math.max(...ratios).toFixed(2)} times Census's March count in ${firstAspep} to ${ly}: the file adds people who left during the year and seasonal and summer workers (lifeguards, summer youth and golf workers) whom a March pay period doesn't hold. Census's March 2024 count stands out: ${f(aspep.get(2024)?.employees ?? 0)}, up from ${f(aspep.get(2023)?.employees ?? 0)} in 2023 and down to ${f(aspep.get(2025)?.employees ?? 0)} in 2025, which the file doesn't show. The year's wages run from ${Math.min(...wageRatios).toFixed(1)} to ${Math.max(...wageRatios).toFixed(1)} times Census's one-month March payroll.`,
      ];

      const name = "City of Boston, Employee Earnings Report (Analyze Boston)";
      const sources: Source[] = [
        {
          id: BOS.pageSourceId,
          name,
          dataset:
            "Analyze Boston's page for the dataset, with the City's description, the yearly files and the Payroll Categories file",
          url: BOS.page,
          coversYear: BOS.lastYear,
          retrieved: o.today,
          sha256: null,
          terms: BOS_TERMS,
        },
        {
          id: "payroll-boston-categories",
          name,
          dataset:
            "Payroll Categories (last revised February 28, 2025): what each pay column holds",
          url: raw.categories.entry.url,
          coversYear: BOS.lastYear,
          retrieved: raw.categories.entry.retrieved,
          sha256: raw.categories.entry.sha256,
          terms: BOS_TERMS,
        },
        {
          id: BOS.totalsSourceId,
          name,
          dataset: `Rows, rows with a name and distinct names counted by year on Analyze Boston (datastore_search_sql: ${totalsQuery})`,
          url: raw.totals.entry.url,
          coversYear: BOS.lastYear,
          retrieved: raw.totals.entry.retrieved,
          sha256: raw.totals.entry.sha256,
          terms: BOS_TERMS,
        },
        ...raw.years.map((r) => ({
          id: BOS.sourceId(r.year),
          name,
          dataset: `Earnings rows for calendar ${r.year} (January 1 to December 31, ${r.year}) without names: department, title and the year's regular, retro, other, overtime, injured, detail, Quinn education and total earnings, with a person key computed on Analyze Boston`,
          url: r.entry.url,
          coversYear: r.year,
          retrieved: r.entry.retrieved,
          sha256: r.entry.sha256,
          terms: BOS_TERMS,
        })),
        ...raw.years.map((r) => ({
          id: BOS.fileSourceId(r.year),
          name,
          dataset: `The published file for calendar ${r.year} (${resourceOf(r.year).file}), read once in memory to count its rows and sum its total earnings column; not kept, since it holds names`,
          url: fileUrl(r.year),
          coversYear: r.year,
          retrieved: "2026-12-15",
          sha256: null,
          terms: BOS_TERMS,
        })),
      ];

      for (const r of reconciliation.filter((c) => c.check.startsWith("aspep")))
        console.log(`${r.check} ${r.year}: ${r.ratio} (${f(r.ours)} / ${f(r.theirs)})`);
      for (const n of notes) console.log(`NOTE: ${n}`);
      return {
        meta: {
          placeId: BOS.placeId,
          name: BOS.name,
          kind: "city",
          publisher: BOS.publisher,
          yearBasis: BASIS,
          definitions: BOS_DEFINITIONS,
          coverage: BOS_COVERAGE,
          gaps: BOS_GAPS,
          aspepBand: BOS_ASPEP_BAND,
          // No full- or part-time field and no appointment type. The file gives each person's pay
          // for the year, so the headcount is everyone who held a position during it.
          fields: { schedule: { kind: "none" }, temporary: false, headcount: { kind: "year" } },
          notes,
        },
        years,
        receipts: (y) => ({
          headcount: {
            sourceId: BOS.sourceId(y.period.year),
            query: `Employee Earnings Report, calendar ${y.period.year} (datastore table ${resourceOf(y.period.year).id}), datastore_search_sql: ${rowsQuery(y.period.year)}; people (each person key counted once) paid regular or injured pay above zero`,
          },
          wages: {
            sourceId: BOS.sourceId(y.period.year),
            query:
              "The same rows: the total earnings column summed (regular, retro, other, overtime, injured, detail and Quinn education pay), everyone paid in the year",
          },
        }),
        reconciliation,
        sources,
      };
    },
  });
