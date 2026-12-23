// A HEAD request: when a publisher's server says a file last changed, without downloading it
// (pipeline/refresh/dates.ts). It keeps the client's rules: robots.txt first, the honest
// User-Agent, a pause between requests to one host, and a 403 is a block that stops all requests
// to that host. Answers are cached under data/raw/source-dates/head/, so a rerun asks again only
// when the run's fetch mode says so.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import { sha256Hex } from "../hash.ts";
import { requestHeaders } from "../useragent.ts";
import { checkedRedirects, nodeFetch, type Transport } from "./transports.ts";
import { fileDate } from "./cache.ts";
import { fetchModeFrom } from "./mode.ts";
import { assertRobotsAllowed, crawlDelayMs, RobotsDisallowedError } from "./robots.ts";
import { checkJson, parseJsonText } from "../../../shared/read-json.ts";

const headAnswer = z.strictObject({
  url: z.string(),
  /** The HTTP status, or 0 when no request was made (robots.txt, a blocked host). */
  status: z.number().int(),
  lastModified: z.string().nullable(),
  etag: z.string().nullable(),
  /** ISO date of the request. */
  checked: z.string(),
  /** Why no request was made, or what the answer means. */
  note: z.string().optional(),
});
export type HeadAnswer = z.infer<typeof headAnswer>;

export interface HeadContext {
  repoRoot: string;
  today: string;
  /** Milliseconds between requests to one host, or the host's Crawl-delay when longer. */
  paceMs: number;
  transport?: Transport;
  log?: (line: string) => void;
}

const lastAt = new Map<string, number>();
const blocked = new Map<string, string>();
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

const cachePath = (root: string, url: string): string =>
  join(root, "data", "raw", "source-dates", "head", `${sha256Hex(url).slice(0, 24)}.json`);

/** The cached answer for `url`, if any. */
function cached(root: string, url: string): HeadAnswer | null {
  const path = cachePath(root, url);
  if (!existsSync(path)) return null;
  return checkJson(parseJsonText(readFileSync(path, "utf8"), path), headAnswer, path);
}

/**
 * HEAD `url` (following redirects only where each target's robots.txt allows), or the cached
 * answer unless the run's fetch mode is "fresh". Never throws for an answer: a refusal, a block or
 * a network error is recorded with its status and note.
 */
export async function headRequest(ctx: HeadContext, url: string): Promise<HeadAnswer> {
  const mode = fetchModeFrom();
  const before = cached(ctx.repoRoot, url);
  if (before !== null && mode !== "fresh") return before;
  if (mode === "offline")
    return { url, status: 0, lastModified: null, etag: null, checked: ctx.today, note: "offline" };
  const host = new URL(url).host;
  const block = blocked.get(host);
  const answer = block !== undefined ? noRequest(ctx, url, block) : await ask(ctx, url, host);
  if (answer.status !== 0 || answer.note?.startsWith("robots.txt") === true) {
    const path = cachePath(ctx.repoRoot, url);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify(answer)}\n`);
  }
  return answer;
}

const noRequest = (ctx: HeadContext, url: string, note: string): HeadAnswer => ({
  url,
  status: 0,
  lastModified: null,
  etag: null,
  checked: ctx.today,
  note,
});

async function ask(ctx: HeadContext, url: string, host: string): Promise<HeadAnswer> {
  try {
    await assertRobotsAllowed(url);
  } catch (error) {
    if (error instanceof RobotsDisallowedError)
      return noRequest(ctx, url, `robots.txt: ${error.message}`);
    return noRequest(ctx, url, `robots.txt could not be read: ${message(error)}`);
  }
  const wait = (lastAt.get(host) ?? 0) + Math.max(ctx.paceMs, crawlDelayMs(url)) - Date.now();
  lastAt.set(host, Date.now() + Math.max(0, wait));
  if (wait > 0) await sleep(wait);
  try {
    const response = await checkedRedirects(ctx.transport ?? nodeFetch)(url, {
      method: "HEAD",
      headers: requestHeaders(),
      signal: AbortSignal.timeout(60_000),
    });
    lastAt.set(host, Date.now());
    if (response.status === 403 || response.status === 429) {
      const note = `HTTP ${response.status}: treated as a block; no more requests to ${host} this run`;
      blocked.set(host, note);
      ctx.log?.(`${host}: ${note}`);
      return { ...noRequest(ctx, url, note), status: response.status };
    }
    return {
      url,
      status: response.status,
      lastModified: response.ok ? fileDate(response.headers) : null,
      etag: response.ok ? (response.headers.get("etag")?.trim() ?? null) : null,
      checked: ctx.today,
    };
  } catch (error) {
    lastAt.set(host, Date.now());
    return noRequest(ctx, url, `no answer: ${message(error)}`);
  }
}

const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
