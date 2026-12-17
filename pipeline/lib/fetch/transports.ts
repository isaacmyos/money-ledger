// How a request reaches the network. The client (./cache.ts) checks robots.txt, paces and retries;
// a transport only sends one request and answers with a Response. Node's fetch is the default.
// The others wrap it (or curl) for hosts with their own needs, and a place picks one by name:
//
//   paced(ms)          a wait of `ms` before each request (a crawl delay)
//   refusingRedirects  a redirect stops the run instead of being followed
//   checkedRedirects   follow redirects by hand, obeying each target's robots.txt
//   curl               for hosts Node's fetch can't read (TLS quirks, a proxy that drops idle
//                      connections), optionally rewriting the answer before it is cached
//
// Every transport sends exactly the headers it is given: the client sets the honest User-Agent.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { assertRobotsAllowed } from "./robots.ts";
import { userAgent } from "../useragent.ts";

export type Transport = (url: string, init: RequestInit) => Promise<Response>;

export const nodeFetch: Transport = (url, init) => fetch(url, init);

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export interface PacedOptions {
  inner?: Transport | undefined;
  /** Wait only before requests to this host (a portal whose file store is elsewhere). */
  host?: string;
  /**
   * A file (under data/raw/) holding the time of the last request, so the delay also holds
   * between runs: for hosts whose crawl delay is long enough that a rerun could break it.
   */
  rememberIn?: string;
}

/**
 * `inner`, waiting `ms` before every request (a crawl delay). Requests run one at a time and each
 * answer is read to its end before the next, so this keeps `ms` between one request's end and the
 * next one's start. With `rememberIn`, the wait counts from the last request of any run instead.
 */
export function paced(
  ms: number,
  { inner = nodeFetch, host, rememberIn }: PacedOptions = {},
): Transport {
  return async (url, init) => {
    if (host === undefined || new URL(url).hostname === host) {
      if (rememberIn === undefined) await sleep(ms);
      else await sleepSinceLast(rememberIn, ms);
    }
    return inner(url, init);
  };
}

async function sleepSinceLast(stamp: string, ms: number): Promise<void> {
  const last = existsSync(stamp) ? Number(readFileSync(stamp, "utf8").trim()) : 0;
  const wait = last + ms - Date.now();
  if (Number.isFinite(wait) && wait > 0) await sleep(wait);
  mkdirSync(dirname(stamp), { recursive: true });
  writeFileSync(stamp, String(Date.now()));
}

/** `inner` without following redirects: a 3xx answer stops the run. */
export function refusingRedirects(inner: Transport = nodeFetch): Transport {
  return async (url, init) => {
    const response = await inner(url, { ...init, redirect: "manual" });
    if (response.status >= 300 && response.status < 400)
      throw new Error(`Redirect from ${url} to ${response.headers.get("location")}; not followed`);
    return response;
  };
}

/**
 * `inner`, following redirects one at a time: each target's robots.txt is read and obeyed before
 * the request, which a transport that follows redirects itself can't do.
 */
export function checkedRedirects(inner: Transport = nodeFetch, maxRedirects = 3): Transport {
  return async (first, init) => {
    let url = first;
    for (let hop = 0; ; hop++) {
      const response = await inner(url, { ...init, redirect: "manual" });
      if (response.status < 300 || response.status >= 400) return response;
      if (hop >= maxRedirects) throw new Error(`More than ${maxRedirects} redirects from ${first}`);
      const location = response.headers.get("location");
      if (!location) throw new Error(`Redirect without a location from ${url}`);
      url = new URL(location, url).toString();
      await assertRobotsAllowed(url);
    }
  };
}

export interface CurlOptions {
  /** Follow redirects (the default), or take the first answer as it is. */
  followRedirects?: boolean;
  /** Rewrites the answer before it is cached (drops private names, or decodes it). */
  transform?: (body: AsyncIterable<Uint8Array>) => AsyncIterable<Uint8Array>;
}

/**
 * A GET through curl: an HTTP error fails, and the body errors when curl fails, so a cut answer is
 * never cached. Only the User-Agent is sent, as curl's own flag.
 */
export function curl({ followRedirects = true, transform }: CurlOptions = {}): Transport {
  return (url, init) => {
    if (init.method !== undefined && init.method !== "GET")
      return Promise.reject(new Error(`curl transport sends GET only, not ${init.method}`));
    const flags = [
      "--silent",
      "--show-error",
      "--fail",
      ...(followRedirects ? ["--location"] : []),
    ];
    const child = spawn("curl", [...flags, "--user-agent", userAgent(), url], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    init.signal?.addEventListener("abort", () => child.kill());
    let stderr = "";
    child.stderr.on("data", (d: Buffer) => (stderr += d.toString()));
    const exited = new Promise<number>((resolve) =>
      child.on("close", (code) => resolve(code ?? 1)),
    );
    async function* bytes(): AsyncGenerator<Uint8Array> {
      for await (const chunk of child.stdout) yield new Uint8Array(chunk as Buffer);
      const code = await exited;
      if (code !== 0) throw new Error(`curl exited ${code} for ${url}: ${stderr.trim()}`);
    }
    const iterator = (transform ? transform(bytes()) : bytes())[Symbol.asyncIterator]();
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const next = await iterator.next();
          if (next.done) controller.close();
          else controller.enqueue(next.value);
        } catch (error) {
          child.kill();
          controller.error(error);
        }
      },
      cancel: () => void child.kill(),
    });
    return Promise.resolve(new Response(body, { status: 200 }));
  };
}

/** Text chunks per batch written back out: enough to keep the pipe busy without buffering. */
const TEXT_BATCH = 2000;

/** A byte transform from a transform of UTF-8 text (a malformed byte stops the run). */
export function textTransform(
  rewrite: (text: AsyncIterable<string>) => AsyncIterable<string>,
): (body: AsyncIterable<Uint8Array>) => AsyncIterable<Uint8Array> {
  return (body) => encoded(rewrite(decoded(body)));
}

async function* decoded(chunks: AsyncIterable<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  for await (const chunk of chunks) yield decoder.decode(chunk, { stream: true });
  yield decoder.decode();
}

async function* encoded(text: AsyncIterable<string>): AsyncGenerator<Uint8Array> {
  const encoder = new TextEncoder();
  let batch = "";
  let count = 0;
  for await (const piece of text) {
    batch += piece;
    if (++count < TEXT_BATCH) continue;
    yield encoder.encode(batch);
    batch = "";
    count = 0;
  }
  if (batch !== "") yield encoder.encode(batch);
}
