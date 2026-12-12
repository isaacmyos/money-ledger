// Assemble a place's cycle files from its place file: cited documents, events, snapshots, and the
// checks. Any failed check blocks the place with the full list of problems; nothing is returned.
import {
  BUDGETS_SCHEMA_VERSION,
  snapshotReceipts,
  validateBudgetCycle,
  type BudgetCycleFile,
  type BudgetDocument,
} from "../../../schema/budgets.ts";
import { checkCycle, failures, type CheckOutcome } from "./checks.ts";
import { pdfplumberNumbers } from "./pdf.ts";
import type { CycleDraft, LoadedDocument, PlaceBudgetSpec, PlaceContext } from "./place.ts";

/** Every PDF figure, confirmed among the numbers pdfplumber reads on the same page. */
export function secondReading(
  draft: CycleDraft,
  docs: Map<string, LoadedDocument>,
): CheckOutcome | null {
  const wanted = new Map<string, { page: number; amount: number; what: string }[]>();
  for (const s of draft.snapshots) {
    const values = [
      ...s.totals.map((t) => t.value),
      ...s.tables.flatMap((t) => [t.total, ...t.lines]),
    ];
    for (const v of values) {
      const r = v.receipt;
      if (r.derived || r.page === null || docs.get(r.doc)?.spec.format !== "pdf") continue;
      const list = wanted.get(r.doc) ?? [];
      list.push({ page: r.page, amount: v.amount, what: `${s.id} ${r.table} / ${r.row}` });
      wanted.set(r.doc, list);
    }
  }
  if (wanted.size === 0) return null;
  const problems: string[] = [];
  for (const [docId, list] of wanted) {
    const pages = [...new Set(list.map((x) => x.page))].sort((a, b) => a - b);
    const numbers = pdfplumberNumbers(docs.get(docId)?.absPath as string, pages);
    for (const x of list) {
      const found = numbers.get(x.page) ?? [];
      // A table printed in thousands or millions holds dollars; its printed figure is the scaled one.
      const printed = [1, 1e3, 1e6].map((unit) => Math.abs(x.amount) / unit);
      if (!found.some((n) => printed.some((p) => Math.abs(Math.abs(n) - p) < 1e-6)))
        problems.push(`${x.what}: ${x.amount} not read by pdfplumber on ${docId} p${x.page}`);
    }
  }
  return {
    id: "second-reading",
    description:
      "Every figure read from a PDF page with pdftotext -layout is also among the numbers pdfplumber reads on that page",
    problems,
  };
}

function citedDocuments(draft: CycleDraft, docs: Map<string, LoadedDocument>): BudgetDocument[] {
  const ids = new Set<string>();
  for (const e of draft.events) ids.add(e.receipt.doc);
  for (const s of draft.snapshots)
    for (const r of snapshotReceipts(s)) {
      ids.add(r.doc);
      for (const input of r.derived?.inputs ?? []) ids.add(input.doc);
    }
  return [...docs.values()].filter((d) => ids.has(d.spec.id)).map((d) => d.document);
}

/**
 * The place's cycle files, each checked. `secondReader` turns on the pdfplumber reading of every
 * PDF figure (when pdfplumber is installed).
 */
export function assembleCycles(
  spec: PlaceBudgetSpec,
  docs: Map<string, LoadedDocument>,
  ctx: PlaceContext,
  secondReader: boolean,
): BudgetCycleFile[] {
  return spec.cycles(ctx).map((draft) => {
    const base: Omit<BudgetCycleFile, "checks"> = {
      schemaVersion: BUDGETS_SCHEMA_VERSION,
      placeId: spec.placeId,
      placeName: spec.placeName,
      cycle: draft.cycle,
      cycleLabel: draft.cycleLabel,
      fiscalYearStartMonth: spec.fiscalYearStartMonth,
      cadence: draft.cadence,
      documents: citedDocuments(draft, docs),
      events: draft.events,
      snapshots: draft.snapshots,
      notes: draft.notes,
    };
    const outcomes = checkCycle(base);
    const second = secondReader ? secondReading(draft, docs) : null;
    if (second) outcomes.push(second);
    const problems = failures(outcomes);
    if (problems.length > 0)
      throw new Error(
        `BLOCKED ${spec.placeId} ${draft.cycle}: ${problems.length} check(s) failed:\n  ${problems.join("\n  ")}`,
      );
    return validateBudgetCycle(
      {
        ...base,
        checks: outcomes.map((o) => ({ id: o.id, description: o.description, passed: true })),
      },
      `${spec.placeId} ${draft.cycle}`,
    );
  });
}
