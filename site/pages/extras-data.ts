// The datasets beyond Census finances that light up a place's extra tabs: its checkbook
// (Agencies & payees), its workforce (Workforce), its pensions (Pensions & debt), its budgets
// (Budget) and its transparency evidence. Each is looked up by the place's id in whatever the
// build loaded, so a file that lands in data/ shows up with no code naming the place.
import type { AgencyCrosswalk } from "../../schema/agencies.ts";
import type {
  BudgetCensusCrosscheck,
  BudgetCycleFile,
  BudgetExecutionFile,
} from "../../schema/budgets.ts";
import type { PayeeLedgerFile } from "../../schema/checkbook-payees.ts";
import type { GrantsFile } from "../../schema/grants.ts";
import type { ContractsFile } from "../../schema/contracts.ts";
import type { TaxBreaksFile } from "../../schema/tax-breaks.ts";
import type { CapitalFile } from "../../schema/capital.ts";
import type { SubrecipientsFile } from "../../schema/subrecipients.ts";
import type { AuditorReportsFile } from "../../schema/auditor-reports.ts";
import type { CheckbookFile } from "../../schema/checkbook.ts";
import type { LocalFile } from "../../schema/local.ts";
import type { PayrollFile } from "../../schema/payroll.ts";
import type { CityPensionFile, StatePensionFile } from "../../schema/pensions.ts";
import type { WorkforceFile, WorkforceRecord, WorkforceScope } from "../../schema/workforce.ts";
import type { PlaceFile, Scope } from "../../schema/types.ts";
import { hasFigures, type SiteData } from "./data.ts";
import { transparencyOf } from "./transparency-data.ts";

export type PensionFile = StatePensionFile | CityPensionFile;

export interface PlaceBudgets {
  cycles: readonly BudgetCycleFile[];
  crosscheck: BudgetCensusCrosscheck | null;
  /** Budget against actual spending (data/budgets/<id>/execution.json), where published. */
  execution?: BudgetExecutionFile | null;
}

/** What the build loaded beyond Census finances; every map is keyed by place id. */
export interface ExtraData {
  checkbooks: ReadonlyMap<string, CheckbookFile>;
  workforce: ReadonlyMap<string, WorkforceFile>;
  pensions: ReadonlyMap<string, PensionFile>;
  budgets: ReadonlyMap<string, PlaceBudgets>;
  /** The place's own payroll files (data/payroll/), where one is published and built. */
  payroll?: ReadonlyMap<string, PayrollFile>;
  /** Every payee a checkbook paid (data/checkbooks/payees/), where the run wrote a ledger. */
  payees?: ReadonlyMap<string, PayeeLedgerFile>;
  /** Grants to organizations from up to three records (data/grants/), every state and city. */
  grants?: ReadonlyMap<string, GrantsFile>;
  /** A place's own contract or purchasing data (data/contracts/), where it is built. */
  contracts?: ReadonlyMap<string, ContractsFile>;
  /** A state's tax expenditure report (data/tax-breaks/), where it is built. */
  taxBreaks?: ReadonlyMap<string, TaxBreaksFile>;
  /** A place's own capital budget, plan or projects (data/capital/), where it is built. */
  capital?: ReadonlyMap<string, CapitalFile>;
  /** Single audits of the organizations a place passed federal money to (data/subrecipients/). */
  subrecipients?: ReadonlyMap<string, SubrecipientsFile>;
  /** A state's own auditor's recent reports (data/auditor-reports/), where the list is readable. */
  auditorReports?: ReadonlyMap<string, AuditorReportsFile>;
  /** A state's local governments (data/local/), keyed by state id. */
  local?: ReadonlyMap<string, LocalFile>;
  /** Which checkbook, budget and payroll names are one agency (data/agencies/). */
  agencies?: ReadonlyMap<string, AgencyCrosswalk>;
  /** Place ids with a transparency evidence page in the place's tabs. */
  transparency: ReadonlySet<string>;
}

export const NO_EXTRAS: ExtraData = {
  checkbooks: new Map(),
  workforce: new Map(),
  pensions: new Map(),
  budgets: new Map(),
  payroll: new Map(),
  transparency: new Set(),
};

export function extraData(data: SiteData): ExtraData {
  return (data as SiteData & { extras?: ExtraData }).extras ?? NO_EXTRAS;
}

export interface PlaceExtras {
  checkbook: CheckbookFile | null;
  workforce: WorkforceFile | null;
  pensions: PensionFile | null;
  budgets: readonly BudgetCycleFile[];
  crosscheck: BudgetCensusCrosscheck | null;
  execution: BudgetExecutionFile | null;
  transparency: boolean;
  /** The workforce records for a scope, oldest first, when the latest has a value. */
  workforceFor: (scope: Scope) => WorkforceRecord[] | null;
  /** The pensions file, when it covers the scope's level of government. */
  pensionsFor: (scope: Scope) => PensionFile | null;
  /**
   * The place's payroll file, for the scope it describes: a state's payroll is its state
   * government's, a city's its city government's.
   */
  payrollFor: (scope: Scope) => PayrollFile | null;
}

const hasValue = (r: WorkforceRecord): boolean => r.totals.totalEmployees.kind === "value";

export function extras(data: SiteData, file: PlaceFile): PlaceExtras {
  const x = extraData(data);
  const id = file.place.id;
  const workforce = x.workforce.get(id) ?? null;
  const pensions = x.pensions.get(id) ?? null;
  const budgets = x.budgets.get(id);
  const payroll = x.payroll?.get(id) ?? null;
  return {
    checkbook: x.checkbooks.get(id) ?? null,
    workforce,
    pensions,
    budgets: budgets?.cycles ?? [],
    crosscheck: budgets?.crosscheck ?? null,
    execution: budgets?.execution ?? null,
    transparency: x.transparency.has(id) || hasEvidencePage(data, id),
    workforceFor: (scope) => {
      if (workforce === null || scope === "federal") return null;
      const records = workforce.records
        .filter((r) => r.scope === (scope as WorkforceScope))
        .sort((a, b) => a.year - b.year);
      const latest = records.at(-1);
      return latest !== undefined && hasValue(latest) ? records : null;
    },
    pensionsFor: (scope) => {
      // A file with no year in it (a city whose workers are all in state-run systems) has nothing
      // to show: the tab stays "Debt".
      if (pensions === null || pensions.years.length === 0) return null;
      // A state's levels map to its scopes; a city's systems are the city government's.
      if (file.place.kind === "city") return scope === "city_government" ? pensions : null;
      return scope === "state_government" || scope === "state_and_local" ? pensions : null;
    },
    payrollFor: (scope) => (payroll !== null && scope === payrollScope(file) ? payroll : null),
  };
}

/**
 * The scope a place's own payroll file describes: the city government, the state government, or
 * for the District of Columbia, whose one government Census files under state and local (it has
 * no state-government figures), that scope.
 */
export function payrollScope(file: PlaceFile): Scope {
  if (file.place.kind === "city") return "city_government";
  return hasFigures(file, "state_government") ? "state_government" : "state_and_local";
}

/** A state with an evidence page: scored (or checked) and with evidence (transparency.ts). */
function hasEvidencePage(data: SiteData, id: string): boolean {
  const t = transparencyOf(data);
  return t !== null && t.evidence.has(id) && t.scores.places.some((p) => p.fips === id);
}
