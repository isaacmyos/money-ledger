// What Ask AI's get_budget knows about a place's budget against actual spending and its budget by
// program (data/budgets/<id>/execution.json; the Budget tab's "Budget and spending so far"):
// each year's totals with the date the data runs to and whether the year is still in progress,
// the largest agencies, the latest program table, the comparisons with a second published
// figure, and the years the data leaves out. Compact: the page holds every line.
import type { BudgetExecutionFile, ExecutionTable } from "../../schema/budgets.ts";
import { BUDGET_KIND_WORDS } from "../pages/budget-execution.ts";

export interface AskExecutionTable {
  fiscalYear: number;
  scope: string;
  /** "in progress" (spending so far) or "ended". */
  status: string;
  asOf: string;
  budget: number | null;
  spent: number | null;
  encumbered: number | null;
  /** spent / budget, 0-1, as the page shows it. */
  shareSpent: number | null;
  /** The largest lines by budget: agencies, funds or programs (with their agency). */
  lines: {
    name: string;
    agency?: string;
    budget: number | null;
    spent: number | null;
    shareSpent: number | null;
  }[];
  lineCount: number;
}

export interface AskExecution {
  source: string;
  /** The source's budget and spending columns, in its words, and what the budget figure is. */
  budgetFigure: string;
  spentFigure: string | null;
  tables: AskExecutionTable[];
  /** The latest program table, where the place publishes one. */
  programs: AskExecutionTable | null;
  comparisons: string[];
  missing: string[];
  notes: string[];
}

const tableOf = (t: ExecutionTable, n: number): AskExecutionTable => ({
  fiscalYear: t.fiscalYear,
  scope: t.scope.replace(/_/g, " "),
  status: t.status === "in_progress" ? "in progress" : "ended",
  asOf: t.asOf,
  budget: t.total.budget,
  spent: t.total.spent,
  encumbered: t.total.encumbered,
  shareSpent: t.total.share,
  lines: [...t.lines]
    .sort((a, b) => (b.budget ?? 0) - (a.budget ?? 0))
    .slice(0, n)
    .map((l) => ({
      name: l.name,
      ...(l.parent === undefined ? {} : { agency: l.parent.name }),
      budget: l.budget,
      spent: l.spent,
      shareSpent: l.share,
    })),
  lineCount: t.lines.length,
});

export function executionOf(file: BudgetExecutionFile | null): AskExecution | null {
  if (file === null) return null;
  const lead = file.tables.find((t) => t.columns.spent !== null) ?? file.tables[0];
  if (lead === undefined) return null;
  const programs = file.tables
    .filter((t) => t.dimension === "program")
    .sort((a, b) => b.fiscalYear - a.fiscalYear)[0];
  const col = (c: { label: string; definition: string | null }) =>
    `"${c.label}": ${c.definition === null ? "not defined by the source" : c.definition}`;
  return {
    source: `${file.publisher}, ${file.dataset.title}`,
    budgetFigure: `${col(lead.columns.budget)} (${BUDGET_KIND_WORDS[lead.budgetKind]})`,
    spentFigure: lead.columns.spent === null ? null : col(lead.columns.spent),
    tables: file.tables
      .filter((t) => t.dimension !== "program")
      .sort((a, b) => b.fiscalYear - a.fiscalYear || a.scope.localeCompare(b.scope))
      .map((t) => tableOf(t, 8)),
    programs: programs === undefined ? null : tableOf(programs, 12),
    comparisons: file.reconciliations.map(
      (r) =>
        `Fiscal ${r.fiscalYear}, ${r.measure === "budget" ? "budget" : r.withEncumbered ? "spending plus encumbrances" : "spending"}: ${r.ours} here against ${r.other.amount} (${r.other.label}); difference ${r.difference}. ${r.explanation.join(" ")}`,
    ),
    missing: file.missing.map(
      (g) => `Fiscal ${g.fiscalYear}, ${g.scope.replace(/_/g, " ")}: ${g.reason}`,
    ),
    notes: file.notes,
  };
}
