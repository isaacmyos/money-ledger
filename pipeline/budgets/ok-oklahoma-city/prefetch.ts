// Download Oklahoma City's budget books and news releases one at a time before the runner reads them from the cache:
//
//   npx tsx pipeline/budgets/ok-oklahoma-city/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 4055000 --offline
//
// www.okc.gov's robots.txt sets no Crawl-delay and disallows nothing these books are under (see
// ./documents.ts); downloads are still spaced delayMs apart. The shared downloader (lib/fetch.ts:
// honest User-Agent, robots.txt guard, sha256 manifest) does each download. Documents already
// cached and matching the manifest are not fetched again. Pass document ids to fetch only those.
import { prefetchDocuments } from "../lib/prefetch.ts";
import { DOCUMENTS } from "./4055000.ts";

await prefetchDocuments({
  placeId: "4055000",
  documents: DOCUMENTS,
  delayMs: 5_000,
  refreshLabels: false,
});
