// When hand-kept evidence was last checked, per place: the date `refresh status` compares with a
// layer's `checked.days`. Each place's date is its oldest check, since that is what goes stale.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { parseJson } from "../../shared/read-json.ts";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const gapsDates = z.looseObject({
  gaps: z.array(z.looseObject({ placeId: z.string(), dataset: z.string(), checked: isoDate })),
});
const evidenceDates = z.array(z.looseObject({ checked: isoDate }));
const inventoryDate = z.looseObject({ checked: isoDate });

export interface Checked {
  placeId: string;
  checked: string;
}

const oldest = (dates: readonly string[]): string => [...dates].sort()[0] ?? "";

/** Each place's oldest check date in one kind of hand-kept evidence. */
export function checkedDates(
  root: string,
  kind: "fiscal" | "transparency" | "inventory",
): Checked[] {
  const read = <S extends z.ZodType>(path: string, schema: S): z.output<S> =>
    parseJson(readFileSync(path, "utf8"), schema, path);
  if (kind === "fiscal") {
    const path = join(root, "data", "gaps.json");
    if (!existsSync(path)) return [];
    return read(path, gapsDates)
      .gaps.filter((g) => g.dataset === "fiscal")
      .map((g) => ({ placeId: g.placeId, checked: g.checked }));
  }
  const dir = join(root, "data", kind);
  if (!existsSync(dir)) return [];
  const pattern = kind === "transparency" ? /^\d{2}\.json$/ : /^(\d{2}|\d{7})\.json$/;
  return readdirSync(dir)
    .filter((f) => pattern.test(f))
    .sort()
    .map((f) => {
      const path = join(dir, f);
      const placeId = f.replace(/\.json$/, "");
      return kind === "transparency"
        ? { placeId, checked: oldest(read(path, evidenceDates).map((e) => e.checked)) }
        : { placeId, checked: read(path, inventoryDate).checked };
    });
}
