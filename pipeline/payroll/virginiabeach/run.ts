// Virginia Beach payroll: npx tsx pipeline/payroll/virginiabeach/run.ts [--offline]
// Reads the City's Employee_Salaries table (config.ts), one roster as last updated, and writes
// data/payroll/5182000.json and data/sources/payroll-virginiabeach.json. --offline builds from the
// cached files only and rewrites nothing when nothing changed.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import { validateWorkforceFile } from "../../../schema/workforce.ts";
import { aggregateYear, yearPeriod } from "../lib/aggregate.ts";
import { assemblePayroll, writePayroll } from "../lib/assemble.ts";
import { payrollRunOptions, writeManifest } from "../lib/fetch.ts";
import { aspepFigures, treeSumCheck } from "../lib/reconcile.ts";
import {
  departmentsUrl,
  rowsParams,
  VB,
  VB_ASPEP_BAND,
  VB_BASIS,
  VB_COVERAGE,
  VB_DEFINITIONS,
  VB_GAPS,
  VB_TERMS,
} from "./config.ts";
import { fetchVirginiaBeach, readCount } from "./fetch.ts";
import { readVbPages, vbPositions, type VbRow } from "./read.ts";

const f = (n: number) => n.toLocaleString("en-US");
const titleCase = (s: string) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
const listWords = (xs: readonly string[]) =>
  xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;
const ratio4 = (a: number, b: number) => Math.round((a / b) * 10_000) / 10_000;
const pct = (a: number, b: number) => Math.round((a / b) * 100);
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
const words = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m! - 1]} ${d}, ${y}`;
};

/** The day the table's data were last edited (the layer's editingInfo), as an ISO date in UTC. */
export function lastEditDate(path: string): string {
  const d = JSON.parse(readFileSync(path, "utf8")) as {
    editingInfo?: { dataLastEditDate?: number; lastEditDate?: number };
  };
  const t = d.editingInfo?.dataLastEditDate ?? d.editingInfo?.lastEditDate;
  if (typeof t !== "number") throw new Error(`${path}: no last edit date`);
  return new Date(t).toISOString().slice(0, 10);
}

/** Rows by department as the server counts them (departments.json). */
export function serverDepartments(path: string): Map<string, number> {
  const d = JSON.parse(readFileSync(path, "utf8")) as {
    error?: unknown;
    features?: { attributes: { Department: string; n: number } }[];
  };
  if (d.error !== undefined || !Array.isArray(d.features)) throw new Error(`${path}: no counts`);
  return new Map(d.features.map((x) => [x.attributes.Department.trim(), x.attributes.n]));
}

/** Census's city-government employees in elementary and secondary education, by year. */
function censusSchools(repoRoot: string): Map<number, number> {
  const path = join(repoRoot, "data", "workforce", `${VB.placeId}.json`);
  const file = validateWorkforceFile(JSON.parse(readFileSync(path, "utf8")), path);
  const out = new Map<number, number>();
  for (const r of file.records) {
    if (r.scope !== "city_government" || r.byFunction.kind !== "value") continue;
    let n = 0;
    for (const key of ["k12_instruction", "k12_other"] as const) {
      const line = r.byFunction.lines[key];
      n += line.ft + line.pt;
    }
    out.set(r.year, n);
  }
  return out;
}

async function main(): Promise<void> {
  const o = payrollRunOptions(VB.code);
  const raw = await fetchVirginiaBeach(o);
  writeManifest(o, VB.code);

  // The roster as last updated, filed under the calendar year of that update.
  const edited = lastEditDate(raw.layer.path);
  const year = Number(edited.slice(0, 4));
  const rows: VbRow[] = readVbPages(raw.pages.map((p) => p.path));
  const count = readCount(raw.count.path);
  const positionNumbers = readCount(raw.positions.path);
  if (rows.length !== count) throw new Error(`${rows.length} rows read, the table has ${count}`);
  // Every department's rows equal the server's own count.
  const server = serverDepartments(raw.departments.path);
  const ours = new Map<string, number>();
  for (const r of rows) ours.set(r.department, (ours.get(r.department) ?? 0) + 1);
  if (
    ours.size !== server.size ||
    [...server].some(([d, n]) => ours.get(d) !== n) ||
    [...server.values()].reduce((a, b) => a + b, 0) !== count
  )
    throw new Error("Rows by department differ from the server's counts");
  const latestHire = rows
    .map((r) => r.hired)
    .sort()
    .at(-1)!;
  if (latestHire > edited) throw new Error(`A hire date (${latestHire}) after the last edit`);
  const forms = { hourly: 0, biweekly: 0, zero: 0 };
  for (const r of rows) forms[r.form]++;
  const zero = rows.filter((r) => r.form === "zero");
  const zeroBy = (pred: (r: VbRow) => boolean) => zero.filter(pred).length;
  const equalization = zeroBy((r) => r.title === "Board of Equalization");
  const contingent = zeroBy((r) => r.title === "Contingent Worker");
  const zeroOther = zero.length - equalization - contingent;
  const zeroOtherDepts = [
    ...new Set(
      zero
        .filter((r) => r.title !== "Board of Equalization" && r.title !== "Contingent Worker")
        .map((r) => r.department),
    ),
  ].sort();
  // The dictionary's FLSA_Exempt column is empty on every row (the read throws on nothing here;
  // this is for the note), and so are annual salaries.
  const police = rows.filter((r) => /^(Master )?Police Officer/.test(r.title));
  const fire = rows.filter((r) => /^(Master )?Firefighter( II)?$/.test(r.title));
  if (police.some((r) => r.form !== "hourly") || fire.some((r) => r.form !== "biweekly"))
    throw new Error("Police officers are no longer all hourly, or firefighters all biweekly");

  const period = yearPeriod(VB_BASIS, year);
  const positions = vbPositions(rows);
  const y = aggregateYear({
    period,
    // The headcount date is the day the City last updated the table (the layer's own edit date),
    // which the pages print as the roster's date ("last updated"), and from which years of
    // service count. Not the year's last day, which hasn't come yet.
    headcountDate: edited,
    positions,
    // No wages paid in the table: no earnings rows.
    earnings: [],
    dedupe: "sum",
    detail: true,
  });
  console.log(
    `${year}: ${f(count)} rows (${f(forms.hourly)} hourly, ${f(forms.biweekly)} biweekly, ${f(forms.zero)} at zero), ${f(positionNumbers)} position numbers, ${f(y.headcount)} employees, latest hire ${latestHire}, last edit ${edited}, ${y.agencies.length} agencies listed`,
  );

  // Census: the latest survey (March 2025), with and without the school division.
  const aspep = aspepFigures(o.repoRoot, VB.placeId);
  const schools = censusSchools(o.repoRoot);
  const cy = Math.max(...aspep.keys());
  const a = aspep.get(cy)!;
  const s = schools.get(cy)!;
  const r = ratio4(y.headcount, a.employees);
  const ok = r >= VB_ASPEP_BAND.min && r <= VB_ASPEP_BAND.max;
  const shares = [...aspep.values()]
    .filter((x) => x.year >= 2019)
    .map((x) => (x.employees - schools.get(x.year)!) / x.employees);
  // The figures quoted in VB_ASPEP_BAND.justification still hold.
  if (
    cy !== 2025 ||
    a.employees !== 19_630 ||
    s !== 12_182 ||
    Math.round(Math.min(...shares) * 100) !== 36 ||
    Math.round(Math.max(...shares) * 100) !== 40
  )
    throw new Error("Census's figures quoted in the band's justification have changed");
  const reconciliation: PayrollReconciliation[] = [
    treeSumCheck(y, VB.rowsSourceId),
    {
      check: "aspep_headcount",
      year,
      ours: y.headcount,
      theirs: a.employees,
      ratio: r,
      status: ok ? "explained" : "fail",
      note: `Ratio ${r.toFixed(2)} (${ok ? "within" : "outside"} the expected ${VB_ASPEP_BAND.min}–${VB_ASPEP_BAND.max}): ${f(y.headcount)} employees in the City's table, updated monthly, against Census's ${f(a.employees)} city government employees in March ${cy}, its latest survey; against Census's ${f(a.employees - s)} without elementary and secondary education the ratio is ${(y.headcount / (a.employees - s)).toFixed(2)}. ${VB_ASPEP_BAND.justification}`,
      sourceId: a.sourceId,
    },
  ];

  const notes = [
    `The City's table is one roster that it replaces each month; this is the table as read on ${words(raw.pages[0]!.entry.retrieved)}, so the site has one count and no series from year to year. Its latest hire date is ${words(latestHire)}.`,
    `In March ${cy} Census counted ${f(a.employees)} employees of Virginia Beach's city government, ${f(s)} of them (${pct(s, a.employees)} percent) in elementary and secondary education: Census counts Virginia Beach City Public Schools as part of the city government, and the school system keeps its own payroll, outside this table. The table's ${f(y.headcount)} employees are ${pct(y.headcount, a.employees)} percent of Census's count and ${pct(y.headcount, a.employees - s)} percent of its ${f(a.employees - s)} without the schools.`,
    `Base Pay is an hourly rate on ${f(forms.hourly)} rows and a biweekly rate on ${f(forms.biweekly)}; the City's dictionary says full-time employees have an annual salary, but no row has one, and the FLSA_Exempt column the dictionary describes is empty on every row. The split follows pay practice rather than the schedule (every police officer is paid by the hour, and every firefighter past recruit by the pay period), and the table has no full- or part-time field, so no salary or pay figure is shown.`,
    `${f(zero.length)} rows with a base pay of zero aren't counted: ${f(equalization)} Board of Equalization members, ${f(contingent)} contingent workers and ${f(zeroOther)} positions in the ${listWords(zeroOtherDepts.map(titleCase))} departments.`,
    `The table has no employee key: each of its ${f(count)} rows is one position and its holder (${f(positionNumbers)} distinct position numbers among them), so each row is counted as one person. Department, supervisory organization and job title names are written as the City's table writes them.`,
    "The table has no appointment type, so temporary and seasonal appointments aren't counted, and no date anyone left: everyone listed is counted.",
  ];

  const file = assemblePayroll(
    {
      placeId: VB.placeId,
      name: VB.name,
      kind: "city",
      publisher: VB.publisher,
      yearBasis: VB_BASIS,
      definitions: VB_DEFINITIONS,
      coverage: VB_COVERAGE,
      gaps: VB_GAPS,
      aspepBand: VB_ASPEP_BAND,
      // Divisions are the table's supervisory organizations, units of each department ("POL-
      // Operations Division"), so the default label stands.
      // No full- or part-time field (Base Pay's hourly or biweekly form follows pay practice), no
      // appointment type, and one roster that the City replaces monthly, dated by its last update.
      // Every row has a rate, but nothing tells full-time salaries apart.
      fields: {
        schedule: { kind: "none" },
        temporary: false,
        headcount: { kind: "roster", cadence: "monthly", updated: "stated" },
        ratesWithoutSchedule: true,
      },
      notes,
    },
    [y],
    () => ({
      headcount: {
        sourceId: VB.rowsSourceId,
        query: `Employee_Salaries, every row (${f(count)}) without Position_ID, in ${raw.pages.length} pages by OBJECTID; rows with a Base_Pay of zero left out, each other row counted as one employee`,
      },
      wages: {
        sourceId: VB.rowsSourceId,
        query:
          "The table has no wages paid (no regular, overtime or other pay column); only Base_Pay, each position's hourly or biweekly rate",
      },
    }),
    reconciliation,
  );

  const NAME = "City of Virginia Beach, Employee_Salaries";
  const sources: Source[] = [
    {
      id: VB.itemSourceId,
      name: NAME,
      dataset:
        "The dataset's ArcGIS item (data.virginiabeach.gov): its description, the Human Resources Department's data dictionary and its use constraints",
      url: raw.item.entry.url,
      coversYear: year,
      retrieved: raw.item.entry.retrieved,
      sha256: raw.item.entry.sha256,
      terms: VB_TERMS,
    },
    {
      id: VB.layerSourceId,
      name: NAME,
      dataset:
        "The table's description on the City's ArcGIS server: its fields and the date its data were last edited",
      url: raw.layer.entry.url,
      coversYear: year,
      retrieved: raw.layer.entry.retrieved,
      sha256: raw.layer.entry.sha256,
      terms: VB_TERMS,
    },
    {
      id: VB.rowsSourceId,
      name: NAME,
      dataset: `Every row of the table without Position_ID (${ROW_LIST}), in ${raw.pages.length} pages of ${f(VB.pageSize)} rows by OBJECTID (resultOffset 0 to ${f((raw.pages.length - 1) * VB.pageSize)}; this is the first page's address). data/raw-manifests/payroll-virginiabeach.json lists each page's SHA-256.`,
      url: raw.pages[0]!.entry.url,
      coversYear: year,
      retrieved: raw.pages
        .map((p) => p.entry.retrieved)
        .sort()
        .at(-1)!,
      sha256: null,
      terms: VB_TERMS,
    },
    {
      id: VB.countsSourceId,
      name: NAME,
      dataset:
        "The table's row count and its number of distinct position numbers, counted on the City's server (returnCountOnly; this is the position numbers' address): counts only, no number is returned",
      url: raw.positions.entry.url,
      coversYear: year,
      retrieved: raw.positions.entry.retrieved,
      sha256: raw.positions.entry.sha256,
      terms: VB_TERMS,
    },
    {
      id: VB.departmentsSourceId,
      name: NAME,
      dataset: `Rows by department, counted on the City's server (outStatistics grouped by Department), which the rows read equal department by department`,
      url: departmentsUrl,
      coversYear: year,
      retrieved: raw.departments.entry.retrieved,
      sha256: raw.departments.entry.sha256,
      terms: VB_TERMS,
    },
  ];

  for (const c of file.reconciliation.filter((x) => x.check.startsWith("aspep")))
    console.log(`${c.check} ${c.year}: ${c.ratio} (${f(c.ours)} / ${f(c.theirs)})`);
  for (const n of notes) console.log(`NOTE: ${n}`);
  await writePayroll(o.repoRoot, VB.code, file, sources);
  const fails = file.reconciliation.filter((x) => x.status === "fail");
  console.log(
    `Wrote data/payroll/${VB.placeId}.json: ${file.years.length} year, ${file.latest.agencies.length} agencies, ${file.latest.jobs.length} job titles; ${file.reconciliation.length} checks, ${fails.length} failed`,
  );
}

const ROW_LIST = rowsParams(0).outFields!.split(",").join(", ");

if (process.argv[1]?.endsWith("run.ts"))
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
