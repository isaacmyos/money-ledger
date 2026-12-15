// Minnesota payroll: npx tsx pipeline/payroll/mn/run.ts [--offline]
// Reads MMB's yearly payroll workbooks (config.ts) for fiscal 2016 to the latest year and writes
// data/payroll/27.json and data/sources/payroll-mn.json. --offline builds from the cached files
// only and rewrites nothing when nothing changed.
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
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
  MN,
  MN_ASPEP_BAND,
  MN_COVERAGE,
  MN_DEFINITIONS,
  MN_GAPS,
  MN_SITE_FIGURES,
  MN_SITE_SOURCE,
} from "./config.ts";
import { fetchMn } from "./fetch.ts";
import { readMnYear, type MnYearRows } from "./read.ts";

const BASIS: YearBasis = { kind: "fiscal", startMonth: 7 };

/** Annual wages / Census's one-month March payroll. */
const WAGE_BAND = {
  min: 6.5,
  max: 8.5,
  justification:
    "A year is about 12 months of pay, so the same people would give about 12; the state's files leave out the University of Minnesota and the others Census counts, so the year's wages come to a little under 8 months of Census's March payroll.",
};

async function main(): Promise<void> {
  const o = payrollRunOptions(MN.code);
  const raw = await fetchMn(o);
  writeManifest(o, MN.code);

  const years: YearResult[] = [];
  const rowsMeta = new Map<number, Omit<MnYearRows, "positions" | "earnings">>();
  for (const r of raw) {
    const rows = await readMnYear(r.path, r.fy);
    const period = yearPeriod(BASIS, r.fy);
    const y = aggregateYear({
      period,
      headcountDate: period.periodEnd,
      positions: rows.positions,
      earnings: rows.earnings,
      // MMB's earnings sheet has one row per person; a repeat must be an exact copy.
      dedupe: "identical-repeats",
      detail: r.fy === MN.lastYear,
    });
    const { positions: _p, earnings: _e, ...meta } = rows;
    rowsMeta.set(r.fy, meta);
    years.push(y);
    console.log(
      `FY${r.fy}: ${y.headcount} employees, ${y.peoplePaid} paid, wages $${(y.wages.total / 1e6).toFixed(1)}M (OT $${(y.wages.overtime / 1e6).toFixed(1)}M), median FT $${y.fullTimeSalary?.median}, ${y.activeWithoutPay} active without pay, ${meta.blankRows} blank rows, ${y.earningsRepeats} repeats, ${y.earningsMerged} merged`,
    );
  }

  const reconciliation: PayrollReconciliation[] = [];
  for (const y of years) {
    const fy = y.period.year;
    const m = rowsMeta.get(fy)!;
    reconciliation.push(
      wageSplitCheck(y, MN.sourceId(fy)),
      sourceTotalCheck(
        y,
        Math.round(m.totalColumnCents / 100),
        MN.sourceId(fy),
        `the ${m.earningsSheet} sheet's TOTAL_WAGES column`,
      ),
      treeSumCheck(y, MN.sourceId(fy)),
    );
    const site = MN_SITE_FIGURES[fy];
    if (site !== undefined) {
      reconciliation.push(
        publishedCheck(
          fy,
          y.headcount,
          site.active,
          0,
          `Employees on June 30, against the Minnesota Money Ledger's count from the same file`,
          MN_SITE_SOURCE,
        ),
        publishedCheck(
          fy,
          Math.round(y.wages.total / 100_000) / 10,
          site.wagesMillions,
          0.1,
          `Wages in millions of dollars, against the Minnesota Money Ledger's figure`,
          MN_SITE_SOURCE,
        ),
        publishedCheck(
          fy,
          Math.round(y.wages.overtime / 100_000) / 10,
          site.otMillions,
          0.1,
          `Overtime in millions of dollars, against the Minnesota Money Ledger's figure`,
          MN_SITE_SOURCE,
        ),
      );
    }
  }
  reconciliation.push(
    ...aspepChecks(years, aspepFigures(o.repoRoot, MN.placeId), MN_ASPEP_BAND, WAGE_BAND),
  );

  const last = years.at(-1)!;
  const branches = rowsMeta.get(last.period.year)!.branches;
  const branchText = [...branches]
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([b, n]) => `${b.toLowerCase()} ${n.toLocaleString("en-US")}`)
    .join(", ");
  const notes = [
    `On June 30, ${last.period.year}, the active positions by branch of government were: ${branchText}. A person with two positions is in both counts here, so they add to more than the number of employees.`,
    "Agencies keep their state agency number across years, so an agency that was renamed keeps one row; a new agency, such as one split from another, starts its own.",
  ];

  const file = assemblePayroll(
    {
      placeId: MN.placeId,
      name: MN.name,
      kind: "state",
      publisher: MN.publisher,
      yearBasis: BASIS,
      definitions: MN_DEFINITIONS,
      coverage: MN_COVERAGE,
      gaps: MN_GAPS,
      aspepBand: MN_ASPEP_BAND,
      notes,
    },
    years,
    (y) => {
      const m = rowsMeta.get(y.period.year)!;
      const file = `fiscal-year-${y.period.year}.xlsx`;
      return {
        headcount: {
          sourceId: MN.sourceId(y.period.year),
          query: `${file}, sheet "${m.hrSheet}": rows with ${m.activeColumn} = YES, each TEMPORARY_ID counted once`,
        },
        wages: {
          sourceId: MN.sourceId(y.period.year),
          query: `${file}, sheet "${m.earningsSheet}": sums of REGULAR_WAGES, OVERTIME_WAGES, OTHER_WAGES and TOTAL_WAGES`,
        },
      };
    },
    reconciliation,
  );

  const sources: Source[] = [
    {
      id: MN.pageSourceId,
      name: "Minnesota Management and Budget, State Employee Payroll Data",
      dataset:
        "The page that lists the yearly payroll files and says what they include and leave out",
      url: MN.page,
      coversYear: MN.lastYear,
      retrieved: o.today,
      sha256: null,
      terms: "Public data (Minnesota Government Data Practices Act, Minnesota Statutes 13.43)",
    },
    ...raw.map((r) => ({
      id: MN.sourceId(r.fy),
      name: "Minnesota Management and Budget, State Employee Payroll Data",
      dataset: `Payroll file for fiscal year ${r.fy} (July 1, ${r.fy - 1} to June 30, ${r.fy}): positions held on June 30 and each person's wages for the year`,
      url: r.entry.url,
      coversYear: r.fy,
      retrieved: r.entry.retrieved,
      sha256: r.entry.sha256,
      terms: "Public data (Minnesota Government Data Practices Act, Minnesota Statutes 13.43)",
    })),
  ];
  // The page source keeps its first retrieval date: reruns don't rewrite it.
  const known = (await import("node:fs")).existsSync(`${o.repoRoot}/data/sources/payroll-mn.json`)
    ? (JSON.parse(
        (await import("node:fs")).readFileSync(
          `${o.repoRoot}/data/sources/payroll-mn.json`,
          "utf8",
        ),
      ) as Source[])
    : [];
  const page = known.find((s) => s.id === MN.pageSourceId);
  if (page !== undefined) sources[0] = page;

  await writePayroll(o.repoRoot, MN.code, file, sources);
  const fails = file.reconciliation.filter((r) => r.status === "fail").length;
  console.log(
    `Wrote data/payroll/${MN.placeId}.json: ${file.years.length} years, ${file.latest.agencies.length} agencies, ${file.latest.jobs.length} job titles; ${file.reconciliation.length} checks, ${fails} failed`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
