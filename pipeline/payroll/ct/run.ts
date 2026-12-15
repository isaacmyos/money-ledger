// Connecticut payroll: npx tsx pipeline/payroll/ct/run.ts [--offline]
// Reads the Comptroller's State Employee Payroll Data (data.ct.gov 9m78-yc88, config.ts) for
// calendar 2015 to 2025 and writes data/payroll/09.json and data/sources/payroll-ct.json. --offline
// builds from the cached files only and rewrites nothing when nothing changed.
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
  CT,
  CT_ASPEP_BAND,
  CT_COVERAGE,
  CT_DEFINITIONS,
  CT_GAPS,
  CT_TERMS,
  CT_WAGE_BAND,
  decemberQuery,
  payQuery,
  totalsQuery,
} from "./config.ts";
import { fetchCt } from "./fetch.ts";
import { readCtAgencyNames, readCtDecember, readCtPay, toCents } from "./read.ts";

const BASIS: YearBasis = { kind: "calendar" };
const NAME =
  "Connecticut Office of the State Comptroller, State Employee Payroll Data Calendar Year 2015 through Present (data.ct.gov)";
const decemberSourceId = (y: number) => `${CT.sourceId(y)}-december`;
const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const millions = (cents: number) => `$${(cents / 1e8).toFixed(1)} million`;
const f = (n: number) => n.toLocaleString("en-US");

export interface CtTotals {
  rows: number;
  regular: number;
  overtime: number;
  other: number;
  gross: number;
}

/** The portal's own sums by calendar year (totals.json), in cents. */
export function readCtTotals(path: string): Map<number, CtTotals> {
  const rows = JSON.parse(readFileSync(path, "utf8")) as Record<string, string>[];
  return new Map(
    rows.map((r) => {
      const where = `CT totals ${r.calendar_year}`;
      return [
        Number(r.calendar_year),
        {
          rows: Number(r.row_count),
          regular: toCents(r.regular_pay ?? "", where),
          overtime: toCents(r.overtime_pay ?? "", where),
          other: toCents(r.other_pay ?? "", where),
          gross: toCents(r.gross_pay ?? "", where),
        },
      ];
    }),
  );
}

interface YearMeta {
  records: number;
  persons: number;
  splitRecords: number;
  decRecords: number;
  active: number;
  terminated: number;
  noRegular: number;
  noHire: number;
  residualCents: number;
  otherCents: number;
  byClass: Map<string, number>;
}

async function main(): Promise<void> {
  const o = payrollRunOptions(CT.code);
  const raw = await fetchCt(o);
  writeManifest(o, CT.code);

  const totals = readCtTotals(raw.totals.path);
  const agencyNames = await readCtAgencyNames(raw.years.map((r) => r.december.path));
  const years: YearResult[] = [];
  const meta = new Map<number, YearMeta>();
  for (const r of raw.years) {
    const period = yearPeriod(BASIS, r.year);
    const pay = await readCtPay(r.pay.path, r.year);
    const portal = totals.get(r.year);
    if (portal === undefined || portal.rows !== pay.checks)
      throw new Error(
        `CT ${r.year}: ${pay.checks} checks summed, the portal counts ${portal?.rows ?? "none"}`,
      );
    const dec = await readCtDecember(
      r.december.path,
      r.year,
      period.periodEnd,
      pay.personOf,
      agencyNames,
    );
    const y = aggregateYear({
      period,
      headcountDate: period.periodEnd,
      positions: dec.positions,
      earnings: pay.earnings,
      // Each row is one employment record's pay (or part of it) for the year: a person's rows add up.
      dedupe: "sum",
      detail: r.year === CT.lastYear,
    });
    const persons = new Set(pay.personOf.values()).size;
    meta.set(r.year, {
      records: pay.personOf.size,
      persons,
      splitRecords: pay.splitRecords,
      decRecords: dec.records,
      active: dec.active,
      terminated: dec.terminated,
      noRegular: dec.noRegular,
      noHire: dec.noHire,
      residualCents: pay.cents.gross - pay.cents.regular - pay.cents.overtime - pay.cents.other,
      otherCents: pay.cents.other,
      byClass: dec.byClass,
    });
    years.push(y);
    console.log(
      `${r.year}: ${f(pay.rows)} pay rows (${f(pay.personOf.size)} records, ${f(persons)} people, ${pay.splitRecords} split), ${f(dec.records)} December records (${f(dec.active)} active, ${dec.terminated} terminated, ${dec.noRegular} no regular, ${dec.noHire} no hire date); ${f(y.headcount)} employees, ${f(y.peoplePaid)} paid, wages $${(y.wages.total / 1e6).toFixed(1)}M (OT $${(y.wages.overtime / 1e6).toFixed(1)}M, other $${(y.wages.other / 1e6).toFixed(1)}M, residual ${millions(pay.cents.gross - pay.cents.regular - pay.cents.overtime - pay.cents.other)}), median FT $${y.fullTimeSalary?.median} (n ${y.fullTimeSalary?.count}), schedule ${JSON.stringify(y.schedule)}, temporary ${y.temporary}, ${y.activeWithoutPay} active without pay`,
    );
  }

  const reconciliation: PayrollReconciliation[] = [];
  for (const y of years) {
    const yr = y.period.year;
    const t = totals.get(yr)!;
    reconciliation.push(
      wageSplitCheck(y, CT.sourceId(yr)),
      sourceTotalCheck(
        y,
        Math.round(t.gross / 100),
        CT.totalsSourceId,
        "the Tot Gross column as the State's portal sums it for the calendar year",
      ),
      treeSumCheck(y, decemberSourceId(yr)),
      publishedCheck(
        yr,
        y.wages.regular,
        Math.round(t.regular / 100),
        1,
        "Regular wages against the Salaries & Wages column as the State's portal sums it for the year",
        CT.totalsSourceId,
      ),
      publishedCheck(
        yr,
        y.wages.overtime,
        Math.round(t.overtime / 100),
        1,
        "Overtime against the Overtime column as the State's portal sums it for the year",
        CT.totalsSourceId,
      ),
    );
  }
  const aspep = aspepFigures(o.repoRoot, CT.placeId);
  for (const y of years) {
    const a = aspep.get(y.period.year);
    if (a !== undefined)
      console.log(
        `${y.period.year} ASPEP: headcount ratio ${(y.headcount / a.employees).toFixed(4)}, wage ratio ${(y.wages.total / a.marchPayroll).toFixed(4)}`,
      );
  }
  reconciliation.push(...aspepChecks(years, aspep, CT_ASPEP_BAND, CT_WAGE_BAND));

  const last = years.at(-1)!;
  const lm = meta.get(last.period.year)!;
  const yr = last.period.year;
  const cls = (c: string) => f(lm.byClass.get(c) ?? 0);
  const other = (y: number) => years.find((x) => x.period.year === y)!.wages.other;
  const notes = [
    censusNote(o.repoRoot, last),
    `The file's identifier is one employment record, not one person: someone with a second job, such as a State employee who also teaches a course, has two. Records are joined into one person on the State's portal by name and original hire date, and only the joined identifier is downloaded, never a name. In ${yr} the file has ${f(lm.records)} records paid during the year, which come to ${f(lm.persons)} people.`,
    `Who was employed on December 31 is worked out from December's paychecks: the file has no active flag. Of the ${f(lm.decRecords)} records paid in December ${yr}, ${f(lm.active)} were paid regular pay and had no termination date on or before December 31; ${f(lm.terminated)} had one (final checks for people who left), and ${f(lm.noRegular)} were paid no regular pay (payouts, overtime-only and reversed checks).`,
    `The count includes the State's student and graduate workers: on December 31, ${yr}, ${cls("Student Laborer")} student laborers, ${f(["UConn Grad Assist Research", "UConn Grad Assist Teach", "UConn Grad Assist R&T", "Graduate Assistants UCHC", "Graduate Assistants CSU"].reduce((s, c) => s + (lm.byClass.get(c) ?? 0), 0))} graduate assistants and ${cls("Special Appointment Higher Ed")} special appointments in higher education (mostly part-time faculty) held records paid in December. Records are counted before people are, so these add up to more than the people they belong to.`,
    `Total gross pay is a little more than the regular, overtime and other columns added up: by ${millions(lm.residualCents)} in ${yr}. The file doesn't say what kind of pay the difference is (many are $100 amounts on a single paycheck), so it is counted as other pay.`,
    `${f(lowRates(last))} of the full-time annual rates in ${yr} are under $20,000, most of them special appointments in higher education (paid by the course), whom the file flags full time; they are shown as the file gives them.`,
    "Calendar 2020 had 27 biweekly paydays (January 3 to December 31), one more than other years, so its wages are about one paycheck higher.",
    `Other pay was ${usd(other(2022))} in 2022, against ${usd(other(2021))} in 2021 and ${usd(other(2023))} in 2023; the file doesn't say why.`,
    "Agencies are matched across years by the first three letters of the file's department ID and named as the latest year names them. The State universities and community colleges are one agency, the Connecticut Board of Regents, in every year: from 2015 to 2023 the file names each campus as an agency under the same code, and in 2024 it merged them.",
    "Departments, the level between agency and job title, are published from 2024 on; the latest year shows them.",
    `The file gives the Judicial Branch's employees no job titles of their own: ${f(judicialEmployees(last))} of them are listed as "JudicialEmployee".`,
  ];

  const file = assemblePayroll(
    {
      placeId: CT.placeId,
      name: CT.name,
      kind: "state",
      publisher: CT.publisher,
      yearBasis: BASIS,
      definitions: CT_DEFINITIONS,
      coverage: CT_COVERAGE,
      gaps: CT_GAPS,
      aspepBand: CT_ASPEP_BAND,
      notes,
    },
    years,
    (y) => ({
      headcount: {
        sourceId: decemberSourceId(y.period.year),
        query: `State Employee Payroll Data (9m78-yc88), SoQL: ${decemberQuery(y.period.year)}; records with December regular pay above zero and no termination date on or before December 31, joined into people by the person key of the year's pay query, each person counted once`,
      },
      wages: {
        sourceId: CT.sourceId(y.period.year),
        query: `State Employee Payroll Data (9m78-yc88), SoQL: ${payQuery(y.period.year)}; sums of regular_pay, overtime_pay and gross_pay, with other pay the rest of gross_pay`,
      },
    }),
    reconciliation,
  );

  const sources: Source[] = [
    {
      id: CT.pageSourceId,
      name: NAME,
      dataset:
        "The dataset's page, with the Comptroller's description and column definitions (what each pay column holds, how the annual rate is figured, and the caveats on hire dates)",
      url: CT.page,
      coversYear: CT.lastYear,
      retrieved: o.today,
      sha256: null,
      terms: CT_TERMS,
    },
    {
      id: CT.totalsSourceId,
      name: NAME,
      dataset: `Rows and the Salaries & Wages, Overtime, Other and Tot Gross columns summed by calendar year on data.ct.gov (SoQL: ${totalsQuery})`,
      url: raw.totals.entry.url,
      coversYear: CT.lastYear,
      retrieved: raw.totals.entry.retrieved,
      sha256: raw.totals.entry.sha256,
      terms: CT_TERMS,
    },
    ...raw.years.flatMap((r) => [
      {
        id: CT.sourceId(r.year),
        name: NAME,
        dataset: `Calendar ${r.year} pay by employment record (no names): regular, overtime, other and total gross pay summed over the year's paychecks, with a person key computed on the portal`,
        url: r.pay.entry.url,
        coversYear: r.year,
        retrieved: r.pay.entry.retrieved,
        sha256: r.pay.entry.sha256,
        terms: CT_TERMS,
      },
      {
        id: decemberSourceId(r.year),
        name: NAME,
        dataset: `Each employment record's paychecks in December ${r.year} (no names): agency, department, job, employee class, full or part time, annual rate, original hire date, termination date and regular pay`,
        url: r.december.entry.url,
        coversYear: r.year,
        retrieved: r.december.entry.retrieved,
        sha256: r.december.entry.sha256,
        terms: CT_TERMS,
      },
    ]),
  ];
  // The page source keeps its first retrieval date: reruns don't rewrite it.
  const sourcesPath = `${o.repoRoot}/data/sources/payroll-${CT.code}.json`;
  const known = existsSync(sourcesPath)
    ? (JSON.parse(readFileSync(sourcesPath, "utf8")) as Source[])
    : [];
  const page = known.find((s) => s.id === CT.pageSourceId);
  if (page !== undefined) sources[0] = page;

  for (const r of file.reconciliation.filter((c) => c.check.startsWith("aspep")))
    console.log(`${r.check} ${r.year}: ${r.ratio} (${usd(r.ours)} / ${usd(r.theirs)})`);
  await writePayroll(o.repoRoot, CT.code, file, sources);
  const fails = file.reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/payroll/${CT.placeId}.json: ${file.years.length} years, ${file.latest.agencies.length} agencies, ${file.latest.jobs.length} job titles; ${file.reconciliation.length} checks, ${fails.length} failed`,
  );
}

/** People in the Judicial Branch's catch-all title in the latest year. */
function judicialEmployees(y: YearResult): number {
  const n = y.detail?.agencies
    .find((a) => a.code === "JUD")
    ?.jobs.find((j) => j.name === "JudicialEmployee")?.n;
  if (n === undefined) throw new Error("No JudicialEmployee title in the Judicial Branch");
  return n;
}

/** Full-time rates under $20,000 in the latest year (the first two salary bins). */
function lowRates(y: YearResult): number {
  const h = y.detail?.place.salaryHist;
  if (h === undefined) throw new Error("The latest year must be built with detail");
  return h[0]! + h[1]!;
}

/**
 * How the file compares with Census's March count, full-time and part-time apart
 * (data/workforce/09.json, Census's totals and function lines).
 */
function censusNote(repoRoot: string, y: YearResult): string {
  const path = `${repoRoot}/data/workforce/${CT.placeId}.json`;
  const w = validateWorkforceFile(JSON.parse(readFileSync(path, "utf8")), path);
  const r = w.records.find((x) => x.scope === "state_government" && x.year === y.period.year);
  const t = r?.totals;
  if (
    r === undefined ||
    t === undefined ||
    t.fullTimeEmployees.kind !== "value" ||
    t.partTimeEmployees.kind !== "value" ||
    r.byFunction.kind !== "value"
  )
    throw new Error(`No Census full- and part-time counts for ${y.period.year}`);
  const L = r.byFunction.lines;
  const higherPt = L.higher_education_instruction.pt + L.higher_education_other.pt;
  const ft = t.fullTimeEmployees.amount;
  const pt = t.partTimeEmployees.amount;
  const ours = y.schedule.partTime + y.schedule.other;
  return `In March ${y.period.year} Census counted ${f(ft)} full-time and ${f(pt)} part-time state government employees in Connecticut, ${f(higherPt)} of the part-time ones in higher education. On December 31 this file has ${f(y.schedule.fullTime)} full-time employees, ${(y.schedule.fullTime / ft).toFixed(2)} times Census's full-time count, and ${f(ours)} part-time, intermittent and seasonal ones, ${(ours / pt).toFixed(2)} times its part-time count: the two sources differ mainly in part-time workers, whom Census counts if they were paid in March.`;
}

if (process.argv[1]?.endsWith("run.ts"))
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
