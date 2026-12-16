import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type ManifestEntry, recordEntry } from "./manifest.ts";
import { robotsFetch } from "../lib/robots.ts";
import { requestHeaders } from "../lib/useragent.ts";
import { z } from "zod";
import { parseJson } from "../lib/read-json.ts";

export interface FetchContext {
  manifest: Map<string, ManifestEntry>;
  cacheDir: string;
  today: string;
  offline: boolean;
}

export interface Recorded {
  body: string;
  entry: ManifestEntry;
}

const RETRIES = 3;

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

async function download(url: string): Promise<string> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= RETRIES; attempt++) {
    try {
      const response = await robotsFetch(url, {
        headers: requestHeaders(),
        signal: AbortSignal.timeout(60_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
      return await response.text();
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
    }
  }
  throw lastError;
}

/** Fetch (or read from the offline cache), cache the raw body, and record URL, date and sha256. */
export async function recordedGet(
  ctx: FetchContext,
  url: string,
  label: string,
): Promise<Recorded> {
  const cachePath = join(ctx.cacheDir, `${sha256(url).slice(0, 16)}.raw`);
  let body: string;
  if (ctx.offline) {
    if (!existsSync(cachePath))
      throw new Error(`No cached response for ${url}; run without --offline`);
    body = readFileSync(cachePath, "utf8");
  } else {
    body = await download(url);
    mkdirSync(ctx.cacheDir, { recursive: true });
    writeFileSync(cachePath, body);
  }
  const entry = recordEntry(ctx.manifest, {
    url,
    label,
    retrieved: ctx.today,
    sha256: sha256(body),
    bytes: Buffer.byteLength(body),
  });
  return { body, entry };
}

const apiPage = z.object({
  data: z.array(z.record(z.string(), z.string())),
  meta: z.object({ "total-count": z.number() }),
});
export type ApiPage = z.infer<typeof apiPage>;

/** Parse a Fiscal Data response and fail loudly if it is not a complete JSON page. */
export function parseApiPage(body: string, url: string, allowPartial = false): ApiPage {
  const parsed = parseJson(body, apiPage, url);
  if (!allowPartial && parsed.data.length !== parsed.meta["total-count"]) {
    throw new Error(
      `Incomplete page (${parsed.data.length} of ${parsed.meta["total-count"]}): ${url}`,
    );
  }
  return parsed;
}
