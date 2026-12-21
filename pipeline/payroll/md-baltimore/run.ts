// Baltimore payroll: npx tsx pipeline/payroll/md-baltimore/run.ts [--offline]
// Reads the City of Baltimore's Employee Salaries table (config.ts) for fiscal 2015 to 2025 and
// writes data/payroll/2404000.json and data/sources/payroll/2404000.json; fiscal 2020 and 2022 are
// read but held back (BAL_HELD_BACK). --offline builds from the cached files only and rewrites
// nothing when nothing changed.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import { validateWorkforceFile, type FunctionLine } from "../../../schema/workforce.ts";
import { aggregateYear, yearPeriod, type YearResult } from "../lib/aggregate.ts";
import {
  aspepChecks,
  aspepFigures,
  publishedCheck,
  sourceTotalCheck,
  treeSumCheck,
} from "../lib/reconcile.ts";
import type { YearBasis } from "../lib/types.ts";
import {
  BAL,
  BAL_ASPEP_BAND,
  BAL_COVERAGE,
  BAL_DEFINITIONS,
  BAL_GAPS,
  BAL_PUBLISHED,
  BAL_TERMS,
  BAL_WAGE_BAND,
  HOURLY_BELOW,
  ROSTER_WHERE,
} from "./config.ts";
import { fetchBaltimore } from "./fetch.ts";
import {
  agencyNames,
  checkColumns,
  readBalYear,
  readCount,
  readGroups,
  readTotals,
  readYearCounts,
  type BalYearRows,
} from "./read.ts";
import { entryOf, firstOf, lastOf, must } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";
import { runPayrollPlace } from "../lib/place-runner.ts";

const BASIS: YearBasis = { kind: "fiscal", startMonth: 7 };
const NAME = "City of Baltimore, Baltimore City Employee Salaries (Open Baltimore)";
const f = (n: number) => n.toLocaleString("en-US");
const millions = (dollars: number) => `$${f(Math.round(dollars / 1e6))} million`;
const range = (xs: number[], digits = 2) =>
  `${Math.min(...xs).toFixed(digits)} to ${Math.max(...xs).toFixed(digits)}`;

/** Census's elementary and secondary education lines for the city government, by year. */
function censusSchools(
  repoRoot: string,
): Map<number, { employees: number; marchPayroll: number; imputed: number }> {
  const path = join(repoRoot, "data", "workforce", `${BAL.placeId}.json`);
  const file = validateWorkforceFile(JSON.parse(readFileSync(path, "utf8")), path);
  const out = new Map<number, { employees: number; marchPayroll: number; imputed: number }>();
  for (const r of file.records) {
    if (r.scope !== "city_government" || r.byFunction.kind !== "value") continue;
    const lines: Readonly<Record<string, FunctionLine | undefined>> = r.byFunction.lines;
    let employees = 0;
    let marchPayroll = 0;
    for (const k of ["k12_instruction", "k12_other"]) {
      const l = lines[k];
      if (l === undefined) throw new Error(`Census ${r.year}: no ${k} line`);
      employees += l.ft + l.pt;
      marchPayroll += l.ftPay + l.ptPay;
    }
    out.set(r.year, { employees, marchPayroll, imputed: r.censusUnit?.imputedFullTimeShare ?? 0 });
  }
  return out;
}

if (isMain(import.meta))
  await runPayrollPlace({
    place: BAL,
    read: fetchBaltimore,
    build(raw, o) {
      checkColumns(raw.layer.path);

      const totals = readTotals(raw.totals.path);
      const rosterTotals = readTotals(raw.rosterTotals.path);
      const youth = readYearCounts(raw.youth.path);
      const groupsByYear = raw.years.map((r) => ({
        year: r.year,
        groups: readGroups(
          r.pages.map((p) => p.path),
          r.year,
        ),
      }));
      const names = agencyNames(groupsByYear);

      const read = new Map<number, BalYearRows>();
      for (const { year, groups } of groupsByYear) {
        const rows = readBalYear(groups, year, names);
        const t = totals.get(year);
        const rt = rosterTotals.get(year);
        if (t === undefined || rt === undefined) throw new Error(`FY${year}: no service totals`);
        if (rows.rows !== t.rows)
          throw new Error(`FY${year}: ${rows.rows} rows, the service ${t.rows}`);
        if (Math.abs(rows.allCents - t.grossCents) > 100)
          throw new Error(`FY${year}: gross ${rows.allCents} cents, the service ${t.grossCents}`);
        if (rows.rosterRows !== rt.rows)
          throw new Error(`FY${year}: ${rows.rosterRows} roster rows, the service ${rt.rows}`);
        // One row per person: as many distinct name and hire-date pairs as rows.
        const distinct = readCount(
          must(
            raw.years.find((r) => r.year === year),
            "raw.years.find(…)",
          ).distinct.path,
        );
        if (distinct !== rows.rows)
          throw new Error(`FY${year}: ${rows.rows} rows but ${distinct} distinct people`);
        read.set(year, rows);
        console.log(
          `FY${year}: ${f(rows.rows)} rows, roster ${f(rows.rosterRows)} (off: ${JSON.stringify(rows.off)}), hourly ${f(rows.hourly)}, no gross ${rows.noGross}, hired after June 30 ${rows.hiredAfter}, no hire date ${rows.noHireDate}, low-paid long-serving ${rows.lowPaidLongServing}, no title paid 40k+ ${rows.noTitlePaid40k}, gross all ${millions(rows.allCents / 100)}, roster ${millions(rows.rosterCents / 100)}`,
        );
      }

      // The held-back years' reasons still hold, and the published years don't share them.
      const published = BAL_PUBLISHED.map((y) => entryOf(read, y));
      const maxLow = Math.max(...published.map((r) => r.lowPaidLongServing));
      if (!(entryOf(read, 2020).lowPaidLongServing > 2 * maxLow))
        throw new Error("FY2020 no longer stands out for low-paid long-serving rows");

      const years: YearResult[] = [];
      for (const year of BAL_PUBLISHED) {
        const rows = entryOf(read, year);
        const period = yearPeriod(BASIS, year);
        years.push(
          aggregateYear({
            period,
            headcountDate: period.periodEnd,
            positions: rows.positions,
            earnings: rows.earnings,
            // One row a person in a year (checked above).
            dedupe: "sum",
            detail: year === BAL.lastYear,
          }),
        );
      }

      const reconciliation: PayrollReconciliation[] = [];
      for (const y of years) {
        const yr = y.period.year;
        const rt = entryOf(rosterTotals, yr);
        reconciliation.push(
          sourceTotalCheck(
            y,
            Math.round(rt.grossCents / 100),
            BAL.rosterTotalsSourceId,
            "the GrossPay column as the City's feature service sums it for the year's rows with an agency code, a job title and a pay rate",
          ),
          treeSumCheck(y, BAL.sourceId(yr)),
          publishedCheck(
            yr,
            y.headcount,
            rt.rows,
            0,
            "Employees against the feature service's own count of the year's rows with an agency code, a job title and a pay rate",
            BAL.rosterTotalsSourceId,
          ),
        );
      }

      // Census: the whole city government, and without its elementary and secondary education lines.
      const aspep = aspepFigures(o.repoRoot, BAL.placeId);
      const schools = censusSchools(o.repoRoot);
      const nonSchoolHead: number[] = [];
      const nonSchoolWage: number[] = [];
      const schoolShare: number[] = [];
      /** Years Census estimated all of the City's full-time employees (no survey response). */
      const allImputed: number[] = [];
      for (const y of years) {
        const a = aspep.get(y.period.year);
        const s = schools.get(y.period.year);
        if (a === undefined || s === undefined) continue;
        const h = y.headcount / (a.employees - s.employees);
        const w = y.wages.total / (a.marchPayroll - s.marchPayroll);
        schoolShare.push(s.employees / a.employees);
        if (s.imputed >= 0.99) allImputed.push(y.period.year);
        else {
          nonSchoolHead.push(h);
          nonSchoolWage.push(w);
        }
        console.log(
          `FY${y.period.year} ASPEP (imputed ${s.imputed}): headcount ${(y.headcount / a.employees).toFixed(4)}, without schools ${h.toFixed(4)}; wages ${(y.wages.total / a.marchPayroll).toFixed(4)}, without schools ${w.toFixed(4)}; schools ${f(s.employees)} of ${f(a.employees)}`,
        );
      }
      // The bands' justifications: without the schools, 0.97 to 1.04 of Census's count and 10.4 to
      // 11.7 times its March payroll, in every year Census didn't estimate whole. Stop if either stops
      // holding, or if a year other than 2022 was estimated whole.
      if (allImputed.join() !== "2022")
        throw new Error(`Census estimated whole: ${allImputed.join()}`);
      if (nonSchoolHead.some((r) => r < 0.97 || r > 1.04))
        throw new Error(`Headcount against Census without schools: ${nonSchoolHead.join(", ")}`);
      if (nonSchoolWage.some((r) => r < 10.4 || r > 11.7))
        throw new Error(`Wages against Census without schools: ${nonSchoolWage.join(", ")}`);
      reconciliation.push(
        ...aspepChecks(years, aspep, BAL_ASPEP_BAND, BAL_WAGE_BAND, "city government"),
      );

      const last = lastOf(years);
      const ly = last.period.year;
      const lr = entryOf(read, ly);
      const a25 = aspep.get(ly);
      const s25 = schools.get(ly);
      const r20 = entryOf(read, 2020);
      const y22 = must(
        years.find((y) => y.period.year === 2022),
        "years.find(…)",
      );
      const y21 = must(
        years.find((y) => y.period.year === 2021),
        "years.find(…)",
      );
      const y23 = must(
        years.find((y) => y.period.year === 2023),
        "years.find(…)",
      );
      const a22 = entryOf(aspep, 2022);
      const s22 = entryOf(schools, 2022);
      const lowOthers = published.map((r) => r.lowPaidLongServing);
      const youthYears = [...youth].filter(([, n]) => n >= 1000).map(([y]) => y);
      const hourlyBy = BAL_PUBLISHED.filter((y) => entryOf(read, y).hourly > 0).map(
        (y) => `${f(entryOf(read, y).hourly)} in fiscal ${y}`,
      );
      const offTotal = (r: BalYearRows) => Object.values(r.off).reduce((s, n) => s + n, 0);
      const notes = [
        ...(a25 === undefined || s25 === undefined
          ? []
          : [
              `In March ${ly} Census counted ${f(a25.employees)} employees in Baltimore's city government, paid ${millions(a25.marchPayroll)} for the month, of whom ${f(s25.employees)} (${Math.round((s25.employees / a25.employees) * 100)} percent) worked in elementary and secondary education: Census treats the Baltimore City Public Schools as part of the city government. The school system employs its own staff on its own payroll, which isn't in the City's file. The ${f(last.headcount)} people on the City's payroll on June 30, ${ly} are ${Math.round((last.headcount / a25.employees) * 100)} percent of Census's whole count and ${Math.round((last.headcount / (a25.employees - s25.employees)) * 100)} percent of its count without the schools; the year's gross pay, ${millions(last.wages.total)}, is ${(last.wages.total / (a25.marchPayroll - s25.marchPayroll)).toFixed(1)} times Census's March payroll without the schools. Across the years shown, the file's count is ${range(nonSchoolHead)} of Census's count without the schools, and its gross pay ${range(nonSchoolWage, 1)} times Census's March payroll without them; the schools are ${Math.round(Math.min(...schoolShare) * 100)} to ${Math.round(Math.max(...schoolShare) * 100)} percent of Census's count.`,
            ]),
        `The City says the file holds "employees who were employed on June 30". In some years it also has rows for people paid during the year who had left (job title "NA" or an annual salary of 0), for election judges (agency names ending in "_ELJ") and, in fiscal 2024, rows with the agency code "N/A". To count the same people every year, only rows with an agency code, a job title and a pay rate are counted, and the others' pay is left out of wages. Rows left out: ${BAL_PUBLISHED.map((y) => `${f(offTotal(entryOf(read, y)))} of ${f(entryOf(read, y).rows)} in fiscal ${y}`).join(", ")}.`,
        `Through fiscal 2019, some people on the June 30 roster have no gross pay at all (${BAL_PUBLISHED.filter(
          (y) => entryOf(read, y).noGross > 0,
        )
          .map((y) => `${f(entryOf(read, y).noGross)} in fiscal ${y}`)
          .join(
            ", ",
          )}): most were hired in the year's last three months or have a hire date after June 30, or hold seasonal titles such as Recreation Arts Instructor and Community Aide. They are counted as employees with no wages; from fiscal 2021 on the file gives everyone on the roster a gross pay figure, zero for a few.`,
        `Fiscal 2020 isn't shown. ${f(r20.lowPaidLongServing)} salaried people hired before the year were paid less than a quarter of their annual salary, against ${f(Math.min(...lowOthers))} to ${f(maxLow)} in the years shown, and the June 30 count rises by about 1,700 and falls back the next year: the year appears to include people who left during it, which the City's description says the file doesn't. The City doesn't explain it.`,
        `The City's count falls from ${f(y21.headcount)} on June 30, 2021 to ${f(y22.headcount)} on June 30, 2022 and ${f(y23.headcount)} a year later, across the large departments alike. Census's March 2022 count for the city government, ${f(a22.employees)}, doesn't fall: Census estimated all of the City's full-time employees that year for want of a survey response (${allImputed.length === 1 ? "the only such year shown" : `as in ${allImputed.join(" and ")}`}), so the file's fiscal 2022 count is ${(y22.headcount / (a22.employees - s22.employees)).toFixed(2)} of Census's count without the schools. Census's March 2023 count falls as the file's did.`,
        `The file starts in fiscal 2011, but fiscal 2012 to 2014 hold thousands of rows for the youth summer program's "Aide Blue Chip" title (${[
          ...youth,
        ]
          .filter(([y]) => youthYears.includes(y))
          .map(([y, n]) => `${f(n)} in fiscal ${y}`)
          .join(
            ", ",
          )}), youth workers the City's change log says were removed, so the series starts in fiscal 2015.`,
        `The file has no full-time or part-time field; the pay rate's basis stands in. AnnualSalary holds a yearly salary for most people, but from fiscal 2021 on it holds an hourly rate (under $${HOURLY_BELOW}) for some people paid by the hour: ${hourlyBy.join(", ")}. Those people are shown as paid by the hour and left out of salaries; before fiscal 2021 the file made every rate yearly, so salaries in those years include hourly workers, and the share paid by the hour isn't comparable across years.`,
        `Gross pay is one figure for the year: the file doesn't split regular pay from overtime and other pay, so overtime can't be shown. On this site's pages, overtime and other pay show as zero until the pages can leave them out (docs/payroll-requests.md, request 19).`,
        `Agencies are kept by the City's agency code across years, under the name the latest year gives them; job titles are the City's own, as the file writes them in fiscal ${ly}. Weekly-paid crews (Transportation - Highways, Public Works - Solid Waste and Recreation and Parks, under codes starting with B) and crossing guards (C90) are their own agency codes in the file and are listed as the City lists them. ${lr.hiredAfter > 0 ? `${f(lr.hiredAfter)} people on the fiscal ${ly} roster have a hire date after June 30, ${ly}, probably a rehire recorded later; they count as hired under a year ago.` : ""}`.trim(),
      ];

      const entry = (c: { entry: { url: string; retrieved: string; sha256: string } }) => ({
        url: c.entry.url,
        retrieved: c.entry.retrieved,
        sha256: c.entry.sha256,
      });
      const sources: Source[] = [
        {
          id: BAL.itemSourceId,
          name: NAME,
          dataset:
            "The ArcGIS item's description, license fields and change log (www.arcgis.com item API), with the City's words on who the file covers",
          ...entry(raw.item),
          coversYear: BAL.lastYear,
          terms: BAL_TERMS,
        },
        {
          id: BAL.layerSourceId,
          name: NAME,
          dataset: "The feature service table's metadata: its columns and their types",
          ...entry(raw.layer),
          coversYear: BAL.lastYear,
          terms: BAL_TERMS,
        },
        {
          id: BAL.totalsSourceId,
          name: NAME,
          dataset:
            "Rows and gross pay by fiscal year, every row, as the feature service sums them (statistics query)",
          ...entry(raw.totals),
          coversYear: BAL.lastYear,
          terms: BAL_TERMS,
        },
        {
          id: BAL.rosterTotalsSourceId,
          name: NAME,
          dataset: `Rows and gross pay by fiscal year for rows with an agency code, a job title and a pay rate, as the feature service sums them (statistics query where ${ROSTER_WHERE})`,
          ...entry(raw.rosterTotals),
          coversYear: BAL.lastYear,
          terms: BAL_TERMS,
        },
        {
          id: BAL.youthSourceId,
          name: NAME,
          dataset:
            'Rows titled "Aide Blue Chip" (the youth summer program) by fiscal year (statistics query)',
          ...entry(raw.youth),
          coversYear: BAL.lastYear,
          terms: BAL_TERMS,
        },
        ...raw.years
          .filter((r) => BAL_PUBLISHED.includes(r.year))
          .map((r) => ({
            id: BAL.sourceId(r.year),
            name: NAME,
            dataset: `Fiscal ${r.year}: employees counted by agency, job title, hire date, annual salary and gross pay, without names (statistics query in ${r.pages.length} pages of up to ${f(BAL.pageSize)} groups)`,
            url: firstOf(r.pages).entry.url,
            coversYear: r.year,
            retrieved: lastOf(r.pages.map((p) => p.entry.retrieved).sort()),
            // The first page's hash; every page's is in data/raw-manifests/payroll/2404000.json.
            sha256: firstOf(r.pages).entry.sha256,
            terms: BAL_TERMS,
          })),
      ];

      for (const r of reconciliation.filter((c) => c.check.startsWith("aspep")))
        console.log(`${r.check} ${r.year}: ${r.ratio} (${f(r.ours)} / ${f(r.theirs)})`);
      for (const y of years)
        console.log(
          `FY${y.period.year}: ${f(y.headcount)} employees, ${f(y.peoplePaid)} paid, wages ${millions(y.wages.total)}, median salary ${y.fullTimeSalary?.median} (n ${y.fullTimeSalary?.count}), median paid ${y.medianWagesPaid}, schedule ${JSON.stringify(y.schedule)}, ${y.activeWithoutPay} without pay, agencies ${y.agencies.length} + ${y.otherAgencies?.n ?? 0} folded`,
        );
      for (const n of notes) console.log(`NOTE: ${n}`);
      return {
        meta: {
          placeId: BAL.placeId,
          name: BAL.name,
          kind: "city",
          publisher: BAL.publisher,
          yearBasis: BASIS,
          definitions: BAL_DEFINITIONS,
          coverage: BAL_COVERAGE,
          gaps: BAL_GAPS,
          aspepBand: BAL_ASPEP_BAND,
          // No full- or part-time field (the pay rate's basis stands in) and no appointment type.
          fields: {
            schedule: {
              kind: "proxy",
              from: "the pay rate's basis: a yearly salary or, from fiscal 2021 on, an hourly rate",
              labels: {
                fullTime: "Paid a yearly salary",
                partTime: null,
                other: "Paid by the hour",
              },
            },
            temporary: false,
          },
          notes,
        },
        years,
        receipts: (y) => ({
          headcount: {
            sourceId: BAL.sourceId(y.period.year),
            query: `Baltimore City Employee Salaries, FiscalYear FY${y.period.year}: rows counted by AgencyID, AgencyName, JobTitle, HireDate, AnnualSalary and GrossPay (statistics query, no names); people on rows where ${ROSTER_WHERE}`,
          },
          wages: {
            sourceId: BAL.sourceId(y.period.year),
            query: "The same rows: GrossPay summed, each group's GrossPay times its people",
          },
        }),
        reconciliation,
        sources,
      };
    },
  });
