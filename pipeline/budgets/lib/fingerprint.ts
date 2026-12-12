// A fingerprint of the PDF figures a cycle's second reading confirms: the sha256 of every figure
// read from a PDF, as "<document sha256>|<page>|<amount>" lines, sorted and without repeats.
//
// The second reading (pdfplumber, see assemble.ts) is slow on large books, and every test that
// rebuilds a place from its cached books would repeat it. A place may therefore ask for a
// fingerprint (PlaceBudgetSpec.secondReadingFingerprint): the pipeline reads the pages once, and
// when every figure is confirmed it stores this hash on the cycle's "second-reading" check. A later
// run (the raw-file test, the committed-data test) recomputes the hash from the figures and the
// documents' own sha256, without pdfplumber: the same hash means the same figures from the same
// bytes that were confirmed. Any changed figure, page or document changes it. Reading every page
// again is the slow test, tests/budgets/raw-slow.test.ts.
import { createHash } from "node:crypto";
import type { BudgetReceipt } from "../../../schema/budgets.ts";

interface Figures {
  id: string;
  totals: { value: { amount: number; receipt: BudgetReceipt } }[];
  tables: {
    total: { amount: number; receipt: BudgetReceipt };
    lines: { amount: number; receipt: BudgetReceipt }[];
  }[];
}

/** The documents' formats and fingerprints, by id. */
export type DocumentBytes = ReadonlyMap<string, { format: string; sha256: string }>;

/** Every PDF figure of the snapshots with its page, as the second reading checks them. */
export function pdfFigures(
  snapshots: Figures[],
  docs: DocumentBytes,
): {
  doc: string;
  sha256: string;
  page: number;
  amount: number;
  where: string;
  table: string;
  row: string | null;
}[] {
  const out: ReturnType<typeof pdfFigures> = [];
  for (const s of snapshots) {
    const values = [
      ...s.totals.map((t) => t.value),
      ...s.tables.flatMap((t) => [t.total, ...t.lines]),
    ];
    for (const v of values) {
      const r = v.receipt;
      const doc = docs.get(r.doc);
      if (r.derived || r.page === null || doc?.format !== "pdf") continue;
      out.push({
        doc: r.doc,
        sha256: doc.sha256,
        page: r.page,
        amount: v.amount,
        where: `${s.id} ${r.table} / ${r.row}`,
        table: r.table,
        row: r.row,
      });
    }
  }
  return out;
}

/** The fingerprint, or null when the snapshots hold no PDF figure (nothing is read twice). */
export function figureFingerprint(snapshots: Figures[], docs: DocumentBytes): string | null {
  const lines = new Set(
    pdfFigures(snapshots, docs).map((f) => `${f.sha256}|${f.page}|${f.amount}`),
  );
  if (lines.size === 0) return null;
  return createHash("sha256")
    .update([...lines].sort().join("\n"))
    .digest("hex");
}
