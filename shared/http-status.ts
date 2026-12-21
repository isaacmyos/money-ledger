// The HTTP status an error carries. The serverless functions and the inbox script throw errors
// with a status attached (`Object.assign(new Error("too large"), { status: 413 })`) and answer with
// it; anything else thrown carries none. No imports, so a page script can bundle it.

/** The `status` number on a thrown error, or undefined when it has none. */
export function statusOf(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null || !("status" in error)) return undefined;
  return typeof error.status === "number" ? error.status : undefined;
}
