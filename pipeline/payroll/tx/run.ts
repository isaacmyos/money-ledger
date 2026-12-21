// Texas's Workforce layer: npx tsx pipeline/payroll/tx/run.ts [--offline]
// Reads the State Auditor's Office's yearly FTE reports (config.ts): each state agency's and higher
// education institution's annual average full-time equivalent employees, fiscal 2015 to 2025, and
// writes data/payroll/48.json and data/sources/payroll/48.json. The count is full-time equivalents
// from hours paid, not people, and the reports have no pay, job titles, rates, hire dates, schedule
// or appointment type, all declared absent. Fiscal 2011 to 2014 (reports laid out differently) are
// not read; the notes say so. --offline builds from the cached files only and rewrites nothing when
// nothing changed.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import { validateWorkforceFile, type WorkforceRecord } from "../../../schema/workforce.ts";
import { cachedSource } from "../lib/fetch.ts";
import { aggregateYear, yearPeriod, type YearResult } from "../lib/aggregate.ts";
import { aspepFigures, ratio4, treeSumCheck } from "../lib/reconcile.ts";
import type { YearBasis } from "../lib/types.ts";
import {
  TX,
  TX_ASPEP_BAND,
  TX_COVERAGE,
  TX_DEFINITIONS,
  TX_GAPS,
  TX_LABELS,
  TX_LAST_YEAR,
  TX_REPORTS,
  TX_TERMS,
} from "./config.ts";
import { fetchTexas } from "./fetch.ts";
import {
  agencyRows,
  overviewText,
  pdfBlocks,
  readTables,
  tableTotal,
  txPositions,
  type TableRow,
} from "./read.ts";
import { capture, entryOf, firstOf, lastOf, must } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";
import { runPayrollPlace } from "../lib/place-runner.ts";

const BASIS: YearBasis = { kind: "fiscal", startMonth: 9 };
const f = (n: number) => Math.round(n).toLocaleString("en-US");
/** Tenths as the reports print them: "370,866.6". */
const t1 = (tenths: number) =>
  (tenths / 10).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Census's state government records by year (data/workforce/48.json). */
function censusRecords(repoRoot: string): Map<number, WorkforceRecord> {
  const path = join(repoRoot, "data", "workforce", `${TX.placeId}.json`);
  const file = validateWorkforceFile(JSON.parse(readFileSync(path, "utf8")), path);
  return new Map(
    file.records.filter((r) => r.scope === "state_government").map((r) => [r.year, r]),
  );
}
const censusValue = (r: WorkforceRecord, k: "fullTimeEquivalent" | "partTimeEmployees") => {
  const v = r.totals[k];
  if (v.kind !== "value") throw new Error(`Census ${r.year}: no ${k}`);
  return v.amount;
};

const sum = (rows: readonly TableRow[]) => rows.reduce((s, r) => s + r.tenths, 0);

/** A report's whole text, columns kept in place. */
function pdfText(path: string): string {
  return overviewText(path, 9999);
}

if (isMain(import.meta))
  await runPayrollPlace({
    place: TX,
    read: fetchTexas,
    build(raw, o) {
      // ---- Every report's two tables, checked against their own subtotals and totals ----
      const tables = new Map<number, TableRow[]>();
      const overviews = new Map<number, string>();
      for (const r of TX_REPORTS) {
        const path = entryOf(raw, r.year).path;
        const text = overviewText(path);
        // The report is the one its number says: its title names the year.
        if (!text.replace(/\s+/g, " ").includes(`Fiscal Year ${r.year}`))
          throw new Error(`report ${r.report} doesn't name fiscal ${r.year}`);
        tables.set(r.year, readTables(pdfBlocks(path)));
        overviews.set(r.year, text);
      }

      // ---- The years ----
      const results: YearResult[] = [];
      for (const r of TX_REPORTS) {
        const y = r.year;
        const rows = entryOf(tables, y);
        const period = yearPeriod(BASIS, y);
        const res = aggregateYear({
          period,
          // An average over the year's four quarters, with no count day: the year's last day is kept
          // for filing only (fields.headcount, below) and never printed.
          headcountDate: period.periodEnd,
          positions: txPositions(rows, y),
          earnings: [],
          dedupe: "sum",
          detail: y === TX_LAST_YEAR,
        });
        const total = sum(agencyRows(rows));
        if (res.headcount !== Math.round(total / 10))
          throw new Error(`${y}: rounding moved the total`);
        results.push(res);
        console.log(
          `${y}: ${f(res.headcount)} (${t1(total)} FTE; agencies ${t1(tableTotal(rows, "agencies"))}, higher education ${t1(tableTotal(rows, "higher"))}), ${res.agencies.length} listed`,
        );
      }

      // ---- Cross-check: each table's rows against the figures the report's overview states ----
      const reconciliation: PayrollReconciliation[] = [];
      for (const res of results) {
        const y = res.period.year;
        const rows = entryOf(tables, y);
        const r = must(
          TX_REPORTS.find((x) => x.year === y),
          "TX_REPORTS.find(…)",
        );
        reconciliation.push(treeSumCheck(res, TX.reportSourceId(y)));
        const flat = entryOf(overviews, y);
        const ag = tableTotal(rows, "agencies");
        const he = tableTotal(rows, "higher");
        const ours = sum(agencyRows(rows));
        const stated = [ag, he, ag + he].every((x) => flat.includes(t1(x)));
        reconciliation.push({
          check: "published_crosscheck",
          year: y,
          ours: ours / 10,
          theirs: (ag + he) / 10,
          ratio: null,
          status: stated && ours === ag + he ? "pass" : "fail",
          note: `The ${agencyRows(rows).length} agencies and institutions in report ${r.report}'s two appendix tables add up to ${t1(ours)} full-time equivalents in fiscal ${y}; its overview states ${t1(ag)} at state agencies, ${t1(he)} at higher education institutions and ${t1(ag + he)} in all${stated ? ", the same" : ", which it doesn't"}, and every subtotal in the tables equals its rows.`,
          sourceId: TX.reportSourceId(y),
        });
      }

      // ---- Census ----
      const aspep = aspepFigures(o.repoRoot, TX.placeId);
      const census = censusRecords(o.repoRoot);
      const fteRatios: { year: number; r: number }[] = [];
      for (const res of results) {
        const y = res.period.year;
        const a = aspep.get(y);
        const c = census.get(y);
        if (a === undefined || c === undefined) throw new Error(`no Census survey for March ${y}`);
        const r = ratio4(res.headcount, a.employees);
        const ok = r >= TX_ASPEP_BAND.min && r <= TX_ASPEP_BAND.max;
        fteRatios.push({ year: y, r: res.headcount / censusValue(c, "fullTimeEquivalent") });
        reconciliation.push({
          check: "aspep_headcount",
          year: y,
          ours: res.headcount,
          theirs: a.employees,
          ratio: r,
          status: ok ? "explained" : "fail",
          note: `Ratio ${r.toFixed(2)} (${ok ? "within" : "outside"} the expected ${TX_ASPEP_BAND.min.toFixed(2)}–${TX_ASPEP_BAND.max.toFixed(2)}): ${f(res.headcount)} full-time equivalent employees in fiscal ${y} against Census's ${f(a.employees)} state government employees in March ${y}. ${TX_ASPEP_BAND.justification}`,
          sourceId: a.sourceId,
        });
      }

      // The figures quoted in the band's justification and the coverage still hold.
      const c25 = entryOf(census, TX_LAST_YEAR);
      const o25 = entryOf(overviews, TX_LAST_YEAR);
      const full25 = pdfText(entryOf(raw, TX_LAST_YEAR).path);
      const fteLo = Math.min(...fteRatios.map((x) => x.r));
      const fteHi = Math.max(...fteRatios.map((x) => x.r));
      if (
        entryOf(aspep, TX_LAST_YEAR).employees !== 396_161 ||
        censusValue(c25, "partTimeEmployees") !== 94_759 ||
        censusValue(c25, "fullTimeEquivalent") !== 338_023 ||
        fteLo.toFixed(2) !== "1.03" ||
        fteHi.toFixed(2) !== "1.10" ||
        !/Quarter 4\s+3,216\.6\s+26,262\.7[\s\S]*?3,365\.5\s+27,416\.4/.test(full25) ||
        !/Quarter 3\s+3,234\.2\s+42,786\.1[\s\S]*?3,387\.7\s+44,182\.8/.test(full25) ||
        !full25
          .replace(/\s+/g, " ")
          .includes("Statewide 235,553.7 63.5% c 133,773.4 36.1% c 1,539.5 0.4% c 370,866.6") ||
        !o25.includes("370,866.6") ||
        !o25.includes("March 2026 | Report No. 26-704") ||
        !full25
          .replace(/\s+/g, " ")
          .includes(
            "transferred the Texas Division of Emergency Management programs from the Department of Public Safety to the Texas A&M University System, effective September 1, 2019",
          ) ||
        !pdfText(entryOf(raw, 2021).path)
          .replace(/\uf0a7/g, " ")
          .replace(/\s+/g, " ")
          .includes(
            "The Department of Aging and Disability Services was abolished and its programs and services were transferred to the Health and Human Services Commission. The Department of Assistive and Rehabilitative Services was abolished and its programs and services were transferred to the Health and Human Services Commission and the Texas Workforce Commission",
          )
      )
        throw new Error("Figures quoted in the band's justification or the coverage have changed");

      // ---- Notes, measured from the files ----
      const last = lastOf(results);
      const rows25 = entryOf(tables, TX_LAST_YEAR);
      const he25 = tableTotal(rows25, "higher");
      const ag25 = tableTotal(rows25, "agencies");
      const detail = must(last.detail, "last.detail");
      const restated = TX_REPORTS.slice(0, -1).map((r) => {
        const next = entryOf(overviews, r.year + 1);
        const own = sum(agencyRows(entryOf(tables, r.year)));
        return { year: r.year, own, next };
      });
      // Where the next report's overview restates the year's total, how far it moved.
      const moves = restated.flatMap(({ year, own, next }) => {
        const m = [...next.matchAll(/\b(\d{3},\d{3}\.\d)\b/g)]
          .map((x) => Math.round(Number(capture(x, 1).replace(/,/g, "")) * 10))
          .filter((v) => v !== own && Math.abs(v - own) <= 200);
        return m.length === 1 ? [{ year, by: firstOf(m) - own }] : [];
      });
      const maxMove = Math.max(...moves.map((m) => Math.abs(m.by)));
      const smallest = detail.otherAgencies;

      const notes = [
        `The State Auditor's Office publishes no payroll or salary file for Texas: its yearly reports on full-time equivalent state employees give each state agency's and higher education institution's full-time equivalents and nothing more. So this layer shows how much employment, in full-time equivalents, each agency and institution reported from fiscal ${firstOf(TX_REPORTS).year} to ${TX_LAST_YEAR}; it can't show people, job titles or pay. Census's survey below gives the State government's employees and March payroll.`,
        `What the count is: the hours each agency or institution paid in a quarter, divided by a full-time employee's work hours in the quarter (40 hours a week), averaged over the fiscal year's four quarters (September to August), as agencies and institutions report them to the State Auditor's FTE System, which holds them unaudited. In fiscal ${TX_LAST_YEAR}, higher education institutions reported ${t1(he25)} and state agencies ${t1(ag25)}, ${t1(he25 + ag25)} in all. Two people who each work 20 hours a week count as one.`,
        `Each year is shown as its own report first gave it. Agencies may correct earlier quarters later; where the next year's report restates the total, it differs by ${t1(maxMove)} full-time equivalents or less (${moves.map((m) => `fiscal ${m.year} ${m.by > 0 ? "+" : "−"}${t1(Math.abs(m.by))}`).join(", ")}).`,
        `Figures are full-time equivalents to one decimal. The site rounds them to whole numbers by largest remainders: the year's total, rounded, is shared among the agencies and institutions, so the year equals the State Auditor's own total rounded (${f(last.headcount)} for ${t1(he25 + ag25)} in fiscal ${TX_LAST_YEAR}) and each is within one of its own figure.${smallest === null ? "" : ` ${smallest.groups} with fewer than 3 (in fiscal ${TX_LAST_YEAR}) are counted together, not named.`}`,
        `Agencies are listed under the names each report gives them, and a body renamed, created or abolished appears in its own years only. Two cases matter for the trend: the restructuring of health and human services that began in fiscal 2017 abolished the Department of Aging and Disability Services and the Department of Assistive and Rehabilitative Services and moved their programs to the Health and Human Services Commission (and some to the Texas Workforce Commission); and the Texas Division of Emergency Management moved from the Department of Public Safety to the Texas A&M University System on September 1, 2019 (fiscal 2020), so from then on it is counted among higher education institutions. Universities and health science centers are listed one by one, as the reports list them; their systems' offices are listed apart.`,
        `Fiscal 2011 to 2014 are in reports whose tables are laid out differently and aren't read here. Each year's report comes out some months after the year ends (fiscal ${TX_LAST_YEAR}'s in March ${TX_LAST_YEAR + 1}).`,
        `The largest in fiscal ${TX_LAST_YEAR}: ${detail.agencies
          .slice(0, 6)
          .map((x) => `${x.name} (${f(x.n)})`)
          .join(", ")}.`,
      ];

      const sources: Source[] = TX_REPORTS.map((r) => {
        const c = entryOf(raw, r.year);
        return cachedSource(c, {
          id: TX.reportSourceId(r.year),
          name: `Texas State Auditor's Office, ${r.title} (report ${r.report})`,
          dataset: `The appendix tables of annual average full-time equivalent employees by state agency (by General Appropriations Act article) and by higher education institution (by university system), fiscal ${r.year}, with the overview's totals; listed at ${TX.listPage}`,
          coversYear: r.year,
          terms: TX_TERMS,
        });
      });

      for (const r of reconciliation.filter((c) => c.check !== "tree_sum"))
        console.log(`${r.check} ${r.year}: ${r.ratio ?? ""} (${r.ours} / ${r.theirs}) ${r.status}`);
      for (const x of fteRatios) console.log(`${x.year}: against Census FTE ${x.r.toFixed(3)}`);
      for (const n of notes) console.log(`NOTE: ${n}`);
      return {
        meta: {
          placeId: TX.placeId,
          name: TX.name,
          kind: "state",
          publisher: TX.publisher,
          yearBasis: BASIS,
          definitions: TX_DEFINITIONS,
          coverage: TX_COVERAGE,
          gaps: TX_GAPS,
          aspepBand: TX_ASPEP_BAND,
          // Full-time equivalents averaged over the year, not people: no pay, job titles, full- or
          // part-time field or appointment type. There is no count day: each year's figure is the
          // average of its four quarters, as the State Auditor reports it.
          fields: {
            schedule: { kind: "none" },
            temporary: false,
            headcount: { kind: "average", over: "quarters", by: "the State Auditor" },
            jobs: false,
          },
          labels: TX_LABELS,
          notes,
        },
        years: results,
        receipts: (y) => {
          const r = must(
            TX_REPORTS.find((x) => x.year === y.period.year),
            "TX_REPORTS.find(…)",
          );
          const rows = entryOf(tables, r.year);
          return {
            headcount: {
              sourceId: TX.reportSourceId(r.year),
              query: `State Auditor's Office report ${r.report} (${r.title}), the appendix tables "Changes in Annual FTE Levels" by article and agency and by university system and higher education institution: the "Fiscal Year ${r.year} Annual Average" column of the ${agencyRows(rows).length} agency and institution lines (${t1(sum(agencyRows(rows)))} full-time equivalents), each rounded to whole full-time equivalents`,
            },
            wages: {
              sourceId: TX.reportSourceId(r.year),
              query: "The reports have no pay: no wages are read",
            },
          };
        },
        reconciliation,
        sources,
      };
    },
  });
