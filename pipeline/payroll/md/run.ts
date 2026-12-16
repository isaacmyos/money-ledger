// Maryland's Workforce layer: npx tsx pipeline/payroll/md/run.ts [--offline]
// Reads the Department of Budget and Management's "State of Maryland Full Time Equivalents"
// (config.ts): budgeted full-time-equivalent positions by agency, budget unit and program, and
// writes data/payroll/24.json and data/sources/payroll-md.json for fiscal 2020 to 2025. The count is
// of budgeted positions, not people, and the file has no pay, job titles, rates, hire dates,
// schedule or appointment type, all declared absent. Fiscal 2017 to 2019 (no non-budgeted
// positions), 2026 (a working budget) and 2027 (the year under way) are held back with a note.
// --offline builds from the cached files only and rewrites nothing when nothing changed.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import { validateWorkforceFile, type WorkforceRecord } from "../../../schema/workforce.ts";
import { aggregateYear, yearPeriod, type YearResult } from "../lib/aggregate.ts";
import { assemblePayroll, writePayroll } from "../lib/assemble.ts";
import { payrollRunOptions, writeManifest } from "../lib/fetch.ts";
import { aspepFigures, treeSumCheck } from "../lib/reconcile.ts";
import type { YearBasis } from "../lib/types.ts";
import {
  BOOK_ONLY,
  CENSUS_HIGHER_ED,
  DBM_TERMS,
  HIGHER_ED,
  MD,
  MD_ASPEP_BAND,
  MD_BOOKS,
  MD_COVERAGE,
  MD_DEFINITIONS,
  MD_FILE_YEARS,
  MD_FIRST_YEAR,
  MD_GAPS,
  MD_LABELS,
  MD_LAST_YEAR,
  MD_TERMS,
  NON_BUDGETED,
  RETIREMENT,
  rowsQuery,
  totalsQuery,
} from "./config.ts";
import { fetchMaryland } from "./fetch.ts";
import {
  bookText,
  hundredths,
  latestNames,
  mdPositions,
  readMdRows,
  readPositionSummary,
  totalOf,
  type BookSummary,
  type MdRow,
} from "./read.ts";

const BASIS: YearBasis = { kind: "fiscal", startMonth: 7 };
const f = (n: number) => Math.round(n).toLocaleString("en-US");
const f2 = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ratio4 = (a: number, b: number) => Math.round((a / b) * 10_000) / 10_000;
const r2 = (n: number) => Math.round(n * 100) / 100;

interface SodaMeta {
  name: string;
  description: string;
  license: string | null;
  attribution: string;
  dataUpdatedAt: string;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const words = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m! - 1]} ${d}, ${y}`;
};

/** Census's state government records by year (data/workforce/24.json). */
function censusRecords(repoRoot: string): Map<number, WorkforceRecord> {
  const path = join(repoRoot, "data", "workforce", `${MD.placeId}.json`);
  const file = validateWorkforceFile(JSON.parse(readFileSync(path, "utf8")), path);
  return new Map(
    file.records.filter((r) => r.scope === "state_government").map((r) => [r.year, r]),
  );
}

type Line = { ft: number; pt: number };
function censusHigherEd(r: WorkforceRecord): { people: number; partTime: number } {
  if (r.byFunction.kind !== "value") throw new Error(`Census ${r.year}: no functions`);
  const lines = r.byFunction.lines as Record<string, Line>;
  let people = 0;
  let partTime = 0;
  for (const k of CENSUS_HIGHER_ED) {
    const l = lines[k];
    if (l === undefined) throw new Error(`Census ${r.year}: no ${k} line`);
    people += l.ft + l.pt;
    partTime += l.pt;
  }
  return { people, partTime };
}

/** Full-time equivalents in `year` of the rows whose organization code starts with a prefix. */
const sumWhere = (rows: readonly MdRow[], year: number, pred: (r: MdRow) => boolean) =>
  rows.filter((r) => r.year === year && pred(r)).reduce((s, r) => s + hundredths(r.fte), 0) / 100;
const byPrefix = (prefix: string) => (r: MdRow) => r.org.startsWith(prefix);
const nonBudgeted = (r: MdRow) => NON_BUDGETED.some((n) => r.org.startsWith(n.prefix));

function bookLine(s: BookSummary, name: string) {
  const l = s.lines.find((x) => x.name === name);
  if (l === undefined) throw new Error(`no line "${name}" in the fiscal ${s.years[2]} book`);
  return l;
}

async function main(): Promise<void> {
  const o = payrollRunOptions(MD.code);
  const raw = await fetchMaryland(o);
  writeManifest(o, MD.code);

  // ---- The dataset's own description, which the definitions quote ----
  const meta = JSON.parse(readFileSync(raw.meta.path, "utf8")) as SodaMeta;
  if (meta.name !== "State of Maryland Full Time Equivalents") throw new Error("renamed dataset");
  if (meta.license !== "Public Domain") throw new Error(`the license is now "${meta.license}"`);
  // The portal has answered with both spellings ("Budget and Management", "Budget Management").
  if (!/^Maryland Department of Budget (and )?Management$/.test(meta.attribution))
    throw new Error(`the attribution is now "${meta.attribution}"`);
  for (const s of [
    "specific to funding for FTE salaries",
    "you acknowledge that DBM and DoIT do not guarantee the accuracy nor the completeness of the dataset",
  ])
    if (!meta.description.includes(s)) throw new Error(`the description no longer says "${s}"`);
  const updated = meta.dataUpdatedAt.slice(0, 10);

  // ---- Rows, against the server's own sums by year ----
  const rows = await readMdRows(raw.rows.path);
  const years = [...new Set(rows.map((r) => r.year))].sort();
  if (JSON.stringify(years) !== JSON.stringify(MD_FILE_YEARS))
    throw new Error(`the file's years are now ${years.join(", ")}`);
  const server = JSON.parse(readFileSync(raw.totals.path, "utf8")) as {
    fiscal_year: string;
    programs: string;
    codes: string;
    fte: string;
  }[];
  for (const s of server) {
    const y = Number(s.fiscal_year);
    const mine = rows.filter((r) => r.year === y);
    if (mine.length !== Number(s.programs) || mine.length !== Number(s.codes))
      throw new Error(`${y}: ${mine.length} programs, the server counts ${s.programs}`);
    if (Math.abs(totalOf(mine) - Number(s.fte)) > 0.005)
      throw new Error(`${y}: ${totalOf(mine)} full-time equivalents, the server sums ${s.fte}`);
  }
  if (server.length !== years.length) throw new Error("the server's years differ from the rows'");

  // ---- Held back: before fiscal 2020 the non-budgeted positions aren't in the file ----
  const shown = years.filter((y) => y >= MD_FIRST_YEAR && y <= MD_LAST_YEAR);
  for (const y of years) {
    for (const n of NON_BUDGETED) {
      const v = sumWhere(rows, y, byPrefix(n.prefix));
      if (y < MD_FIRST_YEAR && v !== 0) throw new Error(`${y}: ${n.name} now has ${v} positions`);
      if (y >= MD_FIRST_YEAR && v <= 0) throw new Error(`${y}: no positions for ${n.name}`);
    }
  }

  // ---- The years shown ----
  const names = latestNames(rows);
  const results: YearResult[] = [];
  for (const y of shown) {
    const period = yearPeriod(BASIS, y);
    const res = aggregateYear({
      period,
      // The State doesn't date its counts (fields.headcount stated: false): the year's last day
      // is kept for filing only and never printed.
      headcountDate: period.periodEnd,
      positions: mdPositions(rows, y, names),
      earnings: [],
      dedupe: "sum",
      detail: y === MD_LAST_YEAR,
    });
    if (res.headcount !== Math.round(totalOf(rows.filter((r) => r.year === y))))
      throw new Error(`${y}: rounding moved the total`);
    results.push(res);
    console.log(
      `${y}: ${f(res.headcount)} positions (${f2(totalOf(rows.filter((r) => r.year === y)))} FTE), ${res.agencies.length} agencies listed`,
    );
  }

  // ---- Cross-check: the budget books' authorized positions for each actual year ----
  const books = new Map<number, BookSummary>();
  for (const b of MD_BOOKS) {
    const s = readPositionSummary(bookText(raw.books.get(b.book)!.path));
    if (s.years[0] !== b.actual || s.years[2] !== b.book)
      throw new Error(`the fiscal ${b.book} book's summary is headed ${s.years.join(", ")}`);
    books.set(b.book, s);
  }
  const reconciliation: PayrollReconciliation[] = [];
  const cross: { year: number; ours: number; theirs: number; book: number }[] = [];
  for (const res of results) {
    const y = res.period.year;
    reconciliation.push(treeSumCheck(res, MD.positionsSourceId));
    const b = MD_BOOKS.find((x) => x.actual === y)!;
    const s = books.get(b.book)!;
    const only = BOOK_ONLY[y] ?? [];
    for (const x of only) {
      if (bookLine(s, x.book).auth[0] !== x.positions)
        throw new Error(`${y}: the book no longer lists ${x.positions} positions for ${x.book}`);
      if (rows.some((r) => r.year === y && r.agencyCode === x.code))
        throw new Error(`${y}: the file now lists ${x.book}`);
    }
    const retireBook = bookLine(s, RETIREMENT.book).auth[0];
    const theirs = r2(s.total.auth[0] - retireBook - only.reduce((t, x) => t + x.positions, 0));
    const ours = r2(
      totalOf(rows.filter((r) => r.year === y)) -
        sumWhere(rows, y, nonBudgeted) -
        sumWhere(rows, y, byPrefix(RETIREMENT.prefix)),
    );
    cross.push({ year: y, ours, theirs, book: b.book });
    const ok = Math.abs(ours - theirs) <= 1;
    const without =
      only.length === 0
        ? ""
        : `, and less the ${only.map((x) => `${x.book} (${x.positions} positions), which the file doesn't list in fiscal ${y}`).join(" and ")}`;
    reconciliation.push({
      check: "published_crosscheck",
      year: y,
      ours,
      theirs,
      ratio: null,
      status: ok ? "pass" : "fail",
      note: `Budgeted positions in fiscal ${y}, without the non-budgeted positions (the Maryland Transportation Authority, the Maryland Stadium Authority and local health departments) and the State Retirement Agency, against the Department of Budget and Management's figure for authorized positions in its fiscal ${b.book} State Budget Highlights (Appendix II, fiscal ${y} actual, less the Retirement Agency's ${f2(retireBook)}${without}): ${ok ? "the same, to within one position" : `ours differs by ${f2(Math.abs(ours - theirs))}`}.`,
      sourceId: MD.highlightsSourceId(b.book),
    });
  }

  // ---- Census ----
  const aspep = aspepFigures(o.repoRoot, MD.placeId);
  const census = censusRecords(o.repoRoot);
  const ratios: { year: number; all: number; outside: number }[] = [];
  for (const res of results) {
    const y = res.period.year;
    const a = aspep.get(y);
    const c = census.get(y);
    if (a === undefined || c === undefined) throw new Error(`no Census survey for March ${y}`);
    const r = ratio4(res.headcount, a.employees);
    const ok = r >= MD_ASPEP_BAND.min && r <= MD_ASPEP_BAND.max;
    const he = censusHigherEd(c);
    const heOurs = sumWhere(rows, y, (x) => HIGHER_ED.codes.includes(x.agencyCode));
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
      note: `Ratio ${r.toFixed(2)} (${ok ? "within" : "outside"} the expected ${MD_ASPEP_BAND.min.toFixed(2)}–${MD_ASPEP_BAND.max.toFixed(2)}): ${f(res.headcount)} budgeted full-time-equivalent positions in fiscal ${y} against Census's ${f(a.employees)} state government employees in March ${y}. ${MD_ASPEP_BAND.justification}`,
      sourceId: a.sourceId,
    });
  }

  // The figures quoted in the band's justification and the coverage still hold.
  const last = results.at(-1)!;
  const c25 = census.get(MD_LAST_YEAR)!;
  const he25 = censusHigherEd(c25);
  const heOurs25 = Math.round(
    sumWhere(rows, MD_LAST_YEAR, (x) => HIGHER_ED.codes.includes(x.agencyCode)),
  );
  const outsideLo = Math.min(...ratios.map((x) => x.outside));
  const outsideHi = Math.max(...ratios.map((x) => x.outside));
  const pt = (y: number) => {
    const t = census.get(y)!.totals.partTimeEmployees;
    if (t.kind !== "value") throw new Error(`Census ${y}: no part-time count`);
    return t.amount;
  };
  const r21 = ratios.find((x) => x.year === 2021)!.all;
  const r22 = ratios.find((x) => x.year === 2022)!.all;
  const contr25 = books.get(2027)!.total.contr[0];
  if (
    he25.people !== 57_111 ||
    he25.partTime !== 28_250 ||
    heOurs25 !== 29_439 ||
    outsideLo.toFixed(2) !== "0.98" ||
    outsideHi.toFixed(2) !== "1.04" ||
    r21.toFixed(2) !== "0.82" ||
    r22.toFixed(2) !== "0.78" ||
    pt(2022) - pt(2021) !== 8_011 ||
    censusHigherEd(census.get(2022)!).partTime - censusHigherEd(census.get(2021)!).partTime !==
      7_447 ||
    contr25 !== 10_557
  )
    throw new Error("Figures quoted in the band's justification or the coverage have changed");

  // ---- Notes, measured from the files ----
  const total = (y: number) => totalOf(rows.filter((r) => r.year === y));
  const nb = (y: number, prefix: string) => sumWhere(rows, y, byPrefix(prefix));
  const [mdta, stadium, health] = NON_BUDGETED.map((n) => n.prefix);
  const b27 = books.get(2027)!;
  // Fiscal 2026: the file against the January 2026 books' working appropriation.
  const retire26 = nb(2026, RETIREMENT.prefix) - bookLine(b27, RETIREMENT.book).auth[1];
  const budgeted26 = r2(total(2026) - sumWhere(rows, 2026, nonBudgeted) - retire26);
  const working26 = b27.total.auth[1];
  const agencyIn = (y: number, code: string, less = (_r: MdRow) => false) =>
    sumWhere(rows, y, (r) => r.agencyCode === code && !less(r));
  const mdot26 = agencyIn(2026, "J00", byPrefix(mdta!));
  const mdotBook26 = bookLine(b27, "Department of Transportation").auth[1];
  const dbm26 = agencyIn(2026, "F10");
  const dbmBook26 = bookLine(b27, "Department of Budget and Management").auth[1];
  if (Math.abs(budgeted26 - working26) < 1)
    throw new Error("Fiscal 2026 now equals the working appropriation: reconsider holding it back");
  // Fiscal 2027: not the Governor's allowance in the same books.
  const leg27 = agencyIn(2027, "B75");
  const legBook27 = bookLine(b27, "Legislative Branch").auth[2];
  const comp27 = agencyIn(2027, "E00");
  const compBook27 = bookLine(b27, "Comptroller of Maryland").auth[2];
  if (leg27 === legBook27 && comp27 === compBook27)
    throw new Error("Fiscal 2027 now equals the allowance: the note needs rewording");
  // Local health departments' non-budgeted positions, and the cut the January 2026 books record.
  const lhCut = /^LOCAL HEALTH NON-BUDGETED\s+([\d,.]+)\s.*\(([\d,.]+)\)\s+([\d,.]+)\s*$/m.exec(
    bookText(raw.books.get(2026)!.path),
  );
  if (lhCut === null) throw new Error("no local health line in the fiscal 2026 book");
  const [lhFrom, lhAbolished, lhTo] = lhCut.slice(1).map((s) => s.replace(/,/g, ""));
  if (lhFrom !== "3568.53" || lhAbolished !== "949.47" || lhTo !== "2619.06")
    throw new Error("the fiscal 2026 book's local health figures have changed");
  const rounded = (y: number) => rows.filter((r) => r.year === y && hundredths(r.fte) % 100 !== 0);
  const detail = last.detail!;
  const jump = total(MD_FIRST_YEAR) - total(MD_FIRST_YEAR - 1);
  const added = NON_BUDGETED.reduce((s, n) => s + nb(MD_FIRST_YEAR, n.prefix), 0);

  const notes = [
    `The Department of Budget and Management's file gives a full-time-equivalent count of budgeted positions for every budget program from fiscal 2017 to 2027 (last updated ${words(updated)}). It has no names, people, job titles or pay of any kind, so this layer shows how many positions the State budgets and in which agencies and budget units; it can't show who holds them, how many are filled or what they pay. Census's survey below gives the State government's employees and March payroll.`,
    `What the count is: each year from fiscal 2020 to 2025 equals, in total, the authorized positions the Department's State Budget Highlights give for that year's actual, two years later (Appendix II, "Position Summary"), plus the positions the books list as non-budgeted, paid from agencies' own funds: the Maryland Transportation Authority (${f(nb(MD_LAST_YEAR, mdta!))} in fiscal ${MD_LAST_YEAR}), the Maryland Stadium Authority (${f(nb(MD_LAST_YEAR, stadium!))}), local health departments (${f(nb(MD_LAST_YEAR, health!))}) and the State Retirement Agency, whose budgeted and non-budgeted positions the file counts together. Without those four, the file equals the books' authorized positions to within one position every year (${cross.map((x) => `${f(x.ours)} in fiscal ${x.year}`).join(", ")}). ${Object.entries(
      BOOK_ONLY,
    )
      .flatMap(([y, xs]) =>
        xs.map(
          (x) =>
            `In fiscal ${y} the books also list the ${x.book}'s ${x.positions} positions, which the file lists only from fiscal ${Math.min(...rows.filter((r) => r.agencyCode === x.code).map((r) => r.year))}.`,
        ),
      )
      .join(" ")}`,
    `The file's description says fiscal 2017 to 2024 are actual, 2025 working and 2026 the Governor's allowance; it hasn't been updated since the file gained fiscal 2027, and the books show fiscal 2025 to be the actual. Held back: fiscal 2017 to 2019, which have none of the non-budgeted positions (the total rises by ${f(jump)} from fiscal 2019 to 2020, ${f(added)} of them the non-budgeted positions that first appear in 2020); fiscal 2026, a working budget rather than an actual count, whose budgeted positions (${f2(budgeted26)}) differ from the working appropriation in the January 2026 books (${f(working26)}), with ${f2(Math.abs(mdot26 - mdotBook26))} ${mdot26 < mdotBook26 ? "fewer" : "more"} at the Department of Transportation and ${f2(Math.abs(dbm26 - dbmBook26))} ${dbm26 < dbmBook26 ? "fewer" : "more"} at Budget and Management, for reasons the State doesn't give; and fiscal 2027, the budget for the year now under way (July 1, 2026 to June 30, 2027), which is not the Governor's allowance either (the Legislative Branch ${f(leg27)} against ${f(legBook27)}, the Comptroller ${f(comp27)} against ${f(compBook27)}). The next books will give fiscal 2026's actual.`,
    `Positions are full-time equivalents with up to two decimals (${rounded(MD_LAST_YEAR).length} of ${rows.filter((r) => r.year === MD_LAST_YEAR).length} programs in fiscal ${MD_LAST_YEAR} have a fraction). The site rounds them to whole positions by largest remainders: the year's total, rounded, is shared among the agencies and each agency's among its budget units, so the year equals the State's own total rounded (${f(last.headcount)} for ${f2(total(MD_LAST_YEAR))} in fiscal ${MD_LAST_YEAR}) and every agency and unit is within one position of its own total.`,
    `Local health departments' non-budgeted positions are ${[2020, 2021, 2022, 2023, 2024, 2025].map((y) => `${f(nb(y, health!))} in fiscal ${y}`).join(", ")} in the file. The January 2026 budget books abolish 949.47 of them from fiscal 2026 (3,568.53 to 2,619.06); the State doesn't say why the file's fiscal 2024 and 2025 figures are already near the lower number. They are shown as the file gives them.`,
    `Census counts people, the file positions. Outside higher education the file's budgeted positions are ${outsideLo.toFixed(2)} to ${outsideHi.toFixed(2)} times Census's state government employees from 2020 to 2025 (${ratios.map((x) => `${x.outside.toFixed(2)} in ${x.year}`).join(", ")}); the budget's positions include vacancies and leave out its ${f(contr25)} contractual full-time equivalents (fiscal ${MD_LAST_YEAR}), while Census counts every part-time employee as one. In higher education, Census's ${f(he25.people)} people in March ${MD_LAST_YEAR} (${f(he25.partTime)} part-time) compare with ${f(heOurs25)} budgeted positions at ${HIGHER_ED.words}.`,
    `The largest agencies by budgeted positions in fiscal ${MD_LAST_YEAR}: ${detail.agencies
      .slice(0, 6)
      .map((x) => `${x.name} (${f(x.n)})`)
      .join(
        ", ",
      )}. Budget units are the units of the State budget (a university campus, a hospital center, an administration); agency and unit names are the latest the file gives for each code.`,
  ];

  const file = assemblePayroll(
    {
      placeId: MD.placeId,
      name: MD.name,
      kind: "state",
      publisher: MD.publisher,
      yearBasis: BASIS,
      definitions: MD_DEFINITIONS,
      coverage: MD_COVERAGE,
      gaps: MD_GAPS,
      aspepBand: MD_ASPEP_BAND,
      // Budgeted positions, not people: no pay, job titles, full- or part-time field or appointment
      // type. The State doesn't say on which day a year's positions are counted. The budget unit is
      // the division level; there is no job level.
      fields: {
        schedule: { kind: "none" },
        temporary: false,
        headcount: { kind: "date", stated: false },
        jobs: false,
      },
      labels: MD_LABELS,
      notes,
    },
    results,
    (y) => ({
      headcount: {
        sourceId: MD.positionsSourceId,
        query: `State of Maryland Full Time Equivalents (opendata.maryland.gov dataset ${MD.dataset}), SoQL: ${rowsQuery}; the count column summed over fiscal_year = ${y.period.year} (${f2(total(y.period.year))} full-time equivalents in ${rows.filter((r) => r.year === y.period.year).length} programs), each program rounded to whole positions`,
      },
      wages: {
        sourceId: MD.metaSourceId,
        query: "The file has no pay column: no wages are read",
      },
    }),
    reconciliation,
  );

  const T = "Maryland Department of Budget and Management, State of Maryland Full Time Equivalents";
  const src = (
    id: string,
    name: string,
    dataset: string,
    c: { entry: { url: string; retrieved: string; sha256: string } },
    coversYear: number,
    terms: string,
  ): Source => ({
    id,
    name,
    dataset,
    url: c.entry.url,
    coversYear,
    retrieved: c.entry.retrieved,
    sha256: c.entry.sha256,
    terms,
  });
  const sources: Source[] = [
    src(
      MD.positionsSourceId,
      T,
      `Every budget program's full-time-equivalent positions, fiscal 2017 to 2027 (dataset ${MD.dataset}, ${MD.page}); fiscal ${MD_FIRST_YEAR} to ${MD_LAST_YEAR} are shown`,
      raw.rows,
      MD_LAST_YEAR,
      MD_TERMS,
    ),
    src(
      MD.totalsSourceId,
      T,
      `Programs and full-time equivalents by fiscal year, summed on the State's server (SoQL: ${totalsQuery}), which the rows add up to`,
      raw.totals,
      MD_LAST_YEAR,
      MD_TERMS,
    ),
    src(
      MD.metaSourceId,
      T,
      `The dataset's metadata: its description ("specific to funding for FTE salaries"), license (Public Domain), attribution and last update (${words(updated)})`,
      raw.meta,
      MD_LAST_YEAR,
      MD_TERMS,
    ),
    ...MD_BOOKS.map((b) =>
      src(
        MD.highlightsSourceId(b.book),
        `Maryland Department of Budget and Management, Maryland State Budget Highlights, fiscal ${b.book}`,
        `Appendix II, "Position Summary: Full-Time Equivalent Positions": authorized and contractual positions by agency for fiscal ${b.actual} (actual) to ${b.book} (allowance), for the cross-check${b.book === 2026 ? "; and Personnel Detail Table 1's local health non-budgeted positions" : ""}`,
        raw.books.get(b.book)!,
        b.actual,
        DBM_TERMS,
      ),
    ),
  ];

  for (const r of file.reconciliation.filter((c) => c.check !== "tree_sum"))
    console.log(`${r.check} ${r.year}: ${r.ratio ?? ""} (${r.ours} / ${r.theirs}) ${r.status}`);
  for (const x of ratios)
    console.log(`${x.year}: outside higher education ${x.outside.toFixed(3)}`);
  for (const n of notes) console.log(`NOTE: ${n}`);
  await writePayroll(o.repoRoot, MD.code, file, sources);
  const fails = file.reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/payroll/${MD.placeId}.json: ${file.years.length} years, ${file.latest.agencies.length} agencies; ${file.reconciliation.length} checks, ${fails.length} failed`,
  );
}

if (process.argv[1]?.endsWith("run.ts"))
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
