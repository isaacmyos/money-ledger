// Download the budget documents of the State of Delaware one at a time, three seconds apart, before
// the runner reads them from the cache:
//
//   npx tsx pipeline/budgets/de/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 10 --offline
//
// Neither host (budget.delaware.gov, legis.delaware.gov) publishes robots.txt rules or a
// Crawl-delay (see ./documents.ts), but the documents are requested slowly anyway and only when the
// cache does not already hold them. The shared downloader (lib/fetch.ts: honest User-Agent,
// robots.txt guard, sha256 manifest) does each download. Pass document ids to fetch only those.
import { prefetchDocuments } from "../lib/prefetch.ts";
import { DOCUMENTS } from "./documents.ts";

await prefetchDocuments({ placeId: "10", documents: DOCUMENTS, delayMs: 3_000 });
