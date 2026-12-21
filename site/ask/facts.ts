// Ask AI's data: a compact file per place, written by the build next to the function
// (dist/_ask/places/<id>.json, with dist/_ask/index.json), holding only what the site's pages
// publish. The tools (tools/) compute every answer from these files, so the model never sees a
// figure that the site doesn't show, and never a private person's name: payee rows are the
// checkbook's organizations, and payments to people stay the one total the pages show.
import type { Amount, FinanceRecord, PlaceFile, Scope } from "../../schema/types.ts";
import { REVENUE_SOURCES, SPENDING_FUNCTIONS } from "../../schema/types.ts";
import { CHECKBOOK_CATEGORY_LABELS, INDIVIDUALS_LABEL } from "../../schema/checkbook.ts";
import { GAP_REASON_LABELS } from "../../schema/gaps.ts";
import { MEASURE_LABELS, type BudgetCycleFile } from "../../schema/budgets.ts";
import { BREAKDOWN_KINDS } from "../../schema/payroll.ts";
import { executionOf, type AskExecution } from "./execution-facts.ts";
import type { SiteData } from "../pages/data.ts";
import { agencyWords } from "../pages/agency-words.ts";
import { extras, payrollScope } from "../pages/extras-data.ts";
import { pagePlan } from "../pages/payroll.ts";
import { payeeLedger, payeePlan, payeesHref } from "../pages/payees.ts";
import { askGrants, type AskGrants } from "./grants-facts.ts";
import { askAudits, type AskAudits } from "./audits-facts.ts";
import { askContracts, type AskContracts } from "./contracts-facts.ts";
import { askTaxBreaks, type AskTaxBreaks } from "./tax-breaks-facts.ts";
import { askLocal, type AskLocal } from "./local-facts.ts";
import { askAgencies, type AskAgencies } from "./agency-facts.ts";
import { deflator } from "../pages/inflation.ts";
import { FEDERAL_FUNCTION_LABELS, revenueLabel, spendingLabel } from "../pages/labels.ts";
import { placeScopes, scopeBase, tabsFor } from "../pages/tabs.ts";
import { date, MONTHS } from "../ui/format.ts";
import { firstOf, itemAt, lastOf } from "../../shared/must.ts";

/** Where the build writes Ask AI's files, under dist/. */
export const ASK_DIR = "_ask";

/** A figure, or why there is none, in the words the pages use. */
export type Fig = number | "not reported" | "doesn't apply" | "not counted in this measure";

export interface AskLink {
  label: string;
  href: string;
}

export interface AskIndexEntry {
  id: string;
  name: string;
  kind: "federal" | "state" | "city";
  slug: string;
  /** The state's name for a city, else null. */
  state: string | null;
  /** The state's two-letter code (upper case) for a state or a city, else null. */
  code: string | null;
}

export interface AskYear {
  year: number;
  spending: Fig;
  revenue: Fig;
  debt: Fig;
  /** The same fiscal year's population, or null when its estimate isn't out. */
  population: number | null;
  byFunction: Record<string, Fig>;
  bySource: Record<string, Fig>;
  /** Census estimated half or more of the record. */
  mostlyEstimated?: true;
  /** Plain sentences: figures Census is known to understate in this record. */
  understates?: string[];
}

export interface AskScope {
  scope: Scope;
  /** "State government", "State and local", "City government", "Federal government". */
  label: string;
  /** Tab key -> page address: "spending" -> "/mn/spending/". */
  pages: Record<string, string>;
  /** "census_general" or "treasury_mts" (the latest record's). */
  basis: string;
  /** Kind of debt: "held by the public" (federal) or "gross outstanding". */
  debtKind: string;
  /** Labels for byFunction and bySource keys. */
  labels: Record<string, string>;
  years: AskYear[];
  /** The latest record's notes, as the pages show them. */
  notes: string[];
}

export interface AskBudgetSnapshot {
  fiscalYear: number | null;
  stage: string;
  stageLabel: string;
  totals: { measure: string; scope: string; amount: number }[];
  /** The largest departments, spending, all funds (or general fund where that's all there is). */
  departments: { name: string; amount: number }[];
  departmentsScope: string | null;
}

export interface AskBudgetCycle {
  cycle: string;
  label: string;
  cadence: string;
  snapshots: AskBudgetSnapshot[];
}

export interface AskCheckbookYear {
  fiscalYear: number;
  label: string;
  complete: boolean;
  total: number;
  paymentCount: number | null;
  agencyCount: number;
  agencies: { name: string; amount: number }[];
  categories: { label: string; amount: number }[] | null;
  /** Organizations by name, largest first; people are never here. */
  payees: {
    listed: number;
    rows: { rank: number; name: string; kind: string; amount: number }[];
    individuals: { label: string; amount: number };
    notItemized: number;
    other: number;
  } | null;
}

export interface AskFederalMoney {
  fiscalYear: number;
  period: string;
  total: number;
  byType: Record<string, number>;
  perResident: number | null;
  /** The population the per-resident figure uses, or null. */
  population: number | null;
  grants: number;
  programs: { name: string; amount: number }[];
  agencies: { name: string; amount: number }[];
  /** Cities: awards to the city government itself, and who else in the city received awards. */
  cityGovernment: number | null;
  recipients: Record<string, number> | null;
  notes: string[];
  /** Every federal fiscal year on the same basis (data/flows/trend.json), absent in older data. */
  trend?: AskFederalTrend | null;
}

export interface AskFederalTrend {
  /** "state", or every recipient in the city ("city_all_recipients"), not the city government. */
  basis: string;
  years: {
    fiscalYear: number;
    /** "complete", or "reporting": agencies are still reporting it; never compare it. */
    status: string;
    asOf: string;
    total: number;
    byType: Record<string, number>;
    /** The total in the latest complete year's dollars (CPI-U over federal fiscal years). */
    afterInflation: number | null;
  }[];
  /** The latest complete year whose dollars afterInflation is in. */
  priceYear: number | null;
  notes: string[];
}

export interface AskGap {
  dataset: string;
  reason: string;
  text: string;
  links: AskLink[];
  /** In words: "December 12, 2026". */
  checked: string;
}

export interface AskCensusWorkforce {
  payPeriod: string;
  employees: number;
  perThousand: number | null;
}

/** The place's own payroll file (schema/payroll.ts), in the figures Ask AI may quote. */
export interface AskPayroll {
  /** What the file publishes: tools leave out the figures it doesn't (schema/payroll.ts fields). */
  published?: {
    wages: boolean;
    payTypes: boolean;
    headcountDuringYear: boolean;
    /** Salaries or pay rates of any kind (false: the file counts people only). */
    rates?: boolean;
    /** Wages are pay so far in the year, through this date (a roster's pay to date), not a year's. */
    payThrough?: string;
    /** false: the file has no job level (no job titles at all). */
    jobs?: boolean;
    /** What the headcount counts, when not employees: "filled positions". */
    unit?: string;
    /**
     * How the count is dated: one stated day, a day the publisher doesn't give (never quote the
     * internal date), or the publisher's current roster ("stated" its own update, "read" the day
     * it was read), replaced on a cadence ("each month").
     */
    day?:
      | { kind: "stated" }
      | { kind: "unstated"; snapshot?: string }
      | { kind: "budget" }
      | { kind: "average"; words: string }
      | { kind: "roster"; updated: "stated" | "read"; cadence: string; asOf?: string };
  };
  href: string;
  jobsHref: string;
  publisher: string;
  years: {
    year: number;
    label: string;
    headcountDate: string;
    headcount: number;
    fte: number | null;
    peoplePaid: number;
    wages: number;
    regular: number;
    overtime: number;
    other: number;
    medianSalary: number | null;
    averageSalary: number | null;
    paid100k: number;
    paid150k: number;
  }[];
  agencies: {
    name: string;
    href: string;
    employees: number;
    wages: number;
    overtime: number;
    medianSalary: number | null;
    averageSalary: number | null;
    averageYearsSinceHire: number | null;
    jobTitles: number;
  }[];
  /** Every title with 3 or more people; `jobs` holds a compact set of them. */
  jobTitles: number;
  jobs: {
    name: string;
    href: string;
    employees: number;
    wages: number;
    overtime: number;
    medianSalary: number | null;
    averageSalary: number | null;
    averageYearsSinceHire: number | null;
    agencies: string[];
    agencyCount: number;
  }[];
  averageYearsSinceHire: number | null;
  /**
   * The latest year by work-location county, bargaining unit or tier (branch of government,
   * organization group), where the file has the field: values with 3 or more people, largest
   * first, and the rest counted together (wages null under 3 people).
   */
  breakdowns?: {
    kind: "county" | "union" | "tier";
    /** What a value is: "work-location county", "bargaining unit", "branch of government". */
    label: string;
    field: string;
    note: string | null;
    rows: { name: string; employees: number; wages: number; medianSalary: number | null }[];
    other: { values: number; employees: number; wages: number | null } | null;
    noValue: { employees: number; wages: number | null } | null;
  }[];
  /** Census's count for the same government and year, when both have one. */
  census: { year: number; payroll: number; census: number; ratio: number } | null;
  includes: string[];
  excludes: string[];
  gaps: string[];
  definitions: string[];
  privacy: string;
}

export interface AskPlace extends AskIndexEntry {
  href: string;
  fiscalYearStart: number;
  scopes: AskScope[];
  /** Fiscal year -> factor that puts that year's dollars in the latest price year's dollars. */
  prices: Record<string, number> | null;
  budget: {
    href: string;
    cycles: AskBudgetCycle[];
    /** Budget against actual spending and budget by program, where published (absent in older data). */
    execution?: AskExecution | null;
  } | null;
  checkbook: {
    href: string;
    basis: string;
    /** What the checkbook's payers are called: agencies, departments, or the file's own unit
     *  (Kansas City's cost centers, `agencyUnit`), and why, as the pages say it. */
    payers: { one: string; many: string; why: string | null };
    years: AskCheckbookYear[];
  } | null;
  federalMoney: ({ href: string } & AskFederalMoney) | null;
  /** The place's own payroll file, when the site has one (absent in older data). */
  payroll?: AskPayroll | null;
  /** Census's latest employee count for the place's own government (the Workforce tab). */
  censusWorkforce?: AskCensusWorkforce | null;
  gaps: AskGap[];
  /** Tab addresses for the gaps: "/tx/agencies/" and "/tx/budget/". */
  gapPages: { checkbook: string; budget: string } | null;
  /** Grants to organizations from each record that shows them (get_grants). */
  grants?: AskGrants | null;
  /** Its own single audits, its subrecipients' and its state auditor's reports (get_audits). */
  audits?: AskAudits | null;
  /** Its own contract or purchasing data, or why it isn't here (get_contracts). */
  contracts?: AskContracts | null;
  /** A state's tax expenditure report, or why it isn't here (get_tax_breaks). */
  taxBreaks?: AskTaxBreaks | null;
  sourcesPage: string;
}

/**
 * Every payee a place's checkbook lists (the payee ledger), for search_payees and agency_payees:
 * a compact file per place, dist/_ask/payees/<id>.json. Organizations only, as on the pages.
 */
export interface AskPayees {
  id: string;
  /** The table of every payee. */
  href: string;
  /** The year `rows` give an amount for: the latest complete year. */
  year: number;
  first: number;
  last: number;
  threshold: string;
  /** Payee names, one to a line; `paid` and `total` follow the same order. */
  names: string;
  /** Amount in `year`, whole dollars. */
  paid: number[];
  /** Total over every year, whole dollars. */
  total: number[];
  /** [payee index, page address] for the payees with a page. */
  pages: [number, string][];
  /** The lines under every list, in `year`. */
  individuals: number;
  /** Who each agency paid, in the latest year that has it. */
  agencyYear: number | null;
  /** [name, address, total, payees listed, individuals, [[payee index, amount]] (largest)]. */
  agencies: [string, string, number, number, number, [number, number][]][];
}

/** Payees per agency kept in Ask's file: enough to answer from, and the table has all. */
const ASK_AGENCY_TOP = 10;

export function askPayees(data: SiteData, file: PlaceFile): AskPayees | null {
  const l = payeeLedger(data, file.place.id);
  if (l === null || extras(data, file).checkbook === null) return null;
  const plan = payeePlan(l);
  const base = `/${file.place.slug}/agencies`;
  let lead = l.years.length - 1;
  l.years.forEach((y, i) => {
    if (y.complete) lead = i;
  });
  const ay = l.agencyYears.at(-1) ?? null;
  const table = payeesHref({ file });
  return {
    id: file.place.id,
    href: table,
    year: itemAt(l.years, lead).fiscalYear,
    first: firstOf(l.years).fiscalYear,
    last: lastOf(l.years).fiscalYear,
    threshold: l.threshold.reason,
    names: l.payees.map((r) => r[0].replace(/\s+/g, " ")).join("\n"),
    paid: l.payees.map((r) => r[2][lead] ?? 0),
    total: l.payees.map((r) => r[2].reduce((a, b) => a + b, 0)),
    pages: [...plan.payees].map(([i, s]) => [i, `${base}/payee/${s}/`]),
    individuals: itemAt(l.years, lead).individuals,
    agencyYear: ay,
    agencies: l.agencies.flatMap((a) => {
      const y = a.years.find((x) => x.fiscalYear === ay);
      return y === undefined
        ? []
        : [
            [
              a.name,
              `${table}?agency=${encodeURIComponent(a.id)}#pe-all`,
              y.total,
              y.payees.length,
              y.individuals,
              y.payees.slice(0, ASK_AGENCY_TOP),
            ] as AskPayees["agencies"][number],
          ];
    }),
  };
}

export interface AskData {
  index: AskIndexEntry[];
  places: AskPlace[];
  /** Payee ledgers, for the places that have one. */
  payees?: AskPayees[];
  /** States' local governments, for get_local (dist/_ask/local/<id>.json). */
  local?: AskLocal[];
  /** Places' agencies joined across their records, for get_agency (dist/_ask/agencies/<id>.json). */
  agencies?: AskAgencies[];
  /** When the data was last refreshed, in words. */
  updated: string;
}

const MISSING: Record<Exclude<Amount["kind"], "value">, Exclude<Fig, number>> = {
  not_reported: "not reported",
  not_applicable: "doesn't apply",
  outside_basis: "not counted in this measure",
};

const fig = (a: Amount): Fig => (a.kind === "value" ? a.amount : MISSING[a.kind]);

const SCOPE_WORDS: Record<Scope, string> = {
  state_government: "State government",
  state_and_local: "State and local",
  city_government: "City government",
  federal: "Federal government",
};

const FEDERAL_PAGES: Record<string, string> = {
  overview: "/federal/",
  revenue: "/federal/revenue/",
  spending: "/federal/spending/",
  debt: "/federal/debt/",
  "this-year": "/federal/this-year/",
  states: "/federal/states/",
  sources: "/federal/sources/",
};

function yearOf(file: PlaceFile, r: FinanceRecord): AskYear {
  const byFunction: Record<string, Fig> = {};
  if (r.spending.byFederalFunction !== undefined) {
    for (const [k, a] of Object.entries(r.spending.byFederalFunction)) byFunction[k] = fig(a);
  } else {
    for (const k of SPENDING_FUNCTIONS) byFunction[k] = fig(r.spending.byFunction[k]);
  }
  const bySource: Record<string, Fig> = {};
  for (const k of REVENUE_SOURCES) bySource[k] = fig(r.revenue.bySource[k]);
  const population = file.place.population[String(r.fiscalYear)];
  const y: AskYear = {
    year: r.fiscalYear,
    spending: fig(r.spending.total),
    revenue: fig(r.revenue.total),
    debt: fig(r.debtOutstanding),
    population: population ?? null,
    byFunction,
    bySource,
  };
  if (r.imputedShare?.mostlyEstimated === true) y.mostlyEstimated = true;
  if (r.understates !== undefined && r.understates.length > 0)
    y.understates = r.understates.map((u) => u.note);
  return y;
}

function labelsFor(file: PlaceFile, federalFunctions: boolean): Record<string, string> {
  const kind = file.place.kind;
  const out: Record<string, string> = {};
  if (federalFunctions) for (const [k, v] of Object.entries(FEDERAL_FUNCTION_LABELS)) out[k] = v;
  else for (const k of SPENDING_FUNCTIONS) out[k] = spendingLabel(k, kind).list;
  for (const k of REVENUE_SOURCES) out[k] = revenueLabel(k, kind).list;
  return out;
}

function scopesOf(data: SiteData, file: PlaceFile): AskScope[] {
  const scopes: Scope[] = file.place.kind === "federal" ? ["federal"] : placeScopes(file);
  return scopes.flatMap((scope) => {
    const records = file.records
      .filter((r) => r.scope === scope)
      .sort((a, b) => a.fiscalYear - b.fiscalYear);
    const latest = records.at(-1);
    if (latest === undefined) return [];
    const pages: Record<string, string> =
      file.place.kind === "federal"
        ? FEDERAL_PAGES
        : Object.fromEntries(tabsFor(data, file, scope).map((t) => [t.key, `/${t.path}/`]));
    return [
      {
        scope,
        label: SCOPE_WORDS[scope],
        pages,
        basis: latest.basis,
        debtKind: latest.debtKind === "held_by_public" ? "held by the public" : "gross outstanding",
        labels: labelsFor(file, latest.spending.byFederalFunction !== undefined),
        years: records.map((r) => yearOf(file, r)),
        notes: latest.notes,
      },
    ];
  });
}

/** Each year's factor into the latest year's dollars, on the place's own fiscal year. */
function pricesOf(data: SiteData, file: PlaceFile): Record<string, number> | null {
  const years = [...new Set(file.records.map((r) => r.fiscalYear))].sort((a, b) => a - b);
  const fy = file.place.fiscalYear;
  for (const base of [...years].reverse()) {
    const d = deflator(data, fy, base);
    if (d === null) continue;
    const out: Record<string, number> = {};
    for (const y of years) {
      const a = d.adjust({ kind: "value", amount: 1 }, y);
      if (a.kind === "value") out[String(y)] = a.amount;
    }
    return out;
  }
  return null;
}

function budgetOf(cycles: readonly BudgetCycleFile[]): AskBudgetCycle[] {
  return cycles.map((c) => {
    const snapshots: AskBudgetSnapshot[] = c.snapshots.map((s) => {
      const dept =
        s.tables.find(
          (t) =>
            t.dimension === "department" && t.measure === "spending" && t.scope === "all_funds",
        ) ??
        s.tables.find(
          (t) =>
            t.dimension === "department" && t.measure === "spending" && t.scope === "general_fund",
        );
      return {
        fiscalYear: s.fiscalYear,
        stage: s.stage,
        stageLabel: s.stageLabel,
        totals: s.totals.map((t) => ({
          measure: MEASURE_LABELS[t.measure],
          scope: t.scope.replace(/_/g, " "),
          amount: t.value.amount,
        })),
        departments:
          dept === undefined
            ? []
            : [...dept.lines]
                .sort((a, b) => b.amount - a.amount)
                .slice(0, 10)
                .map((l) => ({ name: l.name, amount: l.amount })),
        departmentsScope: dept === undefined ? null : dept.scope.replace(/_/g, " "),
      };
    });
    if (c.biennium !== undefined)
      for (const s of c.biennium.snapshots)
        snapshots.push({
          fiscalYear: null,
          stage: s.stage,
          stageLabel: `${s.stageLabel} (two-year total, ${c.biennium.label})`,
          totals: s.totals.map((t) => ({
            measure: MEASURE_LABELS[t.measure],
            scope: t.scope.replace(/_/g, " "),
            amount: t.value.amount,
          })),
          departments: [],
          departmentsScope: null,
        });
    return { cycle: c.cycle, label: c.cycleLabel, cadence: c.cadence, snapshots };
  });
}

type AskPayers = NonNullable<AskPlace["checkbook"]>["payers"];

function checkbookOf(
  data: SiteData,
  file: PlaceFile,
): { basis: string; payers: AskPayers; years: AskCheckbookYear[] } | null {
  const book = extras(data, file).checkbook;
  if (book === null) return null;
  const isCity = file.place.kind === "city";
  const catLabel = (k: keyof typeof CHECKBOOK_CATEGORY_LABELS): string =>
    isCity
      ? CHECKBOOK_CATEGORY_LABELS[k].replace(/\bstate\b/g, "city")
      : CHECKBOOK_CATEGORY_LABELS[k];
  const words = agencyWords(book, isCity);
  return {
    basis: book.basis,
    payers: { one: words.one, many: words.many, why: words.why },
    years: book.years.map((y) => ({
      fiscalYear: y.fiscalYear,
      label: y.label,
      complete: y.complete,
      total: y.total,
      paymentCount: y.paymentCount,
      agencyCount: y.byAgency.length,
      agencies: [...y.byAgency]
        .sort((a, b) => b.amount - a.amount)
        .slice(0, 15)
        .map((a) => ({ name: a.name, amount: a.amount })),
      categories: Array.isArray(y.byCategory)
        ? y.byCategory
            .filter((c) => c.amount !== 0)
            .sort((a, b) => b.amount - a.amount)
            .map((c) => ({ label: catLabel(c.category), amount: c.amount }))
        : null,
      payees:
        "rows" in y.payees
          ? {
              listed: y.payees.rows.length,
              // Organizations only (the schema keeps people out of these rows); 25 is plenty to
              // answer from, and every one of them is on the Payees tab.
              rows: y.payees.rows
                .slice(0, 25)
                .map((r) => ({ rank: r.rank, name: r.name, kind: r.kind, amount: r.amount })),
              individuals: { label: INDIVIDUALS_LABEL, amount: y.payees.individuals.amount },
              notItemized: y.payees.notItemized.amount,
              other: y.payees.other,
            }
          : null,
    })),
  };
}

const RECIPIENT_WORDS: Record<string, string> = {
  city_government: "the city government",
  other_local_public: "other local public bodies (school districts, counties, authorities)",
  state_government: "state agencies located in the city",
  everyone_else: "everyone else (universities, nonprofits, businesses, people)",
  local_government: "local governments",
  tribal_government: "tribal governments",
  territory_government: "territory governments",
  regional_organization: "regional organizations",
  authorities_and_commissions: "authorities and commissions",
  all_other_recipients: "all other recipients",
};

function federalMoneyOf(data: SiteData, file: PlaceFile): AskFederalMoney | null {
  const f = data.flows.byPlace.get(file.place.id);
  if (f === undefined) return null;
  const words = (rows: Record<string, number>) =>
    Object.fromEntries(Object.entries(rows).map(([k, v]) => [RECIPIENT_WORDS[k] ?? k, v]));
  return {
    fiscalYear: f.fiscalYear,
    period: `${date(f.period.start)} to ${date(f.period.end)}`.replace(/\u00a0/g, " "),
    total: f.byType.total,
    byType: {
      grants: f.byType.grants,
      loans: f.byType.loans,
      contracts: f.byType.contracts,
      "other financial assistance": f.byType.other_financial_assistance,
    },
    perResident: f.perPerson.total,
    population: f.population?.value ?? null,
    grants: f.grants.total,
    programs: f.grants.byProgram.rows.slice(0, 10).map((r) => ({ name: r.name, amount: r.amount })),
    agencies: f.grants.byAgency.rows.slice(0, 10).map((r) => ({ name: r.name, amount: r.amount })),
    cityGovernment: f.headline ?? null,
    recipients:
      f.byRecipient !== undefined
        ? words(f.byRecipient.rows)
        : words({ state_government: f.grants.byRecipientType.rows.state_government }),
    notes: f.notes,
    trend: federalTrendOf(data, file),
  };
}

const FEDERAL_FY = { startMonth: 10, endMonth: 9 };

function federalTrendOf(data: SiteData, file: PlaceFile): AskFederalTrend | null {
  const trend = data.flows.trend;
  const p = trend?.places.find((x) => x.placeId === file.place.id);
  if (trend == null || p === undefined) return null;
  const last = trend.years.filter((y) => y.status === "complete").at(-1)?.fiscalYear ?? null;
  const d = last === null ? null : deflator(data, FEDERAL_FY, last);
  return {
    basis: p.basis,
    years: trend.years.map((y, i) => {
      const total = itemAt(p.amounts.total, i);
      const real = d === null ? null : d.adjust({ kind: "value", amount: total }, y.fiscalYear);
      return {
        fiscalYear: y.fiscalYear,
        status: y.status,
        asOf: plain(date(y.asOf)),
        total,
        byType: {
          grants: itemAt(p.amounts.grants, i),
          loans: itemAt(p.amounts.loans, i),
          contracts: itemAt(p.amounts.contracts, i),
          "other financial assistance": itemAt(p.amounts.other_financial_assistance, i),
        },
        afterInflation:
          y.status === "complete" && real !== null && real.kind === "value"
            ? Math.round(real.amount)
            : null,
      };
    }),
    priceYear: d === null ? null : last,
    notes: trend.notes,
  };
}

const plain = (s: string): string => s.replace(/\u00a0/g, " ");

/** Job titles by headcount in Ask's compact payroll summary (plus the overtime and pay leaders). */
const ASK_JOBS = 150;

function payrollOf(data: SiteData, file: PlaceFile): AskPayroll | null {
  const x = extras(data, file);
  const scope = payrollScope(file);
  const p = x.payrollFor(scope);
  if (p === null) return null;
  const base = `/${scopeBase(file, scope)}/workforce`;
  const L = p.latest;
  const plan = pagePlan(p);
  const top = (key: (j: (typeof L.jobs)[number]) => number, n: number) =>
    [...L.jobs]
      .sort((a, b) => key(b) - key(a))
      .slice(0, n)
      .map((j) => j.id);
  const askJobs = new Set([
    ...top((j) => j.n, ASK_JOBS),
    ...top((j) => j.overtime, 25),
    ...top((j) => ((j.salary?.count ?? 0) >= 5 ? (j.salary?.median ?? 0) : 0), 25),
  ]);
  const census = p.reconciliation
    .filter((r) => r.check === "aspep_headcount" && r.ratio !== null)
    .at(-1);
  return {
    published: {
      wages: p.fields.wages,
      payTypes: p.fields.wages && p.fields.payTypes,
      headcountDuringYear: p.fields.headcount.kind === "year",
      rates: p.fields.payRates || p.fields.ratesWithoutSchedule === true,
      jobs: p.fields.jobs !== false,
      ...(p.labels.headcount === undefined ? {} : { unit: p.labels.headcount.many }),
      ...(p.fields.payToDate === true
        ? { payThrough: plain(date(lastOf(p.years).headcountDate)) }
        : {}),
      day:
        p.fields.headcount.kind === "average"
          ? {
              kind: "average",
              words: `the average of the year's ${p.fields.headcount.over}, as ${p.fields.headcount.by} reports them (not a count on any day)`,
            }
          : p.fields.headcount.kind === "budget"
            ? { kind: "budget" }
            : p.fields.headcount.kind === "roster"
              ? {
                  kind: "roster",
                  updated: p.fields.headcount.updated,
                  cadence: {
                    daily: "each day",
                    weekly: "each week",
                    biweekly: "every two weeks",
                    monthly: "each month",
                    quarterly: "each quarter",
                    semiannual: "twice a year",
                    annual: "each year",
                    irregular: "from time to time",
                  }[p.fields.headcount.cadence],
                  ...(p.fields.headcount.asOf === undefined
                    ? {}
                    : {
                        asOf: `${MONTHS[Number(p.fields.headcount.asOf.slice(5, 7)) - 1]} ${p.fields.headcount.asOf.slice(0, 4)}`,
                      }),
                }
              : p.fields.headcount.kind === "date" && p.fields.headcount.stated === false
                ? {
                    kind: "unstated",
                    ...(p.fields.headcount.snapshot === undefined
                      ? {}
                      : {
                          snapshot: `the publisher's ${p.fields.headcount.snapshot.name} (it lists its employees ${{ weekly: "each week", monthly: "each month", quarterly: "each quarter", irregular: "from time to time" }[p.fields.headcount.snapshot.cadence]} and doesn't publish the day)`,
                        }),
                  }
                : { kind: "stated" },
    },
    href: `${base}/`,
    jobsHref: `${base}/jobs/`,
    publisher: p.publisher,
    years: p.years.map((y) => ({
      year: y.year,
      label: y.label,
      headcountDate: plain(date(y.headcountDate)),
      headcount: y.headcount,
      fte: y.fte,
      peoplePaid: y.peoplePaid,
      wages: y.wages.total,
      regular: y.wages.regular,
      overtime: y.wages.overtime,
      other: y.wages.other,
      medianSalary: y.fullTimeSalary?.median ?? null,
      averageSalary: y.fullTimeSalary?.average ?? null,
      paid100k: y.paid100k,
      paid150k: y.paid150k,
    })),
    agencies: L.agencies.map((a) => ({
      name: a.name,
      href: `${base}/agency/${a.id}/`,
      employees: a.n,
      wages: a.wages,
      overtime: a.overtime,
      medianSalary: a.salary?.median ?? null,
      averageSalary: a.salary?.average ?? null,
      averageYearsSinceHire: a.averageTenure,
      jobTitles: a.jobs.length + (a.otherJobs?.groups ?? 0),
    })),
    jobTitles: L.jobs.length,
    // A compact set: the largest titles, and those with the most overtime and the highest pay.
    // Every title is on the list page (jobsHref), which Ask links to for the rest.
    jobs: L.jobs
      .filter((j) => askJobs.has(j.id))
      .map((j) => ({
        name: j.name,
        href: plan.jobs.has(j.id)
          ? `${base}/job/${j.id}/`
          : `${base}/jobs/?q=${encodeURIComponent(j.name)}`,
        employees: j.n,
        wages: j.wages,
        overtime: j.overtime,
        medianSalary: j.salary?.median ?? null,
        averageSalary: j.salary?.average ?? null,
        averageYearsSinceHire: j.averageTenure,
        agencies: j.agencies.slice(0, 3).map((a) => a.name),
        agencyCount: j.agencyCount,
      })),
    averageYearsSinceHire: L.place.averageTenure,
    breakdowns: BREAKDOWN_KINDS.flatMap((kind) => {
      const b = L.breakdowns?.[kind];
      return b === undefined
        ? []
        : [
            {
              kind,
              label: b.label.one,
              field: b.field,
              note: b.note ?? null,
              rows: b.rows.map((r) => ({
                name: r.name,
                employees: r.n,
                wages: r.wages,
                medianSalary: r.medianSalary,
              })),
              other:
                b.other === null
                  ? null
                  : { values: b.other.groups, employees: b.other.n, wages: b.other.wages },
              noValue:
                b.unknown === null ? null : { employees: b.unknown.n, wages: b.unknown.wages },
            },
          ];
    }),
    census:
      census === undefined
        ? null
        : {
            year: census.year,
            payroll: census.ours,
            census: census.theirs,
            ratio: census.ratio ?? 0,
          },
    includes: p.coverage.includes,
    excludes: p.coverage.excludes,
    gaps: p.gaps.map((g) => g.text),
    definitions: Object.values(p.definitions),
    privacy: p.suppression.note,
  };
}

function censusWorkforceOf(data: SiteData, file: PlaceFile): AskCensusWorkforce | null {
  const scope = payrollScope(file);
  const r = extras(data, file).workforceFor(scope)?.at(-1);
  if (r === undefined || r.totals.totalEmployees.kind !== "value") return null;
  const per = r.derived.employeesPer10kResidents;
  return {
    payPeriod: r.payPeriod,
    employees: r.totals.totalEmployees.amount,
    perThousand: per.kind === "value" ? Math.round(per.amount) / 10 : null,
  };
}

function placeOf(data: SiteData, file: PlaceFile, entry: AskIndexEntry): AskPlace {
  const scopes = scopesOf(data, file);
  const main = scopes[0];
  const x = file.place.kind === "federal" ? null : extras(data, file);
  const tabPage = (key: string): string | undefined => main?.pages[key];
  const budgetCycles = x === null ? [] : budgetOf(x.budgets);
  const checkbook = file.place.kind === "federal" ? null : checkbookOf(data, file);
  const federalMoney = file.place.kind === "federal" ? null : federalMoneyOf(data, file);
  const gaps: AskGap[] = (["checkbook", "budget", "payroll", "local", "fiscal"] as const).flatMap(
    (dataset) => {
      const g = data.gaps?.get(`${file.place.id} ${dataset}`);
      return g === undefined
        ? []
        : [
            {
              dataset,
              reason: GAP_REASON_LABELS[g.reason],
              text: g.text,
              links: g.links.map((l) => ({ label: l.label, href: l.url })),
              checked: plain(date(g.checked)),
            },
          ];
    },
  );
  return {
    ...entry,
    href: `/${file.place.slug}/`,
    fiscalYearStart: file.place.fiscalYear.startMonth,
    scopes,
    prices: pricesOf(data, file),
    budget:
      budgetCycles.length === 0
        ? null
        : {
            href: tabPage("budget") ?? `/${file.place.slug}/budget/`,
            cycles: budgetCycles,
            execution: x === null ? null : executionOf(x.execution),
          },
    checkbook:
      checkbook === null
        ? null
        : { href: tabPage("agencies") ?? `/${file.place.slug}/agencies/`, ...checkbook },
    federalMoney:
      federalMoney === null
        ? null
        : {
            href: tabPage("federal-money") ?? `/${file.place.slug}/federal-money/`,
            ...federalMoney,
          },
    payroll: file.place.kind === "federal" ? null : payrollOf(data, file),
    censusWorkforce: file.place.kind === "federal" ? null : censusWorkforceOf(data, file),
    gaps,
    gapPages:
      file.place.kind === "federal"
        ? null
        : { checkbook: `/${file.place.slug}/agencies/`, budget: `/${file.place.slug}/budget/` },
    sourcesPage: tabPage("sources") ?? `/${file.place.slug}/sources/`,
    grants: file.place.kind === "federal" ? null : askGrants(data, file),
    audits: file.place.kind === "federal" ? null : askAudits(data, file),
    contracts: file.place.kind === "federal" ? null : askContracts(data, file),
    taxBreaks: askTaxBreaks(data, file),
  };
}

/** Everything Ask AI reads, from what the build loaded. */
export function askData(data: SiteData): AskData {
  const stateFiles = new Map(
    data.places.filter((f) => f.place.kind === "state").map((f) => [f.place.id, f]),
  );
  const index: AskIndexEntry[] = data.places.map((f) => {
    const state = f.place.stateId === null ? undefined : stateFiles.get(f.place.stateId);
    const code =
      f.place.kind === "state"
        ? f.place.slug.toUpperCase()
        : f.place.kind === "city"
          ? (f.place.slug.split("/")[0] ?? "").toUpperCase()
          : null;
    return {
      id: f.place.id,
      name: f.place.name,
      kind: f.place.kind,
      slug: f.place.slug,
      state: state?.place.name ?? null,
      code,
    };
  });
  const places = data.places.map((f, i) => placeOf(data, f, index[i] as AskIndexEntry));
  const payees = data.places
    .map((f) => askPayees(data, f))
    .filter((p): p is AskPayees => p !== null);
  const local = data.places.map((f) => askLocal(data, f)).filter((l): l is AskLocal => l !== null);
  const agencies = data.places
    .filter((f) => f.place.kind !== "federal")
    .map((f) => askAgencies(data, f))
    .filter((a): a is AskAgencies => a !== null);
  return {
    index,
    places,
    payees,
    local,
    agencies,
    updated: data.updated === "" ? "" : plain(date(data.updated)),
  };
}
