// Download Salt Lake City's budget books one at a time before the runner reads them from the cache:
//
//   npx tsx pipeline/budgets/ut-salt-lake-city/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 4967000 --offline
//
// www.slcdocs.com's robots.txt has no rules and no Crawl-delay (./documents.ts); the books (60 to
// 90 MB each) are still spaced delayMs apart as a courtesy. The shared downloader (lib/fetch.ts:
// honest User-Agent, robots.txt guard, sha256 manifest) does each download. Books already cached
// and matching the manifest are not fetched again. Pass document ids to fetch only those.
import { prefetchDocuments } from "../lib/prefetch.ts";
import { BOOKS } from "./documents.ts";

await prefetchDocuments({ placeId: "4967000", documents: BOOKS, delayMs: 5_000 });
