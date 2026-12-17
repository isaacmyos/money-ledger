// CKAN DataStore answers (datastore_search and datastore_search_sql), as the pipelines cache them.
// A failed query still answers HTTP 200, with success false, so every reader checks it.
import { z } from "zod";
import type { RawFileEntry } from "./manifest.ts";
import { fetchPlaceFile, type PlaceContext } from "./place-layer.ts";
import { checkJson, readJson } from "../../shared/read-json.ts";

export const ckanAnswer = z.object({
  success: z.boolean(),
  result: z
    .object({
      fields: z.array(z.object({ id: z.string() })).optional(),
      records: z.array(z.unknown()),
      records_truncated: z.boolean().optional(),
    })
    .optional(),
});

/**
 * The records of a cached answer, each checked against `record`. An answer that failed, has no
 * records, or was cut short (records_truncated) stops the run.
 */
export function readCkanRecords<R extends z.ZodType>(path: string, record: R): z.output<R>[] {
  const body = readJson(path, ckanAnswer);
  if (!body.success || body.result === undefined)
    throw new Error(`${path}: not a successful DataStore answer`);
  if (body.result.records_truncated === true) throw new Error(`${path}: the answer was cut short`);
  return body.result.records.map((r, i) => checkJson(r, record, `${path} records.${i}`));
}

/** A DataStore query's records, cached as <folder>/<name>.json, read as readCkanRecords does. */
export async function ckanRecords(
  ctx: PlaceContext,
  folder: string,
  name: string,
  url: string,
  label: string,
): Promise<{ records: Record<string, unknown>[]; entry: RawFileEntry }> {
  const f = await fetchPlaceFile(ctx, folder, `${name}.json`, url, label);
  return { records: readCkanRecords(f.path, z.record(z.string(), z.unknown())), entry: f.entry };
}
