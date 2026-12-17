// Download Providence's budget books one at a time before the runner reads them from the cache:
//
//   npx tsx pipeline/budgets/ri-providence/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 4459000 --offline
//
// www.providenceri.gov's robots.txt disallows only WordPress admin, search, tag and query-string
// paths, not /wp-content/uploads/, and its Crawl-delay line is commented out; the downloads are
// still spaced delayMs apart as a courtesy. The shared downloader (lib/fetch.ts:
// honest User-Agent, robots.txt guard, sha256 manifest) does each download. Books already cached
// and matching the manifest are not fetched again. Pass document ids to fetch only those.
import { prefetchDocuments } from "../lib/prefetch.ts";
import { BOOKS } from "./documents.ts";

await prefetchDocuments({ placeId: "4459000", documents: BOOKS, delayMs: 3_000 });
