// Kansas City's Workforce layer: npx tsx pipeline/payroll/mo-kansas-city/run.ts [--offline]
// Reads the Human Resources Department's "KCMO Employee Count Over Time" (config.ts): filled
// positions by department on June 7, 2021 and June 15, 2022, and writes data/payroll/2938000.json
// and data/sources/payroll/2938000.json. The file counts filled positions only: no job title,
// pay, rate, hire date, schedule or appointment type, all declared absent. The other counts in the
// file (October 15, 2021, March 21, 2022 and autumn 2024) are held back with a note.
// --offline builds from the cached files only and rewrites nothing when nothing changed.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import { validateWorkforceFile } from "../../../schema/workforce.ts";
import { aggregateYear, yearPeriod, type YearResult } from "../lib/aggregate.ts";
import { knownSources } from "../lib/assemble.ts";
import { aspepChecks, aspepFigures, publishedCheck, treeSumCheck } from "../lib/reconcile.ts";
import type { YearBasis } from "../lib/types.ts";
import {
  KC,
  KC_ASPEP_BAND,
  KC_CENSUS_PAIRS,
  KC_COUNTS,
  KC_COVERAGE,
  KC_DEFINITIONS,
  KC_GAPS,
  KC_POLICE,
  KC_TERMS,
  KC_YEARS,
  countsQuery,
  type KcColumn,
} from "./config.ts";
import { fetchKansasCity } from "./fetch.ts";
import { kcCount, kcPositions, readKcColumns, readKcCounts, type KcTable } from "./read.ts";
import { entryOf, firstItems, itemAt, lastOf, must } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";
import { runPayrollPlace } from "../lib/place-runner.ts";

const BASIS: YearBasis = { kind: "calendar" };
const f = (n: number) => Math.round(n).toLocaleString("en-US");
const pct = (a: number, b: number) => `${Math.abs(((a - b) / b) * 100).toFixed(1)} percent`;

interface Line {
  ft: number;
  pt: number;
}

/** Census's function lines for the City government, by year (data/workforce/2938000.json). */
export function censusLines(repoRoot: string): Map<number, Record<string, Line>> {
  const path = join(repoRoot, "data", "workforce", `${KC.placeId}.json`);
  const file = validateWorkforceFile(JSON.parse(readFileSync(path, "utf8")), path);
  const out = new Map<number, Record<string, Line>>();
  for (const r of file.records) {
    if (r.scope !== "city_government" || r.byFunction.kind !== "value") continue;
    out.set(r.year, r.byFunction.lines);
  }
  return out;
}

const census = (lines: Record<string, Line>, keys: readonly string[]) =>
  keys.reduce((s, k) => {
    const l = lines[k];
    if (l === undefined) throw new Error(`Census: no ${k} line`);
    return s + l.ft + l.pt;
  }, 0);

/** The column descriptions must still state the days the layer uses. */
function checkColumns(columns: Map<string, string>): void {
  const want: Record<string, string> = {
    _2021_06_07t00_00_00_000: "Employee count as of 6-7-2021",
    _2021_10_15t00_00_00_000: "Employee count as of 10-15-21",
  };
  for (const c of KC_COUNTS) {
    if (!columns.has(c.column)) throw new Error(`the dataset has no ${c.column} column`);
    const w = want[c.column];
    if (w !== undefined && columns.get(c.column) !== w)
      throw new Error(`${c.column}: described as "${columns.get(c.column)}", not "${w}"`);
  }
}

const sumOf = (t: KcTable, c: KcColumn) => t.departments.reduce((s, d) => s + kcCount(d, c), 0);

if (isMain(import.meta))
  await runPayrollPlace({
    place: KC,
    read: fetchKansasCity,
    async build(raw, o) {
      checkColumns(readKcColumns(raw.columns.path));
      const table = await readKcCounts(raw.counts.path);
      // Every count's departments add up to the City's own total row, held-back counts included.
      for (const c of KC_COUNTS)
        if (sumOf(table, c.as) !== table.total[c.as])
          throw new Error(
            `${c.words}: departments add up to ${sumOf(table, c.as)}, the City's total row is ${table.total[c.as]}`,
          );

      const published = KC_COUNTS.filter((c) => c.year !== null);
      const years: YearResult[] = [];
      for (const c of published) {
        const y = c.year;
        const res = aggregateYear({
          period: yearPeriod(BASIS, y),
          // The City's own day for the count (the column's description or name).
          headcountDate: c.date,
          positions: kcPositions(table, c.as, y),
          earnings: [],
          dedupe: "sum",
          detail: y === KC_YEARS.at(-1),
        });
        years.push(res);
        console.log(
          `${y} (${c.words}): ${f(res.headcount)} employees, ${res.agencies.length} departments listed`,
        );
      }

      const reconciliation: PayrollReconciliation[] = [];
      for (const [i, y] of years.entries()) {
        const c = itemAt(published, i);
        reconciliation.push(
          treeSumCheck(y, KC.countsSourceId),
          publishedCheck(
            y.period.year,
            y.headcount,
            table.total[c.as],
            0,
            `The City's own "City of KCMO" total for ${c.words}, against the headcount`,
            KC.countsSourceId,
          ),
        );
      }
      const aspep = aspepFigures(o.repoRoot, KC.placeId);
      // The file has no pay, so only the headcount is compared; the wage band is never used.
      reconciliation.push(
        ...aspepChecks(
          years,
          aspep,
          KC_ASPEP_BAND,
          { min: 1, max: 2, justification: "unused" },
          "city government",
        ).filter((r) => r.check === "aspep_headcount"),
      );

      // ---- Notes, measured from the files ----
      const lines = censusLines(o.repoRoot);
      const head = reconciliation.filter((r) => r.check === "aspep_headcount");
      if (head.length !== years.length)
        throw new Error("a year has no Census count to compare with");
      const dept = (c: KcColumn, name: string) => {
        const d = table.departments.find((x) => x.department === name);
        if (d === undefined) throw new Error(`no ${name} department`);
        return kcCount(d, c);
      };
      const noPolice = published.map((c) => {
        const yr = c.year;
        const all = entryOf(aspep, yr).employees;
        const police = census(entryOf(lines, yr), KC_POLICE);
        const ours = sumOf(table, c.as);
        return { yr, c, all, police, ours, ratio: ours / (all - police) };
      });
      const [a, b] = firstItems(noPolice, 2);
      const last = lastOf(published);
      const ly = last.year;
      const lc = entryOf(lines, ly);
      const pairs = KC_CENSUS_PAIRS.map(
        (p) =>
          `${p.department} ${f(dept(last.as, p.department))} against Census's ${f(census(lc, p.census))} in ${p.words}`,
      );
      const held = KC_COUNTS.filter((c) => c.year === null);
      const autumn = must(
        held.find((c) => c.as === "autumn_2024"),
        "held.find(…)",
      );
      const detail = must(lastOf(years).detail, "lastOf(years).detail");
      const census24 = entryOf(aspep, 2024).employees;
      const police24 = census(entryOf(lines, 2024), KC_POLICE);

      const notes = [
        `The City's file is already a count: the Human Resources Department publishes the number of filled positions in each department on a few days since June 2021, with no names, job titles, pay, pay rates or hire dates. So this layer shows how many people the City employs and in which departments; it can't show their jobs or what they are paid. Census's survey below gives the City's March payroll. The file has no job level, so each department's positions are listed under the department itself.`,
        `Two of the City's counts fall in the same month a year apart, June 7, 2021 (${f(a.ours)}) and June 15, 2022 (${f(b.ours)}), and those are the two years shown. The file's other counts are held back, since a count in another month isn't comparable with June's: ${held.map((c) => `${c.words} (${f(table.total[c.as])})`).join(", ")}. The City gives no day for the autumn 2024 count; it is ${pct(table.total[autumn.as], b.ours)} above June 2022's, against Census's count of the City government rising from ${f(entryOf(aspep, 2022).employees)} in March 2022 to ${f(census24)} in March 2024 (${f(census24 - police24)} without the police).`,
        `Against Census's city government count, the file holds ${head.map((r) => `${must(r.ratio, "r.ratio").toFixed(2)} times as many employees in ${r.year}`).join(" and ")}. Census counts the Kansas City Police Department as part of the City government (${f(a.police)} police officers and other police employees in March ${a.yr}, ${f(b.police)} in March ${b.yr}), and the file leaves KCPD out; without the police, the file's count is ${a.ratio.toFixed(2)} times Census's in ${a.yr} and ${b.ratio.toFixed(2)} times in ${b.yr}. Department by department in ${ly}: ${pairs.join("; ")}.`,
        `From June 2021 to June 2022 the count fell ${pct(b.ours, a.ours)}, from ${f(a.ours)} to ${f(b.ours)}; Census's count without the police fell ${pct(b.all - b.police, a.all - a.police)} from March ${a.yr} to March ${b.yr}, from ${f(a.all - a.police)} to ${f(b.all - b.police)}. The Housing department has no count on June 7, 2021 and ${f(dept("oct_2021", "Housing"))} on October 15, 2021, when Neighborhoods & Community Services fell from ${f(dept("jun_2021", "Neighborhoods & Community Services"))} to ${f(dept("oct_2021", "Neighborhoods & Community Services"))}.`,
        `The largest departments on ${last.words}: ${detail.agencies
          .slice(0, 5)
          .map((x) => `${x.name} (${f(x.n)})`)
          .join(", ")}. Each year's count equals the City's own "City of KCMO" total row.`,
      ];

      const name =
        "Kansas City Human Resources Department, KCMO Employee Count Over Time (data.kcmo.org)";
      const sources: Source[] = [
        {
          id: KC.pageSourceId,
          name,
          dataset:
            "The portal's page for KCMO Employee Count Over Time, with the City's description (\"Count of KCMO employee filled positions over time, by department (does not include seasonal employees)\")",
          url: KC.page,
          coversYear: ly,
          retrieved: o.today,
          sha256: null,
          terms: KC_TERMS,
        },
        {
          id: KC.demographicsSourceId,
          name: "Kansas City Human Resources Department, KCMO Employees by Race and Gender (data.kcmo.org)",
          dataset:
            "The portal's page for KCMO Employees by Race and Gender (dataset haeg-zymj), whose description says the City's employee counts include \"all departments except KCPD, but does include KCFD\"; read for that statement only",
          url: KC.demographicsPage,
          coversYear: ly,
          retrieved: o.today,
          sha256: null,
          terms: KC_TERMS,
        },
        {
          id: KC.countsSourceId,
          name,
          dataset: `KCMO Employee Count Over Time (dataset ${KC.dataset}): filled positions by department on June 7, 2021, October 15, 2021, March 21, 2022, June 15, 2022 and in autumn 2024, with the City's own total row`,
          url: raw.counts.entry.url,
          coversYear: ly,
          retrieved: raw.counts.entry.retrieved,
          sha256: raw.counts.entry.sha256,
          terms: KC_TERMS,
        },
        {
          id: KC.columnsSourceId,
          name,
          dataset: `KCMO Employee Count Over Time (dataset ${KC.dataset}): the columns and their descriptions, which date each count ("Employee count as of 6-7-2021")`,
          url: raw.columns.entry.url,
          coversYear: ly,
          retrieved: raw.columns.entry.retrieved,
          sha256: raw.columns.entry.sha256,
          terms: KC_TERMS,
        },
      ];
      // The page sources keep their first retrieval date: reruns don't rewrite them.
      const known = knownSources(o.repoRoot, KC);
      for (const [i, s] of sources.entries()) {
        const k = known.find((x) => x.id === s.id);
        if (k !== undefined && s.sha256 === null) sources[i] = { ...s, retrieved: k.retrieved };
      }

      for (const r of reconciliation.filter((c) => c.check.startsWith("aspep")))
        console.log(`${r.check} ${r.year}: ${r.ratio} (${f(r.ours)} / ${f(r.theirs)})`);
      for (const x of noPolice) console.log(`${x.yr}: without police ${x.ratio.toFixed(3)}`);
      for (const n of notes) console.log(`NOTE: ${n}`);
      return {
        meta: {
          placeId: KC.placeId,
          name: KC.name,
          kind: "city",
          publisher: KC.publisher,
          yearBasis: BASIS,
          definitions: KC_DEFINITIONS,
          coverage: KC_COVERAGE,
          gaps: KC_GAPS,
          aspepBand: KC_ASPEP_BAND,
          // No full- or part-time field and no appointment type; each count is of one stated day.
          // No job level either: the rows carry the department as a placeholder job, which the
          // assembler drops (fields.jobs false), so the pages show no job titles at all.
          fields: {
            schedule: { kind: "none" },
            temporary: false,
            headcount: { kind: "date" },
            jobs: false,
          },
          notes,
        },
        years,
        receipts: (y) => {
          const c = must(
            published.find((x) => x.year === y.period.year),
            "published.find(…)",
          );
          return {
            headcount: {
              sourceId: KC.countsSourceId,
              query: `KCMO Employee Count Over Time (data.kcmo.org dataset ${KC.dataset}), SoQL: ${countsQuery}; the ${c.as} column (${c.column}, the count of ${c.words}) summed over the departments`,
            },
            wages: {
              sourceId: KC.countsSourceId,
              query: "The file has no pay column: no wages are read",
            },
          };
        },
        reconciliation,
        sources,
      };
    },
  });
