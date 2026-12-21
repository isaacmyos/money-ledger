// Seattle payroll: npx tsx pipeline/payroll/wa-seattle/run.ts [--offline]
// Reads the City's wage file (config.ts), one roster as last updated, counted on the City's server
// by department and job title, and writes data/payroll/5363000.json and
// data/sources/payroll/5363000.json. --offline builds from the cached files only and rewrites
// nothing when nothing changed.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import {
  validateWorkforceFile,
  type WorkforceRecord,
  type FunctionLine,
} from "../../../schema/workforce.ts";
import { cachedSource } from "../lib/fetch.ts";
import { aggregateYear, yearPeriod } from "../lib/aggregate.ts";
import { aspepFigures, ratio4, treeSumCheck } from "../lib/reconcile.ts";
import {
  SEA,
  SEA_ASPEP_BAND,
  SEA_BASIS,
  SEA_COVERAGE,
  SEA_GAPS,
  SEA_TERMS,
  seaDefinitions,
} from "./config.ts";
import { fetchSeattle } from "./fetch.ts";
import { readCounts } from "./read.ts";
import { z } from "zod";
import { readJson } from "../../../shared/read-json.ts";
import { readSodaRows, sodaMeta } from "../../lib/soda.ts";
import { dateInWords } from "../../../shared/months.ts";
import { entryOf, firstOf, must } from "../../../shared/must.ts";
import { count, countedPositions, readCountedGroups } from "../lib/counted.ts";
import { isMain } from "../../lib/cli.ts";
import { runPayrollPlace } from "../lib/place-runner.ts";

const f = (n: number) => n.toLocaleString("en-US");
const pct = (a: number, b: number) => Math.round((a / b) * 100);
const NUMBER_WORDS: Record<number, string> = {
  2: "two",
  3: "three",
  4: "four",
  5: "five",
  6: "six",
};
const metaSchema = sodaMeta.extend({
  license: z.string(),
  customFields: z
    .object({ "Refresh Frequency": z.object({ Frequency: z.string().optional() }).optional() })
    .optional(),
});
type SodaMeta = z.infer<typeof metaSchema>;

export const readMeta = (path: string): SodaMeta => readJson(path, metaSchema);

/** Census's March record for the City, for its functions. */
function censusRecord(repoRoot: string, year: number): WorkforceRecord {
  const path = join(repoRoot, "data", "workforce", `${SEA.placeId}.json`);
  const file = validateWorkforceFile(JSON.parse(readFileSync(path, "utf8")), path);
  const r = file.records.find((x) => x.scope === "city_government" && x.year === year);
  if (r === undefined || r.byFunction.kind !== "value")
    throw new Error(`No Census ${year} functions`);
  return r;
}

/**
 * The wage file's departments set beside Census's functions for the City: the pairs where one
 * department does the function's work. Census classes employees by function, not by department,
 * so these are close comparisons, not identities.
 */
const PAIRS: { department: string; label: string; functions: string[]; census: string }[] = [
  {
    department: "Seattle City Light",
    label: "City Light",
    functions: ["electric_power"],
    census: "electric power",
  },
  {
    department: "Seattle Public Utilities",
    label: "Seattle Public Utilities",
    functions: ["water_supply", "sewerage", "solid_waste"],
    census: "water supply, sewerage and solid waste",
  },
  {
    department: "Seattle Public Library",
    label: "the Library",
    functions: ["libraries"],
    census: "libraries",
  },
  {
    department: "Seattle Fire Department",
    label: "Fire",
    functions: ["firefighters", "fire_other"],
    census: "fire protection",
  },
  {
    department: "Seattle Police Department",
    label: "Police",
    functions: ["police_officers", "police_other"],
    census: "police",
  },
  {
    department: "Seattle Department of Transportation",
    label: "Transportation",
    functions: ["highways"],
    census: "highways",
  },
  {
    department: "Parks and Recreation Department",
    label: "Parks and Recreation",
    functions: ["parks_recreation"],
    census: "parks and recreation",
  },
];

const groupsQueryText = "employees counted by department and job title on the City's server";

if (isMain(import.meta))
  await runPayrollPlace({
    place: SEA,
    read: fetchSeattle,
    build(raw, o) {
      // The roster as last updated, filed under the calendar year of that update.
      const meta = readMeta(raw.meta.path);
      const updated = meta.dataUpdatedAt.slice(0, 10);
      const year = Number(updated.slice(0, 4));
      const cadence = meta.customFields?.["Refresh Frequency"]?.Frequency;
      if (cadence !== "Monthly") throw new Error(`Refresh frequency is now "${cadence}"`);
      if (meta.license !== "Public Domain") throw new Error(`License is now "${meta.license}"`);
      if (!meta.description.includes("Exclusions may apply for vulnerable populations"))
        throw new Error("The description no longer says exclusions may apply");

      const totals = firstOf(readSodaRows(raw.totals.path));
      const rowsN = count(totals.n, "totals n");
      if (count(totals.rated, "totals rated") !== rowsN)
        throw new Error("Rows without an hourly rate");
      const groups = readCountedGroups(raw.groups.path);
      const grouped = groups.reduce((s, g) => s + g.n, 0);
      if (grouped !== rowsN) throw new Error(`${grouped} rows in groups, the file has ${rowsN}`);
      if (
        new Set(groups.map((g) => g.department)).size !== count(totals.departments, "departments")
      )
        throw new Error("Departments differ from the server's count");
      if (new Set(groups.map((g) => g.title)).size !== count(totals.titles, "titles"))
        throw new Error("Job titles differ from the server's count");
      // Every department's employees equal the server's own count by department.
      const server = readCounts(raw.departments.path, "department");
      const ours = new Map<string, number>();
      for (const g of groups) ours.set(g.department, (ours.get(g.department) ?? 0) + g.n);
      if (ours.size !== server.size || [...server].some(([d, n]) => ours.get(d) !== n))
        throw new Error("Employees by department differ from the server's counts");

      // Name pairs, as counts only.
      const names = firstOf(readSodaRows(raw.names.path));
      const namePairs = count(names.names, "names");
      if (count(names.n, "names n") !== rowsN) throw new Error("Name counts don't cover every row");
      const repeats = readSodaRows(raw.repeats.path).map((r, i) => ({
        rows: count(r.c, `repeats ${i}`),
        departments: count(r.dd, `repeats ${i}`),
        titles: count(r.tt, `repeats ${i}`),
        names: count(r.names, `repeats ${i}`),
      }));
      const repeated = repeats.reduce((s, r) => s + r.names, 0);
      const repeatedRows = repeats.reduce((s, r) => s + r.names * r.rows, 0);
      const acrossDepartments = repeats
        .filter((r) => r.departments > 1)
        .reduce((s, r) => s + r.names, 0);
      if (rowsN - namePairs !== repeatedRows - repeated)
        throw new Error("Repeated name pairs don't account for the extra rows");

      // The companion demographics file of the same day, as counts.
      const demoMeta = readMeta(raw.demographicsMeta.path);
      const demo = readSodaRows(raw.demographics.path).map((r, i) => ({
        department: (r.deptname ?? "").trim(),
        regTemp: r.reg_temp,
        status: r.empl_status,
        n: count(r.n, `demographics ${i}`),
      }));
      const demoTotal = demo.reduce((s, r) => s + r.n, 0);
      const demoBy = (pred: (r: (typeof demo)[number]) => boolean) =>
        demo.filter(pred).reduce((s, r) => s + r.n, 0);
      const temporaryN = demoBy((r) => r.regTemp === "T");
      const leavePaid = demoBy((r) => r.status === "Leave with Pay");
      const leaveAbsence = demoBy((r) => r.status === "Leave Of Absence");
      const suspended = demoBy((r) => r.status === "Suspended/Laid Off");
      const known = new Set(["Active", "Leave with Pay", "Leave Of Absence", "Suspended/Laid Off"]);
      if (demo.some((r) => !known.has(r.status ?? "") || !["R", "T"].includes(r.regTemp ?? "")))
        throw new Error("A demographics status or appointment code not seen before");
      const demoDept = new Map<string, number>();
      for (const r of demo) demoDept.set(r.department, (demoDept.get(r.department) ?? 0) + r.n);
      const deptDiffs = [...server].map(([d, n]) => ({ d, diff: n - (demoDept.get(d) ?? 0) }));
      const maxDiff = deptDiffs.reduce((a, b) => (Math.abs(b.diff) > Math.abs(a.diff) ? b : a));
      const demoUpdated = demoMeta.dataUpdatedAt.slice(0, 10);

      const period = yearPeriod(SEA_BASIS, year);
      const y = aggregateYear({
        period,
        // The day the City last updated the file (its metadata's dataUpdatedAt), which the pages
        // print as the roster's date ("last updated"). Not the year's last day, which hasn't come yet.
        headcountDate: updated,
        positions: countedPositions(groups),
        // No wages paid in the file: no earnings rows.
        earnings: [],
        dedupe: "sum",
        detail: true,
      });
      console.log(
        `${year}: ${f(rowsN)} rows, ${f(namePairs)} name pairs, ${f(y.headcount)} employees, ${groups.length} department-title groups, last update ${updated}, ${y.agencies.length} agencies listed`,
      );

      // Census: the latest survey (March 2025).
      const aspep = aspepFigures(o.repoRoot, SEA.placeId);
      const cy = Math.max(...aspep.keys());
      const a = entryOf(aspep, cy);
      const rec = censusRecord(o.repoRoot, cy);
      const lines: Readonly<Record<string, FunctionLine | undefined>> | null =
        rec.byFunction.kind === "value" ? rec.byFunction.lines : null;
      const census = (fns: string[]) =>
        fns.reduce((s, k) => {
          const l = lines?.[k];
          if (l === undefined) throw new Error(`No Census function ${k}`);
          return s + l.ft + l.pt;
        }, 0);
      const pairs = PAIRS.map((p) => {
        const n = server.get(p.department);
        if (n === undefined) throw new Error(`No department ${p.department}`);
        return { ...p, ours: n, theirs: census(p.functions) };
      });
      const noneIn = [
        "k12_instruction",
        "k12_other",
        "transit",
        "air_transportation",
        "sea_inland_ports",
      ];
      if (census(noneIn) !== 0)
        throw new Error("Census now counts school, transit or port employees");
      const r = ratio4(y.headcount, a.employees);
      const ok = r >= SEA_ASPEP_BAND.min && r <= SEA_ASPEP_BAND.max;
      const a2 = entryOf(aspep, cy - 2);
      const growth = Math.round((Math.sqrt(a.employees / a2.employees) - 1) * 100);
      const months = (year - cy) * 12 + Number(updated.slice(5, 7)) - 3;
      // The figures quoted in SEA_ASPEP_BAND.justification still hold.
      const quoted = (dept: string, ours: number, theirs: number) => {
        const p = must(
          pairs.find((x) => x.department === dept),
          "pairs.find(…)",
        );
        return p.ours === ours && p.theirs === theirs;
      };
      if (
        cy !== 2025 ||
        a.employees !== 13_318 ||
        a2.employees !== 12_607 ||
        growth !== 3 ||
        months !== 20 ||
        updated !== "2026-11-23" ||
        !quoted("Seattle City Light", 1_817, 1_794) ||
        !quoted("Seattle Public Library", 659, 652) ||
        !quoted("Seattle Fire Department", 1_135, 1_065) ||
        !quoted("Seattle Public Utilities", 1_611, 1_471)
      )
        throw new Error("Figures quoted in the band's justification have changed");
      const reconciliation: PayrollReconciliation[] = [
        treeSumCheck(y, SEA.groupsSourceId),
        {
          check: "aspep_headcount",
          year,
          ours: y.headcount,
          theirs: a.employees,
          ratio: r,
          status: ok ? "explained" : "fail",
          note: `Ratio ${r.toFixed(2)} (${ok ? "within" : "outside"} the expected ${SEA_ASPEP_BAND.min.toFixed(2)}–${SEA_ASPEP_BAND.max.toFixed(2)}): ${f(y.headcount)} employees in the City's wage file, last updated ${dateInWords(updated)}, against Census's ${f(a.employees)} city government employees in March ${cy}, its latest survey. ${SEA_ASPEP_BAND.justification}`,
          sourceId: a.sourceId,
        },
      ];

      const notes = [
        `The City's wage file is one roster that it replaces each month; this is the file as last updated on ${dateInWords(updated)}, so the site has one count and no series from year to year.`,
        `Every figure was counted on the City's server, by department and job title; no names were downloaded. The file has no employee number and the City labels each row a person, so each row is counted as one employee. Its ${f(rowsN)} rows hold ${f(namePairs)} distinct names: ${f(repeated)} names appear on two to ${NUMBER_WORDS[Math.max(...repeats.map((x) => x.rows))] ?? "more"} rows, ${f(acrossDepartments)} of them in different departments. Namesakes explain these as well as second jobs, and the file can't tell them apart.`,
        `Every row has an hourly rate, but the file has no full- or part-time field, no hours and no wages paid, so no salary or pay figure is shown. It has no hire dates and no appointment type either.`,
        `Census's March ${cy} survey counted ${f(a.employees)} employees of Seattle's city government, which the file comes close to department by department: ${pairs.map((p) => `${p.label} ${f(p.ours)} against Census's ${f(p.theirs)} in ${p.census}`).join("; ")}. Census classes employees by function rather than department, so these are close comparisons, not identities.`,
        `The City's companion staff demographics file, updated ${dateInWords(demoUpdated)} with no names or job titles, lists ${f(demoTotal)} current employees (${demoTotal >= rowsN ? `${f(demoTotal - rowsN)} more` : `${f(rowsN - demoTotal)} fewer`} than the wage file; ${maxDiff.d} differs most, by ${f(Math.abs(maxDiff.diff))}): ${f(temporaryN)} (${pct(temporaryN, demoTotal)} percent) on temporary appointments, ${f(leavePaid)} on leave with pay, ${f(leaveAbsence)} on a leave of absence and ${f(suspended)} suspended or laid off. The wage file has none of these fields, so they aren't shown by department or title here.`,
        'The City says "Exclusions may apply for vulnerable populations" and doesn\'t say how many employees are left out.',
      ];

      const updatedWords = dateInWords(updated);

      const W = "City of Seattle, City of Seattle Wage Data";
      const src = (
        id: string,
        name: string,
        dataset: string,
        c: Parameters<typeof cachedSource>[0],
      ) => cachedSource(c, { id, name, dataset, coversYear: year, terms: SEA_TERMS });
      const sources: Source[] = [
        src(
          SEA.metaSourceId,
          W,
          `The dataset's metadata on data.seattle.gov (${SEA.page}): its description, license, refresh frequency (monthly) and last update`,
          raw.meta,
        ),
        src(
          SEA.groupsSourceId,
          W,
          `Employees by department and job title, counted on the City's server (SoQL GROUP BY); no names or rates are returned`,
          raw.groups,
        ),
        src(
          SEA.departmentsSourceId,
          W,
          "Employees by department, counted on the City's server (SoQL GROUP BY), which the department and title counts equal department by department",
          raw.departments,
        ),
        src(
          SEA.countsSourceId,
          W,
          "How many distinct name pairs the file holds, counted on the City's server (this is that query's address); a second query counts name pairs on more than one row by rows, departments and titles, and a third the rows, hourly rates, departments and titles. Counts only: no name is returned. data/raw-manifests/payroll/5363000.json lists each query's address and SHA-256.",
          raw.names,
        ),
        src(
          SEA.demographicsSourceId,
          "City of Seattle, City of Seattle Staff Demographics",
          "The City's companion file of current employees (5avq-r9hj), counted on the City's server by department, regular or temporary appointment and employment status; no names, ages or other personal fields are returned",
          raw.demographics,
        ),
      ];

      for (const c of reconciliation.filter((x) => x.check.startsWith("aspep")))
        console.log(`${c.check} ${c.year}: ${c.ratio} (${f(c.ours)} / ${f(c.theirs)})`);
      for (const n of notes) console.log(`NOTE: ${n}`);
      return {
        meta: {
          placeId: SEA.placeId,
          name: SEA.name,
          kind: "city",
          publisher: SEA.publisher,
          yearBasis: SEA_BASIS,
          definitions: seaDefinitions(updatedWords),
          coverage: SEA_COVERAGE,
          gaps: SEA_GAPS,
          aspepBand: SEA_ASPEP_BAND,
          // No full- or part-time field, no appointment type, and one roster that the City replaces
          // monthly, dated by its own last update. Every row has an hourly rate, but nothing tells
          // full-time salaries apart. No level between department and job title.
          fields: {
            schedule: { kind: "none" },
            temporary: false,
            headcount: { kind: "roster", cadence: "monthly", updated: "stated" },
            ratesWithoutSchedule: true,
          },
          notes,
        },
        years: [y],
        receipts: () => ({
          headcount: {
            sourceId: SEA.groupsSourceId,
            query: `City of Seattle Wage Data (2khk-5ukd), ${groupsQueryText}: ${f(rowsN)} rows in ${f(groups.length)} department and job title groups, each row counted as one employee`,
          },
          wages: {
            sourceId: SEA.metaSourceId,
            query:
              "The file has no wages paid (no regular, overtime or other pay column); only hourly_rate, each employee's hourly rate",
          },
        }),
        reconciliation,
        sources,
      };
    },
  });
