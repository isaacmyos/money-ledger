// The arithmetic and labeling checks every budget cycle must pass before it is written. Any
// problem blocks the place: the pipeline stops with the list, and the tests run the same checks
// on the committed files. docs/budgets-method.md lists them in plain English.
import {
  snapshotReceipts,
  type BudgetCycleFile,
  type BudgetReceipt,
  type BudgetSnapshot,
  type BudgetStage,
  type BudgetTable,
} from "../../../schema/budgets.ts";
import { aliasStage } from "./stage-aliases.ts";

export interface CheckOutcome {
  id: string;
  description: string;
  problems: string[];
}

type CycleInput = Omit<BudgetCycleFile, "checks">;

const STAGE_WORDS: Record<BudgetStage, RegExp> = {
  proposed: /propos|recommend|prelim|request|tentative|planned|introduced|governor'?s budget/i,
  adopted: /adopt|approved|enact|appropriat|final budget/i,
};

const OTHER: Record<BudgetStage, BudgetStage> = { proposed: "adopted", adopted: "proposed" };

/** Columns that are not a budget at either stage: actuals, estimates, amended or revised budgets, outlooks. */
const NOT_A_BUDGET =
  /actual|estimat|amend|revis|outlook|project(ed|ion)|forecast|year.to.date|ytd/i;

const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** Printed figures are each rounded to the table's precision, so a sum may be off by half a unit per figure. */
function roundingSlack(precision: number, figures: number): number {
  return (precision * figures) / 2 + 1e-9;
}

function namesStage(text: string, stage: BudgetStage): boolean {
  const alias = aliasStage(text);
  if (alias) return alias === stage;
  return STAGE_WORDS[stage].test(text) && !STAGE_WORDS[OTHER[stage]].test(text);
}

/** Whether a column is not a budget at either stage (an approved alias always is one). */
function notABudget(column: string): boolean {
  return aliasStage(column) === null && NOT_A_BUDGET.test(column);
}

function sumCheck(s: BudgetSnapshot, t: BudgetTable): CheckOutcome {
  const sum = t.lines.reduce((acc, l) => acc + l.amount, 0);
  const slack = roundingSlack(t.precision, t.lines.length + 1);
  const off = Math.abs(sum - t.total.amount);
  return {
    id: `sum-${s.id}-${t.id}`,
    description: `${s.id}: the ${t.lines.length} lines of "${t.title}" add up to its stated total of ${fmt(t.total.amount)} (within the book's rounding, ${fmt(slack)})`,
    problems:
      off <= slack
        ? []
        : [
            `${s.id} ${t.id}: lines add up to ${fmt(sum)}, the table's total is ${fmt(t.total.amount)} (off by ${fmt(off)})`,
          ],
  };
}

function tableTotalCheck(s: BudgetSnapshot, t: BudgetTable): CheckOutcome {
  const matches = s.totals.filter(
    (x) => x.measure === t.measure && x.scope === t.scope && x.basisKey === t.basisKey,
  );
  const problems: string[] = [];
  if (matches.length === 0)
    problems.push(`${s.id} ${t.id}: no ${t.measure} ${t.scope} total on basis ${t.basisKey}`);
  for (const m of matches) {
    if (Math.abs(m.value.amount - t.total.amount) > t.precision + 1e-9)
      problems.push(
        `${s.id} ${t.id}: table total ${fmt(t.total.amount)} differs from the ${t.basisKey} total ${fmt(m.value.amount)}`,
      );
  }
  return {
    id: `total-${s.id}-${t.id}`,
    description: `${s.id}: the total of "${t.title}" equals the snapshot's ${t.measure} ${t.scope.replace("_", " ")} total on the same basis`,
    problems,
  };
}

function generalWithinAll(s: BudgetSnapshot): CheckOutcome[] {
  const out: CheckOutcome[] = [];
  for (const measure of ["spending", "revenue", "positions"] as const) {
    const all = s.totals.filter((t) => t.measure === measure && t.scope === "all_funds");
    const general = s.totals.filter((t) => t.measure === measure && t.scope === "general_fund");
    const nonGeneral = s.totals.filter(
      (t) => t.measure === measure && t.scope === "non_general_fund",
    );
    if (all.length > 0 && general.length > 0) {
      const problems: string[] = [];
      for (const g of general)
        for (const a of all)
          if (g.value.amount > a.value.amount)
            problems.push(
              `${s.id}: general fund ${measure} ${fmt(g.value.amount)} is more than all funds ${fmt(a.value.amount)} (${a.basisKey})`,
            );
      out.push({
        id: `general-within-all-${s.id}-${measure}`,
        description: `${s.id}: general fund ${measure} is no more than all-funds ${measure}`,
        problems,
      });
    }
    if (all.length > 0 && general.length > 0 && nonGeneral.length > 0) {
      const sums = general.flatMap((g) => nonGeneral.map((n) => g.value.amount + n.value.amount));
      const ok = sums.some((sum) => all.some((a) => Math.abs(a.value.amount - sum) <= 1));
      out.push({
        id: `general-plus-other-${s.id}-${measure}`,
        description: `${s.id}: general fund plus other funds equals all funds (${measure})`,
        problems: ok ? [] : [`${s.id}: general fund plus other funds does not equal all funds`],
      });
    }
  }
  return out;
}

function stageLabels(file: CycleInput, s: BudgetSnapshot): CheckOutcome {
  const problems: string[] = [];
  const titles = new Map(file.documents.map((d) => [d.id, d.title]));
  if (!namesStage(s.columnLabel, s.stage) || notABudget(s.columnLabel))
    problems.push(`${s.id}: column "${s.columnLabel}" does not name the ${s.stage} stage`);
  const check = (r: BudgetReceipt) => {
    if (r.derived) {
      if (!r.derived.method.toLowerCase().includes(s.stage))
        problems.push(`${s.id}: derived figure's method does not say it is the ${s.stage} figure`);
      return;
    }
    const column = r.column ?? "";
    if (notABudget(column)) {
      problems.push(`${s.id}: figure from column "${column}" is not a proposed or adopted budget`);
      return;
    }
    if (
      aliasStage(column) ||
      STAGE_WORDS.proposed.test(column) ||
      STAGE_WORDS.adopted.test(column)
    ) {
      if (!namesStage(column, s.stage))
        problems.push(`${s.id}: figure from column "${column}" is not a ${s.stage} column`);
      return;
    }
    const title = titles.get(r.doc) ?? "";
    if (!namesStage(title, s.stage))
      problems.push(
        `${s.id}: column "${column}" names no stage and the document "${title}" is not a ${s.stage} book`,
      );
  };
  for (const r of snapshotReceipts(s)) check(r);
  return {
    id: `stage-${s.id}`,
    description: `${s.id}: every figure comes from a column or book labeled ${s.stage}`,
    problems: [...new Set(problems)],
  };
}

function distinctStages(file: CycleInput): CheckOutcome {
  const problems: string[] = [];
  const key = (r: BudgetReceipt) => `${r.doc}|${r.page}|${r.table}|${r.row}|${r.column}`;
  for (const p of file.snapshots.filter((s) => s.stage === "proposed"))
    for (const a of file.snapshots.filter(
      (s) => s.stage === "adopted" && s.fiscalYear === p.fiscalYear,
    ))
      for (const pt of p.totals)
        for (const at of a.totals)
          if (!pt.value.receipt.derived && key(pt.value.receipt) === key(at.value.receipt))
            problems.push(`${p.id} and ${a.id} cite the same printed figure`);
  return {
    id: "proposed-adopted-distinct",
    description: "No printed figure is used as both a proposed and an adopted figure",
    problems,
  };
}

function wholeDollars(s: BudgetSnapshot): CheckOutcome {
  const problems: string[] = [];
  for (const t of s.totals)
    if (t.measure !== "positions" && !Number.isInteger(t.value.amount))
      problems.push(`${s.id}: ${t.measure} total ${t.value.amount} is not whole dollars`);
  for (const t of s.tables) {
    if (t.measure !== "positions" && !t.lines.every((l) => Number.isInteger(l.amount)))
      problems.push(`${s.id} ${t.id}: a line is not whole dollars`);
    const keys = t.lines.map((l) => l.key);
    if (new Set(keys).size !== keys.length)
      problems.push(`${s.id} ${t.id}: two lines normalize to the same name`);
  }
  return {
    id: `units-${s.id}`,
    description: `${s.id}: money is whole dollars and no two lines of a table share a normalized name`,
    problems,
  };
}

const EVENT_ORDER = [
  "proposed_released",
  "proposed_filed",
  "notice_published",
  "hearing",
  "adopted",
];

function timeline(file: CycleInput): CheckOutcome {
  const problems: string[] = [];
  const held = file.events.filter((e) => EVENT_ORDER.includes(e.kind));
  for (const a of held)
    for (const b of held) {
      const before = EVENT_ORDER.indexOf(a.kind) < EVENT_ORDER.indexOf(b.kind);
      if (before && a.date.slice(0, b.date.length) > b.date.slice(0, a.date.length))
        problems.push(`${a.label} (${a.date}) comes after ${b.label} (${b.date})`);
    }
  return {
    id: "timeline-order",
    description: "The budget's dates run in order: proposal, notice, hearings, adoption",
    problems,
  };
}

/** Every check for one cycle. A cycle may be written only when every outcome has no problems. */
export function checkCycle(file: CycleInput): CheckOutcome[] {
  const out: CheckOutcome[] = [];
  for (const s of file.snapshots) {
    for (const t of s.tables) out.push(sumCheck(s, t), tableTotalCheck(s, t));
    out.push(...generalWithinAll(s), stageLabels(file, s), wholeDollars(s));
  }
  out.push(distinctStages(file), timeline(file));
  return out;
}

/** The problems of all outcomes, one per line, for an error message. */
export function failures(outcomes: CheckOutcome[]): string[] {
  return outcomes.flatMap((o) => o.problems);
}
