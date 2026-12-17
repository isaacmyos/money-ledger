// Download the City of Boise's budget documents one at a time before the runner reads them from
// the cache:
//
//   npx tsx pipeline/budgets/id-boise/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 1608830 --offline
//
// robots.txt on www.cityofboise.org allows every path read here and sets no Crawl-delay
// (./documents.ts); the files are still spaced delayMs apart as a courtesy. The shared downloader
// (lib/fetch.ts: honest User-Agent, robots.txt guard, sha256 manifest) does each download. Files
// already cached and matching the manifest are not fetched again. Pass document ids to fetch only
// those.
import { prefetchDocuments } from "../lib/prefetch.ts";
import { BOOKS, NEWS } from "./documents.ts";

await prefetchDocuments({ placeId: "1608830", documents: [...BOOKS, ...NEWS], delayMs: 5_000 });
