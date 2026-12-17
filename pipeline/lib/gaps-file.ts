// One dataset's entries of data/gaps.json, written in the shared order (schema/gaps.ts, orderGaps)
// with the other datasets' entries kept. Every gaps writer goes through here, so the file has one
// format; with --check it is only compared (./generated.ts).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import prettier from "prettier";
import { orderGaps, validateGapsFile, type Gap, type GapDataset } from "../../schema/gaps.ts";
import { writeGenerated } from "./generated.ts";
import { parseJsonText } from "../../shared/read-json.ts";

export const GAPS_FILE = join(import.meta.dirname, "..", "..", "data", "gaps.json");

/** The file's text with `dataset`'s entries replaced by `entries` (and its `about`, if given). */
export async function gapsWithDataset(
  text: string,
  dataset: GapDataset,
  entries: readonly Gap[],
  about?: string,
): Promise<string> {
  if (entries.some((g) => g.dataset !== dataset)) throw new Error(`Entries outside ${dataset}`);
  const current = validateGapsFile(parseJsonText(text, GAPS_FILE));
  const next = validateGapsFile({
    about: about ?? current.about,
    gaps: orderGaps([...current.gaps.filter((g) => g.dataset !== dataset), ...entries]),
  });
  return prettier.format(JSON.stringify(next, null, 2), { parser: "json", filepath: GAPS_FILE });
}

/** Writes `dataset`'s entries (only compares them with `check`); returns whether it was in step. */
export async function writeDatasetGaps(
  dataset: GapDataset,
  entries: readonly Gap[],
  check: boolean,
  about?: string,
): Promise<boolean> {
  const text = await gapsWithDataset(readFileSync(GAPS_FILE, "utf8"), dataset, entries, about);
  return writeGenerated(GAPS_FILE, text, check);
}
