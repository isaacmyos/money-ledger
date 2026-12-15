// The payroll layer of the Workforce tab, where a place publishes its own payroll file
// (data/payroll/<id>.json, schema/payroll.ts): modeled on the Minnesota site's "Meet the state
// workforce". Key figures, the whole workforce with its hire-year and salary histograms and
// schedule, the trend, agencies to drill into (agency → division → job title, each a page of its
// own), overtime leaders, job titles, the year-by-year table, how the file compares with Census,
// and what the files can't show. Census's survey follows on the same tab as the layer that
// compares places.
//
// Privacy: the file holds aggregates only, and groups under three people are already folded into
// "Other" by the pipeline; nothing here can name a person.
import {
  MIN_DIVISION,
  SALARY_BIN_LABELS,
  TENURE_BIN_LABELS,
  type PayrollAgency,
  type PayrollDivision,
  type PayrollFile,
  type PayrollFolded,
  type PayrollGroup,
  type PayrollJobTitle,
  type PayrollLeaf,
  type PayrollYear,
} from "../../schema/payroll.ts";
import type { Amount } from "../../schema/types.ts";
import {
  barRows,
  card,
  grid,
  histogram,
  kpis,
  mixBar,
  note,
  nstats,
  pageHead,
  stack,
  type BarRow,
  type Kpi,
} from "../ui/components/kit.ts";
import { trendChart } from "../ui/components/trend-chart.ts";
import { figure } from "../ui/figure.ts";
import { compare, count, date, money, percent, show, type Display } from "../ui/format.ts";
import { esc } from "../ui/html.ts";
import { noteHtml } from "../ui/words.ts";
import { extraData } from "./extras-data.ts";
import { gapFor } from "./gap-tabs.ts";
import { trendPair } from "./inflation.ts";
import type { Context } from "./place.ts";
import { chips, sourceChip, sourceRows } from "./receipts.ts";
import { scopeBase } from "./tabs.ts";

/** Divisions this big or bigger get a page of their own. */
export const DIVISION_PAGE_MIN = 25;

const v = (amount: number): Amount => ({ kind: "value", amount });

/** Whole dollars, exactly: salaries read as "$85,796", not "$85.8K". */
function dollars(n: number): Display {
  const t = money(n, { style: "exact" });
  return { kind: "value", text: t, exact: t, spoken: t };
}

const fiscal = (y: number) => `fiscal ${y}`;

// ---------- Paths ----------

export function payrollBase(c: Pick<Context, "file" | "scope">): string {
  return `/${scopeBase(c.file, c.scope)}/workforce`;
}
const agencyHref = (c: Context, a: { id: string }) => `${payrollBase(c)}/agency/${a.id}/`;
const divisionHref = (c: Context, a: { id: string }, d: { id: string }) =>
  `${payrollBase(c)}/agency/${a.id}/${d.id}/`;
const jobHref = (c: Context, j: { id: string }) => `${payrollBase(c)}/job/${j.id}/`;
const jobsHref = (c: Context) => `${payrollBase(c)}/jobs/`;

// ---------- Receipts ----------

function headRows(c: Context, y: PayrollYear): string | undefined {
  return sourceRows(c.data, y.receipts.headcount.sourceId, [], y.receipts.headcount.query);
}
function wageRows(c: Context, y: PayrollYear): string | undefined {
  return sourceRows(c.data, y.receipts.wages.sourceId, [], y.receipts.wages.query);
}
function sourceChips(c: Context, y: PayrollYear): string {
  return chips(
    sourceChip(
      c.data,
      y.receipts.headcount.sourceId,
      `Employees, ${fiscal(y.year)}`,
      [],
      y.receipts.headcount.query,
      "employees",
    ),
    sourceChip(
      c.data,
      y.receipts.wages.sourceId,
      `Wages, ${fiscal(y.year)}`,
      [],
      y.receipts.wages.query,
      "wages",
    ),
  );
}

// ---------- The org card: one group with its histograms ----------

function scheduleMix(g: PayrollGroup, idWords: string): string {
  const s = g.schedule;
  const total = s.fullTime + s.partTime + s.other;
  if (total === 0) return "";
  const share = (n: number) => percent(n / total);
  const bar = mixBar(
    [
      { label: "Full-time", value: esc(share(s.fullTime)), amount: s.fullTime },
      { label: "Part-time", value: esc(share(s.partTime)), amount: s.partTime },
      { label: "Intermittent and other", value: esc(share(s.other)), amount: s.other },
    ],
    `${count(s.fullTime)} full-time, ${count(s.partTime)} part-time and ${count(s.other)} intermittent or other employees${idWords}`,
  );
  return `<div class="pr-mix"><h4 class="hist-title">Schedule</h4>${bar}<p class="cap">${esc(percent(g.n > 0 ? g.temporary / g.n : 0))} are in temporary, seasonal or limited-term appointments.</p></div>`;
}

function groupCharts(g: PayrollGroup, id: string, who: string): string {
  const ten = histogram(
    `${id}-tenure`,
    "Years since hire",
    g.tenureHist.map((n, i) => ({
      label: `${TENURE_BIN_LABELS[i]} ${i === 0 ? "year" : "years"}`,
      amount: n,
      text: `${count(n)} employees`,
    })),
    g.averageTenure === null
      ? "No hire dates."
      : `The average employee was hired <b>${esc(String(g.averageTenure))} years</b> ago.`,
    ["Years since hire", "Employees"],
  );
  const sal = histogram(
    `${id}-salary`,
    "Full-time salary",
    g.salaryHist.map((n, i) => ({
      label: SALARY_BIN_LABELS[i] ?? "",
      amount: n,
      text: `${count(n)} full-time positions`,
    })),
    g.salary === null
      ? "No full-time positions."
      : `The average full-time salary is <b>${esc(money(g.salary.average, { style: "exact" }))}</b> a year.`,
    ["Full-time salary from", "Positions"],
  );
  return `<div class="pr-charts">${ten}${sal}${scheduleMix(g, who)}</div>`;
}

interface OrgCardProps {
  id: string;
  title: string;
  group: PayrollGroup;
  /** The figures across the top. */
  stats: { label: string; display: Display; exactLabel: string; receipt?: string | undefined }[];
  cap?: string;
  foot?: string;
  control?: string;
}

function orgCard(p: OrgCardProps): string {
  const stats = nstats(
    p.stats.map((s) => ({
      label: s.label,
      value: figure({ display: s.display, label: s.exactLabel, size: "large", receipt: s.receipt }),
    })),
  );
  return card({
    id: p.id,
    title: p.title,
    cap: p.cap,
    control: p.control,
    className: "pr-org",
    body: `${stats}${groupCharts(p.group, p.id, ` in ${p.title}`)}`,
    foot: p.foot,
  });
}

/** The standard four figures for an agency, division or job title. */
function groupStats(
  c: Context,
  y: PayrollYear,
  g: PayrollGroup,
  titles: number | null,
): OrgCardProps["stats"] {
  const on = date(y.headcountDate);
  return [
    {
      label: `Employees on ${on}`,
      display: show(v(g.n), "count"),
      exactLabel: `Employees of ${g.name}, ${on}`,
      receipt: headRows(c, y),
    },
    {
      label: `Paid to them in ${fiscal(y.year)}`,
      display: show(v(g.wages)),
      exactLabel: `Wages paid in ${fiscal(y.year)} to the people on the payroll on ${on}`,
      receipt: wageRows(c, y),
    },
    titles === null
      ? {
          label: "Overtime",
          display: show(v(g.overtime)),
          exactLabel: `Overtime paid in ${fiscal(y.year)}`,
          receipt: wageRows(c, y),
        }
      : {
          label: "Job titles",
          display: show(v(titles), "count"),
          exactLabel: "Job titles",
        },
    {
      label: "Median full-time salary",
      display: g.salary === null ? { kind: "not_applicable" } : dollars(g.salary.median),
      exactLabel: `Median full-time salary, ${on}`,
      receipt: headRows(c, y),
    },
  ];
}

const titlesOf = (jobs: readonly unknown[], other: PayrollFolded | null) =>
  jobs.length + (other?.groups ?? 0);

// ---------- Rows ----------

function foldedLine(f: PayrollFolded | null, noun: string): string {
  if (f === null) return "";
  return `<p class="cap">Plus ${esc(count(f.groups))} ${esc(noun)} with fewer than ${f.under} people each (${esc(count(f.n))} employees, ${esc(money(f.wages))} in wages), counted together and not listed by name.</p>`;
}

function leafRows(
  c: Context,
  leaves: readonly PayrollLeaf[],
  linkable: ReadonlySet<string>,
  limit: number,
): string {
  const max = Math.max(1, ...leaves.map((l) => l.n));
  return barRows(
    leaves.map((l): BarRow => ({
      name: esc(l.name),
      small: `${l.salary === null ? "No full-time positions" : `Median salary ${esc(money(l.salary.median, { style: "exact" }))}`} · ${esc(money(l.wages))} in wages`,
      display: show(v(l.n), "count"),
      exactLabel: `Employees, ${l.name}`,
      bar: l.n / max,
      href: linkable.has(l.id) ? jobHref(c, l) : undefined,
    })),
    "pr-rows",
    { rows: limit, noun: "job titles" },
  );
}

// ---------- Key figures ----------

function keyFigures(c: Context, p: PayrollFile): string {
  const y = p.years.at(-1)!;
  const prev = p.years.at(-2);
  const than = prev === undefined ? "" : fiscal(prev.year);
  const chg = (a: number, b: number | undefined) =>
    prev === undefined || b === undefined ? null : compare(a, b, than);
  const share = y.wages.total > 0 ? y.wages.overtime / y.wages.total : 0;
  const prevShare =
    prev === undefined || prev.wages.total === 0 ? null : prev.wages.overtime / prev.wages.total;
  const tiles: Kpi[] = [
    {
      display: show(v(y.headcount), "count"),
      label: `Employees on ${date(y.headcountDate)}`,
      exactLabel: `Employees, ${date(y.headcountDate)}`,
      receipt: headRows(c, y),
      change: chg(y.headcount, prev?.headcount),
      accent: true,
    },
    {
      display:
        y.fullTimeSalary === null ? { kind: "not_reported" } : dollars(y.fullTimeSalary.median),
      label: "Median full-time salary",
      exactLabel: `Median full-time salary, ${date(y.headcountDate)}`,
      receipt: headRows(c, y),
      change:
        y.fullTimeSalary === null
          ? null
          : chg(y.fullTimeSalary.median, prev?.fullTimeSalary?.median),
    },
    {
      display: show(v(y.wages.total)),
      label: `Wages paid in ${fiscal(y.year)}`,
      exactLabel: `Wages paid, ${y.label}`,
      receipt: wageRows(c, y),
      change: chg(y.wages.total, prev?.wages.total),
    },
    {
      display: show(v(share), "percent"),
      label: "Of wages were overtime",
      exactLabel: `Overtime as a share of wages, ${fiscal(y.year)}`,
      receipt: wageRows(c, y),
      sub: `${esc(money(y.wages.overtime))} in overtime${prevShare === null ? "" : `; ${esc(percent(prevShare))} in ${esc(than)}`}`,
    },
  ];
  return kpis(`Payroll, ${y.label}`, tiles);
}

// ---------- Trend and by year ----------

function trendCards(c: Context, p: PayrollFile): string {
  const first = p.years[0]!;
  const last = p.years.at(-1)!;
  const employees = card({
    id: "pr-trend",
    title: `Employees since ${fiscal(first.year)}`,
    cap: `People on the payroll on the last day of each fiscal year. ${esc(compare(last.headcount, first.headcount, fiscal(first.year))?.text ?? "")}.`,
    body: trendChart({
      id: "pr-trend-employees",
      title: "Employees on the last day of the fiscal year",
      points: p.years.map((y) => ({ year: y.year, amount: v(y.headcount) })),
      valueLabel: "Employees",
      format: "number",
      level: 3,
    }),
  });
  const wages = card({
    id: "pr-wages",
    title: "Wages paid each year",
    cap: "Everyone paid during the year, including people who left: regular pay, overtime and other pay.",
    body: trendPair(c.data, {
      id: "pr-trend-wages",
      title: "Wages paid",
      points: p.years.map((y) => ({ year: y.year, amount: v(y.wages.total) })),
      valueLabel: "Wages",
      fy: c.file.place.fiscalYear,
      level: 3,
    }),
  });
  return grid(2, employees, wages);
}

function byYearTable(c: Context, p: PayrollFile): string {
  const rows = [...p.years]
    .reverse()
    .map(
      (y) =>
        `<tr><th scope="row">${esc(fiscal(y.year))}</th><td class="st-num">${esc(count(y.headcount))}</td><td class="st-num">${y.fte === null ? "–" : esc(count(Math.round(y.fte)))}</td><td class="st-num">${esc(money(y.wages.total))}</td><td class="st-num">${esc(money(y.wages.overtime))}</td><td class="st-num">${esc(money(y.wages.other))}</td><td class="st-num">${y.fullTimeSalary === null ? "–" : esc(money(y.fullTimeSalary.median, { style: "exact" }))}</td><td class="st-num">${esc(count(y.paid100k))}</td></tr>`,
    )
    .join("");
  const table = `<div class="st-wrap" tabindex="0" role="region" aria-label="The payroll by year"><table class="st-table"><caption class="sr">The payroll by year</caption><thead><tr><th scope="col">Year</th><th scope="col" class="st-num">Employees</th><th scope="col" class="st-num">Full-time equivalent</th><th scope="col" class="st-num">Wages</th><th scope="col" class="st-num">Overtime</th><th scope="col" class="st-num">Other pay</th><th scope="col" class="st-num">Median full-time salary</th><th scope="col" class="st-num">Paid $100K or more</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  return card({
    id: "pr-years",
    title: "By year",
    cap: `Employees and full-time equivalents on the last day of each fiscal year; wages for the whole year. ${esc(p.definitions.wages)}`,
    body: table,
    foot: sourceChips(c, p.years.at(-1)!),
  });
}

// ---------- Agencies, overtime, job titles ----------

function agencyCard(c: Context, p: PayrollFile): string {
  const L = p.latest;
  const max = Math.max(1, ...L.agencies.map((a) => a.n));
  const rows = barRows(
    L.agencies.map((a): BarRow => ({
      name: esc(a.name),
      small: `${a.salary === null ? "No full-time positions" : `Median salary ${esc(money(a.salary.median, { style: "exact" }))}`} · ${esc(count(titlesOf(a.jobs, a.otherJobs)))} job titles${a.divisions === null ? "" : ` · ${esc(count(a.divisions.length))} divisions`}`,
      display: show(v(a.n), "count"),
      exactLabel: `Employees, ${a.name}`,
      bar: a.n / max,
      href: agencyHref(c, a),
    })),
    "pr-rows",
    { rows: 15, noun: "agencies" },
  );
  return card({
    id: "pr-agencies",
    title: `${count(L.agencies.length)} agencies`,
    cap: "Open an agency for its divisions, job titles, salaries and years of service.",
    body: `${rows}${foldedLine(L.otherAgencies, "agencies, boards and offices")}`,
  });
}

function overtimeCards(c: Context, p: PayrollFile): string {
  const y = p.years.at(-1)!;
  const byOt = [...y.agencies]
    .filter((a) => a.overtime > 0)
    .sort((a, b) => b.overtime - a.overtime);
  const maxA = Math.max(1, ...byOt.map((a) => a.overtime));
  const ids = new Set(p.latest.agencies.map((a) => a.id));
  const agencies = card({
    id: "pr-overtime",
    title: "Most overtime, by agency",
    cap: `Overtime paid in ${esc(fiscal(y.year))} to the people on the payroll on ${esc(date(y.headcountDate))}, and its share of their wages.`,
    body: barRows(
      byOt.slice(0, 8).map((a): BarRow => ({
        name: esc(a.name),
        small: `${esc(percent(a.wages > 0 ? a.overtime / a.wages : 0))} of its wages · ${esc(count(a.n))} employees`,
        display: show(v(a.overtime)),
        exactLabel: `Overtime, ${a.name}, ${fiscal(y.year)}`,
        receipt: wageRows(c, y),
        bar: a.overtime / maxA,
        href: ids.has(a.id) ? agencyHref(c, a) : undefined,
      })),
      "pr-rows",
    ),
  });
  const jobs = [...p.latest.jobs]
    .filter((j) => j.overtime > 0 && j.n >= 10)
    .sort((a, b) => b.overtime - a.overtime)
    .slice(0, 8);
  const maxJ = Math.max(1, ...jobs.map((j) => j.overtime));
  const titles = card({
    id: "pr-overtime-jobs",
    title: "Most overtime, by job title",
    cap: "Job titles with 10 or more people; the line under each is overtime for each person.",
    body: barRows(
      jobs.map((j): BarRow => ({
        name: esc(j.name),
        small: `About ${esc(money(Math.round(j.overtime / j.n), { style: "exact" }))} each · ${esc(count(j.n))} employees`,
        display: show(v(j.overtime)),
        exactLabel: `Overtime, ${j.name}, ${fiscal(y.year)}`,
        receipt: wageRows(c, y),
        bar: j.overtime / maxJ,
        href: jobHref(c, j),
      })),
      "pr-rows",
    ),
  });
  return grid(2, agencies, titles);
}

function jobsSearch(c: Context, filters?: string): string {
  return `<form class="find" role="search" action="${esc(jobsHref(c))}" method="get">
<label class="find-label" for="pr-find">Find a job title</label>
<div class="find-row"><input class="find-input" id="pr-find" name="q" type="search" placeholder="Corrections officer, nurse, trooper…" autocomplete="off" enterkeyhint="search"${filters === undefined ? "" : ` data-filter="${esc(filters)}"`}><button class="find-go" type="submit">Go</button></div>
</form>`;
}

function topJobsCard(c: Context, p: PayrollFile): string {
  const L = p.latest;
  const top = L.jobs.slice(0, 12);
  const max = Math.max(1, ...top.map((j) => j.n));
  const paid = [...L.jobs]
    .filter((j) => j.salary !== null && j.salary.count >= 5)
    .sort((a, b) => (b.salary?.median ?? 0) - (a.salary?.median ?? 0))
    .slice(0, 8);
  const maxP = Math.max(1, ...paid.map((j) => j.salary?.median ?? 0));
  const common = card({
    id: "pr-jobs",
    title: "Job titles",
    cap: `${esc(count(L.jobs.length))} job titles have 3 or more people. The most common are below; <a href="${esc(jobsHref(c))}">see every one</a>.`,
    body: `${jobsSearch(c)}${barRows(
      top.map((j): BarRow => ({
        name: esc(j.name),
        small: `${j.salary === null ? "No full-time positions" : `Median salary ${esc(money(j.salary.median, { style: "exact" }))}`}${j.agencies[0] === undefined ? "" : ` · most at ${esc(j.agencies[0].name)}`}`,
        display: show(v(j.n), "count"),
        exactLabel: `Employees, ${j.name}`,
        bar: j.n / max,
        href: jobHref(c, j),
      })),
      "pr-rows",
    )}`,
  });
  const highest = card({
    id: "pr-paid",
    title: "Highest-paid job titles",
    cap: "Median full-time salary, job titles with 5 or more full-time positions.",
    body: barRows(
      paid.map((j): BarRow => ({
        name: esc(j.name),
        small: `${esc(count(j.n))} employees`,
        display: dollars(j.salary?.median ?? 0),
        exactLabel: `Median full-time salary, ${j.name}`,
        bar: (j.salary?.median ?? 0) / maxP,
        href: jobHref(c, j),
      })),
      "pr-rows",
    ),
  });
  return grid(2, common, highest);
}

// ---------- Compared with Census, and what the files can't show ----------

/** Census's per-1,000 figure for the state government, and the national median of states. */
function censusStrip(c: Context, p: PayrollFile): string {
  const wf = extraData(c.data).workforce;
  const own = wf.get(p.placeId);
  const scope = p.kind === "city" ? "city_government" : "state_government";
  const census = own?.records
    .filter(
      (r) => r.scope === scope && r.population !== null && r.totals.totalEmployees.kind === "value",
    )
    .sort((a, b) => a.year - b.year)
    .at(-1);
  if (
    census === undefined ||
    census.population === null ||
    census.totals.totalEmployees.kind !== "value"
  )
    return "";
  const year = census.year;
  const py = p.years.find((y) => y.year === year);
  if (py === undefined) return "";
  const pop = census.population.count;
  const ours = (py.headcount / pop) * 1000;
  const theirs = (census.totals.totalEmployees.amount / pop) * 1000;
  // The median of every state's (or city's) Census figure for the same year.
  const peers: number[] = [];
  for (const f of wf.values()) {
    if ((f.place.kind === "city") !== (p.kind === "city")) continue;
    const r = f.records.find((x) => x.scope === scope && x.year === year);
    if (r === undefined || r.derived.employeesPer10kResidents.kind !== "value") continue;
    peers.push(r.derived.employeesPer10kResidents.amount / 10);
  }
  peers.sort((a, b) => a - b);
  const mid =
    peers.length === 0
      ? null
      : peers.length % 2 === 1
        ? peers[(peers.length - 1) / 2]!
        : (peers[peers.length / 2 - 1]! + peers[peers.length / 2]!) / 2;
  const per = (n: number): Display => ({
    kind: "value",
    text: n.toFixed(1),
    exact: `${n.toFixed(2)} per 1,000 residents`,
    spoken: `${n.toFixed(1)} per 1,000 residents`,
  });
  const peerWord = p.kind === "city" ? "cities" : "states";
  const max = Math.max(ours, theirs, mid ?? 0);
  const rows: BarRow[] = [
    {
      name: `${esc(p.name)}'s payroll file`,
      small: `${esc(count(py.headcount))} people on ${esc(date(py.headcountDate))}`,
      display: per(ours),
      exactLabel: `Payroll employees per 1,000 residents, ${fiscal(year)}`,
      receipt: headRows(c, py),
      bar: ours / max,
    },
    {
      name: `Census survey, ${esc(p.name)}`,
      small: `${esc(count(census.totals.totalEmployees.amount))} state government employees, March ${year}`,
      display: per(theirs),
      exactLabel: `Census employees per 1,000 residents, March ${year}`,
      receipt: sourceRows(c.data, census.receipts.totals.sourceId, census.receipts.totals.items),
      bar: theirs / max,
    },
    ...(mid === null
      ? []
      : [
          {
            name: `Census survey, median of ${peers.length} ${peerWord}`,
            small: `Each ${p.kind === "city" ? "city" : "state"}'s own government, March ${year}`,
            display: per(mid),
            exactLabel: `Median ${p.kind === "city" ? "city" : "state"} government employees per 1,000 residents, March ${year}`,
            bar: mid / max,
            quiet: true,
          } satisfies BarRow,
        ]),
  ];
  return card({
    id: "pr-compare",
    title: "Compared with Census",
    cap: `Employees per 1,000 residents in ${year} (${esc(count(pop))} residents). The payroll file holds ${esc(percent(py.headcount / census.totals.totalEmployees.amount))} of Census's count: ${esc(p.aspepBand.justification)}`,
    body: `${barRows(rows, "pr-rows")}<p class="cap"><a href="#pr-census">How ${esc(p.name)} compares with other ${peerWord}</a>, on Census's measure, is below.</p>`,
  });
}

function gapNotes(c: Context, p: PayrollFile): string {
  const gaps = `<ul class="notes">${p.gaps.map((g) => `<li>${noteHtml(g.text)}</li>`).join("")}</ul>`;
  const coverage = `<details class="note-more"><summary>What the files include and leave out</summary><div class="note-more-body"><p>Included:</p><ul class="notes">${p.coverage.includes.map((t) => `<li>${esc(t)}</li>`).join("")}</ul><p>Left out:</p><ul class="notes">${p.coverage.excludes.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div></details>`;
  const defs = `<details class="note-more"><summary>How we count</summary><div class="note-more-body"><ul class="notes">${Object.values(
    p.definitions,
  )
    .map((t) => `<li>${esc(t)}</li>`)
    .join("")}<li>${esc(p.suppression.note)}</li></ul></div></details>`;
  const checks = reconciliationNote(p);
  return note(`${gaps}${coverage}${defs}${checks}`, "What the payroll files can't show", 2);
}

function reconciliationNote(p: PayrollFile): string {
  const by = (check: string) => p.reconciliation.filter((r) => r.check === check);
  const ok = (check: string) => by(check).every((r) => r.status !== "fail");
  const items: string[] = [];
  const split = by("wage_split");
  if (split.length > 0 && ok("wage_split"))
    items.push(
      `Regular, overtime and other pay add up to the files' total wages in all ${split.length} years.`,
    );
  const pub = by("published_crosscheck");
  if (pub.length > 0 && ok("published_crosscheck")) {
    const years = [...new Set(pub.map((r) => r.year))];
    items.push(
      `Employees, wages and overtime equal the Minnesota Money Ledger's figures from the same files for ${years.length} years (fiscal ${years[0]} to ${years.at(-1)}).`,
    );
  }
  const census = by("aspep_headcount");
  if (census.length > 0) {
    const rs = census.map((r) => r.ratio ?? 0);
    items.push(
      `Against Census's survey the files hold ${percent(Math.min(...rs))} to ${percent(Math.max(...rs))} of the state government's employees each year since ${census[0]!.year}, steady as the difference in what each counts would suggest.`,
    );
  }
  if (items.length === 0) return "";
  return `<details class="note-more"><summary>How these figures were checked</summary><div class="note-more-body"><ul class="notes">${items.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div></details>`;
}

// ---------- The tab ----------

/**
 * The Workforce tab with the payroll layer: `census` is the Census survey's sections, rendered
 * by the caller, shown under "How <place> compares with other states".
 */
export function payrollTab(c: Context, p: PayrollFile, census: string): string {
  const y = p.years.at(-1)!;
  const L = p.latest;
  const place = L.place;
  const org = orgCard({
    id: "pr-all",
    title: p.kind === "city" ? `The ${p.name} workforce` : `The State of ${p.name}`,
    cap: `${esc(p.coverage.includes[1] ?? p.coverage.includes[0] ?? "")} Hover or tap any bar for the count.`,
    group: place,
    stats: [
      {
        label: "Agencies, boards and offices",
        display: show(v(L.agencies.length + (L.otherAgencies?.groups ?? 0)), "count"),
        exactLabel: "Agencies, boards and offices with employees",
      },
      {
        label: "Job titles",
        display: show(v(L.jobs.length + (L.otherJobs?.groups ?? 0)), "count"),
        exactLabel: "Job titles held on the headcount date",
      },
      {
        label: "Average years since hire",
        display:
          place.averageTenure === null
            ? { kind: "not_reported" }
            : {
                kind: "value",
                text: place.averageTenure.toFixed(1),
                exact: `${place.averageTenure.toFixed(1)} years`,
                spoken: `${place.averageTenure.toFixed(1)} years`,
              },
        exactLabel: "Average years since hire",
      },
      {
        label: "Paid $150,000 or more",
        display: show(v(y.paid150k), "count"),
        exactLabel: `People paid $150,000 or more in ${fiscal(y.year)}`,
        receipt: wageRows(c, y),
      },
    ],
    foot: sourceChips(c, y),
  });
  const censusHead = `<section class="pr-census" id="pr-census" aria-labelledby="pr-census-h"><header class="pr-section-head"><h2 id="pr-census-h" class="pr-section-title">How ${esc(p.name)} compares with other ${p.kind === "city" ? "cities" : "states"}</h2><p class="cap">Census's survey counts every ${p.kind === "city" ? "city" : "state"} government the same way, for one March pay period, so it is the measure to compare places with. It is a different count from the payroll file above.</p></header>${census}</section>`;
  return `<div class="pr">${pageHead({
    above: `<p class="stamp"><span class="stamp-dot" aria-hidden="true"></span><span>Payroll, ${esc(y.label)}</span></p>`,
    title: "Workforce",
    sub: `Who works for ${esc(c.who)} and what they're paid, from ${esc(p.publisher)}'s payroll files. ${esc(p.definitions.headcount.split(". ")[0] ?? "")}.`,
  })}${stack(
    keyFigures(c, p),
    org,
    trendCards(c, p),
    agencyCard(c, p),
    overtimeCards(c, p),
    topJobsCard(c, p),
    byYearTable(c, p),
    grid(2, censusStrip(c, p), gapNotes(c, p)),
    censusHead,
  )}</div>`;
}

/**
 * The line a Workforce tab without a payroll file adds: why there's no payroll layer, from
 * data/gaps.json, or that it hasn't been added yet.
 */
export function payrollGapNote(c: Context): string {
  const gap = gapFor(c, "payroll");
  const whose = c.file.place.kind === "city" ? "city's" : "state's";
  const body =
    gap === undefined
      ? `<p>This tab shows Census's survey only. Where a ${whose.replace("'s", "")} publishes its own payroll file, the tab adds employees by agency and job title, salaries, years of service and overtime; ${esc(c.inName)}'s hasn't been added yet.</p>`
      : `<p>${esc(gap.text)}</p>${gap.links.length === 0 ? "" : `<p>See it for yourself: ${gap.links.map((l) => `<a href="${esc(l.url)}">${esc(l.label)}</a>`).join(" or ")}.</p>`}<p class="cap">Checked ${esc(date(gap.checked))}.</p>`;
  return note(
    body,
    `${c.file.place.kind === "city" ? "The city's" : "The state's"} own payroll`,
    2,
  );
}

// ---------- Pages: agencies, divisions, job titles, every job title ----------

export interface PayrollPage {
  path: string;
  title: string;
  description: string;
  body: string;
}

function crumbs(items: readonly { label: string; href?: string }[]): string {
  return `<nav class="pr-crumbs" aria-label="Breadcrumb"><ol>${items
    .map((i) =>
      i.href === undefined
        ? `<li><span aria-current="page">${esc(i.label)}</span></li>`
        : `<li><a href="${esc(i.href)}">${esc(i.label)}</a></li>`,
    )
    .join("")}</ol></nav>`;
}

function agencyYears(c: Context, p: PayrollFile, id: string): string {
  const rows = p.years
    .map((y) => ({ y, a: y.agencies.find((x) => x.id === id) }))
    .filter((r): r is { y: PayrollYear; a: PayrollYear["agencies"][number] } => r.a !== undefined);
  if (rows.length < 2) return "";
  const body = [...rows]
    .reverse()
    .map(
      ({ y, a }) =>
        `<tr><th scope="row">${esc(fiscal(y.year))}</th><td class="st-num">${esc(count(a.n))}</td><td class="st-num">${esc(money(a.wages))}</td><td class="st-num">${esc(money(a.overtime))}</td><td class="st-num">${a.medianSalary === null ? "–" : esc(money(a.medianSalary, { style: "exact" }))}</td></tr>`,
    )
    .join("");
  const chart = trendChart({
    id: "pr-agency-trend",
    title: "Employees on the last day of the fiscal year",
    points: rows.map(({ y, a }) => ({ year: y.year, amount: v(a.n) })),
    valueLabel: "Employees",
    format: "number",
    level: 3,
  });
  return card({
    id: "pr-agency-years",
    title: "By year",
    cap: "Employees on the last day of each fiscal year, and their wages that year. The agency keeps its state agency number across renames.",
    body: `${chart}<div class="st-wrap" tabindex="0" role="region" aria-label="By year"><table class="st-table"><caption class="sr">The agency by year</caption><thead><tr><th scope="col">Year</th><th scope="col" class="st-num">Employees</th><th scope="col" class="st-num">Wages</th><th scope="col" class="st-num">Overtime</th><th scope="col" class="st-num">Median full-time salary</th></tr></thead><tbody>${body}</tbody></table></div>`,
  });
}

function divisionRows(c: Context, a: PayrollAgency): string {
  if (a.divisions === null) return "";
  const max = Math.max(1, ...a.divisions.map((d) => d.n));
  return card({
    id: "pr-divisions",
    title: `${count(a.divisions.length)} divisions`,
    cap: `The units the payroll file names (an office, a facility, sometimes a shift) with ${MIN_DIVISION} or more people. Those with ${DIVISION_PAGE_MIN} or more open to a page of their own.`,
    body: `${barRows(
      a.divisions.map((d): BarRow => ({
        name: esc(d.name),
        small: `${d.salary === null ? "No full-time positions" : `Median salary ${esc(money(d.salary.median, { style: "exact" }))}`} · ${esc(count(titlesOf(d.jobs, d.otherJobs)))} job titles`,
        display: show(v(d.n), "count"),
        exactLabel: `Employees, ${d.name}`,
        bar: d.n / max,
        href: d.n >= DIVISION_PAGE_MIN ? divisionHref(c, a, d) : undefined,
      })),
      "pr-rows",
      { rows: 15, noun: "divisions" },
    )}${foldedLine(a.otherDivisions, "smaller divisions")}`,
  });
}

function agencyPage(
  c: Context,
  p: PayrollFile,
  a: PayrollAgency,
  jobIds: ReadonlySet<string>,
): PayrollPage {
  const y = p.years.at(-1)!;
  const base = payrollBase(c);
  const jobs = card({
    id: "pr-agency-jobs",
    title: "Job titles",
    cap: "Employees in each title at this agency, with the median full-time salary. A title opens to the same job across every agency.",
    body: `${leafRows(c, a.jobs, jobIds, 12)}${foldedLine(a.otherJobs, "job titles")}`,
  });
  const years = agencyYears(c, p, a.id);
  const divisions = divisionRows(c, a);
  const body = `<div class="pr">${crumbs([
    { label: "Workforce", href: `${base}/` },
    { label: a.name },
  ])}${pageHead({
    title: a.name,
    sub: `${esc(count(a.n))} employees on ${esc(date(y.headcountDate))}, from ${esc(p.publisher)}'s payroll file for ${esc(y.label)}.`,
  })}${stack(
    orgCard({
      id: "pr-agency",
      title: a.name,
      group: a,
      stats: groupStats(c, y, a, titlesOf(a.jobs, a.otherJobs)),
      foot: sourceChips(c, y),
    }),
    grid(2, jobs, years === "" ? divisions : years),
    years === "" ? "" : divisions,
    note(
      `<ul class="notes"><li>${esc(p.suppression.note)}</li>${p.gaps
        .slice(0, 2)
        .map((g) => `<li>${esc(g.text)}</li>`)
        .join("")}</ul>`,
      "About these figures",
      2,
    ),
  )}</div>`;
  return {
    path: `${base.slice(1)}/agency/${a.id}`,
    title: `${a.name} · Workforce`,
    description: `${a.name}: ${count(a.n)} employees, their salaries, years of service and job titles, from ${p.publisher}'s payroll file.`,
    body,
  };
}

function divisionPage(
  c: Context,
  p: PayrollFile,
  a: PayrollAgency,
  d: PayrollDivision,
  jobIds: ReadonlySet<string>,
): PayrollPage {
  const y = p.years.at(-1)!;
  const base = payrollBase(c);
  const body = `<div class="pr">${crumbs([
    { label: "Workforce", href: `${base}/` },
    { label: a.name, href: agencyHref(c, a) },
    { label: d.name },
  ])}${pageHead({
    title: d.name,
    sub: `A division of ${esc(a.name)}: ${esc(count(d.n))} employees on ${esc(date(y.headcountDate))}.`,
  })}${stack(
    orgCard({
      id: "pr-division",
      title: d.name,
      group: d,
      stats: groupStats(c, y, d, titlesOf(d.jobs, d.otherJobs)),
      foot: sourceChips(c, y),
    }),
    card({
      id: "pr-division-jobs",
      title: "Job titles",
      body: `${leafRows(c, d.jobs, jobIds, 15)}${foldedLine(d.otherJobs, "job titles")}`,
    }),
    note(`<ul class="notes"><li>${esc(p.suppression.note)}</li></ul>`, "About these figures", 2),
  )}</div>`;
  return {
    path: `${base.slice(1)}/agency/${a.id}/${d.id}`,
    title: `${d.name} · ${a.name} · Workforce`,
    description: `${d.name}, a division of ${a.name}: ${count(d.n)} employees, their salaries, years of service and job titles.`,
    body,
  };
}

function jobPage(
  c: Context,
  p: PayrollFile,
  j: PayrollJobTitle,
  agencyIds: ReadonlySet<string>,
): PayrollPage {
  const y = p.years.at(-1)!;
  const base = payrollBase(c);
  const max = Math.max(1, ...j.agencies.map((a) => a.n));
  const where = card({
    id: "pr-job-agencies",
    title: "Where they work",
    cap: "Agencies with 3 or more people in this title.",
    body: `${barRows(
      j.agencies.map((a): BarRow => ({
        name: esc(a.name),
        display: show(v(a.n), "count"),
        exactLabel: `${j.name}, ${a.name}`,
        bar: a.n / max,
        href: agencyIds.has(a.id) ? agencyHref(c, a) : undefined,
      })),
      "pr-rows",
    )}${j.otherAgencies > 0 ? `<p class="cap">Plus ${esc(count(j.otherAgencies))} in other agencies, each with fewer than 3 in this title or past the eight largest.</p>` : ""}`,
  });
  const ot =
    j.overtime > 0
      ? `<p class="cap">Overtime: ${esc(money(j.overtime))} in ${esc(fiscal(y.year))}, about ${esc(money(Math.round(j.overtime / j.n), { style: "exact" }))} for each person and ${esc(percent(j.wages > 0 ? j.overtime / j.wages : 0))} of their wages.</p>`
      : "";
  const body = `<div class="pr">${crumbs([
    { label: "Workforce", href: `${base}/` },
    { label: "Job titles", href: jobsHref(c) },
    { label: j.name },
  ])}${pageHead({
    title: j.name,
    sub: `A job title held by ${esc(count(j.n))} ${j.n === 1 ? "person" : "people"} on ${esc(date(y.headcountDate))}, across ${esc(p.name)}'s agencies.`,
  })}${stack(
    orgCard({
      id: "pr-job",
      title: j.name,
      group: j,
      stats: groupStats(c, y, j, null),
      foot: sourceChips(c, y),
    }),
    grid(
      2,
      where,
      note(
        `${ot}<ul class="notes"><li>${esc(p.definitions.salary)}</li><li>${esc(p.suppression.note)}</li></ul>`,
        "About these figures",
        2,
      ),
    ),
  )}</div>`;
  return {
    path: `${base.slice(1)}/job/${j.id}`,
    title: `${j.name} · Workforce`,
    description: `${j.name}: ${count(j.n)} ${p.name} state employees, their salaries, years of service and the agencies they work in.`,
    body,
  };
}

function jobsPage(c: Context, p: PayrollFile): PayrollPage {
  const y = p.years.at(-1)!;
  const base = payrollBase(c);
  const L = p.latest;
  const rows = L.jobs
    .map(
      (j) =>
        `<li><a class="pr-job" href="${esc(jobHref(c, j))}">${esc(j.name)}</a><span class="pr-n">${esc(count(j.n))}<span class="sr"> employees</span></span><span class="pr-sal">${j.salary === null ? "–" : esc(money(j.salary.median, { style: "exact" }))}<span class="sr"> median full-time salary</span></span></li>`,
    )
    .join("");
  const list = `<div class="pr-list-head" aria-hidden="true"><span>Job title</span><span>Employees</span><span>Median salary</span></div><ul class="pr-list" id="pr-all-jobs" aria-label="Every job title">${rows}</ul><p class="cap" id="pr-all-jobs-empty" hidden>No job title matches. Titles are the state's own, often shortened: try one word.</p>`;
  const body = `<div class="pr">${crumbs([{ label: "Workforce", href: `${base}/` }, { label: "Job titles" }])}${pageHead(
    {
      title: "Every job title",
      sub: `${esc(count(L.jobs.length))} job titles held by 3 or more people on ${esc(date(y.headcountDate))}, largest first. Type to filter; open a title for its salaries, years of service and agencies.`,
    },
  )}${stack(
    card({
      id: "pr-jobs-all",
      title: "Job titles",
      body: `${jobsSearch(c, "pr-all-jobs")}${list}${foldedLine(L.otherJobs, "job titles")}`,
      foot: sourceChips(c, y),
    }),
  )}</div>`;
  return {
    path: `${base.slice(1)}/jobs`,
    title: "Every job title · Workforce",
    description: `Every ${p.name} state job title with 3 or more people: employees and median full-time salary.`,
    body,
  };
}

/** Every page under the Workforce tab: the job list, each agency, large divisions, each title. */
export function payrollPages(c: Context, p: PayrollFile): PayrollPage[] {
  const L = p.latest;
  const jobIds = new Set(L.jobs.map((j) => j.id));
  const agencyIds = new Set(L.agencies.map((a) => a.id));
  // A job title inside an agency links to the statewide title of the same name.
  const statewide = new Map(L.jobs.map((j) => [j.name, j.id]));
  const linkable = new Set<string>();
  const relink = (leaves: readonly PayrollLeaf[]) =>
    leaves.map((l) => {
      const id = statewide.get(l.name);
      if (id !== undefined) linkable.add(id);
      return id === undefined ? l : { ...l, id };
    });
  const pages: PayrollPage[] = [jobsPage(c, p)];
  for (const a0 of L.agencies) {
    const a = { ...a0, jobs: relink(a0.jobs) };
    pages.push(agencyPage(c, p, a, jobIds));
    for (const d0 of a.divisions ?? []) {
      if (d0.n < DIVISION_PAGE_MIN) continue;
      pages.push(divisionPage(c, p, a, { ...d0, jobs: relink(d0.jobs) }, jobIds));
    }
  }
  for (const j of L.jobs) pages.push(jobPage(c, p, j, agencyIds));
  return pages;
}
