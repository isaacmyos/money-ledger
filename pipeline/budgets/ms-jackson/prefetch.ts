// Download Jackson's budget books one at a time before the runner reads them from the cache:
//
//   npx tsx pipeline/budgets/ms-jackson/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 2836000 --offline
//
// jacksonms.gov's robots.txt sets no crawl delay and allows /wp-content/uploads/ (see
// ./documents.ts); downloads are still spaced delayMs apart. The shared downloader (lib/fetch.ts:
// honest User-Agent, robots.txt guard, sha256 manifest) does each download. Documents already
// cached and matching the manifest are not fetched again. Pass document ids to fetch only those.
import { prefetchDocuments } from "../lib/prefetch.ts";
import { DOCUMENTS } from "./documents.ts";

await prefetchDocuments({
  placeId: "2836000",
  documents: DOCUMENTS,
  delayMs: 5_000,
  refreshLabels: false,
});
