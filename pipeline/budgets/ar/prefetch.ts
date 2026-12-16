// Download Arkansas's budget documents one at a time before the runner reads them from the cache:
//
//   npx tsx pipeline/budgets/ar/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 05 --offline
//
// arkleg.state.ar.us (robots.txt: "Allow: /" for every agent but ChatGPT's, no Crawl-delay) drops
// connections when requests come quickly, so requests are spaced delayMs apart and a dropped
// download is tried again after a longer wait. The shared downloader (lib/fetch.ts: honest
// User-Agent, robots.txt guard, sha256 manifest) does each download, and the manifest is saved after
// each one. Documents already cached and matching the manifest are not fetched again.
import { prefetchDocuments } from "../lib/prefetch.ts";
import { DOCUMENTS } from "./documents.ts";

await prefetchDocuments({
  placeId: "05",
  documents: DOCUMENTS,
  delayMs: 12_000,
  refreshLabels: false,
  retry: { attempts: 3, delayMs: 45_000 },
});
