// Missouri payroll: npx tsx pipeline/payroll/mo/run.ts [--offline]
// Reads the Office of Administration's State Employee Pay datasets (config.ts) for calendar 2007 to
// 2025 and writes data/payroll/29.json and data/sources/payroll-mo.json. --offline builds from the
// cached files only and rewrites nothing when nothing changed.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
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
  datasetOf,
  EMERGENCY_TITLE,
  MO,
  MO_ASPEP_BAND,
  MO_COVERAGE,
  MO_DEFINITIONS,
  MO_GAPS,
  MO_TERMS,
  MO_WAGE_BAND,
  rowsQuery,
  totalsQuery,
} from "./config.ts";
import { fetchMissouri } from "./fetch.ts";
import {
  moYearRows,
  readMoFile,
  readMoTotals,
  type MoTotals,
  type MoYearFile,
  type MoYearRows,
} from "./read.ts";

const BASIS: YearBasis = { kind: "calendar" };
const f = (n: number) => Math.round(n).toLocaleString("en-US");
const millions = (n: number) => `$${f(n / 1e6)} million`;
const usd = (n: number) => `$${f(n)}`;
const range = (xs: number[], digits = 2) =>
  `${Math.min(...xs).toFixed(digits)} to ${Math.max(...xs).toFixed(digits)}`;

/** Census's higher-education lines for the state government, by year. */
export function censusHigherEd(
  repoRoot: string,
): Map<number, { employees: number; marchPayroll: number }> {
  const path = join(repoRoot, "data", "workforce", `${MO.placeId}.json`);
  const file = validateWorkforceFile(JSON.parse(readFileSync(path, "utf8")), path);
  const out = new Map<number, { employees: number; marchPayroll: number }>();
  for (const r of file.records) {
    if (r.scope !== "state_government" || r.byFunction.kind !== "value") continue;
    const lines = r.byFunction.lines as Record<
      string,
      { ft: number; pt: number; ftPay: number; ptPay: number } | undefined
    >;
    let employees = 0;
    let marchPayroll = 0;
    for (const k of ["higher_education_instruction", "higher_education_other"]) {
      const l = lines[k];
      if (l === undefined) throw new Error(`Census ${r.year}: no ${k} line`);
      employees += l.ft + l.pt;
      marchPayroll += l.ftPay + l.ptPay;
    }
    out.set(r.year, { employees, marchPayroll });
  }
  return out;
}

async function main(): Promise<void> {
  const o = payrollRunOptions(MO.code);
  const raw = await fetchMissouri(o);
  writeManifest(o, MO.code);

  const files: MoYearFile[] = [];
  const totals = new Map<number, MoTotals>();
  for (const r of raw.years) {
    const file = await readMoFile(r.rows.path, r.year);
    const t = readMoTotals(r.totals.path, r.year);
    // The answer must hold every row the portal counts, and only this year's.
    if (t.rows !== file.rows.length)
      throw new Error(`${r.year}: ${file.rows.length} rows read, the portal counts ${t.rows}`);
    if (t.first !== String(r.year) || t.last !== String(r.year))
      throw new Error(`${r.year}: rows carry calendar years ${t.first} to ${t.last}`);
    files.push(file);
    totals.set(r.year, t);
  }

  const years: YearResult[] = [];
  const meta = new Map<number, Omit<MoYearRows, "positions" | "earnings">>();
  for (const file of files) {
    const y = file.year;
    const period = yearPeriod(BASIS, y);
    const rows = moYearRows(file);
    const res = aggregateYear({
      period,
      headcountDate: period.periodEnd,
      positions: rows.positions,
      earnings: rows.earnings,
      // Each row is one agency and title's pay for the year; a person's rows add up.
      dedupe: "sum",
      detail: y === MO.lastYear,
    });
    const { positions: _p, earnings: _e, ...m } = rows;
    meta.set(y, m);
    years.push(res);
    console.log(
      `${y}: ${file.rows.length} rows, ${rows.people} people, ${res.headcount} held a position, ${res.peoplePaid} paid, wages $${(res.wages.total / 1e6).toFixed(1)}M, median paid $${res.medianWagesPaid}, ${rows.multiRow} with two rows or more, ${rows.multiAgency} in two agencies, ${rows.notPaid} netting to zero or less, ${file.negatives} negative rows, ${res.agencies.length} agencies`,
    );
  }

  const reconciliation: PayrollReconciliation[] = [];
  for (const [i, y] of years.entries()) {
    const yr = y.period.year;
    const file = files[i]!;
    const t = totals.get(yr)!;
    const m = meta.get(yr)!;
    reconciliation.push(
      wageSplitCheck(y, MO.sourceId(yr)),
      sourceTotalCheck(
        y,
        Math.round(file.totalCents / 100),
        MO.sourceId(yr),
        "the file's year-to-date gross pay column, as written",
      ),
      treeSumCheck(y, MO.sourceId(yr)),
      publishedCheck(
        yr,
        y.wages.total,
        Math.round(t.totalCents / 100),
        1,
        `The portal's own sum of year-to-date gross pay for ${yr}, against total wages`,
        MO.totalsSourceId(yr),
      ),
      publishedCheck(
        yr,
        m.people,
        t.named + t.protected,
        0,
        `The portal's own count of distinct names for ${yr}, plus the rows whose name is withheld, against the people read`,
        MO.totalsSourceId(yr),
      ),
    );
  }
  const aspep = aspepFigures(o.repoRoot, MO.placeId);
  reconciliation.push(
    ...aspepChecks(years, aspep, MO_ASPEP_BAND, MO_WAGE_BAND, "state government"),
  );

  // ---- Notes, measured from the files ----
  const higherEd = censusHigherEd(o.repoRoot);
  const last = years.at(-1)!;
  const ly = last.period.year;
  const lm = meta.get(ly)!;
  const lt = totals.get(ly)!;
  const detail = last.detail!;
  const head = reconciliation.filter((r) => r.check === "aspep_headcount");
  const wageRatios = reconciliation.filter((r) => r.check === "aspep_payroll").map((r) => r.ratio!);
  const ratios = head.map((r) => r.ratio!);
  const aspepYears = head.map((r) => r.year);
  const firstAspep = Math.min(...aspepYears);
  const noHigher = aspepYears.map((yr) => {
    const a = aspep.get(yr)!;
    const h = higherEd.get(yr)!;
    const y = years.find((x) => x.period.year === yr)!;
    return {
      year: yr,
      head: y.headcount / (a.employees - h.employees),
      wages: y.wages.total / (a.marchPayroll - h.marchPayroll),
    };
  });
  const lastHigher = higherEd.get(ly)!;
  const lastAspep = aspep.get(ly)!;
  const allNotPaid = [...meta.values()].map((m) => m.notPaid);
  const protectedRows = [...totals.values()].map((t) => t.protected);
  const negatives = files.map((x) => x.negatives);
  const noAgency = files.filter((x) => x.noAgency > 0);
  const by = (y: number) => years.find((x) => x.period.year === y)!;
  const agencyN = (y: number, name: string) => by(y).agencies.find((a) => a.name === name)?.n ?? 0;
  const rowsOf = (y: number) => files.find((x) => x.year === y)!.rows.length;
  const emergency = (y: number) => meta.get(y)!.emergency;
  const quiet = [...meta.entries()].sort((a, b) => a[1].emergency - b[1].emergency)[0]!;
  const busiest = [...meta.entries()].sort((a, b) => b[1].emergency - a[1].emergency)[0]!;

  const notes = [
    `The file gives each person's gross pay for the whole year in each agency and title, and has no active flag or end date, so the headcount is everyone who held a position during the year: everyone whose rows net to more than zero. Of the ${f(lm.people)} people in the ${ly} file, ${f(last.headcount)} were; ${f(lm.notPaid)} ${lm.notPaid === 1 ? "person" : "people"} had only corrections that net to zero or less (${range(allNotPaid, 0)} a year). Negative rows are corrections of earlier pay and are counted as written (${range(negatives, 0)} rows a year); they are in the year's wages either way.`,
    `The file has no employee ID: a person's rows are tied together by name within a year. That is done on the State's portal (data.mo.gov), and only an opaque row identifier comes back; no name is read or stored. Two employees with the same name are counted as one. The ${ly} file has ${f(lt.rows)} rows and ${f(lt.named)} distinct names; ${f(lm.multiRow)} names have two rows or more, mostly people who changed title or agency during the year (${f(lm.multiAgency)} were paid by two agencies or more). A person with several rows is counted once, in the agency and title that paid them the most, with all their pay. The State withholds the names of some public-safety employees (${range(protectedRows, 0)} rows a year); each of those rows is counted as its own person.`,
    `The file gives one gross pay figure, so overtime and other pay can't be told from regular pay, and no pay rate, hire date or full- or part-time field. Wages here are that gross pay; the median is of what each person was paid in the year, so it includes people who worked only part of it.`,
    `Rows per person jump in 2020 (${f(rowsOf(2020))} rows, against ${f(rowsOf(2019))} in 2019 and ${f(rowsOf(2021))} in 2021) as the State renamed many job titles during the year (for example "CORRECTIONS OFCR I" to "CORRECTIONAL OFFICER"): people paid under both titles have a row for each. People and wages don't jump, since a person's rows are added together, and each person is counted in the title that paid them the most. Agencies and titles are written as each year's file writes them.`,
    `Agencies follow the State's reorganizations: the National Guard (the Office of the Adjutant General) is listed apart from 2023 (${f(agencyN(2023, "NATIONAL GUARD"))} people), its staff and titles having been under Public Safety until 2022 (Public Safety falls from ${f(agencyN(2022, "PUBLIC SAFETY"))} people to ${f(agencyN(2023, "PUBLIC SAFETY"))}); workforce programs moved from Economic Development to Higher Education and Workforce Development in 2019.${noAgency.length === 0 ? "" : ` ${noAgency.map((x) => `${x.year}'s file has ${x.noAgency} ${x.noAgency === 1 ? "row" : "rows"} with no agency`).join("; ")}, counted under "Agency not given".`}`,
    `Census counts the public universities and colleges as part of the state government (${f(lastHigher.employees)} of its ${f(lastAspep.employees)} Missouri state employees in March ${ly}, and ${millions(lastHigher.marchPayroll)} of its ${millions(lastAspep.marchPayroll)} March payroll); they run their own payrolls and aren't in this file. So the file's headcount is ${range(ratios)} times Census's state government count in ${firstAspep} to ${ly}, and ${range(noHigher.map((x) => x.head))} times Census's count without higher education: above it, because the file counts everyone who held a position at any time in the year, while Census counts one March pay period. The year's gross pay is ${range(wageRatios, 1)} times Census's one-month March payroll, and ${range(
      noHigher.map((x) => x.wages),
      1,
    )} times it without higher education.`,
    `The headcount rises in years of declared emergencies. The Adjutant General's office (under Public Safety until 2022, then the National Guard) pays people for short emergency service under the title "${EMERGENCY_TITLE}", most likely National Guard members called to state active duty for floods, storms and other emergencies; they count as having held a position that year. People counted under that title: ${[2011, 2014, 2017, 2020, ly].map((y) => `${f(emergency(y))} in ${y}`).join(", ")}, against ${quiet[1].emergency === 0 ? "none" : f(quiet[1].emergency)} in ${quiet[0]}; in ${busiest[0]} they were paid ${usd(busiest[1].emergencyCents / 100 / busiest[1].emergency)} each on average for that service.`,
    `The largest agencies in ${ly}: ${detail.agencies
      .slice(0, 4)
      .map((a) => `${a.name} (${f(a.n)} people, ${millions(a.wages)})`)
      .join(
        ", ",
      )}. Each year's rows and gross pay equal the portal's own count and sum; calendar years 2007 to 2011 come before Census's figures in this site, so they have no Census comparison.`,
  ];

  const file = assemblePayroll(
    {
      placeId: MO.placeId,
      name: MO.name,
      kind: "state",
      publisher: MO.publisher,
      yearBasis: BASIS,
      definitions: MO_DEFINITIONS,
      coverage: MO_COVERAGE,
      gaps: MO_GAPS,
      aspepBand: MO_ASPEP_BAND,
      // No full- or part-time field and no appointment type. The file gives each person's pay
      // for the year, so the headcount is everyone who held a position during it.
      fields: { schedule: { kind: "none" }, temporary: false, headcount: { kind: "year" } },
      notes,
    },
    years,
    (y) => ({
      headcount: {
        sourceId: MO.sourceId(y.period.year),
        query: `${y.period.year} State Employee Pay (data.mo.gov dataset ${datasetOf(y.period.year)}), SoQL: ${rowsQuery(y.period.year)}; people (each person key counted once) whose year-to-date gross pay nets to more than zero`,
      },
      wages: {
        sourceId: MO.sourceId(y.period.year),
        query: "The same rows: the year-to-date gross pay column summed, everyone paid in the year",
      },
    }),
    reconciliation,
  );

  const name = "Missouri Office of Administration, State Employee Pay (data.mo.gov)";
  const sources: Source[] = [
    {
      id: MO.pageSourceId,
      name,
      dataset:
        "The portal's page for 2025 State Employee Pay, with the Office of Administration's description; one dataset per calendar year from 2007",
      url: MO.page,
      coversYear: MO.lastYear,
      retrieved: o.today,
      sha256: null,
      terms: MO_TERMS,
    },
    ...raw.years.map((r) => ({
      id: MO.sourceId(r.year),
      name,
      dataset: `${r.year} State Employee Pay (dataset ${datasetOf(r.year)}), calendar ${r.year} (January 1 to December 31, ${r.year}): agency, position title and year-to-date gross pay without names, with a person key computed on data.mo.gov`,
      url: r.rows.entry.url,
      coversYear: r.year,
      retrieved: r.rows.entry.retrieved,
      sha256: r.rows.entry.sha256,
      terms: MO_TERMS,
    })),
    ...raw.years.map((r) => ({
      id: MO.totalsSourceId(r.year),
      name,
      dataset: `${r.year} State Employee Pay (dataset ${datasetOf(r.year)}): the portal's own count of rows, sum of gross pay and count of distinct names (SoQL: ${totalsQuery})`,
      url: r.totals.entry.url,
      coversYear: r.year,
      retrieved: r.totals.entry.retrieved,
      sha256: r.totals.entry.sha256,
      terms: MO_TERMS,
    })),
  ];
  // The page source keeps its first retrieval date: reruns don't rewrite it.
  const sourcesPath = `${o.repoRoot}/data/sources/payroll-${MO.code}.json`;
  const known = existsSync(sourcesPath)
    ? (JSON.parse(readFileSync(sourcesPath, "utf8")) as Source[])
    : [];
  const page = known.find((s) => s.id === MO.pageSourceId);
  if (page !== undefined) sources[0] = page;

  for (const r of file.reconciliation.filter((c) => c.check.startsWith("aspep")))
    console.log(`${r.check} ${r.year}: ${r.ratio} (${f(r.ours)} / ${f(r.theirs)})`);
  for (const x of noHigher)
    console.log(
      `without higher ed ${x.year}: head ${x.head.toFixed(3)}, wages ${x.wages.toFixed(2)}`,
    );
  for (const n of notes) console.log(`NOTE: ${n}`);
  await writePayroll(o.repoRoot, MO.code, file, sources);
  const fails = file.reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/payroll/${MO.placeId}.json: ${file.years.length} years, ${file.latest.agencies.length} agencies, ${file.latest.jobs.length} job titles; ${file.reconciliation.length} checks, ${fails.length} failed`,
  );
}

if (process.argv[1]?.endsWith("run.ts"))
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
