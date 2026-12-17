// Budget execution: how much of a budget has been spent, by agency or fund and fiscal year, from a
// dataset in which the government publishes its budget and its actual spending side by side
// (schema/budgets.ts, "execution"; docs/budgets-method.md, "Budget and spending so far").
//
// A place declares its tables (./execution-soda.ts builds them from Socrata queries); this file
// downloads the queries (data/raw/budgets/<placeId>/execution/, manifest
// data/raw-manifests/budget-execution-<placeId>.json), runs the checks, and assembles the file.
// Every figure is a sum the publisher's own portal computed, so each has one URL as its receipt.
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  EXECUTION_SCHEMA_VERSION,
  executionShare,
  fiscalYearEnd,
  type BudgetCheck,
  type BudgetDocument,
  type BudgetExecutionFile,
  type ExecutionGap,
  type ExecutionReconciliation,
  type ExecutionTable,
} from "../../../schema/budgets.ts";
import type { Source } from "../../../schema/types.ts";
import { sha256Hex } from "../../lib/hash.ts";
import { readManifest, upsertEntry, type Manifest } from "../../lib/manifest.ts";
import { fetchBudgetFile } from "./fetch.ts";
import { pdfPageCount, pdfPageText } from "./pdf.ts";

export interface ExecutionDocSpec {
  id: string;
  title: string;
  url: string;
  /** A CSV or web page is read as text (ctx.text), a JSON answer as JSON, a PDF page by page. */
  format: "json" | "pdf" | "csv" | "html";
  /** File name under data/raw/budgets/<placeId>/execution/. */
  file: string;
  coversYear: number;
  /** Publisher and terms for data/sources, when not the place's dataset publisher and terms. */
  publisher?: string;
  terms?: string;
  /**
   * Another pipeline's manifest (data/raw-manifests/<name>.json) that already holds this URL: its
   * cached bytes are reused, with their sha256 and retrieval date, instead of downloading again.
   */
  seedFrom?: string;
}

export interface ExecutionContext {
  json(docId: string): unknown;
  text(docId: string): string;
  pageText(docId: string, page: number): string;
  document(docId: string): BudgetDocument;
}

/** What a place's tables, comparisons and gaps come to before the shared checks. */
export interface ExecutionDraft {
  tables: ExecutionTable[];
  reconciliations: ExecutionReconciliation[];
  missing: ExecutionGap[];
  notes: string[];
}

export interface ExecutionPlaceSpec {
  placeId: string;
  placeName: string;
  fiscalYearStartMonth: number;
  publisher: string;
  /** The dataset's own page and its reuse terms (data/sources). */
  dataset: { title: string; url: string; terms: string };
  documents: ExecutionDocSpec[];
  build(ctx: ExecutionContext): ExecutionDraft;
}

export const sourceIdOf = (placeId: string, docId: string): string =>
  `budget-execution-${placeId}-${docId}`;

export function loadExecutionDocuments(
  root: string,
  spec: ExecutionPlaceSpec,
  opts: { offline: boolean; today: string; log: (line: string) => void },
): {
  docs: Map<string, { spec: ExecutionDocSpec; absPath: string; document: BudgetDocument }>;
  manifestPath: string;
  manifest: Manifest;
} {
  const manifestPath = join(root, "data", "raw-manifests", `budget-execution-${spec.placeId}.json`);
  const manifest = readManifest(manifestPath, `budget-execution-${spec.placeId}`);
  const docs = new Map<
    string,
    { spec: ExecutionDocSpec; absPath: string; document: BudgetDocument }
  >();
  for (const d of spec.documents) {
    if (docs.has(d.id)) throw new Error(`${spec.placeId}: document ${d.id} twice`);
    const relPath = `data/raw/budgets/${spec.placeId}/execution/${d.file}`;
    if (d.seedFrom !== undefined) seed(root, manifest, d.url, d.seedFrom, relPath, d.title);
    const { entry, absPath } = fetchBudgetFile(
      { repoRoot: root, manifest, ...opts },
      d.url,
      relPath,
      d.title,
    );
    docs.set(d.id, {
      spec: d,
      absPath,
      document: {
        id: d.id,
        title: d.title,
        publisher: d.publisher ?? spec.publisher,
        url: d.url,
        format: d.format,
        sha256: entry.sha256,
        bytes: entry.bytes,
        retrieved: entry.retrieved,
        pages: d.format === "pdf" ? pdfPageCount(absPath) : null,
        sourceId: sourceIdOf(spec.placeId, d.id),
      },
    });
  }
  return { docs, manifestPath, manifest };
}

/**
 * Copies a file another pipeline cached (same URL, sha256 confirmed) to `relPath`, with its manifest
 * entry, so a report already downloaded once is not fetched again. Does nothing once this
 * manifest has the URL, or when the other cache is absent (the download then happens as usual).
 */
function seed(
  root: string,
  manifest: Manifest,
  url: string,
  from: string,
  relPath: string,
  label: string,
): void {
  if (manifest.entries.some((e) => e.url === url)) return;
  const other = readManifest(join(root, "data", "raw-manifests", `${from}.json`), from);
  const entry = other.entries.find((e) => e.url === url);
  if (entry === undefined) throw new Error(`${from} has no entry for ${url}`);
  const src = join(root, entry.path);
  if (!existsSync(src) || sha256Hex(readFileSync(src)) !== entry.sha256) return;
  mkdirSync(dirname(join(root, relPath)), { recursive: true });
  copyFileSync(src, join(root, relPath));
  upsertEntry(manifest, { ...entry, label, path: relPath });
}

export function executionContext(
  docs: ReadonlyMap<string, { absPath: string; document: BudgetDocument }>,
): ExecutionContext {
  const doc = (id: string) => {
    const d = docs.get(id);
    if (d === undefined) throw new Error(`Unknown document ${id}`);
    return d;
  };
  const pages = new Map<string, string>();
  return {
    json: (id) => JSON.parse(readFileSync(doc(id).absPath, "utf8")) as unknown,
    text: (id) => readFileSync(doc(id).absPath, "utf8"),
    pageText(id, page) {
      const d = doc(id);
      if (d.document.format !== "pdf") throw new Error(`${id} is not a PDF`);
      if (page < 1 || page > (d.document.pages ?? 0)) throw new Error(`${id} has no page ${page}`);
      const key = `${id}#${page}`;
      if (!pages.has(key)) pages.set(key, pdfPageText(d.absPath, page));
      return pages.get(key) as string;
    },
    document: (id) => doc(id).document,
  };
}

// ---- checks ----

const CHECKS: Record<string, string> = {
  "execution-lines-sum":
    "Each table's lines add up to the total the portal computed for the same rows (each figure rounded to whole dollars, so within half a dollar a line).",
  "execution-share":
    "Every percent spent is the source's actual spending divided by the budget figure the source states, for the same rows.",
  "execution-status":
    "A year whose data runs to a date before the year ended is marked in progress; a year without data is listed as missing, never shown as zero.",
  "execution-scopes":
    "General Fund figures are never larger than the same year's all-funds figures, and no table mixes scopes.",
  "execution-reconciled":
    "Each comparison with a second published figure states both figures, the difference and why they differ.",
};

/** Throws with every problem found; returns the checks that passed. */
export function checkExecution(draft: ExecutionDraft, fiscalYearStartMonth: number): BudgetCheck[] {
  const problems: string[] = [];
  for (const t of draft.tables) {
    const where = `${t.id}`;
    for (const col of ["budget", "spent", "encumbered"] as const) {
      if (t.columns[col] === null) continue;
      const lines = t.lines.map((l) => l[col] ?? 0);
      const total = t.total[col];
      if (total === null) {
        problems.push(`${where}: no total for ${col}`);
        continue;
      }
      const sum = lines.reduce((a, b) => a + b, 0);
      if (Math.abs(sum - total) > 0.5 * t.lines.length + 0.5)
        problems.push(`${where}: ${col} lines sum to ${sum}, total ${total}`);
    }
    for (const row of [t.total, ...t.lines])
      if (row.share !== executionShare(row.budget, row.spent))
        problems.push(`${where}: a share is not spent / budget`);
    const end = fiscalYearEnd(t.fiscalYear, fiscalYearStartMonth);
    if (t.asOf <= end !== (t.status === "in_progress"))
      problems.push(`${where}: status ${t.status}, as of ${t.asOf}, year ends ${end}`);
  }
  // A General Fund total is at most the all-funds total of the same year, dimension and kind.
  for (const g of draft.tables.filter((t) => t.scope === "general_fund"))
    for (const a of draft.tables.filter(
      (t) =>
        t.scope === "all_funds" &&
        t.fiscalYear === g.fiscalYear &&
        t.dimension === g.dimension &&
        t.budgetKind === g.budgetKind,
    ))
      if (
        (g.total.budget ?? 0) > (a.total.budget ?? 0) ||
        (g.total.spent ?? 0) > (a.total.spent ?? 0)
      )
        problems.push(`${g.id}: General Fund larger than ${a.id}`);
  for (const r of draft.reconciliations) {
    const t = draft.tables.find((x) => x.id === r.table);
    if (t === undefined) {
      problems.push(`${r.id}: unknown table ${r.table}`);
      continue;
    }
    const ours =
      r.measure === "budget"
        ? t.total.budget
        : (t.total.spent ?? 0) + (r.withEncumbered ? (t.total.encumbered ?? 0) : 0);
    if (ours !== r.ours) problems.push(`${r.id}: ours ${r.ours} is not the table's ${ours}`);
  }
  for (const g of draft.missing)
    if (
      g.what === "year" &&
      draft.tables.some((t) => t.fiscalYear === g.fiscalYear && t.scope === g.scope)
    )
      problems.push(`missing ${g.fiscalYear} ${g.scope} has a table`);
  if (problems.length > 0) throw new Error(`execution checks failed:\n  ${problems.join("\n  ")}`);
  return Object.entries(CHECKS).map(([id, description]) => ({ id, description, passed: true }));
}

/** A comparison of a table's total with a second published figure. */
export function reconciliation(
  t: ExecutionTable,
  r: Omit<ExecutionReconciliation, "fiscalYear" | "table" | "ours" | "difference" | "share">,
): ExecutionReconciliation {
  const ours =
    r.measure === "budget"
      ? t.total.budget
      : t.total.spent === null
        ? null
        : t.total.spent + (r.withEncumbered ? (t.total.encumbered ?? 0) : 0);
  if (ours === null) throw new Error(`${r.id}: ${t.id} has no ${r.measure} total`);
  const difference = ours - r.other.amount;
  return {
    id: r.id,
    fiscalYear: t.fiscalYear,
    table: t.id,
    measure: r.measure,
    ours,
    withEncumbered: r.withEncumbered,
    other: r.other,
    difference,
    share: Math.round((difference / r.other.amount) * 10000) / 10000,
    explanation: r.explanation,
  };
}

export function assembleExecution(
  spec: ExecutionPlaceSpec,
  docs: ReadonlyMap<string, { document: BudgetDocument }>,
  draft: ExecutionDraft,
): BudgetExecutionFile {
  const checks = checkExecution(draft, spec.fiscalYearStartMonth);
  // Every document downloaded is listed: the queries the figures cite, the metadata their dates
  // come from, and the reports the comparisons read.
  const documents = [...docs.values()].map((d) => d.document);
  return {
    schemaVersion: EXECUTION_SCHEMA_VERSION,
    placeId: spec.placeId,
    placeName: spec.placeName,
    fiscalYearStartMonth: spec.fiscalYearStartMonth,
    publisher: spec.publisher,
    dataset: { title: spec.dataset.title, url: spec.dataset.url },
    documents,
    tables: draft.tables,
    reconciliations: draft.reconciliations,
    missing: draft.missing,
    checks,
    notes: draft.notes,
  };
}

/** One source per downloaded document, for data/sources/budgets-execution-<placeId>.json. */
export function executionSources(
  spec: ExecutionPlaceSpec,
  docs: ReadonlyMap<string, { spec: ExecutionDocSpec; document: BudgetDocument }>,
): Source[] {
  return [...docs.values()].map((d) => ({
    id: d.document.sourceId,
    name: d.document.publisher,
    dataset: d.spec.title,
    url: d.spec.url,
    coversYear: d.spec.coversYear,
    retrieved: d.document.retrieved,
    sha256: d.document.sha256,
    terms: d.spec.terms ?? spec.dataset.terms,
  }));
}
