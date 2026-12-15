// Oregon payroll: npx tsx pipeline/payroll/or/run.ts [--offline]
// Reads DAS's Salaries of State Agencies and the Lottery's salaries (config.ts) for fiscal 2022 to
// the latest year and writes data/payroll/41.json and data/sources/payroll-or.json. --offline
// builds from the cached files only and rewrites nothing when nothing changed.
import { existsSync, readFileSync } from "node:fs";
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import { aggregateYear, yearPeriod, type YearResult } from "../lib/aggregate.ts";
import { assemblePayroll, writePayroll } from "../lib/assemble.ts";
import { payrollRunOptions, writeManifest } from "../lib/fetch.ts";
import { aspepChecks, aspepFigures, treeSumCheck, type AspepYear } from "../lib/reconcile.ts";
import type { YearBasis } from "../lib/types.ts";
import {
  agenciesQuery,
  lotteryQuery,
  lotteryTotalsQuery,
  officesQuery,
  OR,
  OR_ASPEP_BAND,
  OR_COVERAGE,
  OR_DEFINITIONS,
  OR_GAPS,
  OR_HELD_BACK,
  OR_ODOT,
  OR_SALARY_BAND,
  OR_TERMS,
  rowsQuery,
  totalsQuery,
} from "./config.ts";
import { fetchOr } from "./fetch.ts";
import {
  readOrAgencyRows,
  readOrLottery,
  readOrOffices,
  readOrTotals,
  readOrYear,
  type OrYearRows,
} from "./read.ts";

export const OR_BASIS: YearBasis = { kind: "fiscal", startMonth: 7 };

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const num = (n: number) => n.toLocaleString("en-US");
const ratio4 = (a: number, b: number) => Math.round((a / b) * 10_000) / 10_000;

/**
 * The file's annual salaries against Census's one-month March payroll. The file has no wages
 * paid, so the shared check (which reads the year's wages) can't run; this one says what it
 * compares instead.
 */
export function salaryAspepCheck(
  year: number,
  salaries: number,
  a: AspepYear,
): PayrollReconciliation {
  const r = ratio4(salaries, a.marchPayroll);
  const ok = r >= OR_SALARY_BAND.min && r <= OR_SALARY_BAND.max;
  return {
    check: "aspep_payroll",
    year,
    ours: salaries,
    theirs: a.marchPayroll,
    ratio: r,
    status: ok ? "explained" : "fail",
    note: `The year's annual salaries (${usd(salaries)}; the file has no wages paid) are ${r.toFixed(2)} times Census's one-month March ${a.year} payroll of ${usd(a.marchPayroll)} (${ok ? "within" : "outside"} the expected ${OR_SALARY_BAND.min}–${OR_SALARY_BAND.max}). ${OR_SALARY_BAND.justification}`,
    sourceId: a.sourceId,
  };
}

async function main(): Promise<void> {
  const o = payrollRunOptions(OR.code);
  const raw = await fetchOr(o);
  writeManifest(o, OR.code);

  const totals = readOrTotals(raw.totals.path);
  const lotteryTotals = readOrTotals(raw.lotteryTotals.path);
  const lottery = readOrLottery(raw.lottery.path);
  const years: YearResult[] = [];
  const meta = new Map<number, Omit<OrYearRows, "positions">>();
  for (const r of raw.years) {
    const period = yearPeriod(OR_BASIS, r.fy);
    const rows = readOrYear(r.path, r.fy, lottery);
    // The groups add up to the portal's own counts and salary sums, file by file.
    const st = totals.get(r.fy);
    const lt = lotteryTotals.get(r.fy);
    const stateRows = rows.rows - rows.lotteryRows;
    const stateCents = rows.salaryCents - rows.lotterySalaryCents;
    if (st === undefined || st.rows !== stateRows || st.cents !== stateCents)
      throw new Error(
        `FY${r.fy}: ${stateRows} rows and ${stateCents} cents read, the portal sums ${st?.rows} and ${st?.cents}`,
      );
    if (lt === undefined || lt.rows !== rows.lotteryRows || lt.cents !== rows.lotterySalaryCents)
      throw new Error(
        `FY${r.fy} Lottery: ${rows.lotteryRows} rows and ${rows.lotterySalaryCents} cents read, the portal sums ${lt?.rows} and ${lt?.cents}`,
      );
    const y = aggregateYear({
      period,
      headcountDate: period.periodEnd,
      positions: rows.positions,
      // No wages paid in the file: no earnings rows.
      earnings: [],
      dedupe: "sum",
      detail: r.fy === OR.lastYear,
    });
    const { positions: _p, ...m } = rows;
    meta.set(r.fy, m);
    years.push(y);
    console.log(
      `FY${r.fy}: ${m.rows} rows (${m.lotteryRows} Lottery), ${y.headcount} employees, salaries ${usd(m.salaryCents / 100)}, median FT $${y.fullTimeSalary?.median} (n ${y.fullTimeSalary?.count}), schedule ${JSON.stringify(y.schedule)}, ${m.sameDay} same-day, ${m.volunteers} volunteers, ${m.temporaryService} temporary service, ${y.agencies.length} agencies listed`,
    );
  }

  const aspep = aspepFigures(o.repoRoot, OR.placeId);
  const reconciliation: PayrollReconciliation[] = [];
  for (const y of years) reconciliation.push(treeSumCheck(y, OR.sourceId(y.period.year)));
  reconciliation.push(
    ...aspepChecks(years, aspep, OR_ASPEP_BAND, OR_SALARY_BAND).filter(
      (r) => r.check === "aspep_headcount",
    ),
  );
  for (const y of years) {
    const a = aspep.get(y.period.year);
    if (a === undefined) continue;
    const salaries = Math.round(meta.get(y.period.year)!.salaryCents / 100);
    reconciliation.push(salaryAspepCheck(y.period.year, salaries, a));
  }

  // Evidence for the years held back (config.ts OR_HELD_BACK), from the portal's own sums.
  const agencyRows = readOrAgencyRows(raw.agencies.path);
  const offices = readOrOffices(raw.offices.path);
  const office = (fy: number, c: string) => offices.get(fy)?.get(c) ?? 0;
  const rowsOf = (fy: number) => totals.get(fy)!.rows;
  const odot = (fy: number) => agencyRows.get(fy)?.get(OR_ODOT) ?? 0;
  const heldBack = Object.keys(OR_HELD_BACK).map(Number);
  const firstHeld = Math.min(...heldBack);
  const lastHeld = Math.max(...heldBack);
  const jump = rowsOf(OR.firstYear) / rowsOf(lastHeld) - 1;
  const census = (y: number) => aspep.get(y)!.employees;

  const last = years.at(-1)!;
  const lm = meta.get(last.period.year)!;
  const notes = [
    `Fiscal ${firstHeld} to ${lastHeld} are in the State's file but not here. Through fiscal ${lastHeld} the file is one day's roster: each statewide office has one holder, even in fiscal 2015, when the governorship changed hands in February, and in fiscal 2019, when a new secretary of state was appointed in March. From fiscal ${OR.firstYear} it lists everyone who held a position during the year: ${office(2023, "GOVERNOR")} governors in fiscal 2023, ${office(2025, "ATTORNEY GENERAL")} attorneys general and ${office(2025, "SECRETARY OF STATE")} secretaries of state in fiscal 2025, and ${office(2025, "REPRESENTATIVE") + office(2025, "SENATOR")} representatives and senators for 90 seats in fiscal 2025. The file's rows rose ${Math.round(jump * 100)} percent from fiscal ${lastHeld} to ${OR.firstYear} (${num(rowsOf(lastHeld))} to ${num(rowsOf(OR.firstYear))}) in nearly every agency, while Census's count of the state's employees went from ${num(census(lastHeld))} to ${num(census(OR.firstYear))}; the Department of Administrative Services doesn't explain the change, so only the years counted the new way are shown. Fiscal 2017 also lacks most of the Department of Transportation (${num(odot(2017))} rows, against ${num(odot(2016))} in fiscal 2016 and ${num(odot(2018))} in fiscal 2018).`,
    `The Oregon Lottery publishes its employees in a file of its own, which is added here (${num(lm.lotteryRows)} rows in fiscal ${last.period.year}). Its board's commissioners, who draw no salary, are counted as "other" in the schedule.`,
    `Fiscal ${last.period.year} has ${num(lm.sameDay)} rows that the Department of Administrative Services marks "Hire Date and Term Date on Same Day" in every column, with no agency or salary, and ${num(lm.volunteers)} unpaid volunteers in the Governor's office; both are left out.`,
    "Several health licensing boards share one agency number until fiscal 2023 (each has its own from fiscal 2024), so they are kept apart by name. Agency and classification names are written as the State's file writes them.",
    "The file has no appointment type: the service type Temporary appears on at most four rows a year, so temporary appointments aren't counted.",
  ];

  const file = assemblePayroll(
    {
      placeId: OR.placeId,
      name: OR.name,
      kind: "state",
      publisher: OR.publisher,
      yearBasis: OR_BASIS,
      definitions: OR_DEFINITIONS,
      coverage: OR_COVERAGE,
      gaps: OR_GAPS,
      aspepBand: OR_ASPEP_BAND,
      // full_part_time is a published schedule; there is no appointment type.
      // Since fiscal 2022 the file lists everyone who held a position during the year.
      fields: { schedule: { kind: "published" }, temporary: false, headcount: { kind: "year" } },
      notes,
    },
    years,
    (y) => ({
      headcount: {
        sourceId: OR.sourceId(y.period.year),
        query: `Salaries of State Agencies (4cmg-5yp4), SoQL: ${rowsQuery(y.period.year)}; each group's n rows counted, with the Lottery's rows for the year (a4i6-ntr6); rows marked "${"Hire Date and Term Date on Same Day"}" and volunteers left out`,
      },
      wages: {
        sourceId: OR.sourceId(y.period.year),
        query:
          "The file has no wages paid (no regular, overtime or other pay column); only annual_salary, each position's yearly pay rate",
      },
    }),
    reconciliation,
  );

  const das =
    "Oregon Department of Administrative Services, Salaries of State Agencies - Multi-Year Report";
  const lot = "Oregon Lottery, Salaries of Lottery Employees - Multi-Year Report";
  const sources: Source[] = [
    {
      id: OR.pageSourceId,
      name: das,
      dataset:
        "The Oregon Open Data Portal page for the dataset, with DAS's description, column descriptions and data dictionary",
      url: OR.page,
      coversYear: OR.lastYear,
      retrieved: o.today,
      sha256: null,
      terms: OR_TERMS,
    },
    {
      id: OR.totalsSourceId,
      name: das,
      dataset: `Rows and annual salaries summed by fiscal year on the Oregon Open Data Portal (SoQL: ${totalsQuery})`,
      url: raw.totals.entry.url,
      coversYear: OR.lastYear,
      retrieved: raw.totals.entry.retrieved,
      sha256: raw.totals.entry.sha256,
      terms: OR_TERMS,
    },
    {
      id: OR.agenciesSourceId,
      name: das,
      dataset: `Rows by fiscal year and agency number on the Oregon Open Data Portal (SoQL: ${agenciesQuery})`,
      url: raw.agencies.entry.url,
      coversYear: OR.lastYear,
      retrieved: raw.agencies.entry.retrieved,
      sha256: raw.agencies.entry.sha256,
      terms: OR_TERMS,
    },
    {
      id: OR.officesSourceId,
      name: das,
      dataset: `Rows for the statewide offices and legislative seats by fiscal year on the Oregon Open Data Portal (SoQL: ${officesQuery})`,
      url: raw.offices.entry.url,
      coversYear: OR.lastYear,
      retrieved: raw.offices.entry.retrieved,
      sha256: raw.offices.entry.sha256,
      terms: OR_TERMS,
    },
    {
      id: OR.lotterySourceId,
      name: lot,
      dataset: `The Lottery's salary rows for fiscal ${OR.firstYear} to ${OR.lastYear}, grouped by year, agency, classification, schedule, service type and salary with a count (SoQL: ${lotteryQuery})`,
      url: raw.lottery.entry.url,
      coversYear: OR.lastYear,
      retrieved: raw.lottery.entry.retrieved,
      sha256: raw.lottery.entry.sha256,
      terms: OR_TERMS,
    },
    {
      id: OR.lotteryTotalsSourceId,
      name: lot,
      dataset: `Rows and salaries summed by fiscal year on the Oregon Open Data Portal (SoQL: ${lotteryTotalsQuery})`,
      url: raw.lotteryTotals.entry.url,
      coversYear: OR.lastYear,
      retrieved: raw.lotteryTotals.entry.retrieved,
      sha256: raw.lotteryTotals.entry.sha256,
      terms: OR_TERMS,
    },
    ...raw.years.map((r) => ({
      id: OR.sourceId(r.fy),
      name: das,
      dataset: `Salary rows for fiscal year ${r.fy} (July 1, ${r.fy - 1} to June 30, ${r.fy}), grouped by agency, classification, full or part time, service type and annual salary with a count; the file has no names`,
      url: r.entry.url,
      coversYear: r.fy,
      retrieved: r.entry.retrieved,
      sha256: r.entry.sha256,
      terms: OR_TERMS,
    })),
  ];
  // The page source keeps its first retrieval date: reruns don't rewrite it.
  const sourcesPath = `${o.repoRoot}/data/sources/payroll-${OR.code}.json`;
  const known = existsSync(sourcesPath)
    ? (JSON.parse(readFileSync(sourcesPath, "utf8")) as Source[])
    : [];
  const page = known.find((s) => s.id === OR.pageSourceId);
  if (page !== undefined) sources[0] = page;

  for (const r of file.reconciliation.filter((c) => c.check.startsWith("aspep")))
    console.log(`${r.check} ${r.year}: ${r.ratio} (${num(r.ours)} / ${num(r.theirs)})`);
  await writePayroll(o.repoRoot, OR.code, file, sources);
  const fails = file.reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/payroll/${OR.placeId}.json: ${file.years.length} years, ${file.latest.agencies.length} agencies, ${file.latest.jobs.length} job titles; ${file.reconciliation.length} checks, ${fails.length} failed`,
  );
}

if (process.argv[1]?.endsWith("run.ts"))
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
