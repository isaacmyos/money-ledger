// Download Portland's budget documents one at a time before the runner reads them from the cache:
//
//   npx tsx pipeline/budgets/or-portland/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 4159000 --offline
//
// www.portland.gov's robots.txt sets "Crawl-delay: 2" for every agent (and disallows nothing
// these documents are under; see ./documents.ts), so downloads are spaced delayMs apart. The
// shared downloader (lib/fetch.ts: honest User-Agent, robots.txt guard, sha256 manifest) does each
// download. Documents already cached and matching the manifest are not fetched again. Pass
// document ids to fetch only those.
import { prefetchDocuments } from "../lib/prefetch.ts";
import { DOCUMENTS } from "./documents.ts";

await prefetchDocuments({
  placeId: "4159000",
  documents: DOCUMENTS,
  delayMs: 3_000,
  refreshLabels: false,
});
