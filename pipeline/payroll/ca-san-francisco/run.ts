// San Francisco payroll: npx tsx pipeline/payroll/ca-san-francisco/run.ts [--offline]
// Reads the Controller's Employee Compensation (config.ts) for calendar 2017 to 2025 and writes
// data/payroll/0667000.json and data/sources/payroll/0667000.json. --offline builds from the cached
// files only and rewrites nothing when nothing changed.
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
  SF,
  SF_ASPEP_BAND,
  SF_COVERAGE,
  SF_DEFINITIONS,
  SF_GAPS,
  SF_TERMS,
  SF_WAGE_BAND,
  rowsQuery,
  totalsQuery,
} from "./config.ts";
import { fetchSf } from "./fetch.ts";
import { departmentNames, NO_FAMILY, readSfFile, sfYearRows, type SfYearFile } from "./read.ts";
import { readSodaRows, soqlCents } from "../../lib/soda.ts";
import { entryOf, lastOf, must } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";
import { runPayrollPlace } from "../lib/place-runner.ts";

const BASIS: YearBasis = { kind: "calendar" };

/** The portal's own sums by calendar year (totals.json), in cents. */
export function readSfTotals(
  path: string,
): Map<number, { rows: number; cents: number; parts: number }> {
  const rows = readSodaRows(path);
  return new Map(
    rows.map((r) => [
      Number(r.year),
      {
        rows: Number(r.rows),
        cents: soqlCents(r.total),
        parts: soqlCents(r.salaries) + soqlCents(r.overtime) + soqlCents(r.other),
      },
    ]),
  );
}

const f = (n: number) => Math.round(n).toLocaleString("en-US");
const millions = (n: number) => `$${f(n / 1e6)} million`;
const pct = (a: number, b: number) => `${Math.round((a / b) * 100)} percent`;

if (isMain(import.meta))
  await runPayrollPlace({
    place: SF,
    read: fetchSf,
    pageSourceId: SF.pageSourceId,
    async build(raw, o) {
      const totals = readSfTotals(raw.totals.path);
      const files: SfYearFile[] = [];
      for (const r of raw.years) {
        const file = await readSfFile(r.path, r.year);
        const portal = totals.get(r.year);
        if (portal === undefined || portal.rows !== file.rows.length)
          throw new Error(
            `${r.year}: ${file.rows.length} rows read, the portal counts ${portal?.rows ?? "none"}`,
          );
        if (portal.cents !== file.totalCents)
          throw new Error(`${r.year}: total salary read differs from the portal's sum`);
        files.push(file);
      }
      const names = departmentNames(files);

      const years: YearResult[] = [];
      const meta = new Map<number, ReturnType<typeof sfYearRows>>();
      for (const file of files) {
        const y = file.year;
        const period = yearPeriod(BASIS, y);
        const rows = sfYearRows(file, names);
        const res = aggregateYear({
          period,
          headcountDate: period.periodEnd,
          positions: rows.positions,
          earnings: rows.earnings,
          // Each row is one department and job's pay for the year; a person's rows add up.
          dedupe: "sum",
          detail: y === SF.lastYear,
        });
        meta.set(y, { ...rows, positions: [], earnings: [] });
        years.push(res);
        console.log(
          `${y}: ${rows.rows} rows, ${res.headcount} employees (${rows.sameJob} in a job held the next year), ${res.peoplePaid} paid, wages $${(res.wages.total / 1e6).toFixed(1)}M (OT $${(res.wages.overtime / 1e6).toFixed(1)}M, other $${(res.wages.other / 1e6).toFixed(1)}M), median paid $${res.medianWagesPaid}, schedule ${JSON.stringify(res.schedule)}, temporary ${res.temporary}, ${res.activeWithoutPay} active without pay, ${file.negatives} negatives, permanent under 1,040 hours ${rows.permanentUnderHalf} of ${rows.permanent}`,
        );
      }

      const reconciliation: PayrollReconciliation[] = [];
      for (const y of years) {
        const yr = y.period.year;
        reconciliation.push(
          wageSplitCheck(y, SF.sourceId(yr)),
          sourceTotalCheck(
            y,
            Math.round(entryOf(totals, yr).cents / 100),
            SF.totalsSourceId,
            "the file's total salary column as the City's portal sums it for the year",
          ),
          treeSumCheck(y, SF.sourceId(yr)),
        );
      }
      const aspep = aspepFigures(o.repoRoot, SF.placeId);
      reconciliation.push(
        ...aspepChecks(years, aspep, SF_ASPEP_BAND, SF_WAGE_BAND, "city government"),
      );

      // ---- Notes, measured from the files ----
      const last = lastOf(years);
      const ly = last.period.year;
      const lm = entryOf(meta, ly);
      const lastFile = lastOf(files);
      const detail = must(last.detail, "last.detail");
      const ratios = reconciliation
        .filter((r) => r.check === "aspep_headcount")
        .map((r) => must(r.ratio, "r.ratio"));
      const wageRatios = reconciliation
        .filter((r) => r.check === "aspep_payroll")
        .map((r) => must(r.ratio, "r.ratio"));
      // Organization groups: the City's grouping of departments, counted on December 31.
      const groupOf = new Map<string, { code: string; name: string }>();
      for (const r of lastFile.rows) groupOf.set(r.code, { code: r.groupCode, name: r.group });
      const groups = new Map<string, { name: string; n: number; departments: number }>();
      for (const a of last.agencies) {
        const g = entryOf(groupOf, must(a.code, "a.code"));
        const e = groups.get(g.code) ?? { name: g.name, n: 0, departments: 0 };
        e.n += a.n;
        e.departments++;
        groups.set(g.code, e);
      }
      const groupList = [...groups.entries()]
        .sort((a, b) => (a[0] < b[0] ? -1 : 1))
        .map(
          ([, g]) =>
            `${g.name} (${f(g.n)} employees in ${g.departments} ${g.departments === 1 ? "department" : "departments"})`,
        );
      const court = detail.agencies.find((a) => a.code === "CRT");
      const withFamilies = detail.agencies.filter((a) => a.divisions !== null).length;
      const prevFile = must(
        files.find((x) => x.year === 2022),
        "files.find(…)",
      );
      const renamed = [...names].filter(([code, name]) =>
        prevFile.rows.some((r) => r.code === code && r.department !== name),
      ).length;
      const census17 = entryOf(aspep, 2017).marchPayroll;
      const census18 = entryOf(aspep, 2018).marchPayroll;
      const w17 = must(
        years.find((y) => y.period.year === 2017),
        "years.find(…)",
      ).wages.total;
      const w18 = must(
        years.find((y) => y.period.year === 2018),
        "years.find(…)",
      ).wages.total;

      const notes = [
        `The file has no active flag or end date, so the count of employees on December 31 uses the next year's pay: of the ${f(last.peoplePaid)} people paid in ${ly}, ${f(last.headcount)} were paid salaries again in ${ly + 1} (the part of ${ly + 1} the file holds, January to about July). ${f(lm.sameJob)} of them are counted in the department and job they were also paid in the next year, the rest in their best-paid job of ${ly}.`,
        `The file has no employee ID: its "Employee Name" column ties a person's rows together within a year and from one year to the next. That is done on the City's portal, and only an opaque row identifier is downloaded; no name is read or stored. Two employees with the same name are counted as one, and someone whose name changed is counted as having left. Before 2017 the file carries numeric identifiers in place of names, which don't match the later names, and has no employment type or hours, so the series starts in 2017.`,
        `The file has no full- or part-time field, so the employment type stands in: permanent appointments (civil service or exempt) and provisional or temporary civil service appointments are counted as full-time, temporary exempt appointments (mostly as-needed work) and the file's "Other" type (board and commission members paid per meeting, elected officials, and judges' City-paid rows) as intermittent and other. Some permanent employees work part-time: of the ${f(lm.permanent)} counted in a permanent job on December 31, ${ly}, ${f(lm.permanentUnderHalf)} were paid for fewer than 1,040 hours in the year (half of a 40-hour week all year), which also takes in people hired during the year or on unpaid leave. Temporary means temporary exempt, temporary civil service or temporary provisional.`,
        `Departments are the agencies here. The City groups them into organization groups, which the file also gives: ${groupList.join("; ")}.`,
        `The level between a department and a job title is the City's job family, which groups similar jobs (Nursing, Police Services, Street Transit and so on); the file has no divisions or sections. Job families of fewer than 10 people are counted together, and ${withFamilies} departments have more than one job family to list. Rows the file gives no job family (it writes "Untitled", mostly Superior Court staff, board and commission members and the Mayor's office) are shown as "${NO_FAMILY}".`,
        `Departments are written as the Controller writes them in ${ly}. The file renamed ${renamed} departments from 2023 on (Administrative Services became City Administrator, Trial Courts became Superior Court, Registrar became Elections); each keeps one row under its department code.`,
        court === undefined
          ? "Superior Court staff paid through the City's payroll are in the file under the department Superior Court."
          : `The file includes ${f(court.n)} Superior Court employees on December 31, ${ly}, paid ${millions(court.wages)} in the year, under the department Superior Court. California's trial courts are state entities, so Census may count these people with the State rather than with the City and County.`,
        `The Controller publishes each year twice, as a fiscal year (July to June) and as a calendar year; the two overlap, so only the calendar years are read. Census's March count falls inside each calendar year, and the file's part of ${ly + 1} (about seven months, judging by the hours it holds) shows who was still on the payroll at the end of ${ly}.`,
        `Against Census's count of the City and County's employees, the file's December 31 count runs from ${Math.min(...ratios).toFixed(2)} to ${Math.max(...ratios).toFixed(2)} times Census's in 2017 to ${ly}. The year's wages run from ${Math.min(...wageRatios).toFixed(1)} to ${Math.max(...wageRatios).toFixed(1)} times Census's one-month March payroll, mostly because Census's March figure moves from year to year: it was ${millions(census17)} in March 2017 and ${millions(census18)} in March 2018, while the file's wages went from ${millions(w17)} to ${millions(w18)}.`,
        `Negative amounts are adjustments the Controller makes for an earlier period, job or kind of pay (${f(lastFile.negatives)} rows in ${ly}); they are counted as written. Benefits (retirement, health and dental, other benefits) are in the file but are not wages and are not counted.`,
      ];

      const name = "San Francisco Controller's Office, Employee Compensation";
      const sources: Source[] = [
        {
          id: SF.pageSourceId,
          name,
          dataset:
            "DataSF's page for the dataset, with the Controller's description, data dictionary and license, and DataSF's Employee Compensation FAQ",
          url: SF.page,
          coversYear: SF.lastYear,
          retrieved: o.today,
          sha256: null,
          terms: SF_TERMS,
        },
        {
          id: SF.totalsSourceId,
          name,
          dataset: `Rows and salaries, overtime, other salaries and total salary summed by calendar year on DataSF (SoQL: ${totalsQuery})`,
          url: raw.totals.entry.url,
          coversYear: SF.lastYear,
          retrieved: raw.totals.entry.retrieved,
          sha256: raw.totals.entry.sha256,
          terms: SF_TERMS,
        },
        ...raw.years.map((r) => ({
          id: SF.sourceId(r.year),
          name,
          dataset: `Compensation rows for calendar ${r.year} (January 1 to December 31, ${r.year}) without names: organization group, department, job family, job, employment type, hours and the year's salaries, overtime, other salaries and total salary, with a person key and whether the person was paid salaries in ${r.year + 1}, both computed on DataSF`,
          url: r.entry.url,
          coversYear: r.year,
          retrieved: r.entry.retrieved,
          sha256: r.entry.sha256,
          terms: SF_TERMS,
        })),
      ];

      for (const r of reconciliation.filter((c) => c.check.startsWith("aspep")))
        console.log(`${r.check} ${r.year}: ${r.ratio} (${f(r.ours)} / ${f(r.theirs)})`);
      for (const n of notes) console.log(`NOTE: ${n}`);
      console.log(
        `Census 2017 to ${ly}: ${pct(last.headcount, entryOf(aspep, ly).employees)} in ${ly}`,
      );
      return {
        meta: {
          placeId: SF.placeId,
          name: SF.name,
          kind: "city",
          publisher: SF.publisher,
          yearBasis: BASIS,
          definitions: SF_DEFINITIONS,
          coverage: SF_COVERAGE,
          gaps: SF_GAPS,
          aspepBand: SF_ASPEP_BAND,
          // No full- or part-time field: the employment type stands in. The level below a department
          // is the City's job family, not a unit of the department.
          fields: {
            schedule: {
              kind: "proxy",
              from: "the employment type (permanent, provisional or temporary), not a full- or part-time field",
              labels: {
                fullTime: "Permanent or provisional",
                partTime: null,
                other: "Temporary exempt",
              },
            },
          },
          labels: { division: { one: "job family", many: "job families" } },
          notes,
          breakdowns: {
            tier: {
              label: { one: "organization group", many: "organization groups" },
              field: "organization_group",
              note: "The City's grouping of its departments by area of service.",
            },
          },
        },
        years,
        receipts: (y) => ({
          headcount: {
            sourceId: SF.sourceId(y.period.year),
            query: `Employee Compensation (88g8-5mnd), SoQL: ${rowsQuery(y.period.year)}; people with next_paid 1 (paid salaries in calendar ${y.period.year + 1}), each person key counted once`,
          },
          wages: {
            sourceId: SF.sourceId(y.period.year),
            query:
              "The same rows: sums of salaries, overtime and other_salaries (and total_salary), everyone paid in the year",
          },
        }),
        reconciliation,
        sources,
      };
    },
  });
