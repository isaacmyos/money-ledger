// Download Albuquerque's budget books one at a time before the runner reads them from the cache:
//
//   npx tsx pipeline/budgets/nm-albuquerque/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 3502000 --offline
//
// www.cabq.gov's robots.txt allows every path for "*" and sets no Crawl-delay (./documents.ts); the
// books (8 to 31 MB each) are still spaced delayMs apart as a courtesy. The shared downloader
// (lib/fetch.ts: honest User-Agent, robots.txt guard, sha256 manifest) does each download. Books
// already cached and matching the manifest are not fetched again. Pass document ids to fetch only
// those.
import { prefetchDocuments } from "../lib/prefetch.ts";
import { DOCUMENTS } from "./documents.ts";

await prefetchDocuments({ placeId: "3502000", documents: DOCUMENTS, delayMs: 5_000 });
