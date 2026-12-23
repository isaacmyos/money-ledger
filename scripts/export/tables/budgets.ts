// Budgets (what governments planned, from their budget books and portals) and budget execution
// (what they spent against those budgets, so far or for a closed year).
import {
  isPositionsMeasure,
  validateBudgetCycle,
  validateBudgetExecution,
  type BudgetCycleFile,
  type BudgetReceipt,
} from "../../../schema/budgets.ts";
import { firstOf } from "../../../shared/must.ts";
import { num, text, type Row } from "../columns.ts";
import type { Context } from "../context.ts";
import { FileRows, fiscalLabel, fiscalPeriod, type Extractor, type Fact } from "../emit.ts";
import { cap, inYear, statusWords, usd, val, who } from "../facts.ts";
import { possessiveName } from "../../../site/pages/names.ts";

const SCOPE_WORDS: Record<string, string> = {
  all_funds: "all funds",
  general_fund: "the general fund",
  non_general_fund: "funds other than the general fund",
};

export const budgets: Extractor = {
  def: {
    name: "budgets",
    title: "Budgets (budget books and portals)",
    description:
      "What governments planned: each budget cycle's proposed and adopted figures from the government's own budget documents, by fiscal year (or for a two-year biennium), as totals and as tables by department, fund, revenue source or category, every line with the page of the document it was read from. A budget is a plan, not spending (status planned). The same fiscal year appears in several cycles and stages (proposed, adopted, restated a year later, planned out-years): pick one snapshot before comparing.",
    method: "docs/budgets-method.md",
    extra: [
      text(
        "row_kind",
        "total (a snapshot's headline total), table_total (a table's printed total) or line.",
      ),
      text("cycle", "The budget cycle the file covers (fy2026-2027)."),
      text("cycle_label", "The cycle, as the government names it."),
      text("snapshot_id", "The snapshot: one fiscal year at one stage, or the two-year biennium."),
      text("stage", "proposed or adopted."),
      text("stage_label", "The stage, as the document names it."),
      text(
        "role",
        "budget_year, biennium_year, planned_out_year, prior_year_restated, or biennium (a two-year table).",
      ),
      text("column_label", "The document's column heading for this snapshot."),
      text("budget_measure", "spending, revenue, positions (FTE) or authorized_positions."),
      text(
        "basis_key",
        "The basis the figures are on: one government's own definition of a total.",
      ),
      text("basis", "That basis, in words."),
      text("dimension", "For a table: department, fund, source or category."),
      text("table_id", "The table's id within the snapshot."),
      text("table_title", "The table's title."),
      text("line_key", "A line's key within its table."),
      text("line_name", "The line's name, cleaned for reading."),
      text("original_name", "The line's name exactly as the document prints it."),
      text("doc_id", "The document the figure was read from (its receipt is source_id)."),
      text("doc_page", "The page label of the figure in the document."),
      text("doc_table", "The printed table the figure was read from."),
      text("doc_row", "The printed row."),
      text("doc_column", "The printed column."),
      text("derived", "When the figure is computed from printed ones: how."),
    ],
  },
  fact(r) {
    if (r.value === null || r.row_kind !== "total" || r.budget_measure !== "spending") return null;
    if (r.role !== "budget_year" && r.role !== "biennium_year" && r.role !== "biennium")
      return null;
    const name = possessiveName(String(r.place_name));
    const stage = String(r.stage);
    const fromWhere = SCOPE_WORDS[String(r.scope)] ?? String(r.scope);
    const when =
      r.role === "biennium"
        ? `for the ${String(r.year_label)} biennium`
        : inYear(r).replace(/^in /, "for ");
    return `${cap(name)} ${stage} budget ${when} planned ${usd(val(r))} of spending from ${fromWhere}, as its budget documents print it.`;
  },
  *rows(ctx) {
    for (const dir of ctx.dirs("data/budgets"))
      for (const file of ctx.files(`data/budgets/${dir}`, /^fy[\d-]+\.json$/))
        yield* cycleRows(ctx, file);
  },
};

function* cycleRows(ctx: Context, file: string): Generator<Row> {
  const c: BudgetCycleFile = ctx.read(file, validateBudgetCycle);
  const p = ctx.place(c.placeId);
  const docs = new Map(c.documents.map((d) => [d.id, d.sourceId]));
  const out = new FileRows(
    ctx,
    "budgets",
    file,
    c.documents.map((d) => d.sourceId),
  );
  const cite = (r: BudgetReceipt) => ({
    sourceId: docs.get(r.doc) ?? firstOf(c.documents).sourceId,
    extra: {
      doc_id: r.doc,
      doc_page: r.pageLabel,
      doc_table: r.table,
      doc_row: r.row,
      doc_column: r.column,
      derived: r.derived?.method ?? null,
    },
  });
  const cycleExtra = { cycle: c.cycle, cycle_label: c.cycleLabel };
  const snapshots: {
    s: (typeof c.snapshots)[number] | NonNullable<BudgetCycleFile["biennium"]>["snapshots"][number];
    base: Omit<Fact, "measure" | "value" | "unit" | "scope">;
    role: string;
  }[] = [];
  for (const s of c.snapshots)
    snapshots.push({
      s,
      role: s.role,
      base: {
        place: p,
        year: s.fiscalYear,
        yearLabel: fiscalLabel(s.fiscalYear, c.fiscalYearStartMonth),
        ...fiscalPeriod(s.fiscalYear, c.fiscalYearStartMonth),
        status: "planned",
      },
    });
  if (c.biennium !== undefined) {
    const years = /^fy(\d{4})-(\d{4})$/.exec(c.cycle);
    const first = Number(years?.[1]);
    const second = Number(years?.[2]);
    for (const s of c.biennium.snapshots)
      snapshots.push({
        s,
        role: "biennium",
        base: {
          place: p,
          year: null,
          yearLabel: `${c.biennium.label} biennium (${fiscalLabel(first, c.fiscalYearStartMonth).replace(/^fiscal \d{4}, /, "")} and ${fiscalLabel(second, c.fiscalYearStartMonth).replace(/^fiscal \d{4}, /, "")})`,
          start: fiscalPeriod(first, c.fiscalYearStartMonth).start,
          end: fiscalPeriod(second, c.fiscalYearStartMonth).end,
          status: "planned",
        },
      });
  }
  for (const { s, base, role } of snapshots) {
    const snap = {
      ...cycleExtra,
      snapshot_id: s.id,
      stage: s.stage,
      stage_label: s.stageLabel,
      role,
      column_label: s.columnLabel,
    };
    for (const t of s.totals) {
      const c1 = cite(t.value.receipt);
      yield out.row({
        ...base,
        scope: t.scope,
        measure: `${t.measure}.total`,
        label: `${t.measure === "spending" ? "Spending" : t.measure === "revenue" ? "Revenue" : "Positions"}, ${SCOPE_WORDS[t.scope] ?? t.scope}`,
        value: t.value.amount,
        unit: isPositionsMeasure(t.measure) ? "fte" : "usd",
        sourceId: c1.sourceId,
        extra: {
          ...snap,
          ...c1.extra,
          row_kind: "total",
          budget_measure: t.measure,
          basis_key: t.basisKey,
          basis: t.basis,
        },
      });
    }
    for (const t of s.tables) {
      const unit = isPositionsMeasure(t.measure) ? ("fte" as const) : ("usd" as const);
      const tableExtra = {
        ...snap,
        budget_measure: t.measure,
        basis_key: t.basisKey,
        dimension: t.dimension,
        table_id: t.id,
        table_title: t.title,
      };
      const c1 = cite(t.total.receipt);
      yield out.row({
        ...base,
        scope: t.scope,
        measure: `${t.measure}.${t.dimension}.total`,
        label: t.title,
        value: t.total.amount,
        unit,
        precision: t.precision === 1 ? null : t.precision,
        sourceId: c1.sourceId,
        extra: { ...tableExtra, ...c1.extra, row_kind: "table_total" },
      });
      for (const l of t.lines) {
        const c2 = cite(l.receipt);
        yield out.row({
          ...base,
          scope: t.scope,
          measure: `${t.measure}.${t.dimension}`,
          label: l.name,
          value: l.amount,
          unit,
          precision: t.precision === 1 ? null : t.precision,
          sourceId: c2.sourceId,
          extra: {
            ...tableExtra,
            ...c2.extra,
            row_kind: "line",
            line_key: l.key,
            line_name: l.name,
            original_name: l.original,
          },
        });
      }
    }
  }
}

export const budgetExecution: Extractor = {
  def: {
    name: "budget_execution",
    title: "Budget execution (spending against the budget)",
    description:
      "For the governments that publish it: each fiscal year's budget (adopted, revised or available, as the column says) and what was spent and encumbered against it, by department, fund or program, from the government's own ledger or portal. A year in progress is spending so far (status so_far, as_of the publisher's last update); a closed year is final.",
    method: "docs/budgets-method.md",
    extra: [
      text("table_id", "The table's id."),
      text("table_title", "The table's title."),
      text("dimension", "department, fund or program."),
      text("budget_kind", "What the budget column is: adopted, revised, available or unstated."),
      text("column_label", "The publisher's own name for the column this measure comes from."),
      text(
        "column_definition",
        "The publisher's own definition of that column, where it gives one.",
      ),
      text("basis_key", "The basis key."),
      text("basis", "The basis, in words."),
      text("row_kind", "total or line."),
      text("line_key", "A line's key."),
      text("line_name", "The line's name, cleaned for reading."),
      text("original_name", "The line's name exactly as published."),
      text("parent_name", "A program line's department or fund."),
      text("as_of_basis", "What the as-of date is."),
      num(
        "spent_share",
        "Spent divided by budget, as the site shows it (null when the budget isn't positive).",
      ),
    ],
  },
  fact(r) {
    if (
      r.value === null ||
      r.row_kind !== "total" ||
      r.measure !== "spent" ||
      r.scope !== "all_funds"
    )
      return null;
    const so = r.status === "so_far" ? statusWords(r) : "";
    return `${cap(who({ ...r, scope: r.place_kind === "state" ? "state_government" : "city_government" }))} spent ${usd(val(r))} from all funds ${inYear(r)}${so}, by its own ledger.`;
  },
  *rows(ctx) {
    for (const dir of ctx.dirs("data/budgets")) {
      const file = `data/budgets/${dir}/execution.json`;
      if (!ctx.exists(file)) continue;
      const e = ctx.read(file, validateBudgetExecution);
      const p = ctx.place(e.placeId);
      const docs = new Map(e.documents.map((d) => [d.id, d.sourceId]));
      const out = new FileRows(
        ctx,
        "budget_execution",
        file,
        e.documents.map((d) => d.sourceId),
      );
      for (const t of e.tables) {
        const base = {
          place: p,
          scope: t.scope,
          year: t.fiscalYear,
          yearLabel: fiscalLabel(t.fiscalYear, e.fiscalYearStartMonth),
          ...fiscalPeriod(t.fiscalYear, e.fiscalYearStartMonth),
          status: t.status === "in_progress" ? ("so_far" as const) : ("final" as const),
          asOf: t.asOf,
        };
        const tx = {
          table_id: t.id,
          table_title: t.title,
          dimension: t.dimension,
          budget_kind: t.budgetKind,
          basis_key: t.basisKey,
          basis: t.basis,
          as_of_basis: t.asOfBasis,
        };
        const lines = [
          { kind: "total", a: t.total, key: null, name: null, original: null, parent: null },
          ...t.lines.map((l) => ({
            kind: "line",
            a: l,
            key: l.key,
            name: l.name,
            original: l.original,
            parent: l.parent?.name ?? null,
          })),
        ];
        for (const l of lines) {
          const sourceId = docs.get(l.a.doc) ?? firstOf(e.documents).sourceId;
          const lx = {
            ...tx,
            row_kind: l.kind,
            line_key: l.key,
            line_name: l.name,
            original_name: l.original,
            parent_name: l.parent,
            spent_share: l.a.share,
          };
          for (const m of ["budget", "spent", "encumbered"] as const) {
            const col = t.columns[m];
            if (col === null) continue;
            const v = l.a[m];
            yield out.row({
              ...base,
              measure: m,
              label: `${col.label}${l.name === null ? "" : `: ${l.name}`}`,
              value: v,
              missing: v === null ? "not_reported" : null,
              unit: "usd",
              sourceId,
              extra: { ...lx, column_label: col.label, column_definition: col.definition },
            });
          }
        }
      }
    }
  },
};
