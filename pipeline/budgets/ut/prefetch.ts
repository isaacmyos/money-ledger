// Download Utah's budget books and the Governor's releases one at a time, keeping the Crawl-delay
// that gopb.utah.gov's, le.utah.gov's and governor.utah.gov's robots.txt set (10 seconds; we wait
// 11 before every request),
// before the runner reads them from the cache:
//
//   npx tsx pipeline/budgets/ut/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 49 --offline
//
// The shared downloader (lib/fetch.ts: honest User-Agent, robots.txt guard, sha256 manifest) does
// each download; this script only spaces them out. Books already cached and matching the manifest
// are not fetched again. Pass document ids to fetch only those.
import { prefetchDocuments } from "../lib/prefetch.ts";
import { DOCUMENTS } from "./documents.ts";

await prefetchDocuments({
  placeId: "49",
  documents: DOCUMENTS,
  delayMs: 11_000,
  spaceRobots: true,
});
