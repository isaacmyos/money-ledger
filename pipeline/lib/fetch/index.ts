// The pipelines' fetch client: the only code that reaches the network or writes under data/raw/
// (tests/pipeline-boundaries.test.ts keeps it so). Layers import from this file only.
export {
  adoptCached,
  cacheFile,
  fetchCached,
  hashFile,
  HttpError,
  servedFromCache,
  type FetchContext,
  type Fetched,
  type FetchOptions,
} from "./cache.ts";
export { headRequest, type HeadAnswer } from "./head.ts";
export { fetchModeEnv } from "./mode.ts";
export { postJson, type FetchRequest } from "./request.ts";
export { checkRobots, crawlDelayMs } from "./robots.ts";
export {
  checkedRedirects,
  curl,
  nodeFetch,
  paced,
  refusingRedirects,
  textTransform,
  type Transport,
} from "./transports.ts";
export { recordedRequest, type RecordedContext } from "./recorded.ts";
