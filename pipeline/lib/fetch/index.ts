// The pipelines' fetch client: the only code that reaches the network or writes under data/raw/
// (tests/pipeline-boundaries.test.ts keeps it so). Layers import from this file only.
export {
  adoptCached,
  cacheFile,
  fetchCached,
  hashFile,
  HttpError,
  modeOf,
  servedFromCache,
  type FetchContext,
  type Fetched,
  type FetchOptions,
} from "./cache.ts";
export { fetchModeEnv, fetchModeFrom, type FetchMode } from "./mode.ts";
export { manifestUrlOf, postJson, requestHash, type FetchRequest } from "./request.ts";
export { checkRobots } from "./robots.ts";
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
