// Download Sioux Falls' budget books, Council minutes and news release one at a time before the
// runner reads them from the cache:
//
//   npx tsx pipeline/budgets/sd-sioux-falls/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 4659020 --offline
//
// Neither host's robots.txt sets a Crawl-delay or disallows these paths (see ./documents.ts);
// downloads are still spaced delayMs apart. The shared downloader (lib/fetch.ts: honest
// User-Agent, robots.txt guard, sha256 manifest) does each download. Documents already cached and
// matching the manifest are not fetched again. Pass document ids to fetch only those.
import { prefetchDocuments } from "../lib/prefetch.ts";
import { DOCUMENTS } from "./documents.ts";

await prefetchDocuments({
  placeId: "4659020",
  documents: DOCUMENTS,
  delayMs: 5_000,
  refreshLabels: false,
});
