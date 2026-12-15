// New Jersey payroll: npx tsx pipeline/payroll/nj/run.ts [--offline]
// Reads YourMoney Agency Payroll (data.nj.gov iqwc-r2w7, config.ts) for calendar 2010 to 2025 and
// writes data/payroll/34.json and data/sources/payroll-nj.json. --offline builds from the cached
// files only and rewrites nothing when nothing changed.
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
import { NJ, NJ_ASPEP_BAND, NJ_COVERAGE, NJ_DEFINITIONS, NJ_GAPS, NJ_WAGE_BAND } from "./config.ts";
import { fetchNj, type NjRawYear } from "./fetch.ts";
import { readNjFollowing, readNjTotals, readNjYear, type NjTotals } from "./read.ts";

const BASIS: YearBasis = { kind: "calendar" };
const TERMS =
  "Open data published by the State of New Jersey on data.nj.gov (attribution: NJ Office of Management and Budget); no license is stated on the dataset, so it is reused as a public record with attribution";
const NAME = "New Jersey Office of Management and Budget, YourMoney Agency Payroll (data.nj.gov)";
const totalsSourceId = (y: number) => `${NJ.sourceId(y)}-totals`;
const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

interface YearMeta {
  rows: number;
  totalColumnCents: number;
  departmentNotGiven: number;
  hireAfterHeadcount: number;
  totals: NjTotals;
  hire1995: number;
}

async function main(): Promise<void> {
  const o = payrollRunOptions(NJ.code);
  const raw = await fetchNj(o);
  writeManifest(o, NJ.code);
  const rawBy = new Map<number, NjRawYear>(raw.map((r) => [r.year, r]));

  const years: YearResult[] = [];
  const meta = new Map<number, YearMeta>();
  for (let y: number = NJ.firstYear; y <= NJ.lastYear; y++) {
    const r = rawBy.get(y)!;
    const next = await readNjFollowing(rawBy.get(y + 1)!.master.path, y + 1);
    const period = yearPeriod(BASIS, y);
    const latest = y === NJ.lastYear;
    const rows = await readNjYear(
      r.master.path,
      y,
      next.paidRegular,
      latest ? next.hired : null,
      period.periodEnd,
    );
    if (rows.asOfDate !== period.periodEnd)
      throw new Error(`NJ ${y}: as of ${rows.asOfDate}, not December 31: a part year`);
    const totals = await readNjTotals(r.totals.path, y);
    if (totals.master.rows !== rows.rows || totals.master.ids !== rows.rows)
      throw new Error(
        `NJ ${y}: read ${rows.rows} MASTER rows, the portal counts ${totals.master.rows}`,
      );
    const hire1995 = latest
      ? rows.positions.filter((p) => p.active && p.hired === "1995-01-01").length
      : 0;
    const res = aggregateYear({
      period,
      headcountDate: period.periodEnd,
      positions: rows.positions,
      earnings: rows.earnings,
      // One MASTER row per person per year (checked in read.ts): yearly totals, never parts.
      dedupe: "identical-repeats",
      detail: latest,
    });
    meta.set(y, {
      rows: rows.rows,
      totalColumnCents: rows.totalColumnCents,
      departmentNotGiven: rows.departmentNotGiven,
      hireAfterHeadcount: rows.hireAfterHeadcount,
      totals,
      hire1995,
    });
    years.push(res);
    console.log(
      `${y}: ${res.headcount} employees on December 31, ${res.peoplePaid} paid, wages $${(res.wages.total / 1e6).toFixed(1)}M (OT $${(res.wages.overtime / 1e6).toFixed(1)}M), median FT $${res.fullTimeSalary?.median}, ${res.activeWithoutPay} active without pay, ${rows.departmentNotGiven} department not given, ${res.earningsRepeats} repeats, ${res.earningsMerged} merged`,
    );
  }

  const reconciliation: PayrollReconciliation[] = [];
  for (const y of years) {
    const yr = y.period.year;
    const m = meta.get(yr)!;
    reconciliation.push(
      wageSplitCheck(y, NJ.sourceId(yr)),
      sourceTotalCheck(
        y,
        Math.round(m.totalColumnCents / 100),
        NJ.sourceId(yr),
        "the MASTER rows' MASTER_YTD_EARNINGS column",
      ),
      treeSumCheck(y, NJ.sourceId(yr)),
      publishedCheck(
        yr,
        y.wages.total,
        Math.round(m.totals.detail.earnings),
        1,
        "Total wages against the DETAIL rows' YTD_EARNINGS (pay by paying department and section), summed by the portal",
        totalsSourceId(yr),
      ),
      publishedCheck(
        yr,
        y.wages.overtime,
        Math.round(m.totals.detail.overtime),
        1,
        "Overtime against the DETAIL rows' OVERTIME_PAYMENTS, summed by the portal",
        totalsSourceId(yr),
      ),
    );
  }
  const aspep = aspepFigures(o.repoRoot, NJ.placeId);
  for (const y of years) {
    const a = aspep.get(y.period.year);
    if (a !== undefined)
      console.log(
        `${y.period.year} ASPEP: headcount ratio ${(y.headcount / a.employees).toFixed(4)}, wage ratio ${(y.wages.total / a.marchPayroll).toFixed(4)}`,
      );
  }
  reconciliation.push(...aspepChecks(years, aspep, NJ_ASPEP_BAND, NJ_WAGE_BAND));

  const last = years.at(-1)!;
  const lm = meta.get(last.period.year)!;
  const notes = [
    censusNote(o.repoRoot, last),
    `The file has no flag for who was still employed on December 31, so the count is of people paid in the year who were also paid regular pay the next year, matched by their payroll number. Of the ${last.peoplePaid.toLocaleString("en-US")} people paid in ${last.period.year}, ${last.headcount.toLocaleString("en-US")} were paid regular pay again from January to September ${last.period.year + 1}; the rest left during ${last.period.year}, or were paid only a final check or a payout afterwards.`,
    "Wages are counted by the date they were paid. In 2015 salaried employees' regular pay came to about 103 percent of their salaries, against 99 to 100 percent in other years, which fits one extra biweekly payday falling in that year; 2016's lower total is the return to the usual number.",
    `In 2018 retroactive pay (raises paid for an earlier period) came to ${usd(retroactive(meta, 2018))}, against ${usd(retroactive(meta, 2017))} in 2017, which is why other pay more than doubled that year.`,
    `The file gives the department as "null" for ${depNull(meta)}; they are shown as "Department not given". Most of the 2017 ones are listed the next year under Health and Senior Services, and most of the rest under Human Services.`,
    `Years of service come from the original employment dates first published in the file for 2026, matched by payroll number. ${lm.hire1995.toLocaleString("en-US")} employees share the date January 1, 1995, which may stand for an earlier date that wasn't recorded, and ${lm.hireAfterHeadcount.toLocaleString("en-US")} have a date after December 31, ${last.period.year}, and are left out of years of service.`,
    'Departments are matched across years by name, as the file writes them; the file still calls the Department of Health "Health and Senior Services".',
    `Calendar ${NJ.linkYear} is published through September 30, ${NJ.linkYear}, and is left out until the year is complete; it is read only to see who was still paid after ${last.period.year}.`,
  ];

  const file = assemblePayroll(
    {
      placeId: NJ.placeId,
      name: NJ.name,
      kind: "state",
      publisher: NJ.publisher,
      yearBasis: BASIS,
      definitions: NJ_DEFINITIONS,
      coverage: NJ_COVERAGE,
      gaps: NJ_GAPS,
      aspepBand: NJ_ASPEP_BAND,
      // No full- or part-time field (the compensation method stands in) and no appointment type.
      fields: {
        schedule: {
          kind: "proxy",
          from: "the compensation method, not a full- or part-time field",
          labels: {
            fullTime: "Annual salary",
            partTime: "Part time",
            other: "Hourly, per diem or none listed",
          },
        },
        temporary: false,
      },
      notes,
    },
    years,
    (y) => {
      const yr = y.period.year;
      return {
        headcount: {
          sourceId: NJ.sourceId(yr),
          query: `data.nj.gov iqwc-r2w7, calendar_year = ${yr}, record_type = 'MASTER' (as of December 31, ${yr}): each PAYROLL_ID that also has MASTER_YTD_REGULAR_PAY above zero in calendar_year = ${yr + 1}, counted once`,
        },
        wages: {
          sourceId: NJ.sourceId(yr),
          query: `data.nj.gov iqwc-r2w7, calendar_year = ${yr}, record_type = 'MASTER': sums of MASTER_YTD_REGULAR_PAY, MASTER_YTD_OVERTIME_PAYMENTS, MASTER_YTD_ALL_OTHER_PAYMENTS and MASTER_YTD_EARNINGS`,
        },
      };
    },
    reconciliation,
  );

  const yearSource = (y: number, retrieved: string, sha256: string, url: string): Source => ({
    id: NJ.sourceId(y),
    name: NAME,
    dataset:
      y === NJ.linkYear
        ? `MASTER rows for calendar ${y} through September 30, ${y} (no names): read only for who was still paid after ${y - 1} and for hire dates`
        : `MASTER rows for calendar ${y} as of December 31, ${y} (no names): each person's department, section, title, pay rate and year-to-date regular, overtime and other pay`,
    url,
    coversYear: y,
    retrieved,
    sha256,
    terms: TERMS,
  });
  const sources: Source[] = [
    {
      id: NJ.pageSourceId,
      name: NAME,
      dataset:
        "The dataset's page, with its description, column definitions and the attached dataset summary (what the file covers and the confidential law enforcement data left out)",
      url: NJ.page,
      coversYear: NJ.lastYear,
      retrieved: o.today,
      sha256: null,
      terms: TERMS,
    },
    ...raw.flatMap((r) => [
      yearSource(r.year, r.master.entry.retrieved, r.master.entry.sha256, r.master.entry.url),
      ...(r.year > NJ.lastYear
        ? []
        : [
            {
              id: totalsSourceId(r.year),
              name: NAME,
              dataset: `The portal's own sums for calendar ${r.year} by record type (MASTER and DETAIL): row counts and every pay column`,
              url: r.totals.entry.url,
              coversYear: r.year,
              retrieved: r.totals.entry.retrieved,
              sha256: r.totals.entry.sha256,
              terms: TERMS,
            },
          ]),
    ]),
  ];
  // The page source keeps its first retrieval date: reruns don't rewrite it.
  const knownPath = `${o.repoRoot}/data/sources/payroll-nj.json`;
  const known = existsSync(knownPath)
    ? (JSON.parse(readFileSync(knownPath, "utf8")) as Source[])
    : [];
  const page = known.find((s) => s.id === NJ.pageSourceId);
  if (page !== undefined) sources[0] = page;

  await writePayroll(o.repoRoot, NJ.code, file, sources);
  const fails = file.reconciliation.filter((r) => r.status === "fail").length;
  console.log(
    `Wrote data/payroll/${NJ.placeId}.json: ${file.years.length} years, ${file.latest.agencies.length} agencies, ${file.latest.jobs.length} job titles; ${file.reconciliation.length} checks, ${fails} failed`,
  );
}

/**
 * How the file compares with Census's March count once higher education and transit, which the
 * file doesn't cover, are set aside (data/workforce/34.json, Census's own function lines).
 */
function censusNote(repoRoot: string, y: YearResult): string {
  const path = `${repoRoot}/data/workforce/${NJ.placeId}.json`;
  const w = validateWorkforceFile(JSON.parse(readFileSync(path, "utf8")), path);
  const r = w.records.find((x) => x.scope === "state_government" && x.year === y.period.year);
  if (r === undefined || r.byFunction.kind !== "value" || r.totals.totalEmployees.kind !== "value")
    throw new Error(`No Census function lines for ${y.period.year}`);
  const L = r.byFunction.lines;
  const n = (k: keyof typeof L) => L[k].ft + L[k].pt;
  const higher = n("higher_education_instruction") + n("higher_education_other");
  const transit = n("transit");
  const all = r.totals.totalEmployees.amount;
  const rest = all - higher - transit;
  const covered = new Set(["higher_education_instruction", "higher_education_other", "transit"]);
  const partTime = Object.entries(L)
    .filter(([k]) => !covered.has(k))
    .reduce((t, [, v]) => t + v.pt, 0);
  const f = (x: number) => x.toLocaleString("en-US");
  return `In March ${y.period.year} Census counted ${f(all)} state government employees in New Jersey, ${f(higher)} of them in higher education and ${f(transit)} in transit, which this file doesn't cover. Without those, Census's count is ${f(rest)}, and the ${f(y.headcount)} people on the payroll on December 31 are ${Math.round((y.headcount / rest) * 100)} percent of it. The difference is the other independent authorities, the part-time workers Census counts in March (${f(partTime)} outside higher education and transit), and people who left or joined between March and December.`;
}

/** Retroactive pay in a year (DETAIL rows), for the notes. */
function retroactive(meta: ReadonlyMap<number, YearMeta>, y: number): number {
  const t = meta.get(y)?.totals;
  if (t === undefined) throw new Error(`${y} missing`);
  return t.detail.retroactive;
}

/** "655 people counted on December 31, 2016, and 6,801 on December 31, 2017". */
function depNull(meta: ReadonlyMap<number, YearMeta>): string {
  const parts = [...meta]
    .filter(([, m]) => m.departmentNotGiven > 0)
    .map(([y, m]) => `${m.departmentNotGiven.toLocaleString("en-US")} on December 31, ${y}`);
  return `some employees counted: ${parts.join(", ")}`;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
