// Download Kansas City's data.kcmo.org documents one at a time before the runner reads them from
// the cache:
//
//   npx tsx pipeline/budgets/mo-kansas-city/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 2938000 --offline
//
// data.kcmo.org's robots.txt sets "Crawl-delay: 1" for all agents (and disallows none of the
// /resource/ or /api/views/metadata/ paths used here), so downloads are spaced delayMs apart,
// twice that. The shared downloader (lib/fetch.ts: honest User-Agent, robots.txt guard, sha256
// manifest) does each download. Documents already cached and matching the manifest are not
// fetched again. Pass document ids to fetch only those.
import { prefetchDocuments } from "../lib/prefetch.ts";
import { DOCUMENTS } from "./2938000.ts";

await prefetchDocuments({
  placeId: "2938000",
  documents: DOCUMENTS,
  delayMs: 2_000,
  refreshLabels: false,
});
