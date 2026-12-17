// API answers cached by request: a POST (USAspending's search endpoints) or a GET whose URL is
// too long to name a file after. Each answer is kept as <rawDir>/<24 hex of the request's
// sha256>.json, so the same request always finds the same file.
import { type FetchContext, fetchCached } from "./cache.ts";
import { type FetchRequest, manifestUrlOf, postJson, requestHash } from "./request.ts";

export interface RecordedContext extends FetchContext {
  /** Repo-relative folder of the layer's cached answers, under data/raw/. */
  rawDir: string;
  /** When set, collects the manifest URL of every request made through this context. */
  used?: Set<string>;
}

/** Generous for the slow search endpoints, with room for a few gateway errors. */
const API_OPTIONS = { attempts: 4, retryDelayMs: 3000, timeoutMs: 180_000 };

/** The answer's text: a POST of `body` as JSON, or a GET when `body` is null. */
export async function recordedRequest(
  ctx: RecordedContext,
  url: string,
  body: object | null,
  label: string,
): Promise<string> {
  const request: FetchRequest = body === null ? url : postJson(url, body);
  ctx.used?.add(manifestUrlOf(request));
  const path = `${ctx.rawDir}/${requestHash(request).slice(0, 24)}.json`;
  const answer = await fetchCached(ctx, request, path, label, API_OPTIONS);
  return answer.bytes.toString("utf8");
}
