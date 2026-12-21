// Utah payroll: npx tsx pipeline/payroll/ut/run.ts [--offline]
// Reads the State of Utah's compensation files from Transparent Utah (config.ts) for fiscal 2015 to
// 2025 and writes data/payroll/49.json and data/sources/payroll/49.json. --offline builds from the
// cached files only and rewrites nothing when nothing changed.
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
  COMP_EARNED,
  entitiesUrl,
  UT,
  UT_ASPEP_BAND,
  UT_COVERAGE,
  UT_DEFINITIONS,
  UT_GAPS,
  UT_TERMS,
  UT_WAGE_BAND,
  utPayKind,
} from "./config.ts";
import { fetchUtah } from "./fetch.ts";
import { readEntities, readUtFile, utYearRows, type UtYearFile, type UtYearRows } from "./read.ts";
import { entryOf, itemAt, lastOf, must } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";
import { runPayrollPlace } from "../lib/place-runner.ts";

const BASIS: YearBasis = { kind: "fiscal", startMonth: 7 };
const f = (n: number) => Math.round(n).toLocaleString("en-US");
const millions = (n: number) => `$${f(n / 1e6)} million`;
const range = (xs: number[], digits = 2) =>
  `${Math.min(...xs).toFixed(digits)} to ${Math.max(...xs).toFixed(digits)}`;

export interface CensusLines {
  employees: number;
  marchPayroll: number;
}

/** Census's higher-education and hospitals lines for the state government, by year. */
export function censusLines(
  repoRoot: string,
): Map<number, { higherEd: CensusLines; hospitals: CensusLines }> {
  const path = join(repoRoot, "data", "workforce", `${UT.placeId}.json`);
  const file = validateWorkforceFile(JSON.parse(readFileSync(path, "utf8")), path);
  const out = new Map<number, { higherEd: CensusLines; hospitals: CensusLines }>();
  for (const r of file.records) {
    if (r.scope !== "state_government" || r.byFunction.kind !== "value") continue;
    const lines: Readonly<Record<string, FunctionLine | undefined>> = r.byFunction.lines;
    const sum = (keys: string[]): CensusLines => {
      let employees = 0;
      let marchPayroll = 0;
      for (const k of keys) {
        const l = lines[k];
        if (l === undefined) throw new Error(`Census ${r.year}: no ${k} line`);
        employees += l.ft + l.pt;
        marchPayroll += l.ftPay + l.ptPay;
      }
      return { employees, marchPayroll };
    };
    out.set(r.year, {
      higherEd: sum(["higher_education_instruction", "higher_education_other"]),
      hospitals: sum(["hospitals"]),
    });
  }
  return out;
}

/** The State's own hospitals, as the files write their units (org3). */
const STATE_HOSPITALS = ["DHHS State Hospital", "DHHS Utah State Developmental Center"];

if (isMain(import.meta))
  await runPayrollPlace({
    place: UT,
    read: fetchUtah,
    pageSourceId: UT.pageSourceId,
    async build(raw, o) {
      // The entity list: the State is entity 1, and the universities and colleges report on their own.
      const entities = readEntities(raw.entities.path);
      const named = (id: number) => entities.find((e) => e.id === id)?.name;
      if (named(UT.entity) !== UT.entityName) throw new Error(`Entity ${UT.entity} is ${named(1)}`);
      // The universities, colleges and technical colleges, and the system's Board of Regents, that
      // report on their own (charter schools and a mosquito district with "College" in their names
      // aside, and the system's college savings plan).
      const universities = [
        ...new Set(
          entities
            .filter(
              (e) => e.year === UT.lastYear && /University|College|Higher Education/.test(e.name),
            )
            .filter((e) => !/Charter|Academy|High School|Mosquito|Savings Plan/.test(e.name))
            .map((e) => e.name),
        ),
      ].sort();
      if (
        !universities.includes("University of Utah") ||
        !universities.includes("Utah State University")
      )
        throw new Error("The entity list doesn't list the universities as entities of their own");

      const files: UtYearFile[] = [];
      for (const r of raw.years) files.push(await readUtFile(r.path, r.year));

      const years: YearResult[] = [];
      const meta = new Map<number, Omit<UtYearRows, "positions" | "earnings">>();
      for (const file of files) {
        const y = file.year;
        const period = yearPeriod(BASIS, y);
        const rows = utYearRows(file);
        const res = aggregateYear({
          period,
          headcountDate: period.periodEnd,
          positions: rows.positions,
          earnings: rows.earnings,
          // Pay lines are parts of a person's year (by fund, unit and pay type); they add up.
          dedupe: "sum",
          detail: y === UT.lastYear,
        });
        const { positions: _p, earnings: _e, ...m } = rows;
        meta.set(y, m);
        years.push(res);
        console.log(
          `${y}: ${file.lines.length} lines, ${rows.people} keys, ${res.headcount} held a position, ${res.peoplePaid} paid, wages $${(res.wages.total / 1e6).toFixed(1)}M (reg ${(res.wages.regular / 1e6).toFixed(1)}, ot ${(res.wages.overtime / 1e6).toFixed(1)}, other ${(res.wages.other / 1e6).toFixed(1)}), median paid $${res.medianWagesPaid}, ${rows.multiAgency} in two departments (${rows.multiAgencyBoth40k} over $40K in both), ${rows.redactedGroups} withheld-name groups, ${rows.payoutOnly} paid only payouts, ${res.agencies.length} departments`,
        );
      }

      // The file's wage lines summed as written: every line whose category is pay.
      const wageCents = (file: UtYearFile) =>
        [...file.byCategory].reduce((s, [cat, c]) => s + (utPayKind(cat) ? c.cents : 0), 0);
      const leftOutCents = (file: UtYearFile, cats: string[]) =>
        cats.reduce((s, cat) => s + (file.byCategory.get(cat)?.cents ?? 0), 0);

      const reconciliation: PayrollReconciliation[] = [];
      for (const [i, y] of years.entries()) {
        const yr = y.period.year;
        reconciliation.push(
          wageSplitCheck(y, UT.sourceId(yr)),
          sourceTotalCheck(
            y,
            Math.round(wageCents(itemAt(files, i)) / 100),
            UT.sourceId(yr),
            "the file's net amounts on every pay line counted as wages, as written",
          ),
          treeSumCheck(y, UT.sourceId(yr)),
        );
      }
      const aspep = aspepFigures(o.repoRoot, UT.placeId);
      reconciliation.push(
        ...aspepChecks(years, aspep, UT_ASPEP_BAND, UT_WAGE_BAND, "state government"),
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
      const firstAspep = Math.min(...aspepYears);
      const without = aspepYears.map((yr) => {
        const a = entryOf(aspep, yr);
        const c = entryOf(census, yr);
        const y = must(
          years.find((x) => x.period.year === yr),
          "years.find(…)",
        );
        return {
          year: yr,
          noHigherHead: y.headcount / (a.employees - c.higherEd.employees),
          head: y.headcount / (a.employees - c.higherEd.employees - c.hospitals.employees),
          wages:
            y.wages.total / (a.marchPayroll - c.higherEd.marchPayroll - c.hospitals.marchPayroll),
        };
      });
      const lc = entryOf(census, ly);
      const la = entryOf(aspep, ly);
      const hospitalPeople = new Set(
        lf.lines
          .filter((l) => utPayKind(l.category) === "regular" && l.cents > 0)
          .filter((l) => STATE_HOSPITALS.includes(l.unit))
          .map((l) => l.person),
      ).size;
      const benefits = (file: UtYearFile) => leftOutCents(file, ["Employee Benefits"]);
      const accounts = (file: UtYearFile) =>
        leftOutCents(file, ["T&A-HRA Disbursements", "T&A-SL 401K Disbursements"]);
      const nonCash = (file: UtYearFile) =>
        leftOutCents(file, [
          "State Car Commute",
          "State Car Personal Use",
          "Non-Cash Misc Income",
          "Incentive Award - Cash Equivalent",
          "EE GTL Imp. uncollected",
          "Employee Relocation Reimbursement",
        ]);
      const compEarned = (file: UtYearFile) => leftOutCents(file, [COMP_EARNED]);
      const compUsed = (file: UtYearFile) => leftOutCents(file, ["Compensatory/Excess Time Used"]);
      const fileOf = (y: number) =>
        must(
          files.find((x) => x.year === y),
          "files.find(…)",
        );
      const redacted = [...meta.values()].map((m) => m.redactedGroups);
      const payoutOnly = [...meta.values()].map((m) => m.payoutOnly);
      const negatives = files.map((x) => x.negativeLines);
      const noTitle = files.filter((x) => x.noTitle > 0);

      const notes = [
        `Transparent Utah gives the State's compensation as pay lines: each person's pay in the year by fund, department, division, unit, title and pay category, with the benefits paid on their behalf on lines of their own. The file has no active flag, end date or employee ID, so the headcount is everyone paid regular pay (salaries and wages, paid leave or compensatory time off) above zero during the fiscal year, each counted once, in the department, division and title that paid them the most regular pay, with all their pay. Of the ${f(lm.people)} people in the fiscal ${ly} file, ${f(last.headcount)} were paid regular pay; ${f(lm.payoutOnly)} were paid only other pay, mostly leave and sick-leave payouts after leaving (${range(payoutOnly, 0)} a year), which is in the year's wages; the rest had only benefit lines or corrections. Pay lines below zero are corrections and are counted as written (${range(negatives, 0)} a year; from fiscal 2020 the State also books compensatory time earned and reverses it, lines that net to zero).`,
        `The file has no employee ID: a person's lines are tied together by name as the file streams in, and only a line number is kept; no name is read or stored. Two employees with the same name count as one, in the department that paid them the most. In fiscal ${ly}, ${f(lm.multiAgency)} people were paid regular pay by two departments or more; ${f(lm.multiAgencyBoth40k)} of them were paid over $40,000 by each of two, which points to two people with one name rather than a move. The State withholds the names of at-risk employees (peace officers, judges, prosecutors and others, by the Government Records Access and Management Act), writing "NOT PROVIDED" through fiscal 2024 and "REDACTED" in fiscal 2025; their lines are tied together by department, units and title instead, so withheld employees sharing a title in one unit count as one (${range(redacted, 0)} such groups a year; ${millions(lm.redactedCents / 100)} of wages in fiscal ${ly}).`,
        `Wages are regular pay, overtime and other pay as the file's categories give them (config.ts maps each). Left out: benefits paid on employees' behalf (${millions(benefits(lf) / 100)} in fiscal ${ly}), unused sick leave the State deposits into retirees' health reimbursement and 401(k) accounts (${millions(accounts(lf) / 100)}, from fiscal 2019, when the State's trust funds' disbursements entered the file), and the taxable value of non-cash items such as a state car's commute (${millions(nonCash(lf) / 100)}). Through fiscal 2019 the State booked the value of compensatory time as overtime when it was earned (${millions(compEarned(fileOf(2015)) / 100)} in fiscal 2015, ${millions(compEarned(fileOf(2019)) / 100)} in 2019); from fiscal 2020 it books it when the time is taken, in regular pay (compensatory time taken: ${millions(compUsed(fileOf(2019)) / 100)} in fiscal 2019, ${millions(compUsed(fileOf(2020)) / 100)} in 2020), so a little pay moves from overtime to regular pay that year. Awards rise in fiscal 2024 (other pay ${millions(
          must(
            years.find((y) => y.period.year === 2024),
            "years.find(…)",
          ).wages.other,
        )}, against ${millions(
          must(
            years.find((y) => y.period.year === 2023),
            "years.find(…)",
          ).wages.other,
        )} in 2023 and ${millions(last.wages.other)} in ${ly}).`,
        `The file gives no pay rate, annual salary, hire date, full- or part-time field or appointment type, so full-time salaries, years of service, the schedule and temporary appointments can't be shown. The median is of what each person was paid in the year, so it includes people who worked only part of it. Departments and divisions are written as each year's file writes them: the Departments of Health and of Human Services, for example, merged into the Department of Health and Human Services, which the file names for some staff in fiscal 2023 and for nearly all from fiscal 2024; the Department of Human Resource Management is named as part of Government Operations from fiscal 2021.${noTitle.length === 0 ? "" : ` ${noTitle.map((x) => `${x.noTitle} lines in fiscal ${x.year}`).join(" and ")} have no title and are counted under "Title not given".`}`,
        `Census counts the public universities and colleges as part of the state government (${f(lc.higherEd.employees)} of its ${f(la.employees)} Utah state employees in March ${ly}, and ${millions(lc.higherEd.marchPayroll)} of its ${millions(la.marchPayroll)} March payroll). Each reports to Transparent Utah as an entity of its own (${universities.length} universities, colleges, technical colleges and the Board of Regents in fiscal ${ly}, the University of Utah and Utah State University among them), with its own payroll, so none of their staff are in this file. Census's hospitals line (${f(lc.hospitals.employees)} employees in March ${ly}) is far larger than the State's own hospitals in the file, the Utah State Hospital and the Utah State Developmental Center (${f(hospitalPeople)} people paid regular pay there in fiscal ${ly}), which fits the University of Utah's hospitals, run by the University. So the file's headcount is ${range(ratios)} times Census's state government count in ${firstAspep} to ${ly}, ${range(without.map((x) => x.noHigherHead))} times its count without higher education, and ${range(without.map((x) => x.head))} times its count without higher education and hospitals: above it, because the file counts everyone paid during the fiscal year, while Census counts one March pay period, and because the State Hospital and Developmental Center, in the file, are on Census's hospitals line. The year's wages are ${range(wageRatios, 1)} times Census's one-month March payroll, and ${range(
          without.map((x) => x.wages),
          1,
        )} times it without higher education and hospitals.`,
        `The largest departments in fiscal ${ly}: ${detail.agencies
          .slice(0, 4)
          .map((a) => `${a.name} (${f(a.n)} people, ${millions(a.wages)})`)
          .join(
            ", ",
          )}. Each year's wages equal the file's pay lines summed as written. The State's benefit and leave pools ("Termination Pools") pay benefits and payouts only, never regular pay, so no one is counted there. Transparent Utah lists the State's compensation from fiscal 2009, but the Compensation Downloader's files start at fiscal 2015, and fiscal 2026 isn't posted yet.`,
      ];

      const name = "Utah Office of the State Auditor, Transparent Utah (Employee Compensation)";
      const sources: Source[] = [
        {
          id: UT.pageSourceId,
          name,
          dataset:
            'Transparent Utah\'s Compensation Downloader, "download ALL employee compensation for a selected entity and given year"; the State of Utah is entity 1, one file per fiscal year from 2015',
          url: UT.page,
          coversYear: UT.lastYear,
          retrieved: o.today,
          sha256: null,
          terms: UT_TERMS,
        },
        {
          id: UT.entitiesSourceId,
          name,
          dataset:
            "Transparent Utah's list of entities and the fiscal years each has compensation for (the State of Utah, and each university and college as its own entity)",
          url: entitiesUrl,
          coversYear: UT.lastYear,
          retrieved: raw.entities.entry.retrieved,
          sha256: raw.entities.entry.sha256,
          terms: UT_TERMS,
        },
        ...raw.years.map((r) => ({
          id: UT.sourceId(r.year),
          name,
          dataset: `State of Utah compensation, fiscal ${r.year} (July 1, ${r.year - 1} to June 30, ${r.year}): pay lines by fund, department, division, unit, title and pay category, read without the employee_name field (a person key computed as the file streamed in)`,
          url: r.entry.url,
          coversYear: r.year,
          retrieved: r.entry.retrieved,
          sha256: r.entry.sha256,
          terms: UT_TERMS,
        })),
      ];

      for (const r of reconciliation.filter((c) => c.check.startsWith("aspep")))
        console.log(`${r.check} ${r.year}: ${r.ratio} (${f(r.ours)} / ${f(r.theirs)})`);
      for (const x of without)
        console.log(
          `census ${x.year}: no higher ed head ${x.noHigherHead.toFixed(3)}; no higher ed or hospitals head ${x.head.toFixed(3)}, wages ${x.wages.toFixed(2)}`,
        );
      for (const n of notes) console.log(`NOTE: ${n}`);
      return {
        meta: {
          placeId: UT.placeId,
          name: UT.name,
          kind: "state",
          publisher: UT.publisher,
          yearBasis: BASIS,
          definitions: UT_DEFINITIONS,
          coverage: UT_COVERAGE,
          gaps: UT_GAPS,
          aspepBand: UT_ASPEP_BAND,
          // No full- or part-time field and no appointment type. The file gives each person's pay
          // for the year, so the headcount is everyone who held a position during it.
          fields: { schedule: { kind: "none" }, temporary: false, headcount: { kind: "year" } },
          notes,
        },
        years,
        receipts: (y) => ({
          headcount: {
            sourceId: UT.sourceId(y.period.year),
            query: `State of Utah compensation, fiscal ${y.period.year} (Transparent Utah's Compensation Downloader file for entity ${UT.entity}); people (each person key counted once) whose lines in the categories Regular Salaries & Wages, Leave Paid and Compensatory/Excess Time Used net to more than zero`,
          },
          wages: {
            sourceId: UT.sourceId(y.period.year),
            query:
              "The same lines: net_amount summed over every pay category counted as wages (config.ts UT_PAY_TYPES), everyone paid in the year",
          },
        }),
        reconciliation,
        sources,
      };
    },
  });
