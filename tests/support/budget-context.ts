// A budget reader's context for tests: the reads a test gives, and for any other read an error
// that says the test doesn't provide it.
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";

const unread = (what: string) => (): never => {
  throw new Error(`This test provides no ${what}`);
};

export const fakeContext = (reads: Partial<PlaceContext>): PlaceContext => ({
  doc: unread("documents"),
  pageText: unread("page text"),
  json: unread("JSON documents"),
  htmlText: unread("HTML text"),
  ...reads,
});
