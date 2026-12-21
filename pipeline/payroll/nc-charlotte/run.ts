// Charlotte payroll: npx tsx pipeline/payroll/nc-charlotte/run.ts [--offline]
// Reads the City's salary table (config.ts), each year's fourth-quarter snapshot from 2020 to 2026,
// counted on the server without names, and writes data/payroll/3712000.json and
// data/sources/payroll/3712000.json. 2025 is read, checked and held back (CLT_HELD_BACK).
// --offline builds from the cached files only and rewrites nothing when nothing changed.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import { validateWorkforceFile } from "../../../schema/workforce.ts";
import { aggregateYear, yearPeriod, type YearResult } from "../lib/aggregate.ts";
import { aspepFigures, type AspepYear, ratio4, treeSumCheck } from "../lib/reconcile.ts";
import {
  byUnitUrl,
  CLT,
  CLT_ASPEP_BAND,
  CLT_BASIS,
  CLT_CORE_DEPARTMENTS,
  CLT_COVERAGE,
  CLT_DEFINITIONS,
  CLT_DEPARTMENTS,
  CLT_GAPS,
  CLT_HELD_BACK,
  CLT_MINIMUM_PAY,
  CLT_TERMS,
  CLT_YEARS,
  GROUP_FIELDS,
} from "./config.ts";
import { fetchCharlotte, readCount, readCounts } from "./fetch.ts";
import { cltPositions, readCltGroups, type CltGroup } from "./read.ts";
import { entryOf, firstOf, itemAt, lastOf, must } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";
import { runPayrollPlace } from "../lib/place-runner.ts";

const f = (n: number) => n.toLocaleString("en-US");
const pct = (a: number, b: number) => Math.round((a / b) * 100);
const QUARTER = ["first", "second", "third", "fourth"];

/** Census's city government by function: parks and recreation, and the police lines. */
interface CensusLines {
  parks: number;
  parksPartTime: number;
  police: number;
}
function censusLines(repoRoot: string): Map<number, CensusLines> {
  const path = join(repoRoot, "data", "workforce", `${CLT.placeId}.json`);
  const file = validateWorkforceFile(JSON.parse(readFileSync(path, "utf8")), path);
  const out = new Map<number, CensusLines>();
  for (const r of file.records) {
    if (r.scope !== "city_government" || r.byFunction.kind !== "value") continue;
    const L = r.byFunction.lines;
    out.set(r.year, {
      parks: L.parks_recreation.ft + L.parks_recreation.pt,
      parksPartTime: L.parks_recreation.pt,
      police: L.police_officers.ft + L.police_officers.pt + L.police_other.ft + L.police_other.pt,
    });
  }
  return out;
}

/** Census's figures for a payroll year: its own March when out, else the latest survey before. */
function censusFor(
  aspep: ReadonlyMap<number, AspepYear>,
  year: number,
): { a: AspepYear; own: boolean } {
  const own = aspep.get(year);
  if (own !== undefined) return { a: own, own: true };
  const before = [...aspep.keys()].filter((y) => y < year);
  if (before.length === 0) throw new Error(`No Census survey for ${year} or before`);
  return { a: entryOf(aspep, Math.max(...before)), own: false };
}

const sum = (gs: readonly CltGroup[], pred: (g: CltGroup) => boolean = () => true) =>
  gs.filter(pred).reduce((s, g) => s + g.n, 0);

if (isMain(import.meta))
  await runPayrollPlace({
    place: CLT,
    read: fetchCharlotte,
    build(raw, o) {
      // The table's snapshots: which quarters exist, and the fourth quarter in every year read.
      const byQuarter = readCounts(raw.byQuarter.path, ["Year", "Quarter"]);
      const tableRows = [...byQuarter.values()].reduce((a, b) => a + b, 0);
      for (const y of CLT_YEARS)
        if (!byQuarter.has(`${y}|${CLT.quarter}`)) throw new Error(`No fourth quarter in ${y}`);
      const quarters = [...byQuarter.keys()].sort();
      const firstQuarter = firstOf(quarters);
      // Only the third and fourth quarters are in every year from 2020 (2020 has no first or second),
      // and the third-quarter snapshot of 2022 is short of hundreds of Police employees.
      for (const q of [1, 2])
        if (CLT_YEARS.every((y) => byQuarter.has(`${y}|${q}`)))
          throw new Error(`Quarter ${q} is now in every year read: reconsider the quarter`);
      const latestKey = lastOf(quarters);
      if (latestKey !== `${CLT_YEARS.at(-1)}|${CLT.quarter}`)
        throw new Error(`A later snapshot than the last year read: ${latestKey}`);

      // The year is the calendar year: each minimum-pay raise shows in the snapshot of the quarter it
      // takes effect in (or the next), not a fiscal year's.
      const minimumNotes: string[] = [];
      for (const u of raw.under) {
        const m = must(
          CLT_MINIMUM_PAY.find((x) => x.rate === u.rate),
          "CLT_MINIMUM_PAY.find(…)",
        );
        const c = readCounts(u.file.path, ["Year", "Quarter"]);
        const at = (y: number, q: number) => c.get(`${y}|${q}`) ?? 0;
        const prevQ = m.quarter === 1 ? 4 : m.quarter - 1;
        const prevY = m.quarter === 1 ? m.year - 1 : m.year;
        const before = at(prevY, prevQ);
        const after = at(m.year, m.quarter);
        if (!(before >= 100 && after <= 30))
          throw new Error(
            `Minimum pay ${m.rate}: ${before} under it in ${prevY} Q${prevQ}, ${after} in ${m.year} Q${m.quarter}`,
          );
        minimumNotes.push(
          `$${f(m.rate)} from ${m.from} (${f(before)} full-time regular employees under it in the ${QUARTER[prevQ - 1]}-quarter snapshot of ${prevY}, ${f(after)} in the ${QUARTER[m.quarter - 1]}-quarter snapshot of ${m.year})`,
        );
      }

      // Departments by year and quarter, as the server counts them.
      const byUnit = readCounts(raw.byUnit.path, ["Year", "Quarter", "Unit"]);
      const unitAt = (y: number, q: number, u: string) => byUnit.get(`${y}|${q}|${u}`) ?? 0;
      const pol22 = {
        q2: unitAt(2022, 2, "POL"),
        q3: unitAt(2022, 3, "POL"),
        q4: unitAt(2022, 4, "POL"),
      };
      if (!(pol22.q3 < pol22.q2 - 300 && pol22.q3 < pol22.q4 - 300))
        throw new Error("The third quarter of 2022 is no longer short of Police employees");
      const published = CLT_YEARS.filter((y) => CLT_HELD_BACK[y] === undefined);
      for (const y of published)
        for (const u of CLT_CORE_DEPARTMENTS)
          if (unitAt(y, CLT.quarter, u) < 5)
            throw new Error(`${y}: ${u} is missing from the snapshot`);
      if (unitAt(2024, 4, "STW") < 100 || unitAt(2020, 4, "STW") !== 0)
        throw new Error("Storm Water's code no longer starts in 2021");
      // 2025: the Finance Department is missing from every 2025 snapshot and 2026's first.
      const finMissing = [
        [2025, 1],
        [2025, 2],
        [2025, 3],
        [2025, 4],
        [2026, 1],
      ].filter(([y, q]) => unitAt(must(y, "y"), must(q, "q"), "FIN") === 0).length;
      if (finMissing !== 5 || unitAt(2024, 4, "FIN") !== 98 || unitAt(2026, 4, "FIN") !== 101)
        throw new Error("The Finance Department is no longer missing from 2025: publish 2025?");

      // Each year's groups, checked against the server's own counts department by department.
      const groupsOf = new Map<number, CltGroup[]>();
      for (const y of CLT_YEARS) {
        const gs = readCltGroups(raw.groups.filter((g) => g.year === y).map((g) => g.file.path));
        const ours = new Map<string, number>();
        for (const g of gs) ours.set(g.unit, (ours.get(g.unit) ?? 0) + g.n);
        const server = [...byUnit].filter(([k]) => k.startsWith(`${y}|${CLT.quarter}|`));
        if (
          ours.size !== server.length ||
          server.some(([k, n]) => ours.get(itemAt(k.split("|"), 2)) !== n) ||
          sum(gs) !== byQuarter.get(`${y}|${CLT.quarter}`)
        )
          throw new Error(`${y}: rows by department differ from the server's counts`);
        groupsOf.set(y, gs);
      }

      // Elected officials: the Mayor and Council members are listed in 2020's snapshot only.
      const elected = (g: CltGroup) =>
        g.unit === "M&CC" && /^(Mayor|Council Member)$/.test(g.title);
      const elected2020 = sum(entryOf(groupsOf, 2020), elected);
      if (
        elected2020 !== 12 ||
        published.some((y) => y !== 2020 && sum(entryOf(groupsOf, y), elected) > 0)
      )
        throw new Error("The Mayor and Council members are no longer in 2020's snapshot alone");
      const mcc2026 = sum(entryOf(groupsOf, 2026), (g) => g.unit === "M&CC");

      // Rehired retirees and trainees (appointment coding from 2025).
      const retiree = (g: CltGroup) => g.title.startsWith("Rehired Retiree");
      const last = entryOf(groupsOf, 2026);
      const retirees = sum(last, retiree);
      const retireesBlank = sum(last, (g) => retiree(g) && g.appointment === "" && g.rate === null);
      const blank = sum(last, (g) => g.appointment === "");
      const zeroRate = sum(last, (g) => g.rate === null);
      if (retirees !== retireesBlank || blank !== retirees || zeroRate !== retirees)
        throw new Error(
          "Rows with no appointment or rate are no longer the rehired retirees alone",
        );
      for (const y of published.filter((x) => x < 2025))
        if (
          sum(entryOf(groupsOf, y), retiree) > 0 ||
          sum(entryOf(groupsOf, y), (g) => g.appointment === "") > 0
        )
          throw new Error(`${y}: rehired retirees or blank appointments before 2025`);
      const trainee = (t: string) => (g: CltGroup) => g.title === t;
      const tempIn = (y: number, t: string) =>
        sum(entryOf(groupsOf, y), (g) => trainee(t)(g) && g.appointment === "T");
      const regIn = (y: number, t: string) =>
        sum(entryOf(groupsOf, y), (g) => trainee(t)(g) && g.appointment === "R");
      const police26 = tempIn(2026, "Police Trainee");
      const fire26 = tempIn(2026, "Fire Fighter Trainee");
      const police24 = regIn(2024, "Police Trainee");
      if (police26 < 20 || fire26 < 10 || police24 < 20 || tempIn(2024, "Police Trainee") !== 0)
        throw new Error("Trainees' appointment marks have changed");

      // Names: how many different names each snapshot holds (a count from the server).
      const nameNotes: string[] = [];
      let maxRepeats = 0;
      for (const y of published) {
        const rows = sum(entryOf(groupsOf, y));
        const names = readCount(entryOf(raw.names, y).path);
        if (names > rows || rows - names > 20)
          throw new Error(`${y}: ${names} different names among ${rows} rows`);
        maxRepeats = Math.max(maxRepeats, rows - names);
        nameNotes.push(`${f(names)} among ${f(rows)} in ${y}`);
      }

      // Aggregate each year.
      const results = new Map<number, YearResult>();
      for (const y of CLT_YEARS) {
        const gs = entryOf(groupsOf, y);
        const period = yearPeriod(CLT_BASIS, y);
        results.set(
          y,
          aggregateYear({
            period,
            // The City doesn't publish the snapshot's day: the year's last day files the count
            // (fields.headcount stated: false; the pages never print it). No hire dates to count from.
            headcountDate: period.periodEnd,
            positions: cltPositions(gs),
            // No wages paid in the table: no earnings rows.
            earnings: [],
            dedupe: "sum",
            detail: y === CLT_YEARS.at(-1),
          }),
        );
      }
      const years = published.map((y) => entryOf(results, y));
      for (const y of years) {
        const gs = entryOf(groupsOf, y.period.year);
        if (y.headcount !== sum(gs)) throw new Error(`${y.period.year}: headcount`);
        console.log(
          `${y.period.year}: ${f(y.headcount)} employees (${f(y.schedule.fullTime)} full-time, ${f(y.schedule.partTime)} part-time, ${f(y.temporary)} temporary), median full-time rate ${f(y.fullTimeSalary?.median ?? 0)}, ${y.agencies.length} departments listed`,
        );
      }
      const held = entryOf(results, 2025);
      console.log(`2025 (held back): ${f(held.headcount)} employees`);

      // Census: each year against its own March; 2026 against March 2025, the latest survey.
      const aspep = aspepFigures(o.repoRoot, CLT.placeId);
      const lines = censusLines(o.repoRoot);
      const Q = CLT_ASPEP_BAND.quoted;
      const q24 = entryOf(aspep, Q.year);
      const l24 = entryOf(lines, Q.year);
      if (
        q24.employees !== Q.census ||
        l24.parks !== Q.parks ||
        l24.parksPartTime !== Q.parksPartTime ||
        l24.police !== Q.censusPolice ||
        entryOf(results, Q.year).headcount !== Q.table ||
        sum(entryOf(groupsOf, Q.year), (g) => g.unit === "POL") !== Q.tablePolice ||
        pct(Q.table, Q.census - Q.parks) !== 92
      )
        throw new Error("Census's figures quoted in the band's justification have changed");
      for (const y of published)
        if ((lines.get(Math.min(y, 2025))?.parks ?? 0) < 300)
          throw new Error(
            `Census's parks and recreation count for ${y} is no longer several hundred`,
          );

      const reconciliation: PayrollReconciliation[] = [];
      const ratioWords: string[] = [];
      for (const y of years) {
        reconciliation.push(treeSumCheck(y, CLT.groupsSourceId));
        const { a, own } = censusFor(aspep, y.period.year);
        const r = ratio4(y.headcount, a.employees);
        const ok = r >= CLT_ASPEP_BAND.min && r <= CLT_ASPEP_BAND.max;
        const l = entryOf(lines, a.year);
        const when = own
          ? `March ${a.year}`
          : `March ${a.year}, Census's latest survey (March ${y.period.year} isn't out yet)`;
        reconciliation.push({
          check: "aspep_headcount",
          year: y.period.year,
          ours: y.headcount,
          theirs: a.employees,
          ratio: r,
          status: ok ? "explained" : "fail",
          note: `Ratio ${r.toFixed(2)} (${ok ? "within" : "outside"} the expected ${CLT_ASPEP_BAND.min}–${CLT_ASPEP_BAND.max}): ${f(y.headcount)} employees in the City's ${y.period.year} fourth-quarter snapshot against Census's ${f(a.employees)} city government employees in ${when}; against Census's ${f(a.employees - l.parks)} without parks and recreation the ratio is ${(y.headcount / (a.employees - l.parks)).toFixed(2)}. ${CLT_ASPEP_BAND.justification}`,
          sourceId: a.sourceId,
        });
        ratioWords.push(`${r.toFixed(2)} in ${y.period.year}`);
      }

      const L = entryOf(results, lastOf(CLT_YEARS));
      const lastCensus = censusFor(aspep, L.period.year);
      const ll = entryOf(lines, lastCensus.a.year);
      const notes = [
        `The City's salary table holds a snapshot of its employees for each quarter, labeled with the year and quarter: ${f(tableRows)} rows in all, from the first quarter of ${firstQuarter.split("|")[0]} to the fourth quarter of ${CLT_YEARS.at(-1)}. The City doesn't say on what day a snapshot is drawn. The site reads one a year, the fourth quarter's. Only the third and fourth quarters are in every year from 2020 to ${CLT_YEARS.at(-1)} (the table has only the first two quarters of 2019 and nothing from the third quarter of 2019 to the second of 2020); the fourth is the latest, and the third-quarter snapshot of 2022 lists ${f(pol22.q3)} Police employees against ${f(pol22.q2)} in the second and ${f(pol22.q4)} in the fourth.`,
        `The table's year is the calendar year. The City's budgets raised its minimum yearly pay for full-time employees to ${minimumNotes.join("; to ")}.`,
        must(CLT_HELD_BACK[2025], "CLT_HELD_BACK[2025]"),
        `The table has no employee key, so each row counts as one employee. The City's server counts the different names in each snapshot (a count; no name is downloaded): ${nameNotes.join(", ")}, so at most ${f(maxRepeats)} rows in a year repeat a name, whether namesakes or someone listed twice.`,
        `From 2025 the table lists rehired retirees under titles of their own, Rehired Retiree and Rehired Retiree Sworn: ${f(retirees)} in the ${L.period.year} count, each with an annual rate of zero and no regular or temporary mark. They are counted as employees, without a rate, and not as temporary. Earlier snapshots have no such titles, and the City doesn't say whether rehired retirees were listed under other titles before.`,
        `From 2025 the table marks police and firefighter trainees temporary (${f(police26)} Police Trainees and ${f(fire26)} Fire Fighter Trainees in ${L.period.year}); before, they were marked regular (${f(police24)} Police Trainees in 2024). Temporary counts before and after 2025 therefore don't compare.`,
        `The Mayor and the eleven Council members are listed only in 2020's snapshot (${f(elected2020)} rows); in ${L.period.year} the Mayor and City Council department lists ${f(mcc2026)} staff and no elected officials.`,
        `The table writes departments as codes (POL, CLTWT, AVIA and so on). Their names here are the department names of the City's adopted budget for fiscal 2027, matched by the code and the divisions listed under it. Divisions and job titles are written as the table writes them; the City renamed most divisions in 2025.`,
        `Census's latest survey, March ${lastCensus.a.year}, counts ${f(lastCensus.a.employees)} employees in Charlotte's city government, ${f(ll.parks)} of them in parks and recreation (${f(ll.parksPartTime)} part-time), a department the City's table doesn't have. The table's ${f(L.headcount)} employees in ${L.period.year} are ${pct(L.headcount, lastCensus.a.employees)} percent of Census's count and ${pct(L.headcount, lastCensus.a.employees - ll.parks)} percent of its ${f(lastCensus.a.employees - ll.parks)} without parks and recreation. Against Census's count the ratio is ${ratioWords.join(", ")}.`,
      ];

      const NAME = "City of Charlotte, City of Charlotte Salary Data";
      const latestRetrieved = (xs: { entry: { retrieved: string } }[]) =>
        lastOf(xs.map((x) => x.entry.retrieved).sort());
      const sources: Source[] = [
        {
          id: CLT.itemSourceId,
          name: NAME,
          dataset:
            "The dataset's ArcGIS item (City of Charlotte Employee Salaries, the City's open data site): its description and license",
          url: raw.item.entry.url,
          coversYear: L.period.year,
          retrieved: raw.item.entry.retrieved,
          sha256: raw.item.entry.sha256,
          terms: CLT_TERMS,
        },
        {
          id: CLT.groupsSourceId,
          name: NAME,
          dataset: `Each year's fourth-quarter snapshot, 2020 to ${L.period.year}, counted on the City's server (outStatistics) by ${GROUP_FIELDS.join(", ")}, one department and year at a time, without names: ${f(raw.groups.length)} answers (${f(raw.splits)} split by annual rate where an answer could be cut short; this is the ${L.period.year} Police answer's address). data/raw-manifests/payroll/3712000.json lists each answer's SHA-256.`,
          url:
            raw.groups.find((g) => g.year === L.period.year && g.unit === "POL")?.file.entry.url ??
            firstOf(raw.groups).file.entry.url,
          coversYear: L.period.year,
          retrieved: latestRetrieved(raw.groups.map((g) => g.file)),
          sha256: null,
          terms: CLT_TERMS,
        },
        {
          id: CLT.countsSourceId,
          name: NAME,
          dataset: `Counts on the City's server: rows by year and quarter and by year, quarter and department (outStatistics; this is the latter's address), full-time regular rows under each minimum-pay level, and each year's number of different names (returnCountOnly with distinct values: a number, no name). data/raw-manifests/payroll/3712000.json lists each answer's SHA-256.`,
          url: byUnitUrl,
          coversYear: L.period.year,
          retrieved: latestRetrieved([
            raw.byQuarter,
            raw.byUnit,
            ...raw.under.map((u) => u.file),
            ...raw.names.values(),
          ]),
          sha256: null,
          terms: CLT_TERMS,
        },
      ];

      // Every department code in the published years has a name.
      for (const y of years)
        for (const a of y.agencies)
          if (CLT_DEPARTMENTS[a.code ?? ""] === undefined) throw new Error(`No name for ${a.code}`);

      for (const c of reconciliation.filter((x) => x.check.startsWith("aspep")))
        console.log(`${c.check} ${c.year}: ${c.ratio} (${f(c.ours)} / ${f(c.theirs)})`);
      for (const n of notes) console.log(`NOTE: ${n}`);
      return {
        meta: {
          placeId: CLT.placeId,
          name: CLT.name,
          kind: "city",
          publisher: CLT.publisher,
          yearBasis: CLT_BASIS,
          definitions: CLT_DEFINITIONS,
          coverage: CLT_COVERAGE,
          gaps: CLT_GAPS,
          aspepBand: {
            min: CLT_ASPEP_BAND.min,
            max: CLT_ASPEP_BAND.max,
            justification: CLT_ASPEP_BAND.justification,
          },
          // Divisions are the table's Dept column, units of each department ("CFD Operations"), so the
          // default label stands. Full_or_Part_Time gives the schedule (published) and Regular_or_Temp
          // the appointment type; one snapshot a year whose day the City doesn't publish.
          fields: {
            schedule: { kind: "published" },
            temporary: true,
            // One of the City's quarterly snapshots a year, the fourth quarter's, whose day the City
            // doesn't publish.
            headcount: {
              kind: "date",
              stated: false,
              snapshot: { name: "fourth-quarter snapshot", cadence: "quarterly" },
            },
          },
          notes,
        },
        years,
        receipts: (y) => ({
          headcount: {
            sourceId: CLT.groupsSourceId,
            query: `City of Charlotte Salary Data, Year=${y.period.year} AND Quarter=4, one department (Unit) at a time: rows counted on the server (outStatistics) grouped by ${GROUP_FIELDS.join(", ")}, no name requested; each row counted as one employee`,
          },
          wages: {
            sourceId: CLT.groupsSourceId,
            query:
              "The table has no wages paid (no regular, overtime or other pay column); only Annual_Rt, each employee's annual rate",
          },
        }),
        reconciliation,
        sources,
      };
    },
  });
