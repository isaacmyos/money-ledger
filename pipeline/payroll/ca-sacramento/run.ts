// Sacramento payroll: npx tsx pipeline/payroll/ca-sacramento/run.ts [--offline]
// Reads the City of Sacramento's HR Payroll Dataset (config.ts) for calendar 2021 to 2023 and
// writes data/payroll/0664000.json and data/sources/payroll/0664000.json. --offline builds from
// the cached files only and rewrites nothing when nothing changed.
import { readFileSync } from "node:fs";
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import { validateWorkforceFile } from "../../../schema/workforce.ts";
import { aggregateYear, yearPeriod, type YearResult } from "../lib/aggregate.ts";
import { REPO_ROOT } from "../lib/fetch.ts";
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
  ROW_STATISTICS,
  SAC,
  SAC_ASPEP_BAND,
  SAC_COVERAGE,
  SAC_DEFINITIONS,
  SAC_EARNING_CODES,
  SAC_GAPS,
  SAC_MARCH_PERIOD,
  SAC_TERMS,
  SAC_WAGE_BAND,
  SAC_YEARS,
  GROUP_FIELDS,
} from "./config.ts";
import { fetchSacramento, readCount } from "./fetch.ts";
import {
  readCodeTotals,
  readDepartmentTotals,
  readPage,
  readPeriodTotals,
  readYearPages,
  toShared,
  type SacYear,
} from "./read.ts";
import { arcgisLayer } from "../../lib/arcgis.ts";
import { readJson } from "../../../shared/read-json.ts";
import { MONTHS } from "../../../shared/months.ts";
import { entryOf, itemAt, lastOf, must } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";
import { runPayrollPlace } from "../lib/place-runner.ts";

const BASIS: YearBasis = { kind: "calendar" };
const NAME = "City of Sacramento, HR Payroll Dataset";
const f = (n: number) => n.toLocaleString("en-US");
const millions = (dollars: number) => `$${(dollars / 1e6).toFixed(1)} million`;
const inWords = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[must(m, "m") - 1]} ${d}, ${y}`;
};

/** The department whose year-round count runs furthest above Census's March count. */
const PARKS = "Parks & Recreation Department";

/** Census's parks and recreation employees (full- and part-time) in the City's March count. */
function censusParks(year: number): number {
  const wf = validateWorkforceFile(
    JSON.parse(readFileSync(`${REPO_ROOT}/data/workforce/${SAC.placeId}.json`, "utf8")),
  );
  const r = wf.records.find((x) => x.year === year && x.scope === "city_government");
  if (r === undefined || r.byFunction.kind !== "value")
    throw new Error(`Census ${year}: no functions`);
  const l = r.byFunction.lines.parks_recreation;
  return l.ft + l.pt;
}

/** "Other Pay" codes: the ones the file describes only that way. */
const OTHER_PAY = "Other Pay";

if (isMain(import.meta))
  await runPayrollPlace({
    place: SAC,
    read: fetchSacramento,
    build(raw, o) {
      // The server's totals: every code mapped, one description a code, the pension codes only in the
      // pension payroll, and the periods.
      const codes = readCodeTotals(raw.codes.path);
      const depts = readDepartmentTotals(raw.departments.path);
      const periods = readPeriodTotals(raw.periods.path);
      const count = readCount(raw.count.path);
      const describe = new Map<string, string>();
      for (const c of codes) {
        if (!SAC_EARNING_CODES.has(c.code))
          throw new Error(`Earning code with no mapping: ${c.code}`);
        const d = describe.get(c.code);
        if (d !== undefined && d !== c.description)
          throw new Error(`${c.code} has two descriptions: ${d}, ${c.description}`);
        describe.set(c.code, c.description);
      }
      if (codes.reduce((s, c) => s + c.lines, 0) !== count)
        throw new Error("The code totals don't hold every line");
      const otherPayCodes = [...describe].filter(([, d]) => d === OTHER_PAY).map(([c]) => c);
      for (const c of otherPayCodes)
        if (SAC_EARNING_CODES.get(c) !== "other") throw new Error(`${c} is "Other Pay"`);
      if (otherPayCodes.length !== 13) throw new Error(`${otherPayCodes.length} "Other Pay" codes`);

      interface Kinds {
        regular: number;
        overtime: number;
        other: number;
        notPay: number;
        pension: number;
        lines: number;
      }
      const server = new Map<number, Kinds>();
      for (const c of codes) {
        const k = server.get(c.year) ?? {
          regular: 0,
          overtime: 0,
          other: 0,
          notPay: 0,
          pension: 0,
          lines: 0,
        };
        const kind = entryOf(SAC_EARNING_CODES, c.code);
        if (/^1(FB|FP|MC|SF)$/.test(c.code)) k.pension += c.cents;
        else if (kind === null) k.notPay += c.cents;
        else k[kind] += c.cents;
        k.lines += c.lines;
        server.set(c.year, k);
      }
      const departmentNames = new Map<number, Set<string>>();
      for (const d of depts) {
        const s = departmentNames.get(d.year) ?? new Set<string>();
        s.add(d.department);
        departmentNames.set(d.year, s);
        if (d.department === SAC.pensionDepartment && d.cents !== server.get(d.year)?.pension)
          throw new Error(`${d.year}: the pension payroll isn't only the pension codes`);
      }
      // One scope a year: the same departments every year.
      const deptList = (y: number) => [...(departmentNames.get(y) ?? [])].sort().join("|");
      for (const y of SAC_YEARS)
        if (deptList(y) !== deptList(SAC.lastYear))
          throw new Error(`${y}: departments differ from ${SAC.lastYear}'s`);
      const periodsOf = (y: number) => periods.filter((p) => p.year === y);
      const PERIODS = new Map([
        [2021, 27],
        [2022, 26],
        [2023, 26],
      ]);
      for (const y of SAC_YEARS) {
        const ps = periodsOf(y);
        if (ps.length !== PERIODS.get(y)) throw new Error(`${y}: ${ps.length} pay periods`);
        for (const [i, p] of ps.entries()) {
          if (Number(p.end.slice(0, 4)) !== y) throw new Error(`${p.end} filed under ${y}`);
          if (i > 0) {
            const gap = (Date.parse(p.end) - Date.parse(itemAt(ps, i - 1).end)) / 86_400_000;
            if (gap !== 14)
              throw new Error(`${y}: pay periods ${itemAt(ps, i - 1).end} and ${p.end}`);
          }
        }
        const s = entryOf(server, y);
        const pay = ps.reduce((t, p) => t + p.cents, 0);
        if (pay !== s.regular + s.overtime + s.other)
          throw new Error(
            `${y}: the periods hold ${pay} cents, the codes ${s.regular + s.overtime + s.other}`,
          );
        if (!ps.some((p) => p.end === SAC_MARCH_PERIOD.get(y)))
          throw new Error(`${y}: no pay period ends ${SAC_MARCH_PERIOD.get(y)}`);
      }

      const years: YearResult[] = [];
      const meta = new Map<number, Omit<SacYear, "positions" | "earnings">>();
      for (const year of SAC_YEARS) {
        const groups = readYearPages(raw.pages.filter((p) => p.year === year).map((p) => p.path));
        const shared = toShared(groups);
        const s = entryOf(server, year);
        if (shared.lines !== s.lines)
          throw new Error(`${year}: ${shared.lines} lines read, the server counts ${s.lines}`);
        for (const k of ["regular", "overtime", "other", "notPay", "pension"] as const)
          if (shared.cents[k] !== s[k])
            throw new Error(`${year} ${k}: ${shared.cents[k]} cents read, the server sums ${s[k]}`);
        const people = readCount(
          must(
            raw.people.find((p) => p.year === year),
            "raw.people.find(…)",
          ).path,
        );
        if (shared.people !== people)
          throw new Error(`${year}: ${shared.people} people read, the server counts ${people}`);
        const period = yearPeriod(BASIS, year);
        const y = aggregateYear({
          period,
          headcountDate: period.periodEnd,
          positions: shared.positions,
          earnings: shared.earnings,
          // earningsFromPayLines gives one row a person.
          dedupe: "sum",
          detail: year === SAC.lastYear,
        });
        if (y.headcount !== shared.regularPeople.size) throw new Error(`${year}: headcount`);
        const { positions: _p, earnings: _e, ...m } = shared;
        meta.set(year, m);
        years.push(y);
        const multi = new Map<string, number>();
        for (const p of shared.positions) multi.set(p.person, (multi.get(p.person) ?? 0) + 1);
        console.log(
          `${year}: ${f(shared.lines)} lines, ${f(groups.length)} groups, ${f(people)} people, ${f(y.headcount)} paid regular pay, ${f(y.peoplePaid)} paid, wages ${millions(y.wages.total)} (regular ${millions(y.wages.regular)}, OT ${millions(y.wages.overtime)}, other ${millions(y.wages.other)}), not pay ${millions(s.notPay / 100)}, pension payroll ${millions(s.pension / 100)} (${shared.pensionAlsoEmployees} also employees), people with more than one position ${f([...multi.values()].filter((n) => n > 1).length)}, median ${f(y.medianWagesPaid)}, ${y.activeWithoutPay} active without pay`,
        );
      }

      const reconciliation: PayrollReconciliation[] = [];
      for (const y of years) {
        const yr = y.period.year;
        const s = entryOf(server, yr);
        reconciliation.push(
          wageSplitCheck(y, SAC.rowsSourceId),
          sourceTotalCheck(
            y,
            Math.round((s.regular + s.overtime + s.other) / 100),
            SAC.codesSourceId,
            "the Amount column as the City's server sums it for the year, every earning code but the pension payroll's, comp time accrued and the take-home vehicle",
          ),
          treeSumCheck(y, SAC.rowsSourceId),
          publishedCheck(
            yr,
            y.wages.regular,
            Math.round(s.regular / 100),
            1,
            "Regular pay against the regular earning codes, summed on the City's server",
            SAC.codesSourceId,
          ),
          publishedCheck(
            yr,
            y.wages.overtime,
            Math.round(s.overtime / 100),
            1,
            "Overtime against the overtime earning codes, summed on the City's server",
            SAC.codesSourceId,
          ),
          publishedCheck(
            yr,
            entryOf(meta, yr).people,
            readCount(
              must(
                raw.people.find((p) => p.year === yr),
                "raw.people.find(…)",
              ).path,
            ),
            0,
            "People with an earnings line in the year (the pension payroll aside) against the City's server count of distinct employee identifiers",
            SAC.peopleSourceId,
          ),
        );
      }

      const aspep = aspepFigures(o.repoRoot, SAC.placeId);
      const ratios = {
        head: new Array<number>(),
        march: new Array<number>(),
        wage: new Array<number>(),
        regular: new Array<number>(),
        extra: new Array<number>(),
      };
      for (const y of years) {
        const yr = y.period.year;
        const a = aspep.get(yr);
        if (a === undefined) continue;
        const march = readCount(
          must(
            raw.march.find((p) => p.year === yr),
            "raw.march.find(…)",
          ).path,
        );
        const share = (y.wages.overtime + y.wages.other) / y.wages.regular;
        ratios.head.push(y.headcount / a.employees);
        ratios.march.push(march / a.employees);
        ratios.wage.push(y.wages.total / a.marchPayroll);
        ratios.regular.push(y.wages.regular / a.marchPayroll);
        ratios.extra.push(share);
        const parks = y.agencies.find((x) => x.name.startsWith("Parks"));
        console.log(
          `${yr} ASPEP: employees ${f(a.employees)}, March pay ${millions(a.marchPayroll)}; headcount ratio ${(y.headcount / a.employees).toFixed(4)}, paid in the March period ${f(march)} (${(march / a.employees).toFixed(4)}), wage ratio ${(y.wages.total / a.marchPayroll).toFixed(4)}, regular ${(y.wages.regular / a.marchPayroll).toFixed(4)}, per period ${(y.wages.regular / a.marchPayroll / entryOf(PERIODS, yr)).toFixed(4)}, OT+other / regular ${share.toFixed(4)}; parks ${parks?.n}`,
        );
      }
      // The bands' justifications quote these figures; stop if they stop holding.
      const within = (xs: number[], lo: number, hi: number) => xs.every((x) => x >= lo && x <= hi);
      const marchPay = SAC_YEARS.map((yr) => {
        const p = must(
          periodsOf(yr).find((x) => x.end === SAC_MARCH_PERIOD.get(yr)),
          "periodsOf(yr).find(…)",
        );
        return ((p.cents / 100) * 31) / 14 / entryOf(aspep, yr).marchPayroll;
      });
      const marchPeople = SAC_YEARS.map((yr) =>
        readCount(
          must(
            raw.march.find((p) => p.year === yr),
            "raw.march.find(…)",
          ).path,
        ),
      );
      const parksPaid = years.map(
        (y) =>
          must(
            y.agencies.find((x) => x.name === PARKS),
            "y.agencies.find(…)",
          ).n,
      );
      const parksCensus = SAC_YEARS.map((yr) => censusParks(yr));
      console.log(
        `March pay ratio ${marchPay.map((x) => x.toFixed(4)).join(",")}, March people ${marchPeople.join(",")}, parks ${parksPaid.join(",")} vs Census ${parksCensus.join(",")}`,
      );
      if (ratios.head.length !== SAC_YEARS.length) throw new Error("Census is missing a year");
      if (!within(ratios.march, 0.965, 1.005))
        throw new Error(`March people: ${ratios.march.join(",")}`);
      if (Math.min(...marchPeople) !== 4401 || Math.max(...marchPeople) !== 4580)
        throw new Error(`March people: ${marchPeople.join(",")}`);
      if (!within(marchPay, 0.965, 1.015)) throw new Error(`March pay: ${marchPay.join(",")}`);
      if (Math.min(...parksPaid) !== 1335 || Math.max(...parksPaid) !== 1491)
        throw new Error(`Parks: ${parksPaid.join(",")}`);
      if (Math.min(...parksCensus) !== 729 || Math.max(...parksCensus) !== 923)
        throw new Error(`Census parks: ${parksCensus.join(",")}`);
      if (!within(ratios.head, 1.215, 1.265))
        throw new Error(`Headcount: ${ratios.head.join(",")}`);
      if (!within(ratios.wage, 11.795, 12.225)) throw new Error(`Wages: ${ratios.wage.join(",")}`);
      reconciliation.push(
        ...aspepChecks(years, aspep, SAC_ASPEP_BAND, SAC_WAGE_BAND, "city government"),
      );

      const last = lastOf(years);
      const ly = last.period.year;
      const ls = entryOf(server, ly);
      const a = aspep.get(ly);
      const march = readCount(
        must(
          raw.march.find((p) => p.year === ly),
          "raw.march.find(…)",
        ).path,
      );
      const marchEnd = entryOf(SAC_MARCH_PERIOD, ly);
      const marchStart = new Date(Date.parse(marchEnd) - 13 * 86_400_000)
        .toISOString()
        .slice(0, 10);
      const otherPay = codes
        .filter((c) => c.year === ly && otherPayCodes.includes(c.code))
        .reduce((t, c) => t + c.cents, 0);
      const accrued = codes
        .filter((c) => c.year === ly && c.code === "CTA")
        .reduce((t, c) => t + c.cents, 0);
      const pensionPeople = must(
        depts.find((d) => d.year === ly && d.department === SAC.pensionDepartment),
        "depts.find(…)",
      );
      const layer = readJson(raw.layer.path, arcgisLayer);
      const lastEdit = layer.editingInfo?.dataLastEditDate;
      if (lastEdit === undefined) throw new Error("The layer gives no last edit date");
      // Each person has one department, division and title on every line of every year (the
      // definitions and notes say so); stop if that changes.
      const assignment = new Map<string, string>();
      for (const p of raw.pages) {
        for (const x of readPage(p.path).groups) {
          if (x.department === SAC.pensionDepartment) continue;
          const k = [x.department, x.division, x.title].join("\u0000");
          const was = assignment.get(x.person);
          if (was !== undefined && was !== k)
            throw new Error("A person has two assignments: look again at the definitions");
          assignment.set(x.person, k);
        }
      }
      const parks = must(
        last.agencies.find((x) => x.name === PARKS),
        "last.agencies.find(…)",
      );
      const notes = [
        ...(a === undefined
          ? []
          : [
              `In March ${ly} Census counted ${f(a.employees)} City of Sacramento employees, paid ${millions(a.marchPayroll)} for the month. The City's file pays ${f(march)} people for the pay period that includes March 12 (${inWords(marchStart).replace(/, \d{4}$/, "")} to ${marchStart.slice(5, 7) === marchEnd.slice(5, 7) ? inWords(marchEnd).replace(/^\w+ /, "") : inWords(marchEnd)}), about as many. Over the whole year ${f(last.headcount)} people were paid regular pay, ${Math.round((last.headcount / a.employees) * 100)} percent of Census's count, because the year's count takes in everyone who joined or left during it and staff who work only part of it: Parks and Recreation pays ${f(parks.n)} people over ${ly}, against the ${f(censusParks(ly))} parks and recreation employees Census counts in March. The year's wages, ${millions(last.wages.total)}, are ${(last.wages.total / a.marchPayroll).toFixed(1)} times Census's March payroll.`,
            ]),
        `Years are the calendar years in which the City's biweekly pay periods end, as the file numbers them. 2021 holds 27 pay periods, from the one ending January 1, 2021, which was mostly worked in December 2020, to the one ending December 31, 2021; 2022 and 2023 hold 26 each. So 2021's wages hold one more paycheck than the other years'.`,
        `The file names no one: each line carries a numeric employee identifier, which is used only to add up each person's pay (on the City's server and in memory) and is never stored or shown. The ${f(assignment.size)} identifiers in the file from 2021 to 2023 each carry one department, division and business title on every line, in every year: the file records one assignment a person rather than the one held in each pay period, so someone who moved between departments or titles during these years is shown under the same one in all of them.`,
        `The City describes ${otherPayCodes.length} of its earning codes only as "${OTHER_PAY}". They are counted as other pay: ${millions(otherPay / 100)} in ${ly}.`,
        `Left out: the monthly pension payroll the file lists as the department "${SAC.pensionDepartment}" (${millions(ls.pension / 100)} in ${ly}, in ${f(pensionPeople.lines)} lines of pension benefit plan contributions), comp time accrued (${millions(accrued / 100)} in ${ly}; comp time is counted when it is used or paid off) and the value of City take-home vehicles.`,
        `The City publishes only the last three calendar years, and the file hasn't changed since its data were last edited on ${inWords(new Date(lastEdit).toISOString().slice(0, 10))}, so 2023 is the latest year. Each year holds every pay period ending in it and the same departments.`,
      ];

      const pages = raw.pages.filter((p) => p.year === ly);
      const firstOf = (y: number) =>
        must(
          raw.pages.find((p) => p.year === y),
          "raw.pages.find(…)",
        );
      const sources: Source[] = [
        {
          id: SAC.itemSourceId,
          name: NAME,
          dataset:
            "The dataset's ArcGIS item (data.cityofsacramento.org): its description and license",
          url: raw.item.entry.url,
          coversYear: SAC.lastYear,
          retrieved: raw.item.entry.retrieved,
          sha256: raw.item.entry.sha256,
          terms: SAC_TERMS,
        },
        {
          id: SAC.layerSourceId,
          name: NAME,
          dataset:
            "The table's description on the City's ArcGIS server: its fields and the date its data were last edited",
          url: raw.layer.entry.url,
          coversYear: SAC.lastYear,
          retrieved: raw.layer.entry.retrieved,
          sha256: raw.layer.entry.sha256,
          terms: SAC_TERMS,
        },
        {
          id: SAC.rowsSourceId,
          name: NAME,
          dataset: `Pay for each calendar year ${SAC.firstYear} to ${SAC.lastYear}, summed on the City's server by employee identifier, department, division, business title and earning code (outStatistics: lines, amount and the latest pay period), in pages of ${f(SAC.pageSize)} groups: ${SAC_YEARS.map((y) => `${raw.pages.filter((p) => p.year === y).length} pages for ${y}`).join(", ")}. This is the first page of ${ly} (${pages.length} pages); data/raw-manifests/payroll/0664000.json lists every page's address and SHA-256.`,
          url: firstOf(ly).entry.url,
          coversYear: SAC.lastYear,
          retrieved: lastOf(raw.pages.map((p) => p.entry.retrieved).sort()),
          sha256: null,
          terms: SAC_TERMS,
        },
        {
          id: SAC.codesSourceId,
          name: NAME,
          dataset:
            "Lines and amount summed by year and earning code (with its description) on the City's server (outStatistics)",
          url: raw.codes.entry.url,
          coversYear: SAC.lastYear,
          retrieved: raw.codes.entry.retrieved,
          sha256: raw.codes.entry.sha256,
          terms: SAC_TERMS,
        },
        {
          id: SAC.departmentsSourceId,
          name: NAME,
          dataset:
            "Lines and amount summed by year and department on the City's server (outStatistics)",
          url: raw.departments.entry.url,
          coversYear: SAC.lastYear,
          retrieved: raw.departments.entry.retrieved,
          sha256: raw.departments.entry.sha256,
          terms: SAC_TERMS,
        },
        {
          id: SAC.periodsSourceId,
          name: NAME,
          dataset:
            "Employees' lines and pay summed by pay period end date on the City's server, the pension payroll and the codes that aren't pay left out (outStatistics)",
          url: raw.periods.entry.url,
          coversYear: SAC.lastYear,
          retrieved: raw.periods.entry.retrieved,
          sha256: raw.periods.entry.sha256,
          terms: SAC_TERMS,
        },
        {
          id: SAC.peopleSourceId,
          name: NAME,
          dataset: `The number of distinct employee identifiers with a line in each year, the pension payroll aside, counted on the City's server (returnDistinctValues with returnCountOnly, one query a year, ${SAC.firstYear} to ${SAC.lastYear}; this is ${ly}'s address): a count only`,
          url: lastOf(raw.people).entry.url,
          coversYear: SAC.lastYear,
          retrieved: lastOf(raw.people).entry.retrieved,
          sha256: lastOf(raw.people).entry.sha256,
          terms: SAC_TERMS,
        },
        {
          id: SAC.marchSourceId,
          name: NAME,
          dataset: `The number of distinct employees paid in the biweekly pay period that includes March 12, counted on the City's server (one query a year, ${SAC.firstYear} to ${SAC.lastYear}; this is ${ly}'s address): a count only`,
          url: lastOf(raw.march).entry.url,
          coversYear: SAC.lastYear,
          retrieved: lastOf(raw.march).entry.retrieved,
          sha256: lastOf(raw.march).entry.sha256,
          terms: SAC_TERMS,
        },
      ];

      for (const r of reconciliation.filter((c) => c.check.startsWith("aspep")))
        console.log(`${r.check} ${r.year}: ${r.ratio} (${f(r.ours)} / ${f(r.theirs)})`);
      console.log(JSON.stringify(ratios));
      for (const n of notes) console.log(`NOTE: ${n}`);
      return {
        meta: {
          placeId: SAC.placeId,
          name: SAC.name,
          kind: "city",
          publisher: SAC.publisher,
          yearBasis: BASIS,
          definitions: SAC_DEFINITIONS,
          coverage: SAC_COVERAGE,
          gaps: SAC_GAPS,
          aspepBand: SAC_ASPEP_BAND,
          // No full- or part-time field, no appointment type, and no date anyone joined or left: the
          // headcount is everyone paid regular pay during the year.
          fields: { schedule: { kind: "none" }, temporary: false, headcount: { kind: "year" } },
          notes,
        },
        years,
        receipts: (y) => ({
          headcount: {
            sourceId: SAC.rowsSourceId,
            query: `HR Payroll Dataset, outStatistics ${ROW_STATISTICS} grouped by ${GROUP_FIELDS.join(", ")} where Year='${y.period.year}'; employee identifiers (KEY1) outside the pension payroll whose regular earning codes sum to more than zero, each counted once`,
          },
          wages: {
            sourceId: SAC.rowsSourceId,
            query:
              "The same sums: each earning code mapped to regular, overtime or other pay (pipeline/payroll/ca-sacramento/config.ts), the pension payroll, comp time accrued (CTA) and the take-home vehicle (CTV) left out",
          },
        }),
        reconciliation,
        sources,
      };
    },
  });
