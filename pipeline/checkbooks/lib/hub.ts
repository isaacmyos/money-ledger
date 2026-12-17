// CSV exports from an ArcGIS Hub portal (Baltimore, Denver, Detroit, Louisville). The Hub answers a download link
// with a redirect to the feature service's export, which redirects to Esri's file storage; each
// redirect is followed only after its target's robots.txt is read and obeyed. The Hub's robots.txt
// asks for a long crawl delay, kept between runs too, and while it generates an export it answers
// with a JSON status instead of the CSV: that answer is never cached, and the caller asks again.
import { join } from "node:path";
import {
  cacheFile,
  checkedRedirects,
  type FetchContext,
  paced,
  type Transport,
} from "../../lib/fetch/index.ts";
import { firstBytes } from "../../lib/files.ts";

/** The fields of a place's config that name its Hub. */
export interface HubSite {
  /** The Hub's host name ("data.baltimorecity.gov"). */
  hub: string;
  /** Seconds the Hub's robots.txt asks between requests. */
  hubCrawlDelaySeconds: number;
  /** The place's folder under data/raw/checkbooks/, where the time of the last request is kept. */
  rawDir: string;
  /** Another host to pace, a second apart (the feature service). */
  serviceHost?: string;
}

/** A context whose requests (robots.txt reads included) keep to the Hub's crawl delay. */
export function hubContext(options: FetchContext, site: HubSite): FetchContext {
  // One second more than the delay, so clock rounding never makes it shorter.
  const hub = paced((site.hubCrawlDelaySeconds + 1) * 1000, {
    host: site.hub,
    rememberIn: join(options.repoRoot, site.rawDir, ".hub-last-request"),
  });
  const transport: Transport =
    site.serviceHost === undefined ? hub : paced(1000, { host: site.serviceHost, inner: hub });
  return { ...options, transport: checkedRedirects(transport), robotsTransport: hub };
}

/** The Hub's answer while it is still generating the export. */
export class StillGenerating extends Error {}

function refuseStatusAnswer(path: string): void {
  const head = firstBytes(path, 300);
  if (head.startsWith("{")) throw new StillGenerating(head.slice(0, 160));
}

/**
 * One try at a CSV export: true when the verified file is cached, false when the Hub answered that
 * it is still generating it (nothing is cached then).
 */
export async function tryHubCsv(
  options: FetchContext,
  site: HubSite,
  url: string,
  relPath: string,
  label: string,
): Promise<boolean> {
  try {
    // One try: the caller asks again, a crawl delay later, while the Hub generates the export.
    const request = { attempts: 1, verify: refuseStatusAnswer };
    await cacheFile(hubContext(options, site), url, relPath, label, request);
    return true;
  } catch (error) {
    if (!(error instanceof Error && error.cause instanceof StillGenerating)) throw error;
    options.log?.(`The Hub is generating ${label} (${error.cause.message})`);
    return false;
  }
}
