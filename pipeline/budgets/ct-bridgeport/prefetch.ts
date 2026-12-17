// Download Bridgeport's budget books one at a time before the runner reads them from the cache:
//
//   npx tsx pipeline/budgets/ct-bridgeport/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 0908000 --offline
//
// www.bridgeportct.gov's robots.txt allows /sites/default/files/ and sets no Crawl-delay; the
// downloads are still spaced delayMs apart as a courtesy. The shared downloader (lib/fetch.ts:
// honest User-Agent, robots.txt guard, sha256 manifest) does each download. Books already cached
// and matching the manifest are not fetched again. Pass document ids to fetch only those.
import { prefetchDocuments } from "../lib/prefetch.ts";
import { DOCUMENTS } from "./documents.ts";

await prefetchDocuments({ placeId: "0908000", documents: DOCUMENTS, delayMs: 3_000 });
