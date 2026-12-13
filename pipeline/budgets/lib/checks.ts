// The arithmetic and labeling checks every budget cycle must pass before it is written. Any
// problem blocks the place: the pipeline stops with the list, and the tests run the same checks
// on the committed files. docs/budgets-method.md lists them in plain English.
import {
  isBienniumOnly,
  isPositionsMeasure,
  snapshotReceipts,
  type BudgetBienniumSnapshot,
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
  /** The second reading's fingerprint, when the place keeps one (see assemble.ts). */
  fingerprint?: string;
}

/** What the per-snapshot checks read: a year's snapshot or a biennium's. */
type SnapshotLike = Pick<
  BudgetSnapshot,
  "id" | "stage" | "columnLabel" | "totals" | "tables" | "notes"
>;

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

function sumCheck(s: SnapshotLike, t: BudgetTable): CheckOutcome {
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

function tableTotalCheck(s: SnapshotLike, t: BudgetTable): CheckOutcome {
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

function generalWithinAll(s: SnapshotLike): CheckOutcome[] {
  const out: CheckOutcome[] = [];
  // Authorized positions (a cap) are not compared with the fund split: a cap is not a count of FTE.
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

function stageLabels(file: CycleInput, s: SnapshotLike): CheckOutcome {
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
  const compare = (p: SnapshotLike, a: SnapshotLike) => {
    for (const pt of p.totals)
      for (const at of a.totals)
        if (!pt.value.receipt.derived && key(pt.value.receipt) === key(at.value.receipt))
          problems.push(`${p.id} and ${a.id} cite the same printed figure`);
  };
  for (const p of file.snapshots.filter((s) => s.stage === "proposed"))
    for (const a of file.snapshots.filter(
      (s) => s.stage === "adopted" && s.fiscalYear === p.fiscalYear,
    ))
      compare(p, a);
  // The biennium's two-year figures: its proposal and its adoption are as distinct as a year's.
  const two = file.biennium?.snapshots ?? [];
  for (const p of two.filter((s) => s.stage === "proposed"))
    for (const a of two.filter((s) => s.stage === "adopted")) compare(p, a);
  return {
    id: "proposed-adopted-distinct",
    description: "No printed figure is used as both a proposed and an adopted figure",
    problems,
  };
}

function wholeDollars(s: SnapshotLike): CheckOutcome {
  const problems: string[] = [];
  for (const t of s.totals)
    if (!isPositionsMeasure(t.measure) && !Number.isInteger(t.value.amount))
      problems.push(`${s.id}: ${t.measure} total ${t.value.amount} is not whole dollars`);
  for (const t of s.tables) {
    if (!isPositionsMeasure(t.measure) && !t.lines.every((l) => Number.isInteger(l.amount)))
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

/**
 * The order the kinds of event run in. Hearings, committee reports and floor votes share a rank:
 * a budget moves between the chambers (House committee, House vote, Senate committee, Senate
 * vote), so no order among those kinds holds for every legislature.
 */
const EVENT_RANK: Partial<Record<BudgetCycleFile["events"][number]["kind"], number>> = {
  proposed_released: 0,
  proposed_filed: 1,
  notice_published: 2,
  hearing: 3,
  committee_report: 3,
  floor_vote: 3,
  adopted: 4,
};

function timeline(file: CycleInput): CheckOutcome {
  const problems: string[] = [];
  const held = file.events.filter((e) => EVENT_RANK[e.kind] !== undefined);
  const rank = (e: (typeof held)[number]) => EVENT_RANK[e.kind] ?? 0;
  const isProposal = (e: (typeof held)[number]) => rank(e) <= 1;
  const proposals = held.filter(isProposal);
  // Dates may be a month only; compare at the shorter precision.
  const later = (a: string, b: string) => a.slice(0, b.length) > b.slice(0, a.length);
  for (const a of held)
    for (const b of held) {
      if (rank(a) >= rank(b)) continue;
      // A cycle may hold several proposed snapshots (a preliminary budget, then an executive one)
      // with hearings between them. A notice, hearing, report or vote must follow the proposal it
      // reviews and may come before a later revision of the proposal, so such an event is ordered
      // against the cycle's first proposal only. Every proposal still precedes adoption.
      if (isProposal(a) && rank(b) < 4 && proposals.some((p) => later(a.date, p.date))) continue;
      if (later(a.date, b.date))
        problems.push(`${a.label} (${a.date}) comes after ${b.label} (${b.date})`);
    }
  return {
    id: "timeline-order",
    description: "The budget's dates run in order: proposal, notice, hearings, adoption",
    problems,
  };
}

/**
 * A biennium's General Fund total is at least the sum of the years' General Fund totals at the same
 * stage: the two-year all-funds figure holds the fiscal years' General Fund and more.
 */
function bienniumCoversYears(file: CycleInput, b: BudgetBienniumSnapshot): CheckOutcome[] {
  const years = file.snapshots.filter((s) => s.stage === b.stage);
  const sumOf = (scope: "general_fund") => {
    const totals = years.flatMap((y) =>
      y.totals.filter((t) => t.measure === "spending" && t.scope === scope),
    );
    return totals.length === years.length && years.length > 0
      ? totals.reduce((acc, t) => acc + t.value.amount, 0)
      : null;
  };
  const yearsGeneral = sumOf("general_fund");
  const all = b.totals.filter((t) => t.measure === "spending" && t.scope === "all_funds");
  if (yearsGeneral === null || all.length === 0) return [];
  return [
    {
      id: `biennium-covers-years-${b.id}`,
      description: `${b.id}: the two-year all-funds spending is at least the General Fund spending of the cycle's ${b.stage} years added together`,
      problems: all
        .filter((a) => a.value.amount < yearsGeneral)
        .map(
          (a) =>
            `${b.id}: two-year all funds ${fmt(a.value.amount)} is less than the years' General Fund ${fmt(yearsGeneral)}`,
        ),
    },
  ];
}

/**
 * A cycle with no fiscal-year snapshots (Wyoming, North Dakota, Oregon budget only for the
 * biennium): it must be biennial, and every one of its biennium's snapshots must carry a spending
 * total, so the cycle says what was proposed or adopted for the two years. Nothing is ever split
 * into a fiscal year. Run on such cycles only, so the checks of every other cycle are unchanged.
 */
function bienniumOnly(file: CycleInput): CheckOutcome[] {
  if (!isBienniumOnly(file)) return [];
  const problems: string[] = [];
  if (file.cadence !== "biennial")
    problems.push(`${file.cycle}: a cycle with no fiscal-year snapshots must be biennial`);
  const snapshots = file.biennium.snapshots;
  if (snapshots.length === 0)
    problems.push(`${file.cycle}: no fiscal-year snapshots and no biennium snapshots`);
  for (const b of snapshots)
    if (!b.totals.some((t) => t.measure === "spending"))
      problems.push(`${b.id}: a biennium-only cycle's snapshot has no spending total`);
  return [
    {
      id: "biennium-only",
      description: `${file.cycle}: the state budgets for the ${file.biennium.label} biennium as a whole and prints no fiscal-year figure, so every figure is a two-year total in the biennium table, each stage with a spending total, and none is split, halved or assigned to a fiscal year`,
      problems,
    },
  ];
}

/** Every check for one cycle. A cycle may be written only when every outcome has no problems. */
export function checkCycle(file: CycleInput): CheckOutcome[] {
  const out: CheckOutcome[] = [...bienniumOnly(file)];
  for (const s of [...file.snapshots, ...(file.biennium?.snapshots ?? [])]) {
    for (const t of s.tables) out.push(sumCheck(s, t), tableTotalCheck(s, t));
    out.push(...generalWithinAll(s), stageLabels(file, s), wholeDollars(s));
  }
  for (const b of file.biennium?.snapshots ?? []) out.push(...bienniumCoversYears(file, b));
  out.push(distinctStages(file), timeline(file));
  return out;
}

/** The problems of all outcomes, one per line, for an error message. */
export function failures(outcomes: CheckOutcome[]): string[] {
  return outcomes.flatMap((o) => o.problems);
}
