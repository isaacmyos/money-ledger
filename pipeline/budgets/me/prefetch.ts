// Download the budget documents of the State of Maine one at a time, three seconds apart, before
// the runner reads them from the cache:
//
//   npx tsx pipeline/budgets/me/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 23 --offline
//
// legislature.maine.gov's robots.txt allows the document paths and sets no Crawl-delay
// (see ./documents.ts), but the documents are requested slowly anyway and only when the cache does
// not already hold them. The shared downloader (lib/fetch.ts: honest User-Agent, robots.txt guard,
// sha256 manifest) does each download. Pass document ids to fetch only those.
import { prefetchDocuments } from "../lib/prefetch.ts";
import { DOCUMENTS } from "./documents.ts";

await prefetchDocuments({ placeId: "23", documents: DOCUMENTS, delayMs: 3_000 });
