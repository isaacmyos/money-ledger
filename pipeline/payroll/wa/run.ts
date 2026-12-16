// Washington payroll: npx tsx pipeline/payroll/wa/run.ts [--offline]
// Reads OFM's State Employee Salary Database as published on data.wa.gov ("Annual Salary 2010 thru
// 2013", config.ts) and writes data/payroll/53.json and data/sources/payroll-wa.json for calendar
// 2011 to 2013 (2010 held back: `WA_HELD_BACK`). --offline builds from the cached files only and
// rewrites nothing when nothing changed.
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
  isHigherEd,
  rowsQuery,
  totalsQuery,
  WA,
  WA_ASPEP_BAND,
  WA_COVERAGE,
  WA_DEFINITIONS,
  WA_GAPS,
  WA_HELD_BACK,
  WA_REORGANIZED,
  WA_TERMS,
  WA_WAGE_BAND,
  WA_YEARS,
} from "./config.ts";
import { fetchWashington } from "./fetch.ts";
import { readWaFile, readWaMetadata, readWaTotals, waYearRows, type WaYearRows } from "./read.ts";

const BASIS: YearBasis = { kind: "calendar" };
const f = (n: number) => Math.round(n).toLocaleString("en-US");
const millions = (n: number) =>
  `$${(n / 1e6).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} million`;
const billions = (n: number) => `$${(n / 1e9).toFixed(2)} billion`;
const range = (xs: number[], digits = 2) =>
  `${Math.min(...xs).toFixed(digits)} to ${Math.max(...xs).toFixed(digits)}`;

/** Census's higher-education lines for the state government, by year. */
function censusHigherEd(
  repoRoot: string,
): Map<number, { employees: number; marchPayroll: number; hospitals: number }> {
  const path = join(repoRoot, "data", "workforce", `${WA.placeId}.json`);
  const file = validateWorkforceFile(JSON.parse(readFileSync(path, "utf8")), path);
  const out = new Map<number, { employees: number; marchPayroll: number; hospitals: number }>();
  for (const r of file.records) {
    if (r.scope !== "state_government" || r.byFunction.kind !== "value") continue;
    const lines = r.byFunction.lines as Record<
      string,
      { ft: number; pt: number; ftPay: number; ptPay: number } | undefined
    >;
    let employees = 0;
    let marchPayroll = 0;
    const hosp = lines.hospitals;
    if (hosp === undefined) throw new Error(`Census ${r.year}: no hospitals line`);
    for (const k of ["higher_education_instruction", "higher_education_other"]) {
      const l = lines[k];
      if (l === undefined) throw new Error(`Census ${r.year}: no ${k} line`);
      employees += l.ft + l.pt;
      marchPayroll += l.ftPay + l.ptPay;
    }
    out.set(r.year, { employees, marchPayroll, hospitals: hosp.ft + hosp.pt });
  }
  return out;
}

async function main(): Promise<void> {
  const o = payrollRunOptions(WA.code);
  const raw = await fetchWashington(o);
  writeManifest(o, WA.code);

  // The dataset must still be the one config.ts describes.
  const meta = readWaMetadata(raw.metadata.path);
  if (meta.name !== "Annual Salary 2010 thru 2013" || meta.license !== "Public Domain")
    throw new Error(`Dataset metadata changed: ${meta.name}, ${meta.license}`);
  if (!meta.note.includes("total calendar year earnings"))
    throw new Error(`Dataset note changed: ${meta.note}`);

  const file = await readWaFile(raw.rows.path);
  const totals = readWaTotals(raw.totals.path);
  // The answer must hold every row the portal counts.
  if (totals.rows !== file.rows.length)
    throw new Error(`${file.rows.length} rows read, the portal counts ${totals.rows}`);
  if (file.negatives !== 0 || totals.unpaid !== 0)
    throw new Error(`${file.negatives} negative rows, ${totals.unpaid} rows paid in no year`);

  // ---- Every year in the file, so the held-back year's reason is measured ----
  const all = new Map<number, WaYearRows>();
  for (const y of WA.dataYears) all.set(y, waYearRows(file, y));
  const college = (y: number) => {
    const i = (WA.dataYears as readonly number[]).indexOf(y);
    const rows = file.rows.filter((r) => r.agency === WA_HELD_BACK.agency && r.pay[i]! > 0);
    const faculty = rows.filter((r) => /^FACULTY [A-Z]+( SCIENCE)?$/.test(r.title)).length;
    return { rows: rows.length, cents: rows.reduce((s, r) => s + r.pay[i]!, 0), faculty };
  };
  const held = college(WA_HELD_BACK.year);
  const after = college(WA_HELD_BACK.year + 1);
  const after2 = college(WA_HELD_BACK.year + 2);
  // 2010 stays out only while the College's first year is as short as config.ts says.
  if (held.rows > 0.7 * after2.rows || held.cents > 0.85 * after2.cents)
    throw new Error(
      `The Evergreen State College in ${WA_HELD_BACK.year}: ${held.rows} rows, ${held.cents / 100} dollars: review WA_HELD_BACK`,
    );

  const years: YearResult[] = [];
  for (const yr of WA_YEARS) {
    const rows = all.get(yr)!;
    const period = yearPeriod(BASIS, yr);
    const res = aggregateYear({
      period,
      headcountDate: period.periodEnd,
      positions: rows.positions,
      earnings: rows.earnings,
      // Each row is one agency and title's earnings for the year; a person's rows add up.
      dedupe: "sum",
      detail: yr === WA.lastYear,
    });
    years.push(res);
    console.log(
      `${yr}: ${rows.rows} rows, ${rows.people} people, ${res.headcount} held a position, wages $${(res.wages.total / 1e6).toFixed(1)}M, median paid $${res.medianWagesPaid}, ${rows.multiRow} with two rows or more, ${rows.multiAgency} in two agencies, ${res.agencies.length} agencies`,
    );
  }

  const reconciliation: PayrollReconciliation[] = [];
  for (const y of years) {
    const yr = y.period.year;
    const t = totals.years.get(yr)!;
    const rows = all.get(yr)!;
    reconciliation.push(
      wageSplitCheck(y, WA.rowsSourceId),
      sourceTotalCheck(
        y,
        Math.round(file.totalCents.get(yr)! / 100),
        WA.rowsSourceId,
        `the file's Salary${yr} column, as written`,
      ),
      treeSumCheck(y, WA.rowsSourceId),
      publishedCheck(
        yr,
        y.wages.total,
        Math.round(t.totalCents / 100),
        1,
        `The portal's own sum of the Salary${yr} column, against total wages`,
        WA.totalsSourceId,
      ),
      publishedCheck(
        yr,
        rows.people,
        t.names,
        0,
        `The portal's own count of distinct names with earnings in ${yr}, against the people read`,
        WA.totalsSourceId,
      ),
      publishedCheck(
        yr,
        rows.rows,
        t.rows,
        0,
        `The portal's own count of rows with earnings in ${yr}, against the rows read`,
        WA.totalsSourceId,
      ),
    );
  }
  const aspep = aspepFigures(o.repoRoot, WA.placeId);
  reconciliation.push(
    ...aspepChecks(years, aspep, WA_ASPEP_BAND, WA_WAGE_BAND, "state government"),
  );

  // ---- Notes, measured from the files ----
  const higherEd = censusHigherEd(o.repoRoot);
  const last = years.at(-1)!;
  const ly = last.period.year;
  const lr = all.get(ly)!;
  const detail = last.detail!;
  const head = reconciliation.filter((r) => r.check === "aspep_headcount");
  const headRatios = head.map((r) => r.ratio!);
  const wageRatios = reconciliation.filter((r) => r.check === "aspep_payroll").map((r) => r.ratio!);
  const aspepYears = head.map((r) => r.year);
  const firstAspep = Math.min(...aspepYears);
  // People counted in the University of Washington under a nursing title (its medical centers).
  const nursing = (yr: number) => {
    const rows = all.get(yr)!;
    const counted = new Set<string>();
    const primary = new Map<string, string>();
    for (const p of rows.positions)
      if (!primary.has(p.person)) primary.set(p.person, `${p.agency.code}|${p.job}`);
    for (const [person, key] of primary)
      if (key.startsWith("360|") && key.includes("NURSE")) counted.add(person);
    return counted.size;
  };
  const split = aspepYears.map((yr) => {
    const y = years.find((x) => x.period.year === yr)!;
    const a = aspep.get(yr)!;
    const h = higherEd.get(yr)!;
    const he = y.agencies.filter((g) => g.code !== null && isHigherEd(g.code));
    const heN = he.reduce((s, g) => s + g.n, 0);
    const heW = he.reduce((s, g) => s + g.wages, 0);
    return {
      year: yr,
      heN,
      heCensus: h.employees,
      restN: y.headcount - heN,
      restCensus: a.employees - h.employees,
      hospitals: h.hospitals,
      nurses: nursing(yr),
      heWages: heW / h.marchPayroll,
      restWages: (y.wages.total - heW) / (a.marchPayroll - h.marchPayroll),
    };
  });
  const ls = split.find((x) => x.year === ly)!;
  const by = (y: number) => years.find((x) => x.period.year === y)!;
  const agencyN = (y: number, code: string) => by(y).agencies.find((a) => a.code === code)?.n ?? 0;
  const wageOf = (y: number) => by(y).wages.total;

  const notes = [
    `The file gives each person's earnings for the whole calendar year in each agency and job title, and has no active flag or end date, so the headcount is everyone the State paid during the year. The ${ly} file has ${f(lr.rows)} rows with earnings for ${f(lr.people)} people: ${f(lr.multiRow)} people have two rows or more, mostly people who held more than one position or changed title or agency during the year (${f(lr.multiAgency)} were paid by two agencies or more). A person with several rows is counted once, in the agency and title that paid them the most, with all their earnings.`,
    `The file has no employee ID: a person's rows are tied together by name, across all four years of the file. That is done on the State's portal (data.wa.gov), and only an opaque row identifier comes back; no name is read or stored. Two employees with the same name are counted as one. Each year's people equal the portal's own count of distinct names paid that year, and its rows and earnings equal the portal's own count and sum.`,
    `The file gives one figure for each row's year, total earnings, so overtime, premiums and the Department of Transportation's mileage reimbursements can't be told from base pay, and no pay rate, hire date or full- or part-time field. Wages here are those earnings; the median is of what each person was paid in the year, so it includes people who worked only part of it. The State lists no one paid $100 or less in a position, and no student employees of the colleges and universities.`,
    `The file also has calendar ${WA_HELD_BACK.year}, which is left out: it lacks much of The Evergreen State College, with ${f(held.rows)} rows paid ${millions(held.cents / 100)} in ${WA_HELD_BACK.year}, against ${f(after.rows)} rows and ${millions(after.cents / 100)} in ${WA_HELD_BACK.year + 1} and ${f(after2.rows)} rows and ${millions(after2.cents / 100)} in ${WA_HELD_BACK.year + 2}; its regular faculty most of all (${f(held.faculty)} faculty rows in ${WA_HELD_BACK.year}, ${f(after.faculty)} in ${WA_HELD_BACK.year + 1}). The State doesn't say why, and Census's survey in this site starts in 2012, so the year can't be checked. The rest of ${WA_HELD_BACK.year} looks like the later years: ${f(all.get(WA_HELD_BACK.year)!.people)} people paid ${billions(all.get(WA_HELD_BACK.year)!.totalCents / 100)}.`,
    `The State hasn't published later years as a file. Its State Employee Salary Database on fiscal.wa.gov shows recent years in an interactive report, and sends the data as a file only to people who ask for it by email, so this page stops at ${ly}.`,
    `Agencies follow the State's reorganizations, written as each year's file names them: from October 2011, Enterprise Services and Consolidated Technology Services took over General Administration, Personnel, the Public Printer and Information Services (Enterprise Services: ${f(agencyN(2011, WA_REORGANIZED.enterpriseServices))} people in 2011, ${f(agencyN(2012, WA_REORGANIZED.enterpriseServices))} in 2012); the Health Care Authority took over the Medicaid program from Social and Health Services in July 2011 (${f(agencyN(2011, WA_REORGANIZED.healthCareAuthority))} people in 2011, ${f(agencyN(2012, WA_REORGANIZED.healthCareAuthority))} in 2012); and the Liquor Control Board closed the State's liquor stores in June 2012, after Initiative 1183 (${f(agencyN(2011, WA_REORGANIZED.liquor))} people in 2011, ${f(agencyN(2013, WA_REORGANIZED.liquor))} in 2013).`,
    `Unlike most states' payroll files, Washington's includes the universities and colleges, which run their own payrolls, so it covers nearly the whole state government Census counts: the file's headcount is ${range(headRatios)} times Census's state government count in ${firstAspep} to ${ly}, and its year's earnings ${range(wageRatios, 1)} times Census's one-month March payroll. The counts differ in both directions, and the differences nearly cancel: the file counts everyone paid at any time in the year, people who left and seasonal workers included, while Census counts one March pay period; and the file leaves out the colleges' and universities' student employees and the commodity commissions. By agency the two don't line up exactly. In ${ly} the file's universities and colleges paid ${f(ls.heN)} people, against Census's ${f(ls.heCensus)} in higher education and ${f(ls.hospitals)} in hospitals; the University of Washington's medical centers are part of the University in the file (${f(ls.nurses)} of its people paid in ${ly} hold nursing titles), and the State's psychiatric hospitals are part of Social and Health Services. The file's other agencies paid ${f(ls.restN)} people, against Census's ${f(ls.restCensus)} outside higher education.`,
    `The largest agencies in ${ly}: ${detail.agencies
      .slice(0, 4)
      .map((a) => `${a.name} (${f(a.n)} people, ${millions(a.wages)})`)
      .join(
        ", ",
      )}. Wages paid were ${billions(wageOf(2011))} in 2011, ${billions(wageOf(2012))} in 2012 and ${billions(wageOf(2013))} in 2013.`,
  ];

  const payroll = assemblePayroll(
    {
      placeId: WA.placeId,
      name: WA.name,
      kind: "state",
      publisher: WA.publisher,
      yearBasis: BASIS,
      definitions: WA_DEFINITIONS,
      coverage: WA_COVERAGE,
      gaps: WA_GAPS,
      aspepBand: WA_ASPEP_BAND,
      // No full- or part-time field and no appointment type. The file gives each person's
      // earnings for the year, so the headcount is everyone who held a position during it.
      fields: { schedule: { kind: "none" }, temporary: false, headcount: { kind: "year" } },
      notes,
    },
    years,
    (y) => ({
      headcount: {
        sourceId: WA.rowsSourceId,
        query: `Annual Salary 2010 thru 2013 (data.wa.gov dataset ${WA.dataset}), SoQL: ${rowsQuery}; people (each person key counted once) with Salary${y.period.year} above zero`,
      },
      wages: {
        sourceId: WA.rowsSourceId,
        query: `The same rows: the Salary${y.period.year} column summed`,
      },
    }),
    reconciliation,
  );

  const name =
    "Washington Office of Financial Management, State Employee Salary Database (data.wa.gov)";
  const sources: Source[] = [
    {
      id: WA.pageSourceId,
      name,
      dataset:
        "The portal's page for Annual Salary 2010 thru 2013, with OFM's FAQ (June 2014) attached; fiscal.wa.gov's State Employee Salaries page and its \"Personnel Listed in the Database\" notes",
      url: WA.page,
      coversYear: WA.lastYear,
      retrieved: o.today,
      sha256: null,
      terms: WA_TERMS,
    },
    {
      id: WA.metaSourceId,
      name,
      dataset: `Annual Salary 2010 thru 2013 (dataset ${WA.dataset}): the portal's metadata, with the description, columns, license, attribution and the note on what the earnings include`,
      url: raw.metadata.entry.url,
      coversYear: WA.lastYear,
      retrieved: raw.metadata.entry.retrieved,
      sha256: raw.metadata.entry.sha256,
      terms: WA_TERMS,
    },
    {
      id: WA.rowsSourceId,
      name,
      dataset: `Annual Salary 2010 thru 2013 (dataset ${WA.dataset}), calendar 2010 to 2013 (January 1, 2010 to December 31, 2013): agency, job title and each year's earnings without names, with a person key computed on data.wa.gov`,
      url: raw.rows.entry.url,
      coversYear: WA.lastYear,
      retrieved: raw.rows.entry.retrieved,
      sha256: raw.rows.entry.sha256,
      terms: WA_TERMS,
    },
    {
      id: WA.totalsSourceId,
      name,
      dataset: `Annual Salary 2010 thru 2013 (dataset ${WA.dataset}): the portal's own count of rows, sum of each year's earnings and count of distinct names paid each year (SoQL: ${totalsQuery})`,
      url: raw.totals.entry.url,
      coversYear: WA.lastYear,
      retrieved: raw.totals.entry.retrieved,
      sha256: raw.totals.entry.sha256,
      terms: WA_TERMS,
    },
  ];
  // The page source keeps its first retrieval date: reruns don't rewrite it.
  const sourcesPath = `${o.repoRoot}/data/sources/payroll-${WA.code}.json`;
  const known = existsSync(sourcesPath)
    ? (JSON.parse(readFileSync(sourcesPath, "utf8")) as Source[])
    : [];
  const page = known.find((s) => s.id === WA.pageSourceId);
  if (page !== undefined) sources[0] = page;

  for (const r of payroll.reconciliation.filter((c) => c.check.startsWith("aspep")))
    console.log(`${r.check} ${r.year}: ${r.ratio} (${f(r.ours)} / ${f(r.theirs)})`);
  for (const x of split)
    console.log(
      `${x.year}: higher ed ${x.heN} / ${x.heCensus}, rest ${x.restN} / ${x.restCensus}, wages ${x.heWages.toFixed(2)} / ${x.restWages.toFixed(2)}`,
    );
  for (const n of notes) console.log(`NOTE: ${n}`);
  await writePayroll(o.repoRoot, WA.code, payroll, sources);
  const fails = payroll.reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/payroll/${WA.placeId}.json: ${payroll.years.length} years, ${payroll.latest.agencies.length} agencies, ${payroll.latest.jobs.length} job titles; ${payroll.reconciliation.length} checks, ${fails.length} failed`,
  );
}

if (process.argv[1]?.endsWith("run.ts"))
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
