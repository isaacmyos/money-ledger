// Download the City of Fargo's budget documents one at a time before the runner reads them from
// the cache:
//
//   npx tsx pipeline/budgets/nd-fargo/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 3825700 --offline
//
// fargond.gov and download.fargond.gov answer robots.txt with HTTP 404 (no rules, no Crawl-delay;
// see ./documents.ts); downloads are still spaced delayMs apart. The shared downloader
// (lib/fetch.ts: honest User-Agent, robots.txt guard, sha256 manifest) does each download.
// Documents already cached and matching the manifest are not fetched again. Pass document ids to
// fetch only those.
import { prefetchDocuments } from "../lib/prefetch.ts";
import { DOCUMENTS } from "./documents.ts";

await prefetchDocuments({
  placeId: "3825700",
  documents: DOCUMENTS,
  delayMs: 3_000,
  refreshLabels: false,
});
