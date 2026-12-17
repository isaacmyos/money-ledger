// Download Charleston's budget documents one at a time before the runner reads them from the cache:
//
//   npx tsx pipeline/budgets/sc-charleston/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 4513330 --offline
//
// www.charleston-sc.gov's robots.txt sets "Crawl-delay: 10" for "*" (./documents.ts), so requests
// are spaced delayMs apart, counting the robots.txt request the shared downloader makes first. The
// shared downloader (lib/fetch.ts: honest User-Agent, robots.txt guard, sha256 manifest) does each
// download. Documents already cached and matching the manifest are not fetched again. Pass
// document ids to fetch only those.
import { prefetchDocuments } from "../lib/prefetch.ts";
import { DOCUMENTS, PLACE_ID } from "./documents.ts";

await prefetchDocuments({
  placeId: PLACE_ID,
  documents: DOCUMENTS,
  delayMs: 12_000,
  spaceRobots: true,
});
