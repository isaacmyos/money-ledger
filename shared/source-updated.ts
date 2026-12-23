// A receipt's publisher date (schema/types.ts SourceUpdated) in readers' words, and the one rule
// for "the publisher updated it after we retrieved it", which the site, `npm run refresh --
// status`, the change summary and the bulk export all use (docs/source-dates.md).
import type { SourceUpdated, SourceUpdatedBasis } from "../schema/types.ts";

/** How we know the date, in words: "(portal record)". */
export const BASIS_WORDS: Readonly<Record<SourceUpdatedBasis, string>> = {
  "portal-metadata": "data portal's record",
  "http-last-modified": "file date on the publisher's server",
  "document-date": "date printed in the document",
  release: "publisher's release date",
  "not-stated": "not stated by the publisher",
};

/**
 * Whether the publisher's update is later than our retrieval, so the data may have changed since
 * we read it. Only dates a publisher's own system recorded count (portal metadata and
 * Last-Modified), and only to the day: a change on the day we retrieved it may have come before.
 */
export function updatedSinceRetrieved(u: SourceUpdated, retrieved: string): boolean {
  if (u.date === null || (u.basis !== "portal-metadata" && u.basis !== "http-last-modified"))
    return false;
  return u.date.length === 10 && u.date > retrieved;
}
