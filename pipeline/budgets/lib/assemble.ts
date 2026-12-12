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
import { figureFingerprint, pdfFigures, type DocumentBytes } from "./fingerprint.ts";
import { pdfplumberNumbers } from "./pdf.ts";
import type { CycleDraft, LoadedDocument, PlaceBudgetSpec, PlaceContext } from "./place.ts";

const SECOND_READING = {
  id: "second-reading",
  description:
    "Every figure read from a PDF page with pdftotext -layout is also among the numbers pdfplumber reads on that page",
};

/** Every snapshot of a draft that holds figures: the fiscal years' and the biennium's. */
function draftSnapshots(draft: CycleDraft) {
  return [...draft.snapshots, ...(draft.biennium?.snapshots ?? [])];
}

function documentBytes(docs: Map<string, LoadedDocument>): DocumentBytes {
  return new Map(
    [...docs].map(([id, d]) => [id, { format: d.spec.format, sha256: d.document.sha256 }]),
  );
}

/** Every PDF figure, confirmed among the numbers pdfplumber reads on the same page. */
export function secondReading(
  draft: CycleDraft,
  docs: Map<string, LoadedDocument>,
): CheckOutcome | null {
  const wanted = new Map<string, { page: number; amount: number; what: string }[]>();
  const snapshots = draftSnapshots(draft);
  for (const f of pdfFigures(snapshots, documentBytes(docs))) {
    const list = wanted.get(f.doc) ?? [];
    list.push({ page: f.page, amount: f.amount, what: f.where });
    wanted.set(f.doc, list);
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
  return { ...SECOND_READING, problems };
}

function citedDocuments(draft: CycleDraft, docs: Map<string, LoadedDocument>): BudgetDocument[] {
  const ids = new Set<string>();
  for (const e of draft.events) ids.add(e.receipt.doc);
  for (const s of draftSnapshots(draft))
    for (const r of snapshotReceipts(s)) {
      ids.add(r.doc);
      for (const input of r.derived?.inputs ?? []) ids.add(input.doc);
    }
  return [...docs.values()].filter((d) => ids.has(d.spec.id)).map((d) => d.document);
}

/**
 * The place's cycle files, each checked. `secondReader` turns on the pdfplumber reading of every
 * PDF figure (when pdfplumber is installed).
 *
 * A place that sets `secondReadingFingerprint` gets the hash of the figures the second reading
 * confirmed (fingerprint.ts) stored on its "second-reading" check. `trusted` maps a cycle to the
 * fingerprint committed for it: a cycle whose figures hash to the same value is not read again
 * (the pipeline passes none and always reads; the quick tests pass the committed ones).
 */
export function assembleCycles(
  spec: PlaceBudgetSpec,
  docs: Map<string, LoadedDocument>,
  ctx: PlaceContext,
  secondReader: boolean,
  trusted: ReadonlyMap<string, string> = new Map(),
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
      ...(draft.biennium ? { biennium: draft.biennium } : {}),
      notes: draft.notes,
    };
    const outcomes = checkCycle(base);
    const fingerprint = spec.secondReadingFingerprint
      ? figureFingerprint(draftSnapshots(draft), documentBytes(docs))
      : null;
    let second: CheckOutcome | null;
    if (fingerprint !== null && trusted.get(draft.cycle) === fingerprint)
      second = { ...SECOND_READING, problems: [], fingerprint };
    else {
      second = secondReader ? secondReading(draft, docs) : null;
      if (second && fingerprint !== null && second.problems.length === 0)
        second.fingerprint = fingerprint;
    }
    if (second) outcomes.push(second);
    const problems = failures(outcomes);
    if (problems.length > 0)
      throw new Error(
        `BLOCKED ${spec.placeId} ${draft.cycle}: ${problems.length} check(s) failed:\n  ${problems.join("\n  ")}`,
      );
    return validateBudgetCycle(
      {
        ...base,
        checks: outcomes.map((o) => ({
          id: o.id,
          description: o.description,
          passed: true,
          ...(o.fingerprint ? { fingerprint: o.fingerprint } : {}),
        })),
      },
      `${spec.placeId} ${draft.cycle}`,
    );
  });
}
