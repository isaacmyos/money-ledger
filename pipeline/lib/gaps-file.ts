// One dataset's entries of data/gaps.json, written in the shared order (schema/gaps.ts,
// orderGaps) with the other datasets' entries kept, formatted as the other gaps writers do
// (pipeline/local/gaps.ts, pipeline/payroll/gaps.ts). With --check, fails if the file is out of
// step instead of writing it.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import prettier from "prettier";
import { orderGaps, validateGapsFile, type Gap, type GapDataset } from "../../schema/gaps.ts";
import { parseJsonText } from "./read-json.ts";

const GAPS = join(import.meta.dirname, "..", "..", "data", "gaps.json");

export async function gapsWithDataset(
  text: string,
  dataset: GapDataset,
  entries: readonly Gap[],
): Promise<string> {
  if (entries.some((g) => g.dataset !== dataset)) throw new Error(`Entries outside ${dataset}`);
  const current = validateGapsFile(parseJsonText(text, GAPS));
  const next = validateGapsFile({
    about: current.about,
    gaps: orderGaps([...current.gaps.filter((g) => g.dataset !== dataset), ...entries]),
  });
  return prettier.format(JSON.stringify(next, null, 2), { parser: "json", filepath: GAPS });
}

export async function writeDatasetGaps(
  dataset: GapDataset,
  entries: readonly Gap[],
  check: boolean,
): Promise<void> {
  const before = readFileSync(GAPS, "utf8");
  const after = await gapsWithDataset(before, dataset, entries);
  if (before === after) return;
  if (check) {
    console.error(`data/gaps.json is out of step for ${dataset}; run without --check`);
    process.exit(1);
  }
  writeFileSync(GAPS, after);
}
