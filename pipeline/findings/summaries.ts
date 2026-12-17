// The finding summaries, keyed "<reportId>#<referenceNumber>". Each is cut from the auditor's own
// condition statement by resummarize.ts (condition.ts) and checked in tests/findings/.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { readJson } from "../../shared/read-json.ts";

export const SUMMARIES_PATH = join(import.meta.dirname, "summaries.json");

export const readSummaries = (): Record<string, string> =>
  existsSync(SUMMARIES_PATH) ? readJson(SUMMARIES_PATH, z.record(z.string(), z.string())) : {};
