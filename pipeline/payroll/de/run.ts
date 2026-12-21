// Delaware's Workforce layer: npx tsx pipeline/payroll/de/run.ts [--offline]
// Reads the Office of Management and Budget's "Annual Appropriated Expense and Positions Budgets"
// (config.ts): authorized full-time-equivalent positions by department, appropriation unit, program
// unit and fund, as enacted, and writes data/payroll/10.json and data/sources/payroll/10.json for
// fiscal 2016 to 2026. The count is of budgeted positions, not people, and the file has no pay, job
// titles, rates, hire dates, schedule or appointment type, all declared absent. The school
// districts' and charter schools' positions, which the budget funds through the Department of
// Education, are left out so the layer keeps to the State government, as Census's does.
// --offline builds from the cached files only and rewrites nothing when nothing changed.
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import { cachedSource } from "../lib/fetch.ts";
import { aggregateYear, yearPeriod, type YearResult } from "../lib/aggregate.ts";
import { aspepFigures, ratio4, treeSumCheck } from "../lib/reconcile.ts";
import type { YearBasis } from "../lib/types.ts";
import {
  ACT_TERMS,
  DE,
  DE_ACTS,
  DE_ASPEP_BAND,
  DE_COVERAGE,
  DE_DEFINITIONS,
  DE_FILE_YEARS,
  DE_FIRST_YEAR,
  DE_GAPS,
  DE_LABELS,
  DE_LAST_YEAR,
  DE_TERMS,
  HIGHER_ED,
  SCHOOLS,
  higherEdQuery,
  rowsQuery,
  totalsQuery,
} from "./config.ts";
import { fetchDelaware } from "./fetch.ts";
import {
  actPositions,
  actSection1,
  apuCode,
  dePositions,
  deptCode,
  latestNames,
  readDeRows,
  type DeRow,
} from "./read.ts";
import { hundredths, totalOf } from "../lib/positions.ts";
import { z } from "zod";
import { readJson } from "../../../shared/read-json.ts";
import { sodaMeta } from "../../lib/soda.ts";
import { dateInWords } from "../../../shared/months.ts";
import { entryOf, firstOf, itemAt, lastOf, must } from "../../../shared/must.ts";
import { higherEducationOf, stateGovernmentRecords, sumLines } from "../lib/census-lines.ts";
import { isMain } from "../../lib/cli.ts";
import { runPayrollPlace } from "../lib/place-runner.ts";

const BASIS: YearBasis = { kind: "fiscal", startMonth: 7 };
const f = (n: number) => Math.round(n).toLocaleString("en-US");
const f2 = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const r2 = (n: number) => Math.round(n * 100) / 100;
/** Thousands of dollars to words: 146294.6 to "$146.3 million". */
const millions = (thousands: number) => `$${(thousands / 1000).toFixed(1)} million`;

const isSchools = (r: DeRow) => apuCode(r) === SCHOOLS.prefix;
const sumWhere = (rows: readonly DeRow[], year: number, pred: (r: DeRow) => boolean) =>
  rows.filter((r) => r.year === year && pred(r)).reduce((s, r) => s + hundredths(r.fte), 0) / 100;

if (isMain(import.meta))
  await runPayrollPlace({
    place: DE,
    read: fetchDelaware,
    async build(raw, o) {
      // ---- The dataset's own description, which the definitions quote ----
      const meta = readJson(raw.meta.path, sodaMeta);
      if (meta.name !== "Annual Appropriated Expense and Positions Budgets")
        throw new Error("renamed dataset");
      if ((meta.license ?? null) !== null)
        throw new Error(`the dataset now has a license: ${meta.license}`);
      if (meta.attribution !== "Office of Management and Budget, Budget Development and Planning")
        throw new Error(`the attribution is now "${meta.attribution}"`);
      for (const s of [
        "appropriated budgets for expense and positions effective July 1 through June 30 annually",
        "enacted in the final operating budget acts",
        "differ from Section 1 of the Operating Budget Act, if the operating budget for that fiscal year was amended by a subsequent appropriation act",
        "full-time equivalent (FTE) counts by fund type",
      ])
        if (!meta.description.includes(s)) throw new Error(`the description no longer says "${s}"`);
      const updated = meta.dataUpdatedAt.slice(0, 10);

      // ---- Rows, against the server's own sums by year ----
      const rows = await readDeRows(raw.rows.path);
      const years = [...new Set(rows.map((r) => r.year))].sort();
      if (JSON.stringify(years) !== JSON.stringify(DE_FILE_YEARS))
        throw new Error(`the file's years are now ${years.join(", ")}`);
      const server = readJson(
        raw.totals.path,
        z.array(z.object({ fiscalyear: z.string(), lines: z.string(), fte: z.string() })),
      );
      if (server.length !== years.length)
        throw new Error("the server's years differ from the rows'");
      for (const s of server) {
        const y = Number(s.fiscalyear);
        const mine = rows.filter((r) => r.year === y);
        if (mine.length !== Number(s.lines))
          throw new Error(`${y}: ${mine.length} position rows, the server counts ${s.lines}`);
        if (Math.abs(totalOf(mine) - Number(s.fte)) > 0.005)
          throw new Error(`${y}: ${totalOf(mine)} full-time equivalents, the server sums ${s.fte}`);
      }

      // ---- Scope: the school districts' and charter schools' positions are left out ----
      for (const r of rows.filter(isSchools))
        if (r.apu !== SCHOOLS.apu || deptCode(r) !== "95")
          throw new Error(`${r.year} ${r.deptid}: unit ${SCHOOLS.prefix} is now "${r.apu}"`);
      for (const y of years)
        if (sumWhere(rows, y, isSchools) <= 0) throw new Error(`${y}: no ${SCHOOLS.apu} positions`);
      const state = rows.filter((r) => !isSchools(r));
      const schools = (y: number) => sumWhere(rows, y, isSchools);
      const total = (y: number) => totalOf(state.filter((r) => r.year === y));

      // Departments that aren't in every year (a reorganization, not a change of scope).
      const deptYears = new Map<string, number[]>();
      for (const r of state) {
        const ys = deptYears.get(deptCode(r)) ?? [];
        if (!ys.includes(r.year)) ys.push(r.year);
        deptYears.set(deptCode(r), ys);
      }
      const names = latestNames(state);
      const partial = [...deptYears].filter(([, ys]) => ys.length !== years.length);
      if (partial.length !== 1 || firstOf(partial)[0] !== "16")
        throw new Error(
          `departments not in every year: ${partial.map(([c, ys]) => `${c} (${ys.join(", ")})`).join("; ")}`,
        );
      const hrFirst = Math.min(...firstOf(partial)[1]);
      const omb = (y: number) => sumWhere(state, y, (x) => apuCode(x) === "1002");
      if (omb(hrFirst) >= omb(hrFirst - 1))
        throw new Error("OMB's positions no longer fall with HR's start");

      // ---- The years shown ----
      const shown = years.filter((y) => y >= DE_FIRST_YEAR && y <= DE_LAST_YEAR);
      const results: YearResult[] = [];
      for (const y of shown) {
        const period = yearPeriod(BASIS, y);
        const res = aggregateYear({
          period,
          // The budget dates no count (fields.headcount kind "budget"): the year's last day is kept
          // for filing only and never printed.
          headcountDate: period.periodEnd,
          positions: dePositions(state, y, names),
          earnings: [],
          dedupe: "sum",
          detail: y === DE_LAST_YEAR,
        });
        if (res.headcount !== Math.round(total(y)))
          throw new Error(`${y}: rounding moved the total`);
        results.push(res);
        console.log(
          `${y}: ${f(res.headcount)} positions (${f2(total(y))} FTE; ${f2(schools(y))} school positions left out), ${res.agencies.length} departments listed`,
        );
      }

      // ---- Cross-check: Section 1 of each operating budget act ----
      const reconciliation: PayrollReconciliation[] = [];
      const cross: { year: number; ours: number; theirs: number; diffs: string[] }[] = [];
      for (const res of results) reconciliation.push(treeSumCheck(res, DE.positionsSourceId));
      for (const a of DE_ACTS) {
        const y = a.fy;
        const s = actSection1(entryOf(raw.acts, y).path);
        const inYear = rows.filter((r) => r.year === y);
        const codes = [...new Set(inYear.map(deptCode))].sort();
        if (codes.length !== s.departments.length)
          throw new Error(
            `${y}: ${codes.length} departments in the file, ${s.departments.length} in the act`,
          );
        const diffs: string[] = [];
        codes.forEach((code, i) => {
          const act = itemAt(s.departments, i);
          const name = entryOf(names.department, code);
          const key = name.toUpperCase().split(" ").slice(0, 2).join(" ");
          if (!act.name.includes(key)) throw new Error(`${y}: the act's ${act.name} isn't ${name}`);
          const mine = totalOf(inYear.filter((r) => deptCode(r) === code));
          const theirs = actPositions(act);
          if (Math.abs(mine - theirs) > 0.05)
            diffs.push(`${name}, ${f2(mine)} in the file against ${f2(theirs)} in the act`);
        });
        const ours = r2(totalOf(inYear));
        const theirs = actPositions(s.grandTotal);
        const edu = s.totals.find((t) => t.label === "TOTAL -- PUBLIC EDUCATION");
        if (edu === undefined) throw new Error(`${y}: no TOTAL -- PUBLIC EDUCATION`);
        if (Math.abs(actPositions(edu) - sumWhere(rows, y, (r) => deptCode(r) === "95")) > 0.05)
          throw new Error(`${y}: Public Education differs from the act`);
        const ok = Math.abs(ours - theirs) <= 2;
        cross.push({ year: y, ours, theirs, diffs });
        reconciliation.push({
          check: "published_crosscheck",
          year: y,
          ours,
          theirs,
          ratio: null,
          status: ok ? "pass" : "fail",
          note: `Every authorized position in the file for fiscal ${y}, the school districts' and charter schools' ${f2(schools(y))} included, against the GRAND TOTAL of Section 1 of the Fiscal Year ${y} Operating Budget Act (Laws of Delaware, Volume ${a.volume}, Chapter ${a.chapter}), all funds: ${
            Math.abs(ours - theirs) < 0.05
              ? "the same"
              : `${f2(Math.abs(ours - theirs))} ${ours > theirs ? "more" : "fewer"} in the file`
          }${diffs.length === 0 ? ", department by department." : `; by department, ${diffs.join("; ")}. The portal says its figures differ from Section 1 where a later appropriation act amended the budget.`}`,
          sourceId: DE.actSourceId(y),
        });
      }

      // ---- Census ----
      const aspep = aspepFigures(o.repoRoot, DE.placeId);
      const census = stateGovernmentRecords(o.repoRoot, DE.placeId);
      const ratios: { year: number; all: number; outside: number }[] = [];
      for (const res of results) {
        const y = res.period.year;
        const a = aspep.get(y);
        const c = census.get(y);
        if (a === undefined || c === undefined) {
          if (y === DE_LAST_YEAR) continue; // Census's March 2026 survey isn't out yet.
          throw new Error(`no Census survey for March ${y}`);
        }
        const schools = sumLines(c, ["k12_instruction", "k12_other"]);
        if (schools.ft + schools.pt !== 0)
          throw new Error(`Census ${y} now counts school staff in the state government`);
        const r = ratio4(res.headcount, a.employees);
        const ok = r >= DE_ASPEP_BAND.min && r <= DE_ASPEP_BAND.max;
        const he = higherEducationOf(c);
        const heOurs = sumWhere(state, y, (x) => deptCode(x) === HIGHER_ED.code);
        ratios.push({
          year: y,
          all: r,
          outside: (res.headcount - heOurs) / (a.employees - he.people),
        });
        reconciliation.push({
          check: "aspep_headcount",
          year: y,
          ours: res.headcount,
          theirs: a.employees,
          ratio: r,
          status: ok ? "explained" : "fail",
          note: `Ratio ${r.toFixed(2)} (${ok ? "within" : "outside"} the expected ${DE_ASPEP_BAND.min.toFixed(2)}–${DE_ASPEP_BAND.max.toFixed(2)}): ${f(res.headcount)} budgeted full-time-equivalent positions in fiscal ${y} against Census's ${f(a.employees)} state government employees in March ${y}. ${DE_ASPEP_BAND.justification}`,
          sourceId: a.sourceId,
        });
      }

      // The figures quoted in the band's justification, the coverage and the notes still hold.
      const he25 = higherEducationOf(entryOf(census, 2025));
      const he16 = higherEducationOf(entryOf(census, 2016));
      const he17 = higherEducationOf(entryOf(census, 2017));
      const college25 = sumWhere(state, 2025, (x) => deptCode(x) === HIGHER_ED.code);
      const outsideLo = Math.min(...ratios.map((x) => x.outside));
      const outsideHi = Math.max(...ratios.map((x) => x.outside));
      const r16 = must(
        ratios.find((x) => x.year === 2016),
        "ratios.find(…)",
      ).all;
      const r17 = must(
        ratios.find((x) => x.year === 2017),
        "ratios.find(…)",
      ).all;
      const posOutside = (y: number) =>
        total(y) - sumWhere(state, y, (x) => deptCode(x) === HIGHER_ED.code);
      const censusOutside = (y: number) =>
        entryOf(aspep, y).employees - higherEducationOf(entryOf(census, y)).people;
      const higherEd = readJson(
        raw.higherEd.path,
        z.array(z.object({ apu: z.string(), budgettype: z.string(), amount: z.string() })),
      );
      const he = (apu: string, type: string) =>
        Number(higherEd.find((x) => x.apu === apu && x.budgettype === type)?.amount ?? NaN);
      const ud = he("University of Delaware", "EXP");
      const dsu = he("Delaware State University", "EXP");
      if (higherEd.some((x) => x.budgettype === "POS" && x.apu !== HIGHER_ED.college))
        throw new Error("the budget now lists positions at another college");
      if (
        he25.people !== 14_106 ||
        he25.partTime !== 8_136 ||
        college25 !== 1_153 ||
        he("Delaware Technical Community College", "POS") !== 1_153 ||
        schools(2025) !== 16_492.1 ||
        outsideLo.toFixed(2) !== "0.89" ||
        outsideHi.toFixed(2) !== "1.01" ||
        r16.toFixed(2) !== "0.58" ||
        r17.toFixed(2) !== "0.54" ||
        he17.people - he16.people !== 2_465 ||
        he17.partTime - he16.partTime <= (he17.people - he16.people) / 2 ||
        Math.abs(posOutside(2025) - posOutside(2016) - 1_000) > 50 ||
        Math.abs(censusOutside(2025) - censusOutside(2016)) > 500 ||
        !(ud > 0) ||
        !(dsu > 0)
      )
        throw new Error("Figures quoted in the band's justification or the coverage have changed");

      // ---- Notes, measured from the files ----
      const last = lastOf(results);
      const detail = must(last.detail, "last.detail");
      const rounded = (y: number) =>
        state.filter((r) => r.year === y && hundredths(r.fte) % 100 !== 0);
      const crossYears = cross.map((x) => x.year);
      const off = cross.filter((x) => Math.abs(x.ours - x.theirs) >= 0.1);
      const pt = (y: number) => {
        const t = entryOf(census, y).totals.partTimeEmployees;
        if (t.kind !== "value") throw new Error(`Census ${y}: no part-time count`);
        return t.amount;
      };

      const notes = [
        `The Office of Management and Budget's file gives the authorized full-time-equivalent positions of every program unit and fund in each year's operating budget, as enacted, from fiscal 2016 to 2026 (last updated ${dateInWords(updated)}; it doesn't yet have fiscal 2027). It has no names, people, job titles or pay of any kind, so this layer shows how many positions the State budgets and in which departments and appropriation units; it can't show who holds them, how many are filled or what they pay. The State's open-data portal has no State employee pay file. Census's survey below gives the State government's employees and March payroll.`,
        `What the count is: in total, each year from fiscal ${Math.min(...crossYears)} to ${Math.max(...crossYears)} equals, to within a tenth of a position, the GRAND TOTAL of authorized positions in Section 1 of that year's Operating Budget Act, all funds (${cross.map((x) => `${f2(x.theirs)} in fiscal ${x.year}`).join(", ")})${off.length === 0 ? "" : `, except ${off.map((x) => `fiscal ${x.year}, where the file has ${f2(Math.abs(x.ours - x.theirs))} ${x.ours > x.theirs ? "more" : "fewer"} (${x.diffs.join("; ")})`).join(" and ")}; the portal says its figures differ from Section 1 where a later appropriation act amended the budget`}. Department by department the file and the acts agree in every other case. Those totals include the school districts' and charter schools' positions, which this layer leaves out.`,
        `Scope: the budget funds the positions of Delaware's school districts and charter schools through the Department of Education ("District and Charter Operations", ${schools(DE_FIRST_YEAR).toLocaleString("en-US")} positions in fiscal ${DE_FIRST_YEAR} and ${schools(DE_LAST_YEAR).toLocaleString("en-US")} in fiscal ${DE_LAST_YEAR}). Their staff work for the districts and charter schools, and Census counts no elementary or secondary school staff in Delaware's state government, so the layer leaves them out and keeps to the State government: the Legislative and Judicial branches, the elected offices, the executive departments, the Department of Education's own offices and programs, and Delaware Technical Community College. The Department of Education's "Educator Average Salary" and "Educator Salary Distribution" on the same portal report school staff by school year, already aggregated; they are the districts', not the State's.`,
        `Positions are full-time equivalents with up to two decimals (${rounded(DE_LAST_YEAR).length} of ${state.filter((r) => r.year === DE_LAST_YEAR).length} program-unit and fund lines in fiscal ${DE_LAST_YEAR} have a fraction). The site rounds them to whole positions by largest remainders: the year's total, rounded, is shared among the departments and each department's among its appropriation units, so the year equals the State's own total rounded (${f(last.headcount)} for ${f2(total(DE_LAST_YEAR))} in fiscal ${DE_LAST_YEAR}) and every department and unit is within one position of its own total. The file lists a line for each fund (General Fund, Appropriated Special Funds, Non-appropriated Special Funds and the Transportation Trust Fund); they are added together.`,
        `The Department of Human Resources first appears in fiscal ${hrFirst}, with ${f(sumWhere(state, hrFirst, (x) => deptCode(x) === "16"))} positions, the year the Office of Management and Budget's fell from ${f(omb(hrFirst - 1))} to ${f(omb(hrFirst))}; it is shown as a department of its own from then on, and the earlier years' positions stay where the budget put them. Department and unit names are the latest the file gives for each code.`,
        `Census counts people, the file positions. Outside higher education the budgeted positions are ${outsideLo.toFixed(2)} to ${outsideHi.toFixed(2)} times Census's state government employees from 2016 to 2025 (${ratios.map((x) => `${x.outside.toFixed(2)} in ${x.year}`).join(", ")}): the positions there grew from ${f(posOutside(2016))} to ${f(posOutside(2025))}, while Census's employees there went from ${f(censusOutside(2016))} to ${f(censusOutside(2025))}. In higher education, Census's ${f(he25.people)} people in March 2025 (${f(he25.partTime)} part-time) compare with the ${f(college25)} budgeted positions at Delaware Technical Community College; the budget appropriates ${millions(ud)} to the University of Delaware and ${millions(dsu)} to Delaware State University in fiscal 2025 but lists no positions for them. Census's part-time count for the whole State government was ${f(pt(2025))} in March 2025.`,
        `The largest departments by budgeted positions in fiscal ${DE_LAST_YEAR}: ${detail.agencies
          .slice(0, 6)
          .map((x) => `${x.name} (${f(x.n)})`)
          .join(
            ", ",
          )}. Appropriation units are the units each department's budget is appropriated to (a division, an institution, a campus).`,
      ];

      const T =
        "Delaware Office of Management and Budget, Annual Appropriated Expense and Positions Budgets";
      const src = (
        id: string,
        name: string,
        dataset: string,
        c: Parameters<typeof cachedSource>[0],
        coversYear: number,
        terms: string,
      ) => cachedSource(c, { id, name, dataset, coversYear, terms });
      const sources: Source[] = [
        src(
          DE.positionsSourceId,
          T,
          `Every position row (authorized full-time equivalents by program unit and fund), fiscal 2016 to 2026 (dataset ${DE.dataset}, ${DE.page}); the school districts' and charter schools' positions are left out`,
          raw.rows,
          DE_LAST_YEAR,
          DE_TERMS,
        ),
        src(
          DE.totalsSourceId,
          T,
          `Position rows and full-time equivalents by fiscal year, summed on the State's server (SoQL: ${totalsQuery}), which the rows add up to`,
          raw.totals,
          DE_LAST_YEAR,
          DE_TERMS,
        ),
        src(
          `${DE.totalsSourceId}-higher-education`,
          T,
          `Higher Education's appropriations and positions by unit in fiscal 2025, summed on the State's server (SoQL: ${higherEdQuery})`,
          raw.higherEd,
          2025,
          DE_TERMS,
        ),
        src(
          DE.metaSourceId,
          T,
          `The dataset's metadata: its description ("as enacted in the final operating budget acts"), attribution, coverage and last update (${dateInWords(updated)})`,
          raw.meta,
          DE_LAST_YEAR,
          DE_TERMS,
        ),
        ...DE_ACTS.map((a) =>
          src(
            DE.actSourceId(a.fy),
            `Laws of Delaware, Volume ${a.volume}, Chapter ${a.chapter}: the Fiscal Year ${a.fy} Operating Budget Act as enacted`,
            "Section 1: authorized positions by department and fund, and the GRAND TOTAL, for the cross-check",
            entryOf(raw.acts, a.fy),
            a.fy,
            ACT_TERMS,
          ),
        ),
      ];

      for (const r of reconciliation.filter((c) => c.check !== "tree_sum"))
        console.log(`${r.check} ${r.year}: ${r.ratio ?? ""} (${r.ours} / ${r.theirs}) ${r.status}`);
      for (const x of ratios)
        console.log(`${x.year}: outside higher education ${x.outside.toFixed(3)}`);
      for (const n of notes) console.log(`NOTE: ${n}`);
      return {
        meta: {
          placeId: DE.placeId,
          name: DE.name,
          kind: "state",
          publisher: DE.publisher,
          yearBasis: BASIS,
          definitions: DE_DEFINITIONS,
          coverage: DE_COVERAGE,
          gaps: DE_GAPS,
          aspepBand: DE_ASPEP_BAND,
          // Budgeted positions, not people, as Maryland's file: no pay, job titles, full- or part-time
          // field or appointment type, and no count day. The appropriation unit is the division level;
          // there is no job level.
          fields: {
            schedule: { kind: "none" },
            temporary: false,
            headcount: { kind: "budget" },
            jobs: false,
          },
          labels: DE_LABELS,
          notes,
        },
        years: results,
        receipts: (y) => ({
          headcount: {
            sourceId: DE.positionsSourceId,
            query: `Annual Appropriated Expense and Positions Budgets (data.delaware.gov dataset ${DE.dataset}), SoQL: ${rowsQuery}; the amount column summed over fiscalyear = ${y.period.year} without the ${SCHOOLS.apu} unit (deptid 9502..) (${f2(total(y.period.year))} full-time equivalents in ${state.filter((r) => r.year === y.period.year).length} lines), each department and appropriation unit rounded to whole positions`,
          },
          wages: {
            sourceId: DE.metaSourceId,
            query: "The file has no pay column: no wages are read",
          },
        }),
        reconciliation,
        sources,
      };
    },
  });
