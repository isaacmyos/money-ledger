// Vermont payroll: npx tsx pipeline/payroll/vt/run.ts [--offline]
// Reads the Department of Human Resources' Total Compensation and Expenses datasets (config.ts) for
// fiscal 2015 to 2026 and writes data/payroll/50.json and data/sources/payroll-vt.json. --offline
// builds from the cached files only and rewrites nothing when nothing changed.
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
  isTemporaryType,
  rowsQuery,
  termsOf,
  totalsQuery,
  VT,
  VT_ASPEP_BAND,
  VT_COVERAGE,
  VT_DEFINITIONS,
  VT_GAPS,
  VT_HELD_BACK,
  VT_TERMS_ODBL,
  VT_WAGE_BAND,
} from "./config.ts";
import { fetchVermont } from "./fetch.ts";
import {
  readVtFile,
  readVtTotals,
  vtYearRows,
  type VtTotals,
  type VtYearFile,
  type VtYearRows,
} from "./read.ts";

const BASIS: YearBasis = { kind: "fiscal", startMonth: 7 };
const f = (n: number) => Math.round(n).toLocaleString("en-US");
const millions = (n: number) => `$${(n / 1e6).toFixed(1)} million`;
const range = (xs: number[], digits = 2) =>
  `${Math.min(...xs).toFixed(digits)} to ${Math.max(...xs).toFixed(digits)}`;

/** Census's higher-education lines for the state government, by year. */
export function censusHigherEd(
  repoRoot: string,
): Map<number, { employees: number; marchPayroll: number }> {
  const path = join(repoRoot, "data", "workforce", `${VT.placeId}.json`);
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
  const o = payrollRunOptions(VT.code);
  const raw = await fetchVermont(o);
  writeManifest(o, VT.code);

  const files: VtYearFile[] = [];
  const totals = new Map<number, VtTotals>();
  for (const r of raw.years) {
    const file = await readVtFile(r.rows.path, r.year);
    const t = readVtTotals(r.totals.path, r.year);
    // The answer must hold every row the portal counts, with the same sums.
    if (t.rows !== file.rows.length)
      throw new Error(
        `fiscal ${r.year}: ${file.rows.length} rows read, the portal counts ${t.rows}`,
      );
    for (const k of ["pay", "overtime", "other", "total"] as const)
      if (t[k] !== file.sums[k])
        throw new Error(`fiscal ${r.year}: ${k} read ${file.sums[k]}, the portal sums ${t[k]}`);
    if (t.unbalanced !== file.unbalanced || t.nonPositive !== file.nonPositive)
      throw new Error(`fiscal ${r.year}: unbalanced or non-positive rows differ from the portal's`);
    files.push(file);
    totals.set(r.year, t);
  }

  const years: YearResult[] = [];
  const meta = new Map<number, Omit<VtYearRows, "positions" | "earnings">>();
  for (const file of files) {
    const y = file.year;
    const period = yearPeriod(BASIS, y);
    const rows = vtYearRows(file);
    const res = aggregateYear({
      period,
      headcountDate: period.periodEnd,
      positions: rows.positions,
      earnings: rows.earnings,
      // Each row is one job record's pay for the year; a person's records add up.
      dedupe: "sum",
      detail: y === VT.lastYear,
    });
    const { positions: _p, earnings: _e, ...m } = rows;
    meta.set(y, m);
    years.push(res);
    console.log(
      `FY${y}: ${file.rows.length} rows, ${rows.people} people, ${res.headcount} held a position, wages $${(res.wages.total / 1e6).toFixed(1)}M (OT ${(res.wages.overtime / 1e6).toFixed(1)}M, other ${(res.wages.other / 1e6).toFixed(1)}M), median paid $${res.medianWagesPaid}, ${rows.multiRow} with several rows, ${rows.multiAgency} in two agencies, ${rows.notPaid} netting to zero or less, ${file.unbalanced} unbalanced rows, ${file.noJobType} without a job type, ${res.agencies.length} agencies, schedule ${JSON.stringify(res.schedule)}, temporary ${res.temporary}`,
    );
  }

  const reconciliation: PayrollReconciliation[] = [];
  for (const [i, y] of years.entries()) {
    const yr = y.period.year;
    const file = files[i]!;
    const t = totals.get(yr)!;
    const m = meta.get(yr)!;
    reconciliation.push(
      wageSplitCheck(y, VT.sourceId(yr)),
      sourceTotalCheck(
        y,
        Math.round(file.sums.total / 100),
        VT.sourceId(yr),
        'the file\'s "Total Pay" column, as written',
      ),
      treeSumCheck(y, VT.sourceId(yr)),
      publishedCheck(
        yr,
        y.wages.total,
        Math.round(t.total / 100),
        1,
        `The portal's own sum of total pay for fiscal ${yr}, against total wages`,
        VT.totalsSourceId(yr),
      ),
      publishedCheck(
        yr,
        m.people,
        t.single + t.multiNames,
        0,
        `The portal's own count of records without the multiple-record flag, plus its count of distinct names among flagged records, for fiscal ${yr}, against the people read`,
        VT.totalsSourceId(yr),
      ),
    );
  }
  const aspep = aspepFigures(o.repoRoot, VT.placeId);
  reconciliation.push(
    ...aspepChecks(years, aspep, VT_ASPEP_BAND, VT_WAGE_BAND, "state government"),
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
  const lastAspepYear = Math.max(...aspepYears);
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
  const lastHigher = higherEd.get(lastAspepYear)!;
  const lastAspep = aspep.get(lastAspepYear)!;
  const allNotPaid = [...meta.values()].map((x) => x.notPaid);
  const by = (y: number) => years.find((x) => x.period.year === y)!;
  const fileOf = (y: number) => files.find((x) => x.year === y)!;
  const rowsWith = (y: number, test: (other: number) => boolean) =>
    fileOf(y).rows.filter((r) => test(r.other)).length;
  const bigOther = (y: number) => rowsWith(y, (c) => c >= 100_000);
  const typesOf = (y: number) =>
    new Set(
      fileOf(y)
        .rows.map((r) => r.jobType)
        .filter((t) => t !== ""),
    );
  const tempTypes2015 = [...typesOf(2015)].filter(isTemporaryType);
  const tempTypesLast = [...typesOf(ly)].filter(isTemporaryType).sort();
  const noJobType = files.filter((x) => x.noJobType > 0);
  const withDivisions = detail.agencies.filter((a) => a.divisions !== null).length;
  // The most common other-pay amount of $1,000 or more in a year, and how many records carry it.
  const roundSum = (y: number) => {
    const counts = new Map<number, number>();
    for (const r of fileOf(y).rows)
      if (r.other >= 100_000) counts.set(r.other, (counts.get(r.other) ?? 0) + 1);
    const [amount, n] = [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]!;
    return `$${f(amount / 100)} on ${f(n)} records in fiscal ${y}`;
  };
  const allUnbalanced = files.reduce((s, x) => s + x.unbalanced, 0);

  const notes = [
    `The file gives each job record's pay for the whole fiscal year and has no end date or active flag, so the headcount is everyone who held a position during the year: everyone whose records net to more than zero. Of the ${f(lm.people)} people in the fiscal ${ly} file, ${f(last.headcount)} were; ${f(lm.notPaid)} ${lm.notPaid === 1 ? "person" : "people"} had only corrections that net to zero or less (${range(allNotPaid, 0)} a year), and their amounts are in the year's wages either way.`,
    `The file has no employee ID. The Department of Human Resources flags every record of an employee who had more than one in the year ("Multiple Record": a change of job, several temporary jobs, or a move from one job type to another), so a record without the flag is one person, and flagged records with the same name in the same year are one person. That is worked out on the State's portal (data.vermont.gov), and only an opaque row identifier comes back; no name is read or stored. Two employees with the same name who both had several records in a year count as one. The fiscal ${ly} file has ${f(lt.rows)} records: ${f(lt.single)} without the flag and ${f(lt.rows - lt.single)} flagged, under ${f(lt.multiNames)} names; ${f(lm.multiAgency)} people were paid by two of the site's agencies or more. A person with several records is counted once, in their main job, with all their pay.`,
    `Agencies are the publisher's own: where its "Agency" field names an agency or a branch (the Agency of Human Services, the Agency of Transportation and the other agencies, the Judiciary and the Legislature), the departments under it are its divisions. The rest of the file's "Agency" field is a category, not an employer ("Independent", "Elected" and "Board/Commission/Council"), so each of those departments (Public Safety, Labor, the Attorney General's Office, the Green Mountain Care Board and so on) is an agency of its own, with no division. ${detail.agencies.length} agencies are listed in fiscal ${ly}, ${withDivisions} of them with divisions. Departments are written as each year's file writes them: the Department of Information and Innovation (under the Agency of Administration) became the Agency of Digital Services in fiscal 2018, and Liquor Control and the Lottery Commission were merged into Liquor and Lottery in fiscal 2019.`,
    `The file has no full- or part-time field. Its job type stands in: classified and exempt jobs are the State's permanent positions (most, not all, full-time), and temporary, contractual and General Assembly jobs are the rest. Temporary appointments are every job type beginning "Temporary": one type in fiscal 2015 (${tempTypes2015.join(", ")}), then ${tempTypesLast.length} kinds (${tempTypesLast.join(", ")}). Legislators ("General Assembly", paid a weekly rate during the session) are counted but aren't temporary.${noJobType.length === 0 ? "" : ` Records with no job type (${noJobType.map((x) => `${x.noJobType} in fiscal ${x.year}`).join(", ")}) are read as neither permanent nor temporary.`}`,
    `Other pay rises from fiscal 2021 (${millions(by(2020).wages.other)} in fiscal 2020, ${millions(by(2021).wages.other)} in 2021, ${millions(by(2022).wages.other)} in 2022, ${millions(by(2023).wages.other)} in 2023 and ${millions(by(2024).wages.other)} in 2024), and so do the records with an other-pay amount of $1,000 or more (${f(bigOther(2020))} records in fiscal 2020, ${f(bigOther(2021))} in 2021, ${f(bigOther(2022))} in 2022, ${f(bigOther(2023))} in 2023, ${f(bigOther(2024))} in 2024), many of them the same round sum, as one-time payments would be (${[2021, 2023, 2024].map(roundSum).join(", ")}). The file doesn't say what they were; they are in the year's wages as other pay.`,
    `Fiscal 2009 to 2014 are on the portal in an older dataset ("${VT_HELD_BACK.name}") with other columns, and they are left out. Its total includes expense reimbursements, and the publisher says pay categories were changed within those years: paid leave was moved from other pay to pay, and premium pay for some law-enforcement positions was moved from overtime to pay within fiscal 2013 and 2014 and back to overtime in January 2014, so overtime isn't counted the same way all year.`,
    `Census counts the University of Vermont and the Vermont State Colleges as part of the state government (${f(lastHigher.employees)} of its ${f(lastAspep.employees)} Vermont state employees in March ${lastAspepYear}, and ${millions(lastHigher.marchPayroll)} of its ${millions(lastAspep.marchPayroll)} March payroll); they run their own payrolls and aren't in this file. So the file's headcount is ${range(ratios)} times Census's state government count in fiscal ${firstAspep} to ${lastAspepYear}, and ${range(noHigher.map((x) => x.head))} times Census's count without higher education: above it, because the file counts everyone who held a position at any time in the fiscal year, while Census counts one March pay period. The year's pay is ${range(wageRatios, 1)} times Census's one-month March payroll, and ${range(
      noHigher.map((x) => x.wages),
      1,
    )} times it without higher education. Fiscal ${ly} has no Census figure yet.`,
    `The largest agencies in fiscal ${ly}: ${detail.agencies
      .slice(0, 4)
      .map((a) => `${a.name} (${f(a.n)} people, ${millions(a.wages)})`)
      .join(
        ", ",
      )}. Each year's records, pay, overtime, other pay and total pay equal the portal's own count and sums, and ${allUnbalanced === 0 ? "every record's pay, overtime and other pay add up to its total pay" : `all but ${allUnbalanced} records' pay, overtime and other pay add up to their total pay`}.`,
  ];

  const file = assemblePayroll(
    {
      placeId: VT.placeId,
      name: VT.name,
      kind: "state",
      publisher: VT.publisher,
      yearBasis: BASIS,
      definitions: VT_DEFINITIONS,
      coverage: VT_COVERAGE,
      gaps: VT_GAPS,
      aspepBand: VT_ASPEP_BAND,
      fields: {
        // No full- or part-time field: the job type stands in. No part-time group.
        schedule: {
          kind: "proxy",
          from: "the job type (classified, exempt, temporary, contractual or General Assembly)",
          labels: {
            fullTime: "Classified or exempt",
            partTime: null,
            other: "Temporary, contractual or General Assembly",
          },
        },
        temporary: true,
        // The file gives each record's pay for the year, so the headcount is everyone who held a
        // position during it.
        headcount: { kind: "year" },
      },
      notes,
    },
    years,
    (y) => ({
      headcount: {
        sourceId: VT.sourceId(y.period.year),
        query: `${datasetOf(y.period.year).name} (data.vermont.gov dataset ${datasetOf(y.period.year).id}), SoQL: ${rowsQuery(y.period.year)}; people (each person key counted once) whose total pay nets to more than zero`,
      },
      wages: {
        sourceId: VT.sourceId(y.period.year),
        query:
          'The same rows: "Pay", "Overtime Pay" and "Other Pay" summed (they add up to "Total Pay"), everyone paid in the year',
      },
    }),
    reconciliation,
  );

  const name =
    "Vermont Department of Human Resources, Total Compensation and Expenses (data.vermont.gov)";
  const sources: Source[] = [
    {
      id: VT.pageSourceId,
      name,
      dataset:
        "The portal's page for Total Compensation and Expenses FY2025 - 2026, with the Department of Human Resources' description and column definitions; fiscal 2015 to 2019 and 2020 to 2024 are in two earlier datasets of the same name",
      url: VT.page,
      coversYear: VT.lastYear,
      retrieved: o.today,
      sha256: null,
      terms: VT_TERMS_ODBL,
    },
    ...raw.years.map((r) => ({
      id: VT.sourceId(r.year),
      name,
      dataset: `${datasetOf(r.year).name} (dataset ${datasetOf(r.year).id}), fiscal ${r.year} (July 1, ${r.year - 1} to June 30, ${r.year}): agency, department, job title, job type, pay, overtime pay, other pay and total pay without names, with a person key computed on data.vermont.gov`,
      url: r.rows.entry.url,
      coversYear: r.year,
      retrieved: r.rows.entry.retrieved,
      sha256: r.rows.entry.sha256,
      terms: termsOf(r.year),
    })),
    ...raw.years.map((r) => ({
      id: VT.totalsSourceId(r.year),
      name,
      dataset: `${datasetOf(r.year).name} (dataset ${datasetOf(r.year).id}), fiscal ${r.year}: the portal's own count of records, sums of pay, and counts of unflagged records and of distinct names among flagged records (SoQL: ${totalsQuery(r.year)})`,
      url: r.totals.entry.url,
      coversYear: r.year,
      retrieved: r.totals.entry.retrieved,
      sha256: r.totals.entry.sha256,
      terms: termsOf(r.year),
    })),
  ];
  // The page source keeps its first retrieval date: reruns don't rewrite it.
  const sourcesPath = `${o.repoRoot}/data/sources/payroll-${VT.code}.json`;
  const known = existsSync(sourcesPath)
    ? (JSON.parse(readFileSync(sourcesPath, "utf8")) as Source[])
    : [];
  const page = known.find((s) => s.id === VT.pageSourceId);
  if (page !== undefined) sources[0] = page;

  for (const r of file.reconciliation.filter((c) => c.check.startsWith("aspep")))
    console.log(`${r.check} ${r.year}: ${r.ratio} (${f(r.ours)} / ${f(r.theirs)})`);
  for (const x of noHigher)
    console.log(
      `without higher ed ${x.year}: head ${x.head.toFixed(3)}, wages ${x.wages.toFixed(2)}`,
    );
  for (const n of notes) console.log(`NOTE: ${n}`);
  await writePayroll(o.repoRoot, VT.code, file, sources);
  const fails = file.reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/payroll/${VT.placeId}.json: ${file.years.length} years, ${file.latest.agencies.length} agencies, ${file.latest.jobs.length} job titles; ${file.reconciliation.length} checks, ${fails.length} failed`,
  );
}

if (process.argv[1]?.endsWith("run.ts"))
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
