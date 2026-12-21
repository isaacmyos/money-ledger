// Austin's Workforce layer: npx tsx pipeline/payroll/tx-austin/run.ts [--offline]
// Reads Austin Human Resources' City of Austin Workforce Demographics counts (config.ts) for fiscal
// 2010 to 2024 and writes data/payroll/4805000.json and data/sources/payroll/4805000.json. The file
// counts employees only: no pay, rate, hire date, schedule or appointment type, all declared absent.
// --offline builds from the cached files only and rewrites nothing when nothing changed.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import { validateWorkforceFile } from "../../../schema/workforce.ts";
import { aggregateYear, yearPeriod, type YearResult } from "../lib/aggregate.ts";
import { aspepChecks, aspepFigures, publishedCheck, treeSumCheck } from "../lib/reconcile.ts";
import type { YearBasis } from "../lib/types.ts";
import {
  AUS,
  AUS_ASPEP_BAND,
  AUS_COVERAGE,
  AUS_DEFINITIONS,
  AUS_GAPS,
  AUS_TERMS,
  AUS_UTILITIES,
  AUS_YEARS,
  rowsQuery,
  totalsQuery,
} from "./config.ts";
import { fetchAustin } from "./fetch.ts";
import { ausPositions, readAusCounts, readAusTotals, type AusCount } from "./read.ts";
import { entryOf, itemAt, lastOf, must } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";
import { runPayrollPlace } from "../lib/place-runner.ts";

const BASIS: YearBasis = { kind: "fiscal", startMonth: 10 };
const f = (n: number) => Math.round(n).toLocaleString("en-US");
const range = (xs: number[], digits = 2) =>
  `${Math.min(...xs).toFixed(digits)} to ${Math.max(...xs).toFixed(digits)}`;

interface Line {
  ft: number;
  pt: number;
}

/** Census's function lines for the City government, by year (data/workforce/4805000.json). */
export function censusLines(repoRoot: string): Map<number, Record<string, Line>> {
  const path = join(repoRoot, "data", "workforce", `${AUS.placeId}.json`);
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

/** Census's full-time employees of the City government in March of `year`. */
function validateFt(repoRoot: string, year: number): number {
  const path = join(repoRoot, "data", "workforce", `${AUS.placeId}.json`);
  const file = validateWorkforceFile(JSON.parse(readFileSync(path, "utf8")), path);
  const r = file.records.find((x) => x.scope === "city_government" && x.year === year);
  const ft = r?.totals.fullTimeEmployees;
  if (ft?.kind !== "value") throw new Error(`Census ${year}: no full-time count`);
  return ft.amount;
}

if (isMain(import.meta))
  await runPayrollPlace({
    place: AUS,
    read: fetchAustin,
    pageSourceId: AUS.pageSourceId,
    async build(raw, o) {
      const counts = await readAusCounts(raw.rows.path);
      const totals = readAusTotals(raw.totals.path);
      const fileYears = [...totals.keys()].sort((a, b) => a - b);
      // Every year in the file is either published or held back, and nothing else is in it.
      for (const y of fileYears)
        if (!AUS_YEARS.includes(y) && !AUS.heldBack.includes(y))
          throw new Error(`fiscal ${y} is in the file but neither published nor held back`);
      for (const y of [...AUS_YEARS, ...AUS.heldBack])
        if (!totals.has(y)) throw new Error(`fiscal ${y} is not in the file`);
      if (counts.some((c) => !totals.has(c.year)))
        throw new Error("counts for a year with no totals");

      const sum = (xs: readonly AusCount[], k: "n" | "rows") => xs.reduce((s, c) => s + c[k], 0);
      const ofYear = (y: number) => counts.filter((c) => c.year === y);
      for (const y of fileYears) {
        const t = entryOf(totals, y);
        if (t.nodept !== 0 || t.notitle !== 0)
          throw new Error(
            `fiscal ${y}: ${t.nodept} rows with no department, ${t.notitle} no title`,
          );
        if (sum(ofYear(y), "rows") !== t.rows)
          throw new Error(
            `fiscal ${y}: ${sum(ofYear(y), "rows")} rows summed, the portal counts ${t.rows}`,
          );
      }

      const years: YearResult[] = [];
      for (const y of AUS_YEARS) {
        const period = yearPeriod(BASIS, y);
        const res = aggregateYear({
          period,
          // The schema needs a day; the year's last stands in and is never shown (config.ts AUS_DATE_NOTE).
          headcountDate: period.periodEnd,
          positions: ausPositions(counts, y),
          earnings: [],
          dedupe: "sum",
          detail: y === AUS.lastYear,
        });
        years.push(res);
        console.log(
          `${y}: ${f(res.headcount)} employees, ${res.agencies.length} departments listed, ${new Set(ofYear(y).map((c) => c.title)).size} titles`,
        );
      }

      const reconciliation: PayrollReconciliation[] = [];
      for (const y of years) {
        const yr = y.period.year;
        const t = entryOf(totals, yr);
        reconciliation.push(
          treeSumCheck(y, AUS.rowsSourceId),
          publishedCheck(
            yr,
            y.headcount,
            t.n,
            0,
            `The portal's own sum of employee counts for fiscal ${yr}, against the headcount`,
            AUS.totalsSourceId,
          ),
        );
      }
      const aspep = aspepFigures(o.repoRoot, AUS.placeId);
      // The file has no pay, so only the headcount is compared; the wage band is never used.
      reconciliation.push(
        ...aspepChecks(
          years,
          aspep,
          AUS_ASPEP_BAND,
          { min: 1, max: 2, justification: "unused" },
          "city government",
        ).filter((r) => r.check === "aspep_headcount"),
      );

      // ---- Notes, measured from the files ----
      const lines = censusLines(o.repoRoot);
      const last = lastOf(years);
      const ly = last.period.year;
      const by = (y: number) =>
        must(
          years.find((x) => x.period.year === y),
          "years.find(…)",
        );
      const dept = (y: number, name: string) =>
        sum(
          ofYear(y).filter((c) => c.department === name),
          "n",
        );
      const head = reconciliation.filter((r) => r.check === "aspep_headcount");
      const ratios = head.map((r) => must(r.ratio, "r.ratio"));
      const aspepYears = head.map((r) => r.year);
      const lc = entryOf(lines, ly);
      const la = entryOf(aspep, ly);
      const pairs = {
        energy: {
          file: dept(ly, AUS_UTILITIES.energy.department),
          census: census(lc, AUS_UTILITIES.energy.census),
        },
        water: {
          file: dept(ly, AUS_UTILITIES.water.department),
          census: census(lc, AUS_UTILITIES.water.census),
        },
        watershed: dept(ly, "Watershed Protection"),
        fire: { file: dept(ly, "Fire"), census: census(lc, ["firefighters", "fire_other"]) },
        police: {
          file: dept(ly, "Police"),
          census: census(lc, ["police_officers", "police_other"]),
        },
        parks: { file: dept(ly, "Parks and Recreation"), census: census(lc, ["parks_recreation"]) },
        parksFt: must(lc.parks_recreation, "lc.parks_recreation").ft,
        parksPt: must(lc.parks_recreation, "lc.parks_recreation").pt,
      };
      const energyRatios = aspepYears.map(
        (yr) =>
          dept(yr, AUS_UTILITIES.energy.department) /
          census(entryOf(lines, yr), AUS_UTILITIES.energy.census),
      );
      const ftRatios = aspepYears.map((yr) => {
        const t = validateFt(o.repoRoot, yr);
        return by(yr).headcount / t;
      });
      const held = AUS.heldBack.map((y) => ({ y, n: entryOf(totals, y).n }));
      const levels = new Map<string, number>();
      for (const c of ofYear(ly)) levels.set(c.level, (levels.get(c.level) ?? 0) + c.n);
      const classes = new Set(counts.map((c) => c.class));
      const detail = must(last.detail, "last.detail");
      const census21 = entryOf(aspep, 2021).employees;
      const census20 = entryOf(aspep, 2020).employees;
      const depts3 = [...new Set(ofYear(2019).map((c) => c.department))].filter(
        (d) => dept(2020, d) > 0 && dept(2021, d) > 0,
      );
      const dip = {
        of: depts3.length,
        fell: depts3.filter((d) => dept(2020, d) < dept(2019, d)).length,
        rose: depts3.filter((d) => dept(2020, d) < dept(2019, d) && dept(2021, d) > dept(2020, d))
          .length,
      };

      const notes = [
        `The City's file is already a count: Austin Human Resources publishes the number of employees in each fiscal year, department and position title (split further by staffing level, employee class, ethnicity, gender and age group), with no names, pay, pay rates or hire dates. The site asks the City's portal for the counts summed by year, department, title, staffing level and employee class, and leaves ethnicity, gender and age on the portal. So this layer shows how many people the City employs, where and in what jobs; it can't show what they are paid. Census's survey below gives the City's March payroll.`,
        AUS_DEFINITIONS.headcount.slice(AUS_DEFINITIONS.headcount.indexOf("The City doesn't say")),
        `${held.map((h) => `Fiscal ${h.y} is held back: the City's description says the data is current as of June 14, ${h.y}, so its count (${f(h.n)} employees) is of a day three and a half months before the year's end, not comparable with the other years`).join("; ")}. The City lists the dataset as historical and not updated.`,
        `Census files Austin Energy and Austin Water inside the City government, as the file does. In fiscal ${ly} the file has ${f(pairs.energy.file)} employees in Austin Energy against Census's ${f(pairs.energy.census)} in electric power in March ${ly} (${range(energyRatios)} times Census's count from ${Math.min(...aspepYears)} to ${ly}), and ${f(pairs.water.file)} in Austin Water against Census's ${f(pairs.water.census)} in water supply and sewerage; the City's Watershed Protection department (${f(pairs.watershed)}) may account for some of the rest. Fire (${f(pairs.fire.file)} against Census's ${f(pairs.fire.census)}) and Police (${f(pairs.police.file)} against ${f(pairs.police.census)}) are close too. The largest gap is parks and recreation: Census counts ${f(pairs.parksFt)} full-time and ${f(pairs.parksPt)} part-time employees in March ${ly}, against ${f(pairs.parks.file)} in the Parks and Recreation Department in the file.`,
        `Against Census's city government count (${f(la.employees)} in March ${ly}), the file's count is ${range(ratios)} times as many in ${Math.min(...aspepYears)} to ${ly}, and ${range(ftRatios)} times Census's full-time employees alone. Census counts everyone on the City's payroll for one March pay period, part-time and temporary workers included; the file's employee classes (${classes.size} of them, such as Standard/Non-Exempt, Police/Non-Exempt, Fire Kelly, EMS42/Non-Exempt, Police Cadet and City Councilmembers) include no temporary class. Fiscal ${AUS_YEARS[0]} and ${AUS_YEARS[1]} come before Census's figures in this site, so they have no Census comparison.`,
        `Fiscal 2020's count (${f(by(2020).headcount)}) is below both fiscal 2019's (${f(by(2019).headcount)}) and fiscal 2021's (${f(by(2021).headcount)}): ${dip.fell} of the ${dip.of} departments listed in all three years are smaller in fiscal 2020 than in fiscal 2019, and ${dip.rose} of them larger again in fiscal 2021 (Fire ${f(dept(2019, "Fire"))}, ${f(dept(2020, "Fire"))} and ${f(dept(2021, "Fire"))}; Austin Energy ${f(dept(2019, "Austin Energy"))}, ${f(dept(2020, "Austin Energy"))} and ${f(dept(2021, "Austin Energy"))}). The City doesn't explain it; Census's count fell too, from ${f(census20)} in March 2020 to ${f(census21)} in March 2021. The year is kept, with its own lower ratio to Census.`,
        `Departments are written as each year's file names them, and follow the City's reorganizations: Austin Transportation (${f(dept(2023, "Austin Transportation"))} in fiscal 2023) is listed until fiscal 2023 and Transportation & Public Works (${f(dept(2024, "Transportation & Public Works"))}) from fiscal 2024, when Capital Delivery Services' count fell from ${f(dept(2023, "Capital Delivery Services"))} to ${f(dept(2024, "Capital Delivery Services"))}; Austin Code (${f(dept(2023, "Austin Code"))}) is not listed after fiscal 2023.`,
        `Staffing levels in fiscal ${ly}: ${[...levels.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([k, n]) => `${k} ${f(n)}`)
          .join(", ")}. The largest departments: ${detail.agencies
          .slice(0, 5)
          .map((a) => `${a.name} (${f(a.n)})`)
          .join(
            ", ",
          )}. Each year's count equals the portal's own sum of the file's employee counts.`,
      ];

      const name =
        "Austin Human Resources, City of Austin Workforce Demographics (data.austintexas.gov)";
      const sources: Source[] = [
        {
          id: AUS.pageSourceId,
          name,
          dataset:
            "The portal's page for City of Austin Workforce Demographics, with Austin Human Resources' description (data current as of June 14, 2025; fiscal 2010 to 2025)",
          url: AUS.page,
          coversYear: AUS.lastYear,
          retrieved: o.today,
          sha256: null,
          terms: AUS_TERMS,
        },
        {
          id: AUS.rowsSourceId,
          name,
          dataset: `City of Austin Workforce Demographics (dataset ${AUS.dataset}), fiscal 2010 to 2025 (October to September): employees summed on the portal by fiscal year, department, position title, staffing level and employee class`,
          url: raw.rows.entry.url,
          coversYear: AUS.lastYear,
          retrieved: raw.rows.entry.retrieved,
          sha256: raw.rows.entry.sha256,
          terms: AUS_TERMS,
        },
        {
          id: AUS.totalsSourceId,
          name,
          dataset: `City of Austin Workforce Demographics (dataset ${AUS.dataset}): the portal's own count of rows and sum of employee counts per fiscal year (SoQL: ${totalsQuery})`,
          url: raw.totals.entry.url,
          coversYear: AUS.lastYear,
          retrieved: raw.totals.entry.retrieved,
          sha256: raw.totals.entry.sha256,
          terms: AUS_TERMS,
        },
      ];

      for (const r of reconciliation.filter((c) => c.check.startsWith("aspep")))
        console.log(`${r.check} ${r.year}: ${r.ratio} (${f(r.ours)} / ${f(r.theirs)})`);
      for (const [i, yr] of aspepYears.entries())
        console.log(
          `${yr}: energy ${itemAt(energyRatios, i).toFixed(3)}, full-time ${itemAt(ftRatios, i).toFixed(3)}`,
        );
      for (const n of notes) console.log(`NOTE: ${n}`);
      return {
        meta: {
          placeId: AUS.placeId,
          name: AUS.name,
          kind: "city",
          publisher: AUS.publisher,
          yearBasis: BASIS,
          definitions: AUS_DEFINITIONS,
          coverage: AUS_COVERAGE,
          gaps: AUS_GAPS,
          aspepBand: AUS_ASPEP_BAND,
          // No full- or part-time field and no appointment type; the count is one day's roster.
          // One count a year, on a day the City doesn't publish.
          fields: {
            schedule: { kind: "none" },
            temporary: false,
            headcount: { kind: "date", stated: false },
          },
          notes,
        },
        years,
        receipts: (y) => ({
          headcount: {
            sourceId: AUS.rowsSourceId,
            query: `City of Austin Workforce Demographics (data.austintexas.gov dataset ${AUS.dataset}), SoQL: ${rowsQuery}; the employee counts of fiscal year ${y.period.year} summed`,
          },
          wages: {
            sourceId: AUS.rowsSourceId,
            query: "The file has no pay column: no wages are read",
          },
        }),
        reconciliation,
        sources,
      };
    },
  });
