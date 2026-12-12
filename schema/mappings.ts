// Shape of a mapping table, data/mappings/<id>.json: field path -> the source items summed into
// that field, plus the note that explains it. A receipt with `mapping: "<id>"` and empty `items`
// means "the items in this table's entry for my field path"; its own note, if any, adds what is
// specific to that record.
import { z } from "zod";
import { ValidationError } from "./validate.ts";

const mappingEntry = z.strictObject({
  items: z.array(z.string().min(1)).min(1),
  note: z.string().min(1).optional(),
});

const mappingFile = z.record(
  z.string().regex(/^[a-zA-Z]+(\.[a-zA-Z0-9_]+)+$/, "keys are field paths"),
  mappingEntry,
);

export type MappingEntry = z.infer<typeof mappingEntry>;
export type MappingFile = z.infer<typeof mappingFile>;

export function validateMapping(input: unknown, label = "mapping"): MappingFile {
  const result = mappingFile.safeParse(input);
  if (!result.success) throw new ValidationError(label, result.error);
  return result.data;
}
