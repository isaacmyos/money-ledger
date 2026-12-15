// District of Columbia payroll: npx tsx pipeline/payroll/dc/run.ts [--offline]
// Reads DCHR's DC Public Employee Salary table (config.ts), one quarterly list as last updated,
// counted on the District's server by every column but the names, and writes data/payroll/11.json
// and data/sources/payroll-dc.json. --offline builds from the cached files only and rewrites
// nothing when nothing changed.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import { validateWorkforceFile } from "../../../schema/workforce.ts";
import { aggregateYear, yearPeriod } from "../lib/aggregate.ts";
import { assemblePayroll, writePayroll } from "../lib/assemble.ts";
import { payrollRunOptions, writeManifest } from "../lib/fetch.ts";
import { treeSumCheck } from "../lib/reconcile.ts";
import {
  countsByUrl,
  DC,
  DC_AGENCY_ALIASES,
  DC_ASPEP_BAND,
  DC_BASIS,
  DC_COVERAGE,
  DC_DEFINITIONS,
  DC_GAPS,
  DC_ROSTER,
  DC_TERMS,
  GROUP_FIELDS,
} from "./config.ts";
import { fetchDc, readAnswer, readCount, readCountsBy, type DcRaw } from "./fetch.ts";
import {
  appointmentKind,
  dcPositions,
  DC_YEARLY_MIN,
  rateForm,
  readDcGroups,
  type DcGroup,
  type RateForm,
} from "./read.ts";

const f = (n: number) => n.toLocaleString("en-US");
const usd = (cents: number) =>
  `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
const ratio4 = (a: number, b: number) => Math.round((a / b) * 10_000) / 10_000;
const pct = (a: number, b: number) => Math.round((a / b) * 100);
const listWords = (xs: readonly string[]) =>
  xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;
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

/** DCHR's search tool's own "Last Updated MM/DD/YYYY", as an ISO date. */
export function dchrUpdated(path: string): string {
  const html = readFileSync(path, "utf8");
  const m = /Last Updated (\d{2})\/(\d{2})\/(\d{4})/.exec(html);
  if (m === null) throw new Error(`${path}: no "Last Updated" date`);
  return `${m[3]}-${m[1]}-${m[2]}`;
}

/** DCHR's page still says the list is updated quarterly. */
export function dchrQuarterly(path: string): boolean {
  return /Public Body Employee Information is updated quarterly/.test(readFileSync(path, "utf8"));
}

/** The District's agency list: acronym -> name, budget code -> name (unique ones only). */
export function agencyList(path: string): {
  byAcronym: Map<string, string>;
  byBudgetCode: Map<string, string>;
} {
  const rows = readAnswer(path).features.map((x) => x.attributes);
  const pick = (key: string) => {
    const seen = new Map<string, string[]>();
    for (const r of rows) {
      const k = typeof r[key] === "string" ? (r[key] as string).trim().toUpperCase() : "";
      const name = typeof r.AGENCY_DISPLAY_NAME === "string" ? r.AGENCY_DISPLAY_NAME.trim() : "";
      if (k === "" || k === "-" || name === "") continue;
      seen.set(k, [...(seen.get(k) ?? []), name]);
    }
    return new Map([...seen].filter(([, v]) => new Set(v).size === 1).map(([k, v]) => [k, v[0]!]));
  };
  return { byAcronym: pick("ACRONYM"), byBudgetCode: pick("BUDGETCODE") };
}

/** Each agency code in the table to its name, and the codes the list doesn't have. */
export function agencyNames(
  codes: readonly string[],
  list: ReturnType<typeof agencyList>,
): { names: Map<string, string>; unmatched: string[] } {
  const names = new Map<string, string>();
  const unmatched: string[] = [];
  for (const code of codes) {
    const alias = DC_AGENCY_ALIASES[code];
    const name =
      alias?.acronym !== undefined
        ? list.byAcronym.get(alias.acronym)
        : alias?.budgetCode !== undefined
          ? list.byBudgetCode.get(alias.budgetCode)
          : list.byAcronym.get(code.toUpperCase());
    if (alias !== undefined && name === undefined)
      throw new Error(
        `${code}: the agency list no longer has ${alias.acronym ?? alias.budgetCode}`,
      );
    if (name === undefined) unmatched.push(code);
    names.set(code, name ?? code);
  }
  return { names, unmatched: unmatched.sort() };
}

interface CensusYear {
  year: number;
  employees: number;
  partTime: number;
  marchPayroll: number;
  transit: number;
  water: number;
  k12: number;
  higherEd: number;
  sourceId: string;
}

/**
 * Census's District government by year. Census files the District as a state with no state
 * government of its own: every figure is under state and local government (data/workforce/11.json,
 * where the state-government records are "not applicable"), which is the District's one
 * government.
 */
export function censusDistrict(repoRoot: string): Map<number, CensusYear> {
  const path = join(repoRoot, "data", "workforce", `${DC.placeId}.json`);
  const file = validateWorkforceFile(JSON.parse(readFileSync(path, "utf8")), path);
  const out = new Map<number, CensusYear>();
  for (const r of file.records) {
    if (r.scope === "state_government" && r.totals.totalEmployees.kind !== "not_applicable")
      throw new Error("Census now files a state government for the District: revisit the scope");
    if (r.scope !== "state_and_local") continue;
    const e = r.totals.totalEmployees;
    const pt = r.totals.partTimeEmployees;
    const p = r.totals.totalMarchPayroll;
    if (e.kind !== "value" || p.kind !== "value" || pt.kind !== "value") continue;
    if (r.byFunction.kind !== "value") continue;
    const L = r.byFunction.lines;
    const g = (k: keyof typeof L) => L[k].ft + L[k].pt;
    out.set(r.year, {
      year: r.year,
      employees: e.amount,
      partTime: pt.amount,
      marchPayroll: p.amount,
      transit: g("transit"),
      water: g("water_supply") + g("sewerage"),
      k12: g("k12_instruction") + g("k12_other"),
      higherEd: g("higher_education_instruction") + g("higher_education_other"),
      sourceId: r.receipts.totals.sourceId,
    });
  }
  return out;
}

function sum(groups: readonly DcGroup[], pred: (g: DcGroup) => boolean): number {
  return groups.reduce((s, g) => s + (pred(g) ? g.n : 0), 0);
}

async function main(): Promise<void> {
  const o = payrollRunOptions(DC.code);
  const raw: DcRaw = await fetchDc(o);
  writeManifest(o, DC.code);

  // The list's date: DCHR's own last update, read off its search tool; quarterly, by its page.
  const updated = dchrUpdated(raw.dchrTool.path);
  if (updated !== DC_ROSTER.updated) throw new Error(`DCHR's list was updated ${updated}`);
  if (!dchrQuarterly(raw.dchrPage.path)) throw new Error("DCHR no longer says quarterly");
  const year = Number(updated.slice(0, 4));

  const groups = readDcGroups(raw.groups.map((g) => g.file.path));
  const count = readCount(raw.count.path);
  const rows = groups.reduce((s, g) => s + g.n, 0);
  if (rows !== count) throw new Error(`${rows} rows counted, the table has ${count}`);
  // Every agency's and every appointment type's rows equal the server's own counts.
  const same = (
    field: "DESCRSHORT" | "GVT_TYPE_OF_APPT",
    path: string,
    key: (g: DcGroup) => string,
  ) => {
    const server = readCountsBy(path, field);
    const ours = new Map<string, number>();
    for (const g of groups) ours.set(key(g), (ours.get(key(g)) ?? 0) + g.n);
    if (ours.size !== server.size || [...server].some(([k, n]) => ours.get(k) !== n))
      throw new Error(`Rows by ${field} differ from the server's counts`);
  };
  same("DESCRSHORT", raw.byAgency.path, (g) => g.agency);
  same("GVT_TYPE_OF_APPT", raw.byAppointment.path, (g) => g.appointment);
  const latestHire = groups
    .map((g) => g.hired)
    .sort()
    .at(-1)!;
  if (latestHire > updated) throw new Error(`A hire date (${latestHire}) after the list's update`);

  const kinds = { regular: 0, term: 0, temporary: 0, acting: 0 };
  for (const g of groups) kinds[appointmentKind(g.appointment, g.agency)] += g.n;
  const form = (k: RateForm) => groups.filter((g) => rateForm(g) === k);
  const yearly = form("yearly");
  const hourly = form("hourly");
  const course = form("course");
  const zero = sum(form("none"), () => true);
  const maxHourly = Math.max(...hourly.map((g) => g.rateCents));
  const minYearly = Math.min(...yearly.map((g) => g.rateCents));
  const nYearly = sum(yearly, () => true);
  const nHourly = sum(hourly, () => true);
  const nCourse = sum(course, () => true);
  const tempHourly = sum(
    [...hourly, ...course],
    (g) => appointmentKind(g.appointment, g.agency) === "temporary",
  );

  const list = agencyList(raw.agencyTable.path);
  const codes = [...new Set(groups.map((g) => g.agency))].sort();
  const { names, unmatched } = agencyNames(codes, list);

  const period = yearPeriod(DC_BASIS, year);
  const positions = dcPositions(groups, names);
  const y = aggregateYear({
    period,
    // The day DCHR last updated the list, which the pages print as the roster's date ("last
    // updated") and from which years of service count.
    headcountDate: updated,
    positions,
    // No wages paid in the table: no earnings rows.
    earnings: [],
    dedupe: "sum",
    detail: true,
  });

  // Census: the latest survey (March 2025), the District's one government.
  const census = censusDistrict(o.repoRoot);
  const cy = Math.max(...census.keys());
  const c = census.get(cy)!;
  const own = c.employees - c.transit - c.water;
  const dcps = sum(groups, (g) => g.agency === "DCPS");
  const dcpsRegular = sum(
    groups,
    (g) => g.agency === "DCPS" && appointmentKind(g.appointment, g.agency) === "regular",
  );
  const udc = sum(groups, (g) => g.agency === "UDC");
  const rest = sum(
    groups,
    (g) =>
      g.agency !== "DCPS" &&
      g.agency !== "UDC" &&
      appointmentKind(g.appointment, g.agency) !== "temporary",
  );
  const restCensus = own - c.k12 - c.higherEd;
  const notTemporary = y.headcount - kinds.temporary;
  const r = ratio4(y.headcount, c.employees);
  const ok = r >= DC_ASPEP_BAND.min && r <= DC_ASPEP_BAND.max;
  console.log(
    `${year}: ${f(count)} rows in ${f(groups.length)} groups from ${raw.groups.length} answers (${raw.splits} split), updated ${updated}, latest hire ${latestHire}; ${f(nYearly)} yearly rates (lowest ${usd(minYearly)}), ${f(nHourly)} hourly (highest ${usd(maxHourly)}), ${f(nCourse)} by the course (${f(tempHourly)} of these two temporary), ${f(zero)} at zero; appointments ${JSON.stringify(kinds)}`,
  );
  console.log(
    `Census March ${cy}: ${f(c.employees)} (transit ${f(c.transit)}, water and sewerage ${f(c.water)}, without them ${f(own)}; K-12 ${f(c.k12)}, higher education ${f(c.higherEd)}). Ratio ${r}; ${ratio4(y.headcount, own)} without transit and water; not temporary ${f(notTemporary)} = ${ratio4(notTemporary, own)}; DCPS ${f(dcps)} (regular ${f(dcpsRegular)}, ${ratio4(dcpsRegular, c.k12)} of K-12); UDC ${f(udc)}; the rest, not temporary, ${f(rest)} = ${ratio4(rest, restCensus)} of ${f(restCensus)}`,
  );
  console.log(`Unmatched agency codes: ${unmatched.join(", ")}`);
  // The figures quoted in DC_ASPEP_BAND.justification and the notes still hold.
  const quoted = DC_ASPEP_BAND.quoted;
  const now = {
    year: cy,
    census: c.employees,
    transit: c.transit,
    water: c.water,
    own,
    k12: c.k12,
    temporary: kinds.temporary,
    term: kinds.term,
    dcpsRegular,
    rest,
    restCensus,
  };
  if (JSON.stringify(now) !== JSON.stringify(quoted))
    throw new Error(`The band's quoted figures have changed: ${JSON.stringify(now)}`);

  const reconciliation: PayrollReconciliation[] = [
    treeSumCheck(y, DC.groupsSourceId),
    {
      check: "aspep_headcount",
      year,
      ours: y.headcount,
      theirs: c.employees,
      ratio: r,
      status: ok ? "explained" : "fail",
      note: `Ratio ${r.toFixed(2)} (${ok ? "within" : "outside"} the expected ${DC_ASPEP_BAND.min}–${DC_ASPEP_BAND.max}): ${f(y.headcount)} employees on DCHR's list, updated quarterly, against Census's ${f(c.employees)} employees of the District government in March ${cy}, its latest survey (Census files the District as a state with no separate state government, so its count is under state and local government). ${DC_ASPEP_BAND.justification}`,
      sourceId: c.sourceId,
    },
  ];

  const notes = [
    `DCHR's list is one roster that it updates each quarter; its search tool says it was last updated ${words(updated)}, and this table, which the item says holds the same information, was read on ${words(raw.groups[0]!.file.entry.retrieved)}. The table gives no date of its own, and its latest hire date is ${words(latestHire)}, the end of the District's fiscal 2026. The table keeps no earlier lists, so the site has one count and no series from year to year; DCHR's older quarterly lists, through ${words("2021-12-31")}, are posted only as PDF documents, which the site doesn't read.`,
    `In March ${cy} Census counted ${f(c.employees)} employees of the District government, ${f(c.transit)} of them in transit and ${f(c.water)} in water supply and sewerage: Census counts the Washington Metropolitan Area Transit Authority and DC Water in the District's government, and neither is among the table's agencies. Without them Census counted ${f(own)}; the table's ${f(y.headcount)} employees are ${pct(y.headcount, c.employees)} percent of Census's whole count and ${pct(y.headcount, own)} percent of it without them.`,
    `DC Public Schools is in the table: ${f(dcps)} employees (${f(dcpsRegular)} in regular appointments), against Census's ${f(c.k12)} in elementary and secondary education in March ${cy}. The University of the District of Columbia has ${f(udc)}, most of them adjunct faculty and student workers in temporary appointments, against Census's ${f(c.higherEd)} in higher education.`,
    `${f(kinds.temporary)} employees hold temporary appointments and ${f(kinds.term)} term appointments; both count as temporary here. The temporary ones are mostly substitute teachers, summer-school and afterschool staff, adjunct faculty, student workers, seasonal recreation staff and election workers, ${f(tempHourly)} of them paid by the hour or the course. ${f(kinds.acting)} acting appointments count as regular.`,
    `Compensation is a yearly rate for ${f(nYearly)} employees, an hourly rate for ${f(nHourly)} and, for ${f(nCourse)} of the University's adjunct faculty, a rate by the course or credit hour; ${zero === 1 ? "one row has" : `${f(zero)} rows have`} a rate of zero. Other rates under ${usd(DC_YEARLY_MIN * 100)} are read as hourly (the highest is ${usd(maxHourly)}, faculty paid by the class hour), and the rest as yearly (the lowest is ${usd(minYearly)}). The table has no full- or part-time field, so the rate's form stands in: the salary figures are the yearly rates, part-time ones included, and hourly and per-course rates aren't made yearly.`,
    `The table has no employee key and no names here: each of its ${f(count)} rows is one employee's appointment, counted on the District's server by every column but the names (${f(groups.length)} groups of identical rows, in ${f(raw.groups.length)} answers), so each row is counted as one employee, and someone with two appointments is counted twice.`,
    `The table writes agencies as codes; their names are from the District's own list of its agencies${unmatched.length === 0 ? "" : `, and ${listWords(unmatched)}, which the list doesn't have, keep the table's codes`}. Position titles are as the table writes them, cut at 30 characters, so one title written two ways counts as two.`,
  ];

  const file = assemblePayroll(
    {
      placeId: DC.placeId,
      name: DC.name,
      kind: "state",
      publisher: DC.publisher,
      yearBasis: DC_BASIS,
      definitions: DC_DEFINITIONS,
      coverage: DC_COVERAGE,
      gaps: DC_GAPS,
      aspepBand: {
        min: DC_ASPEP_BAND.min,
        max: DC_ASPEP_BAND.max,
        justification: DC_ASPEP_BAND.justification,
      },
      // Agencies and titles only: the table has no level between them.
      fields: {
        schedule: {
          kind: "proxy",
          from: "the pay rate's form (yearly, or by the hour or the course), not a full- or part-time field",
          labels: {
            fullTime: "Paid a yearly rate",
            partTime: null,
            other: "Paid by the hour or the course",
          },
        },
        headcount: { kind: "roster", cadence: DC_ROSTER.cadence, updated: "stated" },
      },
      notes,
    },
    [y],
    () => ({
      headcount: {
        sourceId: DC.groupsSourceId,
        query: `DC Public Employee Salary, every row (${f(count)}) counted by ${GROUP_FIELDS.join(", ")} (outStatistics), one agency at a time and, where an answer reached ${f(DC.maxRecords)} groups, one span of hire dates at a time; each row counted as one employee`,
      },
      wages: {
        sourceId: DC.groupsSourceId,
        query:
          "The table has no wages paid (no regular, overtime or other pay column); only COMPRATE, each appointment's yearly or hourly rate",
      },
    }),
    reconciliation,
  );

  const NAME = "DC Department of Human Resources, DC Public Employee Salary";
  const sources: Source[] = [
    {
      id: DC.itemSourceId,
      name: NAME,
      dataset: "The dataset's ArcGIS item on Open Data DC: its description and license",
      url: raw.item.entry.url,
      coversYear: year,
      retrieved: raw.item.entry.retrieved,
      sha256: raw.item.entry.sha256,
      terms: DC_TERMS,
    },
    {
      id: DC.dchrSourceId,
      name: "DC Department of Human Resources, Public Employee Salary Information",
      dataset: `DCHR's page for the data ("Public Body Employee Information is updated quarterly"; this is its address) and its search tool's page (${DC.dchrTool}), which says when the list was last updated; the pages only, no search`,
      url: raw.dchrPage.entry.url,
      coversYear: year,
      retrieved: raw.dchrTool.entry.retrieved,
      sha256: raw.dchrPage.entry.sha256,
      terms: DC_TERMS,
    },
    {
      id: DC.groupsSourceId,
      name: NAME,
      dataset: `Every row of the table counted on the District's server by ${GROUP_FIELDS.join(", ")} (outStatistics; no name requested or returned), one agency at a time and, where an answer reached the service's ${f(DC.maxRecords)}-record limit, one span of hire dates at a time: ${f(raw.groups.length)} answers (this is the first one's address). data/raw-manifests/payroll-dc.json lists each answer's SHA-256.`,
      url: raw.groups[0]!.file.entry.url,
      coversYear: year,
      retrieved: raw.groups
        .map((g) => g.file.entry.retrieved)
        .sort()
        .at(-1)!,
      sha256: null,
      terms: DC_TERMS,
    },
    {
      id: DC.countsSourceId,
      name: NAME,
      dataset:
        "The table's row count and its rows by agency and by type of appointment, counted on the District's server (this is the count by agency's address), which the grouped answers equal",
      url: countsByUrl("DESCRSHORT"),
      coversYear: year,
      retrieved: raw.byAgency.entry.retrieved,
      sha256: raw.byAgency.entry.sha256,
      terms: DC_TERMS,
    },
    {
      id: DC.agenciesSourceId,
      name: "District of Columbia, District Government Agencies",
      dataset:
        "The District's list of its agencies (acronym, name, budget code), from which the table's agency codes are named",
      url: raw.agencyTable.entry.url,
      coversYear: year,
      retrieved: raw.agencyTable.entry.retrieved,
      sha256: raw.agencyTable.entry.sha256,
      terms: DC_TERMS,
    },
  ];

  for (const x of file.reconciliation.filter((q) => q.check.startsWith("aspep")))
    console.log(`${x.check} ${x.year}: ${x.ratio} (${f(x.ours)} / ${f(x.theirs)})`);
  for (const n of notes) console.log(`NOTE: ${n}`);
  await writePayroll(o.repoRoot, DC.code, file, sources);
  const fails = file.reconciliation.filter((x) => x.status === "fail");
  console.log(
    `Wrote data/payroll/${DC.placeId}.json: ${file.years.length} year, ${file.latest.agencies.length} agencies, ${file.latest.jobs.length} job titles (${file.latest.otherJobs?.groups ?? 0} folded, ${file.latest.otherJobs?.n ?? 0} people); median yearly rate ${file.years[0]!.fullTimeSalary?.median}; average tenure ${file.latest.place.averageTenure}; ${file.reconciliation.length} checks, ${fails.length} failed`,
  );
}

if (process.argv[1]?.endsWith("run.ts"))
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
