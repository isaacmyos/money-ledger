// Cached, fingerprinted requests to USAspending (POST) and Census (GET). Each response is stored
// under data/raw/flows/ and recorded in the manifest with its sha256, so a reader can fetch the
// same request again and compare. POST requests have no distinct URL, so the manifest URL carries
// a fragment with the request hash and the label carries the body.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sha256Hex } from "../lib/hash.ts";
import { type Manifest, type RawFileEntry, upsertEntry } from "../lib/manifest.ts";
import { robotsFetch } from "../lib/robots.ts";
import { requestHeaders } from "../lib/useragent.ts";
import { RAW_REL_DIR } from "./config.ts";

export interface FlowsContext {
  root: string;
  manifest: Manifest;
  today: string;
  offline: boolean;
  /** When set, collects the manifest URL of every request made through this context. */
  used?: Set<string>;
}

const RETRIES = 4;

async function send(url: string, body: string | null): Promise<string> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= RETRIES; attempt++) {
    try {
      const response = await robotsFetch(url, {
        method: body === null ? "GET" : "POST",
        headers: requestHeaders(body === null ? {} : { "content-type": "application/json" }),
        ...(body === null ? {} : { body }),
        signal: AbortSignal.timeout(180_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
      return await response.text();
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
    }
  }
  throw lastError;
}

/** The URL a request is recorded under in the manifest (POST requests carry their hash). */
export function manifestUrlFor(url: string, body: object | null): string {
  if (body === null) return url;
  return `${url}#request=${sha256Hex(`${url}\n${JSON.stringify(body)}`).slice(0, 16)}`;
}

/** Return the response body for a request, from the cache when its sha256 matches the manifest. */
export async function recordedRequest(
  ctx: FlowsContext,
  url: string,
  body: object | null,
  label: string,
): Promise<string> {
  const bodyText = body === null ? null : JSON.stringify(body);
  const requestHash = sha256Hex(`${url}\n${bodyText ?? ""}`);
  const manifestUrl = manifestUrlFor(url, body);
  ctx.used?.add(manifestUrl);
  const relPath = `${RAW_REL_DIR}/${requestHash.slice(0, 24)}.json`;
  const absPath = join(ctx.root, relPath);
  const entries = ctx.manifest.entries;
  const known = entries.find((entry) => entry.url === manifestUrl);

  let text: string;
  if (known && existsSync(absPath) && sha256Hex(readFileSync(absPath)) === known.sha256) {
    text = readFileSync(absPath, "utf8");
  } else {
    if (ctx.offline) throw new Error(`Offline and no verified cached copy of ${manifestUrl}`);
    text = await send(url, bodyText);
    mkdirSync(join(ctx.root, RAW_REL_DIR), { recursive: true });
    writeFileSync(absPath, text);
  }
  const sha256 = sha256Hex(text);
  const entry: RawFileEntry = {
    url: manifestUrl,
    label: bodyText === null ? label : `${label}; POST body ${bodyText}`,
    path: relPath,
    retrieved: known && known.sha256 === sha256 ? known.retrieved : ctx.today,
    sha256,
    bytes: Buffer.byteLength(text),
  };
  upsertEntry(ctx.manifest, entry);
  return text;
}
