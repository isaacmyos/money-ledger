// Download Virginia Beach's budget documents one at a time before the runner reads them from the cache:
//
//   npx tsx pipeline/budgets/va-virginia-beach/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 5182000 --offline
//
// Virginia Beach's hosts set no Crawl-delay and disallow nothing
// these books are under (see ./documents.ts); downloads are spaced delayMs apart all the same. The
// shared downloader (lib/fetch.ts: honest User-Agent, robots.txt guard, sha256 manifest) does each
// download. Documents already cached and matching the manifest are not fetched again. Pass
// document ids to fetch only those.
import { prefetchDocuments } from "../lib/prefetch.ts";
import { DOCUMENTS } from "./documents.ts";

await prefetchDocuments({
  placeId: "5182000",
  documents: DOCUMENTS,
  delayMs: 3_000,
  refreshLabels: false,
});
