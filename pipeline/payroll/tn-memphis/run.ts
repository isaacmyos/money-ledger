// Memphis payroll: npx tsx pipeline/payroll/tn-memphis/run.ts [--offline]
// Reads the City of Memphis's COM Employee Titles and Salaries table (config.ts), one roster that
// the City replaces each year, counted on the City's server by every column but the names, and
// writes data/payroll/4748000.json and data/sources/payroll/4748000.json. --offline builds from the
// cached files only and rewrites nothing when nothing changed.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import { validateWorkforceFile } from "../../../schema/workforce.ts";
import { aggregateYear, yearPeriod } from "../lib/aggregate.ts";
import { assemblePayroll, writePayroll } from "../lib/assemble.ts";
import { payrollRunOptions, writeManifest } from "../lib/fetch.ts";
import { treeSumCheck } from "../lib/reconcile.ts";
import {
  countsByUrl,
  GROUP_FIELDS,
  MEM,
  MEM_ASPEP_BAND,
  MEM_BASIS,
  MEM_COVERAGE,
  MEM_DEFINITIONS,
  MEM_GAPS,
  MEM_ROSTER,
  MEM_TERMS,
} from "./config.ts";
import { fetchMemphis, readCount, readCountsBy } from "./fetch.ts";
import { memPositions, readMemGroups, type MemGroup } from "./read.ts";
import { arcgisItem, arcgisLayer } from "../../lib/arcgis.ts";
import { readJson } from "../../../shared/read-json.ts";
import { MONTHS } from "../../../shared/months.ts";
import { entryOf, firstOf, itemAt, lastOf, must } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";

const f = (n: number) => n.toLocaleString("en-US");
const usd = (n: number) =>
  `$${n.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
const millions = (n: number) => `$${(n / 1e6).toFixed(1)} million`;
const ratio4 = (a: number, b: number) => Math.round((a / b) * 10_000) / 10_000;
const pct = (a: number, b: number) => Math.round((a / b) * 100);
const words = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m! - 1]} ${d}, ${y}`;
};

/** The day the table's data were last edited (the layer's dataLastEditDate), as an ISO date in UTC. */
export function dataEditDate(path: string): string {
  const t = readJson(path, arcgisLayer).editingInfo?.dataLastEditDate;
  if (typeof t !== "number") throw new Error(`${path}: no data edit date`);
  return new Date(t).toISOString().slice(0, 10);
}

/** Census's city government for one year: totals and the lines the table leaves out. */
interface CensusYear {
  year: number;
  employees: number;
  fullTime: number;
  partTime: number;
  fullTimePayroll: number;
  /** Electric power, gas supply and water supply: Memphis Light, Gas and Water. */
  utilities: { all: number; ft: number; pt: number; ftPay: number };
  transit: { all: number; ft: number; pt: number; ftPay: number };
  /** Employees in police protection, fire protection, parks and recreation and solid waste. */
  police: number;
  fire: number;
  parks: number;
  solidWaste: number;
  sourceId: string;
}

function census(repoRoot: string): Map<number, CensusYear> {
  const path = join(repoRoot, "data", "workforce", `${MEM.placeId}.json`);
  const file = validateWorkforceFile(JSON.parse(readFileSync(path, "utf8")), path);
  const out = new Map<number, CensusYear>();
  for (const r of file.records) {
    if (r.scope !== "city_government" || r.byFunction.kind !== "value") continue;
    const t = r.totals;
    if (
      t.totalEmployees.kind !== "value" ||
      t.fullTimeEmployees.kind !== "value" ||
      t.partTimeEmployees.kind !== "value" ||
      t.fullTimeMarchPayroll.kind !== "value"
    )
      continue;
    const L = r.byFunction.lines;
    const sum = (keys: readonly (keyof typeof L)[]) => {
      const s = { all: 0, ft: 0, pt: 0, ftPay: 0 };
      for (const k of keys) {
        s.ft += L[k].ft;
        s.pt += L[k].pt;
        s.ftPay += L[k].ftPay;
      }
      s.all = s.ft + s.pt;
      return s;
    };
    out.set(r.year, {
      year: r.year,
      employees: t.totalEmployees.amount,
      fullTime: t.fullTimeEmployees.amount,
      partTime: t.partTimeEmployees.amount,
      fullTimePayroll: t.fullTimeMarchPayroll.amount,
      utilities: sum(["electric_power", "gas_supply", "water_supply"]),
      transit: sum(["transit"]),
      police: sum(["police_officers", "police_other"]).all,
      fire: sum(["firefighters", "fire_other"]).all,
      parks: sum(["parks_recreation"]).all,
      solidWaste: sum(["solid_waste"]).all,
      sourceId: r.receipts.totals.sourceId,
    });
  }
  return out;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 === 1 ? itemAt(s, m) : (itemAt(s, m - 1) + itemAt(s, m)) / 2;
};

async function main(): Promise<void> {
  const o = payrollRunOptions(MEM);
  const raw = await fetchMemphis(o);
  writeManifest(o, MEM);

  // The City's own words for the table still say what config.ts quotes.
  const item = readJson(raw.item.path, arcgisItem);
  if (!(item.snippet ?? "").includes(MEM_ROSTER.asOf))
    throw new Error(`The item no longer says "${MEM_ROSTER.asOf}": ${item.snippet}`);
  if ((item.licenseInfo ?? "").trim() !== "")
    throw new Error("The item now carries a license: read it and update MEM_TERMS");

  // One roster, dated by the day the City loaded it, filed under that calendar year.
  const edited = dataEditDate(raw.layer.path);
  const year = Number(edited.slice(0, 4));
  const groups: MemGroup[] = readMemGroups(raw.groups.map((g) => g.file.path));
  const count = readCount(raw.count.path);
  const n = groups.reduce((s, g) => s + g.n, 0);
  if (n !== count) throw new Error(`${n} rows in the groups, the table has ${count}`);

  // Every division's and category's rows and salaries equal the server's own counts and sums.
  const agree = (
    server: Map<string, { n: number; salaries: number }>,
    key: (g: MemGroup) => string,
    what: string,
  ) => {
    const ours = new Map<string, { n: number; salaries: number }>();
    for (const g of groups) {
      const x = ours.get(key(g)) ?? { n: 0, salaries: 0 };
      x.n += g.n;
      x.salaries += g.n * (g.salary ?? 0);
      ours.set(key(g), x);
    }
    if (
      ours.size !== server.size ||
      [...server].some(
        ([k, s]) =>
          ours.get(k)?.n !== s.n || Math.abs(entryOf(ours, k).salaries - s.salaries) > 0.5,
      )
    )
      throw new Error(`Rows or salaries by ${what} differ from the server's`);
  };
  const byDivision = readCountsBy(raw.byDivision.path, "Division_Name");
  const byCategory = readCountsBy(raw.byCategory.path, "Category");
  agree(byDivision, (g) => g.division, "division");
  agree(byCategory, (g) => g.category, "category");
  // config.ts's coverage and band speak of 17 divisions.
  if (byDivision.size !== 17)
    throw new Error(`${byDivision.size} divisions, not 17: update config.ts`);

  const names = readCount(raw.names.path);
  const repeated = {
    all: readCount(raw.repeated.all.path),
    regular: readCount(raw.repeated.regular.path),
    partTime: readCount(raw.repeated.partTime.path),
    sameJob: readCount(raw.repeated.sameJob.path),
  };
  if (repeated.sameJob !== 0)
    throw new Error(
      `${repeated.sameJob} names repeat within one division and title: see the notes`,
    );
  const regular = groups.filter((g) => g.category === "Regular");
  const partTime = groups.filter((g) => g.category === "Part-Time");
  const nRegular = regular.reduce((s, g) => s + g.n, 0);
  const nPartTime = partTime.reduce((s, g) => s + g.n, 0);
  const salaries = regular.reduce((s, g) => s + g.n * must(g.salary, "g.salary"), 0);
  const rates = partTime.flatMap((g) => Array<number>(g.n).fill(must(g.rate, "g.rate")));
  const minSalary = Math.min(...regular.map((g) => must(g.salary, "g.salary")));
  const maxRate = Math.max(...rates);
  // Names on two rows: at most two rows each (the counts of names and rows agree with that).
  if (count - names !== repeated.all)
    throw new Error(`${count - names} extra rows for ${repeated.all} repeated names`);

  const period = yearPeriod(MEM_BASIS, year);
  const y = aggregateYear({
    period,
    // The day the City loaded the table (the layer's dataLastEditDate), which the pages print as
    // the roster's date ("last updated"). The City says the data are as of January 2025, with no
    // day; the notes and definitions say so.
    headcountDate: edited,
    positions: memPositions(groups),
    // No wages paid in the table: no earnings rows.
    earnings: [],
    dedupe: "sum",
    detail: true,
  });
  if (y.headcount !== count) throw new Error(`${y.headcount} employees for ${count} rows`);
  console.log(
    `${year}: ${f(count)} rows (${f(nRegular)} regular, ${f(nPartTime)} part-time) in ${f(groups.length)} groups, ${f(names)} distinct names (${f(repeated.all)} on two rows), data last edited ${edited}; ${y.agencies.length} agencies listed; median full-time salary ${y.fullTimeSalary?.median}; salaries ${usd(Math.round(salaries))}`,
  );

  // Census: the latest survey (March 2025), with and without the utility and transit.
  const C = census(o.repoRoot);
  const cy = Math.max(...C.keys());
  const c = entryOf(C, cy);
  const rest = c.employees - c.utilities.all - c.transit.all;
  const shares = [...C.values()]
    .filter((x) => x.year >= 2014)
    .map((x) => (x.utilities.all + x.transit.all) / x.employees);
  const now = {
    year: cy,
    census: c.employees,
    utilities: c.utilities.all,
    transit: c.transit.all,
    rest,
    minShare: Math.round(Math.min(...shares) * 1000) / 1000,
    maxShare: Math.round(Math.max(...shares) * 1000) / 1000,
  };
  if (JSON.stringify(now) !== JSON.stringify(MEM_ASPEP_BAND.quoted))
    throw new Error(`The band's quoted figures have changed: ${JSON.stringify(now)}`);
  const r = ratio4(y.headcount, c.employees);
  const ok = r >= MEM_ASPEP_BAND.min && r <= MEM_ASPEP_BAND.max;
  const restFt = c.fullTime - c.utilities.ft - c.transit.ft;
  const restPt = c.partTime - c.utilities.pt - c.transit.pt;
  const restFtPay = c.fullTimePayroll - c.utilities.ftPay - c.transit.ftPay;
  console.log(
    `Census March ${cy}: ${f(c.employees)} (utilities ${f(c.utilities.all)}, transit ${f(c.transit.all)}, without them ${f(rest)}); ratio ${r}, ${ratio4(y.headcount, rest)} without; full-time ${f(nRegular)} / ${f(restFt)} = ${ratio4(nRegular, restFt)}; part-time ${f(nPartTime)} / ${f(restPt)} = ${ratio4(nPartTime, restPt)}; salaries / 12 = ${ratio4(salaries / 12, restFtPay)} of the March full-time payroll without them (${f(restFtPay)})`,
  );

  const reconciliation: PayrollReconciliation[] = [
    treeSumCheck(y, MEM.groupsSourceId),
    {
      check: "aspep_headcount",
      year,
      ours: y.headcount,
      theirs: c.employees,
      ratio: r,
      status: ok ? "explained" : "fail",
      note: `Ratio ${r.toFixed(2)} (${ok ? "within" : "outside"} the expected ${MEM_ASPEP_BAND.min}–${MEM_ASPEP_BAND.max}): ${f(y.headcount)} employees in the City's table, as of January ${year}, against Census's ${f(c.employees)} city government employees in March ${cy}, its latest survey; against Census's ${f(rest)} without electric power, gas supply, water supply and transit the ratio is ${(y.headcount / rest).toFixed(2)}. ${MEM_ASPEP_BAND.justification}`,
      sourceId: c.sourceId,
    },
  ];

  const police = entryOf(byDivision, "Police Services").n;
  const fire = entryOf(byDivision, "Fire Services").n;
  const parks = entryOf(byDivision, "Memphis Parks").n;
  const solid = entryOf(byDivision, "Solid Waste").n;
  const notes = [
    `The City's table is one roster: its snippet says "Data is as of January 2025", the City loaded it on ${words(edited)}, and its data dictionary says it is exported from the City's Oracle Fusion system and updated once a year. The table keeps no earlier rosters, so the site has one count and no series from year to year; it was read on ${words(firstOf(raw.groups).file.entry.retrieved)}.`,
    `In March ${cy} Census counted ${f(c.employees)} employees of Memphis's city government, ${f(c.utilities.all)} of them in electric power, gas supply and water supply and ${f(c.transit.all)} in transit: Census counts Memphis Light, Gas and Water and the Memphis Area Transit Authority in the city government, and neither is among the table's divisions. Without them Census counted ${f(rest)}; the table's ${f(y.headcount)} employees are ${pct(y.headcount, c.employees)} percent of Census's whole count and ${pct(y.headcount, rest)} percent of it without them. By kind, the table's ${f(nRegular)} regular employees are ${pct(nRegular, restFt)} percent of Census's ${f(restFt)} full-time employees without the utility and transit, and its ${f(nPartTime)} part-time employees ${pct(nPartTime, restPt)} percent of Census's ${f(restPt)} part-time.`,
    `The largest divisions match Census's functions closely: Police Services has ${f(police)} employees against Census's ${f(c.police)} in police protection, Fire Services ${f(fire)} against ${f(c.fire)} in fire protection, Memphis Parks ${f(parks)} against ${f(c.parks)} in parks and recreation, and Solid Waste ${f(solid)} against ${f(c.solidWaste)} in solid waste management.`,
    `The regular employees' annual salaries add up to ${millions(salaries)}; a twelfth of that is ${pct(salaries / 12, restFtPay)} percent of Census's ${millions(restFtPay)} full-time payroll for March ${cy} without the utility and transit. A salary is a yearly rate, not what was paid: overtime and other pay aren't in it, and the table has no wages paid.`,
    `Category is "Regular" (full-time, in the City's dictionary) for ${f(nRegular)} employees, each with an annual salary (the lowest is ${usd(minSalary)}), and "Part-Time" for ${f(nPartTime)}, each with an hourly or per-event rate instead (median ${usd(median(rates))}, highest ${usd(maxRate)}). Part-time rates aren't made yearly, since the table doesn't say how many hours or events they are for, so the salary figures are the regular employees' alone.`,
    `The table has no employee key and no names here: each of its ${f(count)} rows is one employee, counted on the City's server by division, job title, category, salary and rate (${f(groups.length)} groups of identical rows, one answer a division), so each row is counted as one employee. Counted on the server without returning any name, ${f(repeated.all)} names appear on two rows (${f(repeated.regular)} of them on two regular rows, ${f(repeated.partTime)} on two part-time rows, the rest on one of each), never twice in the same division and title: namesakes or second jobs, which the table can't tell apart.`,
    "The table has no appointment type, so temporary and seasonal appointments aren't counted (part-time titles such as lifeguards and golf attendants are seasonal by their names, but the table doesn't say so), and no hire dates, so years of service aren't shown. Division and job title names are written as the City's table writes them.",
  ];

  const file = assemblePayroll(
    {
      placeId: MEM.placeId,
      name: MEM.name,
      kind: "city",
      publisher: MEM.publisher,
      yearBasis: MEM_BASIS,
      definitions: MEM_DEFINITIONS,
      coverage: MEM_COVERAGE,
      gaps: MEM_GAPS,
      aspepBand: {
        min: MEM_ASPEP_BAND.min,
        max: MEM_ASPEP_BAND.max,
        justification: MEM_ASPEP_BAND.justification,
      },
      // The City's divisions are the agencies, with no level between them and the job title, so
      // the default labels stand. Category is the published full- or part-time field. No
      // appointment type; one roster that the City replaces each year, which the City dates
      // "as of January 2025" (the month first; the day it loaded the table, headcountDate, after).
      fields: {
        schedule: { kind: "published" },
        temporary: false,
        headcount: { kind: "roster", cadence: "annual", updated: "stated", asOf: "2025-01" },
      },
      notes,
    },
    [y],
    () => ({
      headcount: {
        sourceId: MEM.groupsSourceId,
        query: `COM Employee Titles and Salaries, every row (${f(count)}) counted by ${GROUP_FIELDS.join(", ")} (outStatistics), one division at a time; each row counted as one employee`,
      },
      wages: {
        sourceId: MEM.groupsSourceId,
        query:
          "The table has no wages paid (no regular, overtime or other pay column); only Annual_Salary for regular employees and Hourly_or_Per_Event_Rate for part-time ones",
      },
    }),
    reconciliation,
  );

  const NAME = "City of Memphis, COM Employee Titles and Salaries";
  const sources: Source[] = [
    {
      id: MEM.itemSourceId,
      name: NAME,
      dataset:
        'The dataset\'s ArcGIS item on data.memphistn.gov: its snippet ("Data is as of January 2025"), description and license (none)',
      url: raw.item.entry.url,
      coversYear: year,
      retrieved: raw.item.entry.retrieved,
      sha256: raw.item.entry.sha256,
      terms: MEM_TERMS,
    },
    {
      id: MEM.dictionarySourceId,
      name: NAME,
      dataset:
        "The City's data dictionary for the table (PDF, linked from the item's description): what each record and field is, where the data come from and how often they are updated",
      url: raw.dictionary.entry.url,
      coversYear: year,
      retrieved: raw.dictionary.entry.retrieved,
      sha256: raw.dictionary.entry.sha256,
      terms: MEM_TERMS,
    },
    {
      id: MEM.groupsSourceId,
      name: NAME,
      dataset: `Every row of the table counted on the City's server by ${GROUP_FIELDS.join(", ")} (outStatistics; no name requested or returned), one division at a time: ${f(raw.groups.length)} answers (this is the first one's address). data/raw-manifests/payroll/4748000.json lists each answer's SHA-256.`,
      url: firstOf(raw.groups).file.entry.url,
      coversYear: year,
      retrieved: lastOf(raw.groups.map((g) => g.file.entry.retrieved).sort()),
      sha256: null,
      terms: MEM_TERMS,
    },
    {
      id: MEM.countsSourceId,
      name: NAME,
      dataset:
        "The table's row count, its rows and summed salaries by division and by category, and the counts of distinct names and of names on two rows, counted on the City's server (counts only, no name returned; this is the count by division's address), which the grouped answers equal",
      url: countsByUrl("Division_Name"),
      coversYear: year,
      retrieved: raw.byDivision.entry.retrieved,
      sha256: raw.byDivision.entry.sha256,
      terms: MEM_TERMS,
    },
  ];

  for (const x of file.reconciliation.filter((q) => q.check.startsWith("aspep")))
    console.log(`${x.check} ${x.year}: ${x.ratio} (${f(x.ours)} / ${f(x.theirs)})`);
  for (const line of notes) console.log(`NOTE: ${line}`);
  await writePayroll(o.repoRoot, MEM, file, sources);
  const fails = file.reconciliation.filter((x) => x.status === "fail");
  console.log(
    `Wrote data/payroll/${MEM.placeId}.json: ${file.years.length} year, ${file.latest.agencies.length} agencies, ${file.latest.jobs.length} job titles (${file.latest.otherJobs?.groups ?? 0} folded, ${file.latest.otherJobs?.n ?? 0} people); median full-time salary ${firstOf(file.years).fullTimeSalary?.median}; ${file.reconciliation.length} checks, ${fails.length} failed`,
  );
}

if (isMain(import.meta))
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
