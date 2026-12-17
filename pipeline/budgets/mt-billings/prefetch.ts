// Download the City of Billings's budget books one at a time before the runner reads them from the
// cache:
//
//   npx tsx pipeline/budgets/mt-billings/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 3006550 --offline
//
// www.billingsmt.gov's robots.txt sets "Crawl-delay: 10" for every agent (./documents.ts), so
// every request to the host, robots.txt included, waits DELAY_MS. Redirects are not followed and
// nothing is retried: a refused request (a 403, an error, or a reply that is not a PDF) stops the
// script, and a bot block is recorded, never worked around. Pass document ids to fetch only those.
import { curl } from "../../lib/fetch/index.ts";
import { verifyPdf } from "../lib/fetch.ts";
import { prefetchDocuments } from "../lib/prefetch.ts";
import { BOOKS } from "./documents.ts";

/** robots.txt's Crawl-delay is 10 seconds; 12 leaves a margin. */
const DELAY_MS = 12_000;

await prefetchDocuments({
  placeId: "3006550",
  documents: BOOKS,
  delayMs: DELAY_MS,
  refreshLabels: false,
  spaceRobots: true,
  transport: curl({ followRedirects: false }),
  request: { attempts: 1, verify: verifyPdf },
});
