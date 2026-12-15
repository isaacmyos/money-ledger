// New Mexico payroll: npx tsx pipeline/payroll/nm/run.ts [--offline]
// Reads the Sunshine Portal's employee exports and branch summaries (config.ts) for every fiscal
// year from 2011, publishes fiscal 2022 to the latest complete year, and writes
// data/payroll/35.json and data/sources/payroll-nm.json. The years held back (config.ts
// NM_HELD_BACK) are read too, for the notes' evidence. --offline builds from the cached files only
// and rewrites nothing when nothing changed.
import { existsSync, readFileSync } from "node:fs";
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import { aggregateYear, yearPeriod, type YearResult } from "../lib/aggregate.ts";
import { assemblePayroll, writePayroll } from "../lib/assemble.ts";
import { payrollRunOptions, writeManifest } from "../lib/fetch.ts";
import {
  aspepChecks,
  aspepFigures,
  publishedCheck,
  treeSumCheck,
  type AspepYear,
} from "../lib/reconcile.ts";
import type { YearBasis } from "../lib/types.ts";
import {
  NM,
  NM_ASPEP_BAND,
  NM_COVERAGE,
  NM_DEFINITIONS,
  NM_GAPS,
  NM_HELD_BACK,
  NM_SALARY_BAND,
  NM_TERMS,
} from "./config.ts";
import { fetchNm } from "./fetch.ts";
import { readNmBranches, readNmYear, type NmBranchRow, type NmYearRows } from "./read.ts";

export const NM_BASIS: YearBasis = { kind: "fiscal", startMonth: 7 };

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const num = (n: number) => n.toLocaleString("en-US");
const ratio4 = (a: number, b: number) => Math.round((a / b) * 10_000) / 10_000;
const pct = (a: number, b: number) => `${Math.round((a / b) * 100)} percent`;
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
/** "2026-07-13" to "July 13, 2026". */
const inWords = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m! - 1]} ${d}, ${y}`;
};
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

/**
 * The filled positions' annual salaries against Census's one-month March payroll. The file has no
 * wages paid, so the shared check (which reads the year's wages) can't run; this one says what it
 * compares instead, as Oregon's does.
 */
export function salaryAspepCheck(
  year: number,
  salaries: number,
  a: AspepYear,
): PayrollReconciliation {
  const r = ratio4(salaries, a.marchPayroll);
  const ok = r >= NM_SALARY_BAND.min && r <= NM_SALARY_BAND.max;
  return {
    check: "aspep_payroll",
    year,
    ours: salaries,
    theirs: a.marchPayroll,
    ratio: r,
    status: ok ? "explained" : "fail",
    note: `The filled positions' annual salaries (${usd(salaries)}; the file has no wages paid) are ${r.toFixed(2)} times Census's one-month March ${a.year} payroll of ${usd(a.marchPayroll)} (${ok ? "within" : "outside"} the expected ${NM_SALARY_BAND.min}–${NM_SALARY_BAND.max}). ${NM_SALARY_BAND.justification}`,
    sourceId: a.sourceId,
  };
}

async function main(): Promise<void> {
  const o = payrollRunOptions(NM.code);
  const allYears = range(NM.fileFirstYear, NM.lastYear);
  const raw = await fetchNm(o, allYears);
  writeManifest(o, NM.code);

  const published = range(NM.firstYear, NM.lastYear);
  for (const fy of published)
    if (NM_HELD_BACK[fy] !== undefined) throw new Error(`FY${fy} is both published and held back`);
  for (const fy of allYears)
    if (!published.includes(fy) && NM_HELD_BACK[fy] === undefined)
      throw new Error(`FY${fy} is neither published nor held back`);

  const rows = new Map<number, NmYearRows>();
  const branches = new Map<number, Map<string, NmBranchRow>>();
  for (const r of raw.years) rows.set(r.fy, await readNmYear(r.path, r.fy));
  for (const b of raw.branches) branches.set(b.fy, readNmBranches(b.path, b.fy));

  // Every year: the export's filled positions are the portal's own count. The Legislature's staff
  // are in the export only from fiscal 2022 (config.ts NM_HELD_BACK); stop if that changes.
  for (const fy of allYears) {
    const m = rows.get(fy)!;
    const b = branches.get(fy)!;
    if (m.filled !== b.get("All")!.filled)
      throw new Error(
        `FY${fy}: ${m.filled} filled read, the portal's summary has ${b.get("All")!.filled}`,
      );
    const leg = b.get("Legislative")!;
    const legIn = leg.filled + leg.vacant > 0;
    if (legIn !== fy >= NM.firstYear)
      throw new Error(`FY${fy}: legislative positions ${legIn ? "are" : "aren't"} in the export`);
  }

  const years: YearResult[] = [];
  for (const fy of published) {
    const m = rows.get(fy)!;
    if (m.noSalary > 0 || m.noHireDate > 0 || m.noTitle > 0)
      throw new Error(
        `FY${fy}: filled positions with no salary (${m.noSalary}), hire date (${m.noHireDate}) or title (${m.noTitle})`,
      );
    const period = yearPeriod(NM_BASIS, fy);
    const y = aggregateYear({
      period,
      headcountDate: period.periodEnd,
      positions: m.positions,
      // No wages paid in the file: no earnings rows.
      earnings: [],
      dedupe: "sum",
      detail: fy === NM.lastYear,
    });
    if (y.headcount !== m.filled)
      throw new Error(`FY${fy}: ${y.headcount} people, ${m.filled} filled`);
    years.push(y);
    console.log(
      `FY${fy}: ${m.rows} rows, ${m.filled} filled (${m.classified} classified, ${m.named} exempt), ${m.vacant} vacant, salaries ${usd(m.salaryCents / 100)}, ${m.hiredAfterYear} hired after June 30 (latest ${m.latestHire}), ${m.adjacentRepeats} adjacent repeats, ${y.agencies.length} agencies listed`,
    );
  }

  const aspep = aspepFigures(o.repoRoot, NM.placeId);
  const reconciliation: PayrollReconciliation[] = [];
  for (const y of years) reconciliation.push(treeSumCheck(y, NM.sourceId(y.period.year)));
  reconciliation.push(
    ...aspepChecks(years, aspep, NM_ASPEP_BAND, NM_SALARY_BAND).filter(
      (r) => r.check === "aspep_headcount",
    ),
  );
  for (const y of years) {
    const a = aspep.get(y.period.year);
    if (a === undefined) continue;
    const salaries = Math.round(rows.get(y.period.year)!.salaryCents / 100);
    reconciliation.push(salaryAspepCheck(y.period.year, salaries, a));
  }
  for (const y of years) {
    const fy = y.period.year;
    const all = branches.get(fy)!.get("All")!;
    reconciliation.push(
      publishedCheck(
        fy,
        y.headcount,
        all.filled,
        0,
        `Filled positions against the Sunshine Portal's own summary for fiscal ${fy} (Filled, all branches)`,
        NM.branchesSourceId(fy),
      ),
      publishedCheck(
        fy,
        Math.round(rows.get(fy)!.salaryCents / 100),
        Math.round(all.salary),
        1,
        `The filled positions' annual salaries against the Sunshine Portal's own summary for fiscal ${fy} (Cumulative Annual Salary, all branches)`,
        NM.branchesSourceId(fy),
      ),
    );
  }

  // Evidence for the years held back (config.ts NM_HELD_BACK), from the files and summaries.
  const held = (why: string) =>
    Object.entries(NM_HELD_BACK)
      .filter(([, w]) => w.includes(why))
      .map(([fy]) => Number(fy));
  const noLeg = held("no legislative staff");
  const lateSnap = held("not a year-end snapshot");
  const twice = held("rows listed twice");
  const legPositions = noLeg.map((fy) => branches.get(fy)!.get("Legislative")!.positions);
  for (const fy of lateSnap) {
    const m = rows.get(fy)!;
    if (m.hiredAfterYear < 1000)
      throw new Error(`FY${fy}: only ${m.hiredAfterYear} hired after June 30`);
  }
  const usualRepeats = allYears
    .filter((fy) => !twice.includes(fy))
    .map((fy) => rows.get(fy)!.adjacentRepeats);
  for (const fy of twice)
    if (rows.get(fy)!.adjacentRepeats < 2 * Math.max(...usualRepeats))
      throw new Error(`FY${fy}: ${rows.get(fy)!.adjacentRepeats} repeated rows, no longer unusual`);
  const first = published[0]!;
  const firstLeg = branches.get(first)!.get("Legislative")!;
  const lateWords = lateSnap
    .map((fy) => {
      const m = rows.get(fy)!;
      return `${num(m.hiredAfterYear)} in fiscal ${fy}, up to ${inWords(m.latestHire!)}`;
    })
    .join("; ");
  const twiceWords = twice
    .map((fy) => `${num(rows.get(fy)!.adjacentRepeats)} in fiscal ${fy}`)
    .join(", ");
  const census = (fy: number) => aspep.get(fy);

  const last = years.at(-1)!;
  const lm = rows.get(last.period.year)!;
  const prior = rows.get(last.period.year - 1)!;
  const upper = (fy: number) =>
    rows.get(fy)!.positions.filter((p) => p.job === p.job.toUpperCase() && /[A-Z]/.test(p.job))
      .length;
  const notes = [
    `Fiscal ${NM.fileFirstYear} to ${first - 1} are on the Sunshine Portal but not here. Until fiscal ${first} the employee export leaves out the Legislature's staff: the portal's own summary lists ${num(Math.min(...legPositions))} to ${num(Math.max(...legPositions))} legislative positions in each of those years as neither filled nor vacant, and none is in the export. From fiscal ${first} they are (${num(firstLeg.filled)} filled positions that year), so only the years counted the same way are shown. The earlier files have other problems too: fiscal ${lateSnap[0]} to ${lateSnap.at(-1)} weren't taken at the year's end, since thousands of filled positions carry hire dates after the year ended (${lateWords}); and fiscal ${twice.join(", ")} lists many positions twice, one identical row after another (${twiceWords} rows repeat the row before them, against at most ${num(Math.max(...usualRepeats))} in any other year).`,
    `Fiscal ${NM.lastYear + 1} (July ${NM.lastYear} to June ${NM.lastYear + 1}) is under way: the portal's snapshot for it is taken mid-year and is held back until the year ends.`,
    `In fiscal ${last.period.year} the file lists ${num(lm.rows)} positions: ${num(lm.filled)} filled, counted here, and ${num(lm.vacant)} vacant, left out. Of the filled positions, ${num(lm.classified)} are classified (the portal writes "Classified Employee" in place of a name) and ${num(lm.named)} exempt.`,
    `The file has no full- or part-time field. Most annual salaries are a full year's pay (in fiscal ${last.period.year} the filled positions' salaries add up to ${usd(lm.salaryCents / 100)}, and ${num(lm.under30k)} are under $30,000), but part-time and seasonal positions carry salaries for part of a year, so no full-time salary is shown. The salaries are compared with Census's March payroll, and with the portal's own totals, which they equal to the dollar.`,
    `The file's only date is the Position Hire Date, the day the holder started in that position. In fiscal ${last.period.year}, ${pct(lm.hiredInYear, lm.filled)} of filled positions had one inside the year, and none is earlier than ${inWords(lm.earliestHire!)}, so it reads as time in the current position, not years of service, and isn't shown.`,
    `The fiscal ${last.period.year} file writes job titles in a new style (${num(upper(last.period.year))} of its filled positions have an all-capitals title, against ${num(upper(last.period.year - 1))} of ${num(prior.filled)} in fiscal ${last.period.year - 1}: "Correctional Officer" for "CORRECTIONAL OFFICER", "Office Support Clerk" and so on), so job titles here are fiscal ${last.period.year}'s and don't match earlier years'.`,
    "Agency names are written as SHARE abbreviates them. The file has no agency codes, so a renamed agency is a new one in the yearly figures: the Human Services Department became the Health Care Authority and the Office of the Attorney General the Department of Justice in fiscal 2024, and the Department of Game & Fish the Department of Wildlife in fiscal 2026.",
    ...(census(last.period.year) === undefined
      ? [
          `Census's latest survey for New Mexico is March ${Math.max(...aspep.keys())}, so fiscal ${last.period.year} has no Census comparison yet.`,
        ]
      : []),
  ];

  const file = assemblePayroll(
    {
      placeId: NM.placeId,
      name: NM.name,
      kind: "state",
      publisher: NM.publisher,
      yearBasis: NM_BASIS,
      definitions: NM_DEFINITIONS,
      coverage: NM_COVERAGE,
      gaps: NM_GAPS,
      aspepBand: NM_ASPEP_BAND,
      // No full- or part-time field and no appointment type; annual salaries are published, but
      // can't be read as full-time salaries without a schedule. The headcount is one day's.
      fields: {
        schedule: { kind: "none" },
        temporary: false,
        headcount: { kind: "date" },
        ratesWithoutSchedule: true,
      },
      notes,
    },
    years,
    (y) => ({
      headcount: {
        sourceId: NM.sourceId(y.period.year),
        query: `Sunshine Portal employee export for fiscal ${y.period.year} (GET /api/export/employees?year=${y.period.year}), stored without its Name column: rows with Status "Filled", one person each, by Organization and Position`,
      },
      wages: {
        sourceId: NM.sourceId(y.period.year),
        query:
          'The file has no wages paid (no regular, overtime or other pay column); only "Annual Salary", each position\'s yearly pay',
      },
    }),
    reconciliation,
  );

  const name = "New Mexico Sunshine Portal, State Employees";
  const sources: Source[] = [
    {
      id: NM.pageSourceId,
      name,
      dataset:
        "The Sunshine Portal's Employees section (\"State employee positions, classifications, and salaries extracted from SHARE\"), with each year's totals and the date of its data, and the Data Downloads page that links the exports",
      url: NM.page,
      coversYear: NM.lastYear,
      retrieved: o.today,
      sha256: null,
      terms: NM_TERMS,
    },
    ...raw.years.map((r) => ({
      id: NM.sourceId(r.fy),
      name,
      dataset: `Employee export for fiscal ${r.fy} (July 1, ${r.fy - 1} to June 30, ${r.fy}): one row per position, filled or vacant, with job title, organization, position hire date, status, pay band midpoint and annual salary; the name column is dropped as the file downloads (only whether a row was classified, vacant or named is kept), and the fingerprint is of the file without it${published.includes(r.fy) ? "" : `. Held back (${NM_HELD_BACK[r.fy]}); read for the notes only`}`,
      url: r.entry.url,
      coversYear: r.fy,
      retrieved: r.entry.retrieved,
      sha256: r.entry.sha256,
      terms: NM_TERMS,
    })),
    ...raw.branches.map((b) => ({
      id: NM.branchesSourceId(b.fy),
      name,
      dataset: `Summary by branch for fiscal ${b.fy}: positions, filled, vacant, cumulative annual salary and cumulative midpoint salary for all branches, the executive, the judicial and the legislative`,
      url: b.entry.url,
      coversYear: b.fy,
      retrieved: b.entry.retrieved,
      sha256: b.entry.sha256,
      terms: NM_TERMS,
    })),
  ];
  // The page source keeps its first retrieval date: reruns don't rewrite it.
  const sourcesPath = `${o.repoRoot}/data/sources/payroll-${NM.code}.json`;
  const known = existsSync(sourcesPath)
    ? (JSON.parse(readFileSync(sourcesPath, "utf8")) as Source[])
    : [];
  const page = known.find((s) => s.id === NM.pageSourceId);
  if (page !== undefined) sources[0] = page;

  for (const r of file.reconciliation.filter((c) => c.check !== "tree_sum"))
    console.log(`${r.check} ${r.year}: ${r.ratio ?? r.status} (${num(r.ours)} / ${num(r.theirs)})`);
  await writePayroll(o.repoRoot, NM.code, file, sources);
  const fails = file.reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/payroll/${NM.placeId}.json: ${file.years.length} years, ${file.latest.agencies.length} agencies, ${file.latest.jobs.length} job titles; ${file.reconciliation.length} checks, ${fails.length} failed`,
  );
}

if (process.argv[1]?.endsWith("run.ts"))
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
