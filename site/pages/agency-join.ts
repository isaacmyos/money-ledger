// What the site knows about one agency, joined across its layers by the place's crosswalk
// (data/agencies/<id>.json): what the checkbook paid it each year and whom it paid, its lines in
// the latest budget (proposed and adopted), its payroll figures, and the single-audit findings
// whose text names it. The agency page (agencies.ts) and Ask AI's get_agency
// (site/ask/tools/agency.ts) both read this, so they can't disagree. Nothing is added across
// layers: each block keeps its own year and source, and a layer the agency isn't in is null,
// never zero.
import type { AgencyCrosswalk, AgencyEntry } from "../../schema/agencies.ts";
import {
  BUDGET_STAGES,
  isBienniumOnly,
  type BudgetExecutionFile,
  type ExecutionLine,
  type ExecutionTable,
  type BudgetCycleFile,
  type BudgetLine,
  type BudgetSnapshot,
  type BudgetTable,
} from "../../schema/budgets.ts";
import type { PayeeLedgerFile } from "../../schema/checkbook-payees.ts";
import type { CheckbookFile, CheckbookYear } from "../../schema/checkbook.ts";
import type { Audit, Finding } from "../../schema/findings.ts";
import { agencyDepth, type AgencyDepth } from "./findings-depth-data.ts";
import { agencyContracts, type AgencyContracts } from "./contracts-data.ts";
import type { PayrollAgency, PayrollFile, PayrollYear } from "../../schema/payroll.ts";
import type { PlaceFile } from "../../schema/types.ts";
import type { SiteData } from "./data.ts";
import { extras, layerFile, payrollScope } from "./extras-data.ts";
import { firstOf, itemAt, lastOf } from "../../shared/must.ts";

export interface AgencyPaidYear {
  fiscalYear: number;
  label: string;
  complete: boolean;
  /** The checkbook's rows for the agency that year, summed (one row in almost every year). */
  amount: number;
  /** The row the year's receipt is for. */
  year: CheckbookYear;
}

export interface AgencyPayee {
  /** Index into the ledger's payees. */
  index: number;
  name: string;
  amount: number;
}

export interface AgencyCheckbook {
  file: CheckbookFile;
  /** Every year the checkbook has a row for the agency, oldest first. */
  years: AgencyPaidYear[];
  /** The latest complete year with a row, else the latest. */
  lead: AgencyPaidYear;
  /** Whom it paid, from the payee ledger's agency × payee, in its latest agency year. */
  payees: {
    ledger: PayeeLedgerFile;
    fiscalYear: number;
    total: number;
    listed: number;
    top: AgencyPayee[];
    individuals: number;
    notItemized: number;
    held: number;
    other: number;
    /** The ledger's agency id, for the table filtered to it. */
    ledgerIds: string[];
  } | null;
}

export interface AgencyBudget {
  cycle: BudgetCycleFile;
  /** The fiscal year the rows are for, or null for a biennium's two-year figures. */
  fiscalYear: number | null;
  /** "fiscal 2027", or "the 2025–27 biennium, two-year total". */
  when: string;
  stageLabels: { proposed: string | null; adopted: string | null };
  /** One row per budget line and table scope: proposed beside adopted on the same basis. */
  rows: {
    name: string;
    original: string;
    scope: BudgetTable["scope"];
    tableTitle: string;
    proposed: { amount: number; line: BudgetLine } | null;
    adopted: { amount: number; line: BudgetLine } | null;
    /** Adopted minus proposed, only when both tables are on the same basis. */
    change: number | null;
  }[];
}

export interface AgencyPayroll {
  file: PayrollFile;
  /** The payroll file's agencies that are this one: one, or a publisher's several groupings of
   *  one department's staff (New York City's teachers, administrators and others). */
  agencies: PayrollAgency[];
  year: PayrollYear;
}

export interface AgencyFinding {
  audit: Audit;
  finding: Finding;
  phrase: string;
}

/**
 * Its budget against spending (data/budgets/<id>/execution.json), from the agency and department
 * tables whose line's key is one of the crosswalk's budget keys for the agency, exactly. A table
 * with no such line, or with more than one, is listed as absent rather than added up or guessed.
 */
export interface AgencyExecution {
  file: BudgetExecutionFile;
  rows: { table: ExecutionTable; line: ExecutionLine }[];
  absent: ExecutionTable[];
}

export interface AgencyFacts {
  entry: AgencyEntry;
  crosswalk: AgencyCrosswalk;
  checkbook: AgencyCheckbook | null;
  budget: AgencyBudget | null;
  /** Null where the place publishes no budget against actual, or no line matches exactly. */
  execution: AgencyExecution | null;
  payroll: AgencyPayroll | null;
  findings: AgencyFinding[];
  /** Subrecipients it passed federal money to, and the state auditor's reports naming it. */
  depth: AgencyDepth;
  /** Its rows in the place's contract data, by the crosswalk's exact keys (contracts-data.ts). */
  contracts: AgencyContracts[];
}

const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

function checkbookFacts(
  file: CheckbookFile,
  ledger: PayeeLedgerFile | null,
  e: AgencyEntry,
): AgencyCheckbook | null {
  const ids = new Set(e.checkbook?.ids ?? []);
  if (ids.size === 0) return null;
  const years: AgencyPaidYear[] = file.years
    .map((y) => ({ y, rows: y.byAgency.filter((a) => ids.has(a.id)) }))
    .filter((x) => x.rows.length > 0)
    .map(({ y, rows }) => ({
      fiscalYear: y.fiscalYear,
      label: y.label,
      complete: y.complete,
      amount: sum(rows.map((r) => r.amount)),
      year: y,
    }));
  if (years.length === 0) return null;
  const lead = [...years].reverse().find((y) => y.complete) ?? years.at(-1)!;
  let payees: AgencyCheckbook["payees"] = null;
  const mine = ledger?.agencies.filter((a) => ids.has(a.id)) ?? [];
  const ay = ledger?.agencyYears.at(-1);
  if (ledger !== null && ledger !== undefined && mine.length > 0 && ay !== undefined) {
    const ys = mine
      .map((a) => a.years.find((y) => y.fiscalYear === ay))
      .filter((y) => y !== undefined);
    if (ys.length > 0) {
      const byPayee = new Map<number, number>();
      for (const y of ys)
        for (const [i, amount] of y.payees) byPayee.set(i, (byPayee.get(i) ?? 0) + amount);
      const top = [...byPayee]
        .sort((a, b) => b[1] - a[1] || a[0] - b[0])
        .map(([index, amount]) => ({ index, name: itemAt(ledger.payees, index)[0], amount }));
      payees = {
        ledger,
        fiscalYear: ay,
        total: sum(ys.map((y) => y.total)),
        listed: top.length,
        top: top.slice(0, 10),
        individuals: sum(ys.map((y) => y.individuals)),
        notItemized: sum(ys.map((y) => y.notItemized)),
        held: sum(ys.map((y) => y.held)),
        other: sum(ys.map((y) => y.other)) + sum(top.slice(10).map((t) => t.amount)),
        ledgerIds: mine.map((a) => a.id),
      };
    }
  }
  return { file, years, lead, payees };
}

/** The budget year the Budget tab leads with: the first the latest book proposes or adopts. */
function budgetYear(cycle: BudgetCycleFile): number {
  const main = cycle.snapshots.filter(
    (s) => s.role !== "planned_out_year" && s.role !== "prior_year_restated",
  );
  return Math.min(...(main.length > 0 ? main : cycle.snapshots).map((s) => s.fiscalYear));
}

function budgetFacts(cycle: BudgetCycleFile, e: AgencyEntry): AgencyBudget | null {
  const keys = new Set(e.budget?.keys ?? []);
  if (keys.size === 0) return null;
  const biennium = isBienniumOnly(cycle);
  const fy = biennium ? null : budgetYear(cycle);
  type Snap = Pick<BudgetSnapshot, "stage" | "stageLabel" | "tables">;
  const snaps: Snap[] = biennium
    ? cycle.biennium.snapshots
    : cycle.snapshots.filter((s) => s.fiscalYear === fy);
  const ordered = [...snaps].sort(
    (a, b) => BUDGET_STAGES.indexOf(a.stage) - BUDGET_STAGES.indexOf(b.stage),
  );
  const adopted = ordered.find((s) => s.stage === "adopted") ?? null;
  const proposed = [...ordered].reverse().find((s) => s.stage === "proposed") ?? null;
  const spendingTables = (s: Snap | null) =>
    s === null
      ? []
      : s.tables.filter((t) => t.dimension === "department" && t.measure === "spending");
  const rows: AgencyBudget["rows"] = [];
  const seen = new Set<string>();
  // Adopted tables first, then proposed tables with no adopted twin on the same basis.
  for (const lead of [adopted, proposed])
    for (const t of spendingTables(lead))
      for (const l of t.lines) {
        if (!keys.has(l.key)) continue;
        const id = `${t.scope} ${t.basisKey} ${l.key}`;
        if (seen.has(id)) continue;
        seen.add(id);
        const twin = (s: Snap | null) =>
          spendingTables(s)
            .filter((x) => x.scope === t.scope && x.basisKey === t.basisKey)
            .flatMap((x) => x.lines.filter((y) => y.key === l.key))[0];
        const a = twin(adopted);
        const p = twin(proposed);
        rows.push({
          name: l.name,
          original: l.original,
          scope: t.scope,
          tableTitle: t.title,
          proposed: p === undefined ? null : { amount: p.amount, line: p },
          adopted: a === undefined ? null : { amount: a.amount, line: a },
          change: a !== undefined && p !== undefined ? a.amount - p.amount : null,
        });
      }
  if (rows.length === 0) return null;
  const order = ["all_funds", "general_fund", "non_general_fund"];
  rows.sort(
    (a, b) => order.indexOf(a.scope) - order.indexOf(b.scope) || a.name.localeCompare(b.name),
  );
  return {
    cycle,
    fiscalYear: fy,
    when: biennium
      ? `the ${cycle.biennium.label.replace("-", "–")} biennium, two-year total`
      : `fiscal ${fy}`,
    stageLabels: { proposed: proposed?.stageLabel ?? null, adopted: adopted?.stageLabel ?? null },
    rows,
  };
}

function executionFacts(file: BudgetExecutionFile, e: AgencyEntry): AgencyExecution | null {
  const keys = new Set(e.budget?.keys ?? []);
  if (keys.size === 0) return null;
  const rows: AgencyExecution["rows"] = [];
  const absent: ExecutionTable[] = [];
  for (const table of file.tables.filter((t) => t.dimension === "department")) {
    const hits = table.lines.filter((l) => keys.has(l.key));
    if (hits.length === 1) rows.push({ table, line: firstOf(hits) });
    else absent.push(table);
  }
  return rows.length === 0 ? null : { file, rows, absent };
}

function payrollFacts(file: PayrollFile, e: AgencyEntry): AgencyPayroll | null {
  const ids = e.payroll?.ids ?? [];
  const agencies = ids
    .map((id) => file.latest.agencies.find((a) => a.id === id))
    .filter((a) => a !== undefined)
    .sort((a, b) => b.n - a.n);
  if (agencies.length === 0) return null;
  return { file, agencies, year: lastOf(file.years) };
}

function findingFacts(data: SiteData, placeId: string, e: AgencyEntry): AgencyFinding[] {
  const f = data.findings.byPlace.get(placeId);
  if (f === undefined) return [];
  return e.findings.flatMap((r) => {
    const audit = f.audits.find((a) => a.reportId === r.reportId);
    const finding = audit?.findings.find((x) => x.referenceNumber === r.referenceNumber);
    return audit === undefined || finding === undefined
      ? []
      : [{ audit, finding, phrase: r.phrase }];
  });
}

const cache = new WeakMap<AgencyEntry, AgencyFacts>();

/** Every listed agency of a place, joined. Empty when the place has no crosswalk. */
export function placeAgencies(data: SiteData, file: PlaceFile): AgencyFacts[] {
  const crosswalk = layerFile(data, "agencies", file.place.id);
  if (crosswalk === null) return [];
  const x = extras(data, file);
  const ledger = layerFile(data, "payees", file.place.id);
  const cycle = x.budgets.at(-1) ?? null;
  const payroll = x.payrollFor(payrollScope(file));
  return crosswalk.agencies.map((entry) => {
    const hit = cache.get(entry);
    if (hit !== undefined) return hit;
    const facts: AgencyFacts = {
      entry,
      crosswalk,
      checkbook: x.checkbook === null ? null : checkbookFacts(x.checkbook, ledger, entry),
      budget: cycle === null ? null : budgetFacts(cycle, entry),
      execution: x.execution === null ? null : executionFacts(x.execution, entry),
      payroll: payroll === null ? null : payrollFacts(payroll, entry),
      findings: findingFacts(data, file.place.id, entry),
      depth: agencyDepth(data, file, entry, crosswalk.agencies),
      contracts: agencyContracts(data, file, entry, crosswalk.agencies),
    };
    cache.set(entry, facts);
    return facts;
  });
}

/** How many of the checkbook, budget and payroll blocks an agency's page has data for. */
export const layersWithData = (a: AgencyFacts): number =>
  [a.checkbook, a.budget, a.payroll].filter((x) => x !== null).length;
