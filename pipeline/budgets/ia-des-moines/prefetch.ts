// Download the City of Des Moines's budget documents one at a time before the runner reads them
// from the cache:
//
//   npx tsx pipeline/budgets/ia-des-moines/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 1921000 --offline
//
// robots.txt on www.dsm.city and cms2.revize.com allows every PDF read here and sets no
// Crawl-delay (./documents.ts); the files are still spaced delayMs apart as a courtesy. The shared
// downloader (lib/fetch.ts: honest User-Agent, robots.txt guard, sha256 manifest) does each
// download. Files already cached and matching the manifest are not fetched again. Pass document
// ids to fetch only those.
import { prefetchDocuments } from "../lib/prefetch.ts";
import { BOOKS, NOTICES } from "./documents.ts";

await prefetchDocuments({ placeId: "1921000", documents: [...BOOKS, ...NOTICES], delayMs: 5_000 });
