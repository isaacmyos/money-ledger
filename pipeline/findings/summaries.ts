// The plain-English finding summaries, keyed "<reportId>#<referenceNumber>". They are written by an
// AI model from the official finding text in bulk (see batches.ts) and checked in tests/findings/.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const SUMMARIES_PATH = join(import.meta.dirname, "summaries.json");

export const readSummaries = (): Record<string, string> =>
  existsSync(SUMMARIES_PATH)
    ? (JSON.parse(readFileSync(SUMMARIES_PATH, "utf8")) as Record<string, string>)
    : {};
