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
  MIN_GROUP,
  SALARY_BIN_LABELS,
  TENURE_BIN_LABELS,
  type BreakdownKind,
  type PayrollAgency,
  type PayrollBreakdown,
  type PayrollBreakdownRest,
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
import { searchField } from "../ui/components/layout.ts";
import { trendChart } from "../ui/components/trend-chart.ts";
import { figure } from "../ui/figure.ts";
import { compare, count, date, money, MONTHS, percent, show, type Display } from "../ui/format.ts";
import { esc } from "../ui/html.ts";
import { noteHtml } from "../ui/words.ts";
import { extras, layerFiles } from "./extras-data.ts";
import { gapFor, seeIt, WHY_TITLE } from "./gap-tabs.ts";
import { capitalFirst, inSentence, possessiveName } from "./names.ts";
import { trendPair } from "./inflation.ts";
import { publisherInSentence } from "./publisher.ts";
import type { Context, SubPage } from "./place.ts";
import { agencyPaymentsHref } from "./payees.ts";
import { agencyPageFor } from "./agencies-paths.ts";
import { chips, sourceChip, sourceRows } from "./receipts.ts";
import { scopeBase } from "./tabs.ts";
import { firstOf, itemAt, lastOf, must } from "../../shared/must.ts";

/**
 * Size budgets for one place's payroll pages in dist/ (every deploy stores a full copy of the
 * site): at most PAYROLL_BUDGET.files HTML files and bytes, aiming at targetBytes.
 * tests/site/payroll.test.ts holds every place with a payroll file to them.
 */
export const PAYROLL_BUDGET = { files: 200, bytes: 10_000_000, targetBytes: 8_000_000 } as const;
/** Divisions this big or bigger get a page of their own; the rest are rows on the agency's. */
export const DIVISION_PAGE_MIN = 250;
/** Job titles with this many people, or the TOP largest if that is more, may get a page. */
export const JOB_PAGE_MIN = 50;
export const JOB_PAGE_TOP = 150;
/** Rows of the list of every title shown before "Show all" (payroll.css says the same: 101). */
export const JOBS_FOLD = 100;

export interface PagePlan {
  /** Ids of the job titles with a page of their own. */
  jobs: ReadonlySet<string>;
  /** "<agency id>/<division id>" of the divisions with a page of their own. */
  divisions: ReadonlySet<string>;
}

const plans = new WeakMap<PayrollFile, PagePlan>();

/**
 * Which titles and divisions get pages. Every agency has one, and the tab and the list of every
 * title make two more; divisions of DIVISION_PAGE_MIN or more come next; then job titles, largest
 * first (those with JOB_PAGE_MIN or more, or the JOB_PAGE_TOP largest), as many as the file budget
 * leaves room for. Every other title is a row in the list of every title.
 */
export function pagePlan(p: PayrollFile): PagePlan {
  const hit = plans.get(p);
  if (hit !== undefined) return hit;
  const divisions = new Set(
    p.latest.agencies.flatMap((a) =>
      (a.divisions ?? []).filter((d) => d.n >= DIVISION_PAGE_MIN).map((d) => `${a.id}/${d.id}`),
    ),
  );
  const byN = [...p.latest.jobs].sort((a, b) => b.n - a.n);
  const wanted = Math.max(byN.filter((j) => j.n >= JOB_PAGE_MIN).length, JOB_PAGE_TOP);
  const room = PAYROLL_BUDGET.files - 2 - p.latest.agencies.length - divisions.size;
  const jobs = new Set(byN.slice(0, Math.max(0, Math.min(wanted, room))).map((j) => j.id));
  const plan = { jobs, divisions };
  plans.set(p, plan);
  return plan;
}

const v = (amount: number): Amount => ({ kind: "value", amount });

/** Whole dollars, exactly: salaries read as "$85,796", not "$85.8K". */
function dollars(n: number): Display {
  const t = money(n, { style: "exact" });
  return { kind: "value", text: t, exact: t, spoken: t };
}

/** A year in words, by the file's own basis: "fiscal 2026", or "2023" for a calendar-year file. */
const yr = (p: PayrollFile, y: number) =>
  p.yearBasis.kind === "calendar" ? String(y) : `fiscal ${y}`;
/** "fiscal year" or "year". */
const yearNoun = (p: PayrollFile) => (p.yearBasis.kind === "calendar" ? "year" : "fiscal year");
/** The job and division levels' names: "job titles", "Job categories", "job family". */
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const jobOne = (p: PayrollFile) => p.labels.job.one;
const jobsWord = (p: PayrollFile) => p.labels.job.many;
const Jobs = (p: PayrollFile) => capital(p.labels.job.many);
const divOne = (p: PayrollFile) => p.labels.division.one;
const divsWord = (p: PayrollFile) => p.labels.division.many;

/** A count and its noun, singular for one: "1 employee", "2,520 employees". */
const nOf = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;

/**
 * The top level's name, as the Payees tab says it: a city's departments, a state's agencies (with
 * its boards and offices in the count's label).
 */
const orgWords = (p: PayrollFile) =>
  p.kind === "city"
    ? {
        one: "department",
        many: "departments",
        all: "Departments",
        allOne: "department",
        allMany: "departments",
      }
    : {
        one: "agency",
        many: "agencies",
        all: "Agencies, boards and offices",
        allOne: "agency, board or office",
        allMany: "agencies, boards and offices",
      };

/** Whether the file publishes wages paid (Oregon's salaries-only file doesn't). */
const hasWages = (p: PayrollFile) => p.fields.wages;
/** Whether wages are split into regular, overtime and other pay (Baltimore's gross pay isn't). */
const hasPayTypes = (p: PayrollFile) => p.fields.wages && p.fields.payTypes;
/**
 * A one-day count whose day the publisher doesn't give (Austin's): the pages never print the
 * schema's internal headcount date, and say once that the date isn't published.
 */
const unstated = (p: PayrollFile) =>
  p.fields.headcount.kind === "date" && p.fields.headcount.stated === false;
/** The District of Columbia: one government, neither a state nor a city ("the District"). */
const district = (p: PayrollFile) => p.kind === "state" && /^District\b/.test(p.name);
/** What the headcount counts: ["employee", "employees"], or New York's filled positions. */
export const unitOf = (p: PayrollFile): [string, string] =>
  p.labels.headcount === undefined
    ? ["employee", "employees"]
    : [p.labels.headcount.one, p.labels.headcount.many];
/** "Employees", "Filled positions". */
const Units = (p: PayrollFile) => capitalFirst(unitOf(p)[1]);
/** A table's count column: "People", or the file's own unit. */
const headWord = (p: PayrollFile) => (p.labels.headcount === undefined ? "People" : Units(p));
/** The publisher's own groupings among the agencies (New York's "Multiple Agencies"). */
export const groupingOf = (p: PayrollFile, id: string) =>
  (p.groupings ?? []).find((g) => g.agency === id) ?? null;
/** The agencies that are agencies, without the publisher's groupings. */
const realAgencies = (p: PayrollFile) =>
  p.latest.agencies.filter((a) => groupingOf(p, a.id) === null);
/** The publisher's dated list a yearly count is read from (Charlotte's fourth-quarter snapshot). */
const snap = (p: PayrollFile) =>
  p.fields.headcount.kind === "date" ? (p.fields.headcount.snapshot ?? null) : null;
const SNAP_CADENCE = {
  weekly: "each week",
  monthly: "each month",
  quarterly: "each quarter",
  irregular: "from time to time",
} as const;
/** "the City's fourth-quarter snapshot of 2026". */
const snapWords = (p: PayrollFile, y: PayrollYear) =>
  `${govWho(p)}'s ${snap(p)?.name ?? "count"} of ${yr(p, y.year)}`;
/** Who publishes the count, in a sentence: "the City", "the State", "the District". */
const govWho = (p: PayrollFile) =>
  p.kind === "city" ? "the City" : district(p) ? "the District" : "the State";
/** Who published the file, in a sentence: "the Seattle Department of Human Resources". */
const publisherOf = (p: PayrollFile) => publisherInSentence(p.publisher);
/** "How Minnesota compares with other states", "How the District of Columbia compares with the states". */
const compareHead = (p: PayrollFile, name: string) =>
  district(p)
    ? `How ${inSentence(name)} compares with the states`
    : `How ${name} compares with other ${p.kind === "city" ? "cities" : "states"}`;
/** Employees of what, after the place's name: "city", "state", or the District's "government". */
const empOf = (p: PayrollFile) =>
  p.kind === "city" ? "city" : district(p) ? "government" : "state";
/** The publisher's current roster, replaced on a cadence (Virginia Beach's), or null. */
const roster = (p: PayrollFile) =>
  p.fields.headcount.kind === "roster" ? p.fields.headcount : null;
const CADENCE = {
  daily: "each day",
  weekly: "each week",
  biweekly: "every two weeks",
  monthly: "each month",
  quarterly: "each quarter",
  semiannual: "twice a year",
  annual: "each year",
  irregular: "from time to time",
} as const;
/** "January 2025", from a roster's month-only date ("2025-01"). */
const monthWords = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1] ?? ""} ${ym.slice(0, 4)}`;
/** "the City's roster last updated December 14, 2026", or "… as read on December 15, 2026". */
const rosterWords = (p: PayrollFile, y: PayrollYear) => {
  const r = roster(p);
  // A month the publisher dates the roster by comes first; the day it went up is secondary.
  if (r?.asOf !== undefined) return `${govWho(p)}'s roster as of ${monthWords(r.asOf)}`;
  return `${govWho(p)}'s roster ${r?.updated === "read" ? "as read on" : "last updated"} ${date(y.headcountDate)}`;
};
/** A yearly average with no count day (Texas's full-time equivalents), or null. */
const averageOf = (p: PayrollFile) =>
  p.fields.headcount.kind === "average" ? p.fields.headcount : null;
/** "its four quarters", "its twelve months", "its pay periods". */
const averagedOver = (p: PayrollFile) =>
  ({
    quarters: "its four quarters",
    months: "its twelve months",
    "pay periods": "its pay periods",
  })[averageOf(p)?.over ?? "quarters"];
/** "averaged over fiscal 2025, as the State Auditor reports them". */
const averageWords = (p: PayrollFile, y: PayrollYear) =>
  `averaged over ${yr(p, y.year)}, as ${averageOf(p)?.by ?? govWho(p)} reports them`;
/** Each year's budgeted positions, with no count day (Maryland's): "for fiscal 2025, as the State's budget lists them". */
const budgetCount = (p: PayrollFile) => p.fields.headcount.kind === "budget";
const budgetWords = (p: PayrollFile, y: PayrollYear) =>
  `for ${yr(p, y.year)}, as ${govWho(p)}'s budget lists them`;
/** Who the headcount is, after "employees": "on June 30, 2026", "during fiscal 2026", "in the fiscal 2024 count". */
const when = (p: PayrollFile, y: PayrollYear) =>
  averageOf(p) !== null
    ? averageWords(p, y)
    : budgetCount(p)
      ? budgetWords(p, y)
      : p.fields.headcount.kind === "year"
        ? `during ${yr(p, y.year)}`
        : roster(p) !== null
          ? `on ${rosterWords(p, y)}`
          : unstated(p)
            ? snap(p) !== null
              ? `in ${snapWords(p, y)}`
              : `in the ${yr(p, y.year)} count`
            : `on ${date(y.headcountDate)}`;
/** "to the people on the payroll on June 30, 2026", or "to the people who held a position during 2025". */
const toPeople = (p: PayrollFile, y: PayrollYear) =>
  averageOf(p) !== null
    ? `to the ${unitOf(p)[1]} ${averageWords(p, y)}`
    : budgetCount(p)
      ? `to the ${unitOf(p)[1]} ${budgetWords(p, y)}`
      : p.fields.headcount.kind === "year"
        ? `to the people who held a position during ${yr(p, y.year)}`
        : roster(p) !== null
          ? `to the people on ${rosterWords(p, y)}`
          : unstated(p)
            ? snap(p) !== null
              ? `to the people in ${snapWords(p, y)}`
              : `to the people in the ${yr(p, y.year)} count`
            : `to the people on the payroll on ${date(y.headcountDate)}`;
/** When a salary figure applies: the headcount date, or the year. */
const asOf = (p: PayrollFile, y: PayrollYear) =>
  p.fields.headcount.kind === "year" || unstated(p) || budgetCount(p) || averageOf(p) !== null
    ? yr(p, y.year)
    : date(y.headcountDate);
/**
 * A file with no hire dates, no pay rates and no schedule: its org cards draw no charts, only a
 * few lines of text, so they sit beside the next card on a wide screen rather than above it.
 */
const chartless = (p: PayrollFile) =>
  !p.fields.hireDates && !p.fields.payRates && p.fields.schedule.kind === "none";
/** One year, or one roster: no trend, no change from a year before, no range across years. */
const oneYear = (p: PayrollFile) => p.years.length === 1;
/** "Employees", or "People" for a file of everyone who held a position during the year. */
const peopleWord = (p: PayrollFile) => (p.fields.headcount.kind === "year" ? "People" : Units(p));

/** The headcount's label: "Employees on June 30, 2026", "People who held a position in fiscal 2026". */
const headLabel = (p: PayrollFile, y: PayrollYear) =>
  averageOf(p) !== null
    ? `${Units(p)}, average over ${yr(p, y.year)}`
    : budgetCount(p)
      ? `${Units(p)} for ${yr(p, y.year)}`
      : p.fields.headcount.kind === "year"
        ? `People who held a position in ${yr(p, y.year)}`
        : roster(p) !== null
          ? `${Units(p)} on ${rosterWords(p, y)}`
          : unstated(p)
            ? snap(p) !== null
              ? `${Units(p)} in ${snapWords(p, y)}`
              : `${Units(p)} in the ${yr(p, y.year)} count`
            : `${Units(p)} on ${date(y.headcountDate)}`;
/** Each year's headcount in words. */
const eachYearPeople = (p: PayrollFile) => {
  const average = averageOf(p);
  const listed = snap(p);
  return average !== null
    ? `${Units(p)}, each ${yearNoun(p)}'s average of ${averagedOver(p)}, as ${average.by} reports them`
    : budgetCount(p)
      ? `${Units(p)} for each ${yearNoun(p)}, as ${govWho(p)}'s budget lists them`
      : p.fields.headcount.kind === "year"
        ? `Everyone who held a position at any time in each ${yearNoun(p)}`
        : roster(p) !== null
          ? `${Units(p)} on each ${yearNoun(p)}'s roster as read`
          : unstated(p)
            ? listed !== null
              ? `Employees in ${govWho(p)}'s ${listed.name} each ${yearNoun(p)}`
              : `Employees counted once a year; ${govWho(p)} doesn't publish the date`
            : countDays(p)
              ? `Employees on one day each ${yearNoun(p)}, as ${govWho(p)} dates it (${p.years.map((y) => date(y.headcountDate)).join("; ")})`
              : `People on the payroll on the last day of each ${yearNoun(p)}`;
};
const trendTitle = (p: PayrollFile) => {
  const listed = snap(p);
  return averageOf(p) !== null
    ? `${Units(p)}, each ${yearNoun(p)}'s average`
    : budgetCount(p)
      ? `${Units(p)} each ${yearNoun(p)}`
      : p.fields.headcount.kind === "year"
        ? `People who held a position during the ${yearNoun(p)}`
        : roster(p) !== null
          ? `${Units(p)} on the roster as read`
          : unstated(p)
            ? listed !== null
              ? `Employees in the ${listed.name} each ${yearNoun(p)}`
              : "Employees, counted once a year"
            : countDays(p)
              ? `Employees on ${govWho(p)}'s count day each ${yearNoun(p)}`
              : `Employees on the last day of the ${yearNoun(p)}`;
};
/** Wages that are pay so far in the year, through the headcount date (Illinois's roster). */
const toDate = (p: PayrollFile) => p.fields.payToDate === true;
/** When pay was paid: "in 2025", or "so far in 2026, through December 13, 2026". */
const paidWhen = (p: PayrollFile, y: PayrollYear) =>
  toDate(p)
    ? `so far in ${yr(p, y.year)}, through ${date(y.headcountDate)}`
    : `in ${yr(p, y.year)}`;
/**
 * The same in a figure's label, where the day is already in the stamp and the exact label: "so far
 * in 2026", "in 2025".
 */
const paidShort = (p: PayrollFile, y: PayrollYear) =>
  toDate(p) ? `so far in ${yr(p, y.year)}` : `in ${yr(p, y.year)}`;
/** The wages column's head: "Wages", or "Pay so far" for pay to date. */
const wagesHead = (p: PayrollFile) => (toDate(p) ? "Pay so far" : "Wages");
/** What the file is, in the stamp: a payroll, or a headcount when it has no pay at all. */
const stampWord = (p: PayrollFile) => (payless(p) ? "Headcount" : "Payroll");
/** Whether the file has a job level (Kansas City's count by department has none). */
export const hasJobs = (p: PayrollFile) => p.fields.jobs !== false;
/**
 * A one-day count on a day the publisher names that isn't the year's last (Kansas City's June
 * counts): the pages name each year's own day, never "the last day of the year".
 */
const countDays = (p: PayrollFile) =>
  p.fields.headcount.kind === "date" &&
  !unstated(p) &&
  p.years.some((y) => y.headcountDate !== y.periodEnd);
/** A file with neither pay rates nor wages paid: no pay figure of any kind (Austin's). */
const payless = (p: PayrollFile) => !p.fields.payRates && !p.fields.wages;
/** "About $7,190", or "Less than $1" when a small sum spread over many people rounds to nothing. */
const eachWords = (total: number, n: number) =>
  total / n < 1 ? "Less than $1" : `About ${money(Math.round(total / n), { style: "exact" })}`;
/** Full-time positions at $150,000 or more, from the salary histogram's bins. */
const salaried150k = (g: PayrollGroup) => g.salaryHist.slice(15).reduce((a, b) => a + b, 0);

/** "state government" or "city government". */
const govWords = (p: PayrollFile) =>
  p.kind === "city" ? "city government" : district(p) ? "District government" : "state government";

/** What a file can't give: pay rates (salaries) or hire dates (tenure), in any year. */
export function missingFields(p: PayrollFile): {
  rates: boolean;
  hires: boolean;
  schedule: boolean;
  temporary: boolean;
  wages: boolean;
  payTypes: boolean;
} {
  return {
    wages: !p.fields.wages,
    payTypes: p.fields.wages && !p.fields.payTypes,
    rates: !p.fields.payRates,
    hires: !p.fields.hireDates,
    schedule: p.fields.schedule.kind === "none",
    temporary: !p.fields.temporary,
  };
}

// ---------- Paths ----------

export function payrollBase(c: Pick<Context, "file" | "scope">): string {
  return `/${scopeBase(c.file, c.scope)}/workforce`;
}
export const agencyHref = (c: Pick<Context, "file" | "scope">, a: { id: string }) =>
  `${payrollBase(c)}/agency/${a.id}/`;
export const divisionHref = (
  c: Pick<Context, "file" | "scope">,
  a: { id: string },
  d: { id: string },
) => `${payrollBase(c)}/agency/${a.id}/${d.id}/`;
export const jobHref = (c: Pick<Context, "file" | "scope">, j: { id: string }) =>
  `${payrollBase(c)}/job/${j.id}/`;
export const jobsHref = (c: Pick<Context, "file" | "scope">) => `${payrollBase(c)}/jobs/`;
/** A title's page, or its row in the list of every title when it has none. */
const jobLink = (c: Context, p: PayrollFile, j: { id: string; name: string }) =>
  pagePlan(p).jobs.has(j.id) ? jobHref(c, j) : `${jobsHref(c)}?q=${encodeURIComponent(j.name)}`;

// ---------- Receipts ----------

function headRows(c: Context, y: PayrollYear): string | undefined {
  return sourceRows(c.data, y.receipts.headcount.sourceId, [], y.receipts.headcount.query);
}
function wageRows(c: Context, y: PayrollYear): string | undefined {
  return sourceRows(c.data, y.receipts.wages.sourceId, [], y.receipts.wages.query);
}
function sourceChips(c: Context, p: PayrollFile, y: PayrollYear): string {
  return chips(
    sourceChip(
      c.data,
      y.receipts.headcount.sourceId,
      `${Units(p)}, ${yr(p, y.year)}`,
      [],
      y.receipts.headcount.query,
      unitOf(p)[1],
    ),
    // A file with no wages paid has no wage receipt to show.
    !hasWages(p)
      ? ""
      : sourceChip(
          c.data,
          y.receipts.wages.sourceId,
          `Wages, ${yr(p, y.year)}`,
          [],
          y.receipts.wages.query,
          "wages",
        ),
  );
}

// ---------- The org card: one group with its histograms ----------

function scheduleMix(p: PayrollFile, g: PayrollGroup, idWords: string): string {
  const f = p.fields.schedule;
  if (f.kind === "none") return "";
  const s = g.schedule;
  const total = s.fullTime + s.partTime + s.other;
  if (total === 0) return "";
  const share = (n: number) => percent(n / total);
  const names =
    f.kind === "proxy"
      ? f.labels
      : { fullTime: "Full-time", partTime: "Part-time", other: "Intermittent and other" };
  // A group the file's stand-in never fills is left out, not shown as 0%; so is a published
  // third kind ("Intermittent and other") that no year of the file has anyone in.
  const neverOther = f.kind === "published" && p.years.every((y) => y.schedule.other === 0);
  const parts = (["fullTime", "partTime", "other"] as const)
    .filter((k) => names[k] !== null && !(k === "other" && neverOther))
    .map((k) => ({ label: names[k] ?? "", value: esc(share(s[k])), amount: s[k] }));
  const bar = mixBar(
    parts,
    `${parts.map((x) => `${count(x.amount)} ${x.label.toLowerCase()}`).join(", ")}${idWords}`,
  );
  const from =
    f.kind === "proxy"
      ? `<p class="cap">The file has no full- or part-time field; this is ${esc(f.from)}.</p>`
      : "";
  const temp = p.fields.temporary
    ? `<p class="cap">${esc(percent(g.n > 0 ? g.temporary / g.n : 0))} are in temporary, seasonal or limited-term appointments.</p>`
    : "";
  return `<div class="pr-mix"><h4 class="hist-title">Schedule</h4>${bar}${from}${temp}</div>`;
}

function groupCharts(
  p: PayrollFile,
  g: PayrollGroup,
  id: string,
  who: string,
  missing: { rates: boolean; hires: boolean },
): string {
  const ten = missing.hires
    ? ""
    : histogram(
        `${id}-tenure`,
        "Years since hire",
        g.tenureHist.map((n, i) => ({
          label: `${TENURE_BIN_LABELS[i]} ${i === 0 ? "year" : "years"}`,
          amount: n,
          text: nOf(n, ...unitOf(p)),
        })),
        g.averageTenure === null
          ? "No hire dates."
          : `The average employee was hired <b>${esc(String(g.averageTenure))} years</b> ago.`,
        ["Years since hire", "Employees"],
      );
  const sal = missing.rates
    ? ""
    : histogram(
        `${id}-salary`,
        "Full-time salary",
        g.salaryHist.map((n, i) => ({
          label: SALARY_BIN_LABELS[i] ?? "",
          amount: n,
          text: nOf(n, "full-time position", "full-time positions"),
        })),
        g.salary === null
          ? "No full-time positions."
          : `The average full-time salary is <b>${esc(money(g.salary.average, { style: "exact" }))}</b> a year.`,
        ["Full-time salary from", "Positions"],
      );
  const mix = scheduleMix(p, g, who);
  return ten + sal + mix === "" ? "" : `<div class="pr-charts">${ten}${sal}${mix}</div>`;
}

interface OrgCardProps {
  id: string;
  title: string;
  group: PayrollGroup;
  /** The figures across the top. */
  stats: { label: string; display: Display; exactLabel: string; receipt?: string | undefined }[];
  /** What the file never publishes, and where the definitions say so. */
  file: PayrollFile;
  defsHref: string;
  cap?: string;
  /** Add "Hover or tap any bar" to the caption, when the card has bars to tap. */
  barHint?: true;
  foot?: string;
  control?: string;
  /** An agency's, division's or title's page: the short line on what the file lacks. */
  short?: true;
}

/**
 * Said once, in the org card: what the file has no figures for, with the definitions' link. On an
 * agency's, division's or title's page (`short`) only what the file doesn't publish: the tab says
 * what that costs and how the count is dated, and the page's own line under its title dates it.
 */
function missingLine(p: PayrollFile, defsHref: string, short = false): string {
  const m = missingFields(p);
  // Exactly the fields the file lacks. Rates published without a full- or part-time field are
  // rates, not a missing field: the missing one is the schedule, which then also costs salaries.
  const noSchedule = p.fields.ratesWithoutSchedule === true;
  const gone = [
    m.wages ? ["wages paid", "wage, overtime or people-paid figures"] : null,
    m.payTypes ? ["split into regular, overtime and other pay", "overtime figures"] : null,
    m.rates && !noSchedule ? ["pay rates", "salaries"] : null,
    noSchedule
      ? ["full- or part-time field", "full-time salaries or full- and part-time counts"]
      : m.schedule
        ? ["full- or part-time field", "full- and part-time counts"]
        : null,
    m.hires ? ["hire dates", "years of service"] : null,
    m.temporary ? ["appointment type", "counts of temporary appointments"] : null,
    hasJobs(p) ? null : [jobsWord(p), `lists or pages of ${jobsWord(p)}`],
  ].filter((x): x is string[] => x !== null);
  const r = roster(p);
  const y = lastOf(p.years);
  const average = averageOf(p);
  const listed = snap(p);
  const day =
    average !== null
      ? ` These are the average of each ${yearNoun(p)}'s ${averagedOver(p).replace(/^its /, "")}, as ${average.by} reports them, not a count on any day.`
      : budgetCount(p)
        ? ` These are ${unitOf(p)[1]} for each ${yearNoun(p)}, as ${govWho(p)}'s budget lists them, not a count of people on any day.`
        : r !== null
          ? ` ${capitalFirst(govWho(p))} replaces its roster ${CADENCE[r.cadence]}; these are the ${unitOf(p)[1]} on ${r.asOf !== undefined ? `the roster as of ${monthWords(r.asOf)}, ${r.updated === "read" ? "read on" : "published"} ${date(y.headcountDate)}` : r.updated === "read" ? `it as read on ${date(y.headcountDate)}` : `the roster last updated ${date(y.headcountDate)}`}.`
          : unstated(p)
            ? listed !== null
              ? ` ${capitalFirst(govWho(p))} lists its employees ${SNAP_CADENCE[listed.cadence]} and doesn't publish the day of each list; the site reads the ${listed.name} of each ${yearNoun(p)}.`
              : ` Employees are counted once a year; ${govWho(p)} doesn't publish the date.`
            : "";
  // What a count is not (an average, a budget's positions) stays on every page; a roster's day
  // and cadence are the tab's to explain.
  const dayShort = averageOf(p) !== null || budgetCount(p) ? day : "";
  if (short) {
    if (gone.length === 0)
      return dayShort === ""
        ? ""
        : `<p class="cap pr-missing">${esc(dayShort.trim())} <a href="${esc(defsHref)}">How we count</a></p>`;
  }
  if (gone.length === 0)
    return day === ""
      ? ""
      : `<p class="cap pr-missing">${esc(day.trim())} <a href="${esc(defsHref)}">How we count</a></p>`;
  const list = (xs: string[], and: string) =>
    xs.length === 1 ? firstOf(xs) : `${xs.slice(0, -1).join(", ")} ${and} ${lastOf(xs)}`;
  const nos = list(
    gone.map((g) => `no ${firstOf(g)}`),
    "and",
  );
  // What it does publish, where that's the point: "publishes salaries but no wages paid",
  // "publishes pay rates but no full- or part-time field", "publishes gross pay only, with...".
  const has = [m.wages && !m.rates ? "salaries" : null, noSchedule ? "pay rates" : null].filter(
    (x): x is string => x !== null,
  );
  const lead =
    has.length > 0
      ? `${list(has, "and")} but ${nos}`
      : m.payTypes
        ? `gross pay only, with ${nos}`
        : nos;
  if (short)
    return `<p class="cap pr-missing">The ${payless(p) ? "file" : "payroll file"} from ${esc(publisherOf(p))} publishes ${esc(lead)}.${esc(dayShort)} <a href="${esc(defsHref)}">How we count</a></p>`;
  const what = `${lead}, so there are no ${list(
    gone.map((g) => itemAt(g, 1)),
    "or",
  )} here${m.rates && !m.wages ? (toDate(p) ? `: pay figures are pay ${paidWhen(p, lastOf(p.years))}` : ": pay figures are the wages paid in the year") : ""}`;
  return `<p class="cap pr-missing">The ${payless(p) ? "file" : "payroll file"} from ${esc(publisherOf(p))} publishes ${esc(what)}.${esc(day)} <a href="${esc(defsHref)}">How we count</a></p>`;
}

function orgCard(p: OrgCardProps): string {
  // Figures the key figures above already show are left out, so a card can have none.
  const stats =
    p.stats.length === 0
      ? ""
      : nstats(
          p.stats.map((s) => ({
            label: s.label,
            value: figure({
              display: s.display,
              label: s.exactLabel,
              size: "large",
              receipt: s.receipt,
            }),
          })),
        );
  const charts = groupCharts(p.file, p.group, p.id, ` in ${p.title}`, missingFields(p.file));
  return card({
    id: p.id,
    title: p.title,
    cap:
      p.barHint && charts !== ""
        ? `${p.cap ?? ""} Hover or tap any bar for the count.`.trim()
        : p.cap,
    control: p.control,
    className: "pr-org",
    body: `${stats}${missingLine(p.file, p.defsHref, p.short === true)}${charts}`,
    foot: p.foot,
  });
}

/** The standard four figures for an agency, division or job (by the file's own level names). */
function groupStats(
  p: PayrollFile,
  y: PayrollYear,
  g: PayrollGroup,
  titles: number | null,
): OrgCardProps["stats"] {
  const on = date(y.headcountDate);
  const average: OrgCardProps["stats"][number] | null = payless(p)
    ? null
    : {
        label: "Average full-time salary",
        display: g.salary === null ? { kind: "not_applicable" } : dollars(g.salary.average),
        exactLabel: `Average full-time salary, ${yr(p, y.year)}`,
      };
  const stats: (OrgCardProps["stats"][number] | null)[] = [
    {
      label: headLabel(p, y),
      display: show(v(g.n), "count"),
      exactLabel: `${headLabel(p, y)}, ${g.name}`,
    },
    hasWages(p)
      ? {
          label: `Paid to them ${paidShort(p, y)}`,
          display: show(v(g.wages)),
          exactLabel: `${toDate(p) ? "Pay" : "Wages paid"} ${paidWhen(p, y)} ${toPeople(p, y)}`,
        }
      : average,
    titles === null || !hasJobs(p)
      ? hasPayTypes(p)
        ? {
            label: "Overtime",
            display: show(v(g.overtime)),
            exactLabel: `Overtime paid in ${yr(p, y.year)}`,
          }
        : hasWages(p)
          ? {
              label: `Average paid ${paidShort(p, y)}`,
              display: dollars(Math.round(g.wages / g.n)),
              exactLabel: `${toDate(p) ? "Pay" : "Wages paid"} ${paidWhen(p, y)} divided by the ${nOf(g.n, "person", "people")} ${when(p, y)}`,
            }
          : payless(p)
            ? null
            : {
                label: "Full-time positions",
                display: show(v(g.salary?.count ?? 0), "count"),
                exactLabel: `Full-time positions with a salary, ${yr(p, y.year)}`,
              }
      : {
          label: Jobs(p),
          display: show(v(titles), "count"),
          exactLabel: Jobs(p),
        },
    missingFields(p).rates && !hasWages(p)
      ? null
      : missingFields(p).rates
        ? {
            label: `Average paid ${paidShort(p, y)}`,
            display: dollars(Math.round(g.wages / g.n)),
            exactLabel: `${toDate(p) ? "Pay" : "Wages paid"} ${paidWhen(p, y)} divided by the ${nOf(g.n, "person", "people")} ${p.fields.headcount.kind === "year" ? `who held a position during ${yr(p, y.year)}` : unstated(p) || roster(p) !== null ? when(p, y) : `on the payroll on ${on}`}`,
          }
        : {
            label: "Median full-time salary",
            display: g.salary === null ? { kind: "not_applicable" } : dollars(g.salary.median),
            exactLabel: `Median full-time salary, ${asOf(p, y)}`,
          },
  ];
  return stats.filter((x) => x !== null);
}

const titlesOf = (jobs: readonly unknown[], other: PayrollFolded | null) =>
  jobs.length + (other?.groups ?? 0);

// ---------- Rows ----------

function foldedLine(
  p: PayrollFile,
  f: PayrollFolded | null,
  noun: readonly [string, string],
): string {
  if (f === null) return "";
  return `<p class="cap">Plus ${esc(nOf(f.groups, noun[0], noun[1]))} with fewer than ${f.under} ${p.labels.headcount === undefined ? "people" : unitOf(p)[1]} each (${esc(nOf(f.n, ...unitOf(p)))}${hasWages(p) ? `, ${esc(money(f.wages))} in ${toDate(p) ? "pay so far" : "wages"}` : ""}), counted together and not listed by name.</p>`;
}

/** Whole dollars, as a cell: "$85,796", or a dash. */
/** The pay column: median full-time salary, or the average paid when the file has no rates. */
const payHead = (p: PayrollFile) => (missingFields(p).rates ? "Average paid" : "Median salary");
/** The pay column, or none for a file with neither pay rates nor wages paid. */
const noPay = (p: PayrollFile) => missingFields(p).rates && !hasWages(p);
const payHeads = (p: PayrollFile) => (noPay(p) ? [] : [payHead(p)]);
const payCells = (
  p: PayrollFile,
  g: { n: number; wages: number; salary: { median: number } | null },
) => (noPay(p) ? [] : [payCell(p, g)]);
const payCell = (
  p: PayrollFile,
  g: { n: number; wages: number; salary: { median: number } | null },
) =>
  missingFields(p).rates ? salaryCell(Math.round(g.wages / g.n)) : salaryCell(g.salary?.median);
/**
 * The line under a name: its median salary; the average paid where the file has wages but no
 * rates; nothing where the file can't give either (the org card says why once, not on every row).
 */
const salaryWords = (
  p: PayrollFile,
  j: { n: number; wages: number; salary: { median: number } | null },
): string | null =>
  j.salary !== null
    ? `Median salary ${esc(money(j.salary.median, { style: "exact" }))}`
    : p.fields.ratesWithoutSchedule === true || (missingFields(p).rates && !hasWages(p))
      ? null
      : missingFields(p).rates
        ? `${toDate(p) ? "Average pay so far" : "Average paid"} ${esc(money(Math.round(j.wages / Math.max(1, j.n)), { style: "exact" }))}`
        : "No full-time positions";
const salaryCell = (n: number | null | undefined) =>
  n === null || n === undefined ? "–" : esc(money(n, { style: "exact" }));
const shareCell = (part: number, whole: number) => esc(percent(whole > 0 ? part / whole : 0));
/** The wage and overtime-share columns, or none for a file with no wages paid. */
const wageHeads = (p: PayrollFile) => [
  ...(hasWages(p) ? [wagesHead(p)] : []),
  ...(hasPayTypes(p) ? ["Overtime share"] : []),
];
const wageCells = (p: PayrollFile, g: { wages: number; overtime: number }) => [
  ...(hasWages(p) ? [esc(money(g.wages))] : []),
  ...(hasPayTypes(p) ? [shareCell(g.overtime, g.wages)] : []),
];

/**
 * A plain table: no popover per figure, so a page of a few hundred rows stays light. The first
 * cell of each row is its header. Rows past `fold` hide until the reader asks for all (the sort
 * tables' "Show all" control, which works without JavaScript).
 */
function plainTable(p: {
  caption: string;
  heads: readonly string[];
  rows: readonly (readonly string[])[];
  fold?: number;
  noun?: string;
  id?: string;
}): string {
  const cut = p.fold !== undefined && p.rows.length > p.fold + 4 ? p.fold : null;
  const body = p.rows
    .map(
      ([head, ...cells], i) =>
        `<tr${cut !== null && i >= cut ? ' class="st-x"' : ""}><th scope="row">${head}</th>${cells.map((x) => `<td>${x}</td>`).join("")}</tr>`,
    )
    .join("");
  const heads = p.heads.map((h) => `<th scope="col">${esc(h)}</th>`).join("");
  const table = `<div class="st-wrap" tabindex="0" role="region" aria-label="${esc(p.caption)}"><table class="st-table pr-table"${p.id === undefined ? "" : ` id="${esc(p.id)}"`}><caption class="sr">${esc(p.caption)}</caption><thead><tr>${heads}</tr></thead><tbody>${body}</tbody></table></div>`;
  if (cut === null) return table;
  return `<div class="fold">${table}<label class="st-more"><input class="st-more-in" type="checkbox"><span class="st-more-off">Show all ${count(p.rows.length)} ${esc(p.noun ?? "rows")}</span><span class="st-more-on">Show the first ${cut}</span></label></div>`;
}

/** Job titles inside an agency or division: people, salary, wages, overtime share. */
function leafTable(
  c: Context,
  p: PayrollFile,
  leaves: readonly PayrollLeaf[],
  where: string,
  fold: number,
): string {
  return plainTable({
    caption: `${Jobs(p)}, ${where}`,
    heads: [capital(jobOne(p)), headWord(p), ...payHeads(p), ...wageHeads(p)],
    rows: leaves.map((l) => [
      pagePlan(p).jobs.has(l.id)
        ? `<a href="${esc(jobHref(c, l))}">${esc(l.name)}</a>`
        : esc(l.name),
      esc(count(l.n)),
      ...payCells(p, l),
      ...wageCells(p, l),
    ]),
    fold,
    noun: jobsWord(p),
  });
}

// ---------- Key figures ----------

function keyFigures(c: Context, p: PayrollFile): string {
  const y = lastOf(p.years);
  const prev = p.years.at(-2);
  const than = prev === undefined ? "" : yr(p, prev.year);
  const chg = (a: number, b: number | undefined) =>
    prev === undefined || b === undefined ? null : compare(a, b, than);
  const share = y.wages.total > 0 ? y.wages.overtime / y.wages.total : 0;
  const prevShare =
    prev === undefined || prev.wages.total === 0 ? null : prev.wages.overtime / prev.wages.total;
  const headTile: Kpi = {
    display: show(v(y.headcount), "count"),
    label: headLabel(p, y),
    exactLabel: headLabel(p, y),
    receipt: headRows(c, y),
    change: chg(y.headcount, prev?.headcount),
    accent: true,
  };
  // A file with neither wages nor salaries: the headcount and how it divides.
  if (!hasWages(p) && y.fullTimeSalary === null) {
    const L = p.latest;
    return kpis(`${stampWord(p)}, ${roster(p) === null ? y.label : rosterWords(p, y)}`, [
      headTile,
      {
        display: show(v(realAgencies(p).length + (L.otherAgencies?.groups ?? 0)), "count"),
        label: orgWords(p).all,
        exactLabel: `${orgWords(p).all} with ${unitOf(p)[1]}, ${yr(p, L.year)}`,
      },
      ...(hasJobs(p)
        ? [
            {
              display: show(v(L.jobs.length + (L.otherJobs?.groups ?? 0)), "count"),
              label: Jobs(p),
              exactLabel: `${Jobs(p)} held, ${yr(p, L.year)}`,
            },
          ]
        : []),
    ]);
  }
  // A file of salaries alone leads with the headcount and its salaries.
  if (!hasWages(p) && y.fullTimeSalary !== null)
    return kpis(`${stampWord(p)}, ${roster(p) === null ? y.label : rosterWords(p, y)}`, [
      headTile,
      {
        display: dollars(y.fullTimeSalary.median),
        label: "Median full-time salary",
        exactLabel: `Median full-time salary, ${yr(p, y.year)}`,
        receipt: headRows(c, y),
        change: chg(y.fullTimeSalary.median, prev?.fullTimeSalary?.median),
      },
      {
        display: dollars(y.fullTimeSalary.average),
        label: "Average full-time salary",
        exactLabel: `Average full-time salary, ${yr(p, y.year)}`,
        receipt: headRows(c, y),
        change: chg(y.fullTimeSalary.average, prev?.fullTimeSalary?.average),
      },
      {
        display: show(v(y.fullTimeSalary.count), "count"),
        label: "Full-time positions",
        exactLabel: `Full-time positions with a salary, ${yr(p, y.year)}`,
        receipt: headRows(c, y),
      },
    ]);
  const tiles: Kpi[] = [
    {
      display: show(v(y.headcount), "count"),
      label: headLabel(p, y),
      exactLabel: headLabel(p, y),
      receipt: headRows(c, y),
      change: chg(y.headcount, prev?.headcount),
      accent: true,
    },
    y.fullTimeSalary === null
      ? {
          display: dollars(y.medianWagesPaid),
          label: `${toDate(p) ? "Median pay" : "Median wages paid"} ${paidShort(p, y)}`,
          exactLabel: toDate(p)
            ? `Median pay ${paidWhen(p, y)}, everyone on the roster paid anything`
            : `Median wages paid, everyone paid in ${yr(p, y.year)}`,
          receipt: wageRows(c, y),
          change: chg(y.medianWagesPaid, prev?.medianWagesPaid),
        }
      : {
          display: dollars(y.fullTimeSalary.median),
          label: "Median full-time salary",
          exactLabel: `Median full-time salary, ${asOf(p, y)}`,
          receipt: headRows(c, y),
          change: chg(y.fullTimeSalary.median, prev?.fullTimeSalary?.median),
        },
    {
      display: show(v(y.wages.total)),
      label: toDate(p) ? `Pay ${paidShort(p, y)}` : `Wages paid in ${yr(p, y.year)}`,
      exactLabel: toDate(p) ? `Pay ${paidWhen(p, y)}` : `Wages paid, ${y.label}`,
      receipt: wageRows(c, y),
      change: chg(y.wages.total, prev?.wages.total),
    },
    hasPayTypes(p)
      ? {
          display: show(v(share), "percent"),
          label: "Of wages were overtime",
          exactLabel: `Overtime as a share of wages, ${yr(p, y.year)}`,
          receipt: wageRows(c, y),
          sub: `${esc(money(y.wages.overtime))} in overtime${prevShare === null ? "" : `; ${esc(percent(prevShare))} in ${esc(than)}`}`,
        }
      : {
          display: show(v(y.paid150k), "count"),
          label: `Paid $150,000 or more ${paidShort(p, y)}`,
          exactLabel: `People paid $150,000 or more ${paidWhen(p, y)}`,
          receipt: wageRows(c, y),
          change: chg(y.paid150k, prev?.paid150k),
        },
  ];
  return kpis(`${stampWord(p)}, ${roster(p) === null ? y.label : rosterWords(p, y)}`, tiles);
}

// ---------- Trend and by year ----------

/**
 * The shared inflation label names every year "fiscal" ("in fiscal 2025 dollars"); a calendar-year
 * payroll file's years are calendar years, so its chart says "in 2025 dollars".
 */
function calendarWords(p: PayrollFile, html: string): string {
  return p.yearBasis.kind === "calendar"
    ? html
        .replace(/fiscal(\u00a0| |&nbsp;)(\d{4}) dollars/g, "$2 dollars")
        .replace(/Prices begin in fiscal(\u00a0| |&nbsp;)(\d{4})/g, "Prices begin in $2")
    : html;
}

function trendCards(c: Context, p: PayrollFile): string {
  // One year, or one roster: nothing to trace or compare.
  if (oneYear(p)) return "";
  const first = firstOf(p.years);
  const last = lastOf(p.years);
  const employees = card({
    id: "pr-trend",
    title: `${peopleWord(p)} since ${yr(p, first.year)}`,
    cap: `${eachYearPeople(p)}. ${esc(compare(last.headcount, first.headcount, yr(p, first.year))?.text ?? "")}.`,
    body: trendChart({
      id: "pr-trend-employees",
      title: trendTitle(p),
      points: p.years.map((y) => ({ year: y.year, amount: v(y.headcount) })),
      valueLabel: peopleWord(p),
      format: "number",
      level: 3,
    }),
  });
  if (!hasWages(p)) {
    const pts = p.years.filter((y) => y.fullTimeSalary !== null);
    if (pts.length < 2) return employees;
    return grid(
      2,
      employees,
      card({
        id: "pr-salaries",
        title: "Median full-time salary each year",
        cap: "The file publishes salaries, not wages paid: each year's median annual salary of its full-time positions.",
        body: trendChart({
          id: "pr-trend-salary",
          title: "Median full-time salary",
          points: pts.map((y) => ({
            year: y.year,
            amount: v(must(y.fullTimeSalary, "y.fullTimeSalary").median),
          })),
          valueLabel: "Median full-time salary",
          level: 3,
        }),
      }),
    );
  }
  const wages = card({
    id: "pr-wages",
    title: "Wages paid each year",
    cap: hasPayTypes(p)
      ? "Everyone paid during the year, including people who left: regular pay, overtime and other pay."
      : "Everyone paid during the year, including people who left: gross pay, as the file gives it.",
    body: calendarWords(
      p,
      trendPair(c.data, {
        id: "pr-trend-wages",
        title: "Wages paid",
        points: p.years.map((y) => ({ year: y.year, amount: v(y.wages.total) })),
        valueLabel: "Wages",
        fy:
          p.yearBasis.kind === "calendar"
            ? { startMonth: 1, endMonth: 12 }
            : {
                startMonth: p.yearBasis.startMonth,
                endMonth: ((p.yearBasis.startMonth + 10) % 12) + 1,
              },
        level: 3,
      }),
    ),
  });
  return grid(2, employees, wages);
}

function byYearTable(c: Context, p: PayrollFile): string {
  // One row would only repeat the key figures.
  if (oneYear(p)) return "";
  const w = hasWages(p);
  const rates = !missingFields(p).rates;
  const fte = p.years.some((y) => y.fte !== null);
  const all: ({ head: string; cell: (y: PayrollYear) => string } | null)[] = [
    {
      head: peopleWord(p),
      cell: (y) => count(y.headcount),
    },
    ...(fte
      ? [
          {
            head: "Full-time equivalent",
            cell: (y: PayrollYear) => (y.fte === null ? "–" : count(Math.round(y.fte))),
          },
        ]
      : []),
    ...(w ? [{ head: "Wages", cell: (y: PayrollYear) => money(y.wages.total) }] : []),
    ...(hasPayTypes(p)
      ? [
          { head: "Overtime", cell: (y: PayrollYear) => money(y.wages.overtime) },
          { head: "Other pay", cell: (y: PayrollYear) => money(y.wages.other) },
        ]
      : []),
    rates
      ? {
          head: "Median full-time salary",
          cell: (y: PayrollYear) =>
            y.fullTimeSalary === null ? "–" : money(y.fullTimeSalary.median, { style: "exact" }),
        }
      : w
        ? {
            head: "Median wages paid",
            cell: (y: PayrollYear) => money(y.medianWagesPaid, { style: "exact" }),
          }
        : null,
    ...(rates && !w
      ? [
          {
            head: "Average full-time salary",
            cell: (y: PayrollYear) =>
              y.fullTimeSalary === null ? "–" : money(y.fullTimeSalary.average, { style: "exact" }),
          },
        ]
      : []),
    ...(w ? [{ head: "Paid $100K or more", cell: (y: PayrollYear) => count(y.paid100k) }] : []),
  ];
  const cols = all.filter((col) => col !== null);
  const rows = [...p.years]
    .reverse()
    .map(
      (y) =>
        `<tr><th scope="row">${esc(yr(p, y.year))}</th>${cols.map((col) => `<td class="st-num">${esc(col.cell(y))}</td>`).join("")}</tr>`,
    )
    .join("");
  const table = `<div class="st-wrap" tabindex="0" role="region" aria-label="The payroll by year"><table class="st-table"><caption class="sr">The payroll by year</caption><thead><tr><th scope="col">Year</th>${cols.map((col) => `<th scope="col" class="st-num">${esc(col.head)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`;
  return card({
    id: "pr-years",
    title: "By year",
    cap: `${eachYearPeople(p)}${fte ? ", with their full-time equivalents" : ""}${w ? (toDate(p) ? "; pay so far in the year" : "; wages for the whole year") : ""}. ${esc(p.definitions.wages)}`,
    body: table,
    foot: sourceChips(c, p, lastOf(p.years)),
  });
}

// ---------- Agencies, overtime, job titles ----------

function agencyCard(c: Context, p: PayrollFile): string {
  const L = p.latest;
  const w = orgWords(p);
  const real = realAgencies(p).length;
  const groupings = p.groupings ?? [];
  const rows = plainTable({
    caption: capital(w.many),
    heads: [
      capital(w.one),
      headWord(p),
      ...payHeads(p),
      ...wageHeads(p),
      ...(hasJobs(p) ? [Jobs(p)] : []),
    ],
    // The publisher's groupings follow the agencies, marked, never ranked among them.
    rows: [...realAgencies(p), ...L.agencies.filter((a) => groupingOf(p, a.id) !== null)].map(
      (a) => [
        `<a href="${esc(agencyHref(c, a))}">${esc(a.name)}</a>${groupingOf(p, a.id) === null ? "" : ` <span class="cap">(${esc(govWho(p))}'s grouping, not an agency)</span>`}`,
        esc(count(a.n)),
        ...payCells(p, a),
        ...wageCells(p, a),
        ...(hasJobs(p) ? [esc(count(titlesOf(a.jobs, a.otherJobs)))] : []),
      ],
    ),
    fold: 15,
    noun: groupings.length === 0 ? w.many : "rows",
  });
  // What an agency's page adds; a file with nothing but counts still has each year's.
  const opens = [
    p.latest.agencies.some((a) => a.divisions !== null) ? divsWord(p) : null,
    hasJobs(p) ? jobsWord(p) : null,
    p.fields.payRates ? "salaries" : payless(p) ? null : "pay",
    p.fields.hireDates ? "years of service" : null,
  ]
    .filter((x) => x !== null)
    .join(", ")
    .replace(/, ([^,]+)$/, " and $1");
  const open =
    opens !== ""
      ? `Open one for its ${opens}.`
      : oneYear(p)
        ? ""
        : `Open one for its ${unitOf(p)[1]} in each ${yearNoun(p)}.`;
  // The count above includes the small ones counted together; the table lists the rest.
  const listed =
    L.otherAgencies === null && groupings.length === 0
      ? ""
      : `The ${nOf(real, w.one, w.many)} with 3 or more ${p.labels.headcount === undefined ? "people" : unitOf(p)[1]} are listed${groupings.length === 0 ? "" : `, then ${govWho(p)}'s groupings`}. `;
  const wagesWords = !hasWages(p)
    ? ""
    : p.fields.headcount.kind === "year"
      ? " Wages are the year's, paid to the people who held a position during it."
      : toDate(p)
        ? ` Pay is ${paidWhen(p, lastOf(p.years))}, for the people on the roster.`
        : roster(p) !== null
          ? " Wages are as the file gives them for the people on the roster."
          : countDays(p)
            ? " Wages are the year's, paid to the people on the payroll on its count day."
            : " Wages are the year's, paid to the people on the payroll on its last day.";
  return card({
    id: "pr-agencies",
    // The same count as the key figure above: the small ones counted together are in it.
    title: nOf(real + (L.otherAgencies?.groups ?? 0), w.one, w.many),
    cap: `${listed}${open}${wagesWords}`.trim(),
    body: `${rows}${foldedLine(p, L.otherAgencies, [w.allOne, w.allMany])}${groupings
      .map(
        (g) =>
          `<p class="cap">${esc(L.agencies.find((a) => a.id === g.agency)?.name ?? "")}: ${esc(g.note)}</p>`,
      )
      .join("")}`,
  });
}

function overtimeCards(c: Context, p: PayrollFile): string {
  if (!hasPayTypes(p)) return "";
  const y = lastOf(p.years);
  const byOt = [...y.agencies]
    .filter((a) => a.overtime > 0)
    .sort((a, b) => b.overtime - a.overtime);
  const maxA = Math.max(1, ...byOt.map((a) => a.overtime));
  const ids = new Set(p.latest.agencies.map((a) => a.id));
  const agencies = card({
    id: "pr-overtime",
    title: "Most overtime, by agency",
    cap: `Overtime paid ${esc(paidWhen(p, y))} ${esc(toPeople(p, y))}, and its share of their ${toDate(p) ? "pay" : "wages"}.`,
    body: barRows(
      byOt.slice(0, 8).map((a): BarRow => ({
        name: esc(a.name),
        small: `${esc(percent(a.wages > 0 ? a.overtime / a.wages : 0))} of its wages · ${esc(nOf(a.n, ...unitOf(p)))}`,
        display: show(v(a.overtime)),
        exactLabel: `Overtime, ${a.name}, ${yr(p, y.year)}`,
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
    title: `Most overtime, by ${jobOne(p)}`,
    cap: `${Jobs(p)} with 10 or more people; the line under each is overtime for each person.`,
    body: barRows(
      jobs.map((j): BarRow => ({
        name: esc(j.name),
        small: `${esc(eachWords(j.overtime, j.n))} each · ${esc(nOf(j.n, ...unitOf(p)))}`,
        display: show(v(j.overtime)),
        exactLabel: `Overtime, ${j.name}, ${yr(p, y.year)}`,
        receipt: wageRows(c, y),
        bar: j.overtime / maxJ,
        href: jobLink(c, p, j),
      })),
      "pr-rows",
    ),
  });
  return grid(2, agencies, titles);
}

// ---------- Breakdowns: county, bargaining unit, tier ----------

/** One breakdown's card: its values largest first, then the people counted together. */
function breakdownCard(
  c: Context,
  p: PayrollFile,
  kind: BreakdownKind,
  b: PayrollBreakdown,
): string {
  const y = lastOf(p.years);
  const unit = unitOf(p);
  const rows = plainTable({
    caption: `${capital(unit[1])} by ${b.label.one}, ${yr(p, y.year)}`,
    heads: [
      capital(b.label.one),
      headWord(p),
      ...payHeads(p),
      ...(hasWages(p) ? [wagesHead(p)] : []),
    ],
    rows: b.rows.map((r) => {
      const g = {
        n: r.n,
        wages: r.wages,
        salary: r.medianSalary === null ? null : { median: r.medianSalary },
      };
      return [
        esc(r.name),
        esc(count(r.n)),
        ...payCells(p, g),
        ...(hasWages(p) ? [esc(money(r.wages))] : []),
      ];
    }),
    fold: 12,
    noun: b.label.many,
  });
  const restLine = (r: PayrollBreakdownRest | null, what: string): string =>
    r === null
      ? ""
      : `<p class="cap">${what} (${esc(nOf(r.n, ...unit))})${!hasWages(p) ? "" : r.wages === null ? `; their ${toDate(p) ? "pay" : "wages"} aren't shown, as they are fewer than ${MIN_GROUP}` : `, ${esc(money(r.wages))} in ${toDate(p) ? "pay so far" : "wages"}`}.</p>`;
  const other =
    b.other === null
      ? ""
      : restLine(
          b.other,
          `Plus ${esc(nOf(b.other.groups, b.label.one, b.label.many))} with fewer than ${MIN_GROUP} ${unit[1]} each, counted together and not listed by name`,
        );
  const unknown = restLine(b.unknown, `No ${esc(b.label.one)} in the file`);
  // Without pay rates the pay column is the average paid: say what it averages.
  const pay =
    missingFields(p).rates && hasWages(p) ? " Average paid is wages for each person." : "";
  return card({
    id: `pr-by-${kind}`,
    title: `By ${b.label.one}`,
    cap: `${esc(capital(unit[1]))} ${esc(when(p, y))} by their main position's ${esc(b.label.one)} (the file's ${esc(b.field)} column).${pay}${b.note === undefined ? "" : ` ${esc(b.note)}`}`,
    body: `${rows}${other}${unknown}`,
    foot: sourceChips(c, p, y),
  });
}

/** The latest year by county, bargaining unit and tier, side by side, where the file has them. */
function breakdownCards(c: Context, p: PayrollFile): string {
  const b = p.latest.breakdowns;
  if (b === undefined) return "";
  const one = (k: BreakdownKind): string => {
    const x = b[k];
    return x === undefined ? "" : breakdownCard(c, p, k, x);
  };
  // Two columns, so each table keeps its four columns: the short tier above the county list,
  // beside the bargaining units.
  return grid(2, stack(one("tier"), one("county")), one("union"));
}

function jobsSearch(c: Context, p: PayrollFile): string {
  return searchField({
    id: "pr-find",
    label: `Find a ${jobOne(p)}`,
    placeholder:
      p.labels.job.one === "job title"
        ? "Corrections officer, nurse, trooper…"
        : `Type part of a ${jobOne(p)}…`,
    action: jobsHref(c),
  });
}

function topJobsCard(c: Context, p: PayrollFile): string {
  if (!hasJobs(p)) return "";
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
    title: Jobs(p),
    cap: `${esc(nOf(L.jobs.length, jobOne(p), jobsWord(p)))} have 3 or more people. The most common are below; <a href="${esc(jobsHref(c))}">see every one</a>.`,
    body: `${jobsSearch(c, p)}${barRows(
      top.map((j): BarRow => ({
        name: esc(j.name),
        small: [
          payless(p) ? null : salaryWords(p, j),
          j.agencies[0] === undefined
            ? null
            : groupingOf(p, j.agencies[0].id) !== null
              ? `listed under ${esc(j.agencies[0].name)}`
              : `most at ${esc(j.agencies[0].name)}`,
        ]
          .filter((x) => x !== null)
          .join(" · "),
        display: show(v(j.n), "count"),
        exactLabel: `${Units(p)}, ${j.name}`,
        bar: j.n / max,
        href: jobLink(c, p, j),
      })),
      "pr-rows",
    )}`,
  });
  const highest = card({
    id: "pr-paid",
    title: `Highest-paid ${jobsWord(p)}`,
    cap: `Median full-time salary, ${jobsWord(p)} with 5 or more full-time positions.`,
    body: barRows(
      paid.map((j): BarRow => ({
        name: esc(j.name),
        small: esc(nOf(j.n, ...unitOf(p))),
        display: dollars(j.salary?.median ?? 0),
        exactLabel: `Median full-time salary, ${j.name}`,
        bar: (j.salary?.median ?? 0) / maxP,
        href: jobLink(c, p, j),
      })),
      "pr-rows",
    ),
  });
  // No pay rates, no ranking by salary.
  return missingFields(p).rates ? common : grid(2, common, highest);
}

// ---------- Compared with Census, and what the files can't show ----------

/** Census's per-1,000 figure for the state government, and the national median of states. */
function censusStrip(c: Context, p: PayrollFile): string {
  const wf = layerFiles(c.data, "workforce");
  const own = wf.get(p.placeId);
  // The District's one government is Census's state and local; every other state's is its own.
  const scope =
    p.kind === "city" ? "city_government" : district(p) ? "state_and_local" : "state_government";
  // The latest year both count: a payroll file can end before Census's latest survey.
  const payrollYears = new Set(p.years.map((y) => y.year));
  const census = own?.records
    .filter(
      (r) =>
        r.scope === scope &&
        r.population !== null &&
        r.totals.totalEmployees.kind === "value" &&
        payrollYears.has(r.year),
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
    if (r?.derived.employeesPer10kResidents.kind !== "value") continue;
    peers.push(r.derived.employeesPer10kResidents.amount / 10);
  }
  peers.sort((a, b) => a - b);
  const mid =
    peers.length === 0
      ? null
      : peers.length % 2 === 1
        ? itemAt(peers, (peers.length - 1) / 2)
        : (itemAt(peers, peers.length / 2 - 1) + itemAt(peers, peers.length / 2)) / 2;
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
      name: `${esc(c.name)}'s payroll file`,
      small: `${esc(p.labels.headcount === undefined ? nOf(py.headcount, "person", "people") : nOf(py.headcount, ...unitOf(p)))} ${esc(when(p, py))}`,
      display: per(ours),
      exactLabel: `Payroll ${unitOf(p)[1]} per 1,000 residents, ${yr(p, year)}`,
      receipt: headRows(c, py),
      bar: ours / max,
    },
    {
      name: `Census survey, ${esc(c.name)}`,
      small: `${esc(count(census.totals.totalEmployees.amount))} ${govWords(p)} employees, March ${year}`,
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
            small: `Each ${p.kind === "city" ? "city" : "state"}'s ${district(p) ? "state and local governments" : "own government"}, March ${year}`,
            display: per(mid),
            exactLabel: `Median ${p.kind === "city" ? "city government" : district(p) ? "state and local government" : "state government"} employees per 1,000 residents, March ${year}`,
            bar: mid / max,
            quiet: true,
          } satisfies BarRow,
        ]),
  ];
  return card({
    id: "pr-compare",
    title: "Compared with Census",
    cap: `${p.labels.headcount === undefined ? "Employees" : `${esc(Units(p))} in the file, and Census's employees,`} per 1,000 residents in ${year} (${esc(count(pop))} residents). The ${payless(p) ? "file" : "payroll file"}${p.labels.headcount === undefined ? " holds" : `'s ${esc(unitOf(p)[1])} come to`} ${esc(percent(py.headcount / census.totals.totalEmployees.amount))} of Census's count: ${esc(p.aspepBand.justification)}`,
    body: `${barRows(rows, "pr-rows")}<p class="cap"><a href="#pr-census">${esc(compareHead(p, c.name))}</a>, on Census's measure, is below.</p>`,
  });
}

function gapNotes(c: Context, p: PayrollFile): string {
  const gaps = `<ul class="notes">${p.gaps.map((g) => `<li>${noteHtml(g.text)}</li>`).join("")}</ul>`;
  const coverage = `<details class="note-more"><summary>What the files include and leave out</summary><div class="note-more-body"><p>Included:</p><ul class="notes">${p.coverage.includes.map((t) => `<li>${esc(t)}</li>`).join("")}</ul><p>Left out:</p><ul class="notes">${p.coverage.excludes.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div></details>`;
  const defs = `<details class="note-more" id="pr-defs"><summary>How we count</summary><div class="note-more-body"><ul class="notes">${Object.values(
    p.definitions,
  )
    .map((t) => `<li>${esc(t)}</li>`)
    .join("")}<li>${esc(p.suppression.note)}</li></ul></div></details>`;
  // Where the Census strip isn't shown (no survey for the file's year), its explanation of the
  // difference goes with the check instead, so the page always says what does and doesn't
  // explain it.
  const checks = reconciliationNote(p, censusStrip(c, p) === "");
  return note(`${gaps}${coverage}${defs}${checks}`, "What the payroll files can't show", 2);
}

/** Who published the figures a cross-check compares with, from the check's note ("against X's count"). */
const crossChecker = (note: string) =>
  /against (.+?)(?:'s)? (?:count|figure)/.exec(note)?.[1] ?? "another publisher";

function reconciliationNote(p: PayrollFile, explain = false): string {
  const by = (check: string) => p.reconciliation.filter((r) => r.check === check);
  const ok = (check: string) => by(check).every((r) => r.status !== "fail");
  const items: string[] = [];
  const split = by("wage_split");
  if (split.length > 0 && ok("wage_split") && hasPayTypes(p))
    items.push(
      split.length === 1
        ? `Regular, overtime and other pay add up to the file's total wages.`
        : `Regular, overtime and other pay add up to the files' total wages in all ${split.length} years.`,
    );
  const pub = by("published_crosscheck");
  if (pub.length > 0 && ok("published_crosscheck")) {
    const years = [...new Set(pub.map((r) => r.year))];
    // A publisher's own total in the same table ("The City's own ... total"), or another's figures.
    const own = /^The (City|State|District)'s own\b/.test(firstOf(pub).note);
    const against = own
      ? `${govWho(p)}'s own totals in the same file`
      : `${crossChecker(firstOf(pub).note)}'s published figures`;
    // Only the figures the file has: no overtime without a pay-type split, no wages without wages.
    const checked = hasPayTypes(p)
      ? `${Units(p)}, wages and overtime`
      : hasWages(p)
        ? `${Units(p)} and ${toDate(p) ? "pay so far" : "wages"}`
        : Units(p);
    items.push(
      years.length === 1
        ? `${checked} equal ${against} for ${yr(p, firstOf(years))}.`
        : `${checked} equal ${against} for ${years.length} years (${yr(p, firstOf(years))} to ${years.at(-1)}).`,
    );
  }
  const census = by("aspep_headcount");
  if (census.length > 0) {
    const rs = census.map((r) => r.ratio ?? 0);
    const [lo, hi] = [percent(Math.min(...rs)), percent(Math.max(...rs))];
    const holds =
      p.labels.headcount === undefined ? "the file holds" : `the file's ${unitOf(p)[1]} come to`;
    if (census.length === 1) {
      // One comparison: the survey's own pay period, as the check's note dates it.
      const survey =
        /\b(?:January|February|March|April|May|June|July|August|September|October|November|December) \d{4}\b/.exec(
          firstOf(census).note,
        )?.[0];
      items.push(
        `Against Census's ${survey === undefined ? "survey" : `survey of ${survey}`}, ${holds} ${lo} of the ${govWords(p)}'s employees${p.labels.headcount === undefined ? "" : " (Census counts people)"}.${explain ? ` ${p.aspepBand.justification}` : ""}`,
      );
    } else
      items.push(
        `Against Census's survey ${p.labels.headcount === undefined ? "the files hold" : `the files' ${unitOf(p)[1]} come to`} ${lo === hi ? lo : `${lo} to ${hi}`} of the ${govWords(p)}'s employees each year since ${firstOf(census).year}, steady as the difference in what each counts would suggest.${explain ? ` ${p.aspepBand.justification}` : ""}`,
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
  const y = lastOf(p.years);
  const L = p.latest;
  const place = L.place;
  // What the key figures above already show, so the card doesn't say it twice: a file with
  // neither wages nor salaries leads with its agencies and titles; one with salaries alone, with
  // its full-time positions; one with wages but no overtime split, with those paid $150,000 or more.
  const shown = {
    counts: !hasWages(p) && y.fullTimeSalary === null,
    fullTime: !hasWages(p) && y.fullTimeSalary !== null,
    paid150k: hasWages(p) && !hasPayTypes(p),
  };
  const org = orgCard({
    id: "pr-all",
    file: p,
    defsHref: "#pr-defs",
    title:
      p.kind === "city"
        ? `The ${c.name} workforce`
        : district(p)
          ? `The ${inSentence(p.name).replace(/^the /, "")} government`
          : `The State of ${p.name}`,
    cap: esc(p.coverage.includes[1] ?? p.coverage.includes[0] ?? ""),
    barHint: true,
    group: place,
    stats: (
      [
        shown.counts
          ? null
          : {
              label: orgWords(p).all,
              display: show(v(realAgencies(p).length + (L.otherAgencies?.groups ?? 0)), "count"),
              exactLabel: `${orgWords(p).all} with ${unitOf(p)[1]}`,
            },
        hasJobs(p) && !shown.counts
          ? {
              label: Jobs(p),
              display: show(v(L.jobs.length + (L.otherJobs?.groups ?? 0)), "count"),
              exactLabel: `${Jobs(p)} held ${when(p, y)}`,
            }
          : null,
        place.averageTenure === null
          ? hasWages(p)
            ? {
                label: `People paid ${paidShort(p, y)}`,
                display: show(v(y.peoplePaid), "count"),
                exactLabel: toDate(p)
                  ? `People on the roster paid anything ${paidWhen(p, y)}`
                  : `People paid anything in ${yr(p, y.year)}, including those who left`,
                receipt: wageRows(c, y),
              }
            : payless(p) || shown.fullTime
              ? null
              : {
                  label: "Full-time positions",
                  display: show(v(place.salary?.count ?? 0), "count"),
                  exactLabel: `Full-time positions with a salary, ${yr(p, y.year)}`,
                  receipt: headRows(c, y),
                }
          : {
              label: "Average years since hire",
              display: {
                kind: "value",
                text: place.averageTenure.toFixed(1),
                exact: `${place.averageTenure.toFixed(1)} years`,
                spoken: `${place.averageTenure.toFixed(1)} years`,
              },
              exactLabel: "Average years since hire",
            },
        hasWages(p) && shown.paid150k
          ? null
          : hasWages(p)
            ? {
                label: toDate(p) ? "Paid $150,000 or more so far" : "Paid $150,000 or more",
                display: show(v(y.paid150k), "count"),
                exactLabel: `People paid $150,000 or more ${paidWhen(p, y)}`,
                receipt: wageRows(c, y),
              }
            : !p.fields.payRates
              ? null
              : {
                  label: "Salaries of $150,000 or more",
                  display: show(v(salaried150k(place)), "count"),
                  exactLabel: `Full-time positions with an annual salary of $150,000 or more, ${yr(p, y.year)}`,
                  receipt: headRows(c, y),
                },
      ] as (OrgCardProps["stats"][number] | null)[]
    ).filter((x) => x !== null),
    foot: sourceChips(c, p, y),
  });
  const censusHead = `<section class="pr-census" id="pr-census" aria-labelledby="pr-census-h"><header class="pr-section-head"><h2 id="pr-census-h" class="pr-section-title">${esc(compareHead(p, c.name))}</h2><p class="cap">Census's survey counts every ${p.kind === "city" ? "city government" : district(p) ? "state's state and local governments, and the District's," : "state government"} the same way, for one March pay period, so it is the measure to compare places with. It is a different count from the payroll file above.</p></header>${census}</section>`;
  return `<div class="pr">${pageHead({
    above: `<p class="stamp"><span class="stamp-dot" aria-hidden="true"></span><span>${esc(stampWord(p))}, ${esc(roster(p) === null ? y.label : rosterWords(p, y))}</span></p>`,
    title: "Workforce",
    sub: `${p.labels.headcount === undefined ? `Who works for ${esc(c.who)}` : `${esc(Units(p))} in ${esc(c.who)}`}${payless(p) ? "" : " and what they're paid"}, from ${payless(p) ? "files" : "payroll files"} published by ${esc(publisherOf(p))}. ${esc(p.definitions.headcount.split(". ")[0] ?? "")}.`,
  })}${stack(
    keyFigures(c, p),
    // A text-only card beside the one trend chart (Maryland's, Texas's, Kansas City's counts).
    ((trend) =>
      chartless(p) && trend !== "" && !trend.startsWith('<div class="g2">')
        ? grid(2, org, trend)
        : `${org}${trend}`)(trendCards(c, p)),
    agencyCard(c, p),
    breakdownCards(c, p),
    overtimeCards(c, p),
    topJobsCard(c, p),
    byYearTable(c, p),
    // Side by side when there is a comparison; the notes alone take the full width.
    ((strip) => (strip === "" ? gapNotes(c, p) : grid(2, strip, gapNotes(c, p))))(
      censusStrip(c, p),
    ),
    censusHead,
  )}</div>`;
}

/**
 * The line a Workforce tab without a payroll file adds: why there's no payroll layer, from
 * data/gaps.json, or that it hasn't been added yet.
 */
export function payrollGapNote(c: Context): string {
  const gap = gapFor(c, "payroll");
  const body =
    gap === undefined
      ? `<p>This tab shows Census's survey only. Where a ${c.file.place.kind === "city" ? "city" : "state"} publishes its own payroll file, the tab adds employees by agency and job title, salaries, years of service and overtime. ${esc(capitalFirst(possessiveName(c.name)))} own payroll file hasn't been added to this site yet.</p>`
      : `<p>${esc(gap.text)}</p>${seeIt(gap)}<p class="cap">So this tab shows Census's survey only. Checked ${esc(date(gap.checked))}.</p>`;
  // Its own address, so the Sources tab's line can point to it.
  return note(body, WHY_TITLE.payroll, 2).replace(
    '<div class="note">',
    '<div class="note" id="why-payroll">',
  );
}

// ---------- Pages: agencies, divisions, job titles, every job title ----------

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
  const rates = !missingFields(p).rates;
  const rows = p.years
    .map((y) => ({ y, a: y.agencies.find((x) => x.id === id) }))
    .filter((r): r is { y: PayrollYear; a: PayrollYear["agencies"][number] } => r.a !== undefined);
  if (rows.length < 2) return "";
  const body = [...rows]
    .reverse()
    .map(
      ({ y, a }) =>
        `<tr><th scope="row">${esc(yr(p, y.year))}</th><td class="st-num">${esc(count(a.n))}</td>${hasWages(p) ? `<td class="st-num">${esc(money(a.wages))}</td>` : ""}${hasPayTypes(p) ? `<td class="st-num">${esc(money(a.overtime))}</td>` : ""}${rates ? `<td class="st-num">${a.medianSalary === null ? "–" : esc(money(a.medianSalary, { style: "exact" }))}</td>` : ""}</tr>`,
    )
    .join("");
  const chart = trendChart({
    id: "pr-agency-trend",
    title: trendTitle(p),
    points: rows.map(({ y, a }) => ({ year: y.year, amount: v(a.n) })),
    valueLabel: peopleWord(p),
    format: "number",
    level: 3,
  });
  return card({
    id: "pr-agency-years",
    title: "By year",
    cap: `${eachYearPeople(p)}${hasWages(p) ? ", and their wages that year" : ""}. ${p.kind === "city" ? "A department" : "An agency"} is followed across years by the publisher's code for it where it has one, so a renamed ${orgWords(p).one} keeps one row.`,
    body: `${chart}<div class="st-wrap" tabindex="0" role="region" aria-label="By year"><table class="st-table"><caption class="sr">The agency by year</caption><thead><tr><th scope="col">Year</th><th scope="col" class="st-num">${peopleWord(p)}</th>${hasWages(p) ? '<th scope="col" class="st-num">Wages</th>' : ""}${hasPayTypes(p) ? '<th scope="col" class="st-num">Overtime</th>' : ""}${rates ? '<th scope="col" class="st-num">Median full-time salary</th>' : ""}</tr></thead><tbody>${body}</tbody></table></div>`,
  });
}

function divisionTable(c: Context, p: PayrollFile, a: PayrollAgency): string {
  if (a.divisions === null) return "";
  const plan = pagePlan(p);
  return card({
    id: "pr-divisions",
    title: nOf(a.divisions.length, divOne(p), divsWord(p)),
    cap: `${p.labels.division.one === "division" ? "The units the payroll file names (an office, a facility, sometimes a shift)" : `The file's ${esc(divsWord(p))}`} with ${MIN_DIVISION} or more ${p.labels.headcount === undefined ? "people" : esc(unitOf(p)[1])}. Those with ${count(DIVISION_PAGE_MIN)} or more open to a page of their own.`,
    body: `${plainTable({
      caption: `${capital(divsWord(p))}, ${a.name}`,
      heads: [
        capital(divOne(p)),
        headWord(p),
        ...payHeads(p),
        ...wageHeads(p),
        ...(hasJobs(p) ? [Jobs(p)] : []),
      ],
      rows: a.divisions.map((d) => [
        plan.divisions.has(`${a.id}/${d.id}`)
          ? `<a href="${esc(divisionHref(c, a, d))}">${esc(d.name)}</a>`
          : esc(d.name),
        esc(count(d.n)),
        ...payCells(p, d),
        ...wageCells(p, d),
        ...(hasJobs(p) ? [esc(count(titlesOf(d.jobs, d.otherJobs)))] : []),
      ]),
      fold: 15,
      noun: divsWord(p),
    })}${foldedLine(p, a.otherDivisions, [`smaller ${divOne(p)}`, `smaller ${divsWord(p)}`])}`,
  });
}

/**
 * A gap note on an agency's, division's or title's page. The notes are written for the tab, where
 * Census's survey is "below"; here it's a link to it.
 */
const gapOnPage = (c: Context, text: string) => {
  const at = text.indexOf("survey below");
  if (at < 0) return esc(text);
  return `${esc(text.slice(0, at))}survey, on the <a href="${esc(`${payrollBase(c)}/#pr-census`)}">Workforce tab</a>,${esc(text.slice(at + "survey below".length))}`;
};

const aboutNote = (c: Context, p: PayrollFile, extra = "") =>
  note(
    `${extra}<ul class="notes"><li>${esc(p.suppression.note)}</li>${p.gaps
      .slice(0, 2)
      .map((g) => `<li>${gapOnPage(c, g.text)}</li>`)
      .join("")}</ul>`,
    "About these figures",
    2,
  );

/**
 * An agency's figures and its dated line for another page (the joined agency page,
 * pages/agencies.ts, and Ask AI's get_agency): the same figures and words as its page under
 * Workforce.
 */
export function agencyGlance(
  p: PayrollFile,
  a: PayrollAgency,
): { line: string; stats: OrgCardProps["stats"] } {
  const y = lastOf(p.years);
  return {
    line: `${count(a.n)} ${p.fields.headcount.kind === "year" ? "people" : unitOf(p)[1]} ${when(p, y)}, from the ${payless(p) ? "file" : "payroll file"}${roster(p) === null ? ` for ${y.label}` : ""} published by ${publisherOf(p)}.`,
    stats: groupStats(p, y, a, titlesOf(a.jobs, a.otherJobs)),
  };
}

/** The payroll file's source chips for its latest year. */
export const payrollChips = (c: Context, p: PayrollFile): string =>
  sourceChips(c, p, lastOf(p.years));

function agencyPage(c: Context, p: PayrollFile, a: PayrollAgency): SubPage {
  const y = lastOf(p.years);
  const grouping = groupingOf(p, a.id);
  const base = payrollBase(c);
  const jobs = card({
    id: "pr-agency-jobs",
    title: Jobs(p),
    cap: `People in each ${esc(jobOne(p))} at this ${orgWords(p).one} ${esc(when(p, y))}${payless(p) ? "" : ", and their pay"}. One with a page of its own opens to it across every agency.`,
    body: `${leafTable(c, p, a.jobs, a.name, 15)}${foldedLine(p, a.otherJobs, [jobOne(p), jobsWord(p)])}`,
  });
  const years = agencyYears(c, p, a.id);
  const divisions = divisionTable(c, p, a);
  const body = `<div class="pr">${crumbs([
    { label: "Workforce", href: `${base}/` },
    { label: a.name },
  ])}${pageHead({
    title: a.name,
    sub: `${esc(count(a.n))} ${p.fields.headcount.kind === "year" ? "people" : unitOf(p)[1]} ${esc(when(p, y))}, from the ${payless(p) ? "file" : "payroll file"}${roster(p) === null ? ` for ${esc(y.label)}` : ""} published by ${esc(publisherOf(p))}.${grouping === null ? "" : ` Not an agency: ${esc(grouping.note)}`}${((joined, href) => (joined !== null ? ` <a href="${esc(joined)}">Everything the site has on it</a>: payments, budget, staff and audits.` : href === null ? "" : ` <a href="${esc(href)}">Who it paid</a>, from the checkbook on the Payees tab.`))(agencyPageFor(c, "payroll", a.id), groupingOf(p, a.id) === null ? agencyPaymentsHref(c, a.name) : null)}`,
  })}${((org, notes) =>
    stack(
      // No job level and no charts: the card and the notes beside the years (or divisions),
      // the rest below.
      !hasJobs(p)
        ? ((both) =>
            chartless(p) && both.length > 0
              ? `${grid(2, stack(org, notes), firstOf(both))}${both[1] ?? ""}`
              : `${org}${both.length === 2 ? grid(2, firstOf(both), itemAt(both, 1)) : (both[0] ?? "")}${notes}`)(
            [years, divisions].filter((x) => x !== ""),
          )
        : `${org}${grid(2, jobs, years === "" ? divisions : years)}${years !== "" ? divisions : ""}${notes}`,
    ))(
    orgCard({
      id: "pr-agency",
      file: p,
      defsHref: `${payrollBase(c)}/#pr-defs`,
      title: "At a glance",
      short: true,
      group: a,
      stats: groupStats(p, y, a, titlesOf(a.jobs, a.otherJobs)),
      foot: sourceChips(c, p, y),
    }),
    aboutNote(c, p),
  )}</div>`;
  return {
    path: `${base.slice(1)}/agency/${a.id}`,
    title: `${a.name} · Workforce`,
    description: `${a.name}: ${nOf(a.n, ...unitOf(p))}${hasJobs(p) ? `${payless(p) ? " and their" : ", their pay and"} ${jobsWord(p)}` : payless(p) ? "" : " and their pay"}, from the payroll file published by ${publisherOf(p)}.`,
    body,
  };
}

function divisionPage(c: Context, p: PayrollFile, a: PayrollAgency, d: PayrollDivision): SubPage {
  const y = lastOf(p.years);
  const base = payrollBase(c);
  const body = `<div class="pr">${crumbs([
    { label: "Workforce", href: `${base}/` },
    { label: a.name, href: agencyHref(c, a) },
    { label: d.name },
  ])}${pageHead({
    title: d.name,
    sub: `A ${esc(divOne(p))} of ${esc(a.name)}: ${esc(count(d.n))} ${p.fields.headcount.kind === "year" ? "people" : unitOf(p)[1]} ${esc(when(p, y))}.`,
  })}${((org, notes) =>
    stack(
      // No titles and no charts: the card and the notes side by side.
      !hasJobs(p) && chartless(p) ? grid(2, org, notes) : org,
      hasJobs(p)
        ? card({
            id: "pr-division-jobs",
            title: Jobs(p),
            body: `${leafTable(c, p, d.jobs, d.name, 15)}${foldedLine(p, d.otherJobs, [jobOne(p), jobsWord(p)])}`,
          })
        : "",
      !hasJobs(p) && chartless(p) ? "" : notes,
    ))(
    orgCard({
      id: "pr-division",
      file: p,
      defsHref: `${payrollBase(c)}/#pr-defs`,
      title: "At a glance",
      short: true,
      group: d,
      stats: groupStats(p, y, d, titlesOf(d.jobs, d.otherJobs)),
      foot: sourceChips(c, p, y),
    }),
    aboutNote(c, p),
  )}</div>`;
  return {
    path: `${base.slice(1)}/agency/${a.id}/${d.id}`,
    title: `${d.name} · ${a.name} · Workforce`,
    description: `${d.name}, a ${divOne(p)} of ${a.name}: ${nOf(d.n, ...unitOf(p))}${hasJobs(p) ? `${payless(p) ? " and their" : ", their pay and"} ${jobsWord(p)}` : payless(p) ? "" : " and their pay"}.`,
    body,
  };
}

function jobPage(
  c: Context,
  p: PayrollFile,
  j: PayrollJobTitle,
  agencyIds: ReadonlySet<string>,
): SubPage {
  const y = lastOf(p.years);
  const base = payrollBase(c);
  const w = orgWords(p);
  const where = card({
    id: "pr-job-agencies",
    title: "Where they work",
    cap: `${esc(nOf(j.agencyCount, w.one, w.many))} ${p.labels.headcount === undefined ? (j.agencyCount === 1 ? "employs people" : "employ people") : `${j.agencyCount === 1 ? "has" : "have"} ${unitOf(p)[1]}`} in this title; those with 3 or more are listed.`,
    body: `${plainTable({
      caption: `${capital(w.many)} with ${p.labels.headcount === undefined ? "people" : unitOf(p)[1]} in ${j.name}`,
      heads: [capital(w.one), headWord(p)],
      rows: j.agencies.map((a) => [
        agencyIds.has(a.id) ? `<a href="${esc(agencyHref(c, a))}">${esc(a.name)}</a>` : esc(a.name),
        esc(count(a.n)),
      ]),
    })}${j.otherAgencies > 0 ? `<p class="cap">Plus ${esc(count(j.otherAgencies))} in other ${w.many}, each with fewer than 3 in this title or past the eight largest.</p>` : ""}`,
  });
  const ot =
    j.overtime > 0
      ? `<p class="cap">Overtime: ${esc(money(j.overtime))} ${esc(paidWhen(p, y))}, ${esc(eachWords(j.overtime, j.n).toLowerCase())} for each person and ${esc(percent(j.wages > 0 ? j.overtime / j.wages : 0))} of their wages.</p>`
      : "";
  const body = `<div class="pr">${crumbs([
    { label: "Workforce", href: `${base}/` },
    { label: Jobs(p), href: jobsHref(c) },
    { label: j.name },
  ])}${pageHead({
    title: j.name,
    sub: `A ${esc(jobOne(p))} ${p.labels.headcount === undefined ? `held by ${esc(nOf(j.n, "person", "people"))}` : `with ${esc(nOf(j.n, ...unitOf(p)))}`} ${esc(when(p, y))}, across ${esc(possessiveName(c.name))} ${w.many}.`,
  })}${stack(
    orgCard({
      id: "pr-job",
      file: p,
      defsHref: `${payrollBase(c)}/#pr-defs`,
      title: "At a glance",
      short: true,
      group: j,
      stats: groupStats(p, y, j, null),
      foot: sourceChips(c, p, y),
    }),
    grid(2, where, aboutNote(c, p, `${ot}<p class="cap">${esc(p.definitions.salary)}</p>`)),
  )}</div>`;
  return {
    path: `${base.slice(1)}/job/${j.id}`,
    title: `${j.name} · Workforce`,
    description: `${j.name}: ${count(j.n)} ${c.name} ${empOf(p)} ${p.labels.headcount === undefined ? "employees" : unitOf(p)[1]}${payless(p) ? "" : ", their pay"}${p.fields.hireDates ? ", years of service" : ""} and the ${w.many} they work in.`,
    body,
  };
}

/** The path of the script that sorts and filters the list of every title (site/build.ts). */
export const PAYROLL_JS_PATH = "/payroll.js";

/**
 * Every job title in one table: people, median salary, wages, overtime share and agencies, with
 * a link where the title has a page. /payroll.js filters and sorts it; without the script it is
 * the full table, largest first.
 */
function jobsPage(c: Context, p: PayrollFile): SubPage {
  const y = lastOf(p.years);
  const base = payrollBase(c);
  const L = p.latest;
  const plan = pagePlan(p);
  // The largest JOBS_FOLD show until the reader asks for all, as the other tables fold; a search
  // shows every match (payroll-client.ts). The rows past it are hidden by their place in the
  // table (payroll.css, :nth-child), not a class on each, so the list stays as light as before.
  const fold = L.jobs.length > JOBS_FOLD + 4 ? JOBS_FOLD : null;
  const rows = L.jobs
    .map(
      (j) =>
        `<tr><th scope="row">${plan.jobs.has(j.id) ? `<a href="${esc(jobHref(c, j))}">${esc(j.name)}</a>` : esc(j.name)}</th><td>${esc(count(j.n))}</td>${payCells(
          p,
          j,
        )
          .map((x) => `<td>${x}</td>`)
          .join("")}${wageCells(p, j)
          .map((x) => `<td>${x}</td>`)
          .join("")}<td>${j.agencyCount}</td></tr>`,
    )
    .join("");
  const heads = [headWord(p), ...payHeads(p), ...wageHeads(p), capital(orgWords(p).many)];
  const sort = `<div class="pr-sort js-only" role="group" aria-label="Sort by"><span class="pr-sort-label" aria-hidden="true">Sort by</span>${[
    capital(jobOne(p)),
    ...heads,
  ]
    .map(
      (h, i) =>
        `<button type="button" data-col="${i}" aria-pressed="${i === 1}">${esc(h)}</button>`,
    )
    .join("")}</div>`;
  const more =
    fold === null
      ? ""
      : `<label class="st-more" id="pr-jobs-more"><input class="st-more-in" type="checkbox"><span class="st-more-off">Show all ${esc(nOf(L.jobs.length, jobOne(p), jobsWord(p)))}</span><span class="st-more-on">Show the first ${fold}</span></label>`;
  const table = `<div class="fold"><div class="st-wrap" tabindex="0" role="region" aria-label="Every ${esc(jobOne(p))}"><table class="st-table pr-table${fold === null ? "" : " pr-folded"}" id="pr-jobs-table"><caption class="sr">Every ${esc(jobOne(p))}, largest first</caption><thead><tr><th scope="col">${esc(capital(jobOne(p)))}</th>${heads.map((h) => `<th scope="col">${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>${more}</div><p class="cap" id="pr-jobs-empty" hidden>No ${esc(jobOne(p))} matches. Names are the publisher's own, often shortened: try one word.</p><p class="sr" id="pr-jobs-status" aria-live="polite"></p>`;
  const body = `<div class="pr">${crumbs([{ label: "Workforce", href: `${base}/` }, { label: Jobs(p) }])}${pageHead(
    {
      title: `Every ${jobOne(p)}`,
      sub: `${esc(nOf(L.jobs.length, jobOne(p), jobsWord(p)))} held by 3 or more people ${esc(when(p, y))}, largest first.${hasWages(p) ? (toDate(p) ? ` Pay is ${esc(paidWhen(p, y))}.` : " Wages are the year's, paid to them.") : ""} The ${esc(count(plan.jobs.size))} largest open to a page of their own.`,
    },
  )}${stack(
    card({
      id: "pr-jobs-all",
      title: Jobs(p),
      body: `${jobsSearch(c, p)}${sort}${table}${foldedLine(p, L.otherJobs, [jobOne(p), jobsWord(p)])}`,
      foot: sourceChips(c, p, y),
    }),
  )}</div><script src="${PAYROLL_JS_PATH}" defer></script>`;
  return {
    path: `${base.slice(1)}/jobs`,
    title: `Every ${jobOne(p)} · Workforce`,
    description: `Every ${c.name} ${empOf(p)} ${jobOne(p)} with 3 or more ${p.labels.headcount === undefined ? "people" : unitOf(p)[1]}${payless(p) ? "" : ", and their pay"}.`,
    body,
  };
}

/**
 * Every page under the Workforce tab, within PAYROLL_BUDGET (pagePlan): the list of every title,
 * each agency, the largest divisions and the largest titles.
 */
export function payrollPages(c: Context): SubPage[] {
  const p = extras(c.data, c.file).payrollFor(c.scope);
  if (p === null) return [];
  const L = p.latest;
  const plan = pagePlan(p);
  const agencyIds = new Set(L.agencies.map((a) => a.id));
  // A job title inside an agency or division is the statewide title of the same name.
  const statewide = new Map(L.jobs.map((j) => [j.name, j.id]));
  const relink = (leaves: readonly PayrollLeaf[]) =>
    leaves.map((l) => {
      const id = statewide.get(l.name);
      return id === undefined ? l : { ...l, id };
    });
  // No job level: no list of every job title and no job pages.
  const pages: SubPage[] = hasJobs(p) ? [jobsPage(c, p)] : [];
  for (const a0 of L.agencies) {
    const a = { ...a0, jobs: relink(a0.jobs) };
    pages.push(agencyPage(c, p, a));
    for (const d0 of a.divisions ?? [])
      if (plan.divisions.has(`${a.id}/${d0.id}`))
        pages.push(divisionPage(c, p, a, { ...d0, jobs: relink(d0.jobs) }));
  }
  if (hasJobs(p))
    for (const j of L.jobs) if (plan.jobs.has(j.id)) pages.push(jobPage(c, p, j, agencyIds));
  return pages;
}
