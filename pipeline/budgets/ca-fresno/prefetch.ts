// Download Fresno's budget books one at a time, keeping www.fresno.gov's robots.txt Crawl-delay
// (10 seconds; we wait 11), before the runner reads them from the cache:
//
//   npx tsx pipeline/budgets/ca-fresno/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 0627000 --offline
//
// The shared downloader (lib/fetch.ts: honest User-Agent, robots.txt guard, sha256 manifest) does
// each download; this script only spaces them out. Books already cached and matching the manifest
// are not fetched again. Pass document ids to fetch only those.
import { prefetchDocuments } from "../lib/prefetch.ts";
import { DOCUMENTS } from "./documents.ts";

await prefetchDocuments({
  placeId: "0627000",
  documents: DOCUMENTS,
  delayMs: 11_000,
  spaceRobots: true,
});
