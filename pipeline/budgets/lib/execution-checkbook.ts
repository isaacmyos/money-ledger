// A checkbook's total for a fiscal year (data/checkbooks/<placeId>.json, written and reconciled by
// the checkbook pipeline), as the second figure a place's spending is set against when it has no
// annual report to compare with. The checkbook counts payments, so the comparison says how the two
// differ rather than expecting them to agree.
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { validateCheckbookFile } from "../../../schema/checkbook.ts";
import { readJson } from "../../../shared/read-json.ts";
import { z } from "zod";

const DATA = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "data");

/** The year's total, its source and where it is; null when the checkbook has no complete such year. */
export function checkbookYearTotal(
  placeId: string,
  fiscalYear: number,
): { amount: number; sourceId: string; where: string } | null {
  const path = join(DATA, "checkbooks", `${placeId}.json`);
  if (!existsSync(path)) return null;
  const file = validateCheckbookFile(readJson(path, z.unknown()), path);
  const year = file.years.find((y) => y.fiscalYear === fiscalYear && y.complete);
  const receipt = year?.receipts.total;
  if (year === undefined || receipt === undefined) return null;
  return {
    amount: year.total,
    sourceId: receipt.sourceId,
    where: `data/checkbooks/${placeId}.json, ${year.label}, total (${receipt.note ?? "the checkbook's total for the year"})`,
  };
}
