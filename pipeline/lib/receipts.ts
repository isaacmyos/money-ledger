// A receipt (schema/types.ts Source) for a figure read from a cached file: what the file is, from
// the reader, and when it was retrieved and its sha256, from the file's manifest entry.
import type { Source } from "../../schema/types.ts";
import type { RawFileEntry } from "./manifest.ts";

export interface SourceWords {
  publisher: string;
  dataset: string;
  /** The page a reader opens to see the source (not always the URL the file was fetched from). */
  url: string;
  coversYear: number;
  terms: string;
}

export const sourceOf = (id: string, o: SourceWords, entry: RawFileEntry): Source => ({
  id,
  name: o.publisher,
  dataset: o.dataset,
  url: o.url,
  coversYear: o.coversYear,
  retrieved: entry.retrieved,
  sha256: entry.sha256,
  terms: o.terms,
});
