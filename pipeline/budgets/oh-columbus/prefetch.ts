// Download the City of Columbus's budget books one at a time before the runner reads them from the
// cache:
//
//   npx tsx pipeline/budgets/oh-columbus/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 3918000 --offline
//
// robots.txt on www.columbus.gov allows every PDF read here and sets no Crawl-delay
// (./documents.ts); the files are still spaced delayMs apart as a courtesy. The shared downloader
// (lib/fetch.ts: honest User-Agent, robots.txt guard, sha256 manifest) does each download. Files
// already cached and matching the manifest are not fetched again. Pass document ids to fetch only
// those.
import { prefetchDocuments } from "../lib/prefetch.ts";
import { ADOPTED, BOOKS } from "./documents.ts";

await prefetchDocuments({ placeId: "3918000", documents: [...BOOKS, ...ADOPTED], delayMs: 5_000 });
