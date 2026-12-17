// Treasury Fiscal Data and Census responses, through the shared fetch client: each cached at a
// name derived from its URL (./manifest.ts).
import { z } from "zod";
import { fetchCached, type FetchContext } from "../lib/fetch/index.ts";
import { parseJson } from "../../shared/read-json.ts";
import { cachePathOf } from "./manifest.ts";

/** Treasury's API answers within seconds; a minute means it is stuck. */
const API_OPTIONS = { timeoutMs: 60_000, retryDelayMs: 500 };

/** The response body of a GET of `url`. */
export async function recordedGet(ctx: FetchContext, url: string, label: string): Promise<string> {
  return (await fetchCached(ctx, url, cachePathOf(url), label, API_OPTIONS)).bytes.toString("utf8");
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
