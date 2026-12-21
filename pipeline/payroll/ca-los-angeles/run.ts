// Los Angeles payroll: npx tsx pipeline/payroll/ca-los-angeles/run.ts [--offline]
// Reads the City Controller's City Employee Payroll (config.ts) for pay years 2017 to the latest
// year published here and writes data/payroll/0644000.json and data/sources/payroll/0644000.json.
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
  LA,
  LA_ASPEP_BAND,
  LA_COVERAGE,
  LA_DEFINITIONS,
  LA_GAPS,
  LA_TERMS,
  LA_WAGE_BAND,
  byDepartmentQuery,
  departmentsQuery,
  rowsQuery,
  totalsQuery,
} from "./config.ts";
import { fetchLa } from "./fetch.ts";
import { followingOf, laYearRows, readLaDepartments, readLaFile, type LaYearFile } from "./read.ts";
import { readSodaRows } from "../../lib/soda.ts";
import { entryOf, itemAt, lastOf, must } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";
import { runPayrollPlace } from "../lib/place-runner.ts";

const BASIS: YearBasis = { kind: "calendar" };

/** A SoQL sum as the portal writes it ("7050863836.5100000000798") to cents. */
export const soqlCents = (s: string | undefined): number => Math.round(Number(s ?? "0") * 100);

/** The portal's own sums by pay year (totals.json), in cents. */
export function readLaTotals(path: string): Map<number, { rows: number; cents: number }> {
  const rows = readSodaRows(path);
  return new Map(
    rows.map((r) => [Number(r.pay_year), { rows: Number(r.rows), cents: soqlCents(r.total) }]),
  );
}

/** The portal's sums by pay year and department number (by-department.json). */
export function readLaByDepartment(
  path: string,
): { year: number; code: string; rows: number; regular: number; naRows: number }[] {
  const rows = readSodaRows(path);
  return rows.map((r) => ({
    year: Number(r.pay_year),
    code: r.fms_dept ?? "",
    rows: Number(r.rows),
    regular: soqlCents(r.regular) / 100,
    naRows: Number(r.na_rows),
  }));
}

const f = (n: number) => Math.round(n).toLocaleString("en-US");
const usd = (n: number) => `$${f(n)}`;
const millions = (n: number) => `$${f(n / 1e6)} million`;

/** Full-time people paid $50,000 or more in regular pay in one year who are absent from the next file. */
function vanished(prev: LaYearFile, cur: LaYearFile): { gone: number; of: number } {
  const pay = new Map<string, number>();
  for (const r of prev.rows)
    if (r.type === "FULL_TIME" && r.code !== "98")
      pay.set(r.person, (pay.get(r.person) ?? 0) + r.regular);
  const big = [...pay].filter(([, c]) => c >= 5_000_000).map(([p]) => p);
  const here = new Set(cur.rows.map((r) => r.person));
  return { gone: big.filter((p) => !here.has(p)).length, of: big.length };
}

if (isMain(import.meta))
  await runPayrollPlace({
    place: LA,
    read: fetchLa,
    pageSourceId: LA.pageSourceId,
    async build(raw, o) {
      const departments = readLaDepartments(raw.departments.path);
      const totals = readLaTotals(raw.totals.path);
      const byDept = readLaByDepartment(raw.byDepartment.path);
      const files = new Map<number, LaYearFile>();
      for (const r of raw.years) {
        const file = await readLaFile(r.path, r.year);
        const portal = totals.get(r.year);
        if (portal === undefined || portal.rows !== file.rows.length)
          throw new Error(
            `${r.year}: ${file.rows.length} rows read, the portal counts ${portal?.rows ?? "none"}`,
          );
        files.set(r.year, file);
      }

      const years: YearResult[] = [];
      const meta = new Map<number, { byStatus: number; byNextYear: number; noTitle: number }>();
      for (let y: number = LA.firstYear; y <= LA.lastYear; y++) {
        const file = entryOf(files, y);
        const period = yearPeriod(BASIS, y);
        const rows = laYearRows(file, followingOf(entryOf(files, y + 1)), departments);
        const res = aggregateYear({
          period,
          headcountDate: period.periodEnd,
          positions: rows.positions,
          earnings: rows.earnings,
          // Each row is one department, job class and employment type's pay for the year; a person's
          // rows add up.
          dedupe: "sum",
          detail: y === LA.lastYear,
        });
        meta.set(y, {
          byStatus: rows.byStatus,
          byNextYear: rows.byNextYear,
          noTitle: file.noTitle,
        });
        years.push(res);
        console.log(
          `${y}: ${rows.rows} rows, ${res.headcount} employees (${rows.byStatus} marked active, ${rows.byNextYear} paid the next year), ${res.peoplePaid} paid, wages $${(res.wages.total / 1e6).toFixed(1)}M (OT $${(res.wages.overtime / 1e6).toFixed(1)}M, other $${(res.wages.other / 1e6).toFixed(1)}M), median paid $${res.medianWagesPaid}, schedule ${JSON.stringify(res.schedule)}, ${res.activeWithoutPay} active without pay, ${file.noTitle} no title, ${file.negatives} negatives`,
        );
      }

      const reconciliation: PayrollReconciliation[] = [];
      for (const y of years) {
        const yr = y.period.year;
        reconciliation.push(
          wageSplitCheck(y, LA.sourceId(yr)),
          sourceTotalCheck(
            y,
            Math.round(entryOf(totals, yr).cents / 100),
            LA.totalsSourceId,
            "the file's total pay column as the City's portal sums it for the year",
          ),
          treeSumCheck(y, LA.sourceId(yr)),
        );
      }
      const aspep = aspepFigures(o.repoRoot, LA.placeId);
      reconciliation.push(
        ...aspepChecks(years, aspep, LA_ASPEP_BAND, LA_WAGE_BAND, "city government"),
      );

      // ---- Notes, measured from the files ----
      const last = lastOf(years);
      const ly = last.period.year;
      const lm = entryOf(meta, ly);
      const dept = (code: string) => last.agencies.find((a) => a.code === code);
      const proprietary = ["98", "4", "42"].map((c) => must(dept(c), "dept(c)"));
      const propN = proprietary.reduce((s, a) => s + a.n, 0);
      const propWages = proprietary.reduce((s, a) => s + a.wages, 0);
      const missing = vanished(entryOf(files, LA.linkYear - 1), entryOf(files, LA.linkYear));
      const usual = [];
      for (let y = LA.firstYear + 1; y < LA.linkYear; y++)
        usual.push(vanished(entryOf(files, y - 1), entryOf(files, y)).gone);
      const dwp = (y: number) =>
        must(
          byDept.find((d) => d.year === y && d.code === "98"),
          "byDept.find(…)",
        );
      const naRows = (y: number) =>
        byDept.filter((d) => d.year === y).reduce((s, d) => s + d.naRows, 0);
      const only = (y: number) => {
        const seen = new Set([
          ...entryOf(files, y - 1).rows.map((r) => r.person),
          ...entryOf(files, y + 1).rows.map((r) => r.person),
        ]);
        const pay = new Map<string, number>();
        for (const r of entryOf(files, y).rows)
          if (!seen.has(r.person)) pay.set(r.person, (pay.get(r.person) ?? 0) + r.total);
        const v = [...pay.values()].sort((a, b) => a - b);
        return {
          n: v.length,
          median: v.length === 0 ? 0 : itemAt(v, Math.floor((v.length - 1) / 2)) / 100,
        };
      };
      const o18 = only(2018);
      const close = years
        .filter((y) => y.period.year >= 2021 && aspep.has(y.period.year))
        .map((y) => Math.abs(y.peoplePaid / entryOf(aspep, y.period.year).employees - 1));
      // LA_ASPEP_BAND's justification says Census's count is within 1 percent of the people paid.
      if (close.length !== 3 || Math.max(...close) > 0.01)
        throw new Error(
          `Census against people paid, 2021 on: ${close.join(", ")}; revise the band`,
        );

      const notes = [
        `The file has no separation date, and its job status is as of the year's last upload rather than December 31, so the count of employees on December 31 uses both: of the ${f(last.peoplePaid)} people paid in ${ly}, ${f(lm.byStatus)} are marked active in the ${ly} file and ${f(lm.byNextYear)} more were paid regular pay again in ${ly + 1}. For 2017 to 2019 the status was set later (most people who had left by then are marked not active), so those years rest mostly on the next year's pay.`,
        `The City's three proprietary departments, Water and Power, Airports and Harbor, are on this payroll and are counted here: ${f(propN)} employees on December 31, ${ly}, paid ${millions(propWages)} in the year. Census counts them as part of the City of Los Angeles government too (its electric power, water supply, air transportation and ports lines), so the comparison with Census below covers the same departments. The Controller updates Water and Power's figures every three months, the rest every two weeks.`,
        `${ly + 1} is not shown: its file leaves out most people the City stopped paying during the year. Of the full-time employees outside Water and Power paid $50,000 or more in regular pay in ${ly}, ${f(missing.gone)} of ${f(missing.of)} are not in the ${ly + 1} file at all, against ${Math.min(...usual)} to ${Math.max(...usual)} a year from 2018 to ${ly}. ${ly + 1} still serves to tell who was on the payroll on December 31, ${ly}, alongside the ${ly} file's own job status.`,
        `${ly + 2} is not shown either: its Water and Power rows hold ${millions(dwp(ly + 2).regular)} of regular pay, against ${millions(dwp(ly + 1).regular)} in ${ly + 1}, about half a year's pay, and it adds ${f(naRows(ly + 2))} rows with no job title, a kind of row earlier years hardly have. ${ly + 3} is the year in progress.`,
        `The Controller's older City Employee Payroll (2013 to 2018) is a separate file with its own record numbers and other columns, and its figures for 2017 and 2018 differ from this file's, so its years are not joined to this series.`,
        `The 2018 file pays ${f(o18.n)} people who appear in neither 2017 nor 2019, most of them small amounts (half got ${usd(o18.median)} or less). They count among the people paid in 2018, not among employees.`,
        `Departments and job titles are written as the Controller writes them, in capitals; a department that was renamed keeps one row under its latest title. Rows with no job title (${f(lm.noTitle)} in ${ly}) are shown as "Title not given".`,
      ];

      const name = "Los Angeles City Controller, City Employee Payroll (Current)";
      const sources: Source[] = [
        {
          id: LA.pageSourceId,
          name,
          dataset:
            "The City's open data page for the dataset, with the Controller's description, column notes and license",
          url: LA.page,
          coversYear: LA.lastYear,
          retrieved: o.today,
          sha256: null,
          terms: LA_TERMS,
        },
        {
          id: LA.totalsSourceId,
          name,
          dataset: `Rows and regular, overtime, other and total pay summed by pay year on the City's portal (SoQL: ${totalsQuery})`,
          url: raw.totals.entry.url,
          coversYear: LA.lastYear,
          retrieved: raw.totals.entry.retrieved,
          sha256: raw.totals.entry.sha256,
          terms: LA_TERMS,
        },
        {
          id: LA.departmentsSourceId,
          name,
          dataset: `Department numbers and titles on the City's portal (SoQL: ${departmentsQuery})`,
          url: raw.departments.entry.url,
          coversYear: LA.lastYear,
          retrieved: raw.departments.entry.retrieved,
          sha256: raw.departments.entry.sha256,
          terms: LA_TERMS,
        },
        {
          id: LA.byDepartmentSourceId,
          name,
          dataset: `Rows, people, regular and total pay, and rows with no job title, by pay year and department on the City's portal, used to measure the years not shown (SoQL: ${byDepartmentQuery})`,
          url: raw.byDepartment.entry.url,
          coversYear: LA.linkYear + 1,
          retrieved: raw.byDepartment.entry.retrieved,
          sha256: raw.byDepartment.entry.sha256,
          terms: LA_TERMS,
        },
        ...raw.years.map((r) => ({
          id: LA.sourceId(r.year),
          name,
          dataset: `Payroll rows for pay year ${r.year} (January 1 to December 31, ${r.year}) without names: department, job class and title, employment type, job status and the year's regular, overtime, other and total pay, with the record number${r.year > LA.lastYear ? `; read only to tell who was still paid after ${r.year - 1}` : ""}`,
          url: r.entry.url,
          coversYear: r.year,
          retrieved: r.entry.retrieved,
          sha256: r.entry.sha256,
          terms: LA_TERMS,
        })),
      ];

      for (const r of reconciliation.filter((c) => c.check.startsWith("aspep")))
        console.log(`${r.check} ${r.year}: ${r.ratio} (${f(r.ours)} / ${f(r.theirs)})`);
      for (const n of notes) console.log(`NOTE: ${n}`);
      return {
        meta: {
          placeId: LA.placeId,
          name: LA.name,
          kind: "city",
          publisher: LA.publisher,
          yearBasis: BASIS,
          definitions: LA_DEFINITIONS,
          coverage: LA_COVERAGE,
          gaps: LA_GAPS,
          aspepBand: LA_ASPEP_BAND,
          // No appointment type in the file (see the gaps).
          fields: { temporary: false },
          notes,
        },
        years,
        receipts: (y) => ({
          headcount: {
            sourceId: LA.sourceId(y.period.year),
            query: `City Employee Payroll (Current) (g9h8-fvhu), SoQL: ${rowsQuery(y.period.year)}; people with a row whose job_status is ACTIVE, or paid regular pay in pay year ${y.period.year + 1}, each record_nbr counted once`,
          },
          wages: {
            sourceId: LA.sourceId(y.period.year),
            query:
              "The same rows: sums of regular_pay, overtime_pay and all_other_pay (and total_pay)",
          },
        }),
        reconciliation,
        sources,
      };
    },
  });
