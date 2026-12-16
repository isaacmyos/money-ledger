// Download the District of Columbia's budget documents one at a time, five seconds apart, before
// the runner reads them from the cache:
//
//   npx tsx pipeline/budgets/dc/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 11 --offline
//
// None of the hosts (code.dccouncil.gov, ora-cfo.dc.gov, mayor.dc.gov) sets a Crawl-delay, but the
// D.C. Law Library asks readers not to scrape it, so the few pages we need are requested slowly
// and only when the cache does not already hold them. The shared downloader (lib/fetch.ts: honest
// User-Agent, robots.txt guard, sha256 manifest) does each download. Pass document ids to fetch
// only those.
import { prefetchDocuments } from "../lib/prefetch.ts";
import { DOCUMENTS } from "./documents.ts";

await prefetchDocuments({ placeId: "11", documents: DOCUMENTS, delayMs: 5_000 });
