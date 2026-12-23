// The one way the pipelines download: every request goes through robots.txt, the honest
// User-Agent, the host's pace and the run's fetch mode (./mode.ts), and every answer is kept under
// data/raw/ with its sha256 in the layer's manifest, so anyone can fetch it again and compare.
//
// A cached answer is reused while its sha256 matches the manifest (and, in cache mode with a
// maximum age, while it was fetched or confirmed recently enough: the file's modification time).
// A refetched answer whose bytes are unchanged keeps its first retrieval date, so a rerun on
// unchanged sources leaves every manifest and receipt as it was. Answers are untrusted bytes:
// streamed to disk and hashed as they arrive, never executed or unpacked to disk.
import { createHash } from "node:crypto";
import {
  copyFileSync,
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { sha256Hex } from "../hash.ts";
import { lastModifiedIso } from "../source-dates.ts";
import { type Manifest, type RawFileEntry, upsertEntry } from "../manifest.ts";
import { requestHeaders } from "../useragent.ts";
import { fetchModeFrom, maxAgeDaysFrom, type FetchMode } from "./mode.ts";
import { type FetchRequest, manifestLabelOf, manifestUrlOf, requestUrl } from "./request.ts";
import { notePublished } from "./published.ts";
import { assertRobotsAllowed } from "./robots.ts";
import { nodeFetch, type Transport } from "./transports.ts";

/** What a layer's run gives the client: where the cache is, its manifest, and how to fetch. */
export interface FetchContext {
  repoRoot: string;
  manifest: Manifest;
  /** ISO date recorded as the retrieval date of an answer seen for the first time. */
  today: string;
  /** The script's --offline flag. ML_FETCH_MODE=offline does the same. */
  offline: boolean;
  log?: (line: string) => void;
  /** Node's fetch unless the host needs another (./transports.ts). */
  transport?: Transport;
  /** How robots.txt is read: Node's fetch unless the hosts need curl too. */
  robotsTransport?: Transport;
  /** The layer's maximum age for cached answers in cache mode; ML_FETCH_MAX_AGE_DAYS wins. */
  maxAgeDays?: number;
  /** The clock, for tests. */
  now?: () => Date;
}

export interface FetchOptions {
  /** Extra request headers. The User-Agent is always ours. */
  headers?: Readonly<Record<string, string>>;
  /** Per attempt, body included. */
  timeoutMs?: number;
  /**
   * Attempts in all. Network errors, server errors (5xx) and answers `verify` refused are tried
   * again; a refusal by the server (4xx) is not.
   */
  attempts?: number;
  /** The wait before each new attempt. */
  retryDelayMs?: number;
  /** A larger answer stops the run. */
  maxBytes?: number;
  /** UTC hours [from, to) a host's robots.txt asks visitors to keep to (Visit-time). */
  visitHoursUtc?: readonly [number, number];
  /** Checks a downloaded file before it is kept (that it is a PDF, say); throws to refuse it. */
  verify?: (path: string) => void;
}

/** A cached answer held in memory. */
export interface Fetched {
  entry: RawFileEntry;
  /** Absolute path of the cached copy, for tools that read files. */
  path: string;
  bytes: Buffer;
}

/** An answer with this HTTP status. A 403 is a block: never tried again or worked around. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    url: string,
  ) {
    super(
      status === 403
        ? `HTTP 403 for ${url}: treated as a block; the run stops`
        : `HTTP ${status} for ${url}`,
    );
    this.name = "HttpError";
  }
}

const DEFAULTS = {
  timeoutMs: 600_000,
  attempts: 3,
  retryDelayMs: 1000,
  maxBytes: Number.POSITIVE_INFINITY,
};
const DAY_MS = 86_400_000;
/** An answer held in memory larger than this stops the run; stream it with cacheFile instead. */
const IN_MEMORY_MAX_BYTES = 400 * 1024 * 1024;

/** The answer to `request`, cached at `path` (repo-relative, under data/raw/), in memory. */
export async function fetchCached(
  ctx: FetchContext,
  request: FetchRequest,
  path: string,
  label: string,
  options: FetchOptions = {},
): Promise<Fetched> {
  const abs = join(ctx.repoRoot, path);
  const o = { maxBytes: IN_MEMORY_MAX_BYTES, ...options };
  const { entry, bytes } = await cache(ctx, request, path, label, o, true);
  return { entry, path: abs, bytes: bytes ?? readFileSync(abs) };
}

/**
 * Makes sure the answer to `request` is cached at `path` (repo-relative, under data/raw/) and
 * returns its manifest entry. The answer is never held in memory, so it may be of any size.
 */
export async function cacheFile(
  ctx: FetchContext,
  request: FetchRequest,
  path: string,
  label: string,
  options: FetchOptions = {},
): Promise<RawFileEntry> {
  return (await cache(ctx, request, path, label, options, false)).entry;
}

/**
 * Whether the answer to `request` would come from the cache, with no request: for scripts that
 * wait out a crawl delay only before a real request.
 */
export async function servedFromCache(
  ctx: FetchContext,
  request: FetchRequest,
  path: string,
): Promise<boolean> {
  const abs = join(ctx.repoRoot, path);
  const known = ctx.manifest.entries.find((e) => e.url === manifestUrlOf(request));
  return known !== undefined && usable(ctx, abs) && (await hashFile(abs)).sha256 === known.sha256;
}

/** Whether a cached copy at `abs` may be served without asking the source, by the run's mode. */
function usable(ctx: FetchContext, abs: string): boolean {
  if (!existsSync(abs)) return false;
  const mode = modeOf(ctx);
  return mode === "offline" || (mode === "cache" && !stale(ctx, abs));
}

/**
 * Records another layer's verified cached copy of `request` as this layer's, at `path`, keeping
 * its retrieval date: the same answer is not fetched twice. Does nothing once this manifest has
 * the request, or when the other copy is missing or altered (the next fetch then downloads it).
 */
export async function adoptCached(
  ctx: FetchContext,
  from: Manifest,
  request: FetchRequest,
  path: string,
  label: string,
): Promise<void> {
  const url = manifestUrlOf(request);
  if (ctx.manifest.entries.some((e) => e.url === url)) return;
  const theirs = from.entries.find((e) => e.url === url);
  if (theirs === undefined) throw new Error(`${from.worker} has no entry for ${url}`);
  const source = join(ctx.repoRoot, theirs.path);
  if (!existsSync(source) || (await hashFile(source)).sha256 !== theirs.sha256) return;
  const abs = join(ctx.repoRoot, path);
  mkdirSync(dirname(abs), { recursive: true });
  copyFileSync(source, abs);
  upsertEntry(ctx.manifest, { ...theirs, label: manifestLabelOf(request, label), path });
}

/** The run's mode: --offline first, then ML_FETCH_MODE. */
export const modeOf = (ctx: Pick<FetchContext, "offline">): FetchMode =>
  ctx.offline ? "offline" : fetchModeFrom();

async function cache(
  ctx: FetchContext,
  request: FetchRequest,
  path: string,
  label: string,
  options: FetchOptions,
  inMemory: boolean,
): Promise<{ entry: RawFileEntry; bytes?: Buffer | undefined }> {
  if (!path.startsWith("data/raw/")) throw new Error(`Raw files belong in data/raw/: ${path}`);
  const abs = join(ctx.repoRoot, path);
  const url = manifestUrlOf(request);
  const entryLabel = manifestLabelOf(request, label);
  const entries = ctx.manifest.entries;
  const known = entries.find((e) => e.url === url);
  if (known && usable(ctx, abs)) {
    const bytes = inMemory ? readFileSync(abs) : undefined;
    const sha256 = bytes ? sha256Hex(bytes) : (await hashFile(abs)).sha256;
    if (sha256 === known.sha256) {
      const entry = { ...known, label: entryLabel, path };
      entries.splice(entries.indexOf(known), 1, entry);
      return { entry, bytes };
    }
    ctx.log?.(`cached copy of ${url} does not match the manifest; downloading again`);
  }
  if (modeOf(ctx) === "offline") throw new Error(`Offline and no verified cached copy of ${url}`);

  const { sha256, bytes, headers } = await download(ctx, request, abs, options);
  if (known && known.sha256 !== sha256)
    ctx.log?.(`upstream file changed since ${known.retrieved}: ${url}`);
  const entry: RawFileEntry = {
    url,
    label: entryLabel,
    path,
    retrieved: known?.sha256 === sha256 ? known.retrieved : ctx.today,
    sha256,
    bytes,
    ...validators(headers),
    // The portal's date (set by the readers) describes the dataset, not these bytes: kept until
    // a reader reads the metadata again.
    ...(known?.published === undefined ? {} : { published: known.published }),
  };
  upsertEntry(ctx.manifest, entry);
  notePublished(ctx.manifest, entry, () => readFileSync(abs), ctx.today);
  return { entry };
}

/**
 * The answer's Last-Modified (as an ISO date and time) and ETag, for the manifest: when the
 * publisher's server says the file last changed (docs/source-dates.md).
 */
function validators(headers: Headers | null): Pick<RawFileEntry, "lastModified" | "etag"> {
  const lastModified = fileDate(headers);
  const etag = headers?.get("etag")?.trim();
  return {
    ...(lastModified === null ? {} : { lastModified }),
    ...(etag === undefined || etag === "" ? {} : { etag }),
  };
}

/** Last-Modified, unless the server stamps every answer with the time it sends it (Date). */
export function fileDate(headers: Headers | null): string | null {
  const lastModified = lastModifiedIso(headers?.get("last-modified"));
  const sent = Date.parse(headers?.get("date") ?? "");
  if (lastModified === null) return null;
  return Number.isFinite(sent) && Math.abs(sent - Date.parse(lastModified)) < GENERATED_MS
    ? null
    : lastModified;
}

/** A Last-Modified this close to the answer's Date is the answer's own time, not the file's. */
const GENERATED_MS = 5 * 60_000;

/** In cache mode with a maximum age: whether the cached copy was last fetched too long ago. */
function stale(ctx: FetchContext, abs: string): boolean {
  const days = maxAgeDaysFrom() ?? ctx.maxAgeDays;
  if (days === undefined) return false;
  const now = (ctx.now?.() ?? new Date()).getTime();
  return now - statSync(abs).mtimeMs > days * DAY_MS;
}

/** sha256 and size of a file, read as a stream. */
export async function hashFile(path: string): Promise<{ sha256: string; bytes: number }> {
  const hash = createHash("sha256");
  let bytes = 0;
  for await (const chunk of createReadStream(path)) {
    hash.update(chunk as Buffer);
    bytes += (chunk as Buffer).length;
  }
  return { sha256: hash.digest("hex"), bytes };
}

async function download(
  ctx: FetchContext,
  request: FetchRequest,
  abs: string,
  options: FetchOptions,
): Promise<Saved> {
  const o = { ...DEFAULTS, ...options };
  const url = requestUrl(request);
  const host = new URL(url).host;
  if (o.visitHoursUtc !== undefined) {
    const [from, to] = o.visitHoursUtc;
    const hour = (ctx.now?.() ?? new Date()).getUTCHours();
    if (hour < from || hour >= to)
      throw new Error(
        `${host} asks visitors to come between ${from}:00 and ${to}:00 UTC (robots.txt Visit-time); it is ${hour}:00 UTC`,
      );
  }
  await assertRobotsAllowed(url, { transport: ctx.robotsTransport ?? nodeFetch });
  mkdirSync(dirname(abs), { recursive: true });
  for (let attempt = 1; ; attempt++) {
    try {
      const saved = await saveAnswer(ctx.transport ?? nodeFetch, request, abs, o);
      ctx.log?.(`downloaded ${url} (${saved.bytes} bytes)`);
      return saved;
    } catch (error) {
      if (attempt >= o.attempts || !retryable(error)) throw error;
      ctx.log?.(`${message(error)}; trying again`);
      await sleep(o.retryDelayMs);
    }
  }
}

/** Worth another try: anything but a refusal by the server (4xx) or an answer that is too large. */
const retryable = (error: unknown): boolean =>
  error instanceof HttpError ? error.status >= 500 : !(error instanceof TooLarge);

class TooLarge extends Error {}

/** A downloaded answer: its sha256 and size, and the headers it came with. */
interface Saved {
  sha256: string;
  bytes: number;
  headers: Headers | null;
}

/** An answer `verify` refused; the cause is its error. */
class AnswerRefused extends Error {}

function verify(o: FetchOptions, path: string): void {
  try {
    o.verify?.(path);
  } catch (error) {
    throw new AnswerRefused(message(error), { cause: error });
  }
}

async function saveAnswer(
  transport: Transport,
  request: FetchRequest,
  abs: string,
  o: typeof DEFAULTS & FetchOptions,
): Promise<Saved> {
  const url = requestUrl(request);
  const post = typeof request === "string" ? null : request;
  const response = await transport(url, {
    method: post ? "POST" : "GET",
    headers: requestHeaders({
      ...o.headers,
      ...(post ? { "content-type": post.contentType } : {}),
    }),
    ...(post ? { body: post.body } : {}),
    signal: AbortSignal.timeout(o.timeoutMs),
  });
  if (!response.ok || !response.body) throw new HttpError(response.status, url);
  const hash = createHash("sha256");
  let bytes = 0;
  const tap = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      bytes += chunk.length;
      if (bytes > o.maxBytes) {
        done(new TooLarge(`${url} is larger than ${o.maxBytes} bytes`));
        return;
      }
      hash.update(chunk);
      done(null, chunk);
    },
  });
  const partial = `${abs}.partial`;
  try {
    await pipeline(
      Readable.fromWeb(response.body as WebReadableStream<Uint8Array>),
      tap,
      createWriteStream(partial),
    );
    verify(o, partial);
  } catch (error) {
    rmSync(partial, { force: true });
    throw error;
  }
  renameSync(partial, abs);
  return { sha256: hash.digest("hex"), bytes, headers: response.headers };
}

const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
