// Massachusetts payroll: npx tsx pipeline/payroll/ma/run.ts [--offline]
// Reads CTHRU's Commonwealth of Massachusetts Payroll v4 (config.ts) for calendar 2010 to 2025,
// less the years held back, and writes data/payroll/25.json and data/sources/payroll-ma.json.
// --offline builds from the cached files only and rewrites nothing when nothing changed.
import { existsSync, readFileSync } from "node:fs";
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import { validateWorkforceFile } from "../../../schema/workforce.ts";
import { aggregateYear, yearPeriod, type YearResult } from "../lib/aggregate.ts";
import { assemblePayroll, writePayroll } from "../lib/assemble.ts";
import { payrollRunOptions, writeManifest } from "../lib/fetch.ts";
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
  MA,
  MA_ASPEP_BAND,
  MA_COVERAGE,
  MA_DEFINITIONS,
  MA_GAPS,
  MA_TERMS,
  MA_WAGE_BAND,
  departmentsQuery,
  rowsQuery,
  totalsQuery,
} from "./config.ts";
import { fetchMa } from "./fetch.ts";
import { readMaDepartments, readMaTotals, readMaYear, type MaYearRows } from "./read.ts";

const BASIS: YearBasis = { kind: "calendar" };
const NAME = "Massachusetts Office of the Comptroller, CTHRU Commonwealth of Massachusetts Payroll";
const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const f = (n: number) => n.toLocaleString("en-US");
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
/** "20251213" to "December 13, 2025". */
const inWords = (ymd: string) =>
  `${MONTHS[Number(ymd.slice(4, 6)) - 1]} ${Number(ymd.slice(6, 8))}, ${ymd.slice(0, 4)}`;

type YearMeta = Omit<MaYearRows, "positions" | "earnings">;

async function main(): Promise<void> {
  const o = payrollRunOptions(MA.code);
  const raw = await fetchMa(o);
  writeManifest(o, MA.code);

  const departments = readMaDepartments(raw.departments.path);
  const totals = readMaTotals(raw.totals.path);
  const years: YearResult[] = [];
  const meta = new Map<number, YearMeta>();
  for (const r of raw.years) {
    const period = yearPeriod(BASIS, r.year);
    const rows = await readMaYear(r.path, r.year, departments);
    const portal = totals.get(r.year);
    if (portal === undefined || portal.rows !== rows.rows)
      throw new Error(
        `${r.year}: ${rows.rows} rows read, the portal counts ${portal?.rows ?? "none"}`,
      );
    const y = aggregateYear({
      period,
      headcountDate: period.periodEnd,
      positions: rows.positions,
      earnings: rows.earnings,
      // Each row is one position's pay for the year; a person's rows add up.
      dedupe: "sum",
      detail: r.year === MA.lastYear,
    });
    const { positions: _p, earnings: _e, ...m } = rows;
    meta.set(r.year, m);
    years.push(y);
    console.log(
      `${r.year}: ${m.rows} rows, last period ${m.lastPeriodEnd}, ${y.headcount} employees, ${y.peoplePaid} paid, wages $${(y.wages.total / 1e6).toFixed(1)}M (OT $${(y.wages.overtime / 1e6).toFixed(1)}M, other $${(y.wages.other / 1e6).toFixed(1)}M), median FT $${y.fullTimeSalary?.median} (n ${y.fullTimeSalary?.count}), schedule ${JSON.stringify(y.schedule)}, temporary ${y.temporary}, ${y.activeWithoutPay} active without pay, ${m.noCode} no code, ${m.endAfterYear} end after year, MBTA rows ${m.departments.get("MBT") ?? 0}`,
    );
  }

  const reconciliation: PayrollReconciliation[] = [];
  for (const y of years) {
    const yr = y.period.year;
    const t = totals.get(yr)!;
    reconciliation.push(
      wageSplitCheck(y, MA.sourceId(yr)),
      sourceTotalCheck(
        y,
        Math.round(t.cents.total / 100),
        MA.totalsSourceId,
        "PAY_TOTAL_ACTUAL as the Comptroller's portal sums it for the year",
      ),
      treeSumCheck(y, MA.sourceId(yr)),
      publishedCheck(
        yr,
        y.wages.overtime,
        Math.round(t.cents.overtime / 100),
        1,
        "Overtime against PAY_OVERTIME_ACTUAL, summed by the portal",
        MA.totalsSourceId,
      ),
      publishedCheck(
        yr,
        y.wages.other,
        Math.round((t.cents.buyout + t.cents.other) / 100),
        1,
        "Other pay against PAY_BUYOUT_ACTUAL and PAY_OTHER_ACTUAL, summed by the portal",
        MA.totalsSourceId,
      ),
    );
  }
  const aspep = aspepFigures(o.repoRoot, MA.placeId);
  for (const y of years) {
    const a = aspep.get(y.period.year);
    if (a !== undefined)
      console.log(
        `${y.period.year} ASPEP: headcount ratio ${(y.headcount / a.employees).toFixed(4)}, paid ratio ${(y.peoplePaid / a.employees).toFixed(4)}, wage ratio ${(y.wages.total / a.marchPayroll).toFixed(4)}`,
      );
  }
  reconciliation.push(
    ...aspepChecks(years, aspep, MA_ASPEP_BAND, MA_WAGE_BAND, "state government"),
  );

  const last = years.at(-1)!;
  const lm = meta.get(last.period.year)!;
  const typeRows = (t: string) => f(lm.activeByType.get(t) ?? 0);
  const yearsWith = (pred: (m: YearMeta) => boolean) =>
    [...meta].filter(([, m]) => pred(m)).map(([y]) => y);
  const endAfter = [...meta].filter(([, m]) => m.endAfterYear > 0);
  const notes = [
    censusNote(o.repoRoot, last),
    `Who was employed at the end of the year comes from each row's service end date, the end of the last pay period the row was paid for in the year. In ${last.period.year} that was ${inWords(lm.lastPeriodEnd)} for ${f(last.headcount)} people; the other ${f(last.peoplePaid - last.headcount)} people paid in ${last.period.year} were last paid for an earlier period. From 2011 to 2014 most University of Massachusetts rows end two weeks after the other departments' (December 31, 2011, for example); they count as on the payroll too.`,
    `The file's position types are full-time or part-time, employee or contractor. Contract employees are counted here as temporary appointments; on the payroll at the end of ${last.period.year} were ${typeRows("Full Time Employee")} full-time employee, ${typeRows("Part Time Employee")} part-time employee, ${typeRows("Full Time Contractor")} full-time contractor and ${typeRows("Part Time Contractor")} part-time contractor positions (a person with two positions is in both counts). Most part-time contractors on the payroll at the end of the year are adjunct and contracted faculty and other hourly staff of the University of Massachusetts, the state universities and the community colleges.`,
    `The Massachusetts Bay Transportation Authority moved onto the Commonwealth's payroll during 2017 (its rows that year hold only part of the year's pay), so 2017 is left out: its scope changed partway through. Years from 2018 on include the MBTA (${f(last.agencies.find((a) => a.code === "MBT")?.n ?? 0)} people at the end of ${last.period.year}); years to 2016 don't. Census began counting the MBTA as state government in 2017 too.`,
    "2024 is left out: in the published 2024 rows every negative amount (a correction) is blank, so base, overtime and other pay don't add up to the total, and 30,373 rows, most of them contractors, have no position type.",
    otherPayNote(totals),
    `2015's rows run to the pay period ending December 26, 2015, two weeks later in the year than 2014's (December 13), so for most departments 2015 holds 27 biweekly paydays rather than 26, which is why its wages rise more than other years'. That last period also falls after the fall term, so fewer part-time workers are counted at the end of 2015 (${f(years.find((y) => y.period.year === 2015)!.schedule.partTime)}, against ${f(years.find((y) => y.period.year === 2014)!.schedule.partTime)} at the end of 2014).`,
    "Departments are kept by their code across years, under the name the file gives them most recently: the state colleges are listed as state universities and the Soldiers' Homes as Veterans' Homes in every year.",
    ...(endAfter.length > 0
      ? [
          `A few rows give a service end date after their year (${endAfter.map(([y, m]) => `${f(m.endAfterYear)} in ${y}`).join(", ")}); they are counted as on the payroll at the end of the year.`,
        ]
      : []),
    ...(yearsWith((m) => m.noCode > 0).length > 0
      ? [
          `A few rows have no department code (${[...meta]
            .filter(([, m]) => m.noCode > 0)
            .map(([y, m]) => `${f(m.noCode)} in ${y}`)
            .join(
              ", ",
            )}); they are placed by the department name when the row gives one, and otherwise shown as "Department not given".`,
        ]
      : []),
  ];

  const file = assemblePayroll(
    {
      placeId: MA.placeId,
      name: MA.name,
      kind: "state",
      publisher: MA.publisher,
      yearBasis: BASIS,
      definitions: MA_DEFINITIONS,
      coverage: MA_COVERAGE,
      gaps: MA_GAPS,
      aspepBand: MA_ASPEP_BAND,
      notes,
    },
    years,
    (y) => ({
      headcount: {
        sourceId: MA.sourceId(y.period.year),
        query: `CTHRU Commonwealth of Massachusetts Payroll v4 (9ttk-7vz6), SoQL: ${rowsQuery(y.period.year)}; rows whose service end date is on or after ${inWords(meta.get(y.period.year)!.lastPeriodEnd)} (the year's most common one), each trans_no counted once`,
      },
      wages: {
        sourceId: MA.sourceId(y.period.year),
        query:
          "The same rows: sums of pay_base_actual (regular), pay_overtime_actual (overtime), pay_buyout_actual and pay_other_actual (other) and pay_total_actual",
      },
    }),
    reconciliation,
  );

  const sources: Source[] = [
    {
      id: MA.pageSourceId,
      name: NAME,
      dataset:
        "The dataset's page on CTHRU, with the Comptroller's CTHRU page (what Statewide Payroll covers) and CTHRU Glossary (trans_no, service end date, annual rate, base, buyout, overtime and other pay)",
      url: MA.page,
      coversYear: MA.lastYear,
      retrieved: o.today,
      sha256: null,
      terms: MA_TERMS,
    },
    {
      id: MA.totalsSourceId,
      name: NAME,
      dataset: `Rows, employees and every pay column summed by calendar year on CTHRU (SoQL: ${totalsQuery})`,
      url: raw.totals.entry.url,
      coversYear: MA.lastYear,
      retrieved: raw.totals.entry.retrieved,
      sha256: raw.totals.entry.sha256,
      terms: MA_TERMS,
    },
    {
      id: MA.agenciesSourceId,
      name: NAME,
      dataset: `Department codes and names on CTHRU (SoQL: ${departmentsQuery})`,
      url: raw.departments.entry.url,
      coversYear: MA.lastYear,
      retrieved: raw.departments.entry.retrieved,
      sha256: raw.departments.entry.sha256,
      terms: MA_TERMS,
    },
    ...raw.years.map((r) => ({
      id: MA.sourceId(r.year),
      name: NAME,
      dataset: `Payroll rows for calendar ${r.year} without names: CTHRU's employee number, department, position title and type, service end date, annual rate and the year's base, overtime, buyout, other and total pay`,
      url: r.entry.url,
      coversYear: r.year,
      retrieved: r.entry.retrieved,
      sha256: r.entry.sha256,
      terms: MA_TERMS,
    })),
  ];
  // The page source keeps its first retrieval date: reruns don't rewrite it.
  const sourcesPath = `${o.repoRoot}/data/sources/payroll-${MA.code}.json`;
  const known = existsSync(sourcesPath)
    ? (JSON.parse(readFileSync(sourcesPath, "utf8")) as Source[])
    : [];
  const page = known.find((s) => s.id === MA.pageSourceId);
  if (page !== undefined) sources[0] = page;

  for (const r of file.reconciliation.filter((c) => c.check.startsWith("aspep")))
    console.log(`${r.check} ${r.year}: ${r.ratio} (${usd(r.ours)} / ${usd(r.theirs)})`);
  await writePayroll(o.repoRoot, MA.code, file, sources);
  const fails = file.reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/payroll/${MA.placeId}.json: ${file.years.length} years, ${file.latest.agencies.length} agencies, ${file.latest.jobs.length} job titles; ${file.reconciliation.length} checks, ${fails.length} failed`,
  );
}

/** Why other pay rose in 2022: stipends, bonuses, awards and shift differentials (the portal's sums). */
function otherPayNote(totals: ReturnType<typeof readMaTotals>): string {
  const m = (y: number, k: "stipends" | "shift") =>
    `$${Math.round(totals.get(y)!.cents[k] / 1e8).toLocaleString("en-US")} million`;
  return `Other pay rose in 2022: stipends, bonus pay and awards came to ${m(2022, "stipends")}, against ${m(2021, "stipends")} in 2021 and ${m(2023, "stipends")} in 2023, and shift differentials to ${m(2022, "shift")}, against ${m(2021, "shift")} in 2021 (the file's own columns for them, summed by the portal).`;
}

/**
 * How the file compares with Census's March count once the part-time workers and the authorities
 * outside the Comptroller's payroll are set aside (data/workforce/25.json, Census's function lines).
 */
function censusNote(repoRoot: string, y: YearResult): string {
  const path = `${repoRoot}/data/workforce/${MA.placeId}.json`;
  const w = validateWorkforceFile(JSON.parse(readFileSync(path, "utf8")), path);
  const r = w.records.find((x) => x.scope === "state_government" && x.year === y.period.year);
  if (
    r === undefined ||
    r.byFunction.kind !== "value" ||
    r.totals.totalEmployees.kind !== "value" ||
    r.totals.fullTimeEmployees.kind !== "value"
  )
    throw new Error(`No Census function lines for ${y.period.year}`);
  const L = r.byFunction.lines;
  const n = (k: keyof typeof L) => L[k].ft + L[k].pt;
  const authorities =
    n("air_transportation") + n("sea_inland_ports") + n("water_supply") + n("sewerage");
  const all = r.totals.totalEmployees.amount;
  const ft = r.totals.fullTimeEmployees.amount;
  const ftHere = y.schedule.fullTime;
  return `In March ${y.period.year} Census counted ${f(all)} state government employees in Massachusetts, ${f(ft)} of them full-time. Its count includes ${f(authorities)} people in air transportation, ports, water supply and sewerage, the work of authorities such as Massport and the Massachusetts Water Resources Authority that run their own payrolls, and everyone paid in March, including students and adjunct faculty who aren't paid at the end of the year. The ${f(y.headcount)} people on the payroll at the end of ${y.period.year} (${f(ftHere)} of them full-time) are ${Math.round((y.headcount / all) * 100)} percent of Census's count; the ${f(y.peoplePaid)} people paid at any time in ${y.period.year} are ${Math.round((y.peoplePaid / all) * 100)} percent.`;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
