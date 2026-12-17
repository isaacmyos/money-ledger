// Download Philadelphia's budget documents one at a time before the runner reads them from the
// cache:
//
//   npx tsx pipeline/budgets/pa-philadelphia/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 4260000 --offline
//
// phlcouncil.com's robots.txt sets "Crawl-delay: 10" (and allows every path), so downloads are
// spaced delayMs apart, a little more than that. The shared downloader (lib/fetch.ts: honest
// User-Agent, robots.txt guard, sha256 manifest) does each download. Documents already cached and
// matching the manifest are not fetched again. Pass document ids to fetch only those.
import { prefetchDocuments } from "../lib/prefetch.ts";
import { DOCUMENTS } from "./documents.ts";

await prefetchDocuments({
  placeId: "4260000",
  documents: DOCUMENTS,
  delayMs: 11_000,
  refreshLabels: false,
});
