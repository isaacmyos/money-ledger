// Download the City of Burlington's budget documents one at a time before the runner reads them
// from the cache:
//
//   npx tsx pipeline/budgets/vt-burlington/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 5010675 --offline
//
// www.burlingtonvt.gov's robots.txt sets `Crawl-delay: 10` for our agent (see ./documents.ts), so
// every request, the robots.txt read included, is spaced delayMs apart. The shared downloader
// (lib/fetch.ts: honest User-Agent, robots.txt guard, sha256 manifest) does each download.
// Documents already cached and matching the manifest are not fetched again. Pass document ids to
// fetch only those.
import { prefetchDocuments } from "../lib/prefetch.ts";
import { DOCUMENTS } from "./documents.ts";

await prefetchDocuments({
  placeId: "5010675",
  documents: DOCUMENTS,
  delayMs: 11_000,
  refreshLabels: false,
  spaceRobots: true,
});
