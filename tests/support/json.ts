// JSON a test reads is checked, never cast: data files through their schemas (schema/), and the
// small answers and request bodies a test fakes through the few fields it reads.
import { z } from "zod";
import { parseJson } from "../../shared/read-json.ts";

const anObject = z.record(z.string(), z.unknown());

/** JSON text that must be an object, for a test that compares it whole or reads a field or two. */
export const jsonObject = (text: string, where = "JSON text"): Record<string, unknown> =>
  parseJson(text, anObject, where);

/** A faked request's body: the code under test always sends JSON text. */
export function bodyText(init: RequestInit | undefined): string {
  const body = init?.body;
  if (typeof body !== "string") throw new Error("Expected the request body as text");
  return body;
}
