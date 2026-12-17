// One item of a place's inventory file (data/inventory/<place id>.json, schema/inventory.ts),
// rewritten by the pipeline that read or triaged it, with every other item kept as it is. With
// --check it is only compared (./generated.ts).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { inventoryFileSchema } from "../../schema/inventory.ts";
import { writeGenerated } from "./generated.ts";
import { formatJson } from "./json.ts";
import { checkJson, parseJsonText } from "../../shared/read-json.ts";

export const INVENTORY_DIR = join(import.meta.dirname, "..", "..", "data", "inventory");

type Item = Record<string, unknown>;

/** The file's text with item `name` replaced by `update` of it, checked against the schema. */
export async function inventoryWithItem(
  text: string,
  where: string,
  name: string,
  update: (item: Item | undefined) => Item,
): Promise<string> {
  const json = parseJsonText(text, where) as { items: Record<string, Item> };
  checkJson(json, inventoryFileSchema, where);
  json.items[name] = update(json.items[name]);
  checkJson(json, inventoryFileSchema, where);
  return formatJson(json);
}

/** Writes a place's item (only compares it with `check`); returns whether it was in step. */
export async function writeInventoryItem(
  placeId: string,
  name: string,
  update: (item: Item | undefined) => Item,
  check: boolean,
): Promise<boolean> {
  const path = join(INVENTORY_DIR, `${placeId}.json`);
  const text = await inventoryWithItem(readFileSync(path, "utf8"), path, name, update);
  return writeGenerated(path, text, check);
}
