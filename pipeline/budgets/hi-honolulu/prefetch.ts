// Download Honolulu's budget documents one at a time, keeping data.honolulu.gov's robots.txt
// Crawl-delay (1 second; we wait 2), before the runner reads them from the cache:
//
//   npx tsx pipeline/budgets/hi-honolulu/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 1517000 --offline
//
// The shared downloader (lib/fetch.ts: honest User-Agent, robots.txt guard, sha256 manifest) does
// each download; this script only spaces them out. Documents already cached and matching the
// manifest are not fetched again.
import { prefetchDocuments } from "../lib/prefetch.ts";
import { HONOLULU } from "./1517000.ts";

await prefetchDocuments({
  placeId: HONOLULU.placeId,
  documents: HONOLULU.documents,
  delayMs: 2_000,
  spaceRobots: true,
});
