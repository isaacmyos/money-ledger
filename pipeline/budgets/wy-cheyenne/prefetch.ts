// Download the City of Cheyenne's budget books one at a time before the runner reads them from the
// cache:
//
//   npx tsx pipeline/budgets/wy-cheyenne/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 5613900 --offline
//
// www.cheyennecity.org's robots.txt sets no Crawl-delay (./documents.ts), but the books are large
// (up to 68 MB), so every request to the host, robots.txt included, waits DELAY_MS all the same.
// Redirects are not followed and nothing is retried: a refused request (a 403, an error, or a
// reply that is not a PDF) stops the script, and a bot block is recorded, never worked around.
// Only the documents the place cites are fetched. Pass document ids to fetch only those.
import { curl } from "../../lib/fetch/index.ts";
import { verifyPdf } from "../lib/fetch.ts";
import { prefetchDocuments } from "../lib/prefetch.ts";
import { DOCUMENTS } from "./documents.ts";

const DELAY_MS = 5_000;

await prefetchDocuments({
  placeId: "5613900",
  documents: DOCUMENTS,
  delayMs: DELAY_MS,
  refreshLabels: false,
  spaceRobots: true,
  transport: curl({ followRedirects: false }),
  request: { attempts: 1, verify: verifyPdf },
});
