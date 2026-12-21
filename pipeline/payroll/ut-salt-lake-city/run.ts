// Salt Lake City payroll: npx tsx pipeline/payroll/ut-salt-lake-city/run.ts [--offline]
// Reads Salt Lake City's compensation from Transparent Utah (config.ts) for fiscal 2014 to 2026,
// publishes fiscal 2024 to 2026 (the years with pay types) and writes data/payroll/4967000.json and
// data/sources/payroll/4967000.json. --offline builds from the cached files only and rewrites
// nothing when nothing changed.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import { validateWorkforceFile, type FunctionLine } from "../../../schema/workforce.ts";
import { aggregateYear, yearPeriod, type YearResult } from "../lib/aggregate.ts";
import {
  aspepChecks,
  aspepFigures,
  sourceTotalCheck,
  treeSumCheck,
  wageSplitCheck,
} from "../lib/reconcile.ts";
import type { YearBasis } from "../lib/types.ts";
import {
  BENEFIT_TYPES,
  entitiesUrl,
  SLC,
  SLC_ASPEP_BAND,
  SLC_COVERAGE,
  SLC_DEFINITIONS,
  SLC_GAPS,
  SLC_HELD_BACK,
  SLC_TERMS,
  SLC_WAGE_BAND,
  SLC_YEARS,
  slcPayKind,
} from "./config.ts";
import { fetchSaltLakeCity } from "./fetch.ts";
import {
  isWage,
  readEntities,
  readSlcFile,
  slcOldYear,
  slcYearRows,
  type SlcYearFile,
  type SlcYearRows,
} from "./read.ts";
import { entryOf, itemAt, lastOf, must } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";
import { runPayrollPlace } from "../lib/place-runner.ts";

const BASIS: YearBasis = { kind: "fiscal", startMonth: 7 };
const f = (n: number) => Math.round(n).toLocaleString("en-US");
const millions = (n: number) => `$${(n / 1e6).toFixed(1)} million`;
const range = (xs: number[], digits = 2) => {
  const lo = Math.min(...xs).toFixed(digits);
  const hi = Math.max(...xs).toFixed(digits);
  return lo === hi ? lo : `${lo} to ${hi}`;
};

export interface CensusLine {
  employees: number;
  partTime: number;
  marchPayroll: number;
}

/** Census's lines for the city government, by year: libraries, and parks and recreation. */
export function censusLines(
  repoRoot: string,
): Map<number, { libraries: CensusLine; parks: CensusLine }> {
  const path = join(repoRoot, "data", "workforce", `${SLC.placeId}.json`);
  const file = validateWorkforceFile(JSON.parse(readFileSync(path, "utf8")), path);
  const out = new Map<number, { libraries: CensusLine; parks: CensusLine }>();
  for (const r of file.records) {
    if (r.scope !== "city_government" || r.byFunction.kind !== "value") continue;
    const lines: Readonly<Record<string, FunctionLine | undefined>> = r.byFunction.lines;
    const one = (k: string): CensusLine => {
      const l = lines[k];
      if (l === undefined) throw new Error(`Census ${r.year}: no ${k} line`);
      return { employees: l.ft + l.pt, partTime: l.pt, marchPayroll: l.ftPay + l.ptPay };
    };
    out.set(r.year, { libraries: one("libraries"), parks: one("parks_recreation") });
  }
  return out;
}

if (isMain(import.meta))
  await runPayrollPlace({
    place: SLC,
    read: fetchSaltLakeCity,
    pageSourceId: SLC.pageSourceId,
    async build(raw, o) {
      // The entity list: the City is entity 571, and the Library, the Housing Authority and the
      // School District report on their own.
      const entities = readEntities(raw.entities.path);
      const named = (id: number) => entities.find((e) => e.id === id)?.name;
      if (named(SLC.entity) !== SLC.entityName)
        throw new Error(`Entity ${SLC.entity} is ${named(SLC.entity)}`);
      for (const e of Object.values(SLC.ownEntities)) {
        if (named(e.id) !== e.name)
          throw new Error(`Entity ${e.id} is ${named(e.id)}, not ${e.name}`);
        if (!entities.some((x) => x.id === e.id && x.year === SLC.lastYear - 1))
          throw new Error(`${e.name} has no fiscal ${SLC.lastYear - 1} compensation`);
      }
      const cityYears = entities.filter((e) => e.id === SLC.entity).map((e) => e.year);
      for (const y of [...SLC_HELD_BACK, ...SLC_YEARS])
        if (!cityYears.includes(y))
          throw new Error(`The entity list has no fiscal ${y} for the City`);

      const all: SlcYearFile[] = [];
      for (const r of raw.years) all.push(await readSlcFile(r.path, r.year));
      const files = all.filter((x) => SLC_YEARS.includes(x.year));
      const old = all.filter((x) => SLC_HELD_BACK.includes(x.year));

      const years: YearResult[] = [];
      const meta = new Map<number, Omit<SlcYearRows, "positions" | "earnings">>();
      for (const file of files) {
        const y = file.year;
        const period = yearPeriod(BASIS, y);
        const rows = slcYearRows(file);
        const res = aggregateYear({
          period,
          headcountDate: period.periodEnd,
          positions: rows.positions,
          earnings: rows.earnings,
          // Pay lines are parts of a person's year (by fund, department, title and pay type).
          dedupe: "sum",
          detail: y === SLC.lastYear,
        });
        const { positions: _p, earnings: _e, ...m } = rows;
        meta.set(y, m);
        years.push(res);
        console.log(
          `${y}: ${file.lines.length} lines, ${rows.people} keys, ${res.headcount} held a position, ${res.peoplePaid} paid, wages $${(res.wages.total / 1e6).toFixed(1)}M (reg ${(res.wages.regular / 1e6).toFixed(1)}, ot ${(res.wages.overtime / 1e6).toFixed(1)}, other ${(res.wages.other / 1e6).toFixed(1)}), median paid $${res.medianWagesPaid}, ${rows.multiAgency} in two departments (${rows.multiAgencyBoth40k} over $40K in both), ${rows.redactedGroups} withheld-name groups ($${(rows.redactedCents / 1e8).toFixed(2)}M), ${rows.payoutOnly} paid only other pay, max named $${(rows.maxPersonCents / 100).toFixed(0)}, ${res.agencies.length} departments, ${file.caseMerged} titles in two cases, ${file.negativeLines} negative wage lines`,
        );
      }

      // Constant staffing is the Fire Department's alone.
      for (const file of files) {
        const cs = file.byType.get("WAGES|Constant Staffing");
        if (cs !== undefined && (cs.agencies.size !== 1 || !cs.agencies.has("Fire")))
          throw new Error(`${file.year}: constant staffing in ${[...cs.agencies].join(", ")}`);
      }

      const wageCents = (file: SlcYearFile) =>
        [...file.byType].reduce((s, [t, c]) => s + (isWage(file, t) ? c.cents : 0), 0);
      const typeCents = (file: SlcYearFile, types: string[]) =>
        types.reduce((s, t) => s + (file.byType.get(t)?.cents ?? 0), 0);

      const reconciliation: PayrollReconciliation[] = [];
      for (const [i, y] of years.entries()) {
        const yr = y.period.year;
        reconciliation.push(
          wageSplitCheck(y, SLC.sourceId(yr)),
          sourceTotalCheck(
            y,
            Math.round(wageCents(itemAt(files, i)) / 100),
            SLC.sourceId(yr),
            "the file's net amounts on every pay line counted as wages, as written",
          ),
          treeSumCheck(y, SLC.sourceId(yr)),
        );
      }
      const aspep = aspepFigures(o.repoRoot, SLC.placeId);
      reconciliation.push(
        ...aspepChecks(years, aspep, SLC_ASPEP_BAND, SLC_WAGE_BAND, "city government"),
      );

      // ---- Notes, measured from the files ----
      const census = censusLines(o.repoRoot);
      const last = lastOf(years);
      const ly = last.period.year;
      const lm = entryOf(meta, ly);
      const lf = lastOf(files);
      const detail = must(last.detail, "last.detail");
      const head = reconciliation.filter((r) => r.check === "aspep_headcount");
      const ratios = head.map((r) => must(r.ratio, "r.ratio"));
      const wageRatios = reconciliation
        .filter((r) => r.check === "aspep_payroll")
        .map((r) => must(r.ratio, "r.ratio"));
      const aspepYears = head.map((r) => r.year);
      const yearOf = (yr: number) =>
        must(
          years.find((x) => x.period.year === yr),
          "years.find(…)",
        );
      const without = aspepYears.map((yr) => {
        const a = entryOf(aspep, yr);
        const c = entryOf(census, yr);
        const y = yearOf(yr);
        return {
          year: yr,
          head: y.headcount / (a.employees - c.libraries.employees),
          regular: y.wages.regular / (a.marchPayroll - c.libraries.marchPayroll),
          wages: y.wages.total / (a.marchPayroll - c.libraries.marchPayroll),
        };
      });
      const lastCensus = Math.max(...aspepYears);
      const lc = entryOf(census, lastCensus);
      const la = entryOf(aspep, lastCensus);
      const benefits = (file: SlcYearFile) => typeCents(file, BENEFIT_TYPES);
      const reimbursements = (file: SlcYearFile) =>
        typeCents(file, ["BENEFITS|Tuition Reimbursement", "WAGES|Relocation Reimbursement"]);
      const constant = (file: SlcYearFile) => typeCents(file, ["WAGES|Constant Staffing"]);
      const redacted = [...meta.entries()];
      const payoutOnly = [...meta.values()].map((m) => m.payoutOnly);
      const negatives = files.map((x) => x.negativeLines);
      // Seasonal work: people whose only regular pay came from Public Lands (parks, golf, the
      // cemetery and urban forestry) and who were paid less than $10,000 in the year.
      const seasonal = (() => {
        const rows = slcYearRows(lf);
        const pay = new Map(rows.earnings.map((e) => [e.person, e.regular + e.overtime + e.other]));
        return rows.positions.filter(
          (p) => p.agency.name === "Public Lands" && (pay.get(p.person) ?? 0) < 10_000,
        ).length;
      })();
      const oldYears = old.map((x) => ({ year: x.year, ...slcOldYear(x) }));
      const oldText = oldYears
        .map((x) => {
          const a = aspep.get(x.year);
          return `fiscal ${x.year}: ${f(x.people)} people paid, ${millions(x.cents / 100)}${a === undefined ? "" : ` (${(x.people / a.employees).toFixed(2)} times Census's March count, wages ${(x.cents / 100 / a.marchPayroll).toFixed(1)} times its March payroll)`}`;
        })
        .join("; ");

      const notes = [
        `Transparent Utah gives the City's compensation as pay lines: each person's pay in the year by fund, department, title and pay type, with the benefits paid on their behalf on lines of their own. The file has no active flag, end date or employee ID, so the headcount is everyone paid regular pay (salaries, or short-term disability or parental leave pay) above zero during the fiscal year, each counted once, in the department and title that paid them the most regular pay, with all their pay. Of the ${f(lm.people)} people in the fiscal ${ly} file, ${f(last.headcount)} were paid regular pay; ${f(lm.payoutOnly)} were paid only other pay (${range(payoutOnly, 0)} a year), which is in the year's wages; the rest had only benefit lines or corrections. Pay lines below zero are corrections and are counted as written (${range(negatives, 0)} a year). The file has no level between the department and the title, so departments have no divisions here.`,
        `The file has no employee ID: a person's lines are tied together by name as the file streams in, and only a line number is kept; no name is read or stored. Two employees with the same name count as one, in the department that paid them the most. In fiscal ${ly}, ${f(lm.multiAgency)} people were paid regular pay by two departments or more; ${f(lm.multiAgencyBoth40k)} of them were paid over $40,000 by each of two, which points to two people with one name rather than a move. The City withholds the names of some police officers, sergeants and lieutenants, writing "EMPLOYEE EMPLOYEE" in fiscal 2024 and 2026 and "POLICE POLICE" in fiscal 2025 on their lines, which the City sums for the group, so how many people they are can't be told; they are counted once per title (${redacted.map(([y, m]) => `${m.redactedGroups} in fiscal ${y}, ${millions(m.redactedCents / 100)} of wages`).join("; ")}). At the average pay of the named officers with the same titles, the groups would be about ${range(
          redacted.map(([, m]) => m.redactedEstimate),
          0,
        )} people a year, so the headcount leaves out about ${range(
          redacted.map(([, m]) => m.redactedEstimate - m.redactedGroups),
          0,
        )}; their wages are all counted.`,
        `Wages are regular pay, overtime and other pay as the file's pay types give them (config.ts maps each; the City files some under WAGES one year and BENEFITS another, and they are counted alike). Overtime includes the Fire Department's constant staffing (${millions(constant(lf) / 100)} in fiscal ${ly}; the file names it from fiscal 2025, and in fiscal 2024 it is within overtime or salaries). Left out: benefits paid on employees' behalf (${millions(benefits(lf) / 100)} in fiscal ${ly}: insurance, Social Security and Medicare, State retirement, the retiree health trust, health savings contributions and workers' compensation) and tuition and relocation reimbursements (${millions(reimbursements(lf) / 100)}). Titles the file writes in two cases in one year ("Chief Of Police" and "Chief of Police") are counted as one, under the spelling most lines use.`,
        `The file gives no pay rate, annual salary, hire date, full- or part-time field or appointment type, so full-time salaries, years of service, the schedule and temporary appointments can't be shown. The median is of what each person was paid in the year, so it includes people who worked only part of it: in fiscal ${ly}, ${f(seasonal)} of the people counted in Public Lands (parks, golf courses, the cemetery and urban forestry) were paid less than $10,000, most of them seasonal workers.`,
        `Census counts the Salt Lake City Public Library as part of the city government (${f(lc.libraries.employees)} of its ${f(la.employees)} employees in March ${lastCensus}, ${f(lc.libraries.partTime)} of them part time, and ${millions(lc.libraries.marchPayroll)} of its ${millions(la.marchPayroll)} March payroll). The Library reports to Transparent Utah as an entity of its own, with its own payroll, so none of its staff are in this file; the Salt Lake City Housing Authority and School District report on their own too. So the file's headcount is ${range(ratios)} times Census's city government count in ${Math.min(...aspepYears)} and ${lastCensus}, and ${range(without.map((x) => x.head))} times it without libraries: above it, because the file counts everyone paid during the fiscal year, while Census counts one March pay period, so people who left or joined during the year and summer seasonal workers (Census counts ${f(lc.parks.partTime)} part-time parks and recreation employees in March ${lastCensus}) are in the file but not in Census's count. The year's wages are ${range(wageRatios, 1)} times Census's one-month March payroll, and ${range(
          without.map((x) => x.wages),
          1,
        )} times it without libraries; regular pay alone is ${range(
          without.map((x) => x.regular),
          1,
        )} times it, a little more than twelve months of pay, and overtime (${range(
          aspepYears.map((yr) => (yearOf(yr).wages.overtime / yearOf(yr).wages.total) * 100),
          1,
        )} percent of wages) and other pay add the rest. The file doesn't say how the City counts one month's payroll for Census, so the part above twelve can't be traced further.`,
        `The largest departments in fiscal ${ly}: ${detail.agencies
          .slice(0, 4)
          .map((a) => `${a.name} (${f(a.n)} people, ${millions(a.wages)})`)
          .join(
            ", ",
          )}. Each year's wages equal the file's pay lines summed as written. Fiscal 2014 to 2023 are held back: the City reported them in an older layout, one wage line per person with no split into regular, overtime and other pay, so they can't be shown beside the later years without overtime reading as zero, and several hold far fewer people than Census counts (${oldText}).`,
      ];

      const name = "Utah Office of the State Auditor, Transparent Utah (Employee Compensation)";
      const sources: Source[] = [
        {
          id: SLC.pageSourceId,
          name,
          dataset:
            'Transparent Utah\'s Compensation Downloader, "download ALL employee compensation for a selected entity and given year"; Salt Lake City is entity 571, one answer per fiscal year',
          url: SLC.page,
          coversYear: SLC.lastYear,
          retrieved: o.today,
          sha256: null,
          terms: SLC_TERMS,
        },
        {
          id: SLC.entitiesSourceId,
          name,
          dataset:
            "Transparent Utah's list of entities and the fiscal years each has compensation for, as the Compensation Downloader loads it (Salt Lake City, and the Salt Lake City Public Library, Housing Authority and School District as entities of their own)",
          url: entitiesUrl,
          coversYear: SLC.lastYear,
          retrieved: raw.entities.entry.retrieved,
          sha256: raw.entities.entry.sha256,
          terms: SLC_TERMS,
        },
        ...raw.years.map((r) => ({
          id: SLC.sourceId(r.year),
          name,
          dataset: `Salt Lake City compensation, fiscal ${r.year} (July 1, ${r.year - 1} to June 30, ${r.year}): pay lines by fund, department, title and pay type, read without the employee_name field (a person key computed as the answer streamed in)${SLC_HELD_BACK.includes(r.year) ? "; held back (an older layout with no pay types), read for the notes only" : ""}`,
          url: r.entry.url,
          coversYear: r.year,
          retrieved: r.entry.retrieved,
          sha256: r.entry.sha256,
          terms: SLC_TERMS,
        })),
      ];

      for (const r of reconciliation.filter((c) => c.check.startsWith("aspep")))
        console.log(`${r.check} ${r.year}: ${r.ratio} (${f(r.ours)} / ${f(r.theirs)})`);
      for (const x of without)
        console.log(
          `census ${x.year}: no libraries head ${x.head.toFixed(3)}, wages ${x.wages.toFixed(2)}, regular ${x.regular.toFixed(2)}`,
        );
      for (const x of files)
        for (const [t, c] of [...x.byType].sort((a, b) => b[1].cents - a[1].cents))
          console.log(
            `TYPE ${x.year} ${t} -> ${slcPayKind(t)} ${c.lines} ${(c.cents / 100).toFixed(2)}`,
          );
      for (const n of notes) console.log(`NOTE: ${n}`);
      return {
        meta: {
          placeId: SLC.placeId,
          name: SLC.name,
          kind: "city",
          publisher: SLC.publisher,
          yearBasis: BASIS,
          definitions: SLC_DEFINITIONS,
          coverage: SLC_COVERAGE,
          gaps: SLC_GAPS,
          aspepBand: SLC_ASPEP_BAND,
          // No full- or part-time field and no appointment type. The file gives each person's pay
          // for the year, so the headcount is everyone who held a position during it.
          fields: { schedule: { kind: "none" }, temporary: false, headcount: { kind: "year" } },
          notes,
        },
        years,
        receipts: (y) => ({
          headcount: {
            sourceId: SLC.sourceId(y.period.year),
            query: `Salt Lake City compensation, fiscal ${y.period.year} (Transparent Utah's Compensation Downloader, entity ${SLC.entity}); people (each person key counted once) whose WAGES lines described Salaries or Short Term Disability & Parental Payment net to more than zero`,
          },
          wages: {
            sourceId: SLC.sourceId(y.period.year),
            query:
              "The same lines: net_amount summed over every pay type counted as wages (config.ts SLC_PAY_TYPES), everyone paid in the year",
          },
        }),
        reconciliation,
        sources,
      };
    },
  });
