// Chicago payroll: npx tsx pipeline/payroll/il-chicago/run.ts [--offline]
// Reads the City's Employee Payroll Data (FMPS Payroll Costing) (config.ts) for payroll years 2023
// to 2025 and writes data/payroll/1714000.json and data/sources/payroll/1714000.json. --offline
// builds from the cached files only and rewrites nothing when nothing changed.
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import {
  aggregateYear,
  earningsFromPayLines,
  yearPeriod,
  type YearResult,
} from "../lib/aggregate.ts";
import {
  aspepChecks,
  aspepFigures,
  publishedCheck,
  sourceTotalCheck,
  treeSumCheck,
  wageSplitCheck,
} from "../lib/reconcile.ts";
import type { YearBasis } from "../lib/types.ts";
import {
  CHI,
  CHI_ASPEP_BAND,
  CHI_COVERAGE,
  CHI_DEFINITIONS,
  CHI_GAPS,
  CHI_PAY_ELEMENTS,
  CHI_TERMS,
  CHI_WAGE_BAND,
  chiPayKind,
  departmentsQuery,
  rosterQuery,
  rowsQuery,
  titlesQuery,
  totalsQuery,
} from "./config.ts";
import { fetchChicago } from "./fetch.ts";
import {
  readChiTotals,
  readChiYear,
  readCodeNames,
  readRosterSchedules,
  type ChiYearRows,
} from "./read.ts";
import { entryOf, lastOf, must } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";
import { runPayrollPlace } from "../lib/place-runner.ts";

const BASIS: YearBasis = { kind: "calendar" };
const NAME = "City of Chicago, Employee Payroll Data (FMPS Payroll Costing)";
const f = (n: number) => n.toLocaleString("en-US");
const millions = (dollars: number) => `$${f(Math.round(dollars / 1e6))} million`;

type YearMeta = Omit<ChiYearRows, "positions" | "lines">;

/** The portal's sums for a year by kind of pay, in cents. */
function kindTotals(cents: ReadonlyMap<string, number>) {
  const out = { regular: 0, overtime: 0, other: 0, notPay: 0, all: 0 };
  for (const [element, c] of cents) {
    const kind = CHI_PAY_ELEMENTS.get(element);
    if (kind === undefined) throw new Error(`Pay element with no mapping: ${element}`);
    out[kind ?? "notPay"] += c;
    out.all += c;
  }
  return out;
}

if (isMain(import.meta))
  await runPayrollPlace({
    place: CHI,
    read: fetchChicago,
    pageSourceId: CHI.pageSourceId,
    async build(raw, o) {
      const departments = readCodeNames(raw.departments.path, "department_code", "department");
      const titles = readCodeNames(raw.titles.path, "title_code", "title");
      const roster = readRosterSchedules(raw.roster.path);
      const totals = readChiTotals(raw.totals.path);
      const years: YearResult[] = [];
      const meta = new Map<number, YearMeta>();
      for (const r of raw.years) {
        const portal = totals.get(r.year);
        if (portal === undefined || portal.lastPeriod !== CHI.lastPeriod)
          throw new Error(`${r.year}: the portal's last payroll period is ${portal?.lastPeriod}`);
        const period = yearPeriod(BASIS, r.year);
        const rows = await readChiYear(r.path, r.year, departments, titles, roster);
        const portalAll = kindTotals(portal.cents).all;
        if (Math.abs(rows.totalCents - portalAll) > 1)
          throw new Error(
            `${r.year}: the file sums to ${rows.totalCents} cents, the portal ${portalAll}`,
          );
        const y = aggregateYear({
          period,
          headcountDate: period.periodEnd,
          positions: rows.positions,
          earnings: earningsFromPayLines(rows.lines, chiPayKind),
          // earningsFromPayLines gives one row a person.
          dedupe: "sum",
          detail: r.year === CHI.lastYear,
        });
        const { positions: _p, lines: _l, ...m } = rows;
        meta.set(r.year, m);
        years.push(y);
        console.log(
          `${r.year}: ${f(m.rows)} rows, ${f(y.headcount)} employees (${f(m.activePositions)} active positions), ${f(y.peoplePaid)} paid, wages ${millions(y.wages.total)} (regular ${millions(y.wages.regular)}, OT ${millions(y.wages.overtime)}, other ${millions(y.wages.other)}), schedule ${JSON.stringify(y.schedule)}, ${y.activeWithoutPay} active without pay, titles not on the roster ${m.scheduleUnknownTitles.size}, Finance General ${y.agencies.find((a) => a.code === "D99")?.n ?? 0}`,
        );
      }

      const reconciliation: PayrollReconciliation[] = [];
      for (const y of years) {
        const yr = y.period.year;
        const k = kindTotals(entryOf(totals, yr).cents);
        reconciliation.push(
          wageSplitCheck(y, CHI.sourceId(yr)),
          sourceTotalCheck(
            y,
            Math.round((k.all - k.notPay) / 100),
            CHI.totalsSourceId,
            "the amount column as the City's portal sums it for the payroll year, less expense reimbursements and mileage",
          ),
          treeSumCheck(y, CHI.sourceId(yr)),
          publishedCheck(
            yr,
            y.wages.regular,
            Math.round(k.regular / 100),
            1,
            "Regular pay against the regular pay elements, summed by the portal",
            CHI.totalsSourceId,
          ),
          publishedCheck(
            yr,
            y.wages.overtime,
            Math.round(k.overtime / 100),
            1,
            "Overtime against the overtime pay elements, summed by the portal",
            CHI.totalsSourceId,
          ),
          publishedCheck(
            yr,
            y.wages.other,
            Math.round(k.other / 100),
            1,
            "Other pay against the other pay elements, summed by the portal",
            CHI.totalsSourceId,
          ),
        );
      }
      const aspep = aspepFigures(o.repoRoot, CHI.placeId);
      const regularRatios: number[] = [];
      for (const y of years) {
        const a = aspep.get(y.period.year);
        if (a === undefined) continue;
        regularRatios.push(y.wages.regular / a.marchPayroll);
        console.log(
          `${y.period.year} ASPEP: headcount ratio ${(y.headcount / a.employees).toFixed(4)}, paid ratio ${(y.peoplePaid / a.employees).toFixed(4)}, wage ratio ${(y.wages.total / a.marchPayroll).toFixed(4)}, regular ratio ${(y.wages.regular / a.marchPayroll).toFixed(4)}, OT+other / regular ${((y.wages.overtime + y.wages.other) / y.wages.regular).toFixed(4)}`,
        );
      }
      // CHI_WAGE_BAND's justification: regular pay alone is about 12 times Census's March payroll, and
      // overtime and other pay are a quarter to a third of regular pay. Stop if either stops holding.
      for (const y of years) {
        const share = (y.wages.overtime + y.wages.other) / y.wages.regular;
        if (share < 0.25 || share > 1 / 3)
          throw new Error(`${y.period.year}: overtime and other pay are ${share} of regular pay`);
      }
      if (regularRatios.some((r) => r < 11.5 || r > 12.5))
        throw new Error(`Regular pay against Census's March payroll: ${regularRatios.join(", ")}`);
      reconciliation.push(
        ...aspepChecks(years, aspep, CHI_ASPEP_BAND, CHI_WAGE_BAND, "city government"),
      );

      const last = lastOf(years);
      const ly = last.period.year;
      const lm = entryOf(meta, ly);
      const portalEl = (y: number, ...els: string[]) =>
        els.reduce((s, e) => s + (entryOf(totals, y).cents.get(e) ?? 0), 0) / 100;
      const retro = (y: number) =>
        portalEl(y, "RETRO PAY PEN", "RETRO PAY NO PEN", "PR YR RETRO PEN", "CBA LUMP SUM");
      const finance = last.agencies.find((a) => a.code === "D99");
      const fy = (y: number) =>
        must(
          years.find((x) => x.period.year === y),
          "years.find(…)",
        );
      const a25 = aspep.get(ly);
      const unknown = [...lm.scheduleUnknownTitles].sort();
      const notes = [
        ...(a25 === undefined
          ? []
          : [
              `In March ${ly} Census counted ${f(a25.employees)} City of Chicago employees, paid ${millions(a25.marchPayroll)} for the month. The ${f(last.headcount)} people on the City's payroll at the end of ${ly} are ${Math.round((last.headcount / a25.employees) * 100)} percent of Census's count; the ${f(last.peoplePaid)} people paid at any time in ${ly}, those who left or joined during the year included, are ${Math.round((last.peoplePaid / a25.employees) * 100)} percent. The year's regular pay, ${millions(last.wages.regular)}, is ${(last.wages.regular / a25.marchPayroll).toFixed(1)} times Census's March payroll, about twelve months of it; overtime (${millions(last.wages.overtime)}) and other pay (${millions(last.wages.other)}) come on top.`,
            ]),
        `Other pay rose from ${millions(fy(2023).wages.other)} in 2023 to ${millions(fy(2024).wages.other)} in 2024 and ${millions(fy(2025).wages.other)} in 2025, mostly from labor contracts: retroactive pay and contract lump sums came to ${millions(retro(2023))} in 2023, ${millions(retro(2024))} in 2024 and ${millions(retro(2025))} in 2025, of which ${millions(portalEl(2025, "PR YR RETRO PEN"))} in 2025 is the file's "PR YR RETRO PEN", retroactive pay for earlier years (the portal's sums of those pay elements).`,
        `The file's year is the City's payroll year of 24 payroll periods; the City says the periods "may or may not directly correspond to specific earnings periods". Who was employed at the end of the year comes from regular pay in the year's 24th period: ${f(last.headcount)} people in ${ly}. Each is placed in the department and job title that paid them the most regular pay in that period.`,
        ...(finance === undefined
          ? []
          : [
              `Some pay is charged to Finance General, the City's citywide account, rather than to the department where the person works; ${f(finance.n)} people whose regular pay at the end of ${ly} was charged there are shown under it.`,
            ]),
        `The payroll costing file has no full-time or part-time flag. Each job title takes the schedule most of its people have in the City's current roster ("Current Employee Names, Salaries, and Position Titles", counted by title on the portal, ${f(roster.full)} full-time and ${f(roster.part)} part-time people when read): titles such as Traffic Control Aide-Hourly, Library Page and Library Clerk - Hourly are part-time. ${unknown.length === 0 ? "Every job title on the payroll at the end of the year is on the current roster." : `${f(last.schedule.other)} people at the end of ${ly} hold ${f(unknown.length)} job titles the current roster doesn't have; their schedule is shown as other, meaning not known.`}`,
        "The City reloaded the dataset on July 10, 2025, correcting some missing and duplicate 2024 records and making minor formatting corrections to 2023's, and on July 1, 2025, it replaced the employee dataset IDs with new ones, still one to an employee throughout the dataset. The City calls the data a point-in-time extract, unaudited and not part of its Annual Comprehensive Financial Report.",
        "Departments are kept by their code across years, under the name the file gives them most recently; job titles are kept by their title code, written in capitals as the City writes them. 2026 isn't shown: the file holds its first 12 payroll periods only.",
      ];

      const sources: Source[] = [
        {
          id: CHI.pageSourceId,
          name: NAME,
          dataset:
            "The dataset's page on the City of Chicago Data Portal, with the City's description, Data Disclaimer, column descriptions and license, and its change notices of July 1 and July 10, 2025",
          url: CHI.page,
          coversYear: CHI.lastYear,
          retrieved: o.today,
          sha256: null,
          terms: CHI_TERMS,
        },
        {
          id: CHI.totalsSourceId,
          name: NAME,
          dataset: `Rows, people and amount summed by payroll year and pay element on the City's portal (SoQL: ${totalsQuery})`,
          url: raw.totals.entry.url,
          coversYear: CHI.lastYear,
          retrieved: raw.totals.entry.retrieved,
          sha256: raw.totals.entry.sha256,
          terms: CHI_TERMS,
        },
        {
          id: CHI.departmentsSourceId,
          name: NAME,
          dataset: `Department codes and names on the City's portal (SoQL: ${departmentsQuery})`,
          url: raw.departments.entry.url,
          coversYear: CHI.lastYear,
          retrieved: raw.departments.entry.retrieved,
          sha256: raw.departments.entry.sha256,
          terms: CHI_TERMS,
        },
        {
          id: CHI.titlesSourceId,
          name: NAME,
          dataset: `Job title codes and names on the City's portal (SoQL: ${titlesQuery})`,
          url: raw.titles.entry.url,
          coversYear: CHI.lastYear,
          retrieved: raw.titles.entry.retrieved,
          sha256: raw.titles.entry.sha256,
          terms: CHI_TERMS,
        },
        {
          id: CHI.rosterSourceId,
          name: "City of Chicago, Current Employee Names, Salaries, and Position Titles",
          dataset: `People in the City's current roster counted by job title and full-time or part-time schedule, without names, used for each job title's schedule (SoQL: ${rosterQuery})`,
          url: raw.roster.entry.url,
          coversYear: CHI.lastYear,
          retrieved: raw.roster.entry.retrieved,
          sha256: raw.roster.entry.sha256,
          terms: CHI_TERMS,
        },
        ...raw.years.map((r) => ({
          id: CHI.sourceId(r.year),
          name: NAME,
          dataset: `Pay for payroll year ${r.year} summed by employee dataset ID, department, job title and pay element, with the part paid in the year's last payroll period, without names`,
          url: r.entry.url,
          coversYear: r.year,
          retrieved: r.entry.retrieved,
          sha256: r.entry.sha256,
          terms: CHI_TERMS,
        })),
      ];

      for (const r of reconciliation.filter((c) => c.check.startsWith("aspep")))
        console.log(`${r.check} ${r.year}: ${r.ratio} (${f(r.ours)} / ${f(r.theirs)})`);
      for (const n of notes) console.log(`NOTE: ${n}`);
      return {
        meta: {
          placeId: CHI.placeId,
          name: CHI.name,
          kind: "city",
          publisher: CHI.publisher,
          yearBasis: BASIS,
          definitions: CHI_DEFINITIONS,
          coverage: CHI_COVERAGE,
          gaps: CHI_GAPS,
          aspepBand: CHI_ASPEP_BAND,
          // No full- or part-time field (the City's current roster, by title, stands in) and no
          // appointment type.
          fields: {
            schedule: {
              kind: "proxy",
              from: "the City's current roster, by job title: each title takes the schedule most of its people have today",
              labels: {
                fullTime: "In mostly full-time titles",
                partTime: "In mostly part-time titles",
                other: "Titles not in the roster",
              },
            },
            temporary: false,
          },
          notes,
        },
        years,
        receipts: (y) => ({
          headcount: {
            sourceId: CHI.sourceId(y.period.year),
            query: `Employee Payroll Data (FMPS Payroll Costing) (${CHI.dataset}), SoQL: ${rowsQuery(y.period.year)}; people with regular pay elements summing to more than zero in payroll period ${CHI.lastPeriod}, each employee_dataset_id counted once`,
          },
          wages: {
            sourceId: CHI.sourceId(y.period.year),
            query:
              "The same rows: paid summed by pay element, each pay element mapped to regular, overtime or other pay (expense reimbursement, mileage and certification renewal left out)",
          },
        }),
        reconciliation,
        sources,
      };
    },
  });
