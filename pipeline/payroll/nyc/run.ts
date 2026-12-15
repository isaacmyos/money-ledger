// New York City payroll: npx tsx pipeline/payroll/nyc/run.ts [--offline]
// Reads OPA's Citywide Payroll Data (config.ts) for fiscal 2014 to the latest year and writes
// data/payroll/3651000.json and data/sources/payroll-nyc.json. --offline builds from the cached
// files only and rewrites nothing when nothing changed.
import { existsSync, readFileSync } from "node:fs";
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import { aggregateYear, yearPeriod, type YearResult } from "../lib/aggregate.ts";
import { assemblePayroll, writePayroll } from "../lib/assemble.ts";
import { payrollRunOptions, writeManifest } from "../lib/fetch.ts";
import {
  aspepChecks,
  aspepFigures,
  sourceTotalCheck,
  treeSumCheck,
  wageSplitCheck,
} from "../lib/reconcile.ts";
import type { YearBasis } from "../lib/types.ts";
import {
  NYC,
  NYC_ASPEP_BAND,
  NYC_COVERAGE,
  NYC_DEFINITIONS,
  NYC_GAPS,
  NYC_TERMS,
  NYC_WAGE_BAND,
  agenciesQuery,
  rowsQuery,
  totalsQuery,
} from "./config.ts";
import { fetchNyc } from "./fetch.ts";
import { readNycAgencies, readNycYear, type NycYearRows } from "./read.ts";

const BASIS: YearBasis = { kind: "fiscal", startMonth: 7 };

/** The portal's own sums by year (totals.json), in cents. */
export function readNycTotals(path: string): Map<number, { rows: number; cents: number }> {
  const rows = JSON.parse(readFileSync(path, "utf8")) as Record<string, string>[];
  const cents = (s: string | undefined) => {
    const [whole = "0", frac = ""] = (s ?? "0").split(".");
    const sign = whole.startsWith("-") ? -1 : 1;
    return sign * (Math.abs(Number(whole)) * 100 + Number((frac + "00").slice(0, 2)));
  };
  return new Map(
    rows.map((r) => [
      Number(r.fiscal_year),
      {
        rows: Number(r.rows),
        cents: cents(r.regular) + cents(r.overtime) + cents(r.other),
      },
    ]),
  );
}

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

async function main(): Promise<void> {
  const o = payrollRunOptions(NYC.code);
  const raw = await fetchNyc(o);
  writeManifest(o, NYC.code);

  const agencies = readNycAgencies(raw.agencies.path);
  const totals = readNycTotals(raw.totals.path);
  const years: YearResult[] = [];
  const meta = new Map<number, Omit<NycYearRows, "positions" | "earnings">>();
  for (const r of raw.years) {
    const period = yearPeriod(BASIS, r.fy);
    const rows = await readNycYear(r.path, r.fy, agencies, period.periodEnd);
    const portal = totals.get(r.fy);
    if (portal === undefined || portal.rows !== rows.rows)
      throw new Error(
        `FY${r.fy}: ${rows.rows} rows read, the portal counts ${portal?.rows ?? "none"}`,
      );
    const y = aggregateYear({
      period,
      headcountDate: period.periodEnd,
      positions: rows.positions,
      earnings: rows.earnings,
      // Each row is one position's pay for the year; a person's rows add up.
      dedupe: "sum",
      detail: r.fy === NYC.lastYear,
    });
    const { positions: _p, earnings: _e, ...m } = rows;
    meta.set(r.fy, m);
    years.push(y);
    console.log(
      `FY${r.fy}: ${m.rows} rows, ${y.headcount} employees, ${y.peoplePaid} paid, wages $${(y.wages.total / 1e6).toFixed(1)}M (OT $${(y.wages.overtime / 1e6).toFixed(1)}M, other $${(y.wages.other / 1e6).toFixed(1)}M), median FT $${y.fullTimeSalary?.median} (n ${y.fullTimeSalary?.count}), schedule ${JSON.stringify(y.schedule)}, temporary ${y.temporary}, ${y.activeWithoutPay} active without pay, ${m.namedOnly} rows by name, ${m.badStart} bad starts, ${m.negatives} negatives`,
    );
  }

  const reconciliation: PayrollReconciliation[] = [];
  for (const y of years) {
    const fy = y.period.year;
    reconciliation.push(
      wageSplitCheck(y, NYC.sourceId(fy)),
      sourceTotalCheck(
        y,
        Math.round(totals.get(fy)!.cents / 100),
        NYC.totalsSourceId,
        `regular gross paid, total overtime paid and total other pay as the City's portal sums them for the year`,
      ),
      treeSumCheck(y, NYC.sourceId(fy)),
    );
  }
  reconciliation.push(
    ...aspepChecks(
      years,
      aspepFigures(o.repoRoot, NYC.placeId),
      NYC_ASPEP_BAND,
      NYC_WAGE_BAND,
      "city government",
    ),
  );

  const last = years.at(-1)!;
  const lm = meta.get(last.period.year)!;
  const basisRows = (b: string) => (lm.byBasis.get(b) ?? 0).toLocaleString("en-US");
  const poll = last.agencies.find((a) => a.code === "300");
  const notes = [
    `New York City's file has no full- or part-time field, so the pay basis stands in: per annum positions are full-time, prorated annual ones part-time, and positions paid by the hour or by the day are "intermittent and other". On June 30, ${last.period.year}, the rows on the payroll were ${basisRows("per Annum")} per annum, ${basisRows("Prorated Annual")} prorated annual, ${basisRows("per Hour")} per hour and ${basisRows("per Day")} per day; a person with two rows is in both counts, so they add to more than the number of employees. Some full-time workers are paid by the day or hour (skilled trades on prevailing-wage day rates, full-time school aides), so they are counted as intermittent and other and are left out of full-time salaries.`,
    "The Department of Education is in the file as seven payroll agencies (pedagogical staff, administration, paraprofessionals, hourly support staff, per diem teachers, per session teachers and custodial staff), listed here as the City lists them. A teacher who is also paid per session is counted once, with the pedagogical staff, and all their pay goes with them.",
    `The Board of Elections' poll workers are a payroll agency of their own${poll ? ` (${poll.n.toLocaleString("en-US")} people on June 30, ${last.period.year})` : ""}: they are paid by the hour for election days, but stay on the payroll all year.`,
    `The fiscal ${last.period.year} file gives agencies only by payroll number; their names are the ones the same numbers carry in fiscal ${last.period.year - 1}. Fiscal 2015 to 2017 give only names, which are matched to the payroll numbers they carry in other years, and the fiscal 2014 file writes the Police Department and the District Attorneys without numbers. Agencies keep their payroll number across years, so a renamed agency (Consumer Affairs, now Consumer and Worker Protection) keeps one row.`,
    "Other pay includes retroactive raises, lump sums and settlement amounts (OPA's definition), so it rises in years when labor contracts are settled with back pay, as in fiscal 2020, 2022 and 2024.",
  ];

  const file = assemblePayroll(
    {
      placeId: NYC.placeId,
      name: NYC.name,
      kind: "city",
      publisher: NYC.publisher,
      yearBasis: BASIS,
      definitions: NYC_DEFINITIONS,
      coverage: NYC_COVERAGE,
      gaps: NYC_GAPS,
      aspepBand: NYC_ASPEP_BAND,
      // No full- or part-time field: the pay basis stands in.
      fields: {
        schedule: {
          kind: "proxy",
          from: "the pay basis, not a full- or part-time field",
          labels: {
            fullTime: "Paid per annum",
            partTime: "Prorated annual",
            other: "Paid by the hour or day",
          },
        },
      },
      notes,
    },
    years,
    (y) => ({
      headcount: {
        sourceId: NYC.sourceId(y.period.year),
        query: `Citywide Payroll Data (k397-673e), SoQL: ${rowsQuery(y.period.year)}; rows with status ACTIVE, ON LEAVE, ON SEPARATION LEAVE or SEASONAL, each person key counted once`,
      },
      wages: {
        sourceId: NYC.sourceId(y.period.year),
        query: `The same rows: sums of regular_gross_paid, total_ot_paid and total_other_pay`,
      },
    }),
    reconciliation,
  );

  const sources: Source[] = [
    {
      id: NYC.pageSourceId,
      name: "New York City Office of Payroll Administration, Citywide Payroll Data (Fiscal Year)",
      dataset:
        "The NYC Open Data page for the dataset, with OPA's description, notes and data dictionary",
      url: NYC.page,
      coversYear: NYC.lastYear,
      retrieved: o.today,
      sha256: null,
      terms: NYC_TERMS,
    },
    {
      id: NYC.totalsSourceId,
      name: "New York City Office of Payroll Administration, Citywide Payroll Data (Fiscal Year)",
      dataset: `Rows and regular, overtime and other pay summed by fiscal year on NYC Open Data (SoQL: ${totalsQuery})`,
      url: raw.totals.entry.url,
      coversYear: NYC.lastYear,
      retrieved: raw.totals.entry.retrieved,
      sha256: raw.totals.entry.sha256,
      terms: NYC_TERMS,
    },
    {
      id: NYC.agenciesSourceId,
      name: "New York City Office of Payroll Administration, Citywide Payroll Data (Fiscal Year)",
      dataset: `Payroll numbers and agency names on NYC Open Data (SoQL: ${agenciesQuery})`,
      url: raw.agencies.entry.url,
      coversYear: NYC.lastYear,
      retrieved: raw.agencies.entry.retrieved,
      sha256: raw.agencies.entry.sha256,
      terms: NYC_TERMS,
    },
    ...raw.years.map((r) => ({
      id: NYC.sourceId(r.fy),
      name: "New York City Office of Payroll Administration, Citywide Payroll Data (Fiscal Year)",
      dataset: `Payroll rows for fiscal year ${r.fy} (July 1, ${r.fy - 1} to June 30, ${r.fy}) without names: agency, title, status on June 30, pay basis, base salary and the year's regular, overtime and other pay, with a person key computed on the portal`,
      url: r.entry.url,
      coversYear: r.fy,
      retrieved: r.entry.retrieved,
      sha256: r.entry.sha256,
      terms: NYC_TERMS,
    })),
  ];
  // The page source keeps its first retrieval date: reruns don't rewrite it.
  const sourcesPath = `${o.repoRoot}/data/sources/payroll-${NYC.code}.json`;
  const known = existsSync(sourcesPath)
    ? (JSON.parse(readFileSync(sourcesPath, "utf8")) as Source[])
    : [];
  const page = known.find((s) => s.id === NYC.pageSourceId);
  if (page !== undefined) sources[0] = page;

  for (const r of file.reconciliation.filter((c) => c.check.startsWith("aspep")))
    console.log(`${r.check} ${r.year}: ${r.ratio} (${usd(r.ours)} / ${usd(r.theirs)})`);
  await writePayroll(o.repoRoot, NYC.code, file, sources);
  const fails = file.reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/payroll/${NYC.placeId}.json: ${file.years.length} years, ${file.latest.agencies.length} agencies, ${file.latest.jobs.length} job titles; ${file.reconciliation.length} checks, ${fails.length} failed`,
  );
}

if (process.argv[1]?.endsWith("run.ts"))
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
