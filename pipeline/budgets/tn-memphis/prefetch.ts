// Download Memphis's budget books one at a time before the runner reads them from the cache:
//
//   npx tsx pipeline/budgets/tn-memphis/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 4748000 --offline
//
// memphistn.gov's robots.txt sets "Crawl-delay: 10" for every agent and disallows nothing these
// books are under (see ./documents.ts), so downloads are spaced delayMs (more than ten seconds)
// apart. The shared downloader (lib/fetch.ts: honest User-Agent, robots.txt guard, sha256 manifest)
// does each download. Documents already cached and matching the manifest are not fetched again.
// Pass document ids to fetch only those.
import { prefetchDocuments } from "../lib/prefetch.ts";
import { DOCUMENTS } from "./documents.ts";

await prefetchDocuments({
  placeId: "4748000",
  documents: DOCUMENTS,
  delayMs: 12_000,
  refreshLabels: false,
});
