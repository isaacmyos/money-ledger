// Cached, fingerprinted POST requests to USAspending, as the flows pipeline makes them
// (pipeline/flows/fetcher.ts): each response is stored under data/raw/grants/ and recorded in the
// manifest with its sha256; a cached copy whose sha256 matches is reused, and --offline uses only
// the cache. Every request goes through the robots.txt guard with the honest User-Agent.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sha256Hex } from "../lib/hash.ts";
import { type Manifest, type RawFileEntry, upsertEntry } from "../lib/manifest.ts";
import { robotsFetch } from "../lib/robots.ts";
import { requestHeaders } from "../lib/useragent.ts";
import { RAW_REL_DIR, ROOT } from "./config.ts";

export interface GrantsContext {
  manifest: Manifest;
  today: string;
  offline: boolean;
  /** Manifest URLs of the requests this run made, so stale entries can be dropped. */
  used: Set<string>;
}

const RETRIES = 4;
/** A pause between live requests, to keep the load on the API light. */
const PAUSE_MS = 250;

async function send(url: string, body: string): Promise<string> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= RETRIES; attempt++) {
    try {
      const response = await robotsFetch(url, {
        method: "POST",
        headers: requestHeaders({ "content-type": "application/json" }),
        body,
        signal: AbortSignal.timeout(180_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
      const text = await response.text();
      await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
      return text;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 3000 * attempt));
    }
  }
  throw lastError;
}

/** The URL a request is recorded under: the endpoint with a fragment naming the request. */
export const manifestUrlFor = (url: string, body: object): string =>
  `${url}#request=${sha256Hex(`${url}\n${JSON.stringify(body)}`).slice(0, 16)}`;

/** The response to a POST request, from the cache when its sha256 matches the manifest. */
export async function cachedPost(
  ctx: GrantsContext,
  url: string,
  body: object,
  label: string,
): Promise<string> {
  const bodyText = JSON.stringify(body);
  const requestHash = sha256Hex(`${url}\n${bodyText}`);
  const manifestUrl = manifestUrlFor(url, body);
  ctx.used.add(manifestUrl);
  const relPath = `${RAW_REL_DIR}/${requestHash.slice(0, 24)}.json`;
  const absPath = join(ROOT, relPath);
  const known = ctx.manifest.entries.find((e) => e.url === manifestUrl);
  let text: string;
  if (known && existsSync(absPath) && sha256Hex(readFileSync(absPath)) === known.sha256) {
    text = readFileSync(absPath, "utf8");
  } else if (!known && existsSync(absPath)) {
    // A response saved under this request's hash by a run that stopped before writing the
    // manifest (or a run for other places at the same time): it is recorded now, as read.
    text = readFileSync(absPath, "utf8");
  } else {
    if (ctx.offline) throw new Error(`Offline and no verified cached copy of ${manifestUrl}`);
    text = await send(url, bodyText);
    mkdirSync(join(ROOT, RAW_REL_DIR), { recursive: true });
    writeFileSync(absPath, text);
  }
  const sha256 = sha256Hex(text);
  const entry: RawFileEntry = {
    url: manifestUrl,
    label: `${label}; POST body ${bodyText}`,
    path: relPath,
    retrieved: known && known.sha256 === sha256 ? known.retrieved : ctx.today,
    sha256,
    bytes: Buffer.byteLength(text),
  };
  upsertEntry(ctx.manifest, entry);
  return text;
}
