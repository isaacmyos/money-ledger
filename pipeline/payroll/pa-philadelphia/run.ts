// Philadelphia payroll: npx tsx pipeline/payroll/pa-philadelphia/run.ts [--offline]
// Reads the City's Employee Earnings (config.ts) for calendar 2020 to 2025 (2023 held back) and
// writes data/payroll/4260000.json and data/sources/payroll/4260000.json. --offline builds
// from the cached files only and rewrites nothing when nothing changed.
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import { aggregateYear, yearPeriod, type YearResult } from "../lib/aggregate.ts";
import { knownSources } from "../lib/assemble.ts";
import {
  aspepChecks,
  aspepFigures,
  sourceTotalCheck,
  treeSumCheck,
  wageSplitCheck,
} from "../lib/reconcile.ts";
import type { YearBasis } from "../lib/types.ts";
import {
  PHL,
  PHL_ASPEP_BAND,
  PHL_COVERAGE,
  PHL_DEFINITIONS,
  PHL_GAPS,
  PHL_HELD_BACK,
  PHL_PART_TIME_TITLES,
  PHL_TERMS,
  PHL_WAGE_BAND,
  departmentsQuery,
  rowsQuery,
  totalsQuery,
} from "./config.ts";
import { fetchPhiladelphia } from "./fetch.ts";
import {
  quarterCents,
  readPhlDepartments,
  readPhlTotals,
  readPhlYear,
  type PhlYearRows,
} from "./read.ts";
import { entryOf, firstOf, itemAt, lastOf, must } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";
import { runPayrollPlace } from "../lib/place-runner.ts";

const BASIS: YearBasis = { kind: "calendar" };
const QUARTER_START = ["January", "April", "July", "October"];
const QUARTER_END = ["March", "June", "September", "December"];
const ORDINAL = ["first", "second", "third", "fourth"];

const f = (n: number) => Math.round(n).toLocaleString("en-US");
const usd = (n: number) => (n < 0 ? `minus $${f(-n)}` : `$${f(n)}`);
const millions = (cents: number) =>
  Math.abs(cents) >= 1e11
    ? `$${(cents / 1e11).toFixed(2)} billion`
    : `$${(cents / 1e8).toFixed(1)} million`;

if (isMain(import.meta))
  await runPayrollPlace({
    place: PHL,
    read: fetchPhiladelphia,
    async build(raw, o) {
      const departments = await readPhlDepartments(raw.departments.path);
      const quarters = readPhlTotals(raw.totals.path);
      const portal = (y: number) => quarters.filter((q) => q.year === y);

      const years: YearResult[] = [];
      const meta = new Map<number, Omit<PhlYearRows, "positions" | "earnings">>();
      for (const r of raw.years) {
        const period = yearPeriod(BASIS, r.year);
        const rows = await readPhlYear(r.path, r.year, departments);
        const pq = portal(r.year);
        if (pq.length !== 4) throw new Error(`${r.year}: the portal has ${pq.length} quarters`);
        for (const q of pq)
          if (rows.rowsByQuarter.get(q.quarter) !== q.rows)
            throw new Error(
              `${r.year} quarter ${q.quarter}: ${rows.rowsByQuarter.get(q.quarter) ?? 0} rows read, the portal counts ${q.rows}`,
            );
        const portalCents = pq.reduce((s, q) => s + quarterCents(q), 0);
        if (rows.totalCents !== portalCents)
          throw new Error(
            `${r.year}: ${rows.totalCents} cents read, the portal sums ${portalCents}`,
          );
        const y = aggregateYear({
          period,
          headcountDate: period.periodEnd,
          positions: rows.positions,
          earnings: rows.earnings,
          // Each row is one quarter's pay; a person's quarters add up.
          dedupe: "sum",
          detail: r.year === PHL.lastYear,
        });
        const { positions: _p, earnings: _e, ...m } = rows;
        meta.set(r.year, m);
        years.push(y);
        console.log(
          `${r.year}: ${m.rows} rows, ${y.headcount} employees, ${y.peoplePaid} paid, wages $${(y.wages.total / 1e6).toFixed(1)}M (regular $${(y.wages.regular / 1e6).toFixed(1)}M, OT $${(y.wages.overtime / 1e6).toFixed(1)}M, other $${(y.wages.other / 1e6).toFixed(1)}M), median FT $${y.fullTimeSalary?.median} (n ${y.fullTimeSalary?.count}), schedule ${JSON.stringify(y.schedule)}, temporary ${y.temporary}, ${y.activeWithoutPay} active without pay, ${m.lastQuarterUnpaid} Q4 rows unpaid, ${m.netted.length} netted, ${m.negatives} negatives`,
        );
      }

      const reconciliation: PayrollReconciliation[] = [];
      for (const y of years) {
        const yr = y.period.year;
        reconciliation.push(
          wageSplitCheck(y, PHL.sourceId(yr)),
          sourceTotalCheck(
            y,
            Math.round(portal(yr).reduce((s, q) => s + quarterCents(q), 0) / 100),
            PHL.totalsSourceId,
            "base, overtime, longevity, post-separation and miscellaneous gross pay as the City's portal sums them for the four quarters",
          ),
          treeSumCheck(y, PHL.sourceId(yr)),
        );
      }
      const aspep = aspepFigures(o.repoRoot, PHL.placeId);
      reconciliation.push(
        ...aspepChecks(years, aspep, PHL_ASPEP_BAND, PHL_WAGE_BAND, "city government"),
      );

      // ---------- Notes, from the figures ----------
      const last = lastOf(years);
      const ly = last.period.year;
      const lm = entryOf(meta, ly);
      const yearCents = (y: number) => portal(y).reduce((s, q) => s + quarterCents(q), 0);
      const notes: string[] = [];

      const first = firstOf(quarters);
      const end = lastOf(quarters);
      notes.push(
        `The City's file gives each employee's pay quarter by quarter; a year here is its four quarters added up. The file starts in the ${ORDINAL[first.quarter - 1]} quarter of ${first.year} (${QUARTER_START[first.quarter - 1]} to ${QUARTER_END[first.quarter - 1]}) and runs to the ${ORDINAL[end.quarter - 1]} quarter of ${end.year} (${QUARTER_START[end.quarter - 1]} to ${QUARTER_END[end.quarter - 1]}), so ${first.year} and ${end.year}, which it holds only in part, are not shown.`,
      );

      for (const h of [...PHL_HELD_BACK].sort()) {
        const hq = portal(h);
        const ref = portal(h - 1);
        const base = (qs: typeof hq, q: number) =>
          must(
            qs.find((x) => x.quarter === q),
            "qs.find(…)",
          ).base;
        const a = aspep.get(h);
        const ratio = a === undefined ? null : yearCents(h) / 100 / a.marchPayroll;
        notes.push(
          `${h} is not shown: its first two quarters hold too little pay. With as many rows as the quarters around them (${f(firstOf(hq).rows)} and ${f(itemAt(hq, 1).rows)}), the first quarter of ${h} holds ${millions(base(hq, 1))} of base pay and the second ${millions(base(hq, 2))}, against ${millions(base(ref, 1))} and ${millions(base(ref, 2))} in ${h - 1} and ${millions(base(hq, 3))} in the third quarter of ${h}, and the base pay of the largest departments, from Police and Fire to the courts, falls the same way. The City doesn't say why. The year's pay comes to ${millions(yearCents(h))}, against ${millions(yearCents(h - 1))} in ${h - 1} and ${millions(yearCents(h + 1))} in ${h + 1}${ratio === null ? "" : `, or ${ratio.toFixed(1)} times Census's one-month March ${h} payroll`}.`,
        );
      }

      for (const [y, m] of meta)
        for (const n of m.netted)
          notes.push(
            `One row, a ${n.title} in ${n.department} in the ${ORDINAL[n.quarter - 1]} quarter of ${y}, holds ${usd(n.base / 100)} of base pay and ${usd(n.miscellaneous / 100)} of miscellaneous pay: an entry and its reversal, not a quarter's pay. The two are netted, leaving ${usd(n.netted / 100)} of base pay, so ${y}'s regular and other pay aren't each off by about ${millions(Math.abs(n.miscellaneous))}; the year's total is the same either way.`,
          );

      const salaried = lm.bySalaryType.get("Salaried") ?? 0;
      const hourly = lm.bySalaryType.get("Non-Salaried") ?? 0;
      const guards = must(last.detail, "last.detail").jobs.filter((j) =>
        PHL_PART_TIME_TITLES.has(j.name),
      );
      notes.push(
        `The file has no full- or part-time field, so its salary type stands in: salaried positions are full-time and positions paid by the hour (the City leaves their base salary blank) are "other". School crossing guards are salaried, at about $15,000 a year for a few hours each school day, so they are counted as part-time${guards.length > 0 ? ` (${f(guards.reduce((s, g) => s + g.n, 0))} in the fourth quarter of ${ly})` : ""}. In the fourth quarter of ${ly}, ${f(salaried)} salaried and ${f(hourly)} hourly employees were paid base pay; ${f(lm.lastQuarterUnpaid)} more had a row but no base pay (people who had left and were paid out, or were on unpaid leave) and are not counted. Temporary employees are those whose title says seasonal or temporary.`,
      );

      const agencyIn = (y: YearResult, code: string) => y.agencies.find((a) => a.code === code);
      const prev = itemAt(years, -2);
      const streets = [agencyIn(prev, "12"), agencyIn(last, "12")];
      const sanitation = agencyIn(last, "82");
      notes.push(
        `Departments are keyed by the City's department number, under the name it carries in the latest year. The Division of Aviation, part of Commerce until the middle of 2023, is counted with the Department of Aviation that took over its staff; the Office of Fleet Management became the Department of Fleet Services.${sanitation !== undefined && streets[0] !== undefined && streets[1] !== undefined ? ` In ${ly} the file starts listing a Department of Sanitation, whose staff appear to come from Streets: Streets had ${f(streets[0].n)} employees at the end of ${prev.period.year} and ${f(streets[1].n)} at the end of ${ly}, and Sanitation ${f(sanitation.n)}.` : ""} Department names are the City's own abbreviations ("PPD Police", "FJD 1st Judicial District PA").`,
      );
      notes.push(
        "The file has employees' names, which the site never reads. Each row also carries the City's own number for the person; the site asks the City's portal to turn it into a key of its own, different every year, so only that key comes back, and uses it to add up a person's quarters. People can't be followed from one year to the next.",
      );

      const name = "City of Philadelphia, City Employee Earnings";
      const sources: Source[] = [
        {
          id: PHL.pageSourceId,
          name,
          dataset:
            "The OpenDataPhilly page for the dataset, with the City's description, license and terms of use",
          url: PHL.page,
          coversYear: PHL.lastYear,
          retrieved: o.today,
          sha256: null,
          terms: PHL_TERMS,
        },
        {
          id: PHL.totalsSourceId,
          name,
          dataset: `Rows and pay summed by calendar year and quarter on the City's Carto portal (SQL: ${totalsQuery})`,
          url: raw.totals.entry.url,
          coversYear: PHL.lastYear,
          retrieved: raw.totals.entry.retrieved,
          sha256: raw.totals.entry.sha256,
          terms: PHL_TERMS,
        },
        {
          id: PHL.agenciesSourceId,
          name,
          dataset: `Department numbers and names on the City's Carto portal (SQL: ${departmentsQuery})`,
          url: raw.departments.entry.url,
          coversYear: PHL.lastYear,
          retrieved: raw.departments.entry.retrieved,
          sha256: raw.departments.entry.sha256,
          terms: PHL_TERMS,
        },
        ...raw.years.map((r) => ({
          id: PHL.sourceId(r.year),
          name,
          dataset: `Payroll rows for calendar ${r.year} without names: quarter, department, title, salary type, base salary and the quarter's base, overtime, longevity, post-separation and miscellaneous pay, with a person key computed on the portal`,
          url: r.entry.url,
          coversYear: r.year,
          retrieved: r.entry.retrieved,
          sha256: r.entry.sha256,
          terms: PHL_TERMS,
        })),
      ];
      // The page source keeps its first retrieval date: reruns don't rewrite it.
      const page = knownSources(o.repoRoot, PHL).find((s) => s.id === PHL.pageSourceId);
      if (page !== undefined) sources[0] = { ...firstOf(sources), retrieved: page.retrieved };

      for (const r of reconciliation.filter((c) => c.check.startsWith("aspep")))
        console.log(`${r.check} ${r.year}: ${r.ratio} (${usd(r.ours)} / ${usd(r.theirs)})`);
      for (const n of notes) console.log(`NOTE: ${n}`);
      return {
        meta: {
          placeId: PHL.placeId,
          name: PHL.name,
          kind: "city",
          publisher: PHL.publisher,
          yearBasis: BASIS,
          definitions: PHL_DEFINITIONS,
          coverage: PHL_COVERAGE,
          gaps: PHL_GAPS,
          aspepBand: PHL_ASPEP_BAND,
          // No full- or part-time field (the salary type stands in), and no appointment type: only
          // titles that name a seasonal or temporary job would say so, too few to count as one.
          fields: {
            schedule: {
              kind: "proxy",
              from: "the salary type (and the crossing guards' titles), not a full- or part-time field",
              labels: {
                fullTime: "Salaried",
                partTime: "Salaried crossing guards",
                other: "Paid by the hour",
              },
            },
            temporary: false,
          },
          notes,
        },
        years,
        receipts: (y) => ({
          headcount: {
            sourceId: PHL.sourceId(y.period.year),
            query: `City Employee Earnings (Carto table employee_earnings), SQL: ${rowsQuery(y.period.year)}; fourth-quarter rows with base_gross_pay_qtd above zero, each person key counted once`,
          },
          wages: {
            sourceId: PHL.sourceId(y.period.year),
            query:
              "The same rows, all four quarters: base_gross_pay_qtd (regular), overtime_gross_pay_qtd (overtime), and longevity_gross_pay_qtd, post_separation_gross_pay_qtd and miscellaneous_gross_pay_qtd (other)",
          },
        }),
        reconciliation,
        sources,
      };
    },
  });
