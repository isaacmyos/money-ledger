// Mesa payroll: npx tsx pipeline/payroll/az-mesa/run.ts [--offline]
// Reads the City's list of current employees (config.ts), one roster as last updated, counted on
// the City's server by department and job title, and writes data/payroll/0446000.json and
// data/sources/payroll/0446000.json. --offline builds from the cached files only and rewrites nothing
// when nothing changed.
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
import { aspepFigures, publishedCheck, ratio4, treeSumCheck } from "../lib/reconcile.ts";
import {
  MESA,
  MESA_ASPEP_BAND,
  MESA_BASIS,
  MESA_COVERAGE,
  MESA_GAPS,
  MESA_TERMS,
  mesaDefinitions,
} from "./config.ts";
import { fetchMesa } from "./fetch.ts";
import { PART_TIME_TITLE, readDepartments, SEASONAL_TITLE } from "./read.ts";
import { z } from "zod";
import { readJson } from "../../../shared/read-json.ts";
import { readSodaRows, sodaMeta } from "../../lib/soda.ts";
import { dateInWords } from "../../../shared/months.ts";
import { entryOf, firstOf, lastOf, must } from "../../../shared/must.ts";
import { count, countedPositions, readCountedGroups } from "../lib/counted.ts";
import { isMain } from "../../lib/cli.ts";
import { runPayrollPlace } from "../lib/place-runner.ts";

const f = (n: number) => n.toLocaleString("en-US");
const metaSchema = sodaMeta.extend({
  license: z.string(),
  customFields: z
    .object({ Frequency: z.object({ Publishing: z.string().optional() }).optional() })
    .nullable()
    .optional(),
});
type SodaMeta = z.infer<typeof metaSchema>;

export const readMeta = (path: string): SodaMeta => readJson(path, metaSchema);

/** Census's March record for the City, for its functions. */
function censusRecord(repoRoot: string, year: number): WorkforceRecord {
  const path = join(repoRoot, "data", "workforce", `${MESA.placeId}.json`);
  const file = validateWorkforceFile(JSON.parse(readFileSync(path, "utf8")), path);
  const r = file.records.find((x) => x.scope === "city_government" && x.year === year);
  if (r === undefined || r.byFunction.kind !== "value")
    throw new Error(`No Census ${year} functions`);
  return r;
}

/**
 * The roster's departments set beside Census's functions for the City: the pairs where one
 * department does the function's work. Census classes employees by function, not by department,
 * so these are close comparisons, not identities.
 */
const PAIRS: { department: string; label: string; functions: string[]; census: string }[] = [
  {
    department: "Solid Waste",
    label: "Solid Waste",
    functions: ["solid_waste"],
    census: "solid waste management",
  },
  {
    department: "Water Resources",
    label: "Water Resources",
    functions: ["water_supply", "sewerage"],
    census: "water supply and sewerage",
  },
  {
    department: "Energy Resources",
    label: "Energy Resources",
    functions: ["electric_power", "gas_supply"],
    census: "electric power and gas supply",
  },
  {
    department: "Mesa Fire & Medical",
    label: "Mesa Fire and Medical",
    functions: ["firefighters", "fire_other"],
    census: "fire protection",
  },
  {
    department: "Police",
    label: "Police",
    functions: ["police_officers", "police_other"],
    census: "police protection",
  },
  {
    department: "Library Services",
    label: "Library Services",
    functions: ["libraries"],
    census: "libraries",
  },
  {
    department: "Falcon Field Airport",
    label: "Falcon Field Airport",
    functions: ["air_transportation"],
    census: "air transportation",
  },
  {
    department: "Transit Services",
    label: "Transit Services",
    functions: ["transit"],
    census: "transit",
  },
  {
    department: "Parks, Recreation and Community Facilities",
    label: "Parks, Recreation and Community Facilities",
    functions: ["parks_recreation"],
    census: "parks and recreation",
  },
];

if (isMain(import.meta))
  await runPayrollPlace({
    place: MESA,
    read: fetchMesa,
    build(raw, o) {
      // The roster as last updated, filed under the calendar year of that update.
      const meta = readMeta(raw.meta.path);
      const updated = meta.dataUpdatedAt.slice(0, 10);
      const year = Number(updated.slice(0, 4));
      if (meta.license !== "See Terms of Use") throw new Error(`License is now "${meta.license}"`);
      if (meta.attribution !== "Human Resources")
        throw new Error(`Attribution is now "${meta.attribution}"`);
      if (!meta.description.includes("current employees as of dataset refresh date"))
        throw new Error("The description no longer says the view lists current employees");
      if (!meta.description.includes("redacts age group, race/ethnicity, gender and date of hire"))
        throw new Error("The description no longer says hire dates are removed");
      // No refresh frequency is stated; if one appears, the cadence below should use it.
      if (meta.customFields?.Frequency !== undefined)
        throw new Error("A refresh frequency is stated");

      const totals = firstOf(readSodaRows(raw.totals.path));
      const rowsN = count(totals.n, "totals n");
      if (count(totals.with_department, "with_department") !== rowsN)
        throw new Error("Rows without a department");
      if (count(totals.with_title, "with_title") !== rowsN)
        throw new Error("Rows without a job title");
      if (count(totals.municipalities, "municipalities") !== 1 || totals.place !== "City of Mesa")
        throw new Error("The roster now lists another municipality");
      const groups = readCountedGroups(raw.groups.path);
      const grouped = groups.reduce((s, g) => s + g.n, 0);
      if (grouped !== rowsN) throw new Error(`${grouped} rows in groups, the roster has ${rowsN}`);
      if (
        new Set(groups.map((g) => g.department)).size !== count(totals.departments, "departments")
      )
        throw new Error("Departments differ from the server's count");
      if (new Set(groups.map((g) => g.title)).size !== count(totals.titles, "titles"))
        throw new Error("Job titles differ from the server's count");
      // Every department's employees equal the server's own count by department and sworn status.
      const depts = readDepartments(raw.departments.path);
      const server = new Map<string, number>();
      for (const d of depts) server.set(d.department, (server.get(d.department) ?? 0) + d.n);
      const ours = new Map<string, number>();
      for (const g of groups) ours.set(g.department, (ours.get(g.department) ?? 0) + g.n);
      if (ours.size !== server.size || [...server].some(([d, n]) => ours.get(d) !== n))
        throw new Error("Employees by department differ from the server's counts");
      const sworn = (dept: string | null) =>
        depts
          .filter((d) => d.sworn && (dept === null || d.department === dept))
          .reduce((s, d) => s + d.n, 0);

      // The City's own count of current employees.
      const cityCount = count(
        readSodaRows(raw.count.path)[0]?.count_control_id,
        "Current Employee Count",
      );

      // Job titles marked part-time, seasonal or non-benefited in their own words (notes only).
      const marked = (re: RegExp) =>
        groups.filter((g) => re.test(g.title.toUpperCase())).reduce((s, g) => s + g.n, 0);
      const NB = /(^|[^A-Z])NB([^A-Z]|$)|NON[ -]?BENEFIT/;
      const ptOrSeasonal = groups
        .filter(
          (g) =>
            PART_TIME_TITLE.test(g.title.toUpperCase()) ||
            SEASONAL_TITLE.test(g.title.toUpperCase()),
        )
        .reduce((s, g) => s + g.n, 0);
      const ptOrSeasonalParks = groups
        .filter(
          (g) =>
            g.department === "Parks, Recreation and Community Facilities" &&
            (PART_TIME_TITLE.test(g.title.toUpperCase()) ||
              SEASONAL_TITLE.test(g.title.toUpperCase())),
        )
        .reduce((s, g) => s + g.n, 0);
      const seasonal = marked(SEASONAL_TITLE);
      const nonBenefited = marked(NB);

      // The turnover file's monthly counts.
      const tMeta = readMeta(raw.turnoverMeta.path);
      if (tMeta.customFields?.Frequency?.Publishing !== "Monthly")
        throw new Error("The turnover file is no longer monthly");
      const turnover = readSodaRows(raw.turnover.path).map((r, i) => ({
        date: (r.month_end_date ?? "").slice(0, 10),
        city: count(r.city_employees, `turnover ${i}`),
        police: count(r.police_employees, `turnover ${i}`),
        fire: count(r.fire_employees, `turnover ${i}`),
      }));
      const tLast = lastOf(turnover.filter((t) => t.date <= updated));
      const tMarch25 = turnover.find((t) => t.date === "2025-03-31");
      if (tMarch25 === undefined) throw new Error("No turnover count for March 2025");

      const period = yearPeriod(MESA_BASIS, year);
      const y = aggregateYear({
        period,
        // The day the City last updated the view (its metadata's dataUpdatedAt), which the pages
        // print as the roster's date ("last updated"). Not the year's last day, which hasn't come yet.
        headcountDate: updated,
        positions: countedPositions(groups),
        // No pay in the roster: no earnings rows.
        earnings: [],
        dedupe: "sum",
        detail: true,
      });
      console.log(
        `${year}: ${f(rowsN)} rows, ${f(y.headcount)} employees, ${groups.length} department-title groups, last update ${updated}, ${y.agencies.length} agencies listed; City's count ${f(cityCount)}; marked part-time or seasonal ${f(ptOrSeasonal)} (${f(ptOrSeasonalParks)} in Parks), seasonal ${f(seasonal)}, non-benefited ${f(nonBenefited)}; turnover ${tLast.date} ${f(tLast.city)}`,
      );

      // Census: the latest survey (March 2025).
      const aspep = aspepFigures(o.repoRoot, MESA.placeId);
      const cy = Math.max(...aspep.keys());
      const a = entryOf(aspep, cy);
      const rec = censusRecord(o.repoRoot, cy);
      const lines: Readonly<Record<string, FunctionLine | undefined>> | null =
        rec.byFunction.kind === "value" ? rec.byFunction.lines : null;
      const census = (fns: string[], part?: "pt") =>
        fns.reduce((s, k) => {
          const l = lines?.[k];
          if (l === undefined) throw new Error(`No Census function ${k}`);
          return s + (part === "pt" ? l.pt : l.ft + l.pt);
        }, 0);
      const pairs = PAIRS.map((p) => {
        const n = server.get(p.department);
        if (n === undefined) throw new Error(`No department ${p.department}`);
        return { ...p, ours: n, theirs: census(p.functions) };
      });
      if (census(["k12_instruction", "k12_other"]) !== 0)
        throw new Error("Census now counts school employees for the City");
      const totalsRec = rec.totals;
      const censusPt =
        totalsRec.partTimeEmployees.kind === "value" ? totalsRec.partTimeEmployees.amount : NaN;
      const censusFt =
        totalsRec.fullTimeEmployees.kind === "value" ? totalsRec.fullTimeEmployees.amount : NaN;
      const r = ratio4(y.headcount, a.employees);
      const ok = r >= MESA_ASPEP_BAND.min && r <= MESA_ASPEP_BAND.max;
      const months = (year - cy) * 12 + Number(updated.slice(5, 7)) - 3;
      // The figures quoted in MESA_ASPEP_BAND.justification still hold.
      const quoted = (dept: string, o2: number, t2: number) => {
        const p = must(
          pairs.find((x) => x.department === dept),
          "pairs.find(…)",
        );
        return p.ours === o2 && p.theirs === t2;
      };
      if (
        cy !== 2025 ||
        a.employees !== 4_847 ||
        censusPt !== 432 ||
        census(["parks_recreation"], "pt") !== 353 ||
        months !== 21 ||
        updated !== "2026-12-07" ||
        tMarch25.city !== 4_459 ||
        tLast.date !== "2026-11-30" ||
        tLast.city !== 4_574 ||
        ptOrSeasonal !== 809 ||
        ptOrSeasonalParks !== 670 ||
        !quoted("Solid Waste", 150, 150) ||
        !quoted("Water Resources", 282, 279) ||
        !quoted("Energy Resources", 141, 134) ||
        !quoted("Mesa Fire & Medical", 842, 808) ||
        !quoted("Parks, Recreation and Community Facilities", 830, 655)
      )
        throw new Error("Figures quoted in the band's justification have changed");
      const reconciliation: PayrollReconciliation[] = [
        treeSumCheck(y, MESA.groupsSourceId),
        {
          check: "aspep_headcount",
          year,
          ours: y.headcount,
          theirs: a.employees,
          ratio: r,
          status: ok ? "explained" : "fail",
          note: `Ratio ${r.toFixed(2)} (${ok ? "within" : "outside"} the expected ${MESA_ASPEP_BAND.min.toFixed(2)}–${MESA_ASPEP_BAND.max.toFixed(2)}): ${f(y.headcount)} employees in the City's list of current employees, last updated ${dateInWords(updated)}, against Census's ${f(a.employees)} city government employees in March ${cy}, its latest survey. ${MESA_ASPEP_BAND.justification}`,
          sourceId: a.sourceId,
        },
        publishedCheck(
          year,
          y.headcount,
          cityCount,
          0,
          `Employees in the list against the City's own "Current Employee Count" view of the same list (${f(cityCount)})`,
          MESA.countSourceId,
        ),
      ];

      const withoutMarked = y.headcount - ptOrSeasonal;
      const notes = [
        `The City's list of current employees is one roster that it refreshes from time to time and doesn't keep; this is the list as last updated on ${dateInWords(updated)}, so the site has one count and no series from year to year.`,
        `Every figure was counted on the City's server, by department and job title. The list has no names or employee numbers; it has a row for each current employee, and its ${f(rowsN)} rows equal the City's own count of current employees.`,
        `The list has no pay rates, wages, hours, hire dates, full- or part-time field or appointment type, so no pay, years of service or schedule figure is shown. Job titles carry some of this in their own words: ${f(ptOrSeasonal)} employees (${f(ptOrSeasonalParks)} of them in Parks, Recreation and Community Facilities) have titles marked part-time or seasonal, such as "RECREATION ASST - PT-NB" or "LIFEGUARD - SEASONAL-NB", and ${f(nonBenefited)} have titles marked non-benefited (NB). A title isn't an appointment type, so these aren't shown as part-time or temporary counts.`,
        `${f(sworn(null))} employees are sworn: ${f(sworn("Police"))} in Police and ${f(sworn("Mesa Fire & Medical"))} in Mesa Fire and Medical.`,
        `The City's Human Resources Department also publishes a monthly count of its employees (Employee Turnover): ${f(tLast.city)} on ${dateInWords(tLast.date)}, ${f(tLast.police)} of them in Police and ${f(tLast.fire)} in Fire and Medical, against ${f(entryOf(server, "Police"))} and ${f(entryOf(server, "Mesa Fire & Medical"))} in this list. That count is ${f(y.headcount - tLast.city)} below the list's, and the list's employees outside titles marked non-benefited number ${f(y.headcount - nonBenefited)}, so the monthly count appears to leave non-benefited employees out; the City doesn't say.`,
        `Census's March ${cy} survey counted ${f(a.employees)} employees of Mesa's city government (${f(censusFt)} full-time and ${f(censusPt)} part-time); without the titles marked part-time or seasonal the list has ${f(withoutMarked)}. Department by department: ${pairs.map((p) => `${p.label} ${f(p.ours)} against Census's ${f(p.theirs)} in ${p.census}`).join("; ")}. Census classes employees by function rather than department, and the City's Public Safety Support department (${f(entryOf(server, "Public Safety Support"))} employees, with crime scene, forensic and emergency communications titles) sits outside Police, so these are close comparisons, not identities.`,
      ];

      const updatedWords = dateInWords(updated);

      const R = "City of Mesa, Employee Demographics: Job Title (Public)";
      const src = (
        id: string,
        name: string,
        dataset: string,
        c: Parameters<typeof cachedSource>[0],
      ) => cachedSource(c, { id, name, dataset, coversYear: year, terms: MESA_TERMS });
      const sources: Source[] = [
        src(
          MESA.metaSourceId,
          R,
          `The view's metadata on data.mesaaz.gov (${MESA.page}): its description, license, attribution and last update`,
          raw.meta,
        ),
        src(
          MESA.groupsSourceId,
          R,
          "Employees by department and job title, counted on the City's server (SoQL GROUP BY); the view has no names",
          raw.groups,
        ),
        src(
          MESA.departmentsSourceId,
          R,
          "Employees by department and sworn status, counted on the City's server (SoQL GROUP BY), which the department and title counts equal department by department; a second query counts the rows, filled cells, departments and job titles (data/raw-manifests/payroll/0446000.json lists each query's address and SHA-256)",
          raw.departments,
        ),
        src(
          MESA.countSourceId,
          "City of Mesa, Current Employee Count",
          "The City's own count of current employees (49db-jtmk), a view of the same employee list: one number",
          raw.count,
        ),
        src(
          MESA.turnoverSourceId,
          "City of Mesa, Employee Turnover",
          "The Human Resources Department's monthly counts of City, police and fire employees (6b4j-9t77), July 2017 on; no terminations, rates or personal fields are read",
          raw.turnover,
        ),
      ];

      for (const c of reconciliation)
        console.log(`${c.check} ${c.year}: ${c.ratio ?? c.status} (${f(c.ours)} / ${f(c.theirs)})`);
      for (const n of notes) console.log(`NOTE: ${n}`);
      return {
        meta: {
          placeId: MESA.placeId,
          name: MESA.name,
          kind: "city",
          publisher: MESA.publisher,
          yearBasis: MESA_BASIS,
          definitions: mesaDefinitions(updatedWords),
          coverage: MESA_COVERAGE,
          gaps: MESA_GAPS,
          aspepBand: MESA_ASPEP_BAND,
          // No pay, schedule, appointment type or hire date, and one list of current employees that
          // the City refreshes without a stated cadence, dated by its own last update. No level
          // between department and job title.
          fields: {
            schedule: { kind: "none" },
            temporary: false,
            headcount: { kind: "roster", cadence: "irregular", updated: "stated" },
          },
          notes,
        },
        years: [y],
        receipts: () => ({
          headcount: {
            sourceId: MESA.groupsSourceId,
            query: `Employee Demographics: Job Title (Public) (tvk9-xjpp), employees counted by department and job title on the City's server: ${f(rowsN)} rows in ${f(groups.length)} department and job title groups, each row counted as one employee`,
          },
          wages: {
            sourceId: MESA.metaSourceId,
            query:
              "The view has no pay column of any kind (department, job_title, eeoc_classification, sworn and municipality only)",
          },
        }),
        reconciliation,
        sources,
      };
    },
  });
