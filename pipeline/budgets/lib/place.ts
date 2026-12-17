// What a place file (pipeline/budgets/<folder>/<placeId>.ts) declares, and what the runner hands it.
// A place file lists the documents to download and, for each budget cycle, which page and table
// holds which figure: that is the judgment a per-place agent makes and records. Everything else
// (downloading, parsing, receipts, checks, writing) is shared.
import type {
  BudgetBiennium,
  BudgetCycleFile,
  BudgetDocument,
  BudgetEvent,
  BudgetSnapshot,
} from "../../../schema/budgets.ts";
import type { SecondReadingAlternate } from "./alternate-reading.ts";

export interface DocumentSpec {
  id: string;
  /** The document's own title, as on its cover or page. */
  title: string;
  publisher: string;
  url: string;
  format: BudgetDocument["format"];
  /** File name under data/raw/budgets/<placeId>/. */
  file: string;
  /** The fiscal year the document is about (for data/sources). */
  coversYear: number;
  terms: string;
}

export interface LoadedDocument {
  spec: DocumentSpec;
  absPath: string;
  document: BudgetDocument;
}

export interface PlaceContext {
  doc(id: string): LoadedDocument;
  /** pdftotext -layout text of one PDF page (1-based). */
  pageText(docId: string, page: number): string;
  /** A JSON document, parsed. */
  json(docId: string): unknown;
  /** An HTML document's visible text, tags removed and whitespace collapsed. */
  htmlText(docId: string): string;
}

/** A cycle as a place file builds it; the runner adds the documents it cites and the checks. */
export interface CycleDraft {
  cycle: BudgetCycleFile["cycle"];
  cycleLabel: string;
  cadence: BudgetCycleFile["cadence"];
  events: BudgetEvent[];
  snapshots: BudgetSnapshot[];
  /** Two-year figures of a biennial cycle (Washington's accounts other than the General Fund-State). */
  biennium?: BudgetBiennium;
  notes: string[];
}

export interface CensusComparisonSpec {
  fiscalYear: number;
  cycle: string;
  snapshot: string;
  /** Why the two figures differ: what each counts that the other does not, for this place. */
  differences: string[];
}

export interface PlaceBudgetSpec {
  placeId: string;
  placeName: string;
  fiscalYearStartMonth: number;
  documents: DocumentSpec[];
  /**
   * Keep a fingerprint of the figures the second reading confirmed, so tests recheck the hash and
   * not the pages (lib/fingerprint.ts). For places whose books are too large to read twice in a test.
   */
  secondReadingFingerprint?: boolean;
  /**
   * Tables whose figures pdfplumber cannot confirm (it spaces the digits of some small figures),
   * confirmed instead by an exact pdftotext -raw re-read of the same row (lib/alternate-reading.ts).
   * Documented on the cycle's "second-reading-alternate" check. Not for places that keep a
   * fingerprint: the fingerprint skips the reading the check is recorded from.
   */
  secondReadingAlternates?: SecondReadingAlternate[];
  cycles(ctx: PlaceContext): CycleDraft[];
  census: { comparisons: CensusComparisonSpec[]; unavailable: string | null };
}
