// Illinois payroll: npx tsx pipeline/payroll/il/run.ts [--offline]
// Reads the Department of Innovation and Technology's State Employee Pay roster (config.ts), one
// roster as last updated, and writes data/payroll/17.json and data/sources/payroll/17.json.
// --offline builds from the cached files only and rewrites nothing when nothing changed.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import { validateWorkforceFile, type FunctionLine } from "../../../schema/workforce.ts";
import { aggregateYear, yearPeriod } from "../lib/aggregate.ts";
import {
  aspepFigures,
  publishedCheck,
  ratio4,
  sourceTotalCheck,
  treeSumCheck,
  wageSplitCheck,
} from "../lib/reconcile.ts";
import {
  agenciesQuery,
  DOMESTIC,
  hiresQuery,
  IL,
  IL_ASPEP_BAND,
  IL_BASIS,
  IL_COVERAGE,
  IL_DEFINITIONS,
  IL_GAPS,
  IL_TERMS,
  IL_WAGE_BAND,
  repeatsQuery,
  rowsQuery,
  totalsQuery,
} from "./config.ts";
import { fetchIllinois } from "./fetch.ts";
import {
  ilRows,
  readIlAgencies,
  readIlHires,
  readIlRepeats,
  readIlRoster,
  readIlTotals,
  type IlRow,
} from "./read.ts";
import { dateInWords } from "../../../shared/months.ts";
import { entryOf, firstOf, lastOf } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";
import { runPayrollPlace } from "../lib/place-runner.ts";

const f = (n: number) => Math.round(n).toLocaleString("en-US");
const millions = (cents: number) =>
  cents >= 1e11 ? `$${(cents / 1e11).toFixed(2)} billion` : `$${(cents / 1e8).toFixed(1)} million`;
const pct = (a: number, b: number) => Math.round((a / b) * 100);
/** Census's state-government lines the comparison leaves out or names, for one year. */
export interface CensusLines {
  employees: number;
  marchPayroll: number;
  higherEd: { employees: number; marchPayroll: number };
  policeOfficers: { employees: number; marchPayroll: number };
  publicWelfare: number;
}

export function censusLines(repoRoot: string, year: number): CensusLines {
  const path = join(repoRoot, "data", "workforce", `${IL.placeId}.json`);
  const file = validateWorkforceFile(JSON.parse(readFileSync(path, "utf8")), path);
  const r = file.records.find((x) => x.scope === "state_government" && x.year === year);
  if (r === undefined || r.byFunction.kind !== "value") throw new Error(`Census ${year}: no lines`);
  const lines: Readonly<Record<string, FunctionLine | undefined>> = r.byFunction.lines;
  const sum = (keys: string[]) => {
    let employees = 0;
    let marchPayroll = 0;
    for (const k of keys) {
      const l = lines[k];
      if (l === undefined) throw new Error(`Census ${year}: no ${k} line`);
      employees += l.ft + l.pt;
      marchPayroll += l.ftPay + l.ptPay;
    }
    return { employees, marchPayroll };
  };
  const e = r.totals.totalEmployees;
  const p = r.totals.totalMarchPayroll;
  if (e.kind !== "value" || p.kind !== "value") throw new Error(`Census ${year}: no totals`);
  return {
    employees: e.amount,
    marchPayroll: p.amount,
    higherEd: sum(["higher_education_instruction", "higher_education_other"]),
    policeOfficers: sum(["police_officers"]),
    publicWelfare: sum(["public_welfare"]).employees,
  };
}

const isDomestic = (r: IlRow) => r.title === DOMESTIC.title;
/** The Comptroller's divisions for the circuit courts' official court reporters. */
const isCourtReporters = (r: IlRow) =>
  r.agency === "COMPTROLLER" && r.division.startsWith("COURT REPORT");

if (isMain(import.meta))
  await runPayrollPlace({
    place: IL,
    read: fetchIllinois,
    async build(raw, o) {
      const roster = await readIlRoster(raw.rows.path);
      const rows = roster.rows;
      const t = readIlTotals(raw.totals.path);
      const byAgency = readIlAgencies(raw.agencies.path);
      const repeats = readIlRepeats(raw.repeats.path);
      const hires = readIlHires(raw.hires.path);

      // ---- The rows read are the portal's roster, row for row and dollar for dollar ----
      const grossCents = rows.reduce((s, r) => s + r.gross, 0);
      const ratesCents = rows.reduce((s, r) => s + r.rate, 0);
      if (rows.length !== t.rows)
        throw new Error(`${rows.length} rows read, the portal counts ${t.rows}`);
      if (grossCents !== t.grossCents || ratesCents !== t.ratesCents)
        throw new Error("Gross or rates read differ from the portal's sums");
      if (roster.noTitle !== t.noTitle)
        throw new Error("Rows without a title differ from the portal");
      if (t.hundreds !== t.rows) throw new Error("Not every amount is a whole multiple of $100");
      const ours = new Map<string, { n: number; gross: number; rates: number }>();
      for (const r of rows) {
        const a = ours.get(r.agency) ?? { n: 0, gross: 0, rates: 0 };
        a.n++;
        a.gross += r.gross;
        a.rates += r.rate;
        ours.set(r.agency, a);
      }
      if (
        ours.size !== byAgency.size ||
        ours.size !== t.agencies ||
        [...byAgency].some(([k, v]) => {
          const a = ours.get(k);
          return a?.n !== v.n || a.gross !== v.grossCents || a.rates !== v.ratesCents;
        })
      )
        throw new Error("Rows by agency differ from the portal's sums");
      if (new Set(rows.map((r) => r.division)).size !== t.divisions)
        throw new Error("Divisions read differ from the portal's count");
      // One load: every row was written at the same moment, the roster's update.
      if (t.created !== t.updated) throw new Error(`Rows loaded from ${t.created} to ${t.updated}`);
      const updated = t.updated.slice(0, 10);
      const year = Number(updated.slice(0, 4));
      const read = raw.rows.entry.retrieved;

      // ---- What the notes and the bands say, measured ----
      const domestic = rows.filter(isDomestic);
      const domesticCents = domestic.reduce((s, r) => s + r.gross, 0);
      if (
        domestic.some((r) => r.agency !== DOMESTIC.agency || r.division !== DOMESTIC.division) ||
        rows.some((r) => r.division === DOMESTIC.division && !isDomestic(r))
      )
        throw new Error("Domestic workers are no longer one title in one division");
      if (domestic.length !== 38_234)
        throw new Error(`${domestic.length} domestic workers; config.ts quotes 38,234`);
      const reporters = rows.filter(isCourtReporters).length;
      // Gross so far, as multiples of a period's rate, in the agencies with 1,000 rows or more: the
      // year-to-date runs from January 1 (about 20 to 24 periods by mid-December), not from the fiscal
      // year's start on July 1 (12 at most).
      const multiples = [...ours]
        .filter(([, a]) => a.n >= 1000)
        .map(([, a]) => a.gross / a.rates)
        .sort((a, b) => a - b);
      const lo = Math.round(firstOf(multiples));
      const hi = Math.round(lastOf(multiples));
      if (lo < 18 || hi > 25) throw new Error(`Gross is ${lo} to ${hi} times a period's rate`);
      const repeatRows = [...repeats.values()].reduce((s, x) => s + x.rows, 0);
      const repeatGroups = [...repeats.values()].reduce((s, x) => s + x.groups, 0);
      const hsRepeats = repeats.get("HUMAN SERVICES")?.rows ?? 0;
      const hires2026 = hires.get(year);
      if (hires2026 === undefined || Math.min(...hires.keys()) !== 2011)
        throw new Error(
          "The post-2011 hires dataset no longer runs from 2011 to the roster's year",
        );

      const period = yearPeriod(IL_BASIS, year);
      const { positions, earnings } = ilRows(rows);
      const y = aggregateYear({
        period,
        // The day the State last loaded the roster (the rows' own load time), which the pages print
        // as the roster's date ("last updated"). Not the year's last day, which hasn't come yet.
        headcountDate: updated,
        positions,
        earnings,
        // One row per employee; nothing to combine.
        dedupe: "sum",
        detail: true,
      });
      if (y.headcount !== rows.length) throw new Error("Every row is one employee on the roster");
      console.log(
        `${year}: ${f(rows.length)} rows, ${f(y.headcount)} employees, ${f(y.peoplePaid)} paid, pay to date ${millions(grossCents)}, median $${f(y.medianWagesPaid)}, ${f(domestic.length)} domestic workers (${millions(domesticCents)}), ${f(t.names)} distinct names, ${f(repeatRows)} rows repeating a name in the same title, gross ${firstOf(multiples).toFixed(1)} to ${lastOf(multiples).toFixed(1)} times the rate, loaded ${t.updated}, ${y.agencies.length} agencies listed`,
      );

      // ---- Census: the latest survey (March 2025), with and without the groups the bands name ----
      const aspep = aspepFigures(o.repoRoot, IL.placeId);
      const cy = Math.max(...aspep.keys());
      const a = entryOf(aspep, cy);
      const c = censusLines(o.repoRoot, cy);
      // The figures quoted in the bands' justifications still hold.
      if (
        cy !== 2025 ||
        c.employees !== 162_664 ||
        c.higherEd.employees !== 84_890 ||
        c.policeOfficers.employees !== 1_887 ||
        c.publicWelfare !== 11_510 ||
        Math.round(c.marchPayroll / 1e6) !== 1_020 ||
        Math.round(c.higherEd.marchPayroll / 1e6) !== 422 ||
        Math.round(c.policeOfficers.marchPayroll / 1e6) !== 18
      )
        throw new Error("Census's figures quoted in the bands' justifications have changed");
      const censusRest = c.employees - c.higherEd.employees - c.policeOfficers.employees;
      const censusRestPay =
        c.marchPayroll - c.higherEd.marchPayroll - c.policeOfficers.marchPayroll;
      const ownRest = y.headcount - domestic.length;
      const ownRestPay = y.wages.total - domesticCents / 100;
      const restRatio = ownRest / censusRest;
      const restWage = ownRestPay / censusRestPay;
      // The explanation must account for the ratio: without the groups named, the roster comes close
      // to Census's count, and its pay to about eleven months of Census's March payroll.
      if (restRatio < 0.8 || restRatio > 1.0 || restWage < 9 || restWage > 12)
        throw new Error(
          `Without the named groups: ${restRatio.toFixed(2)} of Census's employees, ${restWage.toFixed(2)} times its March payroll`,
        );
      const r = ratio4(y.headcount, a.employees);
      const ok = r >= IL_ASPEP_BAND.min && r <= IL_ASPEP_BAND.max;
      const w = ratio4(y.wages.total, a.marchPayroll);
      const wok = w >= IL_WAGE_BAND.min && w <= IL_WAGE_BAND.max;

      const reconciliation: PayrollReconciliation[] = [
        wageSplitCheck(y, IL.rowsSourceId),
        sourceTotalCheck(
          y,
          Math.round(grossCents / 100),
          IL.rowsSourceId,
          "the file's year-to-date gross column, as written",
        ),
        treeSumCheck(y, IL.rowsSourceId),
        publishedCheck(
          year,
          y.wages.total,
          Math.round(t.grossCents / 100),
          1,
          "Total wages, against the Illinois data portal's figure (its own sum of the year-to-date gross column)",
          IL.totalsSourceId,
        ),
        publishedCheck(
          year,
          y.headcount,
          t.rows,
          0,
          "Employees counted, against the Illinois data portal's count of the roster's rows",
          IL.totalsSourceId,
        ),
        {
          check: "aspep_headcount",
          year,
          ours: y.headcount,
          theirs: a.employees,
          ratio: r,
          status: ok ? "explained" : "fail",
          note: `Ratio ${r.toFixed(2)} (${ok ? "within" : "outside"} the expected ${IL_ASPEP_BAND.min}–${IL_ASPEP_BAND.max}): ${f(y.headcount)} employees on the State's roster, updated weekly, against Census's ${f(a.employees)} state government employees in March ${cy}, its latest survey. Without the ${f(domestic.length)} domestic workers, the roster's ${f(ownRest)} employees are ${restRatio.toFixed(2)} of Census's ${f(censusRest)} without higher education and police officers. ${IL_ASPEP_BAND.justification}`,
          sourceId: a.sourceId,
        },
        {
          check: "aspep_payroll",
          year,
          ours: y.wages.total,
          theirs: a.marchPayroll,
          ratio: w,
          status: wok ? "explained" : "fail",
          note: `Pay so far in ${year} to the people on the roster is ${w.toFixed(2)} times Census's one-month March ${cy} payroll (${wok ? "within" : "outside"} the expected ${IL_WAGE_BAND.min}–${IL_WAGE_BAND.max}). Without the domestic workers' pay, it is ${restWage.toFixed(2)} times Census's March payroll without higher education and police officers, about eleven months' worth. ${IL_WAGE_BAND.justification}`,
          sourceId: a.sourceId,
        },
      ];

      const notes = [
        `The State replaces the roster each week and keeps no past rosters; this is the roster loaded on ${dateInWords(t.updated)} and read on ${dateInWords(read)}, so the site has one count and no series from year to year. The portal's other payroll dataset, "State Employee Pay hired after 1.1.2011", covers only people hired since January 1, 2011 (${f(hires2026)} rows for ${year}), so it can't make a series for the whole workforce either.`,
        `${f(domestic.length)} of the ${f(y.headcount)} rows (${pct(domestic.length, y.headcount)} percent) are domestic workers giving in-home care, all in one division of Human Services, with ${millions(domesticCents)} of pay so far in ${year}. Census doesn't count them as state employees (its whole public welfare function had ${f(c.publicWelfare)} in March ${cy}). Without them the roster has ${f(ownRest)} employees, ${pct(ownRest, censusRest)} percent of Census's ${f(censusRest)} state government employees outside higher education and police officers.`,
        `The file doesn't say when its year-to-date gross starts. In the agencies with 1,000 rows or more it is about ${lo} to ${hi} times one period's pay rate, which fits pay since January 1, ${year}; since the State's fiscal year began on July 1, ${year} there have been at most a dozen pay periods. The State rounds every amount in the file to the nearest $100.`,
        `The file has no employee ID, so each of its ${f(y.headcount)} rows is counted as one employee. ${f(repeatRows)} rows (${f(hsRepeats)} of them in Human Services) share a name, agency, division and title with another row, in ${f(repeatGroups)} groups, counted on the State's portal without downloading any name: each is either two people with the same name or one person listed twice, which the file can't tell apart. The roster holds ${f(t.names)} distinct names in all.`,
        `The Comptroller's ${f(entryOf(ours, "COMPTROLLER").n)} rows include the circuit courts' official court reporters (${f(reporters)} rows in its court reporting divisions), statewide elected officials and the members of many boards and commissions, as the State's file lists them. The State Police's ${f(entryOf(ours, "STATE POLICE").n)} rows are its civilian staff: sworn officers are left out of the file.`,
        "Agency, division and title names are written as the State's file writes them, abbreviations included.",
      ];

      const NAME = "Illinois Department of Innovation and Technology, State Employee Pay";
      const sources: Source[] = [
        {
          id: IL.rowsSourceId,
          name: NAME,
          dataset: `State Employee Pay (dataset ${IL.dataset}), the roster loaded ${dateInWords(t.updated)}: agency, agency division, position title, period pay rate and year-to-date gross for every row, without names (SoQL: ${rowsQuery})`,
          url: raw.rows.entry.url,
          coversYear: year,
          retrieved: raw.rows.entry.retrieved,
          sha256: raw.rows.entry.sha256,
          terms: IL_TERMS,
        },
        {
          id: IL.totalsSourceId,
          name: NAME,
          dataset: `State Employee Pay (dataset ${IL.dataset}): the portal's own count of rows, sums of gross pay and pay rates, distinct names, agencies, divisions and titles (counts only) and the rows' load time (SoQL: ${totalsQuery})`,
          url: raw.totals.entry.url,
          coversYear: year,
          retrieved: raw.totals.entry.retrieved,
          sha256: raw.totals.entry.sha256,
          terms: IL_TERMS,
        },
        {
          id: IL.agenciesSourceId,
          name: NAME,
          dataset: `State Employee Pay (dataset ${IL.dataset}): rows, gross pay and pay rates by agency, summed on the portal, which the rows read equal agency by agency (SoQL: ${agenciesQuery})`,
          url: raw.agencies.entry.url,
          coversYear: year,
          retrieved: raw.agencies.entry.retrieved,
          sha256: raw.agencies.entry.sha256,
          terms: IL_TERMS,
        },
        {
          id: IL.repeatsSourceId,
          name: NAME,
          dataset: `State Employee Pay (dataset ${IL.dataset}): rows that share a name, agency, division and title with another row, counted by agency on the portal; counts only (SoQL: ${repeatsQuery})`,
          url: raw.repeats.entry.url,
          coversYear: year,
          retrieved: raw.repeats.entry.retrieved,
          sha256: raw.repeats.entry.sha256,
          terms: IL_TERMS,
        },
        {
          id: IL.hiresSourceId,
          name: "Illinois Department of Innovation and Technology, State Employee Pay hired after 1.1.2011",
          dataset: `State Employee Pay hired after 1.1.2011 (dataset ${IL.hiresDataset}): rows by year, counted on the portal; counts only (SoQL: ${hiresQuery})`,
          url: raw.hires.entry.url,
          coversYear: year,
          retrieved: raw.hires.entry.retrieved,
          sha256: raw.hires.entry.sha256,
          terms: IL_TERMS,
        },
      ];

      for (const x of reconciliation.filter((q) => q.check.startsWith("aspep")))
        console.log(`${x.check} ${x.year}: ${x.ratio} (${f(x.ours)} / ${f(x.theirs)})`);
      for (const n of notes) console.log(`NOTE: ${n}`);
      return {
        meta: {
          placeId: IL.placeId,
          name: IL.name,
          kind: "state",
          publisher: IL.publisher,
          yearBasis: IL_BASIS,
          definitions: IL_DEFINITIONS,
          coverage: IL_COVERAGE,
          gaps: IL_GAPS,
          aspepBand: IL_ASPEP_BAND,
          // Divisions are the file's agency divisions, units of each agency, so the default label
          // stands. No full- or part-time field, no appointment type, a period pay rate that can't be
          // made yearly, and one roster that the State replaces weekly, dated by its last load. Its
          // pay is year-to-date gross, through that load: never a whole year's pay.
          fields: {
            schedule: { kind: "none" },
            temporary: false,
            headcount: { kind: "roster", cadence: "weekly", updated: "stated" },
            ratesWithoutSchedule: true,
            payToDate: true,
          },
          notes,
        },
        years: [y],
        receipts: () => ({
          headcount: {
            sourceId: IL.rowsSourceId,
            query: `State Employee Pay (iu6r-a89d), every row (${f(rows.length)}) without the name, loaded ${dateInWords(t.updated)}; each row counted as one employee`,
          },
          wages: {
            sourceId: IL.rowsSourceId,
            query: "State Employee Pay (iu6r-a89d), the ytd_gross column summed over every row",
          },
        }),
        reconciliation,
        sources,
      };
    },
  });
