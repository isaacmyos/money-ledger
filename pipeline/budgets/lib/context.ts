// Load a place's documents (downloading or reusing the verified cache) and give its place file a
// context to read them through: PDF page text, parsed JSON, HTML text.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { BudgetDocument } from "../../../schema/budgets.ts";
import { readManifest } from "../../lib/manifest.ts";
import { fetchBudgetFile } from "./fetch.ts";
import { htmlToText } from "./html.ts";
import { pdfPageCount, pdfPageText } from "../../lib/pdf.ts";
import type { LoadedDocument, PlaceBudgetSpec, PlaceContext } from "./place.ts";
import { entryOf } from "../../../shared/must.ts";

export async function loadDocuments(
  root: string,
  spec: PlaceBudgetSpec,
  opts: { offline: boolean; today: string; log: (line: string) => void },
): Promise<{
  docs: Map<string, LoadedDocument>;
  manifestPath: string;
  manifest: ReturnType<typeof readManifest>;
}> {
  const manifestPath = join(root, "data", "raw-manifests", "budgets", `${spec.placeId}.json`);
  const manifest = readManifest(manifestPath, `budgets-${spec.placeId}`);
  const docs = new Map<string, LoadedDocument>();
  for (const d of spec.documents) {
    const relPath = `data/raw/budgets/${spec.placeId}/${d.file}`;
    const { entry, path: absPath } = await fetchBudgetFile(
      { repoRoot: root, manifest, ...opts },
      d.url,
      relPath,
      d.title,
    );
    const document: BudgetDocument = {
      id: d.id,
      title: d.title,
      publisher: d.publisher,
      url: d.url,
      format: d.format,
      sha256: entry.sha256,
      bytes: entry.bytes,
      retrieved: entry.retrieved,
      pages: d.format === "pdf" ? pdfPageCount(absPath) : null,
      sourceId: `budgets-${spec.placeId}-${d.id}`,
    };
    docs.set(d.id, { spec: d, absPath, document });
  }
  return { docs, manifestPath, manifest };
}

export function contextFor(docs: Map<string, LoadedDocument>): PlaceContext {
  const pages = new Map<string, string>();
  const doc = (id: string) => {
    const found = docs.get(id);
    if (!found) throw new Error(`Unknown document ${id}`);
    return found;
  };
  return {
    doc,
    pageText(id, page) {
      const key = `${id}#${page}`;
      const d = doc(id);
      if (d.spec.format !== "pdf") throw new Error(`${id} is not a PDF`);
      if (page < 1 || page > (d.document.pages ?? 0)) throw new Error(`${id} has no page ${page}`);
      if (!pages.has(key)) pages.set(key, pdfPageText(d.absPath, page));
      return entryOf(pages, key);
    },
    json: (id) => JSON.parse(readFileSync(doc(id).absPath, "utf8")) as unknown,
    htmlText: (id) => htmlToText(readFileSync(doc(id).absPath, "utf8")),
  };
}
