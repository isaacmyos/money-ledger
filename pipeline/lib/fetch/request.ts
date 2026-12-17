// What the client asks a source for: a URL (GET), or a POST with a body. A POST has no address of
// its own, so its manifest entry is the endpoint with a fragment naming the request
// ("...#request=<16 hex>"), and its label carries the body, so a reader can send it again.
import { sha256Hex } from "../hash.ts";

export interface PostRequest {
  url: string;
  method: "POST";
  /** Sent as written, with this content type. */
  body: string;
  contentType: string;
}

export type FetchRequest = string | PostRequest;

/** A POST of `value` as JSON. */
export const postJson = (url: string, value: unknown): PostRequest => ({
  url,
  method: "POST",
  body: JSON.stringify(value),
  contentType: "application/json",
});

export const requestUrl = (request: FetchRequest): string =>
  typeof request === "string" ? request : request.url;

/** sha256 of the endpoint and body: names a fingerprinted request's cached file. */
export const requestHash = (request: FetchRequest): string =>
  typeof request === "string"
    ? sha256Hex(`${request}\n`)
    : sha256Hex(`${request.url}\n${request.body}`);

/** The URL the manifest records the request under. */
export const manifestUrlOf = (request: FetchRequest): string =>
  typeof request === "string"
    ? request
    : `${request.url}#request=${requestHash(request).slice(0, 16)}`;

/** The manifest label: a POST's label carries its body. */
export const manifestLabelOf = (request: FetchRequest, label: string): string =>
  typeof request === "string" ? label : `${label}; POST body ${request.body}`;
